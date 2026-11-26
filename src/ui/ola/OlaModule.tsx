"use client";
/**
 * Module Ola : panneau de réglages, graphiques en direct et courbe de masse critique.
 */
import { OLA } from "@/sim/config";
import { wrapAngle } from "@/sim/stadium";
import { LiveChart, frNumber } from "../charts/LiveChart";
import { Choice, Legend, Slider, fr } from "../controls";
import { getEngine } from "../engine";
import { AGENT_COLORS, UI_COLORS } from "../palette";
import { getState, setOla, setState, useUi } from "../store";

/** Siège de départ par défaut : tribune d'en face (vue de la caméra), à mi-hauteur. */
export function defaultTriggerSeat(): number {
  const L = getEngine().model.layout;
  const mid = Math.floor(L.rows / 2);
  let best = 0, bestD = Infinity;
  for (let i = 0; i < L.n; i++) {
    if (L.row[i] !== mid) continue;
    const d = Math.abs(wrapAngle(L.phase[i] - 1.5 * Math.PI));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

export function OlaPanel() {
  const s = useUi((st) => st.ola);
  const engine = getEngine();
  return (
    <>
      <section className="bloc">
        <h2>Lancer une vague</h2>
        <p>Cliquez sur une tribune : les N spectateurs les plus proches se lèvent ensemble.</p>
        <Slider label="Initiateurs N" value={s.triggerN} min={1} max={120} step={1} onChange={(v) => setOla({ triggerN: v })}
          hint="Masse critique mesurée sur ce stade : N ≈ 10 (exp:ola)." />
        <Choice label="Départ" value={s.oneWay ? "un" : "libre"} onChange={(v) => setOla({ oneWay: v === "un" })}
          options={[{ value: "un", label: "Dans un seul sens" }, { value: "libre", label: "Libre" }]} />
        <Choice label="Côté amont" value={s.direction} onChange={(v) => setOla({ direction: v })}
          options={[{ value: 1, label: "Sens horaire" }, { value: -1, label: "Sens antihoraire" }]} />
        <button className="action" onClick={() => engine.ola.triggerAt(defaultTriggerSeat())}>Lancer depuis la tribune d’en face</button>
      </section>
      <section className="bloc">
        <h2>Modèle</h2>
        <Slider label="Seuil moyen c" value={s.c} min={0.15} max={0.4} step={0.01} format={(v) => fr(v)} onChange={(v) => setOla({ c: v })}
          hint="Farkas et al. 2002 : c = 0,25." />
        <Slider label="Dispersion des seuils Δc" value={s.deltaC} min={0} max={0.1} step={0.01} format={(v) => fr(v)} onChange={(v) => setOla({ deltaC: v })}
          hint="Seuils tirés dans [c − Δc, c + Δc]. Papier : 0,05." />
        <Choice label="Rayon d’interaction R" value={s.reading} onChange={(v) => setOla({ reading: v })}
          options={[{ value: "B", label: "5 sièges (3 m)" }, { value: "A", label: "3 sièges" }]} />
        <Slider label="Rangées" value={s.rows} min={6} max={70} step={1} onChange={(v) => setOla({ rows: v })}
          hint={`${getEngine().model.layout.n.toLocaleString("fr-FR")} spectateurs`} />
        <button className="action" onClick={() => setState({ showCriticalMass: true })}>Voir la masse critique P(N, c)</button>
      </section>
      <section className="bloc">
        <h2>Légende</h2>
        <Legend items={[
          { color: AGENT_COLORS.repos, label: "Assis, prêt", detail: "au repos, excitable" },
          { color: AGENT_COLORS.debout, label: "Debout", detail: `${OLA.nActive} étapes actives` },
          { color: AGENT_COLORS.refractaire, label: "Rassis, pas encore prêt", detail: `${OLA.nRefractory} étapes réfractaires` },
        ]} />
      </section>
    </>
  );
}

const STATUS_FR: Record<string, string> = {
  aucune: "Aucune vague : cliquez sur une tribune",
  "en cours": "Vague en cours",
  morte: "La vague s’est éteinte",
  "tour complet": "Tour complet",
};

export function OlaCharts() {
  const ola = getEngine().ola;
  const src = (cols: number[]) => () => {
    const d = ola.series.toAligned();
    return { version: ola.series.version, data: [d[0], ...cols.map((c) => d[c + 1])] };
  };
  const target = (value: number) => () => {
    const d = ola.series.toAligned();
    return d[0].map(() => value);
  };
  return (
    <>
      <LiveChart
        title="Vitesse"
        unit="sièges/s"
        window={40}
        series={[{ label: "mesurée", color: UI_COLORS.craie }, { label: "cible", color: UI_COLORS.brume, width: 1, dash: [5, 5] }]}
        source={() => { const s = src([0])(); return { version: s.version, data: [...s.data, target(20)()] }; }}
        readout={() => ({ value: frNumber(ola.series.last(0)), note: "cible : 20 sièges/s (12 m/s), Farkas 2002" })}
        yRange={[0, 40]}
      />
      <LiveChart
        title="Largeur"
        unit="sièges"
        window={40}
        series={[{ label: "mesurée", color: UI_COLORS.craie }, { label: "cible", color: UI_COLORS.brume, width: 1, dash: [5, 5] }]}
        source={() => { const s = src([1])(); return { version: s.version, data: [...s.data, target(15)()] }; }}
        readout={() => ({ value: frNumber(ola.series.last(1)), note: "cible : environ 15 sièges (6 à 12 m)" })}
        yRange={[0, 30]}
      />
      <LiveChart
        title="Spectateurs debout"
        unit=""
        window={40}
        series={[{ label: "debout", color: AGENT_COLORS.debout }]}
        source={src([2])}
        readout={() => {
          const snap = ola.snapshot;
          const status = snap?.status ?? "aucune";
          let note = STATUS_FR[status];
          if (status === "aucune" && getState().tab === "soiree") note = "La vague part dans un instant";
          if (status === "tour complet" && snap) note = `Tour complet (${snap.laps})`;
          if (snap && snap.waves > 1) note += `, ${snap.waves} vagues`;
          return { value: (ola.series.last(2) || 0).toLocaleString("fr-FR"), note };
        }}
        yRange={(_min, max) => [0, Math.max(100, max * 1.2)]}
      />
    </>
  );
}
