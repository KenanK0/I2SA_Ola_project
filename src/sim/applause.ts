/**
 * Les applaudissements : oscillateurs de Kuramoto (Néda et al. 2000).
 *
 *   dφ_k/dt = ω_k + K q sin(ψ − φ_k),   q e^{iψ} = moyenne des e^{iφ_j}   (champ moyen, coût O(N))
 *
 * Un claquement a lieu quand φ_k franchit 2π. Chaque agent a deux pulsations propres :
 *   mode I (rapide)  ω_I,k ~ N(ω̄, D)
 *   mode II (lent)   ω_II,k = ω̄ / rapportPériodes + (ω_I,k − ω̄) / rapportDispersions
 * et un « tempo » m_k ∈ [0, 1] : ω_k = ω_II,k + m_k (ω_I,k − ω_II,k).
 *
 * Scénarios :
 *   protocole : basculement imposé du papier (périodes doublées à t1, retour linéaire de t2 à t3) ;
 *   emergent  : règles locales (hypothèses du projet, décision Q7)
 *     1. un agent en mode rapide (tempo ≥ 0,5) passe en mode lent (tempo = 0) avec la
 *        probabilité (p + g·x)·dt ; g = 0 : hypothèse H1 ; g > 0 : hypothèse H2, où x est la
 *        synchronie perçue q (H2a) ou la part des voisins en mode lent (H2b) ;
 *     2. si le bruit perçu (moyenne sur 3 s) est inférieur à son envie, il accélère (m_k augmente
 *        de dt / T_acc). L'envie décroît avec le temps ; sous un seuil, l'agent s'arrête.
 *   libre : tout le monde reste en mode rapide (pour mesurer q(K) par mode).
 *
 * Régimes de couplage (décision Q13) :
 *   champMoyen : tout le monde entend tout le monde, sans délai (salle de concert, papier) ;
 *   local      : le stade est découpé en secteurs ; chaque secteur entend les autres avec un
 *                délai d/c_son et une atténuation 1 / (1 + (d/d0)²).
 *
 * Intégration : méthode de Heun (ordre 2). Les rotations de phase utilisent un développement
 * limité (|Δφ| ≤ 0,3 rad par pas) pour éviter sin/cos par agent ; (cos φ, sin φ) est renormalisé.
 */
import { Rng } from "./rng";

export type ApplauseScenario = "emergent" | "protocole" | "libre";
export type ApplauseRegime = "champMoyen" | "local";

export interface ApplauseParams {
  /** Pulsation moyenne du mode I (rad/s), dispersion D (rad/s) et couplage K (1/s), unités du papier. */
  omegaMean: number;
  dispersion: number;
  K: number;
  periodRatio: number;
  dispersionRatio: number;
  dt: number;
  noiseWindow: number;
  scenario: ApplauseScenario;
  regime: ApplauseRegime;
  /** Protocole imposé : instants (s) dans l'unité de temps du papier. */
  protocol: { doubleAt: number; rampFrom: number; rampTo: number };
  emergent: {
    switchRate: number;
    imitationGain: number;
    /** Ce que l'on imite : la synchronie perçue q (H2a) ou la part de voisins en mode lent (H2b). */
    imitationOf: "synchronie" | "mode";
    /** H2 : un agent lent satisfait (bruit ≥ envie) revient vers son rythme lent. */
    relaxWhenSatisfied: boolean;
    /** Temps minimal passé en mode lent avant de réagir au bruit (s), 0 = H1 telle quelle. */
    patience: number;
    accelTime: number;
    desireLo: number;
    desireHi: number;
    desireDecay: number;
    stopBelow: number;
  };
  userWeight: number;
}

export interface LocalGeometry {
  /** Secteur de chaque agent. */
  sectorOf: Uint16Array;
  /** Nombre de secteurs. */
  sectors: number;
  /** Délai (en pas) et poids entre secteurs, matrices S×S à plat (récepteur s, émetteur s'). */
  delaySteps: Int32Array;
  weight: Float64Array;
}

