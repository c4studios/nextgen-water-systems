"use client";

/**
 * THE STUDIO: a product-photography set, not a void.
 *
 * Behind the machine, a seamless neutral-grey backdrop lit by a pool of light
 * that falls away to the edges of the frame. It is painted in screen space, so
 * no horizon or sweep edge ever swings through the shot as the camera moves; on
 * the hero it goes to the white page and the pool follows the cover.
 *
 * Under the machine, a floor that is only there in what it does: the key
 * light's soft cast shadow (contact-hardening on the high tier, sharp where the
 * frame meets the floor and opening out with distance), a tight contact shadow
 * right under the feet, and on the high tier a faint blurred reflection that
 * fades out before it could show an edge.
 *
 * The lighting is a photographer's: a big soft key high front-left that casts,
 * a dim fill from the right, two hard rims from behind so every housing, pipe
 * and edge separates from the backdrop, and an environment of softboxes and
 * tall strip lights (with dark gaps between them) for the plastics, the powder
 * coat, the brass, the copper and the gauge glass to reflect. Satin plastic
 * only shows its shape in a reflection, so the strips are wide.
 */
import * as THREE from "three";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, MeshReflectorMaterial } from "@react-three/drei";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { FLOOR_Y } from "./dims";
import { PcssShadows } from "./pcss";
import { HERO, STAGE_RIDE } from "@/components/blueprint/heroState";

/* area lights need their lookup tables once per page */
let areaReady = false;
function initAreaLights() {
  if (areaReady || typeof window === "undefined") return;
  RectAreaLightUniformsLib.init();
  areaReady = true;
}

/** the clear colour: the mid-tone of the set */
export const STUDIO_BG = "#a3a3a1";
/** the environment between the softboxes: a dim grey room (linear), not a void */
const ENV_ROOM = new THREE.Color(0.1, 0.1, 0.1);

/* The set's three stops, centre of the pool to the frame edge, as LINEAR
   values straight into the frame buffer (the tone mapper runs after). A
   THREE.Color built from a hex is already linear; converting it again is what
   once turned this set a cold slate. The journey's set is neutral and a little
   darker than the page; the hero's is HDR white, so after the tone mapper's
   shoulder it still lands on the page's own white.

   EVERY TIER IS TONE MAPPED NOW (Neutral, PostChain.tsx), so both are fed
   for that curve. Below its shoulder Neutral takes a flat 0.04 off any colour
   whose darkest channel is over 0.08, so each journey stop is the colour it
   should DISPLAY plus that 0.04: the grey behind the copy is the grey the copy
   was measured on (#c6c6c4 in the pool to #7d7d7c at the corners). And the
   curve only reaches the page's white (254.5 of 255 and up) past an input of
   about 13.4, so the hero's set is a flat 16. The old 12 / 4.2 / 1.6 ramp only
   ever showed as white because the medium and high tiers clipped; on the low
   tier it came out 249 to 254 at the edges (issue 77). */
const NEUTRAL_TOE = 0.04;
const display = (h: string) => new THREE.Color(h).addScalar(NEUTRAL_TOE);
const SET = [display("#c8c8c6"), display("#a3a3a1"), display("#6f6f6e")];
const HERO_WHITE = 16;
const HERO_SET = [0, 1, 2].map(() => new THREE.Color(HERO_WHITE, HERO_WHITE, HERO_WHITE));

