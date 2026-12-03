"use client";

/**
 * THE LENS: one chain for the page and for the stills cut from the same
 * scene, so a still never looks like a different camera.
 *
 * Order matters: occlusion first so the lens and the bloom see a grounded
 * image; depth of field on the discussed part; bloom off the brightest metal
 * speculars and the glowing core only; a trace of chromatic aberration at the
 * frame edge; the vignette and the grain of a photograph. On the hero the page
 * is white, so the vignette, the grain and the bloom are driven to nothing
 * there (MachineStage's PostDriver); the stills keep them.
 *
 * PARKED UNTIL IT HAS BEEN LOOKED AT (issue 75, 19 Sep 2026). None of it had
 * ever reached the screen. postprocessing 6.39.2 failed the multisample
 * resolve of one of its two buffers on every frame (a 32-bit depth store
 * blitted into a 24-bit one, which WebGL refuses, and the refused blit carries
 * the colour too), so the pass written into that buffer was thrown away. Every
 * effect here fed that pass, had been merged into it, or had been zeroed (the
 * aberration, below). The look that was signed off is the plain render. So
 * that is what the page draws: the scene through the composer's multisampled
 * half-float buffer, copied to the screen, pixel for pixel what it showed
 * before (C4-main/_ngpair.mjs), with none of the passes that never showed
 * still being paid for.
 *
 * The chain itself is mended (postprocessing 6.39.5 gives each buffer its own
 * depth texture) and every part is behind `?nglens=`: `all`, or any of
 * `ao,dof,bloom,ca,vig,grain`. As written it is a heavy look (the depth of
 * field softens the housing labels, the grain sits on the white bowls), so it
 * wants tuning by eye before any of it becomes the default.
 *
 * THE STUDIO PHOTOGRAPH (2 Nov 2026). Caleb asked for the most realistic
 * picture the scene can give. The parts of the lens that a product
 * photograph actually has are now the default; the parts that are a film's
 * (the grain, the aberration, the vignette over a set the copy is measured
 * against, a focus that softens the labels) stay behind `?nglens=`:
 * - occlusion, so a head sits on its bowl and the frame stands on the floor
 *   instead of floating over them (full resolution on the high tier, half on
 *   the medium);
 * - TONE MAPPING, last, on every tier. A mounted composer turns the renderer's
 *   tone mapping off and three never tone maps into a target, so until now
 *   the medium and high tiers clipped every highlight flat to white (the
 *   cover's lid, the gauge glass) while the low tier ran Neutral (issue 77).
 *   Neutral, the Khronos curve made for product shots, keeps a base colour
 *   where it was and rolls the highlights off like film. The set's stops are
 *   fed pre-compensated (Studio.tsx), so the grey behind the copy is the grey
 *   it was measured on.
 * A faint bloom off the speculars was tried for the high tier and stays behind
 * `?nglens=bloom`. With the frame tone mapped, only a few glints on the brass
 * and the gauge glass pass white, and at any threshold from 1.05 to 2 the
 * bloom changed nothing a viewer could see in a still cut at 2x
 * (C4-main/_ngvariant.mjs). It is not worth a blur chain at full resolution.
 * `?nglens=none` draws the plain render, for comparison.
 */
import * as THREE from "three";
import { Bloom, ChromaticAberration, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useMemo, type JSX, type MutableRefObject } from "react";
import type { Tier } from "@/components/blueprint/quality";
import { QUALITY } from "@/components/blueprint/quality";

export const CA_OFFSET = new THREE.Vector2(0.0005, 0.0003);
export const VIGNETTE_DARKNESS = 0.4;
export const GRAIN_OPACITY = 0.14;
/** the bloom, when asked for (high tier only): light past white, and only a little */
export const BLOOM_INTENSITY = 0.18;
export const BLOOM_THRESHOLD = 1.05;

const PARTS = ["ao", "dof", "bloom", "ca", "vig", "grain"] as const;
type LensPart = (typeof PARTS)[number];
/** the studio photograph: what the page draws when nobody asks for anything else */
const DEFAULT_LENS: LensPart[] = ["ao"];

/** which parts of the lens are on: `all`, `none`, or a list such as `ao,vig`;
 *  the studio photograph by default. Read from `?nglens=` unless the caller says. */
function lensParts(value?: string | null): Set<LensPart> {
  const raw = value !== undefined ? value : typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("nglens");
  if (!raw) return new Set(DEFAULT_LENS);
  if (raw === "none") return new Set();
  if (raw === "all") return new Set(PARTS);
  return new Set(raw.split(",").filter((p): p is LensPart => (PARTS as readonly string[]).includes(p)));
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Refs = {
  dof?: MutableRefObject<any>;
  vig?: MutableRefObject<any>;
  grain?: MutableRefObject<any>;
  bloom?: MutableRefObject<any>;
  ca?: MutableRefObject<any>;
};

export function PostChain({ tier, refs = {}, focus = [0, 34, 0], lens, lite = false }: { tier: Tier; refs?: Refs; focus?: [number, number, number]; lens?: string | null; lite?: boolean }) {
  const Q = QUALITY[tier];
  const on = useMemo(() => lensParts(lens), [lens]);
  if (!Q.ao) return null;
  // `lite`: the frame governor (MachineStage) found the device still slow at a
  // 1x canvas, so the occlusion goes to half resolution (and a bloom asked for goes)
  const high = tier === "high" && !lite;
  const chain = [
    // the creases a photograph has where parts meet: radius in centimetres,
    // the machine's own units, so it reaches across a head-to-bowl joint and
    // the frame's foot on the floor and no further
    on.has("ao") ? <N8AO key="ao" aoRadius={7} intensity={2.2} distanceFalloff={1.1} halfRes={Q.aoHalfRes || lite} depthAwareUpsampling quality={high ? "high" : lite ? "low" : "medium"} /> : null,
    on.has("dof") && Q.dof ? <DepthOfField key="dof" ref={refs.dof as any} target={focus} worldFocusRange={30} bokehScale={1.6} /> : null,
    // only past white: the frame is linear here (the tone mapper is last)
    on.has("bloom") && high ? <Bloom key="bloom" ref={refs.bloom as any} intensity={BLOOM_INTENSITY} luminanceThreshold={BLOOM_THRESHOLD} luminanceSmoothing={0.12} mipmapBlur radius={0.62} /> : null,
    // a copy, never the constant: the effect keeps the vector it is given as its
    // uniform, and PostDriver scales that one every frame. Given the constant, the
    // hero's first frame zeroed it for good; the changed value then re-keyed the
    // effect on the next render, which rebuilt it at the END of the chain and so
    // merged the vignette and the grain into the pass in front of it (issue 75)
    on.has("ca") && Q.lens ? <ChromaticAberration key="ca" ref={refs.ca as any} offset={CA_OFFSET.clone()} radialModulation modulationOffset={0.35} /> : null,
    // the curve the low tier already gets from the renderer, so every device
    // shows the same picture
    <ToneMapping key="tone" mode={ToneMappingMode.NEUTRAL} />,
    on.has("vig") ? <Vignette key="vig" ref={refs.vig as any} eskil={false} offset={0.3} darkness={VIGNETTE_DARKNESS} /> : null,
    on.has("grain") ? <Noise key="grain" ref={refs.grain as any} premultiply opacity={GRAIN_OPACITY} /> : null,
  ].filter((e): e is JSX.Element => e !== null);
  return (
    <EffectComposer multisampling={tier === "low" ? 0 : 4} enableNormalPass={false}>
      {chain}
    </EffectComposer>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
