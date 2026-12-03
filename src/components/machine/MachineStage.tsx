"use client";

/**
 * THE ONE SCENE, DRIVEN.
 *
 * The page has a single WebGL canvas fixed behind it. Two things borrow it:
 * the hero, which fits the closed cover into its anchor box and lets the
 * visitor turn it and open it, and the journey, which owns it while the
 * pinned section scrolls. Both write into plain mutable objects (HERO, and
 * the journey scalar `progress`) and this file reads them every frame and
 * moves the camera and the machine. Nothing here re-renders on scroll.
 *
 * All poses are in centimetres, the machine's own units (dims.ts).
 */
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { CALLOUTS, type Callout } from "@/content/callouts";
import { Machine, createMachineHandle, type MachineHandle } from "./Machine";
import { loadMachineMedia, makeMachineMaterials } from "./materials";
import { BLOOM_INTENSITY, CA_OFFSET, GRAIN_OPACITY, PostChain, VIGNETTE_DARKNESS } from "./PostChain";
import { Studio, configureStudio } from "./Studio";
import { precompile } from "./precompile";
import { setWaker, wake } from "./sceneWake";
import { coverPose, LIFT_RISE } from "./coverLift";
import { BOWL, COVER, COVER_Y, HOUSING_X } from "./dims";
import { bowlHeel } from "./geometry";
import { HERO, HERO_OPEN_EVENT, JOURNEY_HOVER, STAGE_RIDE } from "@/components/blueprint/heroState";
import { journeyY } from "@/components/blueprint/journeyMap";
import { STORY_BEATS, VESSEL_BEAT_P } from "@/content/journeyStory";
import { scrollToY } from "@/lib/providers/SmoothScroll";
import { detectTier, QUALITY } from "@/components/blueprint/quality";

const ss = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);
const lerp = THREE.MathUtils.lerp;
const TIER = detectTier();
const Q = QUALITY[TIER];

/* ---- the camera rail, keyed to the journey scalar ---- */
type Key = { p: number; pos: [number, number, number]; tgt: [number, number, number] };
const X0 = HOUSING_X[0];
const X1 = HOUSING_X[1];
const X2 = HOUSING_X[2];
export const CAM: Key[] = [
  { p: 0.0, pos: [-36, 46, 184], tgt: [10, 37, 0] }, // the cover, a little off square so it has a side; aimed right of it so it sits left of the copy
  { p: 0.05, pos: [-36, 46, 184], tgt: [10, 37, 0] }, // hold while "take the cover off" reads
  { p: 0.12, pos: [-44, 58, 192], tgt: [0, 50, 0] }, // the cover rises: back off and look up with it
  { p: 0.2, pos: [-62, 60, 168], tgt: [0, 36, 0] }, // the cover is gone: three-quarter on the machine
  { p: 0.28, pos: [-104, 60, 128], tgt: [-22, 48, 0] }, // the mains in, left side
  { p: 0.34, pos: [X0 - 9, 34, 96], tgt: [X0, 31, 0] }, // arrive at stage 1
  { p: 0.45, pos: [X0 - 5, 33, 80], tgt: [X0, 30, 0] }, // push in
  { p: 0.475, pos: [X1 - 7, 34, 106], tgt: [X1, 31, 0] }, // slide to stage 2: a wider frame, its neighbours and the inlet drop are in it
  { p: 0.6, pos: [X1 - 4, 33, 100], tgt: [X1, 30, 0] }, // the long dwell
  { p: 0.625, pos: [X2 - 9, 34, 96], tgt: [X2, 31, 0] }, // slide to stage 3
  { p: 0.72, pos: [X2 - 5, 33, 80], tgt: [X2, 30, 0] },
  { p: 0.77, pos: [96, 60, 118], tgt: [30, 50, 0] }, // the house out, right side
  { p: 0.815, pos: [96, 60, 118], tgt: [30, 50, 0] }, // held while "every tap" reads: the orbit used to start under it and carried the machine into the copy
  { p: 0.85, pos: [112, 78, 150], tgt: [0, 34, 0] }, // orbit: the installer beat
  { p: 0.88, pos: [112, 78, 150], tgt: [0, 34, 0] }, // held while the installer's copy reads, for the same reason
  { p: 0.905, pos: [-32, 58, 182], tgt: [30, 27, 6] }, // service: bowls down, cartridges hanging; panned left of centre so the copy on the right stands on clean set
  { p: 0.935, pos: [-32, 58, 182], tgt: [30, 27, 6] }, // held while the servicing copy reads: moving off early slid the machine under it
  { p: 0.955, pos: [64, 50, 194], tgt: [-12, 34, 0] }, // hand-off
  { p: 1.0, pos: [56, 46, 200], tgt: [-14, 33, 0] },
];

function segIndex(p: number): number {
  for (let i = 0; i < CAM.length - 1; i++) if (p <= CAM[i + 1].p) return i;
  return CAM.length - 2;
}
function crAxis(a: number, b: number, c: number, d: number, t: number): number {
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
}
/** Catmull-Rom through the keys, evaluated per segment so every key lands
 *  exactly; a zero-length segment is a hold */
