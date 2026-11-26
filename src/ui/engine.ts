/**
 * Moteur de l'application : possède les simulations, applique les réglages, et avance la
 * simulation active à pas fixe avec un accumulateur (indépendant de la fréquence d'affichage).
 */
import { applauseAudio } from "@/audio/applauseAudio";
import { ApplauseController } from "./controllers/applauseController";
import { CrowdController } from "./controllers/crowdController";
import { SoireeController, STAGES } from "./controllers/soireeController";
import { OlaController } from "./controllers/olaController";
import { StadiumModel } from "./controllers/stadiumModel";
import { getState, setSoiree, subscribe, type UiState } from "./store";

export interface SimModule {
  readonly dt: number;
  step(): void;
}

/** Pas de simulation au plus par image : au-delà on ralentit plutôt que de bloquer l'affichage. */
const MAX_STEPS_PER_FRAME = 400;

export class Engine {
  model: StadiumModel;
  ola: OlaController;
  applause: ApplauseController;
  crowd: CrowdController;
  soiree: SoireeController;
  private acc = 0;
  private last: UiState;
  /** Temps de calcul de la simulation sur la dernière image (ms). */
  simMs = 0;
  private listeners = new Set<() => void>();

  constructor() {
    const s = getState();
    this.last = s;
    this.model = new StadiumModel(s.ola.rows);
    this.ola = new OlaController(this.model, s.ola, s.seed);
    this.applause = new ApplauseController(this.model, s.applause, s.seed);
    this.crowd = new CrowdController(s.crowd, s.seed);
    this.soiree = new SoireeController(this.model, this.ola, this.applause, this.crowd, s.seed);
    this.soiree.leader = s.soiree.leader;
    if (s.tab === "soiree") this.soiree.enter(s.soiree.stage, s.seed);
    applauseAudio.setVolume(s.applause.volume, s.applause.muted);
    subscribe(() => this.sync());
  }

  /** Applique les réglages modifiés dans l'interface. */
  private sync(): void {
    const s = getState();
    const p = this.last;
    this.last = s;
    if (s.ola.rows !== p.ola.rows) this.model.rebuild(s.ola.rows);
    if (s.ola !== p.ola || s.seed !== p.seed || this.model.version !== this.layoutSeen) {
      this.ola.apply(s.ola, s.seed);
    }
    if (s.applause !== p.applause || s.seed !== p.seed || this.model.version !== this.layoutSeen) {
      this.applause.apply(s.applause, s.seed);
      applauseAudio.setVolume(s.applause.volume, s.applause.muted);
    }
    if (s.crowd !== p.crowd || s.seed !== p.seed) this.crowd.apply(s.crowd, s.seed);
    if (s.tab !== p.tab || s.playing !== p.playing) applauseAudio.silence();
    this.soiree.leader = s.soiree.leader;
    if (s.tab === "soiree" && (s.soiree.stage !== p.soiree.stage || s.tab !== p.tab || s.seed !== p.seed)) {
      this.acc = 0;
      this.soiree.enter(s.soiree.stage, s.seed);
    }
    if (s.resetToken !== p.resetToken) this.resetActive(s);
    if (s.tab !== p.tab) this.acc = 0;
    this.layoutSeen = this.model.version;
    this.listeners.forEach((l) => l());
  }
  private layoutSeen = 0;

  private resetActive(s: UiState): void {
    this.acc = 0;
    if (s.tab === "ola") this.ola.reset(s.seed);
    if (s.tab === "applause") this.applause.reset(s.seed);
    if (s.tab === "crowd") this.crowd.reset(s.seed);
    if (s.tab === "soiree") this.soiree.enter(s.soiree.stage, s.seed);
  }

  /** Simulation pilotée par l'onglet courant. */
  activeModule(): SimModule | null {
    const tab = getState().tab;
    if (tab === "ola") return this.ola;
    if (tab === "applause") return this.applause;
    if (tab === "crowd") return this.crowd;
    if (tab === "soiree") return this.soiree.module();
    return null;
  }

  advance(realDt: number): void {
    const s = getState();
    if (s.tab === "soiree") {
      if (!s.soiree.started || !s.playing) return;
      const next = this.soiree.tick(Math.min(realDt, 0.1) * s.speed, s.soiree.auto);
      if (next) setSoiree({ stage: Math.min(STAGES.length - 1, s.soiree.stage + 1) });
    }
    const mod = this.activeModule();
    if (!mod || !s.playing) return;
    const t0 = performance.now();
    this.acc += Math.min(realDt, 0.1) * s.speed;
    let n = 0;
    while (this.acc >= mod.dt && n < MAX_STEPS_PER_FRAME) {
      mod.step();
      this.acc -= mod.dt;
      n++;
    }
    if (n === MAX_STEPS_PER_FRAME) this.acc = 0;
    this.simMs = performance.now() - t0;
    if (mod === this.applause) {
      applauseAudio.pump(this.applause.bursts, this.applause.time, s.speed);
      this.applause.bursts.length = 0;
    }
  }

  /** Ce que peint la vue 3D : la ola ou les applaudissements. */
  painter(): { paint: OlaController["paint"] } {
    const s = getState();
    if (s.tab === "applause") return this.applause;
    if (s.tab === "soiree") {
      const id = this.soiree.current.id;
      if (id === "applaudissements") return this.applause;
      if (id === "arrivee") return { paint: (buf) => this.soiree.paintArrival(buf) };
    }
    return this.ola;
  }

  /** Fraction du pas suivant déjà écoulée, pour l'interpolation visuelle. */
  alpha(): number {
    const mod = this.activeModule();
    return mod ? this.acc / mod.dt : 0;
  }

  onChange(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

let instance: Engine | null = null;
/** Moteur unique, créé côté client au premier appel. */
export function getEngine(): Engine {
  if (!instance) instance = new Engine();
  return instance;
}
