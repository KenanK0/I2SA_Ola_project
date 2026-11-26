/**
 * La sortie : piétons à forces sociales, deux scènes vues de dessus (plan x, y en mètres).
 *
 *  - Vomitoire (porte étroite) : Helbing, Farkas, Vicsek 2000 (cond-mat/0009448), éq. (1) à (3) :
 *      m dv_i/dt = m (v0 e0_i − v_i) / τ + Σ_j f_ij + Σ_W f_iW
 *      f_ij = { A exp[(r_ij − d_ij)/B] + k g(r_ij − d_ij) } n_ij + κ g(r_ij − d_ij) Δv^t_ji t_ij
 *      f_iW = { A exp[(r_i − d_iW)/B] + k g(r_i − d_iW) } n_iW − κ g(r_i − d_iW) (v_i · t_iW) t_iW
 *    g(x) = x si x > 0, 0 sinon (contact physique seulement).
 *
 *  - Coursive (couloir à contresens) : Helbing, Molnár 1995 (cond-mat/9805244), éq. (2) à (6) :
 *      dv_α/dt = (v0 e_α − v_α)/τ + Σ_β w(e_α, −f_αβ) f_αβ + Σ_B f_αB
 *      f_αβ = −∇ V0 exp(−b/σ),  2b = sqrt((|r| + |r − v_β Δt e_β|)² − (v_β Δt)²)   (ellipse orientée)
 *      f_αB = −∇ U0 exp(−|r_αB|/R),  w = 1 dans l'angle de vue 2φ, c sinon ; |v| ≤ vmax = 1,3 v0.
 *
 * Recherche des voisins : grille de hachage spatial, forces limitées à un rayon de coupure.
 */
import { CROWD } from "./config";
import { Rng } from "./rng";

export type CrowdScene = "vomitoire" | "coursive";

export interface Wall {
  ax: number; ay: number; bx: number; by: number;
}

export interface CrowdState {
  n: number;
  x: Float64Array; y: Float64Array;
  vx: Float64Array; vy: Float64Array;
  r: Float32Array;
  v0: Float32Array;
  /** Sens de marche dans la coursive (+1 vers la droite, −1 vers la gauche) ; 1 au vomitoire. */
  dir: Int8Array;
  /** 1 si la personne est encore dans la scène (vomitoire : pas encore sortie). */
  alive: Uint8Array;
  /** Vomitoire : force de contact subie (N), somme des k·g(r_ij − d_ij) des éq. (2) et (3). */
  pressure: Float32Array;
}

