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
 *
 * Ajouts du projet (désactivables, valeurs dans config.ts) :
 *   - participation : une part des spectateurs ne se lève jamais (ils comptent quand même dans
 *     le dénominateur de S_i de leurs voisins : on les voit, assis) ;
 *   - fatigue : chaque passage ajoute f_i au seuil du spectateur ; ce surplus s'efface avec un
 *     temps caractéristique τ. Seuil effectif : c_i + F_i(t), F_i(t) = F_i · exp(-(t - t_i)/τ).
 */
import { Rng } from "./rng";
import type { NeighborCSR, SeatLayout } from "./stadium";

export interface OlaParams {
  c: number;
  deltaC: number;
  nActive: number;
  nRefractory: number;
  /** Part des spectateurs qui participent (1 : tout le monde, modèle du papier). */
  participation?: number;
  /** Fatigue moyenne ajoutée au seuil à chaque passage (0 : pas de fatigue, modèle du papier). */
  fatigue?: number;
  /** Temps de récupération de la fatigue, en pas. */
  recoverySteps?: number;
}

/** Marqueur « jamais activé » pour activatedAt. */
export const NEVER = -1e9;

export class OlaSim {
  readonly n: number;
  readonly state: Uint8Array;
  readonly threshold: Float32Array;
  /** Pas de la dernière activation de chaque spectateur (NEVER sinon) : sert au rendu continu. */
  readonly activatedAt: Float32Array;
  /** 1 si le spectateur participe. */
  readonly participant: Uint8Array;
  /** Fatigue au moment de la dernière activation, et sensibilité individuelle à la fatigue. */
  readonly fatigueLevel: Float32Array;
  readonly fatigueGain: Float32Array;
  /** Nombre de pas depuis la réinitialisation. */
  t = 0;
  private acc: Float32Array;
  private mark: Uint8Array;
  private touched: Int32Array;
  private busy: Int32Array;
  private busyCount = 0;
  private nextBusy: Int32Array;
  /** Initiateurs en attente (lancement échelonné) : siège et pas de départ. */
  private pending: { seat: number; at: number }[] = [];

  constructor(
    readonly layout: SeatLayout,
    public csr: NeighborCSR,
    public params: OlaParams,
    seed: number,
  ) {
    this.n = layout.n;
    this.state = new Uint8Array(this.n);
    this.threshold = new Float32Array(this.n);
    this.activatedAt = new Float32Array(this.n);
    this.participant = new Uint8Array(this.n);
    this.fatigueLevel = new Float32Array(this.n);
    this.fatigueGain = new Float32Array(this.n);
    this.acc = new Float32Array(this.n);
    this.mark = new Uint8Array(this.n);
    this.touched = new Int32Array(this.n);
    this.busy = new Int32Array(this.n);
    this.nextBusy = new Int32Array(this.n);
    this.reset(seed);
  }

  /** Tire de nouveaux seuils, participants et sensibilités, et remet tout le monde au repos. */
  reset(seed: number): void {
    this.drawIndividuals(seed);
    this.state.fill(0);
    this.activatedAt.fill(NEVER);
    this.fatigueLevel.fill(0);
    this.busyCount = 0;
    this.pending = [];
    this.t = 0;
  }

  private drawIndividuals(seed: number): void {
    const rng = new Rng(seed);
    const { c, deltaC } = this.params;
    const part = this.params.participation ?? 1;
    for (let i = 0; i < this.n; i++) {
      this.threshold[i] = rng.uniform(c - deltaC, c + deltaC);
      this.participant[i] = rng.next() < part ? 1 : 0;
      this.fatigueGain[i] = rng.uniform(0.5, 1.5); // choix du projet : sensibilité individuelle, moyenne 1
    }
  }

  /** Change c, Δc ou la participation : nouveau tirage des individus, sans toucher à la vague en cours. */
  setIndividuals(params: Partial<Pick<OlaParams, "c" | "deltaC" | "participation">>, seed: number): void {
    this.params = { ...this.params, ...params };
    this.drawIndividuals(seed);
  }

  /** Compatibilité : change c et Δc. */
  setThresholds(params: Pick<OlaParams, "c" | "deltaC">, seed: number): void {
    this.setIndividuals(params, seed);
  }

  get activeMax(): number {
    return this.params.nActive;
  }

  isActive(i: number): boolean {
    const s = this.state[i];
    return s >= 1 && s <= this.params.nActive;
  }

