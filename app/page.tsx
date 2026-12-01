"use client";
import dynamic from "next/dynamic";

// Le stade n'a aucun rendu serveur : WebGL, Web Audio et la simulation tournent dans le navigateur.
const StadiumApp = dynamic(() => import("@/ui/StadiumApp"), {
  ssr: false,
  loading: () => <div style={{ padding: 24, color: "#8d9caa", fontFamily: "Barlow, sans-serif" }}>Ouverture des portes…</div>,
});

export default function Page() {
  return <StadiumApp />;
}
