"use client";
/**
 * Vue 3D du stade : gradins, terrain, projecteurs, spectateurs instanciés, et deux caméras :
 *   - vue d'ensemble : libre à la souris (rotation, zoom) ;
 *   - dans la tribune : à hauteur d'yeux sur un siège ; on se lève avec son voisin quand la vague
 *     passe. Glisser pour tourner la tête.
 * Le moteur est avancé ici, une fois par image, avant la peinture des spectateurs.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { getEngine } from "@/ui/engine";
import { getState, setState, useUi } from "@/ui/store";
import { Bowl, Floodlights } from "./Bowl";
import { EngineDriver } from "./EngineDriver";
import { Spectators } from "./Spectators";

const FOG = "#0a1118";
const OVERVIEW = { position: new THREE.Vector3(0, 92, 168), target: new THREE.Vector3(0, 4, 0), fov: 38, near: 1 };

export function StadiumView() {
  const engine = getEngine();
  const layout = engine.model.layout;
  const camera = useUi((s) => s.camera);
  const fogColor = useMemo(() => new THREE.Color(FOG).convertSRGBToLinear(), []);
  const handleClick = (x: number, z: number) => {
    const seat = engine.model.nearestSeat(x, z);
    if (getState().pickingSeat) {
      setState({ tribuneSeat: seat, pickingSeat: false, camera: "tribune" });
      return;
    }
    engine.launch(seat);
  };
  return (
    <Canvas
      camera={{ position: OVERVIEW.position.toArray(), fov: OVERVIEW.fov, near: OVERVIEW.near, far: 1400 }}
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: "high-performance" }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
        scene.background = new THREE.Color(FOG);
        scene.fog = new THREE.Fog(FOG, 200, 620);
      }}
    >
      <EngineDriver />
      <hemisphereLight args={["#7d93ad", "#141a21", 1.15]} />
      <directionalLight position={[60, 140, 90]} intensity={1.25} color="#eef3f8" />
      <Bowl rows={layout.rows} onSeatClick={handleClick} />
      <Floodlights rows={layout.rows} />
      <Spectators layout={layout} paint={(buf) => engine.paint(buf)} fogColor={fogColor} />
      {camera === "ensemble" ? (
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.08}
          target={OVERVIEW.target.toArray()}
          minDistance={30}
          maxDistance={420}
          maxPolarAngle={Math.PI * 0.47}
        />
      ) : (
        <TribuneCamera />
      )}
      <CameraModeSwitch mode={camera} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.85} luminanceSmoothing={0.15} intensity={0.9} />
      </EffectComposer>
    </Canvas>
  );
}

/** Sauvegarde la vue d'ensemble en entrant dans la tribune, la restaure en sortant. */
function CameraModeSwitch({ mode }: { mode: "ensemble" | "tribune" }) {
  const { camera } = useThree();
  const saved = useRef<THREE.Vector3 | null>(null);
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    if (mode === "tribune") {
      saved.current = cam.position.clone();
      cam.near = 0.05;
      cam.fov = 56;
    } else {
      if (saved.current) cam.position.copy(saved.current);
      cam.near = OVERVIEW.near;
      cam.fov = OVERVIEW.fov;
      cam.lookAt(OVERVIEW.target);
    }
    cam.updateProjectionMatrix();
  }, [mode, camera]);
  return null;
}

/** Caméra à hauteur d'yeux, sur le siège choisi. Glisser pour regarder autour. */
function TribuneCamera() {
  const { camera, gl } = useThree();
  const engine = getEngine();
  const L = engine.model.layout;
  const seatPref = useUi((s) => s.tribuneSeat);
  const seat = seatPref >= 0 ? seatPref : engine.ola.defaultTribuneSeat();
  const look = useRef({ yaw: 0, pitch: -0.12 });
  const pose = useRef<[number, number]>([0, 0]);
  const eye = useRef(0);

  // regard initial : vers le terrain, tourné vers l'amont (d'où arrive la vague)
  useEffect(() => {
    const dir = getState().ola.direction;
    look.current = { yaw: dir * 0.7, pitch: -0.06 };
  }, [seat]);

  useEffect(() => {
    const el = gl.domElement;
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const l = look.current;
      l.yaw += (e.clientX - drag.x) * 0.004;
      l.pitch = Math.max(-0.9, Math.min(0.7, l.pitch - (e.clientY - drag.y) * 0.004));
      drag = { x: e.clientX, y: e.clientY };
    };
    const up = () => { drag = null; };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [gl]);

  useFrame((_, delta) => {
    const ola = engine.ola;
    ola.pose(seat, ola.sim.t + engine.alpha(), pose.current);
    // la tête suit le corps, avec un peu d'inertie
    const target = 0.86 + pose.current[0] * 0.46;
    eye.current += (target - eye.current) * Math.min(1, delta * 14);
    if (eye.current < 0.5) eye.current = target;
    // face au terrain = -normale ; la tangente donne la droite
    const fx = -L.nx[seat], fz = -L.nz[seat];
    const tx = L.tx[seat], tz = L.tz[seat];
    const { yaw, pitch } = look.current;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    // yaw > 0 : on tourne la tête vers -tangente (amont d'une vague dans le sens horaire)
    const dx = fx * cy - tx * sy, dz = fz * cy - tz * sy;
    const cp = Math.cos(pitch);
    camera.position.set(L.px[seat] + fx * 0.16, L.py[seat] + eye.current, L.pz[seat] + fz * 0.16);
    camera.lookAt(camera.position.x + dx * cp, camera.position.y + Math.sin(pitch), camera.position.z + dz * cp);
  });
  return null;
}