export class ApplauseSim {
  readonly n: number;
  readonly phase: Float64Array;
  private cosP: Float64Array;
  private sinP: Float64Array;
  readonly omegaI: Float64Array;
  readonly omegaII: Float64Array;
  readonly tempo: Float64Array;
  readonly desire: Float64Array;
  readonly clapping: Uint8Array;
  /** Mode déclaré de l'agent : 1 = lent (mode II, ou en train d'accélérer depuis le mode II), 0 = rapide. */
  readonly slowMode: Uint8Array;
  /** Instant du passage en mode lent (s). */
  private slowSince: Float32Array;
  /** Instant du dernier claquement de chaque agent (s), pour le rendu. */
  readonly lastClap: Float32Array;
  t = 0;
  steps = 0;
  /** Paramètre d'ordre global q et phase moyenne ψ (agents qui applaudissent). */
  q = 0;
  psi = 0;
  /** Claquements au dernier pas. */
  clapsLastStep = 0;
  /** Bruit perçu (claquements par seconde et par spectateur, moyenne glissante). */
  noise = 0;
  private rng: Rng;
  private noiseBuf: Float64Array;
  private noiseHead = 0;
  private noiseSum = 0;
  // champ moyen : intermédiaires de Heun
  private dphi1: Float64Array;
  // régime local
  private local: LocalGeometry | null = null;
  private secRe: Float64Array = new Float64Array(0);
  private secIm: Float64Array = new Float64Array(0);
  private secCount: Float64Array = new Float64Array(0);
  private secHistRe: Float64Array = new Float64Array(0);
  private secHistIm: Float64Array = new Float64Array(0);
  private secHistN: Float64Array = new Float64Array(0);
  private secHistClaps: Float64Array = new Float64Array(0);
  private histLen = 1;
  private fieldRe: Float64Array = new Float64Array(0);
  private fieldIm: Float64Array = new Float64Array(0);
  private secNoiseNow: Float64Array = new Float64Array(0);
  private secNoiseBuf: Float64Array = new Float64Array(0);
  private secNoiseSum: Float64Array = new Float64Array(0);
  private secClapsStep: Float64Array = new Float64Array(0);
  /** Synchronie perçue par secteur (régime local), pour l'imitation. */
  secQ: Float64Array = new Float64Array(0);
  // utilisateur (barre espace)
  private userLast = -Infinity;
  private userPeriod = 0;

  constructor(n: number, public params: ApplauseParams, seed: number, local?: LocalGeometry) {
    this.n = n;
    this.phase = new Float64Array(n);
    this.cosP = new Float64Array(n);
    this.sinP = new Float64Array(n);
    this.omegaI = new Float64Array(n);
    this.omegaII = new Float64Array(n);
    this.tempo = new Float64Array(n);
    this.desire = new Float64Array(n);
    this.clapping = new Uint8Array(n);
    this.slowMode = new Uint8Array(n);
    this.slowSince = new Float32Array(n);
    this.lastClap = new Float32Array(n).fill(-10);
    this.dphi1 = new Float64Array(n);
    this.rng = new Rng(seed);
    this.noiseBuf = new Float64Array(Math.max(1, Math.round(params.noiseWindow / params.dt)));
    if (local) this.setLocal(local);
    this.reset(seed);
  }

