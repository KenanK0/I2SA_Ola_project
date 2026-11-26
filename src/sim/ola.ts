/**
 * La ola : milieu excitable à n états (Farkas, Helbing, Vicsek 2002, version « n-state »).
 *
 * États (Uint8Array) :
 *   0                       repos (excitable)
 *   1 .. nA                 actif (debout), parcouru de façon déterministe
 *   nA+1 .. nA+nR           réfractaire (assis, pas encore prêt)
 *
 * Règle d'activation (légende fig. 1) : un spectateur au repos i se lève si
 *   S_i = (Σ_{j actif} w_ij) / (Σ_j w_ij) > c_i,  c_i uniforme dans [c - Δc, c + Δc].
 * Mise à jour synchrone. Seuls les voisins des spectateurs actifs sont évalués (même résultat
 * qu'une évaluation de tous les sièges, coût proportionnel à la taille de la vague).
 */
import { Rng } from "./rng";
import type { NeighborCSR, SeatLayout } from "./stadium";

export interface OlaParams {
  c: number;
  deltaC: number;
  nActive: number;
  nRefractory: number;
}

export class OlaSim {
  readonly n: number;
  readonly state: Uint8Array;
  readonly threshold: Float32Array;
  /** Nombre de pas depuis la réinitialisation. */
  t = 0;
  private acc: Float32Array;
  private mark: Uint8Array;
  private touched: Int32Array;
  private busy: Int32Array;
  private busyCount = 0;
  private nextBusy: Int32Array;

  constructor(
    readonly layout: SeatLayout,
    public csr: NeighborCSR,
    public params: OlaParams,
    seed: number,
  ) {
    this.n = layout.n;
    this.state = new Uint8Array(this.n);
    this.threshold = new Float32Array(this.n);
    this.acc = new Float32Array(this.n);
    this.mark = new Uint8Array(this.n);
    this.touched = new Int32Array(this.n);
    this.busy = new Int32Array(this.n);
    this.nextBusy = new Int32Array(this.n);
    this.reset(seed);
  }

  /** Tire de nouveaux seuils et remet tout le monde au repos. */
  reset(seed: number): void {
    const rng = new Rng(seed);
    const { c, deltaC } = this.params;
    for (let i = 0; i < this.n; i++) this.threshold[i] = rng.uniform(c - deltaC, c + deltaC);
    this.state.fill(0);
    this.busyCount = 0;
    this.t = 0;
  }

  /** Change c et Δc en gardant la même graine relative (nouveau tirage). */
  setThresholds(params: Pick<OlaParams, "c" | "deltaC">, seed: number): void {
    this.params = { ...this.params, ...params };
    const rng = new Rng(seed);
    for (let i = 0; i < this.n; i++) this.threshold[i] = rng.uniform(this.params.c - this.params.deltaC, this.params.c + this.params.deltaC);
  }

  get activeMax(): number {
    return this.params.nActive;
  }

  isActive(i: number): boolean {
    const s = this.state[i];
    return s >= 1 && s <= this.params.nActive;
  }

  /** Nombre de spectateurs debout. */
  countActive(): number {
    let k = 0;
    const nA = this.params.nActive;
    for (let b = 0; b < this.busyCount; b++) {
      const s = this.state[this.busy[b]];
      if (s >= 1 && s <= nA) k++;
    }
    return k;
  }

  /** Indices des spectateurs non au repos (actifs ou réfractaires). Vue sur un tableau interne. */
  busyView(): Int32Array {
    return this.busy.subarray(0, this.busyCount);
  }

  /**
   * Lance une vague : les sièges `initiators` se lèvent (état actif 1).
   * `behind` : sièges mis en réfractaire (départ dans un seul sens), état nA+1.
   */
  trigger(initiators: ArrayLike<number>, behind: ArrayLike<number> = []): void {
    const nA = this.params.nActive;
    for (let k = 0; k < behind.length; k++) this.setState(behind[k], nA + 1);
    for (let k = 0; k < initiators.length; k++) this.setState(initiators[k], 1);
  }

  private setState(i: number, s: number): void {
    if (this.state[i] === 0 && s !== 0) this.busy[this.busyCount++] = i;
    this.state[i] = s;
  }

