/**
 * THE WATER, IN SECTION.
 *
 * A housing in service is full: water stands in the gap between the bowl and
 * the cartridge and in the sump under it, soaks every bed, and fills the core.
 * So when the section wedge opens, the cut shows water wherever it does not
 * show a solid:
 *
 * - THE WATER OUTSIDE THE CARTRIDGE, on its way in: a flat face in each plane
 *   of the cut, like the beds' own, over the gap up the cartridge's side and
 *   the sump under it. Clear, lightly tinted and glossy; the curve of the
 *   bowl's foot shows through it, which is what makes it read as a volume and
 *   not as a painted strip. Its surface carries a slow ripple travelling down,
 *   the way that water goes.
 * - THE COLUMN IN THE CORE, filtered and on its way up: a round column of
 *   water standing in the core tube, whole, where everything around it is
 *   cut. A cutaway cannot cut water any more truthfully than it can leave it
 *   standing, and standing it has a form: the softboxes draw their long
 *   highlights down it as they would down a glass rod, its edges deepen, and
 *   the ripple on it travels up.
 * - THE BUBBLES. A few fine ones rise inside the column.
 * - THE WET BEDS. A bed with water in it is darker and glossier than a dry
 *   one, and the water between the grains catches the light as it moves. The
 *   beds' own section faces are patched for that: wetter with the flow, and a
 *   slow front of light in the gaps between grains that travels inward, toward
 *   the core, which is the way the water goes.
 *
 * All of it is drawn by the ordinary lit materials with a small patch, so the
 * studio lights it like everything else and every tier draws the same picture.
 * It costs no extra pass of the scene. Each housing drives its own with two
 * numbers: how hard the water is running, and a clock that only advances
 * while it runs.
 *
 * It replaced, on 3 Dec 2026, 150 instanced drops per housing that flew the
 * path through the cut-away air in front of the media, and a transmissive
 * shell that cost a second pass of the scene and showed as two slivers.
 */
import * as THREE from "three";
import { BOWL, CARTRIDGE } from "./dims";

/** the two numbers a housing's water runs on, shared by every material in it */
export type WaterDrive = { uTime: { value: number }; uFlow: { value: number } };
export const makeWaterDrive = (): WaterDrive => ({ uTime: { value: 0 }, uFlow: { value: 0 } });

/** the column's radius: just inside the core tube's bore */
export const COLUMN_R = CARTRIDGE.coreR - 0.26;
/** how far up the water is drawn: past where the head's skirt hides the rest */
const WATER_TOP = 50.6;

/* ---- shared shader parts ---- */
const PARS_VERT = /* glsl */ `
varying vec2 vSec;
`;
const PARS_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFlow;
varying vec2 vSec;
float ngHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ngNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ngHash(i), ngHash(i + vec2(1.0, 0.0)), f.x), mix(ngHash(i + vec2(0.0, 1.0)), ngHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;
type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };
/** Gives a patched material the coordinate it draws in, in centimetres. A
 *  section face is built in the plane (x = radius, y = height), so that is its
 *  own position; the column is round, so it is (distance round it, height). */
function withSection(shader: Shader, drive: WaterDrive, round = 0) {
  shader.uniforms.uTime = drive.uTime;
  shader.uniforms.uFlow = drive.uFlow;
  const sec = round > 0 ? `vSec = vec2(atan(position.x, position.z) * ${round.toFixed(3)}, position.y);` : "vSec = position.xy;";
  shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${PARS_VERT}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${sec}`);
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${PARS_FRAG}`);
}

/* ---- the wet beds ---- */
export type BedKind = "grain" | "metal" | "fibre" | "plain";
const WET: Record<BedKind, { rough: number; dark: number; gap: number; film: number }> = {
  // granules: the water shows in the cavities between them
  grain: { rough: 0.5, dark: 0.8, gap: 0.085, film: 0.01 },
  // metal granules keep their colour wet; they only sharpen
  metal: { rough: 0.6, dark: 0.95, gap: 0.085, film: 0.008 },
  // felted fibre soaks: darker and only a little glossier, a faint sheen moving through
  fibre: { rough: 0.78, dark: 0.86, gap: 0.0, film: 0.03 },
  // a moulded part in the water: a wet gloss and nothing else
  plain: { rough: 0.6, dark: 0.95, gap: 0.0, film: 0.0 },
};
/** WHAT A SEDIMENT BED HOLDS. Stage 1 is a depth filter: the grit is caught in
 *  the fibre, most of it in the coarse outer layer and less with every
 *  centimetre inward, which is why a used cartridge is brown outside and
 *  still white at the core. `from` is the radius where the fibre is still
 *  clean, `to` the radius where it is fullest (the cartridge's outer face),
 *  `amount` how far the fibre goes toward the silt's colour there. It comes
 *  in with the water, so a dry section is clean. This draws the mechanism the
 *  datasheet states, and no measured result. */