  setLocal(local: LocalGeometry | null): void {
    this.local = local;
    if (!local) return;
    const S = local.sectors;
    let maxDelay = 0;
    for (let k = 0; k < local.delaySteps.length; k++) maxDelay = Math.max(maxDelay, local.delaySteps[k]);
    this.histLen = maxDelay + 2;
    this.secRe = new Float64Array(S);
    this.secIm = new Float64Array(S);
    this.secCount = new Float64Array(S);
    this.secHistRe = new Float64Array(S * this.histLen);
    this.secHistIm = new Float64Array(S * this.histLen);
    this.secHistN = new Float64Array(S * this.histLen);
    this.secHistClaps = new Float64Array(S * this.histLen);
    this.fieldRe = new Float64Array(S);
    this.fieldIm = new Float64Array(S);
    this.secNoiseNow = new Float64Array(S);
    this.secNoiseBuf = new Float64Array(S * this.noiseBuf.length);
    this.secNoiseSum = new Float64Array(S);
    this.secClapsStep = new Float64Array(S);
    this.secQ = new Float64Array(S);
  }

  /** Fréquence moyenne du mode I (claquements/s), unité du bruit et de l'envie. */
  get modeIRate(): number {
    return this.params.omegaMean / (2 * Math.PI);
  }

  reset(seed: number): void {
    const p = this.params;
    this.rng = new Rng(seed);
    const rng = this.rng;
    const minOmega = 0.15 * p.omegaMean;
    for (let k = 0; k < this.n; k++) {
      const wI = Math.max(minOmega, rng.normal(p.omegaMean, p.dispersion));
      this.omegaI[k] = wI;
      this.phase[k] = rng.uniform(0, 2 * Math.PI);
      this.cosP[k] = Math.cos(this.phase[k]);
      this.sinP[k] = Math.sin(this.phase[k]);
      this.tempo[k] = 1;
      this.desire[k] = rng.uniform(p.emergent.desireLo, p.emergent.desireHi) * this.modeIRate;
      this.clapping[k] = 1;
      this.slowMode[k] = 0;
      this.lastClap[k] = -10;
    }
    this.recomputeSlow();
    this.t = 0;
    this.steps = 0;
    this.q = 0;
    this.psi = 0;
    this.clapsLastStep = 0;
    this.noiseBuf.fill(0);
    this.noiseHead = 0;
    this.noiseSum = 0;
    this.noise = this.modeIRate; // on part d'un régime de mode I établi
    for (let k = 0; k < this.noiseBuf.length; k++) this.noiseBuf[k] = this.modeIRate * this.params.dt;
    this.noiseSum = this.modeIRate * this.params.dt * this.noiseBuf.length;
    if (this.local) {
      this.secHistRe.fill(0); this.secHistIm.fill(0); this.secHistN.fill(0); this.secHistClaps.fill(0);
      this.secNoiseBuf.fill(this.modeIRate * this.params.dt);
      this.secNoiseSum.fill(this.modeIRate * this.params.dt * this.noiseBuf.length);
      this.secQ.fill(0);
    }
    this.userLast = -Infinity;
    this.userPeriod = 0;
  }

  /** Recalcule ω_II à partir de ω_I (après un changement du rapport des dispersions). */
  recomputeSlow(): void {
    const p = this.params;
    const minOmega = 0.05 * p.omegaMean;
    for (let k = 0; k < this.n; k++) {
      this.omegaII[k] = Math.max(minOmega, p.omegaMean / p.periodRatio + (this.omegaI[k] - p.omegaMean) / p.dispersionRatio);
    }
  }

  /** Pulsation propre courante de l'agent k. */
  omega(k: number): number {
    return this.omegaII[k] + this.tempo[k] * (this.omegaI[k] - this.omegaII[k]);
  }

  /** Claquement de l'utilisateur à l'instant courant : il devient un oscillateur de poids réglable. */
  userClap(): void {
    const dt = this.t - this.userLast;
    if (dt > 0.12 && dt < 2.5) this.userPeriod = this.userPeriod > 0 ? 0.5 * this.userPeriod + 0.5 * dt : dt;
    this.userLast = this.t;
  }

  /** Phase de l'utilisateur et poids effectif (0 s'il ne tape plus). */
  private userTerm(): { w: number; c: number; s: number } {
    const p = this.params;
    if (p.userWeight <= 0 || this.userPeriod <= 0) return { w: 0, c: 0, s: 0 };
    const since = this.t - this.userLast;
    if (since > 2 * this.userPeriod + 0.3) return { w: 0, c: 0, s: 0 };
    const ph = (2 * Math.PI * since) / this.userPeriod;
    return { w: p.userWeight, c: Math.cos(ph), s: Math.sin(ph) };
  }

