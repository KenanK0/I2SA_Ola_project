/**
 * Pilote la sortie : coursive (files à contresens) ou vomitoire (porte étroite).
 */
import { CROWD } from "@/sim/config";
import { CrowdSim, LaneProfile, flowRate, laneIndex } from "@/sim/crowd";
import { TimeSeries } from "../series";
import type { CrowdSettings } from "../store";

const RESTART_DELAY = 3; // s : pause quand la salle est vide, avant de recommencer

export class CrowdController {
  sim!: CrowdSim;
  /** Vomitoire : débit (pers./s), personnes restantes. Coursive : indicateur de files, nombre de files, débit (pers./s/m). */
  series = new TimeSeries(1500, 3);
  private settings: CrowdSettings;
  private seed: number;
  private run = 0;
  private emptySince = -1;
  private lastSample = -1;
  private profile: LaneProfile | null = null;
  /** Évacuations terminées : durée pour 200 personnes (s). */
  lastLeavingTime = NaN;

  constructor(settings: CrowdSettings, seed: number) {
    this.settings = settings;
    this.seed = seed;
    this.build();
  }

  get dt(): number {
    return this.sim.dt;
  }

  private build(): void {
    const s = this.settings;
    const seed = this.seed + 7919 * this.run;
    this.sim = s.scene === "vomitoire"
      ? CrowdSim.vomitoire({ count: s.count, doorWidth: s.doorWidth, desiredSpeed: s.desiredSpeed, seed })
      : CrowdSim.coursive({ width: s.corridorWidth, length: CROWD.corridor.length, density: s.corridorDensity, seed, reentry: "aleatoire" });
    this.emptySince = -1;
    this.lastSample = -1;
    this.profile = s.scene === "coursive" ? new LaneProfile(s.corridorWidth, 10) : null;
  }

  apply(settings: CrowdSettings, seed: number): void {
    const changed = JSON.stringify(settings) !== JSON.stringify(this.settings) || seed !== this.seed;
    this.settings = settings;
    if (changed) {
      this.seed = seed;
      this.run = 0;
      this.series.clear();
      this.build();
    }
  }

  reset(seed: number): void {
    this.seed = seed;
    this.run = 0;
    this.series.clear();
    this.build();
  }

  /** Temps affiché : continu d'une évacuation à la suivante. */
  private offset = 0;
  get time(): number {
    return this.offset + this.sim.t;
  }

  step(): void {
    const sim = this.sim;
    if (sim.scene === "vomitoire" && sim.remaining() === 0) {
      if (this.emptySince < 0) {
        this.emptySince = sim.t;
        this.lastLeavingTime = sim.exits[sim.exits.length - 1] ?? NaN;
      }
      sim.t += sim.dt;
      if (sim.t - this.emptySince > RESTART_DELAY) {
        this.offset += sim.t;
        this.run++;
        this.build();
      }
      return;
    }
    sim.step();
    const t = this.time;
    if (t - this.lastSample >= 0.5) {
      this.lastSample = t;
      if (sim.scene === "vomitoire") {
        this.series.push(t, flowRate(sim.exits, sim.t, 5), sim.remaining(), NaN);
      } else {
        this.profile?.add(sim);
        const lanesNow = this.profile ? this.profile.lanes() : NaN;
        const idx = laneIndex(sim, CROWD.corridor.laneBand);
        const flow = flowRate(sim.passages, sim.t, 10) / sim.geom.corridorWidth;
        this.series.push(t, idx, lanesNow, flow);
      }
    }
  }
}
