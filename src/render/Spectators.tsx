"use client";
/**
 * Les spectateurs : un seul InstancedMesh, mis à jour de façon impérative à chaque image
 * (corps, bras, éclat, couleur). Aucun état React n'est modifié par image.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Rng } from "@/sim/rng";
import type { SeatLayout } from "@/sim/stadium";
import type { SpectatorBuffers } from "@/ui/controllers/olaController";
import { buildFigureGeometry, buildFigureMaterial } from "./figure";

type Attrs = Record<"lift" | "arms" | "glow" | "color", THREE.InstancedBufferAttribute>;

export function Spectators({ layout, paint, fogColor }: {
  layout: SeatLayout;
  paint: (buf: SpectatorBuffers) => void;
  fogColor: THREE.Color;
}) {
  const geometry = useMemo(() => buildFigureGeometry(), []);
  const material = useMemo(() => buildFigureMaterial(fogColor), [fogColor]);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const buffers = useRef<SpectatorBuffers | null>(null);
  const attrs = useRef<Attrs | null>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const n = layout.n;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const rng = new Rng(99);
    for (let i = 0; i < n; i++) {
      // la silhouette regarde vers -z : on l'oriente vers le terrain (-normale), avec un léger écart
      const yaw = Math.atan2(layout.nx[i], layout.nz[i]) + rng.uniform(-0.12, 0.12);
      q.setFromAxisAngle(up, yaw);
      pos.set(layout.px[i], layout.py[i], layout.pz[i]);
      const s = rng.uniform(0.9, 1.08);
      m.compose(pos, q, new THREE.Vector3(s, s, s));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    const skin = new Float32Array(n);
    for (let i = 0; i < n; i++) skin[i] = Math.pow(rng.next(), 1.6);
    geometry.setAttribute("aSkin", new THREE.InstancedBufferAttribute(skin, 1));
    const buf: SpectatorBuffers = { lift: new Float32Array(n), arms: new Float32Array(n), glow: new Float32Array(n), color: new Float32Array(n * 3) };
    buffers.current = buf;
    const make = (arr: Float32Array, size: number) => {
      const a = new THREE.InstancedBufferAttribute(arr, size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    const a: Attrs = { lift: make(buf.lift, 1), arms: make(buf.arms, 1), glow: make(buf.glow, 1), color: make(buf.color, 3) };
    geometry.setAttribute("aLift", a.lift);
    geometry.setAttribute("aArms", a.arms);
    geometry.setAttribute("aGlow", a.glow);
    mesh.instanceColor = a.color;
    mesh.count = n;
    mesh.computeBoundingSphere();
    attrs.current = a;
  }, [layout, geometry]);

  useFrame(() => {
    const buf = buffers.current;
    const a = attrs.current;
    if (!buf || !a) return;
    paint(buf);
    a.lift.needsUpdate = true;
    a.arms.needsUpdate = true;
    a.glow.needsUpdate = true;
    a.color.needsUpdate = true;
  });

  return <instancedMesh ref={meshRef} args={[geometry, material, layout.n]} frustumCulled={false} />;
}
