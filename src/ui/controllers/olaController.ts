/**
 * Pilote la simulation de la ola pour l'interface : reconstruit les voisinages quand la
 * perception ou le sens changent, gère le compte à rebours du lancement, avance d'un pas,
 * alimente les séries des graphiques et calcule la pose de chaque spectateur pour le rendu.
 *
 * Le modèle avance par pas de dt (environ 0,15 s). Le rendu, lui, est continu : chaque spectateur
 * garde l'instant de son activation, décalé d'un temps de réaction individuel (moins d'un pas),
 * et sa pose est une fonction douce du temps écoulé depuis. Ce décalage ne change rien au modèle.
 */
import { OLA, REAL } from "@/sim/config";
import { WaveTracker, type WaveSnapshot } from "@/sim/metrics";
import { NEVER, OlaSim, pickBlock, pickInitiators } from "@/sim/ola";
import { Rng } from "@/sim/rng";
import { buildNeighbors, wrapAngle, type NeighborCSR } from "@/sim/stadium";
import { AGENT_COLORS, CROWD_TINTS, hexToLinear } from "../palette";
import { TimeSeries } from "../series";
import type { OlaSettings } from "../store";
import type { StadiumModel } from "./stadiumModel";

export interface SpectatorBuffers {
  /** Hauteur du corps : 0 assis, 1 debout. */
  lift: Float32Array;
  /** Bras : 0 baissés, 1 levés. */
  arms: Float32Array;
  /** Éclat propre (halo léger quand on est debout). */
  glow: Float32Array;
  color: Float32Array;
}

export class OlaController {
  dt: number = REAL.dt;
  sim!: OlaSim;
  csr!: NeighborCSR;
  tracker!: WaveTracker;
  /** Vitesse (sièges/s), largeur (sièges), spectateurs debout, fatigue moyenne. */
  series = new TimeSeries(4000, 4);
  snapshot: WaveSnapshot | null = null;
  time = 0;
  /** Lancement en attente : siège central et temps restant (s, temps réel). */
  countdown: { seat: number; left: number; seats: Int32Array } | null = null;
  /** Indicateur de siège « en attente de lancement », pour le rendu. */
  private pendingMark = new Uint8Array(0);
  private builtFor = "";
  private layoutVersion = -1;
  // individus (rendu seulement)
  private react = new Float32Array(0);
  private amp = new Float32Array(0);
  private shirt = new Float32Array(0);
  private stateColors = new Float32Array(0);

  constructor(private model: StadiumModel, private settings: OlaSettings, private seed: number) {
    this.rebuild();
  }

  static key(s: OlaSettings, version: number): string {
    return `${s.perception}|${s.direction}|${version}`;
  }

  /** Vrai si un réglage demande de reconstruire les voisinages (quelques secondes). */
  needsRebuild(s: OlaSettings): boolean {
    return OlaController.key(s, this.model.version) !== this.builtFor;
  }

  private simParams(s: OlaSettings) {
    return {
      c: s.c,
      deltaC: s.deltaC,
      nActive: OLA.nActive,
      nRefractory: OLA.nRefractory,
      participation: s.participation,
      fatigue: s.fatigue ? REAL.fatigue : 0,
      recoverySteps: REAL.recoverySeconds / this.dt,
    };
  }

  /** Reconstruit les voisinages et la simulation. */
  rebuild(): void {
    const s = this.settings;
    const L = this.model.layout;
    const lateral = s.perception === "laterale";
    this.dt = lateral ? REAL.dt : OLA.dt;
    this.csr = buildNeighbors(L, OLA.radiusSeatsB, OLA.w0, s.direction, lateral ? REAL.perceptionKappa : 1);
    this.sim = new OlaSim(L, this.csr, this.simParams(s), this.seed);
    this.tracker = new WaveTracker(L, this.dt);
    this.builtFor = OlaController.key(s, this.model.version);
    this.layoutVersion = this.model.version;
    this.pendingMark = new Uint8Array(L.n);
    this.drawLooks();
    this.reset(this.seed);
  }

  apply(settings: OlaSettings, seed: number): void {
    const old = this.settings;
    this.settings = settings;
    if (this.needsRebuild(settings) || this.model.version !== this.layoutVersion) {
      this.seed = seed;
      this.rebuild();
      return;
    }
    if (settings.c !== old.c || settings.deltaC !== old.deltaC || settings.participation !== old.participation) {
      this.sim.setIndividuals({ c: settings.c, deltaC: settings.deltaC, participation: settings.participation }, seed);
    }
    if (settings.fatigue !== old.fatigue) this.sim.params = this.simParams(settings);
    if (seed !== this.seed) {
      this.seed = seed;
      this.drawLooks();
      this.reset(seed);
    }
  }

