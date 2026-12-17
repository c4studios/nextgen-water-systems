/**
 * THE GROUND, DRAWN.
 *
 * The high tier grounds the machine three ways: a contact-shadow pass, the
 * key light's cast shadow and a faint reflection. The medium tier has only the
 * cast shadow, and the low tier has none of the three, so on a phone the
 * machine hung in the set, and at servicing the bowls were set down on
 * nothing.
 *
 * This is the stand-in for the tiers with no contact pass, and it costs four
 * small transparent quads and no pass of the scene:
 *
 * - THE PAD: one soft dark shape under the frame. Darkest in a line under the
 *   four base rails, where steel meets the floor, and a broad shade across
 *   the whole footprint, where the plate and the bowls above keep the light
 *   off the floor.
 * - A SPOT under each bowl, which follows it: broad and faint while the bowl
 *   hangs in the frame, tight and dark once it is set down at servicing.
 *
 * Both are worked out per pixel from distances, with no canvas blur filter:
 * Safari only learned `filter` on a canvas in version 18, and the phones this
 * is for are the ones that would have drawn it hard-edged.
 */
import * as THREE from "three";
import { FRAME, TUBE } from "./dims";

/** how far the pad's shade reaches past the frame, cm */
export const PAD_MARGIN = 16;
export const PAD_W = FRAME.w + PAD_MARGIN * 2;
export const PAD_D = FRAME.d + PAD_MARGIN * 2;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** distance from a point to a box centred on the origin, 0 inside (cm) */
const outside = (x: number, z: number, hw: number, hd: number) => Math.hypot(Math.max(Math.abs(x) - hw, 0), Math.max(Math.abs(z) - hd, 0));

/** a texture for a material's `alphaMap`: the shade is written as a grey on an
 *  opaque texel (three reads the green channel), so no browser gets to
 *  premultiply it on the way to the GPU. Both shades here are the same left to
 *  right and front to back, so one quarter is worked out and mirrored into the
 *  other three: this runs in the task that builds the scene, and the whole pad
 *  cost it 31 ms on the phone profile (CPU profile, 3 Dec 2026). */
function alphaTexture(w: number, h: number, alpha: (u: number, v: number) => number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  if (!g) return null;
  const img = g.createImageData(w, h);
  for (let y = 0; y < Math.ceil(h / 2); y++) {
    for (let x = 0; x < Math.ceil(w / 2); x++) {
      const a = Math.round(Math.min(1, Math.max(0, alpha((x + 0.5) / w, (y + 0.5) / h))) * 255);
      for (const yy of [y, h - 1 - y]) {
        for (const xx of [x, w - 1 - x]) {
          const o = (yy * w + xx) * 4;
          img.data[o] = img.data[o + 1] = img.data[o + 2] = a;
          img.data[o + 3] = 255;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** the pad under the frame: u across the frame's width, v across its depth */
export function makeGroundPad(): THREE.CanvasTexture | null {
  const hw = FRAME.w / 2;
  const hd = FRAME.d / 2;
  return alphaTexture(384, Math.round((384 * PAD_D) / PAD_W), (u, v) => {
    const x = (u - 0.5) * PAD_W;
    const z = (v - 0.5) * PAD_D;
    // the broad shade: full under the machine, gone a hand's width out
    const d = outside(x, z, hw, hd);
    const broad = 0.3 * Math.pow(1 - smooth(0, PAD_MARGIN * 0.92, d), 1.6);
    // the contact line: under the rails, and a centimetre and a half either side
    const inner = Math.max(Math.abs(x) - (hw - TUBE), Math.abs(z) - (hd - TUBE));
    const onRail = inner >= 0 && d === 0;
    const toRail = onRail ? 0 : d > 0 ? d : -inner;
    const line = 0.46 * (1 - smooth(0, 1.6, toRail));
    return 1 - (1 - broad) * (1 - line);
  });
}

/** the spot under a bowl: full to half its radius, then a soft fall to
 *  nothing. Drawn once and scaled. */
export function makeGroundSpot(): THREE.CanvasTexture | null {
  return alphaTexture(96, 96, (u, v) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    return Math.pow(1 - smooth(0.5, 1, r), 1.3);
  });
}

/** How wide and how dark the spot under a bowl is, from how far its foot is
 *  off the floor (cm). Standing on the floor the bowl's own curve keeps the
 *  light off a patch its own width, and that patch is dark; hanging in the
 *  frame the same shade is spread wide and faint. */
export const spotFor = (height: number) => ({
  radius: 12 + 0.9 * height,
  shade: 0.5 / (1 + 0.5 * height),
});