  /** Tempo imposé par le protocole du papier (1 = mode I, 0 = mode II). */
  protocolTempo(t: number): number {
    const pr = this.params.protocol;
    if (t < pr.doubleAt) return 1;
    if (t < pr.rampFrom) return 0;
    if (t < pr.rampTo) return (t - pr.rampFrom) / (pr.rampTo - pr.rampFrom);
    return 1;
  }

  /** Paramètre d'ordre des spectateurs seuls (sans l'utilisateur ni le meneur). */
  private crowdOrder = { re: 0, im: 0 };

  private meanField(cosA: Float64Array, sinA: Float64Array): { re: number; im: number; count: number } {
    let re = 0, im = 0, count = 0;
    for (let k = 0; k < this.n; k++) {
      if (!this.clapping[k]) continue;
      re += cosA[k];
      im += sinA[k];
      count++;
    }
    this.crowdOrder.re = count > 0 ? re / count : 0;
    this.crowdOrder.im = count > 0 ? im / count : 0;
    const u = this.userTerm();
    if (u.w > 0 && count > 0) {
      const wN = u.w * count;
      return { re: (re + wN * u.c) / (count + wN), im: (im + wN * u.s) / (count + wN), count };
    }
    return count > 0 ? { re: re / count, im: im / count, count } : { re: 0, im: 0, count: 0 };
  }

  step(): void {
    const p = this.params;
    const dt = p.dt;
    const n = this.n;
    const K = p.K;
    const twoPi = 2 * Math.PI;

    // Tempo imposé ou règles émergentes ----------------------------------------------
    if (p.scenario === "protocole") {
      const m = this.protocolTempo(this.t);
      this.tempo.fill(m);
      this.slowMode.fill(this.t >= this.params.protocol.doubleAt && m < 1 ? 1 : 0);
    } else if (p.scenario === "emergent") {
      this.applyEmergentRules(dt);
    } else {
      this.tempo.fill(1);
      this.slowMode.fill(0);
    }

    // Couplage --------------------------------------------------------------------------
    let claps = 0;
    if (!this.local || p.regime === "champMoyen") {
      // Heun : prédiction avec le champ moyen courant, correction avec le champ prédit.
      const z0 = this.meanField(this.cosP, this.sinP);
      this.q = Math.hypot(this.crowdOrder.re, this.crowdOrder.im);
      this.psi = Math.atan2(this.crowdOrder.im, this.crowdOrder.re);
      const cosB = this.cosPred ?? (this.cosPred = new Float64Array(n));
      const sinB = this.sinPred ?? (this.sinPred = new Float64Array(n));
      for (let k = 0; k < n; k++) {
        if (!this.clapping[k]) { cosB[k] = this.cosP[k]; sinB[k] = this.sinP[k]; this.dphi1[k] = 0; continue; }
        const c = this.cosP[k], s = this.sinP[k];
        const f = this.omega(k) + K * (z0.im * c - z0.re * s);
        this.dphi1[k] = f;
        rotate(c, s, f * dt, tmp);
        cosB[k] = tmp.c;
        sinB[k] = tmp.s;
      }
      const z1 = this.meanField(cosB, sinB);
      for (let k = 0; k < n; k++) {
        if (!this.clapping[k]) continue;
        const f2 = this.omega(k) + K * (z1.im * cosB[k] - z1.re * sinB[k]);
        const d = 0.5 * (this.dphi1[k] + f2) * dt;
        claps += this.advance(k, d);
      }
    } else {
      claps = this.stepLocal(dt);
    }

    this.t += dt;
    this.steps++;
    this.clapsLastStep = claps;

    // Bruit perçu : claquements par seconde et par spectateur, moyenne sur la fenêtre ----------
    const perCapita = claps / n;
    this.noiseSum += perCapita - this.noiseBuf[this.noiseHead];
    this.noiseBuf[this.noiseHead] = perCapita;
    this.noiseHead = (this.noiseHead + 1) % this.noiseBuf.length;
    this.noise = this.noiseSum / (this.noiseBuf.length * dt);
    if (this.local && p.regime === "local") this.updateSectorNoise(dt);
  }

