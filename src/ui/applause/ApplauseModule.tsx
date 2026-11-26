"use client";
/**
 * Module Applaudissements : réglages, son, graphiques q(t), fréquence moyenne, intensité du bruit.
 */
import { useEffect, useState } from "react";
import { applauseAudio } from "@/audio/applauseAudio";
import { APPLAUSE } from "@/sim/config";
import { LiveChart, frNumber } from "../charts/LiveChart";
import { Choice, Legend, Slider, fr } from "../controls";
import { getEngine } from "../engine";
import { AGENT_COLORS, UI_COLORS } from "../palette";
import { setApplause, useUi } from "../store";

export function useAudioStarted(): [boolean, () => void] {
  const [started, setStarted] = useState(applauseAudio.started);
  useEffect(() => {
    const id = window.setInterval(() => setStarted(applauseAudio.started), 500);
    return () => window.clearInterval(id);
  }, []);
  return [started, () => { void applauseAudio.start().then(() => setStarted(applauseAudio.started)); }];
}

export function ApplausePanel() {
  const s = useUi((st) => st.applause);
  const [started, start] = useAudioStarted();
  return (
    <>
      <section className="bloc">
        <h2>Écouter le stade</h2>
        {started ? (
          <p>Le son suit les claquements simulés. Appuyez sur la barre espace en rythme pour applaudir avec le stade.</p>
        ) : (
          <>
            <p>Le navigateur attend un geste avant de jouer du son.</p>
            <button className="action" onClick={start}>Activer le son</button>
          </>
        )}
        <Slider label="Volume" value={s.volume} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => setApplause({ volume: v })} />
        <Slider label="Poids de vos claquements" value={s.userWeight} min={0} max={0.5} step={0.01}
          format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => setApplause({ userWeight: v })}
          hint="En part de la foule : à 10 %, vous pesez comme 4 900 spectateurs." />
      </section>
      <section className="bloc">
        <h2>Scénario</h2>
        <Choice value={s.scenario} onChange={(v) => setApplause({ scenario: v })}
          options={[{ value: "h2", label: "Émergent" }, { value: "h1", label: "Hypothèse H1" }, { value: "protocole", label: "Protocole du papier" }]} />
        <p style={{ marginTop: 10 }}>
          {s.scenario === "protocole"
            ? "Néda et al. 2000 : périodes doublées à t = 21 s, retour progressif à partir de 35 s (temps du papier, rejoués 2,2 fois plus vite)."
            : s.scenario === "h1"
              ? "Règles du brief telles quelles : bascule individuelle au hasard, accélération si le bruit manque. Elles ne synchronisent pas le stade."
              : "Chacun imite le mode de ses voisins, garde le rythme lent un moment, puis accélère si le bruit lui manque. L’envie s’éteint peu à peu."}
        </p>
        <Choice label="Couplage" value={s.regime} onChange={(v) => setApplause({ regime: v })}
          options={[{ value: "champMoyen", label: "Salle de concert" }, { value: "local", label: "Stade réel" }]} />
        <p style={{ marginTop: 10 }}>
          {s.regime === "local"
            ? "Chaque tribune entend surtout ses voisines, avec le retard du son (343 m/s) : jusqu’à 0,7 s d’un bout à l’autre du stade."
            : "Tout le monde entend tout le monde, sans délai : le champ moyen du modèle de Kuramoto."}
        </p>
      </section>
      <section className="bloc">
        <h2>Modèle</h2>
        <Slider label="Couplage K" value={s.K} min={0} max={3} step={0.05} format={(v) => `${fr(v)} s⁻¹`} onChange={(v) => setApplause({ K: v })}
          hint="Papier : K = 0,8 s⁻¹, entre les seuils des deux modes (temps du papier)." />
        <Slider label="Rapport des dispersions D_I / D_II" value={s.dispersionRatio} min={1} max={4} step={0.1} format={(v) => fr(v, 1)} onChange={(v) => setApplause({ dispersionRatio: v })}
          hint="Mesuré par Néda et al. : 2,5. Simulation du papier : 2." />
      </section>
      <section className="bloc">
        <h2>Légende</h2>
        <Legend items={[
          { color: AGENT_COLORS.rapide, label: "Mode I, rapide", detail: "enthousiaste, fréquences dispersées" },
          { color: AGENT_COLORS.lent, label: "Mode II, lent", detail: "période doublée, dispersion réduite" },
          { color: AGENT_COLORS.flash, label: "Claquement", detail: "chaque spectateur s’allume quand il frappe" },
          { color: AGENT_COLORS.silencieux, label: "A cessé d’applaudir" },
        ]} />
      </section>
    </>
  );
}

export function ApplauseCharts() {
  const ap = getEngine().applause;
  const col = (c: number) => () => {
    const d = ap.series.toAligned();
    return { version: ap.series.version, data: [d[0], d[c + 1]] };
  };
  return (
    <>
      <LiveChart
        title="Synchronie q"
        unit=""
        window={60}
        series={[{ label: "q", color: UI_COLORS.craie }]}
        source={col(0)}
        readout={() => {
          const q = ap.series.last(0);
          return { value: frNumber(q, 2), note: q > 0.35 ? "Applaudissements rythmés" : q > 0.15 ? "Le rythme se cherche" : "Désordre : chacun à son rythme" };
        }}
        yRange={[0, 1]}
      />
      <LiveChart
        title="Fréquence moyenne"
        unit="Hz"
        window={60}
        series={[{ label: "f", color: UI_COLORS.craie }]}
        source={col(1)}
        readout={() => {
          const slow = ap.series.last(3);
          return { value: frNumber(ap.series.last(1), 2), note: Number.isFinite(slow) ? `${Math.round(slow * 100)} % en mode lent` : "" };
        }}
        yRange={[0, (APPLAUSE.omegaMean / (2 * Math.PI)) * APPLAUSE.timeScale * 1.4]}
      />
      <LiveChart
        title="Intensité du bruit"
        unit="claq./s"
        window={60}
        series={[{ label: "bruit", color: UI_COLORS.craie }]}
        source={col(2)}
        readout={() => ({ value: frNumber(ap.series.last(2), 2), note: "par spectateur, moyenne sur 3 s (temps du papier)" })}
        yRange={[0, (APPLAUSE.omegaMean / (2 * Math.PI)) * APPLAUSE.timeScale * 1.4]}
      />
    </>
  );
}
