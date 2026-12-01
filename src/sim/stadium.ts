/**
 * Géométrie des sièges et voisinages précalculés (format CSR).
 *
 * Deux dispositions :
 *  - le stade : rangées sur des ellipses concentriques, regroupées en tribunes séparées par une allée ;
 *  - la tribune rectangulaire du papier (80 rangées, périodique le long des rangées), pour P(N, c).
 *
 * Repère 3D (Three.js) : y vers le haut, le plan du terrain est (x, z).
 * Paramétrage d'une rangée : (x, z) = (A cos β, B sin β). Vu de dessus (caméra regardant vers -y,
 * haut de l'écran = -z), β croissant tourne dans le sens horaire.
 *
 * Distance entre sièges en « unités siège » (décision Q3) : 1 = un siège le long de la rangée,
 * 1 = une rangée en travers, mesurée dans le repère local (tangente, normale) du siège qui reçoit.
 */
import { STADIUM, olaWeight } from "./config";

export interface SeatLayout {
  kind: "stadium" | "lattice";
  n: number;
  rows: number;
  /** Position 3D pour le rendu (m). */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  /** Tangente unitaire en plan, dans le sens horaire (sens de propagation par défaut). */
  tx: Float32Array;
  tz: Float32Array;
  /** Normale unitaire en plan, vers l'extérieur du stade. */
  nx: Float32Array;
  nz: Float32Array;
  row: Uint16Array;
  sector: Uint16Array;
  /**
   * Position le long de la rangée, ramenée à un angle uniforme en longueur d'arc :
   * phase = 2π · (abscisse curviligne) / (longueur de la rangée), dans [0, 2π), croissante dans le
   * sens horaire. Un écart de phase Δ correspond à Δ · rowLengthSeats / 2π sièges, partout.
   */
  phase: Float32Array;
  /** Nombre de sièges (allées comprises) qu'aurait la rangée : sert à convertir un angle en sièges. */
  rowLengthSeats: Float32Array;
  /** Échelles du repère : mètres par unité siège le long de la rangée et en travers. */
  unitAlong: number;
  unitAcross: number;
  /** Longueur de la période le long des rangées pour la tribune (en sièges), 0 sinon. */
  periodicLength: number;
}

// ---------------------------------------------------------------------------
// Stade ovale
// ---------------------------------------------------------------------------
export interface StadiumOptions {
  rows?: number;
  sectors?: number;
  aisleSeats?: number;
  innerSemiAxisX?: number;
  innerSemiAxisY?: number;
  seatSpacing?: number;
  rowPitch?: number;
  rowRise?: number;
}

export function buildStadium(opts: StadiumOptions = {}): SeatLayout {
  const rows = opts.rows ?? STADIUM.rows;
  const sectors = opts.sectors ?? STADIUM.sectors;
  const aisleSeats = opts.aisleSeats ?? STADIUM.aisleSeats;
  const a0 = opts.innerSemiAxisX ?? STADIUM.innerSemiAxisX;
  const b0 = opts.innerSemiAxisY ?? STADIUM.innerSemiAxisY;
  const spacing = opts.seatSpacing ?? STADIUM.seatSpacing;
  const pitch = opts.rowPitch ?? STADIUM.rowPitch;
  const rise = opts.rowRise ?? STADIUM.rowRise;

  const SAMPLES = 8192;
  // Frontières de tribunes : arcs égaux sur la rangée intérieure, exprimés en β.
  const boundaries = sectorBoundaries(a0, b0, sectors, SAMPLES);

  const seats: {
    x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number;
    row: number; sector: number; arcPhase: number; rowLen: number;
  }[] = [];

  for (let r = 0; r < rows; r++) {
    const A = a0 + r * pitch;
    const B = b0 + r * pitch;
    const { cum, total } = arcTable(A, B, SAMPLES);
    const count = Math.floor(total / spacing);
    const step = total / count;
    const betas = new Float64Array(count);
    for (let k = 0; k < count; k++) betas[k] = betaAtArc(cum, (k + 0.5) * step, SAMPLES);
    // Allées : on retire les sièges les plus proches de chaque frontière.
    const removed = new Uint8Array(count);
    for (const bnd of boundaries) {
      const kCenter = nearestIndex(betas, bnd);
      const half = Math.floor(aisleSeats / 2);
      for (let o = -half; o < aisleSeats - half; o++) removed[(kCenter + o + count) % count] = 1;
    }
    for (let k = 0; k < count; k++) {
      if (removed[k]) continue;
      const beta = betas[k];
      const cb = Math.cos(beta);
      const sb = Math.sin(beta);
      let tx = -A * sb;
      let tz = B * cb;
      const tl = Math.hypot(tx, tz);
      tx /= tl;
      tz /= tl;
      let nx = B * cb;
      let nz = A * sb;
      const nl = Math.hypot(nx, nz);
      nx /= nl;
      nz /= nl;
      seats.push({
        x: A * cb, y: 1.2 + r * rise, z: B * sb, tx, tz, nx, nz,
        row: r, sector: sectorOf(beta, boundaries), arcPhase: (2 * Math.PI * (k + 0.5)) / count, rowLen: count,
      });
    }
  }

  const n = seats.length;
  const L = allocLayout("stadium", n, rows, spacing, pitch, 0);
  seats.forEach((s, i) => {
    L.px[i] = s.x; L.py[i] = s.y; L.pz[i] = s.z;
    L.tx[i] = s.tx; L.tz[i] = s.tz; L.nx[i] = s.nx; L.nz[i] = s.nz;
    L.row[i] = s.row; L.sector[i] = s.sector; L.phase[i] = s.arcPhase; L.rowLengthSeats[i] = s.rowLen;
  });
  return L;
}