  /** Un pas synchrone. Renvoie le nombre de nouvelles activations. */
  step(): number {
    const { nActive: nA, nRefractory: nR } = this.params;
    const { outOffsets, outIdx, outW, totalW } = this.csr;
    const state = this.state;
    const acc = this.acc;
    const mark = this.mark;
    let touchedCount = 0;

    // 1. Influence des actifs (états avant le pas) sur leurs voisins au repos.
    for (let b = 0; b < this.busyCount; b++) {
      const j = this.busy[b];
      const s = state[j];
      if (s < 1 || s > nA) continue;
      for (let k = outOffsets[j], end = outOffsets[j + 1]; k < end; k++) {
        const i = outIdx[k];
        if (state[i] !== 0) continue;
        if (mark[i] === 0) {
          mark[i] = 1;
          this.touched[touchedCount++] = i;
        }
        acc[i] += outW[k];
      }
    }

    // 2. Avance déterministe des actifs et des réfractaires.
    let nb = 0;
    const last = nA + nR;
    for (let b = 0; b < this.busyCount; b++) {
      const j = this.busy[b];
      const s = state[j] + 1;
      if (s > last) {
        state[j] = 0;
      } else {
        state[j] = s;
        this.nextBusy[nb++] = j;
      }
    }

    // 3. Activation des spectateurs dont S_i dépasse leur seuil.
    let activated = 0;
    for (let k = 0; k < touchedCount; k++) {
      const i = this.touched[k];
      if (acc[i] > this.threshold[i] * totalW[i]) {
        state[i] = 1;
        this.nextBusy[nb++] = i;
        activated++;
      }
      acc[i] = 0;
      mark[i] = 0;
    }

    const tmp = this.busy;
    this.busy = this.nextBusy;
    this.nextBusy = tmp;
    this.busyCount = nb;
    this.t++;
    return activated;
  }
}

// ---------------------------------------------------------------------------
// Choix des initiateurs
// ---------------------------------------------------------------------------
/**
 * Les N sièges les plus proches du siège `center` (distance en unités siège dans le repère du
 * centre), puis, si `oneWay`, les sièges juste derrière eux (côté amont) à mettre en réfractaire.
 * direction = +1 : la vague doit partir dans le sens horaire (amont = -tangente).
 */
export function pickInitiators(
  L: SeatLayout,
  csr: NeighborCSR,
  center: number,
  N: number,
  oneWay: boolean,
  direction: 1 | -1,
): { initiators: Int32Array; behind: Int32Array } {
  const order = seatsByDistance(L, center, Math.max(N, 1));
  const initiators = Int32Array.from(order.slice(0, N));
  if (!oneWay) return { initiators, behind: new Int32Array(0) };

  const inGroup = new Set<number>(initiators);
  const behindSet = new Set<number>();
  const off = { along: 0, across: 0 };
  for (const g of initiators) {
    for (let k = csr.outOffsets[g]; k < csr.outOffsets[g + 1]; k++) {
      const i = csr.outIdx[k];
      if (inGroup.has(i) || behindSet.has(i)) continue;
      // Côté amont du groupe : déplacement négatif le long du sens de la vague, mesuré depuis le centre.
      localOffsetFrom(L, center, i, off);
      if (direction * off.along < 0) behindSet.add(i);
    }
  }
  return { initiators, behind: Int32Array.from(behindSet) };
}

function localOffsetFrom(L: SeatLayout, i: number, j: number, out: { along: number; across: number }): void {
  let dx = L.px[j] - L.px[i];
  const dz = L.pz[j] - L.pz[i];
  if (L.periodicLength > 0) dx -= L.periodicLength * Math.round(dx / L.periodicLength);
  out.along = (dx * L.tx[i] + dz * L.tz[i]) / L.unitAlong;
  out.across = (dx * L.nx[i] + dz * L.nz[i]) / L.unitAcross;
}

/** Sièges triés par distance au siège `center` (on ne garde que les `count` premiers). */
export function seatsByDistance(L: SeatLayout, center: number, count: number): number[] {
  const off = { along: 0, across: 0 };
  // Rayon de recherche croissant jusqu'à avoir assez de candidats.
  let radius = Math.max(4, Math.sqrt(count) * 1.5);
  for (;;) {
    const cand: { j: number; d: number }[] = [];
    const rx = radius * L.unitAlong;
    for (let j = 0; j < L.n; j++) {
      let dx = L.px[j] - L.px[center];
      const dz = L.pz[j] - L.pz[center];
      if (L.periodicLength > 0) dx -= L.periodicLength * Math.round(dx / L.periodicLength);
      if (Math.abs(dx) > rx * 2 + 2 || Math.abs(dz) > rx * 2 + 2) continue;
      localOffsetFrom(L, center, j, off);
      const d = Math.hypot(off.along, off.across);
      if (d <= radius) cand.push({ j, d });
    }
    if (cand.length >= count || radius > 1e4) {
      cand.sort((a, b) => a.d - b.d || a.j - b.j);
      return cand.slice(0, count).map((c) => c.j);
    }
    radius *= 1.6;
  }
}
