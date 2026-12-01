"use client";
import { requestReset, setState, useUi } from "./store";

function PlayIcon({ playing }: { playing: boolean }) {
  return playing ? (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="1" width="3.5" height="12" fill="currentColor" /><rect x="8.5" y="1" width="3.5" height="12" fill="currentColor" /></svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1 L13 7 L3 13 Z" fill="currentColor" /></svg>
  );
}

function ResetIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 8 a5 5 0 1 0 1.6 -3.7" /><path d="M3 2.5 V5.2 H5.7" />
    </svg>
  );
}

function PanelIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="1.5" y="2.5" width="13" height="11" rx="1" /><path d="M10 2.5 V13.5" />
    </svg>
  );
}

export function TopBar() {
  const playing = useUi((s) => s.playing);
  const speed = useUi((s) => s.speed);
  const camera = useUi((s) => s.camera);
  const panelOpen = useUi((s) => s.panelOpen);
  return (
    <header className="barre">
      <div className="marque">La ola</div>
      <div className="segments vues" role="group" aria-label="Caméra">
        <button aria-pressed={camera === "ensemble"} onClick={() => setState({ camera: "ensemble", pickingSeat: false })}>Vue d’ensemble</button>
        <button aria-pressed={camera === "tribune"} onClick={() => setState({ camera: "tribune", pickingSeat: false })}>Dans la tribune</button>
      </div>
      <div className="commandes">
        <button className="bouton-icone" onClick={() => setState({ playing: !playing })} aria-label={playing ? "Mettre en pause" : "Reprendre"} title={playing ? "Pause (espace)" : "Reprendre (espace)"}>
          <PlayIcon playing={playing} />
        </button>
        <button className="bouton-icone" onClick={requestReset} aria-label="Tout rasseoir" title="Tout rasseoir et effacer la fatigue">
          <ResetIcon />
        </button>
        <div className="segments" role="group" aria-label="Vitesse de simulation">
          {([1, 2, 4] as const).map((v) => (
            <button key={v} aria-pressed={speed === v} onClick={() => setState({ speed: v })}>×{v}</button>
          ))}
        </div>
        <button className="bouton-icone" aria-pressed={panelOpen} onClick={() => setState({ panelOpen: !panelOpen })} aria-label={panelOpen ? "Masquer le panneau" : "Afficher le panneau"} title="Réglages et mesures">
          <PanelIcon />
        </button>
      </div>
    </header>
  );
}