  private cosPred: Float64Array | null = null;
  private sinPred: Float64Array | null = null;

  /** Avance la phase de l'agent k de d ; renvoie 1 s'il claque. */
  private advance(k: number, d: number): number {
    rotate(this.cosP[k], this.sinP[k], d, tmp);
    this.cosP[k] = tmp.c;
    this.sinP[k] = tmp.s;
    let ph = this.phase[k] + d;
    let clap = 0;
    if (ph >= 2 * Math.PI) {
      ph -= 2 * Math.PI;
      clap = 1;
      // instant interpolé du franchissement, pour le son et le rendu
      this.lastClap[k] = this.t + this.params.dt * (1 - ph / Math.max(1e-9, d));
    } else if (ph < 0) {
      ph += 2 * Math.PI;
    }
    this.phase[k] = ph;
    return clap;
  }

  private applyEmergentRules(dt: number): void {
    const e = this.params.emergent;
    const local = this.local && this.params.regime === "local" ? this.local : null;
    if (e.imitationGain > 0 && e.imitationOf === "mode") this.updateSlowShare(local);
    const decay = Math.exp(-dt / e.desireDecay);
    const stop = e.stopBelow * this.modeIRate;
    const accel = dt / e.accelTime;
    const rng = this.rng;
    for (let k = 0; k < this.n; k++) {
      if (!this.clapping[k]) continue;
      this.desire[k] *= decay;
      if (this.desire[k] < stop) { this.clapping[k] = 0; continue; }
      const sec = local ? local.sectorOf[k] : 0;
      const cue = e.imitationOf === "mode"
        ? (local ? this.secSlow[sec] : this.slowShareGlobal)
        : (local ? this.secQ[sec] : this.q);
      const noise = local ? this.secNoiseNow[sec] : this.noise;
      // Règle 1 : un agent en mode rapide passe en mode lent (H1 ; H2 si g > 0)
      if (!this.slowMode[k]) {
        const p = (e.switchRate + e.imitationGain * cue) * dt;
        if (rng.next() < p) { this.slowMode[k] = 1; this.tempo[k] = 0; this.slowSince[k] = this.t; }
        continue;
      }
      if (this.t - this.slowSince[k] < e.patience) continue;
      // Règle 2 : en mode lent, bruit perçu inférieur à l'envie : accélérer ; revenu au rythme
      // rapide (tempo = 1), l'agent repasse en mode rapide. Bruit suffisant : il revient vers son
      // rythme lent (variante H2, voir docs/RESULTATS.md ; H1 garde la règle telle quelle).
      if (noise < this.desire[k]) {
        this.tempo[k] = Math.min(1, this.tempo[k] + accel);
        if (this.tempo[k] >= 1) this.slowMode[k] = 0;
      } else if (e.relaxWhenSatisfied) {
        this.tempo[k] = Math.max(0, this.tempo[k] - accel);
      }
    }
  }