// ---------------------------------------------------------------------------
// Tribune rectangulaire du papier (périodique le long des rangées)
// ---------------------------------------------------------------------------
export function buildPaperTribune(rows: number, length: number): SeatLayout {
  const n = rows * length;
  const L = allocLayout("lattice", n, rows, 1, 1, length);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < length; k++) {
      const i = r * length + k;
      L.px[i] = k; L.py[i] = r * 0.5; L.pz[i] = r;
      L.tx[i] = 1; L.tz[i] = 0; L.nx[i] = 0; L.nz[i] = 1;
      L.row[i] = r; L.sector[i] = 0;
      L.phase[i] = (2 * Math.PI * (k + 0.5)) / length;
      L.rowLengthSeats[i] = length;
    }
  }
  return L;
}

function allocLayout(
  kind: SeatLayout["kind"], n: number, rows: number, unitAlong: number, unitAcross: number, periodicLength: number,
): SeatLayout {
  return {
    kind, n, rows, unitAlong, unitAcross, periodicLength,
    px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
    tx: new Float32Array(n), tz: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n),
    row: new Uint16Array(n), sector: new Uint16Array(n), phase: new Float32Array(n),
    rowLengthSeats: new Float32Array(n),
  };
}

// ---------------------------------------------------------------------------
// Voisinages CSR
// ---------------------------------------------------------------------------
/**
 * Voisinage pondéré au format CSR, orienté « émetteur vers récepteurs » :
 * pour l'émetteur j, les entrées outOffsets[j] .. outOffsets[j+1]-1 donnent les récepteurs i
 * (outIdx) et le poids w_ij (outW) de l'influence de j sur i.
 * totalW[i] = somme des w_ij sur tous les voisins j de i (dénominateur de S_i).
 */
export interface NeighborCSR {
  n: number;
  radius: number;
  outOffsets: Int32Array;
  outIdx: Int32Array;
  outW: Float32Array;
  totalW: Float32Array;
}

/**
 * Déplacement de j vu depuis i, en unités siège : (le long de la rangée, en travers).
 * Pour la tribune périodique, le déplacement le long des rangées est ramené dans [-L/2, L/2).
 */
export function localOffset(L: SeatLayout, i: number, j: number, out: { along: number; across: number }): void {
  let dx = L.px[j] - L.px[i];
  const dz = L.pz[j] - L.pz[i];
  if (L.periodicLength > 0) {
    const P = L.periodicLength;
    dx -= P * Math.round(dx / P);
  }
  out.along = (dx * L.tx[i] + dz * L.tz[i]) / L.unitAlong;
  out.across = (dx * L.nx[i] + dz * L.nz[i]) / L.unitAcross;
}

