"use client";
/**
 * Module Sortie : réglages, légende, graphiques (débit et personnes restantes au vomitoire ;
 * indicateur de files, nombre de files et débit dans la coursive).
 */
import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import { CROWD } from "@/sim/config";
import { LiveChart, axisStyle, frNumber } from "../charts/LiveChart";
import { Choice, Legend, Slider, fr } from "../controls";
import { getEngine } from "../engine";
import { AGENT_COLORS, UI_COLORS } from "../palette";
import { setCrowd, useUi } from "../store";

export function CrowdPanel() {
  const s = useUi((st) => st.crowd);
  return (
    <>
      <section className="bloc">
        <h2>Scène</h2>
        <Choice value={s.scene} onChange={(v) => setCrowd({ scene: v })}
          options={[{ value: "coursive", label: "Coursive, mi-temps" }, { value: "vomitoire", label: "Vomitoire, fin de match" }]} />
        <p style={{ marginTop: 10 }}>
          {s.scene === "coursive"
            ? "Deux flux se croisent dans un couloir. Personne ne décide de former des files : elles apparaissent d’elles-mêmes. Modèle de Helbing et Molnár (1995)."
            : "Une foule pressée vise une porte étroite. Les épaules se coincent, la porte se bouche puis lâche par à-coups. Modèle de Helbing, Farkas et Vicsek (2000)."}
        </p>
        <p>Une sous-population du stade, dans la géométrie des papiers.</p>
      </section>
      {s.scene === "vomitoire" ? (
        <section className="bloc">
          <h2>Réglages</h2>
          <Slider label="Largeur de la porte" value={s.doorWidth} min={0.6} max={2.5} step={0.1} format={(v) => `${fr(v, 1)} m`} onChange={(v) => setCrowd({ doorWidth: v })}
            hint="Papier : 1 m." />
          <Slider label="Vitesse désirée" value={s.desiredSpeed} min={0.5} max={5} step={0.1} format={(v) => `${fr(v, 1)} m/s`} onChange={(v) => setCrowd({ desiredSpeed: v })}
            hint="0,6 m/s : détendu ; 1 m/s : normal ; au-delà de 1,5 m/s : pressé (Helbing et al. 2000)." />
          <Slider label="Personnes" value={s.count} min={50} max={400} step={10} onChange={(v) => setCrowd({ count: v })}
            hint="Papier : 200 personnes dans une salle de 15 × 15 m." />
        </section>
      ) : (
        <section className="bloc">
          <h2>Réglages</h2>
          <Slider label="Largeur du couloir" value={s.corridorWidth} min={3} max={14} step={1} format={(v) => `${v} m`} onChange={(v) => setCrowd({ corridorWidth: v })}
            hint={`Papier : ${fr(CROWD.corridor.lanesSlope * s.corridorWidth + CROWD.corridor.lanesIntercept, 1)} files attendues à 0,3 piéton/m².`} />
          <Slider label="Densité" value={s.corridorDensity} min={0.1} max={1} step={0.05} format={(v) => `${fr(v)} /m²`} onChange={(v) => setCrowd({ corridorDensity: v })}
            hint={`${Math.round(s.corridorDensity * s.corridorWidth * CROWD.corridor.length)} piétons sur ${CROWD.corridor.length} m.`} />
        </section>
      )}
      <section className="bloc">
        <h2>Légende</h2>
        {s.scene === "coursive" ? (
          <Legend items={[
            { color: AGENT_COLORS.sensA, label: "Vers la droite" },
            { color: AGENT_COLORS.sensB, label: "Vers la gauche" },
            { color: "#7d8a98", label: "Murs" },
          ]} />
        ) : (
          <Legend items={[
            { color: AGENT_COLORS.sensA, label: "Avance librement" },
            { color: AGENT_COLORS.flash, label: "Comprimé", detail: "plus la teinte est claire, plus la force de contact subie est forte (blanc : 1 500 N)" },
            { color: "#7d8a98", label: "Murs" },
          ]} />
        )}
      </section>
    </>
  );
}

interface CrowdData { flowV0: { v0: number; flow: number; leaving: number }[]; referenceFlow: number }

