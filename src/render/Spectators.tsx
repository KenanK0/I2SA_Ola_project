"use client";
/**
 * Les spectateurs : un seul InstancedMesh, mis à jour de façon impérative à chaque image
 * (hauteur, éclat, couleur). Aucun état React n'est modifié par image.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SeatLayout } from "@/sim/stadium";
import type { SpectatorBuffers } from "@/ui/controllers/olaController";
import { buildFigureGeometry, buildFigureMaterial } from "./figure";

export interface Painter {
  paint(buf: SpectatorBuffers, alpha: number): void;
}

export function Spectators({ layout, painter, alpha, fogColor }: {
  layout: SeatLayout;
  painter: () => Painter | null;
  alpha: () => number;
  fogColor: THREE.Color;
}) {
  const geometry = useMemo(() => buildFigureGeometry(), []);
  const material = useMemo(() => buildFigureMaterial(fogColor), [fogColor]);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const buffers = useRef<SpectatorBuffers | null>(null);
  const attrs = useRef<{ lift: THREE.InstancedBufferAttribute; glow: THREE.InstancedBufferAttribute; color: THREE.InstancedBufferAttribute } | null>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const n = layout.n;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < n; i++) {
      // la silhouette regarde vers -z : on l'oriente vers le terrain (-normale)
      const yaw = Math.atan2(layout.nx[i], layout.nz[i]);
      q.setFromAxisAngle(up, yaw);
      pos.set(layout.px[i], layout.py[i], layout.pz[i]);
      m.compose(pos, q, scale);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    const lift = new Float32Array(n), glow = new Float32Array(n), color = new Float32Array(n * 3);
    buffers.current = { lift, glow, color };
    const aLift = new THREE.InstancedBufferAttribute(lift, 1);
    const aGlow = new THREE.InstancedBufferAttribute(glow, 1);
    const aColor = new THREE.InstancedBufferAttribute(color, 3);
    aLift.setUsage(THREE.DynamicDrawUsage);
    aGlow.setUsage(THREE.DynamicDrawUsage);
    aColor.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aLift", aLift);
    geometry.setAttribute("aGlow", aGlow);
    mesh.instanceColor = aColor;
    mesh.count = n;
    mesh.computeBoundingSphere();
    attrs.current = { lift: aLift, glow: aGlow, color: aColor };
  }, [layout, geometry]);

  useFrame(() => {
    const p = painter();
    const buf = buffers.current;
    const a = attrs.current;
    if (!p || !buf || !a) return;
    p.paint(buf, alpha());
    a.lift.needsUpdate = true;
    a.glow.needsUpdate = true;
    a.color.needsUpdate = true;
  });

  return <instancedMesh ref={meshRef} args={[geometry, material, layout.n]} frustumCulled={false} />;
}