  /** Fatigue courante du spectateur i (surplus de seuil). */
  fatigueAt(i: number): number {
    const F = this.fatigueLevel[i];
    if (F === 0) return 0;
    const tau = this.params.recoverySteps ?? 0;
    if (tau <= 0) return F;
    return F * Math.exp(-(this.t - this.activatedAt[i]) / tau);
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

  /** Vrai s'il reste quelque chose à simuler (vague en cours ou initiateurs en attente). */
  get alive(): boolean {
    return this.busyCount > 0 || this.pending.length > 0;
  }

  /**
   * Lance une vague : les sièges `initiators` se lèvent (état actif 1).
   * `behind` : sièges mis en réfractaire (départ dans un seul sens), état nA+1.
   * `delays` : retard individuel de chaque initiateur, en pas (lancement échelonné) ; absent : tous ensemble.
   */
  trigger(initiators: ArrayLike<number>, behind: ArrayLike<number> = [], delays?: ArrayLike<number>): void {
    const nA = this.params.nActive;
    for (let k = 0; k < behind.length; k++) if (this.state[behind[k]] === 0) this.setState(behind[k], nA + 1);
    for (let k = 0; k < initiators.length; k++) {
      const d = delays ? Math.max(0, Math.round(delays[k])) : 0;
      if (d === 0) this.activate(initiators[k]);
      else this.pending.push({ seat: initiators[k], at: this.t + d });
    }
  }

  private activate(i: number): void {
    if (this.state[i] !== 0 && this.state[i] <= this.params.nActive) return;
    this.setState(i, 1);
    this.markActivation(i);
  }

  private markActivation(i: number): void {
    const f = this.params.fatigue ?? 0;
    if (f > 0) this.fatigueLevel[i] = this.fatigueAt(i) + f * this.fatigueGain[i];
    this.activatedAt[i] = this.t;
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

    // 0. Initiateurs en attente dont le tour est venu (avant le pas : ils comptent dès maintenant).
    if (this.pending.length) {
      const keep: { seat: number; at: number }[] = [];
      for (const p of this.pending) {
        if (p.at <= this.t) { if (state[p.seat] === 0) this.activate(p.seat); }
        else keep.push(p);
      }
      this.pending = keep;
    }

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

    // 3. Activation des spectateurs dont S_i dépasse leur seuil (plus leur fatigue).
    this.t++;
    let activated = 0;
    const part = this.participant;
    const hasFatigue = (this.params.fatigue ?? 0) > 0;
    for (let k = 0; k < touchedCount; k++) {
      const i = this.touched[k];
      const th = hasFatigue ? this.threshold[i] + this.fatigueAt(i) : this.threshold[i];
      if (part[i] === 1 && acc[i] > th * totalW[i]) {
        state[i] = 1;
        this.nextBusy[nb++] = i;
        this.markActivation(i);
        activated++;
      }
      acc[i] = 0;
      mark[i] = 0;
    }

    const tmp = this.busy;
    this.busy = this.nextBusy;
    this.nextBusy = tmp;
    this.busyCount = nb;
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

/**
 * Lancement réaliste : un bloc de tribune qui se lève sur toute sa hauteur (« 3, 2, 1 » d'un meneur).
 * Le bloc couvre `width` sièges le long des rangées, centré sur la colonne du siège `center`,
 * de la première à la dernière rangée. Si `oneWay`, les sièges juste derrière le bloc (sur une
 * profondeur égale au rayon d'interaction) sont mis en réfractaire : la vague part dans un seul sens.
 */
export function pickBlock(
  L: SeatLayout,
  center: number,
  width: number,
  oneWay: boolean,
  direction: 1 | -1,
  behindDepth: number,
): { initiators: Int32Array; behind: Int32Array } {
  const ini: number[] = [];
  const beh: number[] = [];
  const c = L.phase[center];
  const half = width / 2;
  for (let j = 0; j < L.n; j++) {
    // position le long de la rangée, en sièges, comptée dans le sens de la vague
    const along = (direction * wrapPhase(L.phase[j] - c) * L.rowLengthSeats[j]) / (2 * Math.PI);
    if (along >= -half && along < half) ini.push(j);
    else if (oneWay && along < -half && along >= -half - behindDepth) beh.push(j);
  }
  return { initiators: Int32Array.from(ini), behind: Int32Array.from(beh) };
}

function wrapPhase(a: number): number {
  return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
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