// ---------------------------------------------------------------------------
// Grille de hachage spatial
// ---------------------------------------------------------------------------
export class SpatialHash {
  private head: Int32Array;
  private next: Int32Array;
  readonly nx: number;
  readonly ny: number;
  private cellX: number;
  constructor(readonly minX: number, readonly minY: number, readonly maxX: number, readonly maxY: number, readonly cell: number, capacity: number, readonly periodicX = 0) {
    // En périodique, la maille en x divise exactement la période (cases voisines exactes au raccord).
    this.nx = periodicX ? Math.max(1, Math.floor((maxX - minX) / cell)) : Math.max(1, Math.ceil((maxX - minX) / cell));
    this.cellX = periodicX ? (maxX - minX) / this.nx : cell;
    this.ny = Math.max(1, Math.ceil((maxY - minY) / cell));
    this.head = new Int32Array(this.nx * this.ny);
    this.next = new Int32Array(capacity);
  }
  private cx(x: number): number { return Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.minX) / this.cellX))); }
  private cy(y: number): number { return Math.min(this.ny - 1, Math.max(0, Math.floor((y - this.minY) / this.cell))); }
  build(s: CrowdState): void {
    this.head.fill(-1);
    for (let i = 0; i < s.n; i++) {
      if (!s.alive[i]) continue;
      const c = this.cy(s.y[i]) * this.nx + this.cx(s.x[i]);
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
  }
  /** Appelle fn(j) pour les personnes des cases voisines de (x, y). */
  forNear(x: number, y: number, fn: (j: number) => void): void {
    const ix = this.cx(x), iy = this.cy(y);
    for (let dy = -1; dy <= 1; dy++) {
      const yy = iy + dy;
      if (yy < 0 || yy >= this.ny) continue;
      for (let dx = -1; dx <= 1; dx++) {
        let xx = ix + dx;
        if (this.periodicX) xx = (xx + this.nx) % this.nx;
        else if (xx < 0 || xx >= this.nx) continue;
        for (let j = this.head[yy * this.nx + xx]; j >= 0; j = this.next[j]) fn(j);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Scènes
// ---------------------------------------------------------------------------
export interface VomitoireOptions { count: number; doorWidth: number; desiredSpeed: number; seed: number }
export interface CoursiveOptions {
  width: number; length: number; density: number; seed: number;
  /** « aleatoire » : on rentre au bout de départ à une position latérale tirée au hasard (papier) ;
   *  « periodique » : on rentre à la même position latérale (couloir refermé sur lui-même). */
  reentry?: "aleatoire" | "periodique";
}

export class CrowdSim {
  readonly scene: CrowdScene;
  s: CrowdState;
  walls: Wall[] = [];
  t = 0;
  dt: number;
  /** Instants de sortie (vomitoire), pour le débit. */
  exits: number[] = [];
  /** Passages de bout de couloir (coursive), pour le débit. */
  passages: number[] = [];
  reentry: "aleatoire" | "periodique" = "aleatoire";
  /** Géométrie utile au rendu et aux mesures. */
  geom: { width: number; height: number; doorY0: number; doorY1: number; doorX: number; length: number; corridorWidth: number };
  private hash: SpatialHash;
  private ax: Float64Array;
  private ay: Float64Array;
  private rng: Rng;
  private cosHalfSight: number;

  private constructor(scene: CrowdScene, n: number, dt: number, seed: number) {
    this.scene = scene;
    this.dt = dt;
    this.rng = new Rng(seed);
    this.s = {
      n, x: new Float64Array(n), y: new Float64Array(n), vx: new Float64Array(n), vy: new Float64Array(n),
      r: new Float32Array(n), v0: new Float32Array(n), dir: new Int8Array(n), alive: new Uint8Array(n),
      pressure: new Float32Array(n),
    };
    this.ax = new Float64Array(n);
    this.ay = new Float64Array(n);
    this.geom = { width: 0, height: 0, doorY0: 0, doorY1: 0, doorX: 0, length: 0, corridorWidth: 0 };
    this.hash = new SpatialHash(0, 0, 1, 1, 1, n);
    const half = (CROWD.corridor.sightAngle / 2) * (Math.PI / 180);
    this.cosHalfSight = Math.cos(half);
  }

  /** Salle de 15 × 15 m, porte au milieu du mur de droite (Helbing et al. 2000, fig. 1). */
  static vomitoire(o: VomitoireOptions): CrowdSim {
    const P = CROWD.door;
    const sim = new CrowdSim("vomitoire", o.count, P.dt, o.seed);
    const size = P.roomSize;
    const y0 = size / 2 - o.doorWidth / 2, y1 = size / 2 + o.doorWidth / 2;
    sim.geom = { width: size + 4, height: size, doorY0: y0, doorY1: y1, doorX: size, length: size, corridorWidth: size };
    sim.walls = [
      { ax: 0, ay: 0, bx: size, by: 0 },
      { ax: 0, ay: size, bx: size, by: size },
      { ax: 0, ay: 0, bx: 0, by: size },
      { ax: size, ay: 0, bx: size, by: y0 },
      { ax: size, ay: y1, bx: size, by: size },
    ];
    sim.hash = new SpatialHash(-1, -1, size + 6, size + 1, P.cutoff + 2 * P.radiusMax, o.count);
    const rng = sim.rng;
    const s = sim.s;
    // Placement aléatoire sans recouvrement (au plus 200 essais par personne).
    for (let i = 0; i < s.n; i++) {
      s.r[i] = rng.uniform(P.radiusMin, P.radiusMax);
      s.v0[i] = o.desiredSpeed;
      s.dir[i] = 1;
      s.alive[i] = 1;
      for (let tries = 0; tries < 200; tries++) {
        const x = rng.uniform(s.r[i] + 0.05, size - s.r[i] - 0.05);
        const y = rng.uniform(s.r[i] + 0.05, size - s.r[i] - 0.05);
        let ok = true;
        for (let j = 0; j < i && ok; j++) if ((s.x[j] - x) ** 2 + (s.y[j] - y) ** 2 < (s.r[j] + s.r[i] + 0.02) ** 2) ok = false;
        if (ok || tries === 199) { s.x[i] = x; s.y[i] = y; break; }
      }
    }
    return sim;
  }

  /** Couloir de largeur W, deux flux opposés, réinjection aux extrémités (Helbing et Molnár 1995). */
  static coursive(o: CoursiveOptions): CrowdSim {
    const C = CROWD.corridor;
    const n = Math.max(2, Math.round(o.density * o.width * o.length));
    const sim = new CrowdSim("coursive", n, C.dt, o.seed);
    sim.reentry = o.reentry ?? "aleatoire";
    sim.geom = { width: o.length, height: o.width, doorY0: 0, doorY1: 0, doorX: 0, length: o.length, corridorWidth: o.width };
    sim.walls = [
      { ax: -1000, ay: 0, bx: 1000, by: 0 },
      { ax: -1000, ay: o.width, bx: 1000, by: o.width },
    ];
    sim.hash = new SpatialHash(0, -1, o.length, o.width + 1, C.cutoff, n, 1);
    const rng = sim.rng;
    const s = sim.s;
    for (let i = 0; i < n; i++) {
      s.r[i] = C.R; // rayon du noyau dur (rendu, mesures)
      s.v0[i] = Math.max(0.3, rng.normal(C.v0Mean, C.v0Sd));
      s.dir[i] = i % 2 === 0 ? 1 : -1;
      s.alive[i] = 1;
      s.x[i] = rng.uniform(0, o.length);
      s.y[i] = rng.uniform(0.3, o.width - 0.3);
      s.vx[i] = s.dir[i] * s.v0[i];
    }
    return sim;
  }

  step(): void {
    if (this.scene === "vomitoire") this.stepDoor();
    else this.stepCorridor();
    this.t += this.dt;
  }

  // -------------------------------------------------------------------------------------------
  // Vomitoire : Helbing, Farkas, Vicsek 2000
  // -------------------------------------------------------------------------------------------
  private stepDoor(): void {
    const P = CROWD.door;
    const s = this.s;
    const { ax, ay } = this;
    const m = P.mass, tau = P.tau, A = P.A, B = P.B, k = P.k, kappa = P.kappa;
    const cut = P.cutoff;
    const g = this.geom;
    const doorCx = g.doorX;
    this.hash.build(s);
    for (let i = 0; i < s.n; i++) {
      if (!s.alive[i]) continue;
      // direction désirée : vers la porte (le point le plus proche de l'ouverture), puis tout droit
      let ex: number, ey: number;
      if (s.x[i] >= g.doorX - 0.05) { ex = 1; ey = 0; }
      else {
        // point visé : le point de l'ouverture le plus proche (marge d'un rayon de chaque côté)
        const ty = Math.min(g.doorY1 - s.r[i], Math.max(g.doorY0 + s.r[i], s.y[i]));
        const dx = doorCx - s.x[i], dy = ty - s.y[i];
        const l = Math.hypot(dx, dy) || 1;
        ex = dx / l; ey = dy / l;
      }
      let fx = (m * (s.v0[i] * ex - s.vx[i])) / tau;
      let fy = (m * (s.v0[i] * ey - s.vy[i])) / tau;
      const xi = s.x[i], yi = s.y[i], ri = s.r[i];
      let contact = 0;
      this.hash.forNear(xi, yi, (j) => {
        if (j === i) return;
        const dx = xi - s.x[j], dy = yi - s.y[j];
        const d = Math.hypot(dx, dy);
        const rij = ri + s.r[j];
        if (d - rij > cut || d < 1e-9) return;
        const nx = dx / d, ny = dy / d;
        const overlap = rij - d;
        const gOv = overlap > 0 ? overlap : 0;
        const rep = A * Math.exp(overlap / B) + k * gOv;
        fx += rep * nx;
        fy += rep * ny;
        contact += k * gOv;
        if (gOv > 0) {
          const tx = -ny, ty = nx;
          const dvt = (s.vx[j] - s.vx[i]) * tx + (s.vy[j] - s.vy[i]) * ty;
          fx += kappa * gOv * dvt * tx;
          fy += kappa * gOv * dvt * ty;
        }
      });
      for (const w of this.walls) {
        const c = closestOnSegment(xi, yi, w);
        const dx = xi - c.x, dy = yi - c.y;
        const d = Math.hypot(dx, dy);
        if (d - ri > cut || d < 1e-9) continue;
        const nx = dx / d, ny = dy / d;
        const overlap = ri - d;
        const gOv = overlap > 0 ? overlap : 0;
        const rep = A * Math.exp(overlap / B) + k * gOv;
        fx += rep * nx;
        fy += rep * ny;
        contact += k * gOv;
        if (gOv > 0) {
          const tx = -ny, ty = nx;
          const vt = s.vx[i] * tx + s.vy[i] * ty;
          fx -= kappa * gOv * vt * tx;
          fy -= kappa * gOv * vt * ty;
        }
      }
      ax[i] = fx / m;
      ay[i] = fy / m;
      s.pressure[i] = 0.9 * s.pressure[i] + 0.1 * contact; // lissée sur quelques pas, pour le rendu
    }
    // Euler semi-implicite
    const dt = this.dt;
    for (let i = 0; i < s.n; i++) {
      if (!s.alive[i]) continue;
      s.vx[i] += ax[i] * dt;
      s.vy[i] += ay[i] * dt;
      s.x[i] += s.vx[i] * dt;
      s.y[i] += s.vy[i] * dt;
      if (s.x[i] > g.doorX + 1.5) {
        s.alive[i] = 0;
        this.exits.push(this.t);
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Coursive : Helbing et Molnár 1995
  // -------------------------------------------------------------------------------------------
  private stepCorridor(): void {
    const C = CROWD.corridor;
    const s = this.s;
    const { ax, ay } = this;
    const L = this.geom.length, W = this.geom.corridorWidth;
    const V0 = C.V0, sigma = C.sigma, U0 = C.U0, Rw = C.R, Dt = C.stepTime, cOut = C.outOfSight;
    const cut = C.cutoff;
    this.hash.build(s);
    for (let a = 0; a < s.n; a++) {
      const ex = s.dir[a], ey = 0;
      let fx = (s.v0[a] * ex - s.vx[a]) / C.tau;
      let fy = (s.v0[a] * ey - s.vy[a]) / C.tau;
      const xa = s.x[a], ya = s.y[a];
      // direction de marche réelle pour l'angle de vue (direction désirée e_α, éq. 3)
      this.hash.forNear(xa, ya, (b) => {
        if (b === a) return;
        let rx = xa - s.x[b];
        const ry = ya - s.y[b];
        rx -= L * Math.round(rx / L); // couloir périodique en longueur
        const r1 = Math.hypot(rx, ry);
        if (r1 > cut || r1 < 1e-6) return;
        // pas de β dans sa direction désirée : s_β = v_β Δt (éq. 4)
        const speedB = Math.hypot(s.vx[b], s.vy[b]);
        const step = speedB * Dt;
        const ebx = speedB > 1e-6 ? s.vx[b] / speedB : s.dir[b];
        const eby = speedB > 1e-6 ? s.vy[b] / speedB : 0;
        const qx = rx - step * ebx, qy = ry - step * eby;
        const r2 = Math.hypot(qx, qy);
        const sum = r1 + r2;
        const bb = 0.5 * Math.sqrt(Math.max(1e-12, sum * sum - step * step));
        // f = −∇_r V(b) = (V0/σ) e^{−b/σ} ∇b ;  ∇b = (r1 + r2)/(4b) · (r/r1 + (r − s e)/r2)
        const coef = (V0 / sigma) * Math.exp(-bb / sigma) * (sum / (4 * bb));
        let gx = coef * (rx / r1 + (r2 > 1e-9 ? qx / r2 : 0));
        let gy = coef * (ry / r1 + (r2 > 1e-9 ? qy / r2 : 0));
        // angle de vue : la source est-elle devant (e_α · (−f) ≥ |f| cos φ) ?
        const fl = Math.hypot(gx, gy);
        if (fl > 0 && ex * -gx + ey * -gy < fl * this.cosHalfSight) { gx *= cOut; gy *= cOut; }
        fx += gx;
        fy += gy;
      });
      // murs du couloir (y = 0 et y = W) : U0 exp(−d/R), éq. (5)
      const d0 = Math.max(1e-3, ya), d1 = Math.max(1e-3, W - ya);
      fy += (U0 / Rw) * Math.exp(-d0 / Rw);
      fy -= (U0 / Rw) * Math.exp(-d1 / Rw);
      ax[a] = fx;
      ay[a] = fy;
    }
    const dt = this.dt;
    for (let a = 0; a < s.n; a++) {
      s.vx[a] += ax[a] * dt;
      s.vy[a] += ay[a] * dt;
      // vitesse plafonnée à vmax = 1,3 v0 (éq. 6)
      const vmax = C.vMaxFactor * s.v0[a];
      const sp = Math.hypot(s.vx[a], s.vy[a]);
      if (sp > vmax) { s.vx[a] *= vmax / sp; s.vy[a] *= vmax / sp; }
      s.x[a] += s.vx[a] * dt;
      s.y[a] += s.vy[a] * dt;
      if (s.y[a] < 0.05) { s.y[a] = 0.05; if (s.vy[a] < 0) s.vy[a] = 0; }
      if (s.y[a] > W - 0.05) { s.y[a] = W - 0.05; if (s.vy[a] > 0) s.vy[a] = 0; }
      // Bouts du couloir. Franchir le bout d'arrivée dans son sens de marche, c'est sortir : on rentre par
      // son bout de départ, à une position latérale tirée au hasard (« Pedestrians enter the walkway at
      // the ends at random positions », p. 7). Être repoussé en arrière par la foule n'est pas une sortie :
      // on reste à la même position latérale, de l'autre côté du raccord.
      if (s.x[a] >= L || s.x[a] < 0) {
        const forward = (s.x[a] >= L && s.dir[a] > 0) || (s.x[a] < 0 && s.dir[a] < 0);
        s.x[a] = s.x[a] >= L ? s.x[a] - L : s.x[a] + L;
        if (forward) {
          this.passages.push(this.t);
          if (this.reentry === "aleatoire") {
            s.y[a] = this.rng.uniform(0.3, W - 0.3);
            s.vy[a] = 0;
          }
        }
      }
    }
  }

  /** Personnes encore dans la salle (vomitoire). */
  remaining(): number {
    let c = 0;
    for (let i = 0; i < this.s.n; i++) c += this.s.alive[i];
    return c;
  }
}

function closestOnSegment(px: number, py: number, w: Wall): { x: number; y: number } {
  const dx = w.bx - w.ax, dy = w.by - w.ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - w.ax) * dx + (py - w.ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return { x: w.ax + t * dx, y: w.ay + t * dy };
}

// ---------------------------------------------------------------------------
// Mesures
// ---------------------------------------------------------------------------
/** Débit (personnes/s) : sorties dans la fenêtre [t − window, t]. */
export function flowRate(events: number[], t: number, window: number): number {
  let c = 0;
  for (let k = events.length - 1; k >= 0 && events[k] >= t - window; k--) c++;
  return c / window;
}

/**
 * Indicateur de files (choix du projet) : pour chaque piéton, on regarde les autres piétons de la
 * même bande latérale (écart en travers inférieur à `band` mètres, sur toute la longueur du couloir)
 * et on compte la part de ceux qui vont dans le même sens. Moyenne sur tous les piétons.
 * Deux flux égaux mélangés au hasard donnent 0,5 ; des files parfaites donnent 1.
 * (Variante en bande de « la part des voisins proches qui vont dans le même sens » : à faible
 * densité, les voisins les plus proches sont souvent ceux que l'on croise, même dans des files.)
 */
export function laneIndex(sim: CrowdSim, band = 0.4): number {
  const s = sim.s;
  let total = 0, counted = 0;
  for (let a = 0; a < s.n; a++) {
    let same = 0, all = 0;
    for (let b = 0; b < s.n; b++) {
      if (a === b || Math.abs(s.y[a] - s.y[b]) >= band) continue;
      all++;
      if (s.dir[a] === s.dir[b]) same++;
    }
    if (all > 0) { total += same / all; counted++; }
  }
  return counted ? total / counted : NaN;
}

/**
 * Profil latéral du sens de marche, accumulé dans le temps, pour compter les files (choix du projet,
 * pour comparer à Helbing et Molnár 1995, fig. 3) :
 *  - la largeur est découpée en bandes de 0,5 m ; chaque échantillon ajoute le sens (+1 / −1) des
 *    piétons de chaque bande ; on garde les échantillons des `window` dernières secondes ;
 *  - le profil est lissé sur 3 bandes (1,5 m) ;
 *  - une file est une suite de bandes de même signe large d'au moins 1 m ; les suites plus étroites
 *    sont ignorées (elles reflètent des croisements, pas des files).
 */
export class LaneProfile {
  private samples: Float64Array[] = [];
  private times: number[] = [];
  readonly bins: number;
  constructor(readonly width: number, readonly window = 10, readonly bin = 0.5) {
    this.bins = Math.max(1, Math.round(width / bin));
  }
  add(sim: CrowdSim): void {
    const s = sim.s;
    const p = new Float64Array(this.bins);
    for (let a = 0; a < s.n; a++) {
      const k = Math.min(this.bins - 1, Math.max(0, Math.floor((s.y[a] / this.width) * this.bins)));
      p[k] += s.dir[a];
    }
    this.samples.push(p);
    this.times.push(sim.t);
    while (this.times.length > 1 && this.times[0] < sim.t - this.window) { this.times.shift(); this.samples.shift(); }
  }
  /** Profil moyen lissé. */
  profile(): Float64Array {
    const nb = this.bins;
    const sum = new Float64Array(nb);
    for (const p of this.samples) for (let k = 0; k < nb; k++) sum[k] += p[k];
    const out = new Float64Array(nb);
    for (let k = 0; k < nb; k++) {
      let v = 0, c = 0;
      for (let d = -1; d <= 1; d++) if (k + d >= 0 && k + d < nb) { v += sum[k + d]; c++; }
      out[k] = v / c / Math.max(1, this.samples.length);
    }
    return out;
  }
  lanes(): number {
    const pr = this.profile();
    const minRun = Math.max(1, Math.round(1 / this.bin));
    const runs: { sign: number; len: number }[] = [];
    for (let k = 0; k < pr.length; k++) {
      const sg = Math.sign(pr[k]);
      if (sg === 0) continue;
      if (runs.length && runs[runs.length - 1].sign === sg) runs[runs.length - 1].len++;
      else runs.push({ sign: sg, len: 1 });
    }
    // on ignore les suites trop étroites, puis on fusionne les voisines de même sens
    const kept: number[] = [];
    for (const r of runs) {
      if (r.len < minRun) continue;
      if (kept.length && kept[kept.length - 1] === r.sign) continue;
      kept.push(r.sign);
    }
    return kept.length;
  }
}

/** Nombre de files sur un seul instantané (bruité ; préférer LaneProfile). */
export function laneCount(sim: CrowdSim, bin = 0.5): number {
  const lp = new LaneProfile(sim.geom.corridorWidth, 1, bin);
  lp.add(sim);
  return lp.lanes();
}
