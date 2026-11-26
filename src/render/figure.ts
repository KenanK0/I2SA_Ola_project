/**
 * Silhouette d'un spectateur et matériau instancié.
 * Une seule géométrie (buste, tête, bras) ; chaque instance reçoit :
 *   aLift  : 0 assis, 1 debout bras levés (les bras sortent des épaules) ;
 *   aGlow  : intensité lumineuse propre (debout, claquement) ;
 *   instanceColor : couleur de l'état.
 */
import * as THREE from "three";

function box(w: number, h: number, d: number, cx: number, cy: number, cz: number, part: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(cx, cy, cz);
  const n = g.attributes.position.count;
  g.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  return g;
}

/** Géométrie à l'échelle d'un siège de 0,6 m, regard vers -z (face au terrain après rotation). */
export function buildFigureGeometry(): THREE.BufferGeometry {
  const parts = [
    box(0.4, 0.52, 0.28, 0, 0.42, 0, 0), // buste
    box(0.2, 0.22, 0.22, 0, 0.84, -0.01, 0), // tête
    box(0.09, 0.5, 0.09, -0.22, 0.98, -0.02, 1), // bras gauche (levé)
    box(0.09, 0.5, 0.09, 0.22, 0.98, -0.02, 1), // bras droit (levé)
  ];
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

function mergeGeometries(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vCount = 0, iCount = 0;
  for (const g of geoms) { vCount += g.attributes.position.count; iCount += g.index!.count; }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const part = new Float32Array(vCount);
  const idx = new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (const g of geoms) {
    pos.set(g.attributes.position.array as Float32Array, vo * 3);
    nor.set(g.attributes.normal.array as Float32Array, vo * 3);
    part.set(g.attributes.aPart.array as Float32Array, vo);
    const gi = g.index!.array;
    for (let k = 0; k < gi.length; k++) idx[io + k] = gi[k] + vo;
    vo += g.attributes.position.count;
    io += gi.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

const vertex = /* glsl */ `
  attribute float aPart;
  attribute float aLift;
  attribute float aGlow;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vGlow;
  varying float vFog;
  uniform float uLiftHeight;
  void main() {
    vec3 p = position;
    if (aPart > 0.5) {
      // bras : rentrés dans les épaules en position assise, déployés debout
      float s = smoothstep(0.15, 1.0, aLift);
      p.y = 0.72 + (p.y - 0.72) * s;
      p.x *= mix(0.75, 1.0, s);
    }
    p.y += aLift * uLiftHeight;
    vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    vColor = instanceColor;
    vGlow = aGlow;
    vec4 mv = viewMatrix * world;
    vFog = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uLightDir;
  uniform vec3 uSky;
  uniform vec3 uGround;
  uniform float uGlowGain;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vGlow;
  varying float vFog;
  void main() {
    vec3 n = normalize(vNormal);
    float hemi = 0.5 + 0.5 * n.y;
    vec3 ambient = mix(uGround, uSky, hemi);
    float diff = max(dot(n, normalize(uLightDir)), 0.0);
    vec3 col = vColor * (ambient + vec3(0.85) * diff);
    col += vColor * vGlow * uGlowGain;
    float f = smoothstep(uFogNear, uFogFar, vFog);
    col = mix(col, uFogColor, f * 0.85);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function buildFigureMaterial(fogColor: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uLiftHeight: { value: 0.5 },
      uLightDir: { value: new THREE.Vector3(0.3, 1, 0.45) },
      uSky: { value: new THREE.Color("#58708a").convertSRGBToLinear() },
      uGround: { value: new THREE.Color("#1b2129").convertSRGBToLinear() },
      uGlowGain: { value: 2.2 },
      uFogColor: { value: fogColor },
      uFogNear: { value: 160 },
      uFogFar: { value: 420 },
    },
  });
}
