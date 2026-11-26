/**
 * Couleurs réservées aux états des agents (la seule couleur de l'interface).
 * Paire chaude / froide utilisée partout : chaud = activité, sens A ; froid = calme, sens B.
 * Valeurs sRGB ; converties en linéaire pour le rendu 3D.
 */
export const AGENT_COLORS = {
  repos: "#46566a",
  debout: "#ffb23e",
  refractaire: "#8a5a2c",
  flash: "#fff3dc",
  rapide: "#ff8a4c",
  lent: "#5ec8e5",
  silencieux: "#2a3440",
  sensA: "#ffb23e",
  sensB: "#5ec8e5",
} as const;

/** Couleurs de l'interface (sans teinte : la couleur appartient aux agents). */
export const UI_COLORS = {
  nuit: "#0d141d",
  beton: "#151e29",
  trait: "#2a3746",
  craie: "#dde4ea",
  brume: "#8b9bac",
  terrain: "#0f2217",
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
