/**
 * La Soirée : enchaîne l'arrivée (illustration), la ola, les applaudissements et la sortie.
 * Pilotée au clavier par l'orateur (→, Page suivante) ou en mode automatique (décision Q15).
 * Graine fixe : la soirée se rejoue à l'identique.
 */
import { APPLAUSE, OLA } from "@/sim/config";
import { Rng } from "@/sim/rng";
import { wrapAngle } from "@/sim/stadium";
import { AGENT_COLORS, hexToLinear } from "../palette";
import { getState } from "../store";
import type { ApplauseController } from "./applauseController";
import type { CrowdController } from "./crowdController";
import type { OlaController, SpectatorBuffers } from "./olaController";
import type { StadiumModel } from "./stadiumModel";

export type StageId = "arrivee" | "ola" | "applaudissements" | "sortie";

export interface Stage {
  id: StageId;
  title: string;
  /** Durée en mode automatique (s réelles). */
  duration: number;
  what: string;
  look: string;
}

export const STAGES: Stage[] = [
  {
    id: "arrivee", title: "Arrivée", duration: 9,
    what: "Le stade se remplit. Illustration seulement : l’arrivée n’est pas simulée.",
    look: "49 000 spectateurs, une même population pour la ola et les applaudissements.",
  },
  {
    id: "ola", title: "La ola", duration: 34,
    what: "Trente spectateurs se lèvent ensemble. Chacun ne regarde que ses voisins à moins de 3 m : s’ils sont assez nombreux debout, il se lève, reste debout un instant, puis se rassoit et souffle.",
    look: "Personne ne donne la vitesse ni la largeur : la vague mesure 20 sièges/s et environ 15 sièges, comme dans les vidéos analysées par Farkas et al. (2002).",
  },
  {
    id: "applaudissements", title: "Applaudissements", duration: 60,
    what: "Chacun applaudit à son rythme. Ralentir réduit l’écart entre les rythmes, et le stade se cale ; mais le bruit baisse, alors on accélère et le rythme se perd.",
    look: "La synchronie q passe de 0 à près de 1. Néda et al. (2000) : le rythme naît du doublement de la période.",
  },
  {
    id: "sortie", title: "Sortie", duration: 45,
    what: "Deux cents spectateurs pressés visent une porte d’un mètre. Les épaules se coincent : la porte se bouche puis lâche par à-coups.",
    look: "Vouloir aller plus vite ralentit la sortie au-delà de 1,5 m/s (Helbing, Farkas et Vicsek, 2000).",
  },
];

const ARRIVAL_SPREAD = 7.5; // s : durée du remplissage (rendu)

export class SoireeController {
  stage = 0;
  /** Temps réel écoulé dans l'étape (s). */
  stageTime = 0;
  readonly dt = 1 / 60;
  /** Meneur de tribune : frappe le rythme lent, comme un capo (affiché à l'écran quand il joue). */
  leader = true;
  private arrival: Float32Array = new Float32Array(0);
  private layoutVersion = -1;
  private olaTriggered = false;
  private nextLeaderClap = 0;
  private empty = hexToLinear("#222c38");
  private rest = hexToLinear(AGENT_COLORS.repos);
  private pop = hexToLinear(AGENT_COLORS.flash);

  constructor(
    private model: StadiumModel,
    private ola: OlaController,
    private applause: ApplauseController,
    private crowd: CrowdController,
    private seed: number,
  ) {}

  get current(): Stage {
    return STAGES[this.stage];
  }

  /** Le meneur joue-t-il en ce moment ? */
  get leaderActive(): boolean {
    return this.current.id === "applaudissements" && this.leader && this.stageTime > LEADER_START;
  }