function sampleRail(sel: "pos" | "tgt", i: number, t: number, out: THREE.Vector3) {
  const pick = (j: number) => CAM[Math.min(Math.max(j, 0), CAM.length - 1)][sel];
  const P0 = pick(i - 1), P1 = pick(i), P2 = pick(i + 1), P3 = pick(i + 2);
  const len = Math.hypot(P2[0] - P1[0], P2[1] - P1[1], P2[2] - P1[2]);
  if (len < 1e-5) {
    out.set(P1[0], P1[1], P1[2]);
    return;
  }
  out.set(crAxis(P0[0], P1[0], P2[0], P3[0], t), crAxis(P0[1], P1[1], P2[1], P3[1], t), crAxis(P0[2], P1[2], P2[2], P3[2], t));
}

/* THE RAIL'S TIMING (2 Nov 2026). Each segment used to be eased on its own
   (a smoothstep from key to key), so the camera braked to a dead stop at
   EVERY key, ten of them in the middle of a move: on the way to stage 1 it
   stopped at the cover's top, at the three-quarter view, at the mains and on
   arrival, however steadily the visitor scrolled. That reads as a camera on
   a stepper motor, not a dolly. The poses at the keys are exactly where they
   were composed; what changes is the speed through them. Progress along the
   rail is a monotone cubic through the keys (harmonic-mean slopes, so it can
   never run backwards), flat only where the camera should be still: either
   end of the rail and either side of a hold. Everywhere else the camera keeps
   its speed through the key and the velocity is continuous. */
const isHold = (a: Key, b: Key) => a.pos.every((v, k) => Math.abs(v - b.pos[k]) < 1e-6) && a.tgt.every((v, k) => Math.abs(v - b.tgt[k]) < 1e-6);
/** d(key index)/dp at each key: 0 where the camera comes to rest */
const RAIL_SLOPE: number[] = CAM.map((key, i) => {
  if (i === 0 || i === CAM.length - 1) return 0;
  if (isHold(CAM[i - 1], key) || isHold(key, CAM[i + 1])) return 0;
  return 2 / (key.p - CAM[i - 1].p + (CAM[i + 1].p - key.p));
});
/** how far through segment i the camera is at local time t (0..1): a cubic
 *  Hermite whose end slopes are the keys' (a smoothstep when both are rests) */
export function railEase(i: number, t: number): number {
  const h = CAM[i + 1].p - CAM[i].p;
  const a = RAIL_SLOPE[i] * h;
  const b = RAIL_SLOPE[i + 1] * h;
  const t2 = t * t;
  const t3 = t2 * t;
  return -2 * t3 + 3 * t2 + (t3 - 2 * t2 + t) * a + (t3 - t2) * b;
}

/** the section windows: when each housing is cut open and its water runs */
export function interiorWindows(p: number): [number, number, number] {
  const w1 = ss(p, 0.33, 0.37) * (1 - ss(p, 0.455, 0.475));
  const w2 = ss(p, 0.46, 0.495) * (1 - ss(p, 0.605, 0.625));
  const w3 = ss(p, 0.61, 0.645) * (1 - ss(p, 0.735, 0.76));
  return [w1, w2, w3];
}
/** the cover's lift along the journey */
export const coverLiftAt = (p: number) => ss(p, 0.045, 0.2);
/** the service explode */
export const serviceAt = (p: number) => ss(p, 0.875, 0.93) * (1 - ss(p, 0.945, 0.985));
/** how far a bowl comes down as it unscrews, cm: to just above the base rail
 *  (2.5 cm tube) it is then carried over */
const SERVICE_DROP = 2.6;
/** the high tier grounds the machine with a contact-shadow pass. The other two
 *  have none, so they get the whole drawn ground (ground.ts). */
const GROUND = TIER !== "high";

const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _slot = new THREE.Vector3();

type DofHandle = { target?: THREE.Vector3; bokehScale: number; cocMaterial?: { worldFocusRange: number; worldFocusDistance: number } } | null;

/** where the camera should be looking hardest, per beat: the cut housing while
 *  one is open, the cover's lettering while the cover is on, the machine otherwise */
export function focusPoint(p: number, out: THREE.Vector3): number {
  const [w1, w2, w3] = interiorWindows(p);
  const through = Math.max(w1, w2, w3);
  const sum = w1 + w2 + w3;
  if (sum > 0.001) out.set((w1 * X0 + w2 * X1 + w3 * X2) / sum, 30, 0);
  else if (p < 0.2) out.set(0, COVER.lockup.name.cy, COVER.d / 2 + 1);
  else out.set(0, 34, 0);
  return through;
}

