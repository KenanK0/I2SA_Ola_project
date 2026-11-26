"use client";
/**
 * Application : barre du haut, vue centrale, panneau latéral, graphiques du bas.
 */
import { useEffect, useRef } from "react";
import { applauseAudio } from "@/audio/applauseAudio";
import { CrowdView } from "@/render/CrowdView";
import { StadiumView } from "@/render/StadiumView";
import { ApplauseCharts, ApplausePanel } from "./applause/ApplauseModule";
import { CrowdCharts, CrowdPanel } from "./crowd/CrowdModule";
import { getEngine } from "./engine";
import { fpsMeter } from "./fps";
import { CriticalMass } from "./ola/CriticalMass";
import { OlaCharts, OlaPanel } from "./ola/OlaModule";
import { Frise, SoireeCharts, SoireePanel, startSoiree, useSoireeKeys } from "./soiree/SoireeModule";
import { STAGES } from "./controllers/soireeController";
import { getState, useUi } from "./store";
import { TopBar } from "./TopBar";

export default function StadiumApp() {
  const engine = getEngine();
  const tab = useUi((s) => s.tab);
  const showCM = useUi((s) => s.showCriticalMass);
  const soiree = useUi((s) => s.soiree);
  const stageId = STAGES[soiree.stage].id;
  const showCrowd = tab === "crowd" || (tab === "soiree" && stageId === "sortie");
  useSoireeKeys();
  const fpsRef = useRef<HTMLDivElement>(null);
  useEffect(() => fpsMeter.attach(fpsRef.current), []);

  // Barre espace : l'utilisateur applaudit avec le stade.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT")) return;
      const st = getState();
      const clapping = st.tab === "applause" || (st.tab === "soiree" && STAGES[st.soiree.stage].id === "applaudissements");
      if (!clapping) return;
      e.preventDefault();
      void applauseAudio.start();
      engine.applause.userClap();
      applauseAudio.userClap();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [engine]);

  return (
    <div className="app">
      <TopBar />
      <section className="vue">
        {showCrowd ? (
          <CrowdView />
        ) : (
          <StadiumView
            painter={() => engine.painter()}
            onSeatClick={(seat) => { if (getState().tab === "ola") engine.ola.triggerAt(seat); }}
          />
        )}
        {tab === "ola" ? (
          <div className="consigne"><strong>Cliquez sur une tribune</strong> pour lancer une vague. Faites glisser pour tourner autour du stade.</div>
        ) : null}
        {tab === "applause" ? (
          <div className="consigne"><strong>Barre espace</strong> : applaudissez avec le stade. Chaque spectateur s’allume quand il frappe.</div>
        ) : null}
        {tab === "soiree" ? <div key={`${soiree.stage}-${soiree.started}`} className="fondu" aria-hidden="true" /> : null}
        {tab === "soiree" && !soiree.started ? (
          <div className="ouverture">
            <h1>Le Stade</h1>
            <p>Trois comportements collectifs que personne ne dirige : la ola, les applaudissements, la sortie.</p>
            <button className="action action-forte" onClick={startSoiree}>Commencer la soirée</button>
            <p className="ouverture-aide">ou <kbd>→</kbd> ; le son démarre avec la soirée.</p>
          </div>
        ) : null}
        <div className="mesure-fps" ref={fpsRef} />
        {showCM && tab === "ola" ? <CriticalMass /> : null}
      </section>
      <aside className="panneau">
        {tab === "ola" ? <OlaPanel /> : null}
        {tab === "applause" ? <ApplausePanel /> : null}
        {tab === "crowd" ? <CrowdPanel /> : null}
        {tab === "soiree" ? <SoireePanel /> : null}
      </aside>
      {tab === "soiree" ? (
        <footer className="graphes graphes-soiree">
          <Frise />
          <div className="graphes-rangee"><SoireeCharts key={stageId} /></div>
        </footer>
      ) : (
        <footer className="graphes">
          {tab === "ola" ? <OlaCharts /> : null}
          {tab === "applause" ? <ApplauseCharts /> : null}
          {tab === "crowd" ? <CrowdCharts /> : null}
        </footer>
      )}
    </div>
  );
}