export type Silt = { from: number; to: number; amount: number };

/** makes a bed's section face wet while the water runs. The material is the
 *  face's own copy (materials.ts hands out one per housing). */
export function wetBed<M extends THREE.Material>(mat: M, drive: WaterDrive, kind: BedKind, silt?: Silt): M {
  const W = WET[kind];
  const f = (n: number) => n.toFixed(3);
  const held = silt
    ? /* glsl */ `
  float ngLoad = pow(smoothstep(${f(silt.from)}, ${f(silt.to)}, vSec.x), 2.2) * ${f(silt.amount)} * uFlow;
  // never an even stain: heavier and lighter up the cartridge, in soft bands
  ngLoad *= 0.7 + 0.6 * ngNoise(vec2(vSec.y * 0.33, vSec.x * 0.9 + 3.7));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.64, 0.5, 0.35), clamp(ngLoad, 0.0, 1.0));
  // and the grains themselves, lodged in the fibre
  diffuseColor.rgb *= 1.0 - 0.34 * step(0.84, ngHash(floor(vSec * 10.0))) * clamp(ngLoad * 1.4, 0.0, 1.0);`
    : "";
  mat.onBeforeCompile = (shader) => {
    withSection(shader, drive);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
  float ngGap = 0.0;
  #ifdef USE_ROUGHNESSMAP
    ngGap = smoothstep(0.84, 0.98, texelRoughness.g);
  #endif
  // a front that travels toward the core (smaller radius), broken up along the height
  float ngFront = fract(vSec.x * 0.4 + uTime * 0.17 + ngNoise(vec2(vSec.y * 0.55, vSec.x * 0.7)) * 0.9);
  float ngPulse = smoothstep(0.0, 0.2, ngFront) * (1.0 - smoothstep(0.2, 0.62, ngFront));
  roughnessFactor *= mix(1.0, ${f(W.rough)}, uFlow);
  diffuseColor.rgb *= mix(1.0, ${f(W.dark)}, uFlow);${held}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
  totalEmissiveRadiance += vec3(0.6, 0.84, 0.97) * (ngGap * ${f(W.gap)} + ${f(W.film)}) * ngPulse * uFlow;`,
      );
  };
  mat.customProgramCacheKey = () => `ng-wet-${kind}-${silt ? `${silt.from},${silt.to},${silt.amount}` : "clean"}`;
  mat.needsUpdate = true;
  return mat;
}

/* ---- the water itself ---- */
export type Water = {
  /** +1 the water rises (the core), -1 it falls (outside the cartridge) */
  dir: 1 | -1;
  /** the tint of the water itself */
  tint: THREE.ColorRepresentation;
  /** how opaque it is seen through its thin part, and through its deep part.
   *  On a flat face both are the same depth; on the column the thin part is
   *  the middle, seen straight through, and the deep part is its edge. */
  alpha: [number, number];
  /** the column: its radius. Left out, the material is a flat section face. */
  round?: number;
  /** the moving light in the water, linear */
  glint: number;
  /** the ripple: its size across and along the flow (cm), its speed (cm a second) and its height */
  ripple: [number, number, number, number];
  /** grit carried in the water, 0 to 1: the share of each half centimetre
   *  that holds a speck. Only the water on its way into stage 1 carries any. */
  specks?: number;
};
export function waterMaterial(drive: WaterDrive, o: Water): THREE.MeshPhysicalMaterial {
  const round = o.round ?? 0;
  const mat = new THREE.MeshPhysicalMaterial({
    color: o.tint,
    roughness: 0.06,
    metalness: 0,
    // water's own index reflects two per cent face on, too little for the
    // softboxes to show at all: glass's, so the water reads wet
    ior: 1.52,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    side: round > 0 ? THREE.FrontSide : THREE.DoubleSide,
    envMapIntensity: 1.5,
  });
  const f = (n: number) => n.toFixed(3);
  mat.onBeforeCompile = (shader) => {
    withSection(shader, drive, round);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
  // how squarely the surface faces the eye, before the ripple tilts it
  float ngFacing = abs(dot(normalize(vViewPosition), normal));
  // the ripple: a height field that travels with the water, turned into a
  // tilt of the surface (three's own bump mapping, on a drawn height)
  vec2 ngP = vec2(vSec.x / ${f(o.ripple[0])}, (vSec.y - ${f(o.dir)} * uTime * ${f(o.ripple[2])}) / ${f(o.ripple[1])});
  float ngH = (ngNoise(ngP) * 0.62 + ngNoise(ngP * 2.17 + 3.1) * 0.38) * ${f(o.ripple[3])};
  {
    vec2 dH = vec2(dFdx(ngH), dFdy(ngH));
    vec3 sX = normalize(dFdx(-vViewPosition));
    vec3 sY = normalize(dFdy(-vViewPosition));
    vec3 r1 = cross(sY, normal);
    vec3 r2 = cross(normal, sX);
    float det = dot(sX, r1) * faceDirection;
    vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
    normal = normalize(abs(det) * normal - grad);
  }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
  // light moving in the water: two drifting fields, bright where they agree
  vec2 ngQ = vec2(vSec.x / ${f(o.ripple[0] * 0.8)}, (vSec.y - ${f(o.dir)} * uTime * ${f(o.ripple[2] * 0.7)}) / ${f(o.ripple[1] * 0.9)});
  float ngC = 1.0 - abs(ngNoise(ngQ) - ngNoise(ngQ * 1.31 + vec2(5.2, uTime * 0.19))) * 3.4;
  ngC = pow(clamp(ngC, 0.0, 1.0), 5.0);
  totalEmissiveRadiance += vec3(0.62, 0.86, 1.0) * ngC * ${f(o.glint)} * uFlow;
  float ngDeep = ${round > 0 ? "pow(1.0 - ngFacing, 1.6)" : "0.0"};
  diffuseColor.a = mix(${f(o.alpha[0])}, ${f(o.alpha[1])}, ngDeep) * uFlow;${
    o.specks
      ? /* glsl */ `
  // the grit in it: a speck in some cells of a half-centimetre grid that drifts with the water
  vec2 ngS = vec2(vSec.x, vSec.y - ${f(o.dir)} * uTime * ${f(o.ripple[2] * 0.55)}) * 2.1;
  vec2 ngCell = floor(ngS);
  vec2 ngAt = vec2(ngHash(ngCell + 3.1), ngHash(ngCell + 7.7)) * 0.5 + 0.25;
  float ngSpeck = (1.0 - smoothstep(0.13, 0.25, length(fract(ngS) - ngAt))) * step(${f(1 - o.specks)}, ngHash(ngCell));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.22, 0.13), ngSpeck);
  diffuseColor.a = max(diffuseColor.a, ngSpeck * 0.92 * uFlow);`
      : ""
  }`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `// a reflection is light added, however clear the water under it
  diffuseColor.a = clamp(diffuseColor.a + dot(totalSpecular, vec3(0.3333)) * uFlow, 0.0, 1.0);
  #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `ng-water-${o.dir}-${round}-${o.alpha.join()}-${o.glint}-${o.ripple.join()}-${o.specks ?? 0}`;
  return mat;
}

/* ---- the shapes ---- */
/** the water outside the cartridge, in the plane of the cut (x is the radius,
 *  y the height): the sump under the cartridge and the gap up its side */
export function outerWaterGeometry(): THREE.BufferGeometry {
  const rb = BOWL.r - BOWL.wall;
  const fi = BOWL.footR - 0.3;
  const y0 = BOWL.bottom + BOWL.wall + 0.14;
  const rc = CARTRIDGE.r + 0.04;
  const s = new THREE.Shape();
  s.moveTo(0, y0);
  s.lineTo(fi, y0);
  // the inside of the bowl's domed foot (geometry.ts bowlGeometry, the inner wall)
  const n = 12;
  for (let i = 1; i <= n; i++) {
    const a = (i / n) * (Math.PI / 2);
    s.lineTo(fi + (rb - fi) * Math.sin(a), y0 + (BOWL.domeH - 0.3) * (1 - Math.cos(a)));
  }
  s.lineTo(rb, BOWL.shoulder - 1.2);
  // the wall leans in to the neck above the shoulder
  s.lineTo(rb - 0.2, WATER_TOP);
  s.lineTo(rc, WATER_TOP);
  s.lineTo(rc, CARTRIDGE.bottom);
  s.lineTo(0, CARTRIDGE.bottom);
  s.closePath();
  return new THREE.ShapeGeometry(s, 4);
}
/** the column in the core, from the bottom cap up into the head */
export function columnGeometry(y0: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(COLUMN_R, COLUMN_R, WATER_TOP - y0, 48, 1, true);
  g.translate(0, (y0 + WATER_TOP) / 2, 0);
  return g;
}

/* ---- the bubbles ---- */
export const BUBBLES = 46;
export function bubbleMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, emissive: new THREE.Color("#cfeefa"), emissiveIntensity: 0.3, envMapIntensity: 1.6 });
}
export type BubbleSeed = { phase: number; ang: number; rr: number; speed: number; size: number; wob: number };
/** a seeded spread, so a still cut twice draws the same bubbles */
export function bubbleSeeds(seed: number): BubbleSeed[] {
  let s = seed >>> 0 || 1;
  const R = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const out: BubbleSeed[] = [];
  for (let k = 0; k < BUBBLES; k++) {
    out.push({
      phase: (k / BUBBLES + R() * 0.05) % 1,
      ang: R() * Math.PI * 2,
      // even over the column's cross-section
      rr: Math.sqrt(R()) * 0.9,
      speed: 0.7 + R() * 0.6,
      size: 0.055 + Math.pow(R(), 2.4) * 0.15,
      wob: R() * Math.PI * 2,
    });
  }
  return out;
}