  /** Part des agents en mode lent parmi ceux qui applaudissent, globale et par secteur. */
  slowShareGlobal = 0;
  private secSlow: Float64Array = new Float64Array(0);
  private updateSlowShare(local: LocalGeometry | null): void {
    let slow = 0, c = 0;
    if (local) {
      if (this.secSlow.length !== local.sectors) this.secSlow = new Float64Array(local.sectors);
      const cnt = new Float64Array(local.sectors);
      this.secSlow.fill(0);
      for (let k = 0; k < this.n; k++) {
        if (!this.clapping[k]) continue;
        const s = local.sectorOf[k];
        cnt[s]++;
        if (this.slowMode[k]) this.secSlow[s]++;
      }
      // perception locale : moyenne pondérée par l'atténuation (sans délai : on voit ses voisins)
      const S = local.sectors;
      const raw = Float64Array.from(this.secSlow);
      for (let s = 0; s < S; s++) {
        let num = 0, den = 0;
        for (let r = 0; r < S; r++) { const w = local.weight[s * S + r]; num += w * raw[r]; den += w * cnt[r]; }
        this.secSlow[s] = den > 0 ? num / den : 0;
      }
      for (let s = 0; s < S; s++) { slow += raw[s]; c += cnt[s]; }
    } else {
      for (let k = 0; k < this.n; k++) {
        if (!this.clapping[k]) continue;
        c++;
        if (this.slowMode[k]) slow++;
      }
    }
    this.slowShareGlobal = c ? slow / c : 0;
  }

  // ---------------------------------------------------------------------------------------
  // Régime local : secteurs, délai de propagation du son, atténuation
  // ---------------------------------------------------------------------------------------
  private stepLocal(dt: number): number {
    const L = this.local!;
    const S = L.sectors;
    const H = this.histLen;
    const K = this.params.K;
    // 1. Somme des phaseurs par secteur (état courant) et écriture dans l'historique.
    this.secRe.fill(0); this.secIm.fill(0); this.secCount.fill(0);
    for (let k = 0; k < this.n; k++) {
      if (!this.clapping[k]) continue;
      const s = L.sectorOf[k];
      this.secRe[s] += this.cosP[k];
      this.secIm[s] += this.sinP[k];
      this.secCount[s]++;
    }
    const slot = this.steps % H;
    for (let s = 0; s < S; s++) {
      this.secHistRe[s * H + slot] = this.secRe[s];
      this.secHistIm[s * H + slot] = this.secIm[s];
      this.secHistN[s * H + slot] = this.secCount[s];
    }
    // 2. Champ perçu par chaque secteur : sources retardées et atténuées.
    const u = this.userTerm();
    let gRe = 0, gIm = 0, gN = 0;
    for (let s = 0; s < S; s++) {
      let re = 0, im = 0, norm = 0;
      for (let r = 0; r < S; r++) {
        const w = L.weight[s * S + r];
        const lag = Math.min(L.delaySteps[s * S + r], this.steps);
        const idx = r * H + ((slot - lag + H) % H);
        re += w * this.secHistRe[idx];
        im += w * this.secHistIm[idx];
        norm += w * this.secHistN[idx];
      }
      if (u.w > 0 && norm > 0) { re += u.w * norm * u.c; im += u.w * norm * u.s; norm *= 1 + u.w; }
      this.fieldRe[s] = norm > 0 ? re / norm : 0;
      this.fieldIm[s] = norm > 0 ? im / norm : 0;
      this.secQ[s] = Math.hypot(this.fieldRe[s], this.fieldIm[s]);
      gRe += this.secRe[s]; gIm += this.secIm[s]; gN += this.secCount[s];
    }
    this.q = gN > 0 ? Math.hypot(gRe, gIm) / gN : 0;
    this.psi = Math.atan2(gIm, gRe);
    // 3. Avance des phases (Euler explicite : le champ retardé ne dépend pas de l'état courant).
    this.secClapsStep.fill(0);
    let claps = 0;
    for (let k = 0; k < this.n; k++) {
      if (!this.clapping[k]) continue;
      const s = L.sectorOf[k];
      const f = this.omega(k) + K * (this.fieldIm[s] * this.cosP[k] - this.fieldRe[s] * this.sinP[k]);
      const c = this.advance(k, f * dt);
      claps += c;
      this.secClapsStep[s] += c;
    }
    for (let s = 0; s < S; s++) this.secHistClaps[s * H + slot] = this.secClapsStep[s];
    return claps;
  }