function Rig({ progress, h, world, dof }: { progress: MutableRefObject<number>; h: MachineHandle; world: MutableRefObject<THREE.Group | null>; dof: MutableRefObject<DofHandle> }) {
  const { camera } = useThree();
  const size = useThree((st) => st.size);
  const focus = useRef(new THREE.Vector3(0, 34, 0));
  const tgt = useRef(new THREE.Vector3(0, 37, 0));
  const ptr = useRef(new THREE.Vector2());
  const lit = useRef([0, 0, 0]);
  const side = useRef(0);
  const gl = useThree((st) => st.gl);
  const invalidate = useThree((st) => st.invalidate);
  const shadowSig = useRef<number[]>([]);
  // THE SHADOW MAP IS DRAWN WHEN A CASTER MOVES (2 Nov 2026). The key light
  // and the machine stand still for nearly the whole page: only the cover's
  // lift, the bowls at servicing, a section opening and the hero's turn change
  // what casts. The map was redrawn every frame regardless, a whole extra pass
  // of the scene; now it is redrawn when that pose changes (the end of this
  // frame callback), and once more after a lost context comes back.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    // a context that comes back has nothing on it, and at rest nothing else
    // would ask for the frame that redraws it
    const restored = () => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    const el = gl.domElement;
    el.addEventListener("webglcontextrestored", restored);
    return () => {
      el.removeEventListener("webglcontextrestored", restored);
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, invalidate]);
  useFrame((state, delta) => {
    const p = progress.current;
    const i = segIndex(p);
    const a = CAM[i], b = CAM[i + 1];
    const t = THREE.MathUtils.clamp((p - a.p) / (b.p - a.p || 1), 0, 1);
    const e = railEase(i, t);
    sampleRail("pos", i, e, camera.position);
    sampleRail("tgt", i, e, tgt.current);
    const cam = camera as THREE.PerspectiveCamera;
    const narrow = THREE.MathUtils.clamp((1.15 - cam.aspect) / 0.5, 0, 1);
    const [w1, w2, w3] = interiorWindows(p);
    const inside = Math.max(w1, w2, w3);

    // the hero borrows the scene
    HERO.mix = THREE.MathUtils.damp(HERO.mix, HERO.mixT, 5, delta);
    HERO.open = THREE.MathUtils.damp(HERO.open, HERO.openT, 4.2, delta);
    const hm = HERO.mix;

    // PORTRAIT: the journey's poses are composed for a wide frame; a phone
    // pulls back along the line of sight and drops the target so the machine
    // sits in the upper frame above the caption card
    if (narrow > 0.001 && hm < 0.999) {
      // the sideways compositions are for copy beside the machine; a phone
      // puts the copy under it, so the machine comes back to the centre line,
      // EXCEPT inside a stage, where the housing being opened is the subject
      // and stays centred (stage 1 frames housing 1, not its neighbour)
      const cx = tgt.current.x * 0.8 * narrow * (1 - hm) * (1 - inside);
      tgt.current.x -= cx;
      camera.position.x -= cx;
      _dir.copy(camera.position).sub(tgt.current);
      const dist = _dir.length();
      _dir.normalize();
      // pulled back to fit the tall frame; less inside a stage, so the one
      // housing fills it and the neighbours fall to the edges
      camera.position.addScaledVector(_dir, dist * (0.42 - 0.12 * inside) * narrow * (1 - hm));
      tgt.current.y -= 5 * narrow * (1 - hm);
      camera.position.y -= 5 * narrow * (1 - hm);
    }

    if (hm > 0.001) {
      // drag to turn: eases to the dragged yaw, and back to square when let go
      if (!HERO.dragging) HERO.yawT = THREE.MathUtils.damp(HERO.yawT, HERO.yawRest, 0.5, delta);
      HERO.yaw = THREE.MathUtils.damp(HERO.yaw, HERO.yawT, HERO.dragging ? 24 : 5, delta);
      // FIT the cover to its anchor box, aimed at the cover's own centre
      const fovNow = 36;
      const wantH = Math.min(0.66, Math.max(0.2, HERO.ch * 0.82));
      const wantW = Math.max(0.14, HERO.cw * 0.7);
      const tanH = Math.tan(THREE.MathUtils.degToRad(fovNow) / 2);
      const dFit = Math.max(COVER.h / (wantH * 2 * tanH), COVER.w / (wantW * 2 * tanH * cam.aspect));
      const aimY = COVER.h / 2;
      camera.position.x = lerp(camera.position.x, 0, hm);
      camera.position.y = lerp(camera.position.y, aimY + 4, hm);
      camera.position.z = lerp(camera.position.z, dFit, hm);
      tgt.current.x = lerp(tgt.current.x, 0, hm);
      tgt.current.y = lerp(tgt.current.y, aimY, hm);
      const dist = camera.position.distanceTo(tgt.current);
      const worldH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      const worldW = worldH * cam.aspect;
      // a pan, not a turn: camera and target move together so the machine is
      // translated on screen into the anchor box
      const dx = -(HERO.cx - 0.5) * worldW * hm;
      const dy = (HERO.cy - 0.5) * worldH * hm;
      camera.position.x += dx;
      camera.position.y += dy;
      tgt.current.x += dx;
      tgt.current.y += dy;
    } else {
      HERO.yaw = HERO.yawRest;
    }
    // the visitor's turn: the whole machine yaws
    if (world.current) world.current.rotation.y = HERO.yaw * hm;

    // pointer parallax, everywhere except the cover sheet
    const par = 1 - hm;
    ptr.current.x = THREE.MathUtils.damp(ptr.current.x, state.pointer.x, 5, delta);
    ptr.current.y = THREE.MathUtils.damp(ptr.current.y, state.pointer.y, 5, delta);
    camera.position.x += ptr.current.x * 1.6 * par;
    camera.position.y += ptr.current.y * 0.9 * par;

    // WIDE-FRAME COMPOSITION: the copy stands beside the machine, so on the
    // three stage beats the view is shifted sideways along the camera's right
    // vector (the same view, moved) to leave the copy column clear
    const pan = (1 - narrow) * (1 - hm) * (-9 * w1 + -22 * w2 + 9 * w3);
    if (Math.abs(pan) > 1e-3) {
      _dir.copy(tgt.current).sub(camera.position);
      _right.crossVectors(_dir, _up).normalize();
      camera.position.addScaledVector(_right, pan);
      tgt.current.addScaledVector(_right, pan);
    }

    camera.up.set(0, 1, 0);
    camera.lookAt(tgt.current);

    // where each housing's front sits on screen, for a hero that pins labels
    // to them (heroState HERO.slots); only while the hero owns the scene
    if (hm > 0.5 && world.current) {
      camera.updateMatrixWorld();
      world.current.updateMatrixWorld();
      for (let k = 0; k < 3; k++) {
        // low on the front of each bowl, under the section window, so a mark
        // there never covers the media when the housing is cut open
        _slot.set(HOUSING_X[k], 11, BOWL.r + 0.5).applyMatrix4(world.current.matrixWorld).project(camera);
        const s = HERO.slots[k];
        s.x = _slot.x * 0.5 + 0.5;
        s.y = -_slot.y * 0.5 + 0.5;
        s.on = _slot.z < 1;
      }
    } else if (HERO.slots[0].on) {
      for (const s of HERO.slots) s.on = false;
    }

    // the lens: focus rides the discussed part, the field narrows as a housing opens
    const eff = dof.current;
    if (eff) {
      const through = focusPoint(p, focus.current);
      if (hm > 0.001) focus.current.lerp(new THREE.Vector3(0, COVER.lockup.name.cy, COVER.d / 2 + 1), hm);
      if (eff.target) eff.target.copy(focus.current);
      if (eff.cocMaterial) {
        eff.cocMaterial.worldFocusDistance = camera.position.distanceTo(focus.current);
        eff.cocMaterial.worldFocusRange = (26 - through * 14) * (1 - hm) + 60 * hm;
      }
      eff.bokehScale = (1.6 + through * 2.2) * (1 - hm) + 1.0 * hm;
    }
    const fov = 38 - Math.max(w1, w2, w3) * 4 + (hm > 0.001 ? (36 - 38) * hm : 0);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }

    // THE ENTRANCE (heroState STAGE_RIDE): while the journey's top edge is
    // still below the top of the screen, the whole picture is drawn that far
    // down the frame, so the machine comes up with its section instead of
    // standing still while the page above slides off it. Read from the scroll
    // position, not from layout, so it costs nothing per frame.
    let ride = 0;
    if (hm < 0.5 && Number.isFinite(STAGE_RIDE.start)) {
      ride = THREE.MathUtils.clamp(STAGE_RIDE.start - window.scrollY, 0, size.height);
    }
    // THE COPY COLUMN ON A SMALLER DESKTOP. Every pose on the rail was composed
    // at 1440 by 900, where a beat's sentences end 290px short of the frame's
    // centre line. The picture scales with the frame's HEIGHT (the field of
    // view is vertical) while the copy keeps its own measure, so on a smaller
    // screen the copy reaches further into the picture: at 1024 by 768 every
    // beat stood on a pipe or a housing, and at 1280 by 720 three did. While a
    // beat is up the whole picture steps sideways, away from that beat's
    // column, by exactly what the copy has gained on the 1440 composition (13px
    // at 1280 by 720, 135px at 1024 by 768, nothing at 1366 and up). It eases
    // over about half a second, the time the copy takes to arrive. The numbers
    // mirror world.css (.jb--left's margin, .jbeat's measure, .jb-p's 40ch):
    // change them together.
    let sideT = 0;
    if (narrow < 0.001 && hm < 0.5 && size.width > 900) {
      const bt = STORY_BEATS.find((b) => p >= b.a && p <= b.b);
      if (bt) {
        const margin = THREE.MathUtils.clamp(size.width * 0.06, 24, 96);
        const sentences = Math.min(430, size.width * 0.33, 344);
        const composedFor = size.width / 2 - 290 * (size.height / 900);
        const gained = Math.max(0, margin + sentences - composedFor);
        sideT = bt.pos === "jb--left" ? gained : -gained;
      }
    }
    side.current = THREE.MathUtils.damp(side.current, sideT, 5, delta);
    if (Math.abs(side.current) < 0.25 && sideT === 0) side.current = 0;
    const sx = Math.round(side.current * 2) / 2;
    if (ride > 0.25 || sx !== 0) {
      const v = cam.view;
      if (!v || !v.enabled || v.offsetX !== -sx || v.offsetY !== -ride || v.fullWidth !== size.width || v.fullHeight !== size.height) {
        cam.setViewOffset(size.width, size.height, -sx, -ride, size.width, size.height);
      }
    } else if (cam.view && cam.view.enabled) {
      cam.clearViewOffset();
      ride = 0;
    }
    STAGE_RIDE.px = ride;
    STAGE_RIDE.side = sx;

    // ---- the machine follows p and the hero ----
    const jl = coverLiftAt(p);
    const lift = Math.max(jl * (1 - hm), HERO.open * hm);
    if (h.cover) {
      // the cover has to leave the frame, whatever the frame is: on a phone
      // the camera stands further back and the frame is tall
      const dist = camera.position.distanceTo(tgt.current);
      const frameTop = tgt.current.y + dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      coverPose(h.cover, lift, Math.max(LIFT_RISE, frameTop - COVER_Y + 10));
    }
    const hot = HERO.hot;
    for (let k = 0; k < 3; k++) {
      const target = hm > 0.5 && hot === k && HERO.open > 0.6 ? 1 : 0;
      lit.current[k] = THREE.MathUtils.damp(lit.current[k], target, 6, delta);
      const wj = [w1, w2, w3][k] * (1 - hm);
      const wh = lit.current[k] * hm;
      const w = Math.max(wj, wh);
      h.cut[k] = w * THREE.MathUtils.degToRad(62);
      h.flow[k] = w;
      h.lit[k] = lit.current[k];
    }
    // service: the bowls unscrew, are carried forward out of the frame and
    // set down on the floor, and the cartridges hang from their heads.
    //
    // The path, 3 Dec 2026. It used to drop each bowl 6 cm as it unscrewed
    // (its foot hangs 5.2 cm off the floor) and leave it leaning back 10
    // degrees with the heel of its foot 1.3 cm under the floor, a pose no
    // bowl can stand in. Now it drops only as far as the top of the base rail
    // while it unscrews, leans back in the hand as it is carried over that
    // rail, and comes down upright once its foot is clear of it, to stand
    // flat on its foot.
    const sv = serviceAt(p) * (1 - hm);
    const unscrew = ss(sv, 0, 0.45);
    const setDown = ss(sv, 0.3, 1);
    // the lean is a carry, gone again by the time the bowl lands
    const lean = Math.sin(Math.PI * setDown) * THREE.MathUtils.degToRad(8);
    // leaning turns the bowl about the floor point under its axis, which
    // lowers the heel of its foot by this much: lifted back out, so the lowest
    // point of the bowl follows the height the path gives it
    const heel = bowlHeel(lean);
    const lower = unscrew * SERVICE_DROP + ss(setDown, 0.5, 1) * (BOWL.bottom - SERVICE_DROP - 0.03);
    for (let k = 0; k < 3; k++) {
      const bowl = h.bowls[k];
      if (!bowl) continue;
      bowl.rotation.y = unscrew * Math.PI * 1.5;
      bowl.rotation.x = -lean;
      bowl.position.set((k - 1) * 4 * setDown, heel - lower, setDown * 27);
    }
    // the drawn ground (ground.ts), none of it in the hero, whose floor is
    // white. The tiers with no contact pass get the pad under the frame and a
    // spot under each bowl throughout. The high tier has its contact pass for
    // those, and takes only the spots, as the bowls come down at servicing:
    // that pass reaches a blur's width past a bowl's foot, and a bowl standing
    // on a studio floor has a wider, softer shade round it than that.
    h.ground = GROUND ? 1 - hm : 0;
    h.spots = GROUND ? 1 - hm : setDown * 0.8;

    // ---- what changed, for the shadow map and for the next frame ----
    const sig = shadowSig.current;
    let k = 0;
    let moved = sig.length === 0;
    const note = (v: number) => {
      if (!moved && Math.abs(sig[k] - v) > 1e-6) moved = true;
      sig[k++] = v;
    };
    note(world.current ? world.current.rotation.y : 0);
    for (const o of [h.cover, ...h.bowls]) {
      if (!o) continue;
      note(o.position.x);
      note(o.position.y);
      note(o.position.z);
      note(o.rotation.x);
      note(o.rotation.y);
      note(o.rotation.z);
    }
    for (let c = 0; c < 3; c++) note(h.cut[c]);
    if (moved) gl.shadowMap.needsUpdate = true;

    // THE NEXT FRAME. Once settled the canvas draws on demand (sceneWake.ts):
    // anything this callback eases asks for the frame after it until it has
    // arrived, and arrived means set exactly to its target, so a scene at rest
    // stops drawing instead of easing by ever smaller amounts forever.
    const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;
    if (near(HERO.mix, HERO.mixT, 1e-4)) HERO.mix = HERO.mixT;
    if (near(HERO.open, HERO.openT, 1e-4)) HERO.open = HERO.openT;
    if (!HERO.dragging && near(HERO.yawT, HERO.yawRest, 1e-3)) HERO.yawT = HERO.yawRest;
    if (near(HERO.yaw, HERO.yawT, 1e-4)) HERO.yaw = HERO.yawT;
    if (near(ptr.current.x, state.pointer.x, 1e-4)) ptr.current.x = state.pointer.x;
    if (near(ptr.current.y, state.pointer.y, 1e-4)) ptr.current.y = state.pointer.y;
    let easing =
      HERO.mix !== HERO.mixT ||
      HERO.open !== HERO.openT ||
      (hm > 0.001 && (HERO.yaw !== HERO.yawT || (!HERO.dragging && HERO.yawT !== HERO.yawRest))) ||
      (par > 0.001 && (ptr.current.x !== state.pointer.x || ptr.current.y !== state.pointer.y)) ||
      !near(side.current, sideT, 0.01);
    for (let c = 0; c < 3; c++) {
      const target = hm > 0.5 && hot === c && HERO.open > 0.6 ? 1 : 0;
      if (near(lit.current[c], target, 1e-4)) lit.current[c] = target;
      else easing = true;
    }
    if (easing || moved) state.invalidate();
  });
  return null;
}


