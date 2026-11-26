"use client";
/**
 * Application : barre du haut, vue centrale, panneau latéral, graphiques du bas.
 */
import { useEffect, useRef } from "react";
import { StadiumView } from "@/render/StadiumView";
import { getEngine } from "./engine";
import { fpsMeter } from "./fps";
import { CriticalMass } from "./ola/CriticalMass";
import { OlaCharts, OlaPanel } from "./ola/OlaModule";
import { useUi } from "./store";
import { TopBar } from "./TopBar";

export default function StadiumApp() {
  const engine = getEngine();
  const tab = useUi((s) => s.tab);
  const showCM = useUi((s) => s.showCriticalMass);
  const fpsRef = useRef<HTMLDivElement>(null);
  useEffect(() => fpsMeter.attach(fpsRef.current), []);

  return (
    <div className="app">
      <TopBar disabledTabs={["applause", "crowd", "soiree"]} />
      <section className="vue">
        <StadiumView
          painter={() => engine.ola}
          onSeatClick={(seat) => engine.ola.triggerAt(seat)}
        />
        {tab === "ola" ? (
          <div className="consigne"><strong>Cliquez sur une tribune</strong> pour lancer une vague. Faites glisser pour tourner autour du stade.</div>
        ) : null}
        <div className="mesure-fps" ref={fpsRef} />
        {showCM ? <CriticalMass /> : null}
      </section>
      <aside className="panneau">{tab === "ola" ? <OlaPanel /> : null}</aside>
      <footer className="graphes">{tab === "ola" ? <OlaCharts /> : null}</footer>
    </div>
  );
}
