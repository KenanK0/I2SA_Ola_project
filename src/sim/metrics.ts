/**
 * Mesures communes aux modules. TypeScript pur, aucune dépendance au rendu.
 */
import type { OlaSim } from "./ola";
import { wrapAngle, type SeatLayout } from "./stadium";

// ---------------------------------------------------------------------------
// Outils statistiques
// ---------------------------------------------------------------------------
export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
}

export function mean(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i];
  return values.length ? s / values.length : NaN;
}

export function stdev(values: ArrayLike<number>): number {
  const m = mean(values);
  let s = 0;
  for (let i = 0; i < values.length; i++) s += (values[i] - m) ** 2;
  return values.length > 1 ? Math.sqrt(s / (values.length - 1)) : NaN;
}

/** Pente de la régression linéaire y = a + b x. */
export function slope(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return NaN;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let k = 0; k < n; k++) {
    sx += xs[k]; sy += ys[k]; sxx += xs[k] * xs[k]; sxy += xs[k] * ys[k];
  }
  const den = n * sxx - sx * sx;
  return den === 0 ? NaN : (n * sxy - sx * sy) / den;
}

// ---------------------------------------------------------------------------
// Suivi de la vague
// ---------------------------------------------------------------------------
export type WaveStatus = "aucune" | "en cours" | "morte" | "tour complet";

export interface WaveSnapshot {
  status: WaveStatus;
  /** Nombre de vagues distinctes (groupes de spectateurs debout séparés le long du stade). */
  waves: number;
  standing: number;
  /** Vitesse de la vague principale (sièges/s), NaN si pas assez de recul. */
  speed: number;
  /** Largeur médiane de la vague principale (sièges debout par rangée). */
  width: number;
  /** Tours complets effectués depuis le lancement. */
  laps: number;
  /** Distance maximale du front au point de départ (sièges). */
  front: number;
}

const BINS = 72;

/**
 * Suit la vague principale à partir des spectateurs debout.
 * Position : moyenne circulaire de β sur le groupe principal ; vitesse : régression de la position
 * déroulée sur une fenêtre glissante, convertie en sièges/s avec la longueur des rangées concernées.
 */
export class WaveTracker {
  private rows: number;
  private cnt: Float32Array;
  private binCos: Float64Array;
  private binSin: Float64Array;
  private binTotal: Float64Array;
  private histT: number[] = [];
  private histPos: number[] = [];
  private unwrapped = 0;
  private lastPos: number | null = null;
  private travelled = 0;
  private started = false;
  private origin = 0;
  private maxFront = 0;
  snapshot: WaveSnapshot = { status: "aucune", waves: 0, standing: 0, speed: NaN, width: NaN, laps: 0, front: 0 };

  constructor(private L: SeatLayout, private dt: number, private windowSeconds = 1.5) {
    this.rows = L.rows;
    this.cnt = new Float32Array(this.rows * BINS);
    this.binCos = new Float64Array(BINS);
    this.binSin = new Float64Array(BINS);
    this.binTotal = new Float64Array(BINS);
  }

  setDt(dt: number): void {
    this.dt = dt;
  }

  /** À appeler juste après le lancement d'une vague, avec le siège central. */
  start(centerSeat: number): void {
    this.started = true;
    this.origin = this.L.phase[centerSeat];
    this.histT = [];
    this.histPos = [];
    this.unwrapped = 0;
    this.lastPos = null;
    this.travelled = 0;
    this.maxFront = 0;
    this.snapshot = { status: "en cours", waves: 1, standing: 0, speed: NaN, width: NaN, laps: 0, front: 0 };
  }

  clear(): void {
    this.started = false;
    this.lastPos = null;
    this.histT = [];
    this.histPos = [];
    this.snapshot = { status: "aucune", waves: 0, standing: 0, speed: NaN, width: NaN, laps: 0, front: 0 };
  }