/* ---- the callouts: the scene projects each anchor, the page draws the tag ---- */
/** the paper tag's own box, relative to its dot: the leader is 74px and the
 *  tag is centred on the dot (world.css) */
const TAG_LEADER = 74;

function CalloutDriver({ progress, host }: { progress: MutableRefObject<number>; host?: MutableRefObject<HTMLElement | null> }) {
  const camera = useThree((st) => st.camera);
  const size = useThree((st) => st.size);
  const items = useRef<{ el: HTMLElement; tag: HTMLElement | null; c: Callout }[] | null>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const root = host?.current;
    if (!root) return;
    if (!items.current) {
      items.current = CALLOUTS.map((c) => ({
        c,
        el: root.querySelector<HTMLElement>(`[data-callout="${c.id}"]`),
        tag: root.querySelector<HTMLElement>(`[data-callout="${c.id}"] .jc-tag`),
      })).filter((x): x is { el: HTMLElement; tag: HTMLElement | null; c: Callout } => !!x.el);
    }
    const p = progress.current;
    const hm = HERO.mix;
    const wide = size.width >= 900;
    // THE NAV IS AN OBSTACLE TOO. The condensed pill floats over the top of the
    // frame, so a tag whose paper would land under it (or under its quick-menu
    // circle) is faded out rather than half-hidden. Read before any write, so
    // the frame never pays for a forced layout.
    let navBottom = 0;
    let navLeft = 0;
    let navRight = 0;
    if (wide && hm < 0.999) {
      const nav = document.querySelector<HTMLElement>("header.site-nav");
      if (nav) {
        const r = nav.getBoundingClientRect();
        navBottom = r.bottom + 6;
        navLeft = r.left - 6;
        navRight = r.right + 6;
      }
    }
    for (const { el, tag, c } of items.current) {
      // IN OR OUT, ON THE CLOCK, like the copy (Journey.tsx): a tag scrubbed
      // to the scroll rested part-drawn wherever the scroll stopped, and at
      // the rail's own "The system" stop one tag stood at a quarter strength
      // (finish review, 19 Sep 2026). The class runs the entrance (dot, then
      // leader, then tag, each tag a beat after the last) and one quick fade
      // out in world.css; this only says when, and where on the screen.
      let on = wide && hm < 0.5 && p >= c.a && p <= c.b;
      if (on) {
        v.set(c.at[0], c.at[1], c.at[2]).project(camera);
        if (v.z > 1) on = false;
      }
      let x = 0;
      let y = 0;
      if (on) {
        x = (v.x * 0.5 + 0.5) * size.width;
        y = (-v.y * 0.5 + 0.5) * size.height;
        if (tag) {
          const w = tag.offsetWidth || 180;
          const h = tag.offsetHeight || 34;
          const left = c.side === "r" ? x + TAG_LEADER : x - TAG_LEADER - w;
          const top = y - h / 2;
          if (navBottom > 0 && top < navBottom && left < navRight && left + w > navLeft) on = false;
          // a tag that would run off the frame is left out whole: on a smaller
          // desktop the picture stands further to one side (the copy column's
          // step, above) and the outermost tag no longer fits
          if (left < 8 || left + w > size.width - 8) on = false;
        }
      }
      if (on !== el.classList.contains("is-in")) el.classList.toggle("is-in", on);
      if (on) el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  });
  return null;
}

