"use client";
/**
 * Courbe P(N, c) : probabilité de déclencher une vague selon le nombre d'initiateurs.
 * Précalculée par `npm run exp:ola` (128 essais par point) et lue dans public/data/ola.json :
 * le calcul complet prend plusieurs minutes, trop pour l'interface.
 */
import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import { axisStyle, frNumber } from "../charts/LiveChart";
import { UI_COLORS } from "../palette";
import { setState } from "../store";

interface Series { layout: "tribune" | "stade"; reading: "A" | "B"; R: number; c: number; depart: string; perception?: "papier" | "laterale"; N: number[]; P: number[]; N50: number }
interface OlaData { trials: number; successDistance: number; series: Series[]; generatedBy: string }

const GREYS = ["#f2f5f8", "#cdd6de", "#a8b5c2", "#8494a5", "#647487", "#4a5a6c"];

function colorOf(s: Series, k: number): string {
  if (s.layout === "tribune") return GREYS[k % GREYS.length];
  return s.perception === "laterale" ? UI_COLORS.vague : UI_COLORS.craie;
}

export function CriticalMass() {
  const [data, setData] = useState<OlaData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("data/ola.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setData)
      .catch(() => setError("Résultats introuvables : lancez npm run exp:ola pour les produire."));
  }, []);

  const shown = data
    ? [
        ...data.series.filter((s) => s.layout === "tribune" && s.reading === "B" && s.depart === "libre"),
        ...data.series.filter((s) => s.layout === "stade" && s.reading === "B" && s.depart === "libre"),
      ]
    : [];

  useEffect(() => {
    const el = host.current;
    if (!el || !shown.length) return;
    const N = shown[0].N;
    const opts: uPlot.Options = {
      width: el.clientWidth,
      height: el.clientHeight,
      legend: { show: false },
      cursor: { show: false },
      scales: { x: { time: false, range: [0, 60] }, y: { range: [0, 1.02] } },
      axes: [
        { ...axisStyle(), label: "Taille du groupe d’initiateurs N", size: 50 },
        { ...axisStyle(), label: "Probabilité de vague P", size: 56, values: (_u, v) => v.map((x) => frNumber(x, 1)) },
      ],
      series: [
        {},
        ...shown.map((s, k) => ({
          stroke: colorOf(s, k),
          width: s.layout === "stade" ? 3 : 1.6,
          dash: s.layout === "stade" && s.perception !== "laterale" ? [7, 4] : undefined,
          points: { show: false },
        })),
      ],
    };
    const plot = new uPlot(opts, [N, ...shown.map((s) => s.P)] as uPlot.AlignedData, el);
    const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => { ro.disconnect(); plot.destroy(); };
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="voile" role="dialog" aria-label="Masse critique">
      <div className="voile-principal">
        <h2>Masse critique</h2>
        <p>
          Probabilité qu’un groupe de N spectateurs déclenche une vague, pour plusieurs seuils moyens c.
          Tribune de 80 rangées comme dans Farkas et al. 2002 (fig. 1c), {data?.trials ?? 128} essais par point ;
          une vague réussit si son front atteint {data?.successDistance ?? 100} sièges du groupe. Le passage de 0 à 1 est brutal : c’est la masse critique.
          Sur notre stade, en pointillés avec la perception du papier, en ambre avec la perception tournée vers la vague (participation de 95 %) :
          chacun voit plus de voisins assis, il faut donc un groupe plus grand.
        </p>
        <div className="voile-trace" ref={host}>{error ? <p>{error}</p> : null}</div>
      </div>
      <div className="voile-cote">
        <button className="bouton-icone fermer" onClick={() => setState({ showCriticalMass: false })} aria-label="Fermer">×</button>
        <table className="tableau">
          <thead><tr><th>Courbe</th><th>N pour P = 0,5</th></tr></thead>
          <tbody>
            {shown.map((s, k) => (
              <tr key={`${s.layout}-${s.perception ?? "papier"}-${s.c}`}>
                <td>
                  <span style={{ display: "inline-block", width: 18, height: 3, marginRight: 8, verticalAlign: "middle", background: colorOf(s, k) }} />
                  {s.layout === "stade" ? (s.perception === "laterale" ? "Stade, vague qui arrive" : "Stade, voisins proches") : "Tribune du papier"}, c = {frNumber(s.c, 2)}
                </td>
                <td>{Number.isFinite(s.N50) ? frNumber(s.N50, 1) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ marginTop: 16 }}>Papier : la transition se situe entre N = 20 et 40 pour c entre 0,25 et 0,30 (axes de la fig. 1c).</p>
      </div>
    </div>
  );
}
