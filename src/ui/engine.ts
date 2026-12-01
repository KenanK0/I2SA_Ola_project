/**
 * Moteur de l'application : possède la simulation, applique les réglages, et avance la ola à
 * pas fixe avec un accumulateur (indépendant de la fréquence d'affichage).
 */
import { OlaController, type SpectatorBuffers } from "./controllers/olaController";
import { StadiumModel } from "./controllers/stadiumModel";
import { STADIUM } from "@/sim/config";
import { getState, setState, subscribe, type UiState } from "./store";

/** Pas de simulation au plus par image : au-delà on ralentit plutôt que de bloquer l'affichage. */
const MAX_STEPS_PER_FRAME = 60;

export class Engine {
  model: StadiumModel;
  ola: OlaController;
  private acc = 0;
  private last: UiState;
  /** Temps de calcul de la simulation sur la dernière image (ms). */
  simMs = 0;
  private rebuildTimer: number | null = null;

  constructor() {
    const s = getState();
    this.last = s;
    this.model = new StadiumModel(STADIUM.rows);
    this.ola = new OlaController(this.model, s.ola, s.seed);
    subscribe(() => this.sync());
  }

  /** Applique les réglages modifiés dans l'interface. */
  private sync(): void {
    const s = getState();
    const p = this.last;
    this.last = s;
    if (s.ola !== p.ola || s.seed !== p.seed) {
      if (this.ola.needsRebuild(s.ola)) this.scheduleRebuild();
      else this.ola.apply(s.ola, s.seed);
    }
    if (s.resetToken !== p.resetToken) {
      this.acc = 0;
      this.ola.reset(s.seed);
      setState({ countdown: null });
    }
  }

  /** Reconstruire les voisinages prend quelques secondes : on affiche d'abord « préparation ». */
  private scheduleRebuild(): void {
    if (this.rebuildTimer !== null) return;
    setState({ preparing: true, countdown: null });
    this.rebuildTimer = window.setTimeout(() => {
      // deux images pour que l'indication s'affiche avant le calcul
      requestAnimationFrame(() => {
        const s = getState();
        this.ola.apply(s.ola, s.seed);
        this.acc = 0;
        this.rebuildTimer = null;
        setState({ preparing: false });
      });
    }, 30);
  }

  /** Lance une ola centrée sur un siège (avec compte à rebours). */
  launch(seat = this.ola.defaultLaunchSeat()): void {
    if (getState().preparing) return;
    this.ola.launchAt(seat);
    setState({ countdown: Math.ceil(this.ola.countdown?.left ?? 0) });
  }

  advance(realDt: number): void {
    const s = getState();
    if (!s.playing || s.preparing) return;
    const dtReal = Math.min(realDt, 0.1);
    if (this.ola.countdown) {
      const shown = this.ola.tickCountdown(dtReal);
      if (shown !== s.countdown) setState({ countdown: shown });
      if (shown === 0) window.setTimeout(() => { if (getState().countdown === 0) setState({ countdown: null }); }, 700);
    }
    const t0 = performance.now();
    this.acc += dtReal * s.speed;
    let n = 0;
    const mod = this.ola;
    while (this.acc >= mod.dt && n < MAX_STEPS_PER_FRAME) {
      mod.step();
      this.acc -= mod.dt;
      n++;
    }
    if (n === MAX_STEPS_PER_FRAME) this.acc = 0;
    this.simMs = performance.now() - t0;
  }

  /** Part du pas suivant déjà écoulée (rendu continu entre deux pas). */
  alpha(): number {
    return Math.min(1, Math.max(0, this.acc / this.ola.dt));
  }

  paint(buf: SpectatorBuffers): void {
    this.ola.paint(buf, this.alpha(), getState().showStates);
  }
}

let instance: Engine | null = null;
/** Moteur unique, créé côté client au premier appel (quelques secondes : voisinages). */
export function getEngine(): Engine {
  if (!instance) instance = new Engine();
  return instance;
}

export function engineReady(): boolean {
  return instance !== null;
}