/* the lens chain is for the set: on the hero the page is white, so the
   vignette and the grain fade out as the hero takes the scene */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function PostDriver({ vig, grain, bloom, ca }: { vig: MutableRefObject<any>; grain: MutableRefObject<any>; bloom: MutableRefObject<any>; ca: MutableRefObject<any> }) {
  useFrame(() => {
    const k = 1 - HERO.mix;
    if (vig.current && "darkness" in vig.current) vig.current.darkness = VIGNETTE_DARKNESS * k;
    if (grain.current?.blendMode?.opacity) grain.current.blendMode.opacity.value = GRAIN_OPACITY * k;
    // the hero's ground is HDR white so it lands on the page's white: nothing may
    // bloom off it, and no fringe may ride the cover's edge against it either
    if (bloom.current && "intensity" in bloom.current) bloom.current.intensity = BLOOM_INTENSITY * k;
    const off = ca.current?.offset;
    if (off && "set" in off) off.set(CA_OFFSET.x * k, CA_OFFSET.y * k);
  });
  return null;
}

/** Compiles every program the scene draws before its first frame, in the
 *  GPU process's own threads (precompile.ts), while the frame loop is held;
 *  then arms the warm-up, so for the first few frames every part the journey
 *  reveals (the section faces, the water) is drawn once, unseen inside the
 *  closed machine, and its buffers and textures upload at load, never
 *  mid-scroll. Runs after the canvas's layout effects: by then onCreated has
 *  set the renderer up (tone mapping, local clipping, fog), the environment
 *  map is in the scene and the soft-shadow chunk is patched, and every one of
 *  them goes into the programs. */
