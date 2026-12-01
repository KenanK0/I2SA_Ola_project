"use client";
/**
 * Panneau latéral (« Foule » : lancement, comportement, affichage ; « Mesures » : graphiques en
 * direct comparés au papier) et bandeau d'état de la vague sur la vue 3D.
 */
import { useEffect, useRef } from "react";
import { OLA, REAL } from "@/sim/config";
import { LiveChart, frNumber } from "../charts/LiveChart";
import { Choice, Legend, Slider, fr } from "../controls";
import { getEngine } from "../engine";
import { AGENT_COLORS, UI_COLORS } from "../palette";
import { setOla, setState, useUi } from "../store";

export function OlaPanel() {
  const tab = useUi((s) => s.panelTab);
  return (
    <>
      <div className="onglets-panneau" role="tablist" aria-label="Panneau">
        <button role="tab" aria-selected={tab === "foule"} onClick={() => setState({ panelTab: "foule" })}>Foule</button>
        <button role="tab" aria-selected={tab === "mesures"} onClick={() => setState({ panelTab: "mesures" })}>Mesures</button>
      </div>
      {tab === "foule" ? <CrowdSettings /> : <Measures />}
    </>
  );
}

function CrowdSettings() {
  const s = useUi((st) => st.ola);
  const showStates = useUi((st) => st.showStates);
  return (
    <>
      <section className="bloc">
        <h2>Lancement</h2>
        <Choice value={s.launch} onChange={(v) => setOla({ launch: v })}
          options={[{ value: "bloc", label: "Un bloc de tribune" }, { value: "groupe", label: "Un petit groupe" }]} />
        {s.launch === "bloc" ? (
          <Slider label="Largeur du bloc" value={s.blockWidth} min={2} max={20} step={1} format={(v) => `${v} sièges`} onChange={(v) => setOla({ blockWidth: v })}
            hint="Toute la hauteur de la tribune se lève sur un « 3, 2, 1 », comme dans un vrai stade." />
        ) : (
          <Slider label="Taille du groupe" value={s.triggerN} min={1} max={120} step={1} format={(v) => `${v} personnes`} onChange={(v) => setOla({ triggerN: v })}
            hint="Le protocole du papier : un groupe compact, autour du siège cliqué. Voir la masse critique dans Mesures." />
        )}
        <Choice label="Sens" value={s.direction} onChange={(v) => setOla({ direction: v })}
          options={[{ value: 1, label: "Horaire" }, { value: -1, label: "Antihoraire" }]} />
      </section>
      <section className="bloc">
        <h2>Comportement des spectateurs</h2>
        <Choice label="Ce que chacun regarde" value={s.perception} onChange={(v) => setOla({ perception: v })}
          options={[{ value: "laterale", label: "La vague qui arrive" }, { value: "papier", label: "Ses voisins proches" }]} />
        <small className="aide">
          {s.perception === "laterale"
            ? `On tourne la tête vers la vague : on voit toute la colonne voisine, jusqu’à ${REAL.perceptionKappa} fois plus loin en travers des rangées. Le front reste droit.`
            : "Voisinage circulaire du papier (Farkas et al. 2002). Lancée par un petit groupe, la vague part en arc avant de se redresser."}
        </small>
        <Slider label="Participation" value={s.participation} min={0.6} max={1} step={0.01} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => setOla({ participation: v })}
          hint="Les autres restent assis, quoi qu’il arrive." />
        <Choice label="Fatigue" value={s.fatigue ? "oui" : "non"} onChange={(v) => setOla({ fatigue: v === "oui" })}
          options={[{ value: "oui", label: "Oui, la vague s’use" }, { value: "non", label: "Non" }]} />
        <Slider label="Seuil moyen c" value={s.c} min={0.15} max={0.4} step={0.01} format={(v) => fr(v)} onChange={(v) => setOla({ c: v })}
          hint="Part des voisins debout qu’il faut voir pour se lever. Papier : 0,25." />
        <Slider label="Écart entre individus Δc" value={s.deltaC} min={0} max={0.1} step={0.01} format={(v) => fr(v)} onChange={(v) => setOla({ deltaC: v })}
          hint="Seuils tirés entre c − Δc et c + Δc. Papier : 0,05." />
      </section>
      <section className="bloc">
        <h2>Affichage</h2>
        <Choice value={showStates ? "etats" : "tenues"} onChange={(v) => setState({ showStates: v === "etats" })}
          options={[{ value: "tenues", label: "La foule" }, { value: "etats", label: "Les états du modèle" }]} />
        {showStates ? (
          <Legend items={[
            { color: AGENT_COLORS.repos, label: "Assis, prêt", detail: "au repos, peut se lever" },
            { color: AGENT_COLORS.debout, label: "Debout", detail: `${OLA.nActive} étapes actives` },
            { color: AGENT_COLORS.refractaire, label: "Rassis, pas encore prêt", detail: `${OLA.nRefractory} étapes réfractaires` },
          ]} />
        ) : null}
      </section>
    </>
  );
}