  update(sim: OlaSim): WaveSnapshot {
    const L = this.L;
    const nA = sim.params.nActive;
    const busy = sim.busyView();
    this.cnt.fill(0);
    this.binCos.fill(0);
    this.binSin.fill(0);
    this.binTotal.fill(0);
    let standing = 0;
    let front = 0;
    for (let b = 0; b < busy.length; b++) {
      const i = busy[b];
      const s = sim.state[i];
      if (s < 1 || s > nA) continue;
      standing++;
      const beta = L.phase[i];
      const bin = Math.min(BINS - 1, Math.floor((beta / (2 * Math.PI)) * BINS));
      this.cnt[L.row[i] * BINS + bin]++;
      this.binCos[bin] += Math.cos(beta);
      this.binSin[bin] += Math.sin(beta);
      this.binTotal[bin]++;
      const d = (Math.abs(wrapAngle(beta - this.origin)) * L.rowLengthSeats[i]) / (2 * Math.PI);
      if (d > front) front = d;
    }
    const snap = this.snapshot;
    snap.standing = standing;
    if (!this.started) return snap;
    if (front > this.maxFront) this.maxFront = front;
    snap.front = this.maxFront;

    if (standing === 0) {
      snap.waves = 0;
      if (snap.status === "en cours" || snap.status === "tour complet") snap.status = snap.laps >= 1 ? "tour complet" : "morte";
      if (snap.laps < 1) snap.status = "morte";
      snap.speed = NaN;
      snap.width = NaN;
      return snap;
    }

    // Groupes de cases angulaires occupées (circulaire).
    const clusters = findClusters(this.binTotal);
    snap.waves = clusters.length;
    // Groupe principal : le plus proche de la position précédente, sinon le plus peuplé.
    let main = clusters[0];
    if (this.lastPos !== null) {
      let bestD = Infinity;
      for (const c of clusters) {
        const pos = clusterAngle(c, this.binCos, this.binSin);
        const d = Math.abs(wrapAngle(pos - this.lastPos));
        if (d < bestD) { bestD = d; main = c; }
      }
    } else {
      for (const c of clusters) if (c.total > main.total) main = c;
    }
    const pos = clusterAngle(main, this.binCos, this.binSin);
    if (this.lastPos !== null) {
      const dPos = wrapAngle(pos - this.lastPos);
      this.unwrapped += dPos;
      this.travelled += dPos;
    }
    this.lastPos = pos;
    snap.laps = Math.floor(Math.abs(this.travelled) / (2 * Math.PI));
    snap.status = snap.laps >= 1 ? "tour complet" : "en cours";

    // Largeur : sièges debout par rangée dans le groupe principal, médiane sur les rangées touchées.
    const widths: number[] = [];
    let seatsPerRad = 0;
    let wsum = 0;
    for (let r = 0; r < this.rows; r++) {
      let w = 0;
      for (const bin of main.bins) w += this.cnt[r * BINS + bin];
      if (w > 0) {
        widths.push(w);
        // longueur de rangée : on prend un siège représentatif de la rangée
        seatsPerRad += w * this.rowLength(r);
        wsum += w;
      }
    }
    snap.width = median(widths);
    const rowLen = wsum > 0 ? seatsPerRad / wsum : 0;

    const t = sim.t * this.dt;
    this.histT.push(t);
    this.histPos.push(this.unwrapped);
    const tMin = t - this.windowSeconds;
    while (this.histT.length > 2 && this.histT[0] < tMin) {
      this.histT.shift();
      this.histPos.shift();
    }
    const omega = this.histT.length >= 4 ? slope(this.histT, this.histPos) : NaN;
    snap.speed = (Math.abs(omega) * rowLen) / (2 * Math.PI);
    return snap;
  }

  private rowLenCache: Float32Array | null = null;
  private rowLength(r: number): number {
    if (!this.rowLenCache) {
      this.rowLenCache = new Float32Array(this.rows);
      for (let i = 0; i < this.L.n; i++) this.rowLenCache[this.L.row[i]] = this.L.rowLengthSeats[i];
    }
    return this.rowLenCache[r];
  }
}

interface Cluster {
  bins: number[];
  total: number;
}

function findClusters(total: Float64Array): Cluster[] {
  const B = total.length;
  // Point de départ : une case vide, pour ne pas couper un groupe en deux.
  let startBin = -1;
  for (let b = 0; b < B; b++) if (total[b] === 0) { startBin = b; break; }
  if (startBin < 0) return [{ bins: Array.from({ length: B }, (_, k) => k), total: total.reduce((a, b) => a + b, 0) }];
  const out: Cluster[] = [];
  let cur: Cluster | null = null;
  for (let k = 1; k <= B; k++) {
    const b = (startBin + k) % B;
    if (total[b] > 0) {
      if (!cur) { cur = { bins: [], total: 0 }; out.push(cur); }
      cur.bins.push(b);
      cur.total += total[b];
    } else {
      cur = null;
    }
  }
  return out;
}

function clusterAngle(c: Cluster, cosB: Float64Array, sinB: Float64Array): number {
  let sc = 0, ss = 0;
  for (const b of c.bins) { sc += cosB[b]; ss += sinB[b]; }
  const a = Math.atan2(ss, sc);
  return a < 0 ? a + 2 * Math.PI : a;
}