function Precompile({ h, mats, size, onDone }: { h: MachineHandle; mats: ReturnType<typeof makeMachineMaterials>; size: number; onDone: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    let live = true;
    // the cartridge media are drawn in idle time and swapped into their stand-ins
    void loadMachineMedia(mats, size);
    // with the post chain the scene is only ever drawn into a target; without
    // it, only ever onto the canvas. (Until 3 Dec 2026 the tier without the
    // chain built both sets, twice the programs it draws with, because the
    // water was a transmissive shell and three drew the scene into a target
    // for it. Nothing in the scene is transmissive now: water.ts.)
    const start = () => {
      if (!live) return;
      h.warm = 3;
      onDone();
    };
    // A throw in there is no reason to hold the scene back: the frame loop
    // starts all the same, and the first frames build whatever was not built
    // ahead of them, as every frame did before this warm-up existed. Left
    // uncaught, it kept the loop held until the page gave up on the scene 25 s
    // later (found in review, 3 Dec 2026).
    void precompile(gl, scene, camera, Q.ao ? ["target"] : ["screen"], () => live).then(start, (e: unknown) => {
      console.warn("[machine] the shader warm-up stopped early, so the first frames compile what is left", e);
      start();
    });
    return () => {
      live = false;
    };
  }, [gl, scene, camera, h, mats, size, onDone]);
  return null;
}