  reset(seed: number): void {
    this.seed = seed;
    this.sim.params = this.simParams(this.settings);
    this.sim.reset(seed);
    this.tracker.clear();
    this.series.clear();
    this.snapshot = null;
    this.time = 0;
    this.cancelCountdown();
  }

  // -------------------------------------------------------------------------
  // Lancement
  // -------------------------------------------------------------------------
  /** Sièges qui vont se lever pour un lancement centré sur `seat`. */
  private group(seat: number): { initiators: Int32Array; behind: Int32Array } {
    const s = this.settings;
    const L = this.model.layout;
    return s.launch === "bloc"
      ? pickBlock(L, seat, s.blockWidth, true, s.direction, OLA.radiusSeatsB)
      : pickInitiators(L, this.csr, seat, s.triggerN, true, s.direction);
  }

  /** Prépare un lancement : compte à rebours, puis le groupe se lève. */
  launchAt(seat: number, countdown = REAL.countdownSeconds): void {
    this.cancelCountdown();
    const g = this.group(seat);
    this.countdown = { seat, left: countdown, seats: g.initiators };
    for (let k = 0; k < g.initiators.length; k++) this.pendingMark[g.initiators[k]] = 1;
    if (countdown <= 0) this.fire();
  }

  cancelCountdown(): void {
    if (!this.countdown) return;
    const seats = this.countdown.seats;
    for (let k = 0; k < seats.length; k++) this.pendingMark[seats[k]] = 0;
    this.countdown = null;
  }

  /** Avance le compte à rebours (temps réel). Renvoie le chiffre à afficher, ou null. */
  tickCountdown(realDt: number): number | null {
    const c = this.countdown;
    if (!c) return null;
    c.left -= realDt;
    if (c.left <= 0) {
      this.fire();
      return 0;
    }
    return Math.ceil(c.left);
  }

  private fire(): void {
    const c = this.countdown;
    if (!c) return;
    const g = this.group(c.seat);
    const rng = new Rng(this.seed * 31 + this.sim.t + 7);
    const delays = new Float32Array(g.initiators.length);
    for (let k = 0; k < delays.length; k++) delays[k] = rng.int(REAL.launchStaggerSteps + 1);
    this.cancelCountdown();
    this.sim.trigger(g.initiators, g.behind, delays);
    this.tracker.start(c.seat);
  }

  // -------------------------------------------------------------------------
  // Pas de simulation
  // -------------------------------------------------------------------------
  step(): void {
    this.sim.step();
    this.time += this.dt;
    const snap = this.tracker.update(this.sim);
    this.snapshot = snap;
    if (this.sim.t % 3 === 0) {
      this.series.push(this.time, snap.speed, snap.width, snap.standing, this.meanFatigue());
    }
  }

  /** Fatigue moyenne (surplus de seuil) des spectateurs qui ont déjà participé. */
  private meanFatigue(): number {
    if (!this.sim.params.fatigue) return 0;
    let sum = 0, k = 0;
    const n = this.sim.n;
    // échantillon régulier : un spectateur sur 16 suffit pour la moyenne affichée
    for (let i = 0; i < n; i += 16) {
      if (this.sim.activatedAt[i] === NEVER) continue;
      sum += this.sim.fatigueAt(i);
      k++;
    }
    return k ? sum / k : 0;
  }

  // -------------------------------------------------------------------------
  // Rendu
  // -------------------------------------------------------------------------
  /** Tire l'apparence des spectateurs : vêtements, temps de réaction, amplitude du geste. */
  private drawLooks(): void {
    const L = this.model.layout;
    const n = L.n;
    const rng = new Rng(this.seed ^ 0x5eed);
    this.react = new Float32Array(n);
    this.amp = new Float32Array(n);
    this.shirt = new Float32Array(n * 3);
    const neutral = CROWD_TINTS.neutral.map(hexToLinear);
    const home = CROWD_TINTS.home.map(hexToLinear);
    const away = CROWD_TINTS.away.map(hexToLinear);
    for (let i = 0; i < n; i++) {
      this.react[i] = rng.next(); // part du pas, rendu seulement
      this.amp[i] = rng.chance(0.25) ? rng.uniform(0.35, 0.6) : rng.uniform(0.8, 1); // certains se lèvent à moitié
      // virages (derrière les buts) : supporters aux couleurs des équipes ; côtés : tenues variées
      const x = Math.cos(L.phase[i]);
      let pal = neutral;
      if (x > 0.82 && rng.chance(0.8)) pal = home;
      else if (x < -0.82 && rng.chance(0.8)) pal = away;
      const c = pal[rng.int(pal.length)];
      const v = rng.uniform(0.8, 1.15);
      this.shirt[3 * i] = c[0] * v;
      this.shirt[3 * i + 1] = c[1] * v;
      this.shirt[3 * i + 2] = c[2] * v;
    }
    const nStates = OLA.nActive + OLA.nRefractory + 1;
    this.stateColors = new Float32Array(nStates * 3);
    const rest = hexToLinear(AGENT_COLORS.repos), up = hexToLinear(AGENT_COLORS.debout), refr = hexToLinear(AGENT_COLORS.refractaire);
    for (let s = 0; s < nStates; s++) {
      let c = rest;
      if (s >= 1 && s <= OLA.nActive) c = up;
      else if (s > OLA.nActive) {
        const f = (s - OLA.nActive - 1) / OLA.nRefractory;
        c = [refr[0] + (rest[0] - refr[0]) * f, refr[1] + (rest[1] - refr[1]) * f, refr[2] + (rest[2] - refr[2]) * f];
      }
      this.stateColors.set(c, 3 * s);
    }
  }

