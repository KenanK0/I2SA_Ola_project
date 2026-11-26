/**
 * Pilote les applaudissements pour l'interface. La simulation tourne dans l'unité de temps du
 * papier ; la démo la rejoue λ fois plus vite (APPLAUSE.timeScale). Tous les temps exposés ici
 * (séries, claquements pour le son) sont en secondes réelles.
 */
import { APPLAUSE } from "@/sim/config";
import { ApplauseSim, buildLocalGeometry, type ApplauseParams, type LocalGeometry } from "@/sim/applause";
import { AGENT_COLORS, hexToLinear } from "../palette";
import { TimeSeries } from "../series";
import type { ApplauseSettings } from "../store";
import type { SpectatorBuffers } from "./olaController";
import type { StadiumModel } from "./stadiumModel";

export interface ClapBurst {
  /** Instant réel du pas (s, horloge de la simulation). */
  t: number;
  /** Durée réelle du pas (s). */
  span: number;
  /** Nombre de claquements pendant le pas, et part de la population. */
  count: number;
  share: number;
}

const FLASH_TIME = 0.07; // s réelles : durée de l'éclat d'un claquement (rendu)

export function applauseParams(s: ApplauseSettings): ApplauseParams {
  const emergent = s.scenario === "h1" ? APPLAUSE.emergent : APPLAUSE.emergentH2;
  return {
    omegaMean: APPLAUSE.omegaMean,
    dispersion: APPLAUSE.dispersion,
    K: s.K,
    periodRatio: APPLAUSE.periodRatio,
    dispersionRatio: s.dispersionRatio,
    dt: APPLAUSE.dt,
    noiseWindow: APPLAUSE.noiseWindow,
    scenario: s.scenario === "protocole" ? "protocole" : "emergent",
    regime: s.regime,
    protocol: APPLAUSE.protocol,
    emergent: { ...emergent },
    userWeight: s.userWeight,
  };
}

export class ApplauseController {
  readonly lambda = APPLAUSE.timeScale;
  readonly dt = APPLAUSE.dt / APPLAUSE.timeScale;
  sim!: ApplauseSim;
  /** q, fréquence moyenne (Hz réels), bruit perçu (claquements/s réels par spectateur), part en mode lent. */
  series = new TimeSeries(1500, 4);
  /** Claquements des derniers pas, consommés par le module audio. */
  bursts: ClapBurst[] = [];
  private seed: number;
  private layoutVersion = -1;
  private local: LocalGeometry | null = null;
  private fast = hexToLinear(AGENT_COLORS.rapide);
  private slow = hexToLinear(AGENT_COLORS.lent);
  private flash = hexToLinear(AGENT_COLORS.flash);
  private quiet = hexToLinear(AGENT_COLORS.silencieux);
  private sampleEvery = 5;

  constructor(private model: StadiumModel, private settings: ApplauseSettings, seed: number) {
    this.seed = seed;
    this.rebuild();
  }

  /** Temps réel écoulé depuis le début (s). */
  get time(): number {
    return this.sim.t / this.lambda;
  }

  private rebuild(): void {
    const L = this.model.layout;
    this.local = buildSectors(this.model, APPLAUSE.local.sectors, APPLAUSE.dt);
    this.sim = new ApplauseSim(L.n, applauseParams(this.settings), this.seed, this.local);
    this.layoutVersion = this.model.version;
    this.series.clear();
    this.bursts = [];
  }

  apply(settings: ApplauseSettings, seed: number): void {
    const old = this.settings;
    this.settings = settings;
    if (this.model.version !== this.layoutVersion) {
      this.seed = seed;
      this.rebuild();
      return;
    }
    const p = applauseParams(settings);
    const restart = settings.scenario !== old.scenario || settings.regime !== old.regime || seed !== this.seed;
    this.sim.params = p;
    if (settings.dispersionRatio !== old.dispersionRatio) this.sim.recomputeSlow();
    if (restart) this.reset(seed);
  }

  reset(seed: number): void {
    this.seed = seed;
    this.sim.params = applauseParams(this.settings);
    this.sim.reset(seed);
    this.series.clear();
    this.bursts = [];
  }

  /** Claquement de l'utilisateur (barre espace). */
  userClap(): void {
    this.sim.userClap();
  }

  step(): void {
    const sim = this.sim;
    sim.step();
    const tReal = sim.t / this.lambda;
    const count = sim.clapsLastStep;
    this.bursts.push({ t: tReal - this.dt, span: this.dt, count, share: count / sim.n });
    if (this.bursts.length > 600) this.bursts.splice(0, this.bursts.length - 600);
    if (sim.steps % this.sampleEvery === 0) {
      const st = sim.modeStats();
      // q, fréquence propre moyenne en Hz réels, bruit perçu en claquements/s réels par spectateur
      this.series.push(tReal, sim.q, st.meanFreq * this.lambda, sim.noise * this.lambda, st.slowShare);
    }
  }

  /** Éclat au claquement, teinte selon le mode (rapide chaud, lent froid), sombre si silencieux. */
  paint(buf: SpectatorBuffers, _alpha: number): void {
    const sim = this.sim;
    const n = Math.min(sim.n, buf.lift.length);
    const tSim = sim.t;
    const lam = this.lambda;
    const { fast, slow, flash, quiet } = this;
    const L = buf.lift, G = buf.glow, C = buf.color;
    for (let i = 0; i < n; i++) {
      if (!sim.clapping[i]) {
        L[i] = 0; G[i] = 0;
        C[3 * i] = quiet[0]; C[3 * i + 1] = quiet[1]; C[3 * i + 2] = quiet[2];
        continue;
      }
      const m = sim.tempo[i];
      const r = slow[0] + (fast[0] - slow[0]) * m;
      const g = slow[1] + (fast[1] - slow[1]) * m;
      const b = slow[2] + (fast[2] - slow[2]) * m;
      const since = (tSim - sim.lastClap[i]) / lam;
      const f = since >= 0 && since < 0.4 ? Math.exp(-since / FLASH_TIME) : 0;
      L[i] = 0.18; // bras à demi sortis : on applaudit
      G[i] = 0.08 + 0.9 * f;
      const base = 0.45;
      C[3 * i] = (r * base) * (1 - f) + flash[0] * f;
      C[3 * i + 1] = (g * base) * (1 - f) + flash[1] * f;
      C[3 * i + 2] = (b * base) * (1 - f) + flash[2] * f;
    }
  }
}

/** Secteurs angulaires du stade pour le régime local (centres en plan, délais, atténuation). */
function buildSectors(model: StadiumModel, sectors: number, dt: number): LocalGeometry {
  const L = model.layout;
  const sectorOf = new Uint16Array(L.n);
  const sx = new Float64Array(sectors), sz = new Float64Array(sectors), cnt = new Float64Array(sectors);
  for (let i = 0; i < L.n; i++) {
    const s = Math.min(sectors - 1, Math.floor((L.phase[i] / (2 * Math.PI)) * sectors));
    sectorOf[i] = s;
    sx[s] += L.px[i];
    sz[s] += L.pz[i];
    cnt[s]++;
  }
  const centers = Array.from({ length: sectors }, (_, s) => ({ x: cnt[s] ? sx[s] / cnt[s] : 0, z: cnt[s] ? sz[s] / cnt[s] : 0 }));
  // Les délais sont exprimés en pas de la simulation (unité du papier) : un délai réel d/c vaut λ·d/c.
  return buildLocalGeometry(sectorOf, centers, dt / APPLAUSE.timeScale, APPLAUSE.local.soundSpeed, APPLAUSE.local.attenuationDistance);
}
