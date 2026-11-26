"use client";
/**
 * Sortie vue de dessus (caméra orthographique) : murs gris, personnes en disques colorés selon
 * leur sens de marche (coursive) ou selon la poussée subie (vomitoire).
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { CrowdSim } from "@/sim/crowd";
import { getEngine } from "@/ui/engine";
import { AGENT_COLORS, hexToLinear, UI_COLORS } from "@/ui/palette";
import { useUi } from "@/ui/store";
import { EngineDriver } from "./EngineDriver";

const MAX_AGENTS = 1200;

/** Cadre la scène dans la vue (marge de 6 %). */
function FitCamera({ w, h }: { w: number; h: number }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.OrthographicCamera;
    const zoom = Math.min(size.width / (w * 1.12), size.height / (h * 1.2));
    cam.zoom = zoom;
    cam.position.set(0, 0, 100);
    cam.updateProjectionMatrix();
  }, [camera, size, w, h]);
  return null;
}

function Walls({ sim }: { sim: CrowdSim }) {
  const g = sim.geom;
  const cx = g.width / 2, cy = g.height / 2;
  const T = 0.25;
  const boxes = useMemo(() => {
    const out: { x: number; y: number; w: number; h: number }[] = [];
    if (sim.scene === "coursive") {
      out.push({ x: g.length / 2, y: -T / 2, w: g.length, h: T });
      out.push({ x: g.length / 2, y: g.corridorWidth + T / 2, w: g.length, h: T });
    } else {
      for (const w of sim.walls) {
        const len = Math.hypot(w.bx - w.ax, w.by - w.ay);
        const horiz = Math.abs(w.by - w.ay) < 1e-6;
        out.push({ x: (w.ax + w.bx) / 2, y: (w.ay + w.by) / 2, w: horiz ? len + T : T, h: horiz ? T : len });
      }
    }
    return out;
  }, [sim, g]);
  return (
    <group position={[-cx, -cy, 0]}>
      {boxes.map((b, k) => (
        <mesh key={k} position={[b.x, b.y, 0]}>
          <planeGeometry args={[b.w, b.h]} />
          <meshBasicMaterial color="#7d8a98" />
        </mesh>
      ))}
      {/* sol : la salle (ou le couloir), puis le passage après la porte */}
      <mesh position={[(sim.scene === "vomitoire" ? g.doorX : g.width) / 2, g.height / 2, -0.5]}>
        <planeGeometry args={[sim.scene === "vomitoire" ? g.doorX : g.width, g.height]} />
        <meshBasicMaterial color={UI_COLORS.beton} />
      </mesh>
      {sim.scene === "vomitoire" ? (
        <mesh position={[g.doorX + 2, (g.doorY0 + g.doorY1) / 2, -0.4]}>
          <planeGeometry args={[4, g.doorY1 - g.doorY0 + 2]} />
          <meshBasicMaterial color={UI_COLORS.beton} />
        </mesh>
      ) : null}
    </group>
  );
}

function People({ getSim }: { getSim: () => CrowdSim }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.CircleGeometry(1, 20), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const colA = useMemo(() => hexToLinear(AGENT_COLORS.sensA), []);
  const colB = useMemo(() => hexToLinear(AGENT_COLORS.sensB), []);
  const colPush = useMemo(() => hexToLinear(AGENT_COLORS.flash), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const c = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_AGENTS * 3), 3);
  }, []);

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh || !mesh.instanceColor) return;
    const sim = getSim();
    const s = sim.s;
    const g = sim.geom;
    const cx = g.width / 2, cy = g.height / 2;
    let k = 0;
    for (let i = 0; i < s.n && k < MAX_AGENTS; i++) {
      if (!s.alive[i]) continue;
      const r = sim.scene === "coursive" ? 0.25 : s.r[i];
      m.makeScale(r, r, 1);
      m.setPosition(s.x[i] - cx, s.y[i] - cy, 1);
      mesh.setMatrixAt(k, m);
      const col = s.dir[i] > 0 ? colA : colB;
      if (sim.scene === "vomitoire") {
        // force de contact subie : la teinte s'éclaircit avec la compression (1 500 N = blanc)
        const jam = Math.max(0, Math.min(1, s.pressure[i] / 1500));
        c.setRGB(colA[0] + (colPush[0] - colA[0]) * jam, colA[1] + (colPush[1] - colA[1]) * jam, colA[2] + (colPush[2] - colA[2]) * jam);
        mesh.setColorAt(k, c);
      } else {
        c.setRGB(col[0], col[1], col[2]);
        mesh.setColorAt(k, c);
      }
      k++;
    }
    mesh.count = k;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  });

  return <instancedMesh ref={ref} args={[geometry, material, MAX_AGENTS]} frustumCulled={false} />;
}

export function CrowdView() {
  const engine = getEngine();
  const crowd = useUi((s) => s.crowd);
  const reset = useUi((s) => s.resetToken);
  const seed = useUi((s) => s.seed);
  const stage = useUi((s) => s.soiree.stage);
  // relire la scène quand les réglages changent (le moteur la reconstruit de son côté)
  const sim = useMemo(() => engine.crowd.sim, [engine, crowd, reset, seed, stage]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Canvas orthographic camera={{ position: [0, 0, 100], zoom: 20, near: 0.1, far: 1000 }} dpr={[1, 2]}
      onCreated={({ scene }) => { scene.background = new THREE.Color(UI_COLORS.nuit); }}>
      <EngineDriver />
      <FitCamera w={sim.geom.width} h={sim.geom.height} />
      <SceneContent />
    </Canvas>
  );
}

/** Murs (géométrie fixe pour un réglage donné) et personnes (relues à chaque image). */
function SceneContent() {
  const engine = getEngine();
  const sim = engine.crowd.sim;
  return (
    <>
      <Walls key={`${sim.scene}-${sim.geom.width}-${sim.geom.height}-${sim.geom.doorY0}`} sim={sim} />
      <People getSim={() => engine.crowd.sim} />
    </>
  );
}
