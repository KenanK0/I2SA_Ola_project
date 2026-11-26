/**
 * État de l'interface (onglet, lecture, vitesse, graine, paramètres des modules).
 * Petit magasin externe lu avec useSyncExternalStore : l'état React ne change que lorsqu'un
 * réglage change, jamais à chaque image.
 */
import { useSyncExternalStore } from "react";
import { APPLAUSE, CROWD, OLA, STADIUM } from "@/sim/config";

export type Tab = "ola" | "applause" | "crowd" | "soiree";

export interface OlaSettings {
  triggerN: number;
  oneWay: boolean;
  direction: 1 | -1;
  c: number;
  deltaC: number;
  reading: "A" | "B";
  rows: number;
}

export interface ApplauseSettings {
  regime: "champMoyen" | "local";
  /** h2 : règles émergentes retenues ; h1 : hypothèse du brief telle quelle ; protocole : papier. */
  scenario: "h2" | "h1" | "protocole";
  K: number;
  dispersionRatio: number;
  userWeight: number;
  volume: number;
  muted: boolean;
}

export interface CrowdSettings {
  scene: "coursive" | "vomitoire";
  doorWidth: number;
  desiredSpeed: number;
  count: number;
  corridorWidth: number;
  corridorDensity: number;
}

export interface SoireeSettings {
  stage: number;
  auto: boolean;
  started: boolean;
  leader: boolean;
}

export interface UiState {
  tab: Tab;
  playing: boolean;
  speed: 1 | 2 | 4;
  seed: number;
  /** Incrémenté à chaque réinitialisation demandée. */
  resetToken: number;
  ola: OlaSettings;
  applause: ApplauseSettings;
  crowd: CrowdSettings;
  soiree: SoireeSettings;
  showCriticalMass: boolean;
}

const initial: UiState = {
  tab: "soiree",
  playing: true,
  speed: 1,
  seed: 2026,
  resetToken: 0,
  ola: {
    triggerN: OLA.triggerN,
    oneWay: true,
    direction: 1,
    c: OLA.c,
    deltaC: OLA.deltaC,
    reading: OLA.radiusReading,
    rows: STADIUM.rows,
  },
  applause: {
    regime: "champMoyen",
    scenario: "h2",
    K: APPLAUSE.K,
    dispersionRatio: APPLAUSE.dispersionRatio,
    userWeight: APPLAUSE.userWeight,
    volume: 0.8,
    muted: false,
  },
  crowd: {
    scene: "coursive",
    doorWidth: CROWD.door.doorWidth,
    desiredSpeed: CROWD.door.desiredSpeed,
    count: CROWD.door.count,
    corridorWidth: CROWD.corridor.width,
    corridorDensity: CROWD.corridor.density,
  },
  soiree: { stage: 0, auto: false, started: false, leader: true },
  showCriticalMass: false,
};

let state: UiState = initial;
const listeners = new Set<() => void>();

export function getState(): UiState {
  return state;
}

export function setState(patch: Partial<UiState> | ((s: UiState) => Partial<UiState>)): void {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

export function setOla(p: Partial<OlaSettings>): void {
  setState((s) => ({ ola: { ...s.ola, ...p } }));
}
export function setApplause(p: Partial<ApplauseSettings>): void {
  setState((s) => ({ applause: { ...s.applause, ...p } }));
}
export function setCrowd(p: Partial<CrowdSettings>): void {
  setState((s) => ({ crowd: { ...s.crowd, ...p } }));
}

export function setSoiree(p: Partial<SoireeSettings>): void {
  setState((s) => ({ soiree: { ...s.soiree, ...p } }));
}

export function requestReset(): void {
  setState((s) => ({ resetToken: s.resetToken + 1 }));
}

export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useUi<T>(selector: (s: UiState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(initial));
}
