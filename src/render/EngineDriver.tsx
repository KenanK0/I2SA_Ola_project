"use client";
/** Avance le moteur une fois par image, avant tout autre calcul de la scène. */
import { useFrame } from "@react-three/fiber";
import { getEngine } from "@/ui/engine";
import { fpsMeter } from "@/ui/fps";

export function EngineDriver() {
  const engine = getEngine();
  useFrame((_, delta) => {
    engine.advance(delta);
    fpsMeter.frame(delta, engine.simMs);
  }, -1);
  return null;
}