/** Débit en fonction de la vitesse désirée (précalculé par exp:crowd), avec la vitesse choisie. */
function FasterIsSlower({ v0Override }: { v0Override?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<CrowdData | null>(null);
  const stored = useUi((s) => s.crowd.desiredSpeed);
  const v0 = v0Override ?? stored;
  useEffect(() => {
    fetch("data/crowd.json").then((r) => (r.ok ? r.json() : null)).then(setData).catch(() => setData(null));
  }, []);
  useEffect(() => {
    const el = host.current;
    if (!el || !data) return;
    const xs = data.flowV0.map((f) => f.v0);
    const plot = new uPlot({
      width: el.clientWidth, height: el.clientHeight, legend: { show: false }, cursor: { show: false },
      scales: { x: { time: false, range: [0, 5.2] }, y: { range: [0, Math.max(...data.flowV0.map((f) => f.flow)) * 1.25] } },
      axes: [
        { ...axisStyle(), size: 30, values: (_u, v) => v.map((x) => `${frNumber(x, 0)} m/s`) },
        { ...axisStyle(), size: 46, values: (_u, v) => v.map((x) => frNumber(x, 1)) },
      ],
      series: [{}, { stroke: UI_COLORS.craie, width: 2, points: { show: true, size: 6, fill: UI_COLORS.craie } }, { stroke: AGENT_COLORS.sensA, width: 0, points: { show: true, size: 12, fill: AGENT_COLORS.sensA } }],
    }, [xs, data.flowV0.map((f) => f.flow), xs.map(() => null)] as uPlot.AlignedData, el);
    const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    (el as HTMLDivElement & { _plot?: uPlot })._plot = plot;
    return () => { ro.disconnect(); plot.destroy(); };
  }, [data]);
  // marque la vitesse choisie par interpolation sur la courbe
  useEffect(() => {
    const el = host.current as (HTMLDivElement & { _plot?: uPlot }) | null;
    if (!el?._plot || !data) return;
    const xs = data.flowV0.map((f) => f.v0);
    let y: number | null = null;
    for (let k = 1; k < xs.length; k++) if (v0 >= xs[k - 1] && v0 <= xs[k]) {
      const f = (v0 - xs[k - 1]) / (xs[k] - xs[k - 1]);
      y = data.flowV0[k - 1].flow + f * (data.flowV0[k].flow - data.flowV0[k - 1].flow);
    }
    const allX = [...xs];
    const ys = data.flowV0.map((f) => f.flow as number | null);
    const marks = xs.map(() => null as number | null);
    const idx = allX.findIndex((x) => x > v0);
    const at = idx < 0 ? allX.length : idx;
    allX.splice(at, 0, v0);
    ys.splice(at, 0, null);
    marks.splice(at, 0, y);
    el._plot.setData([allX, ys, marks] as uPlot.AlignedData, false);
  }, [v0, data]);
  return (
    <div className="graphe">
      <div className="graphe-tete">
        <span className="graphe-titre">Plus vite, c’est plus lent</span>
      </div>
      <div className="graphe-note">débit à la porte de 1 m selon la vitesse désirée (exp:crowd)</div>
      <div className="graphe-trace" ref={host}>{data ? null : <p className="graphe-note">Lancez npm run exp:crowd.</p>}</div>
    </div>
  );
}

export function CrowdCharts({ scene: forced }: { scene?: "coursive" | "vomitoire" } = {}) {
  const stored = useUi((s) => s.crowd.scene);
  const scene = forced ?? stored;
  const crowd = getEngine().crowd;
  const col = (c: number) => () => {
    const d = crowd.series.toAligned();
    return { version: crowd.series.version, data: [d[0], d[c + 1]] };
  };
  if (scene === "vomitoire") {
    return (
      <>
        <LiveChart key="debit" title="Débit à la porte" unit="pers./s" window={60}
          series={[{ label: "débit", color: UI_COLORS.craie }, { label: "référence", color: UI_COLORS.brume, width: 1, dash: [5, 5] }]}
          source={() => { const s = col(0)(); return { version: s.version, data: [...s.data, s.data[0].map(() => CROWD.door.referenceFlow)] }; }}
          readout={() => ({ value: frNumber(crowd.series.last(0), 2), note: "moyenne sur 5 s ; papier : 0,73 pers./s à 0,8 m/s" })}
          yRange={(_a, max) => [0, Math.max(2, max * 1.2)]} />
        <LiveChart key="restants" title="Encore dans la salle" unit="" window={60}
          series={[{ label: "restants", color: AGENT_COLORS.sensA }]}
          source={col(1)}
          readout={() => ({
            value: String(crowd.series.last(1) || 0),
            note: Number.isFinite(crowd.lastLeavingTime) ? `dernière évacuation : ${frNumber(crowd.lastLeavingTime, 0)} s` : "évacuation en cours",
          })}
          yRange={(_a, max) => [0, Math.max(50, max * 1.1)]} />
        <FasterIsSlower v0Override={forced ? getEngine().crowd.sim.s.v0[0] : undefined} />
      </>
    );
  }
  return (
    <>
      <LiveChart key="indicateur" title="Indicateur de files" unit="" window={90}
        series={[{ label: "indicateur", color: UI_COLORS.craie }, { label: "hasard", color: UI_COLORS.brume, width: 1, dash: [5, 5] }]}
        source={() => { const s = col(0)(); return { version: s.version, data: [...s.data, s.data[0].map(() => 0.5)] }; }}
        readout={() => ({ value: frNumber(crowd.series.last(0), 2), note: "part des voisins de bande qui vont dans le même sens ; 0,5 = mélange" })}
        yRange={[0.3, 1]} />
      <LiveChart key="files" title="Nombre de files" unit="" window={90}
        series={[{ label: "files", color: UI_COLORS.craie }]}
        source={col(1)}
        readout={() => {
          const W = crowd.sim.geom.corridorWidth;
          return { value: frNumber(crowd.series.last(1), 0), note: `moyenne sur 10 s ; papier : ${frNumber(CROWD.corridor.lanesSlope * W + CROWD.corridor.lanesIntercept, 1)} pour ${W} m (fig. 3)` };
        }}
        yRange={(_a, max) => [0, Math.max(8, max + 2)]} />
      <LiveChart key="debitc" title="Débit" unit="pers./s/m" window={90}
        series={[{ label: "débit", color: UI_COLORS.craie }]}
        source={col(2)}
        readout={() => ({ value: frNumber(crowd.series.last(2), 2), note: "passages en bout de couloir, par mètre de largeur" })}
        yRange={(_a, max) => [0, Math.max(0.5, max * 1.3)]} />
    </>
  );
}