  /** Bruit perçu par secteur : claquements retardés et atténués, moyenne glissante. */
  private updateSectorNoise(dt: number): void {
    const L = this.local!;
    const S = L.sectors;
    const H = this.histLen;
    const W = this.noiseBuf.length;
    const slot = this.steps % H; // déjà incrémenté : on relit l'écriture du pas précédent
    const head = (this.noiseHead - 1 + W) % W;
    for (let s = 0; s < S; s++) {
      let claps = 0, people = 0;
      for (let r = 0; r < S; r++) {
        const w = L.weight[s * S + r];
        const lag = Math.min(L.delaySteps[s * S + r], this.steps);
        const idx = r * H + ((slot - 1 - lag + 2 * H) % H);
        claps += w * this.secHistClaps[idx];
        people += w * this.secHistN[idx];
      }
      const perCapita = people > 0 ? claps / people : 0;
      const b = s * W + head;
      this.secNoiseSum[s] += perCapita - this.secNoiseBuf[b];
      this.secNoiseBuf[b] = perCapita;
      this.secNoiseNow[s] = this.secNoiseSum[s] / (W * dt);
    }
  }

  /** Nombre d'agents qui applaudissent encore. */
  countClapping(): number {
    let c = 0;
    for (let k = 0; k < this.n; k++) c += this.clapping[k];
    return c;
  }

  /** Fréquence propre moyenne (Hz) et part des agents en mode lent. */
  modeStats(): { meanFreq: number; slowShare: number; clapping: number } {
    let s = 0, slow = 0, c = 0;
    for (let k = 0; k < this.n; k++) {
      if (!this.clapping[k]) continue;
      c++;
      s += this.omega(k);
      if (this.slowMode[k]) slow++;
    }
    return { meanFreq: c ? s / c / (2 * Math.PI) : 0, slowShare: c ? slow / c : 0, clapping: c };
  }

  /** Paramètre d'ordre instantané des spectateurs (recalculé sur l'état courant). */
  orderParameter(): number {
    this.meanField(this.cosP, this.sinP);
    return Math.hypot(this.crowdOrder.re, this.crowdOrder.im);
  }
}

const tmp = { c: 1, s: 0 };
/** Rotation de (c, s) d'un angle a (|a| petit) par développement limité, puis renormalisation. */
function rotate(c: number, s: number, a: number, out: { c: number; s: number }): void {
  const a2 = a * a;
  const ca = 1 - a2 * (0.5 - a2 * (1 / 24 - a2 / 720));
  const sa = a * (1 - a2 * (1 / 6 - a2 * (1 / 120 - a2 / 5040)));
  let nc = c * ca - s * sa;
  let ns = s * ca + c * sa;
  const r = nc * nc + ns * ns;
  const f = 1.5 - 0.5 * r; // une itération de Newton vers 1/sqrt(r)
  nc *= f;
  ns *= f;
  out.c = nc;
  out.s = ns;
}

/**
 * Géométrie du régime local : secteurs angulaires du stade, délais et poids entre secteurs.
 * positions : centre de chaque secteur en plan (m).
 */
export function buildLocalGeometry(
  sectorOf: Uint16Array,
  centers: { x: number; z: number }[],
  dt: number,
  soundSpeed: number,
  attenuationDistance: number,
): LocalGeometry {
  const S = centers.length;
  const delaySteps = new Int32Array(S * S);
  const weight = new Float64Array(S * S);
  for (let s = 0; s < S; s++) {
    for (let r = 0; r < S; r++) {
      const d = Math.hypot(centers[s].x - centers[r].x, centers[s].z - centers[r].z);
      delaySteps[s * S + r] = Math.round(d / soundSpeed / dt);
      weight[s * S + r] = 1 / (1 + (d / attenuationDistance) ** 2);
    }
  }
  return { sectorOf, sectors: S, delaySteps, weight };
}