  /** Pose du spectateur i au temps simT (en pas) : [corps, bras]. */
  pose(i: number, simT: number, out: [number, number]): void {
    const a = this.sim.activatedAt[i];
    out[0] = 0; out[1] = 0;
    if (a === NEVER) return;
    const dt = this.dt;
    const tau = (simT - a - this.react[i]) * dt; // secondes depuis que i a commencé à se lever
    const D = OLA.nActive * dt; // durée de la phase active du modèle
    if (tau <= 0 || tau > D + 0.6) return;
    const rise = REAL.riseSeconds;
    const up = smooth(0, rise, tau) * (1 - smooth(D - 0.12, D + 0.38, tau));
    const arms = smooth(0.04, rise + 0.08, tau) * (1 - smooth(D - 0.2, D + 0.28, tau));
    out[0] = up * this.amp[i];
    out[1] = arms;
  }

  /** Remplit les tampons du rendu. alpha : part du pas suivant déjà écoulée. */
  paint(buf: SpectatorBuffers, alpha: number, showStates: boolean): void {
    const n = Math.min(this.sim.n, buf.lift.length);
    const simT = this.sim.t + Math.min(1, Math.max(0, alpha));
    const Lb = buf.lift, A = buf.arms, G = buf.glow, C = buf.color;
    const st = this.sim.state;
    const pend = this.pendingMark;
    const pulse = this.countdown ? 0.5 + 0.5 * Math.sin(performance.now() / 110) : 0;
    const p: [number, number] = [0, 0];
    const sc = this.stateColors, sh = this.shirt;
    const warm = WARM;
    for (let i = 0; i < n; i++) {
      this.pose(i, simT, p);
      Lb[i] = p[0];
      A[i] = p[1];
      const k = 3 * i;
      if (showStates) {
        const s3 = 3 * st[i];
        C[k] = sc[s3]; C[k + 1] = sc[s3 + 1]; C[k + 2] = sc[s3 + 2];
        G[i] = st[i] >= 1 && st[i] <= OLA.nActive ? 0.8 : 0;
      } else {
        // la tenue se réchauffe un peu quand on se lève : la vague se lit au mouvement d'abord
        const h = Math.max(p[0], p[1] * 0.6) * 0.45;
        C[k] = sh[k] + (warm[0] - sh[k]) * h;
        C[k + 1] = sh[k + 1] + (warm[1] - sh[k + 1]) * h;
        C[k + 2] = sh[k + 2] + (warm[2] - sh[k + 2]) * h;
        G[i] = p[1] * 0.22;
      }
      if (pend[i]) { G[i] = Math.max(G[i], 0.15 + 0.35 * pulse); A[i] = Math.max(A[i], 0.12 * pulse); }
    }
  }

  // -------------------------------------------------------------------------
  // Sièges remarquables
  // -------------------------------------------------------------------------
  /** Siège à la position angulaire `phase` sur la rangée `row`. */
  seatAt(phase: number, row: number): number {
    const L = this.model.layout;
    const r = Math.min(L.rows - 1, Math.max(0, row));
    let best = 0, bestD = Infinity;
    for (let i = 0; i < L.n; i++) {
      if (L.row[i] !== r) continue;
      const d = Math.abs(wrapAngle(L.phase[i] - phase));
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  /** Lancement par défaut : milieu de la tribune d'en face, à mi-hauteur (les allées sont aux multiples de 2π/20). */
  defaultLaunchSeat(): number {
    return this.seatAt(1.5 * Math.PI + Math.PI / 20, Math.floor(this.model.layout.rows / 2));
  }

  /** Place par défaut dans la tribune : un quart de tour en aval du lancement, rangée 18. */
  defaultTribuneSeat(): number {
    return this.seatAt(1.5 * Math.PI + this.settings.direction * 0.5 * Math.PI, 18);
  }
}

const WARM = hexToLinear(AGENT_COLORS.debout);

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
