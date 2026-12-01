"use client";
/**
 * Application : barre du haut, vue 3D plein cadre, panneau latéral repliable.
 * Le moteur (voisinages de 49 000 spectateurs) se construit après le premier affichage.
 */
import { useEffect, useRef, useState } from "react";
import { StadiumView } from "@/render/StadiumView";
import { engineReady, getEngine } from "./engine";
import { fpsMeter } from "./fps";
import { CriticalMass } from "./ola/CriticalMass";
import { OlaPanel, WaveStatus } from "./ola/OlaModule";
import { getState, setState, useUi } from "./store";
import { TopBar } from "./TopBar";

export default function StadiumApp() {
  const [ready, setReady] = useState(engineReady());
  useEffect(() => {
    if (ready) return;
    // laisser le navigateur afficher l'écran de préparation avant le calcul
    const id = window.setTimeout(() => {
      // accès pour les captures automatiques et la console (lecture seule en pratique)
      (window as unknown as { __laOla?: unknown }).__laOla = { engine: getEngine(), setState, getState };
      setState({ preparing: false, panelOpen: window.innerWidth > 760 });
      setReady(true);
    }, 60);
    return () => window.clearTimeout(id);
  }, [ready]);
  return ready ? <App /> : <Preparing first />;
}

function Preparing({ first = false }: { first?: boolean }) {
  return (
    <div className={first ? "preparation preparation-pleine" : "preparation"} role="status">
      <p>{first ? "Placement des 49 331 spectateurs" : "Chacun regarde ailleurs"}</p>
      <p className="preparation-detail">calcul de ce que chacun voit de ses voisins</p>
    </div>
  );
}

function App() {
  const engine = getEngine();
  const showCM = useUi((s) => s.showCriticalMass);
  const panelOpen = useUi((s) => s.panelOpen);
  const preparing = useUi((s) => s.preparing);
  const camera = useUi((s) => s.camera);
  const picking = useUi((s) => s.pickingSeat);
  const direction = useUi((s) => s.ola.direction);
  const fpsRef = useRef<HTMLDivElement>(null);
  useEffect(() => fpsMeter.attach(fpsRef.current), []);
  useKeys();

  return (
    <div className={panelOpen ? "app" : "app app-sans-panneau"}>
      <TopBar />
      <section className="vue">
        <StadiumView />
        <Countdown />
        <WaveStatus />
        <div className="actions-vue">
          {picking ? (
            <>
              <p className="consigne">Cliquez sur la place où vous voulez vous asseoir.</p>
              <button className="action-secondaire" onClick={() => setState({ pickingSeat: false })}>Annuler</button>
            </>
          ) : (
            <>
              <button className="lancer" onClick={() => engine.launch()} disabled={preparing}>Lancer une ola</button>
              {camera === "tribune" ? (
                <button className="action-secondaire" onClick={() => setState({ pickingSeat: true, camera: "ensemble" })}>Changer de place</button>
              ) : null}
            </>
          )}
        </div>
        <p className="aide-vue">
          {camera === "tribune"
            ? `Glissez pour tourner la tête. La vague arrive par votre ${direction === 1 ? "droite" : "gauche"}.`
            : "Cliquez sur une tribune pour y lancer la vague. Glissez pour tourner autour du stade."}
        </p>
        <div className="mesure-fps" ref={fpsRef} />
        {preparing ? <Preparing /> : null}
        {showCM ? <CriticalMass /> : null}
      </section>
      {panelOpen ? (
        <aside className="panneau" aria-label="Réglages et mesures">
          <OlaPanel />
        </aside>
      ) : null}
    </div>
  );
}

/** « 3, 2, 1, debout ! » au centre de la vue. */
function Countdown() {
  const n = useUi((s) => s.countdown);
  if (n === null) return null;
  return (
    <div className="decompte" aria-live="assertive">
      <span key={n} className={n === 0 ? "decompte-chiffre decompte-go" : "decompte-chiffre"}>{n === 0 ? "Debout !" : n}</span>
    </div>
  );
}

/** L : lancer ; C : changer de caméra ; espace : pause ; Échap : fermer. */
function useKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const s = getState();
      if (e.code === "Space") {
        e.preventDefault();
        setState({ playing: !s.playing });
      } else if (e.key === "l" || e.key === "L") {
        getEngine().launch();
      } else if (e.key === "c" || e.key === "C") {
        setState({ camera: s.camera === "ensemble" ? "tribune" : "ensemble", pickingSeat: false });
      } else if (e.key === "Escape") {
        setState({ showCriticalMass: false, pickingSeat: false });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
