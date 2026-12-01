/**
 * Silhouette d'un spectateur et matériau instancié.
 * Une seule géométrie (jambes, buste, tête, bras) ; chaque instance reçoit :
 *   aLift  : 0 assis, 1 debout (le corps monte, les jambes se déplient) ;
 *   aArms  : 0 bras baissés, 1 bras levés au-dessus de la tête (rotation à l'épaule) ;
 *   aGlow  : léger éclat propre ;
 *   aSkin  : teinte de peau (tirage fixe) ;
 *   instanceColor : couleur de la tenue.
 */
import * as THREE from "three";

// aPart : 0 buste, 1 bras, 2 jambes, 3 tête
function box(w: number, h: number, d: number, cx: number, cy: number, cz: number, part: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(cx, cy, cz);
  const n = g.attributes.position.count;
  g.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  return g;
}

/** Épaule (hauteur, assis) : pivot des bras. */
const SHOULDER_Y = 0.62;

/** Géométrie à l'échelle d'un siège de 0,6 m, regard vers -z (face au terrain après rotation). */
export function buildFigureGeometry(): THREE.BufferGeometry {
  const parts = [
    box(0.3, 0.46, 0.2, 0, -0.07, -0.04, 2), // jambes (cachées dans le gradin quand on est assis)
    box(0.38, 0.5, 0.24, 0, 0.41, 0, 0), // buste
    box(0.19, 0.22, 0.21, 0, 0.8, -0.01, 3), // tête
    box(0.085, 0.52, 0.085, -0.235, SHOULDER_Y - 0.26, -0.02, 1), // bras gauche (pendant)
    box(0.085, 0.52, 0.085, 0.235, SHOULDER_Y - 0.26, -0.02, 1), // bras droit (pendant)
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
  attribute float aArms;
  attribute float aGlow;
  attribute float aSkin;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vGlow;
  varying float vFog;
  varying float vHeight;
  uniform float uLiftHeight;
  uniform vec3 uSkin0;
  uniform vec3 uSkin1;
  void main() {
    vec3 p = position;
    vec3 nrm = normal;
    float rise = aLift * uLiftHeight;
    if (aPart > 0.5 && aPart < 1.5) {
      // bras : rotation autour de l'axe des épaules, de pendant (0) à levé (π) en passant par l'avant
      float a = aArms * 3.0;
      float c = cos(a), s = sin(a);
      vec3 q = p - vec3(0.0, ${SHOULDER_Y.toFixed(2)}, 0.0);
      q = vec3(q.x * (1.0 + 0.25 * aArms), q.y * c - q.z * s, q.y * s + q.z * c);
      nrm = vec3(nrm.x, nrm.y * c - nrm.z * s, nrm.y * s + nrm.z * c);
      p = q + vec3(0.0, ${SHOULDER_Y.toFixed(2)}, 0.0);
      p.y += rise;
    } else if (aPart > 1.5 && aPart < 2.5) {
      // jambes : le haut suit le bassin, le bas reste au sol
      if (p.y > 0.0) p.y += rise;
    } else {
      p.y += rise;
    }
    vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * nrm);
    vec3 skin = mix(uSkin0, uSkin1, aSkin);
    vColor = aPart > 2.5 ? skin : (aPart > 0.5 && aPart < 1.5 ? mix(instanceColor, skin, 0.35) : (aPart > 1.5 ? instanceColor * 0.45 : instanceColor));
    vGlow = aGlow;
    vHeight = p.y;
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
  uniform vec3 uGlowColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying float vGlow;
  varying float vFog;
  varying float vHeight;
  void main() {
    vec3 n = normalize(vNormal);
    float hemi = 0.5 + 0.5 * n.y;
    vec3 ambient = mix(uGround, uSky, hemi);
    float diff = max(dot(n, normalize(uLightDir)), 0.0);
    // un peu plus sombre en bas du corps : on lit mieux les silhouettes dans la foule
    float occl = mix(0.55, 1.0, smoothstep(-0.2, 0.7, vHeight));
    vec3 col = vColor * (ambient + vec3(0.95) * diff) * occl;
    col += uGlowColor * vGlow * uGlowGain;
    float f = smoothstep(uFogNear, uFogFar, vFog);
    col = mix(col, uFogColor, f * 0.8);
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
      uLiftHeight: { value: 0.46 },
      uLightDir: { value: new THREE.Vector3(0.25, 1, 0.4) },
      uSky: { value: new THREE.Color("#6d84a0").convertSRGBToLinear() },
      uGround: { value: new THREE.Color("#1d232b").convertSRGBToLinear() },
      uSkin0: { value: new THREE.Color("#e2b593").convertSRGBToLinear() },
      uSkin1: { value: new THREE.Color("#5e3b28").convertSRGBToLinear() },
      uGlowGain: { value: 0.6 },
      uGlowColor: { value: new THREE.Color("#ffb23e").convertSRGBToLinear() },
      uFogColor: { value: fogColor },
      uFogNear: { value: 170 },
      uFogFar: { value: 460 },
    },
  });
}
