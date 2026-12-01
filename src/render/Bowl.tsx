"use client";
/**
 * Gradins (marches en béton), terrain et lignes. Le clic sur les gradins lance une vague.
 */
import { useMemo } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { STADIUM } from "@/sim/config";

const SEGMENTS = 480;
const lin = (hex: string): [number, number, number] => {
  const c = new THREE.Color(hex).convertSRGBToLinear();
  return [c.r, c.g, c.b];
};
const TREAD = lin("#33404e");
const RISER = lin("#161d25");
const WALL = lin("#1d2630");

function ellipsePoint(A: number, B: number, k: number): [number, number] {
  const b = (2 * Math.PI * k) / SEGMENTS;
  return [A * Math.cos(b), B * Math.sin(b)];
}

/** Marches : pour chaque rangée, un plat horizontal et une contremarche verticale. */
function buildBowlGeometry(rows: number): THREE.BufferGeometry {
  const a0 = STADIUM.innerSemiAxisX, b0 = STADIUM.innerSemiAxisY;
  const p = STADIUM.rowPitch, rise = STADIUM.rowRise;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  let tint: [number, number, number] = WALL;
  const quad = (v: number[][], n: number[]) => {
    const [a, b, c, d] = v;
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let k = 0; k < 6; k++) { nor.push(...n); col.push(...tint); }
  };
  const seatBase = (r: number) => 1.2 + r * rise - 0.02;
  // mur d'enceinte du terrain
  tint = WALL;
  for (let k = 0; k < SEGMENTS; k++) {
    const [x0, z0] = ellipsePoint(a0 - p / 2, b0 - p / 2, k);
    const [x1, z1] = ellipsePoint(a0 - p / 2, b0 - p / 2, k + 1);
    const nx = -(x0 + x1) / 2, nz = -(z0 + z1) / 2;
    const l = Math.hypot(nx, nz);
    quad([[x0, 0, z0], [x1, 0, z1], [x1, seatBase(0), z1], [x0, seatBase(0), z0]], [nx / l, 0, nz / l]);
  }
  for (let r = 0; r < rows; r++) {
    const Ai = a0 + r * p - p / 2, Bi = b0 + r * p - p / 2;
    const Ao = Ai + p, Bo = Bi + p;
    const y = seatBase(r);
    for (let k = 0; k < SEGMENTS; k++) {
      const [xi0, zi0] = ellipsePoint(Ai, Bi, k);
      const [xi1, zi1] = ellipsePoint(Ai, Bi, k + 1);
      const [xo0, zo0] = ellipsePoint(Ao, Bo, k);
      const [xo1, zo1] = ellipsePoint(Ao, Bo, k + 1);
      tint = TREAD;
      quad([[xi0, y, zi0], [xo0, y, zo0], [xo1, y, zo1], [xi1, y, zi1]], [0, 1, 0]);
      tint = RISER;
      if (r < rows - 1) {
        const nx = -(xo0 + xo1) / 2, nz = -(zo0 + zo1) / 2;
        const l = Math.hypot(nx, nz);
        quad([[xo0, y, zo0], [xo0, y + rise, zo0], [xo1, y + rise, zo1], [xo1, y, zo1]], [nx / l, 0, nz / l]);
      }
    }
  }
  // mur arrière
  tint = WALL;
  const Ab = a0 + rows * p - p / 2, Bb = b0 + rows * p - p / 2;
  const yTop = seatBase(rows - 1);
  for (let k = 0; k < SEGMENTS; k++) {
    const [x0, z0] = ellipsePoint(Ab, Bb, k);
    const [x1, z1] = ellipsePoint(Ab, Bb, k + 1);
    const nx = -(x0 + x1) / 2, nz = -(z0 + z1) / 2;
    const l = Math.hypot(nx, nz);
    quad([[x0, yTop, z0], [x0, yTop + 3, z0], [x1, yTop + 3, z1], [x1, yTop, z1]], [nx / l, 0, nz / l]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Texture du terrain : bandes de tonte et lignes, dessinées une fois sur un canvas. */
function buildPitchTexture(): THREE.CanvasTexture {
  const W = 1050, H = 680;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  for (let k = 0; k < 14; k++) {
    g.fillStyle = k % 2 ? "#1d4a2c" : "#1a4127";
    g.fillRect((k * W) / 14, 0, W / 14 + 1, H);
  }
  g.strokeStyle = "rgba(232, 240, 234, 0.75)";
  g.lineWidth = 2.4;
  g.strokeRect(4, 4, W - 8, H - 8);
  g.beginPath(); g.moveTo(W / 2, 4); g.lineTo(W / 2, H - 4); g.stroke();
  g.beginPath(); g.arc(W / 2, H / 2, 91.5, 0, Math.PI * 2); g.stroke();
  for (const side of [0, 1]) {
    const x0 = side ? W - 4 : 4, dir = side ? -1 : 1;
    g.strokeRect(Math.min(x0, x0 + dir * 165), H / 2 - 201.5, 165, 403);
    g.strokeRect(Math.min(x0, x0 + dir * 55), H / 2 - 91.5, 55, 183);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function Bowl({ rows, onSeatClick }: { rows: number; onSeatClick?: (x: number, z: number) => void }) {
  const geometry = useMemo(() => buildBowlGeometry(rows), [rows]);
  const pitchTex = useMemo(() => (typeof document === "undefined" ? null : buildPitchTexture()), []);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6 || !onSeatClick) return; // un glissement fait tourner la vue, pas de vague
    e.stopPropagation();
    onSeatClick(e.point.x, e.point.z);
  };
  return (
    <group>
      <mesh geometry={geometry} onClick={onClick}>
        <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.01}>
        <planeGeometry args={[STADIUM.innerSemiAxisX * 2 + 4, STADIUM.innerSemiAxisY * 2 + 4]} />
        <meshLambertMaterial color="#0b1a12" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03}>
        <planeGeometry args={[105, 68]} />
        <meshLambertMaterial map={pitchTex ?? undefined} />
      </mesh>
    </group>
  );
}

/** Quatre mâts de projecteurs aux coins, avec leurs rampes lumineuses (seules sources du halo). */
export function Floodlights({ rows }: { rows: number }) {
  const R = useMemo(() => {
    const A = STADIUM.innerSemiAxisX + rows * STADIUM.rowPitch + 6;
    const B = STADIUM.innerSemiAxisY + rows * STADIUM.rowPitch + 6;
    const top = 1.2 + rows * STADIUM.rowRise + 26;
    return [0.25, 0.75, 1.25, 1.75].map((f) => {
      const b = f * Math.PI;
      const x = A * Math.cos(b), z = B * Math.sin(b);
      return { x, z, top, yaw: Math.atan2(-x, -z) };
    });
  }, [rows]);
  return (
    <group>
      {R.map((m, k) => (
        <group key={k} position={[m.x, 0, m.z]} rotation-y={m.yaw}>
          <mesh position-y={m.top / 2}>
            <boxGeometry args={[1.2, m.top, 1.2]} />
            <meshLambertMaterial color="#1b232c" />
          </mesh>
          <mesh position={[0, m.top + 2.5, 0.6]} rotation-x={0.45}>
            <boxGeometry args={[14, 6, 0.5]} />
            <meshBasicMaterial color={[3.2, 3.1, 2.9]} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
