/**
 * Pilote la simulation de la ola pour l'interface : reconstruit les voisinages quand un réglage
 * structurel change, avance d'un pas, alimente les séries des graphiques et peint les spectateurs.
 */
import { OLA } from "@/sim/config";
import { WaveTracker, type WaveSnapshot } from "@/sim/metrics";
import { OlaSim, pickInitiators } from "@/sim/ola";
import { buildNeighbors, type NeighborCSR } from "@/sim/stadium";
import { AGENT_COLORS, hexToLinear } from "../palette";
import { TimeSeries } from "../series";
import type { OlaSettings } from "../store";
import type { StadiumModel } from "./stadiumModel";

/** Hauteur levée (0 assis, 1 debout bras levés) pour chaque état actif 1..5 : rendu seulement. */
const LIFT_ACTIVE = [0.55, 0.9, 1, 0.9, 0.55]; // choix du projet (rendu) : se lever puis se rasseoir

export interface SpectatorBuffers {
  lift: Float32Array;
  glow: Float32Array;
  color: Float32Array;
}

export class OlaController {
  readonly dt = OLA.dt;
  sim!: OlaSim;
  csr!: NeighborCSR;
  tracker!: WaveTracker;
  /** Vitesse (sièges/s), largeur (sièges), spectateurs debout. */
  series = new TimeSeries(900, 3);
  snapshot: WaveSnapshot | null = null;
  time = 0;
  private prev = new Uint8Array(0);
  private builtFor = "";
  private layoutVersion = -1;
  private liftOf = new Float32Array(0);
  private glowOf = new Float32Array(0);
  private colorOf = new Float32Array(0);

  constructor(private model: StadiumModel, private settings: OlaSettings, private seed: number) {
    this.rebuild();
  }

  private key(s: OlaSettings): string {
    return `${s.reading}|${s.direction}|${this.model.version}`;
  }

  /** Reconstruit les voisinages et la simulation si la géométrie, R ou le sens ont changé. */
  rebuild(): void {
    const s = this.settings;
    const L = this.model.layout;
    const R = s.reading === "A" ? OLA.radiusSeatsA : OLA.radiusSeatsB;
    this.csr = buildNeighbors(L, R, OLA.w0, s.direction);
    this.sim = new OlaSim(L, this.csr, { c: s.c, deltaC: s.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory }, this.seed);
    this.tracker = new WaveTracker(L, this.dt);
    this.prev = new Uint8Array(L.n);
    this.builtFor = this.key(s);
    this.layoutVersion = this.model.version;
    this.buildPalette();
    this.reset(this.seed);
  }

  apply(settings: OlaSettings, seed: number): void {
    const old = this.settings;
    this.settings = settings;
    if (this.key(settings) !== this.builtFor || this.model.version !== this.layoutVersion) {
      this.seed = seed;
      this.rebuild();
      return;
    }
    if (settings.c !== old.c || settings.deltaC !== old.deltaC) {
      this.sim.setThresholds({ c: settings.c, deltaC: settings.deltaC }, seed);
    }
    if (seed !== this.seed) this.reset(seed);
  }

  reset(seed: number): void {
    this.seed = seed;
    this.sim.params = { ...this.sim.params, c: this.settings.c, deltaC: this.settings.deltaC };
    this.sim.reset(seed);
    this.prev.fill(0);
    this.tracker.clear();
    this.series.clear();
    this.snapshot = null;
    this.time = 0;
  }

  /** Lance une vague centrée sur le siège donné. */
  triggerAt(seat: number, N = this.settings.triggerN, oneWay = this.settings.oneWay): void {
    const g = pickInitiators(this.model.layout, this.csr, seat, N, oneWay, this.settings.direction);
    this.sim.trigger(g.initiators, g.behind);
    this.prev.set(this.sim.state);
    this.tracker.start(seat);
  }

  step(): void {
    this.prev.set(this.sim.state);
    this.sim.step();
    this.time += this.dt;
    const snap = this.tracker.update(this.sim);
    this.snapshot = snap;
    this.series.push(this.time, snap.speed, snap.width, snap.standing);
  }

  private buildPalette(): void {
    const nStates = OLA.nActive + OLA.nRefractory + 1;
    this.liftOf = new Float32Array(nStates);
    this.glowOf = new Float32Array(nStates);
    this.colorOf = new Float32Array(nStates * 3);
    const rest = hexToLinear(AGENT_COLORS.repos);
    const up = hexToLinear(AGENT_COLORS.debout);
    const refr = hexToLinear(AGENT_COLORS.refractaire);
    for (let s = 0; s < nStates; s++) {
      let c = rest;
      if (s >= 1 && s <= OLA.nActive) {
        this.liftOf[s] = LIFT_ACTIVE[s - 1] ?? 1;
        this.glowOf[s] = this.liftOf[s];
        c = up;
      } else if (s > OLA.nActive) {
        // réfractaire : teinte intermédiaire qui revient vers le repos
        const f = (s - OLA.nActive - 1) / OLA.nRefractory;
        c = [refr[0] + (rest[0] - refr[0]) * f, refr[1] + (rest[1] - refr[1]) * f, refr[2] + (rest[2] - refr[2]) * f];
      }
      this.colorOf.set(c, s * 3);
    }
  }

  /** Remplit les tampons du rendu, avec interpolation entre l'état précédent et l'état courant. */
  paint(buf: SpectatorBuffers, alpha: number): void {
    const st = this.sim.state;
    const pv = this.prev;
    const n = Math.min(st.length, buf.lift.length);
    const a = Math.min(1, Math.max(0, alpha));
    const b = 1 - a;
    const lo = this.liftOf, go = this.glowOf, co = this.colorOf;
    const L = buf.lift, G = buf.glow, C = buf.color;
    for (let i = 0; i < n; i++) {
      const s1 = st[i], s0 = pv[i];
      if (s1 === 0 && s0 === 0) {
        L[i] = 0; G[i] = 0;
        C[3 * i] = co[0]; C[3 * i + 1] = co[1]; C[3 * i + 2] = co[2];
        continue;
      }
      L[i] = b * lo[s0] + a * lo[s1];
      G[i] = b * go[s0] + a * go[s1];
      const k0 = 3 * s0, k1 = 3 * s1;
      C[3 * i] = b * co[k0] + a * co[k1];
      C[3 * i + 1] = b * co[k0 + 1] + a * co[k1 + 1];
      C[3 * i + 2] = b * co[k0 + 2] + a * co[k1 + 2];
    }
  }
}