function Backdrop() {
  const height = useThree((st) => st.size.height);
  const width = useThree((st) => st.size.width);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    // one triangle covering the whole frame
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: true,
        uniforms: {
          uCenter: { value: new THREE.Vector2(0.5, 0.56) },
          uRadii: { value: new THREE.Vector2(0.78, 0.98) },
          uA: { value: SET[0].clone() },
          uB: { value: SET[1].clone() },
          uC: { value: SET[2].clone() },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
        fragmentShader: `
          varying vec2 vUv;
          uniform vec2 uCenter;
          uniform vec2 uRadii;
          uniform vec3 uA;
          uniform vec3 uB;
          uniform vec3 uC;
          void main(){
            vec2 q = vec2((vUv.x - uCenter.x) / uRadii.x, (vUv.y - uCenter.y) / uRadii.y);
            float d = clamp(length(q), 0.0, 1.0);
            vec3 col = d < 0.5 ? mix(uA, uB, smoothstep(0.0, 0.5, d)) : mix(uB, uC, smoothstep(0.5, 1.0, d));
            // a whisper of grain so the gradient never bands
            float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
            col += (n - 0.5) * 0.004;
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useFrame(() => {
    const m = HERO.mix;
    const u = mat.uniforms;
    (u.uA.value as THREE.Color).copy(SET[0]).lerp(HERO_SET[0], m);
    (u.uB.value as THREE.Color).copy(SET[1]).lerp(HERO_SET[1], m);
    (u.uC.value as THREE.Color).copy(SET[2]).lerp(HERO_SET[2], m);
    // the pool rides down with the picture while the journey is coming up (MachineStage)
    const ride = height > 0 ? STAGE_RIDE.px / height : 0;
    // the pool of light goes with the picture when it steps aside for the copy column
    const sideways = width > 0 ? STAGE_RIDE.side / width : 0;
    (u.uCenter.value as THREE.Vector2).set(0.5 + (HERO.cx - 0.5) * m + sideways, 0.56 + (1 - HERO.cy - 0.56) * m - ride);
    (u.uRadii.value as THREE.Vector2).set(0.78 - 0.1 * m, 0.98 - 0.1 * m);
  });
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={-1000} />;
}

/** alpha for the reflective floor: solid under the machine, gone well before the frame edge */
function makeFloorFade(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  if (!g) return null;
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  r.addColorStop(0, "#ffffff");
  r.addColorStop(0.3, "#9a9a9a");
  r.addColorStop(1, "#000000");
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

/**
 * THE CONTACT SHADOW, WIPED EACH FRAME.
 *
 * drei's ContactShadows draws the scene's depth from under the floor into its
 * own target every frame and never clears it: it leaves that to the renderer's
 * autoClear. The post chain's composer switches autoClear off for good, so the
 * target kept every position anything had ever passed through within reach of
 * the floor. Nothing moves down there except at servicing, when the bowls are
 * set down and picked up again, and that left three ring marks on the floor
 * under the reassembled machine for the rest of the visit (19 Sep 2026).
 * autoClear goes on for the contact pass and back to what it was after it;
 * frame callbacks run in the order their components mount, so the two hooks
 * bracket the pass. The wipe has to be to nothing: the canvas is opaque, so
 * its clear alpha is 1, and a target wiped with that comes back as a solid
 * sheet of the set's grey laid over the floor. Clear alpha goes to 0 for the
 * pass as well.
 */
function FrameHook({ run }: { run: (gl: THREE.WebGLRenderer) => void }) {
  useFrame(({ gl }) => run(gl));
  return null;
}
function ClearedContactShadows(props: React.ComponentProps<typeof ContactShadows>) {
  const was = useRef({ auto: true, alpha: 1 });
  return (
    <>
      <FrameHook
        run={(gl) => {
          was.current.auto = gl.autoClear;
          was.current.alpha = gl.getClearAlpha();
          gl.autoClear = true;
          gl.setClearAlpha(0);
        }}
      />
      <ContactShadows {...props} />
      <FrameHook
        run={(gl) => {
          gl.autoClear = was.current.auto;
          gl.setClearAlpha(was.current.alpha);
        }}
      />
    </>
  );
}

/** the floor reflection's blur, one array for the life of the page: drei's
 *  reflector builds its four render targets in a memo keyed on this prop, so
 *  a literal here gave every re-render of the studio a new set and never freed
 *  the old one (C4-main/_ngallocst.mjs, 2 Nov 2026) */
const FLOOR_BLUR: [number, number] = [420, 160];

/** THE SET THE ENVIRONMENT IS DRAWN FROM, as one element made once. drei's
 *  Environment draws its cube again whenever its children change identity, and
 *  JSX written inline is a new element on every render. So every re-render of
 *  the stage (an answer tapped in the hero, each edge of the journey) drew the
 *  cube again at 512, and the next standard material drawn converted it again
 *  (PMREM). During the sliced start-up that conversion landed inside a clipped
 *  batch and built a program for no clipping planes (review, 3 Dec 2026:
 *  precompile.ts). Nothing in the set depends on state, so it is drawn at
 *  mount and after a restored context, and at no other time. */
const ENV_SET = (
  <>
    {/* THE ROOM. Between the softboxes the environment used to be black,
        so the metals mirrored a void the picture does not have: the set
        the visitor sees is a light grey sweep. A dim grey room behind the
        lights gives every reflection something of the studio in it, and
        the copper and the stainless read as standing in it. */}
    <mesh scale={600}>
      <sphereGeometry args={[1, 32, 16]} />
      <meshBasicMaterial color={ENV_ROOM} side={THREE.BackSide} toneMapped={false} />
    </mesh>
    {/* the overhead softbox: the broad sheen on the lid, the plate and the heads */}
    <Lightformer form="rect" position={[0, 170, 30]} rotation-x={-Math.PI / 2} scale={[200, 120, 1]} intensity={1.1} color="#fbf8f2" />
    {/* the key softbox, front-left */}
    <Lightformer form="rect" position={[-120, 70, 160]} target={[0, 35, 0]} scale={[64, 190, 1]} intensity={4.6} color="#fdfbf7" />
    {/* a big, dim wash behind the camera, so the flat faces carry a gradient and not a flat grey */}
    <Lightformer form="rect" position={[40, 110, 240]} target={[0, 30, 0]} scale={[260, 110, 1]} intensity={0.55} color="#f7f7f5" />
    {/* a narrow, bright strip in front, high: a line of light along every bend of the cover */}
    <Lightformer form="rect" position={[0, 150, 170]} target={[0, 40, 0]} scale={[220, 7, 1]} intensity={6} color="#ffffff" />
    {/* the fill card, right */}
    <Lightformer form="rect" position={[170, 40, 70]} target={[0, 35, 0]} scale={[90, 140, 1]} intensity={0.7} color="#eef1f4" />
    {/* two tall strips behind, left and right: the long highlights down the bowls */}
    <Lightformer form="rect" position={[-160, 50, -110]} target={[0, 40, 0]} scale={[34, 220, 1]} intensity={4.5} color="#ffffff" />
    <Lightformer form="rect" position={[160, 50, -110]} target={[0, 40, 0]} scale={[34, 220, 1]} intensity={3.8} color="#ffffff" />
    {/* a low strip on the left, for a second, lower highlight on the curves */}
    <Lightformer form="rect" position={[-170, 10, 20]} target={[0, 30, 0]} scale={[16, 120, 1]} intensity={1.6} color="#ffffff" />
    {/* the floor bounce, dim */}
    <Lightformer form="rect" position={[0, -70, 60]} rotation-x={Math.PI / 2} scale={[180, 100, 1]} intensity={0.2} color="#cfcfcd" />
  </>
);

/** how many times a lost context has come back. The environment is drawn
 *  once, at mount, into a render target, and a restored context has nothing
 *  in it: the cover and the metals came back flat grey on every build (C4-main
 *  /_ngctx.mjs, 2 Nov 2026). Keyed on this, the environment is drawn again. */
function useContextRestores() {
  const gl = useThree((st) => st.gl);
  const invalidate = useThree((st) => st.invalidate);
  const [restores, setRestores] = useState(0);
  useEffect(() => {
    const el = gl.domElement;
    const restored = () => setRestores((n) => n + 1);
    el.addEventListener("webglcontextrestored", restored);
    return () => el.removeEventListener("webglcontextrestored", restored);
  }, [gl]);
  // the scene draws on demand: the redrawn environment needs a frame to show in
  useEffect(() => {
    if (restores > 0) invalidate();
  }, [restores, invalidate]);
  return restores;
}

export function Studio({ shadows = true, reflect = true, contact = true, soft = false }: { shadows?: boolean; reflect?: boolean; contact?: boolean; soft?: boolean }) {
  const fade = useMemo(() => makeFloorFade(), []);
  const restores = useContextRestores();
  useMemo(() => initAreaLights(), []);
  return (
    <>
      {/* contact-hardening shadows: soft where the caster stands off the floor */}
      {soft && shadows && <PcssShadows size={14} samples={16} focus={0.35} />}
      <Backdrop />
      <ambientLight intensity={0.04} />
      {/* THE SOFTBOXES as real area lights: a flat face lit by one falls off
          across its width the way a photographed panel does, and a cylinder
          carries the box as a tall soft highlight. A directional light gives
          neither, which is most of what made the set read as a render. */}
      {/* THE KEY SOFTBOX IS CLOSE (2 Nov 2026). Hung far off, a box this
          size lit the cover's front almost evenly corner to corner, and an
          evenly lit flat panel is the surest sign of a render. Brought in to
          about 1.3 m and round to the left, it falls off across the face the
          way a photographed panel does, brightest on the left fold and darker
          toward the right edge, and it rakes the lettering's relief. */}
      {/* about 25 degrees off the front, not 45: from (-74, 78, 74) the box
          lit the left side panel more steeply than the front, so side and
          front came out the same grey and the cover read as a flat card. From
          here the front is the lit face and the side turns a step away */}
      <rectAreaLight position={[-48, 84, 112]} width={52} height={130} intensity={5.6} color="#fffaf3" onUpdate={(l) => l.lookAt(0, 36, 0)} />
      <rectAreaLight position={[10, 150, 70]} width={130} height={50} intensity={1.5} color="#fbfaf7" onUpdate={(l) => l.lookAt(0, 30, 0)} />
      {/* the key: high, front-left, the one that casts; its frustum hugs the
          machine so each shadow texel is fine. Dimmer than it was: a
          directional light lights a flat face evenly, so it is kept for its
          shadow and the softbox above does the modelling */}
      <directionalLight
        position={[-90, 170, 150]}
        intensity={1.25}
        color="#fffaf3"
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.08}
        shadow-camera-near={120}
        shadow-camera-far={420}
        shadow-camera-left={-62}
        shadow-camera-right={62}
        shadow-camera-top={70}
        shadow-camera-bottom={-52}
      />
      {/* the fill, dim and a touch cool, from the right */}
      <directionalLight position={[150, 60, 80]} intensity={0.34} color="#eef1f4" />
      {/* the rims, from behind and above: a bright edge down every housing,
          along the frame tubes and the copper */}
      <directionalLight position={[110, 120, -170]} intensity={2.6} color="#ffffff" />
      <directionalLight position={[-150, 90, -120]} intensity={1.7} color="#f4f6f8" />
      <Environment key={restores} resolution={512} frames={1} environmentIntensity={1}>
        {ENV_SET}
      </Environment>

      {/* the key light's cast shadow */}
      <mesh receiveShadow rotation-x={-Math.PI / 2} position={[0, FLOOR_Y - 0.02, 10]}>
        <planeGeometry args={[520, 380]} />
        <shadowMaterial color="#0c0d0e" transparent opacity={0.34} />
      </mesh>
      {/* the tight contact shadow right under the feet and the bowls */}
      {contact && <ClearedContactShadows position={[0, FLOOR_Y + 0.05, 3]} scale={130} resolution={1024} far={9} blur={1.6} opacity={0.62} color="#0b0c0d" frames={Infinity} />}
      {/* a faint blurred reflection, faded out long before any edge could show */}
      {reflect && fade && (
        <mesh rotation-x={-Math.PI / 2} position={[0, FLOOR_Y + 0.01, 8]} renderOrder={-5}>
          <planeGeometry args={[220, 150]} />
          <MeshReflectorMaterial
            color="#8a8a89"
            blur={FLOOR_BLUR}
            resolution={1024}
            mixBlur={1}
            mixStrength={0.6}
            mixContrast={1}
            depthScale={1.1}
            minDepthThreshold={0.7}
            maxDepthThreshold={1.3}
            roughness={1}
            metalness={0}
            mirror={0}
            transparent
            opacity={0.32}
            alphaMap={fade}
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
}

/** the renderer settings the studio relies on */
export function configureStudio(gl: THREE.WebGLRenderer, scene: THREE.Scene, shadows = true) {
  gl.toneMapping = THREE.NeutralToneMapping;
  gl.toneMappingExposure = 1;
  gl.setClearColor(STUDIO_BG, 1);
  gl.localClippingEnabled = true;
  gl.shadowMap.enabled = shadows;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.fog = new THREE.Fog(STUDIO_BG, 360, 820);
}