/**
 * Construit le voisinage de rayon R (unités siège). direction = +1 : vague dans le sens horaire
 * (amont du côté -tangente) ; -1 : sens antihoraire.
 *
 * kappa : allongement du voisinage en travers des rangées (perception tournée vers le côté).
 * La distance devient d = √(along² + (across/kappa)²) : avec kappa = 1, voisinage circulaire du
 * papier ; avec kappa > 1, ellipse de demi-axes R (le long des rangées) et kappa·R (en travers).
 */
export function buildNeighbors(L: SeatLayout, R: number, w0: number, direction: 1 | -1, kappa = 1): NeighborCSR {
  const n = L.n;
  // Grille de hachage en plan, maille = rayon de recherche en mètres.
  const searchM = R * Math.max(L.unitAlong, L.unitAcross * kappa) * 1.05;
  const grid = new PlanGrid(L, searchM);
  const off = { along: 0, across: 0 };

  // Première passe : listes « entrantes » (voisins j de chaque i), stockées à plat.
  const inStart = new Int32Array(n + 1);
  const tmpIdx: number[] = [];
  const tmpW: number[] = [];
  const totalW = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    inStart[i] = tmpIdx.length;
    let sum = 0;
    grid.forEachCandidate(L.px[i], L.pz[i], (j) => {
      if (j === i) return;
      localOffset(L, i, j, off);
      const d = Math.hypot(off.along, off.across / kappa);
      if (d > R + 1e-9) return;
      const cosTheta = (-direction * off.along) / d; // 1 en amont, -1 en aval
      const w = olaWeight(d, cosTheta, R, w0);
      tmpIdx.push(j);
      tmpW.push(w);
      sum += w;
    });
    totalW[i] = sum;
  }
  inStart[n] = tmpIdx.length;

  // Transposition : listes « sortantes » pour la mise à jour par propagation.
  const m = tmpIdx.length;
  const outOffsets = new Int32Array(n + 1);
  for (let k = 0; k < m; k++) outOffsets[tmpIdx[k] + 1]++;
  for (let j = 0; j < n; j++) outOffsets[j + 1] += outOffsets[j];
  const fill = outOffsets.slice(0, n);
  const outIdx = new Int32Array(m);
  const outW = new Float32Array(m);
  for (let i = 0; i < n; i++) {
    for (let k = inStart[i]; k < inStart[i + 1]; k++) {
      const j = tmpIdx[k];
      const pos = fill[j]++;
      outIdx[pos] = i;
      outW[pos] = tmpW[k];
    }
  }
  return { n, radius: R, outOffsets, outIdx, outW, totalW };
}

/** Grille de hachage en plan (x, z), périodique en x pour la tribune. */
export class PlanGrid {
  private cell: number;
  private minX: number;
  private minZ: number;
  private nxCells: number;
  private nzCells: number;
  private start: Int32Array;
  private items: Int32Array;
  private periodic: number;