/** Tells the page the live scene may replace the poster still. Not on mount:
 *  the first frames compile shaders and can still carry the pose from before
 *  the hero took the scene, and a crossfade over those showed two covers on a
 *  phone at load (finish review, 18 Sep 2026). After a few drawn frames the
 *  picture has settled into exactly the still's pose, so the handover is
 *  invisible. */
const SETTLED_FRAMES = 8;
function Ready({ onReady }: { onReady?: () => void }) {
  const get = useThree((s) => s.get);
  const drawn = useRef(0);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("ngdiag")) (window as unknown as Record<string, unknown>).__r3f = get;
  }, [get]);
  useFrame(() => {
    if (drawn.current > SETTLED_FRAMES) return;
    drawn.current += 1;
    if (drawn.current === SETTLED_FRAMES) onReady?.();
  });
  return null;
}

/** Tells the page how to wake the canvas once it draws on demand (sceneWake.ts). */
function Waker() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    setWaker(() => invalidate());
    return () => setWaker(null);
  }, [invalidate]);
  return null;
}

/**
 * THE GOVERNOR (2 Nov 2026). The tier is a guess made from the device
 * (quality.ts: pointer, cores, memory, screen), and the guess is loosest
 * where it matters most: a thin laptop with integrated graphics has a fine
 * pointer, eight cores and a 900-pixel screen, so it is filed "high" and gets
 * a 2x canvas with every extra on a GPU a fraction of the one the scene was
 * tuned on. So the scene also watches its own frames. Over the frames it
 * draws back to back (a scroll, an easing camera, running water), 48 at a
 * time, if the slowest quarter take longer than about 21 ms (under 48 a second),
 * the canvas resolution steps down a quarter, as far as 1x; if that is still
 * not enough, the occlusion drops once to half resolution and its lowest
 * quality. It only ever steps down: a scene that climbs back up the moment
 * it is quick again just finds the same wall and stutters twice.
 */
const GOVERNOR = { frames: 48, slowMs: 21, step: 0.25, settleFrames: 30 };
/** the browser's time for the frame being drawn: one value for every callback
 *  in that frame (document.timeline), so two drawn frames can be told apart
 *  from two with a rest between them */
const frameTime = () => (typeof document !== "undefined" ? (document.timeline?.currentTime as number | null) : null) ?? performance.now();
function Governor({ start, onShed }: { start: number; onShed: () => void }) {
  const setDpr = useThree((s) => s.setDpr);
  const st = useRef({ dpr: start, samples: [] as number[], wait: GOVERNOR.settleFrames, shed: false, last: -1, next: -1, ask: 0 });
  useFrame(() => {
    const g = st.current;
    const now = frameTime();
    // BACK TO BACK, or not a sample. Drawing on demand, the scene often rests a
    // frame or two between two it draws (a slow pointer, a stepped scroll), and
    // that gap is not the time either frame took: read as frame time, it filed
    // an RTX 5080 slow and shed its occlusion on the first scroll. So each
    // drawn frame asks for the time of the browser's next frame, and the next
    // drawn frame counts only if it is that one. No answer yet means it is: the
    // ask has not run because this callback came first in that frame.
    const backToBack = g.last >= 0 && (g.next < 0 || Math.abs(now - g.next) < 3);
    const ms = now - g.last;
    g.last = now;
    g.next = -1;
    const ask = ++g.ask;
    requestAnimationFrame((t) => {
      if (g.ask === ask) g.next = t;
    });
    // a long task elsewhere on the page is not the scene's to fix either
    if (!backToBack || !(ms > 0) || ms > 120) return;
    if (g.wait > 0) {
      g.wait -= 1;
      return;
    }
    g.samples.push(ms);
    if (g.samples.length < GOVERNOR.frames) return;
    const sorted = g.samples.slice().sort((a, b) => a - b);
    g.samples.length = 0;
    if (sorted[Math.floor(sorted.length * 0.75)] <= GOVERNOR.slowMs) return;
    if (g.dpr > 1) {
      g.dpr = Math.max(1, Math.round((g.dpr - GOVERNOR.step) * 4) / 4);
      setDpr(g.dpr);
      g.wait = GOVERNOR.settleFrames;
    } else if (!g.shed) {
      g.shed = true;
      onShed();
      g.wait = GOVERNOR.settleFrames * 2;
    }
  });
  return null;
}

type Props = { progress: MutableRefObject<number>; active: boolean; onReady?: () => void; callouts?: MutableRefObject<HTMLElement | null> };

