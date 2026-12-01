/**
 * État de l'interface : lecture, vitesse, graine, caméra, réglages de la foule.
 * Petit magasin externe lu avec useSyncExternalStore : l'état React ne change que lorsqu'un
 * réglage change, jamais à chaque image.
 */
import { useSyncExternalStore } from "react";
import { OLA, REAL } from "@/sim/config";

export type CameraMode = "ensemble" | "tribune";

export interface OlaSettings {
  /** Bloc de tribune (lancement réaliste) ou petit groupe compact (protocole du papier). */
  launch: "bloc" | "groupe";
  blockWidth: number;
  triggerN: number;
  direction: 1 | -1;
  c: number;
  deltaC: number;
  /** Perception tournée vers le côté (voisinage elliptique) ou voisinage circulaire du papier. */
  perception: "laterale" | "papier";
  participation: number;
  fatigue: boolean;
}

export interface UiState {
  playing: boolean;
  speed: 1 | 2 | 4;
  seed: number;
  /** Incrémenté à chaque réinitialisation demandée. */
  resetToken: number;
  camera: CameraMode;
  /** Siège de la caméra « dans la tribune » (-1 : place par défaut). */
  tribuneSeat: number;
  /** Prochain clic sur les gradins : choisir sa place au lieu de lancer une vague. */
  pickingSeat: boolean;
  /** Couleurs des états du modèle au lieu des vêtements. */
  showStates: boolean;
  panelOpen: boolean;
  panelTab: "foule" | "mesures";
  showCriticalMass: boolean;
  /** Compte à rebours affiché (3, 2, 1, 0 = « debout »), null hors lancement. */
  countdown: number | null;
  /** Préparation des voisinages en cours (quelques secondes). */
  preparing: boolean;
  ola: OlaSettings;
}

const initial: UiState = {
  playing: true,
  speed: 1,
  seed: 2026,
  resetToken: 0,
  camera: "ensemble",
  tribuneSeat: -1,
  pickingSeat: false,
  showStates: false,
  panelOpen: true,
  panelTab: "foule",
  showCriticalMass: false,
  countdown: null,
  preparing: true,
  ola: {
    launch: "bloc",
    blockWidth: REAL.blockWidth,
    triggerN: OLA.triggerN,
    direction: 1,
    c: OLA.c,
    deltaC: OLA.deltaC,
    perception: "laterale",
    participation: REAL.participation,
    fatigue: true,
  },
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