  constructor(private L: SeatLayout, cell: number) {
    this.cell = cell;
    this.periodic = L.periodicLength;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < L.n; i++) {
      minX = Math.min(minX, L.px[i]); maxX = Math.max(maxX, L.px[i]);
      minZ = Math.min(minZ, L.pz[i]); maxZ = Math.max(maxZ, L.pz[i]);
    }
    if (this.periodic > 0) { minX = 0; maxX = this.periodic - 1e-6; }
    this.minX = minX;
    this.minZ = minZ;
    this.nxCells = Math.max(1, Math.floor((maxX - minX) / cell) + 1);
    this.nzCells = Math.max(1, Math.floor((maxZ - minZ) / cell) + 1);
    if (this.periodic > 0) {
      // En périodique, la maille doit diviser la période pour que le repliement reste exact.
      this.nxCells = Math.max(1, Math.floor(this.periodic / cell));
      this.cell = Math.max(cell, this.periodic / this.nxCells);
    }
    const nc = this.nxCells * this.nzCells;
    const counts = new Int32Array(nc + 1);
    const cellOf = new Int32Array(L.n);
    for (let i = 0; i < L.n; i++) {
      const c = this.cellIndex(this.cx(L.px[i]), this.cz(L.pz[i]));
      cellOf[i] = c;
      counts[c + 1]++;
    }
    for (let c = 0; c < nc; c++) counts[c + 1] += counts[c];
    this.start = counts;
    const fill = counts.slice(0, nc);
    this.items = new Int32Array(L.n);
    for (let i = 0; i < L.n; i++) this.items[fill[cellOf[i]]++] = i;
  }

  private cx(x: number): number {
    if (this.periodic > 0) {
      const xp = ((x % this.periodic) + this.periodic) % this.periodic;
      return Math.min(this.nxCells - 1, Math.floor(xp / this.cell));
    }
    return Math.min(this.nxCells - 1, Math.max(0, Math.floor((x - this.minX) / this.cell)));
  }
  private cz(z: number): number {
    return Math.min(this.nzCells - 1, Math.max(0, Math.floor((z - this.minZ) / this.cell)));
  }
  private cellIndex(ix: number, iz: number): number {
    return iz * this.nxCells + ix;
  }

  forEachCandidate(x: number, z: number, fn: (j: number) => void): void {
    const ix0 = this.cx(x);
    const iz0 = this.cz(z);
    const seen = this.periodic > 0 && this.nxCells < 3 ? new Set<number>() : null;
    for (let dz = -1; dz <= 1; dz++) {
      const iz = iz0 + dz;
      if (iz < 0 || iz >= this.nzCells) continue;
      for (let dx = -1; dx <= 1; dx++) {
        let ix = ix0 + dx;
        if (this.periodic > 0) ix = (ix + this.nxCells) % this.nxCells;
        else if (ix < 0 || ix >= this.nxCells) continue;
        const c = this.cellIndex(ix, iz);
        if (seen) { if (seen.has(c)) continue; seen.add(c); }
        for (let k = this.start[c]; k < this.start[c + 1]; k++) fn(this.items[k]);
      }
    }
  }

  /** Siège le plus proche d'un point du plan (recherche locale, puis repli global si besoin). */
  nearest(x: number, z: number): number {
    let best = -1;
    let bestD = Infinity;
    this.forEachCandidate(x, z, (j) => {
      const d = (this.L.px[j] - x) ** 2 + (this.L.pz[j] - z) ** 2;
      if (d < bestD) { bestD = d; best = j; }
    });
    if (best < 0) {
      for (let j = 0; j < this.L.n; j++) {
        const d = (this.L.px[j] - x) ** 2 + (this.L.pz[j] - z) ** 2;
        if (d < bestD) { bestD = d; best = j; }
      }
    }
    return best;
  }
}

// ---------------------------------------------------------------------------
// Outils géométriques
// ---------------------------------------------------------------------------
function arcTable(A: number, B: number, samples: number): { cum: Float64Array; total: number } {
  const cum = new Float64Array(samples + 1);
  let px = A, pz = 0;
  for (let k = 1; k <= samples; k++) {
    const b = (2 * Math.PI * k) / samples;
    const x = A * Math.cos(b), z = B * Math.sin(b);
    cum[k] = cum[k - 1] + Math.hypot(x - px, z - pz);
    px = x; pz = z;
  }
  return { cum, total: cum[samples] };
}

function betaAtArc(cum: Float64Array, s: number, samples: number): number {
  let lo = 0, hi = samples;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid;
  }
  const f = (s - cum[lo]) / Math.max(1e-12, cum[hi] - cum[lo]);
  return ((lo + f) / samples) * 2 * Math.PI;
}

function sectorBoundaries(A: number, B: number, sectors: number, samples: number): number[] {
  const { cum, total } = arcTable(A, B, samples);
  const out: number[] = [];
  for (let k = 0; k < sectors; k++) out.push(betaAtArc(cum, (k * total) / sectors, samples));
  return out;
}

function sectorOf(beta: number, boundaries: number[]): number {
  let s = 0;
  for (let k = 0; k < boundaries.length; k++) if (beta >= boundaries[k]) s = k;
  return s;
}

function nearestIndex(betas: Float64Array, target: number): number {
  let best = 0, bestD = Infinity;
  for (let k = 0; k < betas.length; k++) {
    let d = Math.abs(betas[k] - target);
    d = Math.min(d, 2 * Math.PI - d);
    if (d < bestD) { bestD = d; best = k; }
  }
  return best;
}

/** Différence angulaire ramenée dans [-π, π). */
export function wrapAngle(a: number): number {
  return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
}
