"use client";
/**
 * Graphique en direct (uPlot). Lit sa source quelques fois par seconde et ne redessine que si
 * la série a changé. La valeur courante s'affiche en grand, comme sur un tableau d'affichage.
 *
 * uPlot : ~50 ko, rendu canvas, conçu pour des séries temporelles mises à jour en continu.
 */
import { useEffect, useRef } from "react";
import uPlot from "uplot";
import { UI_COLORS } from "../palette";

export interface LiveSeries {
  label: string;
  color: string;
  width?: number;
  dash?: number[];
}

export interface LiveChartProps {
  title: string;
  unit: string;
  series: LiveSeries[];
  /** Renvoie la version courante et les données [x, y1, y2...]. */
  source: () => { version: number; data: (number | null)[][] } | null;
  /** Valeur affichée en grand (texte déjà formaté) et note sous le titre. */
  readout?: () => { value: string; note?: string };
  yRange?: [number, number] | ((min: number, max: number) => [number, number]);
  xLabel?: string;
  /** Fenêtre de temps affichée (s) ; sinon toute la série. */
  window?: number;
  refreshMs?: number;
}

export function axisStyle(): Partial<uPlot.Axis> {
  return {
    stroke: UI_COLORS.brume,
    grid: { stroke: "rgba(42, 55, 70, 0.7)", width: 1 },
    ticks: { stroke: "rgba(42, 55, 70, 0.9)", width: 1, size: 4 },
    font: "14px 'Barlow Semi Condensed', sans-serif",
    labelFont: "14px 'Barlow Semi Condensed', sans-serif",
  };
}

/** Nombre de décimales adapté à l'écart entre graduations. */
export function decimalsFor(incr: number): number {
  if (!Number.isFinite(incr) || incr <= 0) return 0;
  return Math.max(0, Math.min(3, -Math.floor(Math.log10(incr) + 1e-9)));
}

export const frNumber = (v: number, digits = 1): string =>
  Number.isFinite(v) ? v.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "–";

export function LiveChart(props: LiveChartProps) {
  const host = useRef<HTMLDivElement>(null);
  const valueEl = useRef<HTMLSpanElement>(null);
  const noteEl = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const p = propsRef.current;
    const opts: uPlot.Options = {
      width: Math.max(100, el.clientWidth),
      height: Math.max(60, el.clientHeight),
      legend: { show: false },
      cursor: { show: false },
      padding: [6, 4, 0, 0],
      scales: {
        x: { time: false },
        y: {
          range: typeof p.yRange === "function"
            ? (_u, min, max) => (p.yRange as (a: number, b: number) => [number, number])(min, max)
            : p.yRange ?? ((_u, min, max) => [Math.min(0, min), Math.max(1, max * 1.15)]),
        },
      },
      axes: [
        { ...axisStyle(), size: 30, values: (_u, v) => v.map((x) => `${Math.round(x)} s`) },
        { ...axisStyle(), size: 46, values: (_u, v, _a, _s, incr) => v.map((x) => frNumber(x, decimalsFor(incr))) },
      ],
      series: [{}, ...p.series.map((s) => ({ stroke: s.color, width: s.width ?? 2, dash: s.dash, points: { show: false }, spanGaps: false }))],
    };
    const empty: uPlot.AlignedData = [[], ...p.series.map(() => [])];
    const plot = new uPlot(opts, empty, el);
    let lastVersion = -1;
    const tick = () => {
      const q = propsRef.current;
      const src = q.source();
      if (src && src.version !== lastVersion) {
        lastVersion = src.version;
        const data = src.data;
        const xs = data[0] as number[];
        if (q.window && xs.length) {
          const tMax = xs[xs.length - 1];
          plot.setScale("x", { min: Math.max(0, tMax - q.window), max: Math.max(q.window, tMax) });
        }
        plot.setData(data as uPlot.AlignedData, !q.window);
      }
      if (q.readout) {
        const r = q.readout();
        if (valueEl.current) valueEl.current.textContent = r.value;
        if (noteEl.current) noteEl.current.textContent = r.note ?? "";
      }
    };
    const id = window.setInterval(tick, propsRef.current.refreshMs ?? 250);
    const ro = new ResizeObserver(() => plot.setSize({ width: Math.max(100, el.clientWidth), height: Math.max(60, el.clientHeight) }));
    ro.observe(el);
    tick();
    return () => {
      window.clearInterval(id);
      ro.disconnect();
      plot.destroy();
    };
  }, []);

  return (
    <div className="graphe">
      <div className="graphe-tete">
        <span className="graphe-titre">{props.title}</span>
        <span className="graphe-valeur" ref={valueEl}>–</span>
        <span className="graphe-unite">{props.unit}</span>
      </div>
      <div className="graphe-note" ref={noteEl} />
      <div className="graphe-trace" ref={host} />
    </div>
  );
}