export default function MachineStage({ progress, active, onReady, callouts }: Props) {
  const h = useMemo(() => createMachineHandle(), []);
  const mats = useMemo(() => makeMachineMaterials(Q.relief), []);
  const world = useRef<THREE.Group>(null);
  const dof = useRef<DofHandle>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const vig = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const grain = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bloom = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ca = useRef<any>(null);
  // the refs are stable, so the chain is built once for the life of the canvas
  // (and once more if the governor sheds its heavy parts)
  const [lite, setLite] = useState(false);
  const shed = useCallback(() => setLite(true), []);
  const post = useMemo(() => <PostChain tier={TIER} lite={lite} refs={{ dof, vig, grain, bloom, ca }} />, [lite]);
  // the canvas resolution the tier starts at: the screen's own, within the tier's range
  const startDpr = useMemo(() => (typeof window === "undefined" ? 1 : Math.min(Q.dpr[1], Math.max(Q.dpr[0], window.devicePixelRatio || 1))), []);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("ngdiag")) (window as unknown as Record<string, unknown>).__mh = h;
  }, [h]);
  // THE FRAME LOOP. Held until every program is compiled (Precompile), so no
  // frame ever waits on a link; then it runs regardless of `active` until the
  // scene has drawn its settled frames (Ready), so the warm-up and the post
  // chain's first compile happen at load even if the visitor has already
  // scrolled on; after that it follows `active`, and while active it draws on
  // demand: only when something it shows has changed (sceneWake.ts).
  const [compiled, setCompiled] = useState(false);
  const [settled, setSettled] = useState(false);
  const handleCompiled = useCallback(() => setCompiled(true), []);
  const handleReady = useCallback(() => {
    setSettled(true);
    onReady?.();
  }, [onReady]);
  // ON DEMAND once settled (sceneWake.ts): the first frame of each stretch on
  // screen is asked for here; after that the scene asks for its own while
  // anything in it moves, and the page wakes it when the scroll, the hero's
  // box or the pointer changes what it shows
  useEffect(() => {
    if (settled && active) wake();
  }, [settled, active]);
  useEffect(() => {
    // the pointer parallax and the hero's drag read the pointer; a release
    // lets the turned machine ease back to rest
    const on = () => wake();
    const kinds = ["pointermove", "pointerdown", "pointerup", "pointercancel"] as const;
    for (const k of kinds) window.addEventListener(k, on, { passive: true });
    return () => {
      for (const k of kinds) window.removeEventListener(k, on);
    };
  }, []);

  // THE TAPS. On the hero a tap on the closed cover lifts it (a drag is a
  // drag, not a tap). A tap on a housing goes to that stage's beat in the
  // journey; with the cover still on, the housing is behind it and the
  // cover takes the tap first.
  const openCover = useCallback(() => {
    if (HERO.mix < 0.5 || HERO.dragged || HERO.openT > 0.5) return;
    HERO.openT = 1;
    wake();
    window.dispatchEvent(new CustomEvent(HERO_OPEN_EVENT));
  }, []);
  const pointer = useMemo(
    () => ({
      onCover: openCover,
      onHousing: (i: number) => {
        if (HERO.dragged) return;
        if (HERO.mix > 0.5 && HERO.open < 0.5) {
          openCover();
          return;
        }
        scrollToY(journeyY(VESSEL_BEAT_P[i]));
      },
      onHover: (what: "cover" | "housing" | null, i?: number) => {
        const live = what === "housing" || (what === "cover" && HERO.mix > 0.5 && HERO.openT < 0.5);
        document.body.style.cursor = live ? "pointer" : "";
        // the journey's rail answers on this housing's disc (Journey.tsx)
        JOURNEY_HOVER.k = what === "housing" && typeof i === "number" ? i : -1;
      },
    }),
    [openCover],
  );
  return (
    <Canvas
      frameloop={!compiled ? "never" : !settled ? "always" : active ? "demand" : "never"}
      dpr={Q.dpr}
      shadows
      camera={{ position: [0, 44, 172], fov: 38, near: 4, far: 900 }}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      eventPrefix="client"
      onCreated={({ gl, scene }) => {
        // three reads every program's logs back the first time it draws with
        // it, a round trip to the GPU process for each of some fifty programs.
        // The logs are for whoever is building the scene: on in development
        // and under ?ngdiag, off for a visitor.
        gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).has("ngdiag");
        configureStudio(gl, scene, TIER !== "low");
      }}
      style={{ position: "absolute", inset: 0 }}
    >
      <Studio shadows={TIER !== "low"} reflect={Q.reflect} contact={TIER === "high"} soft={TIER === "high"} />
      <group ref={world} position={[0, 0, 0]}>
        <Machine mats={mats} handle={h} covered pointer={pointer} ground />
      </group>
      <Precompile h={h} mats={mats} size={TIER === "high" ? 1024 : 512} onDone={handleCompiled} />
      <Rig progress={progress} h={h} world={world} dof={dof} />
      <CalloutDriver progress={progress} host={callouts} />
      <PostDriver vig={vig} grain={grain} bloom={bloom} ca={ca} />
      <Ready onReady={handleReady} />
      <Waker />
      <Governor start={startDpr} onShed={shed} />
      {/* BUILT ONCE (2 Nov 2026). It used to be rebuilt on every re-render, on
          purpose: built once, the journey's vignette had come out darker (19
          Sep 2026). That was traced the same day to a mutated vector prop that
          re-keyed the aberration effect and reordered the chain (issue 75),
          fixed since, and the vignette is no longer in the default chain.
          Built once, a re-render of the stage (the journey's edges flip
          `active`) cannot rebuild the chain's passes mid-scroll. The long
          frame going into the footer (issue 76) is not this: it measures the
          same with the chain built once (C4-main/_ngscrollc.mjs). */}
      {post}
    </Canvas>
  );
}