function Measures() {
  const ola = getEngine().ola;
  const src = (col: number) => () => {
    const d = ola.series.toAligned();
    return { version: ola.series.version, data: [d[0], d[col + 1]] };
  };
  const withTarget = (col: number, value: number) => () => {
    const s = src(col)();
    return { version: s.version, data: [...s.data, s.data[0].map(() => value)] };
  };
  return (
    <div className="mesures">
      <LiveChart title="Vitesse" unit="sièges/s" window={60}
        series={[{ label: "mesurée", color: UI_COLORS.craie }, { label: "papier", color: UI_COLORS.brume, width: 1, dash: [5, 5] }]}
        source={withTarget(0, 20)}
        readout={() => ({ value: frNumber(ola.series.last(0)), note: "papier : 20 sièges/s, soit 12 m/s" })}
        yRange={[0, 32]} />
      <LiveChart title="Largeur" unit="sièges" window={60}
        series={[{ label: "mesurée", color: UI_COLORS.craie }, { label: "papier", color: UI_COLORS.brume, width: 1, dash: [5, 5] }]}
        source={withTarget(1, 15)}
        readout={() => ({ value: frNumber(ola.series.last(1)), note: "papier : environ 15 sièges, 6 à 12 m" })}
        yRange={[0, 26]} />
      <LiveChart title="Debout" unit="" window={60}
        series={[{ label: "debout", color: UI_COLORS.vague }]}
        source={src(2)}
        readout={() => ({ value: (ola.series.last(2) || 0).toLocaleString("fr-FR"), note: "spectateurs debout en ce moment" })}
        yRange={(_a, max) => [0, Math.max(100, max * 1.2)]} />
      <LiveChart title="Fatigue" unit="" window={60}
        series={[{ label: "fatigue", color: UI_COLORS.brume }]}
        source={src(3)}
        readout={() => ({ value: frNumber(ola.series.last(3), 2), note: "seuil ajouté en moyenne par les passages déjà subis" })}
        yRange={[0, 0.3]} />
      <button className="action" onClick={() => setState({ showCriticalMass: true })}>Masse critique : combien faut-il d’initiateurs ?</button>
    </div>
  );
}

const STATUS_FR: Record<string, string> = {
  aucune: "Personne debout",
  "en cours": "La vague part",
  morte: "La vague s’est éteinte",
  "tour complet": "La vague fait le tour",
};

/** Bandeau d'état en bas à gauche de la vue (mis à jour hors React, 4 fois par seconde). */
export function WaveStatus() {
  const title = useRef<HTMLSpanElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const ola = getEngine().ola;
    const tick = () => {
      const snap = ola.snapshot;
      const status = snap?.status ?? "aucune";
      let t = STATUS_FR[status];
      let d = "Lancez une ola, ou cliquez sur une tribune.";
      if (snap && (status === "en cours" || status === "tour complet")) {
        const lap = snap.laps + 1;
        t = lap === 1 ? "Premier tour" : `${lap}e tour`;
        d = Number.isFinite(snap.speed)
          ? `${frNumber(snap.speed, 0)} sièges/s, ${frNumber(snap.width, 0)} sièges de large`
          : `${snap.standing.toLocaleString("fr-FR")} spectateurs debout`;
      } else if (status === "morte" && snap) {
        d = snap.laps > 0
          ? `Après ${snap.laps} tour${snap.laps > 1 ? "s" : ""} : la fatigue a eu raison d’elle.`
          : "Pas assez de monde s’est levé pour l’entraîner.";
      }
      if (title.current) title.current.textContent = t;
      if (detail.current) detail.current.textContent = d;
      if (dot.current) dot.current.dataset.on = String(status === "en cours" || status === "tour complet");
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="etat" aria-live="polite">
      <div className="etat-titre"><span className="etat-point" ref={dot} />{" "}<span ref={title} /></div>
      <div className="etat-detail" ref={detail} />
    </div>
  );
}
