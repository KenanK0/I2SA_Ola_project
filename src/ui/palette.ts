/**
 * Couleurs.
 * - AGENT_COLORS : états du modèle (vue « états ») et la teinte chaude de la vague.
 * - CROWD_TINTS : tenues des spectateurs (vue normale). Tenues sobres sur les côtés, deux virages
 *   de supporters aux couleurs de leur équipe.
 * - UI_COLORS : interface.
 * Valeurs sRGB ; converties en linéaire pour le rendu 3D.
 */
export const AGENT_COLORS = {
  repos: "#46566a",
  debout: "#ffb23e",
  refractaire: "#8a5a2c",
} as const;

export const CROWD_TINTS = {
  neutral: ["#3c4654", "#55606d", "#2f3a48", "#6b6458", "#4b5a52", "#7a7f86", "#2c3036", "#5a4a44", "#8d939a", "#3f4e63"],
  home: ["#1f5fa8", "#2a6fc0", "#e8edf2", "#18467c"],
  away: ["#b8322c", "#cf4a33", "#f1ece4", "#8a2420"],
} as const;

export const UI_COLORS = {
  nuit: "#0b1219",
  beton: "#121b24",
  trait: "#25323f",
  craie: "#e6ebef",
  brume: "#8d9caa",
  vague: "#ffb23e",
} as const;

/** Convertit une couleur sRGB hexadécimale en composantes linéaires. */
export function hexToLinear(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  const c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => {
    const s = x / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return [c[0], c[1], c[2]];
}
