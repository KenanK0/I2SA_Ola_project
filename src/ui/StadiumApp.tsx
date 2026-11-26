"use client";
/**
 * Application : barre du haut, vue centrale, panneau latéral, graphiques du bas.
 */
import { useEffect, useRef } from "react";
import { applauseAudio } from "@/audio/applauseAudio";
import { StadiumView } from "@/render/StadiumView";
import { ApplauseCharts, ApplausePanel } from "./applause/ApplauseModule";
import { getEngine } from "./engine";
import { fpsMeter } from "./fps";
import { CriticalMass } from "./ola/CriticalMass";
import { OlaCharts, OlaPanel } from "./ola/OlaModule";
import { getState, useUi } from "./store";
import { TopBar } from "./TopBar";

export default function StadiumApp() {
  const engine = getEngine();
  const tab = useUi((s) => s.tab);
  const showCM = useUi((s) => s.showCriticalMass);
  const fpsRef = useRef<HTMLDivElement>(null);
  useEffect(() => fpsMeter.attach(fpsRef.current), []);

  // Barre espace : l'utilisateur applaudit avec le stade.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT")) return;
      if (getState().tab !== "applause") return;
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
      <TopBar disabledTabs={["crowd", "soiree"]} />
      <section className="vue">
        <StadiumView
          painter={() => engine.painter()}
          onSeatClick={(seat) => { if (getState().tab === "ola") engine.ola.triggerAt(seat); }}
        />
        {tab === "ola" ? (
          <div className="consigne"><strong>Cliquez sur une tribune</strong> pour lancer une vague. Faites glisser pour tourner autour du stade.</div>
        ) : null}
        {tab === "applause" ? (
          <div className="consigne"><strong>Barre espace</strong> : applaudissez avec le stade. Chaque spectateur s’allume quand il frappe.</div>
        ) : null}
        <div className="mesure-fps" ref={fpsRef} />
        {showCM && tab === "ola" ? <CriticalMass /> : null}
      </section>
      <aside className="panneau">
        {tab === "ola" ? <OlaPanel /> : null}
        {tab === "applause" ? <ApplausePanel /> : null}
      </aside>
      <footer className="graphes">
        {tab === "ola" ? <OlaCharts /> : null}
        {tab === "applause" ? <ApplauseCharts /> : null}
      </footer>
    </div>
  );
}
