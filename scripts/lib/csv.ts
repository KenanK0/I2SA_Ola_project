/**
 * Écriture des résultats d'expériences : CSV dans data/ (paramètres en tête, lignes « # clé=valeur »)
 * et JSON dans public/data/ pour l'interface.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "..", "..");

export function writeCsv(name: string, params: Record<string, unknown>, columns: string[], rows: (number | string)[][]): string {
  const path = resolve(ROOT, "data", name);
  mkdirSync(dirname(path), { recursive: true });
  const head = Object.entries(params).map(([k, v]) => `# ${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  const body = rows.map((r) => r.map((v) => (typeof v === "number" ? fmt(v) : v)).join(","));
  writeFileSync(path, [...head, columns.join(","), ...body].join("\n") + "\n");
  return path;
}

export function writeJson(name: string, data: unknown): string {
  const path = resolve(ROOT, "public", "data", name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data));
  return path;
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return "NaN";
  if (Number.isInteger(v)) return String(v);
  return v.toPrecision(6);
}

export function timer(): () => string {
  const t0 = performance.now();
  return () => `${((performance.now() - t0) / 1000).toFixed(1)} s`;
}
