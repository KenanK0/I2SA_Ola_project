"use client";
/**
 * Vue 3D du stade : gradins, terrain, spectateurs instanciés, rotation à la souris.
 * Le moteur est avancé ici, une fois par image, avant la peinture des spectateurs.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { useMemo } from "react";
import * as THREE from "three";
import { getEngine } from "@/ui/engine";
import { fpsMeter } from "@/ui/fps";
import { useUi } from "@/ui/store";
import { Bowl } from "./Bowl";
import { Spectators, type Painter } from "./Spectators";

const FOG = "#0d141d";

function EngineDriver() {
  const engine = getEngine();
  useFrame((_, delta) => {
    engine.advance(delta);
    fpsMeter.frame(delta, engine.simMs);
  }, -1);
  return null;
}

export function StadiumView({ painter, onSeatClick }: { painter: () => Painter | null; onSeatClick?: (seat: number) => void }) {
  const engine = getEngine();
  const rows = useUi((s) => s.ola.rows);
  // relire la disposition quand le nombre de rangées change
  const layout = useMemo(() => engine.model.layout, [engine, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const fogColor = useMemo(() => new THREE.Color(FOG).convertSRGBToLinear(), []);
  const handleClick = (x: number, z: number) => {
    if (!onSeatClick) return;
    onSeatClick(engine.model.nearestSeat(x, z));
  };
  return (
    <Canvas
      camera={{ position: [0, 92, 168], fov: 38, near: 1, far: 1200 }}
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: "high-performance" }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        scene.background = new THREE.Color(FOG);
        scene.fog = new THREE.Fog(FOG, 180, 520);
      }}
    >
      <EngineDriver />
      <hemisphereLight args={["#5f7894", "#151a20", 1.1]} />
      <directionalLight position={[60, 140, 90]} intensity={1.3} color="#e8eef5" />
      <Bowl rows={rows} onSeatClick={handleClick} />
      <Spectators key={`${layout.n}-${rows}`} layout={layout} painter={painter} alpha={() => engine.alpha()} fogColor={fogColor} />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        target={[0, 4, 0]}
        minDistance={30}
        maxDistance={420}
        maxPolarAngle={Math.PI * 0.47}
      />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.55} luminanceSmoothing={0.2} intensity={0.85} />
      </EffectComposer>
    </Canvas>
  );
}