  enter(index: number, seed = this.seed): void {
    this.seed = seed;
    this.stage = Math.max(0, Math.min(STAGES.length - 1, index));
    this.stageTime = 0;
    this.olaTriggered = false;
    const id = this.current.id;
    if (id === "arrivee") this.buildArrival();
    if (id === "arrivee" || id === "ola") this.ola.reset(seed);
    if (id === "applaudissements") {
      // réglages de la soirée : règles émergentes H2, champ moyen, meneur à 10 % au moins
      const a = getState().applause;
      this.applause.apply({ ...a, scenario: "h2", regime: "champMoyen", userWeight: Math.max(0.1, a.userWeight) }, seed);
      this.applause.reset(seed);
      this.nextLeaderClap = 0;
    }
    if (id === "sortie") {
      // vomitoire du papier : 200 personnes pressées (2 m/s), porte de 1 m
      this.crowd.apply({ ...getState().crowd, scene: "vomitoire", desiredSpeed: 2, count: 200, doorWidth: 1 }, seed);
      this.crowd.reset(seed);
    }
  }

  /** Module simulé pendant l'étape (null pendant l'arrivée). */
  module(): { dt: number; step(): void } | null {
    switch (this.current.id) {
      case "ola": return this.ola;
      case "applaudissements": return this.applause;
      case "sortie": return this.crowd;
      default: return null;
    }
  }

  /** Avance l'horloge de l'étape ; déclenche la vague, le meneur. Renvoie vrai s'il faut passer à la suite. */
  tick(realDt: number, auto: boolean): boolean {
    this.stageTime += realDt;
    const id = this.current.id;
    if (id === "ola" && !this.olaTriggered && this.stageTime > 1.2) {
      this.olaTriggered = true;
      this.ola.triggerAt(farStandSeat(this.model), OLA.triggerN, true);
    }
    if (id === "applaudissements" && this.leaderActive) {
      // le meneur frappe à la période moyenne du mode II (2 s dans le temps du papier)
      const simT = this.applause.sim.t;
      if (simT >= this.nextLeaderClap) {
        this.applause.userClap();
        this.nextLeaderClap = simT + (2 * Math.PI) / (APPLAUSE.omegaMean / APPLAUSE.periodRatio);
      }
    }
    return auto && this.stageTime >= this.current.duration && this.stage < STAGES.length - 1;
  }

  private buildArrival(): void {
    const L = this.model.layout;
    const rng = new Rng(this.seed + 17);
    this.arrival = new Float32Array(L.n);
    for (let i = 0; i < L.n; i++) {
      // on entre par le bas des tribunes : léger avantage aux premières rangées
      const rowBias = (L.row[i] / Math.max(1, L.rows - 1)) * 0.35;
      this.arrival[i] = 0.6 + ARRIVAL_SPREAD * Math.min(1, 0.65 * rng.next() + rowBias);
    }
    this.layoutVersion = this.model.version;
  }

  /** Peinture de l'arrivée : sièges vides puis spectateurs qui s'installent. */
  paintArrival(buf: SpectatorBuffers): void {
    if (this.layoutVersion !== this.model.version || this.arrival.length !== this.model.layout.n) this.buildArrival();
    const t = this.stageTime;
    const n = Math.min(this.arrival.length, buf.lift.length);
    const { empty, rest, pop } = this;
    for (let i = 0; i < n; i++) {
      const dtArr = t - this.arrival[i];
      buf.lift[i] = 0;
      if (dtArr < 0) {
        buf.glow[i] = 0;
        buf.color[3 * i] = empty[0]; buf.color[3 * i + 1] = empty[1]; buf.color[3 * i + 2] = empty[2];
      } else {
        const f = Math.exp(-dtArr / 0.35);
        buf.glow[i] = 0.5 * f;
        buf.color[3 * i] = rest[0] + (pop[0] - rest[0]) * f * 0.5;
        buf.color[3 * i + 1] = rest[1] + (pop[1] - rest[1]) * f * 0.5;
        buf.color[3 * i + 2] = rest[2] + (pop[2] - rest[2]) * f * 0.5;
      }
    }
  }
}

const LEADER_START = 6; // s réelles après le début des applaudissements

/** Tribune d'en face (vue de la caméra), à mi-hauteur. */
export function farStandSeat(model: StadiumModel): number {
  const L = model.layout;
  const mid = Math.floor(L.rows / 2);
  let best = 0, bestD = Infinity;
  for (let i = 0; i < L.n; i++) {
    if (L.row[i] !== mid) continue;
    const d = Math.abs(wrapAngle(L.phase[i] - 1.5 * Math.PI));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
