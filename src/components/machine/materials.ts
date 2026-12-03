/**
 * WHAT THE MACHINE IS MADE OF.
 *
 * One material per real material, matched to the installed unit photographed
 * uncovered (Peddey Plumbing & Gas, 2026): the housings are moulded light-grey
 * polypropylene with a satin sheen, the heads black polypropylene a little
 * glossier, the frame and plate black powder coat with a soft broad sheen, the
 * cover the concept's grey powder coat, the unions brass, the gauges stainless
 * with a glass lens, the runs copper. Nothing here is chrome.
 *
 * Relief comes from canvas-generated maps (surfaces.ts, media.ts), so the
 * scene still starts with no texture fetch. The cartridge media are drawn in
 * idle time and swapped into their stand-ins (media.ts).
 */
import * as THREE from "three";
import { heightToNormal, makeOrangePeel } from "@/components/blueprint/surfaces";
import { drawMedia, applyMedia, standIn, type MediaKind, type MediaSet } from "./media";
import { wake } from "./sceneWake";

export type MachineMaterials = ReturnType<typeof makeMachineMaterials>;

/** a hexagonal mesh, printed dark over a light ground: the stage 2 wrap */
function makeHexMesh(): { map: THREE.CanvasTexture } | null {
  if (typeof document === "undefined") return null;
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = S;
  cv.height = S;
  const g = cv.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#3f4144";
  g.fillRect(0, 0, S, S);
  g.strokeStyle = "#8a8d91";
  g.lineWidth = 3;
  const R = 12;
  const h = Math.sqrt(3) * R;
  for (let row = -1; row < S / h + 1; row++) {
    for (let col = -1; col < S / (1.5 * R) + 1; col++) {
      const cx = col * 1.5 * R;
      const cy = row * h + (col % 2 ? h / 2 : 0);
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = cx + R * Math.cos(a);
        const py = cy + R * Math.sin(a);
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
    }
  }
  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map };
}

/** the housing moulding: faint flow lines around the bowl, the two parting
 *  lines where the mould halves meet, and a little waviness. Varies around the
 *  bowl only, so it reads the same at every height. */
function makeMoulding(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 1024;
  const H = 16;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ph = Array.from({ length: 4 }, () => rnd() * Math.PI * 2);
  const raw = new Float32Array(W).map(() => rnd());
  const fine = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let k = -3; k <= 3; k++) acc += raw[(x + k + W) % W];
    fine[x] = acc / 7;
  }
  const img = g.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const u = x / W;
    const ridge = (c: number) => 0.22 * Math.exp(-Math.pow(((u - c) * W) / 1.6, 2));
    let h = 0.5 + 0.03 * Math.sin(2 * Math.PI * 3 * u + ph[0]) + 0.018 * Math.sin(2 * Math.PI * 9 * u + ph[1]) + 0.05 * (fine[x] - 0.5) + ridge(0.25) + ridge(0.75);
    h = Math.max(0, Math.min(1, h));
    for (let y = 0; y < H; y++) {
      const o = (y * W + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(h * 255);
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = heightToNormal(cv, 2.0);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** the satin of a moulded part is never even: broad soft patches a shade
 *  glossier or duller, and faint flow streaks along the draw */
function makeSatin(seed = 9, base = 0.5, amp = 0.12, streaks = 90): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 512;
  const H = 512;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return null;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const v0 = Math.round(base * 255);
  g.fillStyle = `rgb(${v0},${v0},${v0})`;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 30 + rnd() * 110;
    const up = rnd() < 0.5;
    const a = (0.08 + rnd() * 0.22) * (amp / 0.12);
    for (const [dx, dy] of [[0, 0], [W, 0], [-W, 0], [0, H], [0, -H]]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, up ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`);
      gr.addColorStop(1, up ? "rgba(255,255,255,0)" : "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
  // streaks along v (the lathe's profile direction); none on a sprayed sheet,
  // where they read as brushing
  for (let i = 0; i < streaks; i++) {
    const x = rnd() * W;
    g.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${(0.03 + rnd() * 0.05).toFixed(3)})`;
    g.fillRect(x, 0, 1 + rnd() * 3, H);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** a fine moulded speckle, for the black heads */
function makeSpeckle(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  const img = g.createImageData(S, S);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < S * S; i++) {
    const v = 116 + rnd() * 24;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = heightToNormal(cv, 0.7);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  return t;
}

/** drawn copper: faint streaks along the pipe in the roughness */
function makeDrawnStreaks(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 8;
  const H = 512;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return null;
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < H; y++) {
    const v = Math.round(190 + (rnd() - 0.5) * 60 + 26 * Math.sin(y * 0.09));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, W, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function makeMachineMaterials(relief = 1) {
  const peel = makeOrangePeel();
  const peelFrame = peel ? peel.clone() : null;
  if (peelFrame) {
    peelFrame.wrapS = peelFrame.wrapT = THREE.RepeatWrapping;
    peelFrame.repeat.set(6, 6);
    peelFrame.needsUpdate = true;
  }
  // the cover's shell carries its UVs in centimetres
  const peelCover = peel ? peel.clone() : null;
  if (peelCover) {
    peelCover.wrapS = peelCover.wrapT = THREE.RepeatWrapping;
    peelCover.repeat.set(0.4, 0.4);
    peelCover.needsUpdate = true;
  }
  const hex = makeHexMesh();
  const moulding = makeMoulding();
  const satin = makeSatin(9, 0.37, 0.1);
  const satinHead = makeSatin(21, 0.36, 0.1);
  // the cover's: a roughness of about 0.56 (the old flat value) with patches
  // of a tenth either way; read as roughness map x 1.1
  const satinCover = makeSatin(33, 0.51, 0.09, 0);
  if (satinCover) satinCover.repeat.set(1 / 80, 1 / 80);
  const speckle = makeSpeckle();
  const streaks = makeDrawnStreaks();

  /* the cartridge media start as stand-ins and are drawn in idle time; the
     repeats keep a grain or a fibre the same size on every radius */
  const media = {
    fibreCoarse: standIn(2, 3),
    fibreMid: standIn(2, 3),
    fibreFine: standIn(2, 4),
    kdf: standIn(2, 3),
    gac: standIn(2, 4),
    beads: standIn(2, 3),
  } satisfies Record<MediaKind, MediaSet>;
  const bed = (set: MediaSet, over: Partial<THREE.MeshStandardMaterialParameters>) =>
    new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: set.map,
      normalMap: set.normalMap,
      roughnessMap: set.roughnessMap,
      roughness: 1,
      metalness: 0,
      normalScale: new THREE.Vector2(1 * relief, 1 * relief),
      side: THREE.DoubleSide,
      ...over,
    });

  const powder = (color: string, rough: number, map: THREE.Texture | null, clearcoat = 0.16, coatRough = 0.5) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: rough,
      metalness: 0,
      clearcoat,
      clearcoatRoughness: coatRough,
      normalMap: map ?? undefined,
      normalScale: new THREE.Vector2(0.45 * relief, 0.45 * relief),
    });

  return {
    media,
    /** the housing bowls: light-grey polypropylene with a satin sheen; one per
     *  housing so each can carry its own highlight */
    bowl: [0, 1, 2].map(
      () =>
        new THREE.MeshPhysicalMaterial({
          color: "#a7abaf",
          roughness: 1,
          roughnessMap: satin ?? undefined,
          metalness: 0,
          // moulded polypropylene has a skin: under strip lights a housing
          // carries each strip as a long soft bar down its length. At a coat
          // of 0.08 the bars barely showed and the bowls read as evenly lit
          // grey tubes. At 0.3 with 1.6 of the studio they went white and
          // stopped being the grey housings they are (both tried 3 Dec 2026).
          clearcoat: 0.17,
          clearcoatRoughness: 0.26,
          envMapIntensity: 1.15,
          normalMap: moulding ?? undefined,
          normalScale: new THREE.Vector2(0.4 * relief, 0.4 * relief),
          side: THREE.DoubleSide,
        }),
    ),
    /** the grip collar and threads, the bowl's own grey */
    collar: new THREE.MeshPhysicalMaterial({ color: "#a2a6aa", roughness: 0.52, clearcoat: 0.1, clearcoatRoughness: 0.5 }),
    /** the bowl wall where the section cuts it */
    wallCut: new THREE.MeshStandardMaterial({ color: "#8e9296", roughness: 0.82, metalness: 0, side: THREE.DoubleSide }),
    /* THE BLACKS (3 Dec 2026). A black part is not black paint on the screen:
       black polypropylene and black powder coat send back three or four per
       cent of the light that lands on them, and that little is what a
       photograph shows as the turn of a tube and the flat of a plate. These
       were #0e0f11 to #141517, about half of one per cent, a tenth of the real
       thing, so under any light the heads, the frame and the plate came out as
       one flat silhouette with no form in it. They are now a real black, with
       a tighter coat on top that carries the softboxes as soft bars down the
       heads and a line along every tube's rounded edge. Each reflects the
       studio at its own strength (ownEnv below).
       The heads take 1.6. At 2.6 the coat sent back the whole grey room as
       well as the softboxes, and at the stage close-ups the heads read as
       gunmetal: mean luma 76 to 91 of 255 across a head, against 42 to 58
       before this pass. At 1.6 they measure 61 to 76 and read as black with
       a sheen; the tighter coat (0.22) keeps the bars. */
    head: new THREE.MeshPhysicalMaterial({
      color: "#1b1c1f",
      roughness: 1,
      roughnessMap: satinHead ?? undefined,
      metalness: 0,
      clearcoat: 0.7,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.6,
      normalMap: speckle ?? undefined,
      normalScale: new THREE.Vector2(0.22 * relief, 0.22 * relief),
    }),
    frame: (() => {
      // 3.2 here gave the tubes form but turned a post's lit side mid grey
      // (the "out" beat, 3 Dec): at 2.3 the side stays a black with a sheen
      const m = powder("#1d1e21", 0.44, peelFrame, 0.34, 0.3);
      m.envMapIntensity = 2.1;
      return m;
    })(),
    // the plate is flat, and from above its front edge mirrors the key softbox
    // whole: it takes less of the studio than the tubes, or that edge turns
    // into a pale grey strip (luma 145 of 255 at 2.2, measured on "out")
    plate: (() => {
      const m = powder("#1c1d20", 0.4, peelFrame, 0.28, 0.34);
      m.envMapIntensity = 1.4;
      return m;
    })(),
    cover: (() => {
      // the concept's finish: a soft satin, not a gloss
      const m = powder("#a1a3a5", 0.56, peelCover, 0.14);
      m.clearcoatRoughness = 0.42;
      m.envMapIntensity = 1.2;
      m.normalScale.set(0.3 * relief, 0.3 * relief);
      // a powder-coated sheet is never one even sheen: broad soft patches a
      // shade glossier or duller, as on the moulded bowls. Its UVs are in
      // centimetres, so the satin repeats about every 80 cm, once across the face
      if (satinCover) {
        m.roughnessMap = satinCover;
        m.roughness = 1.1;
      }
      return m;
    })(),
    /** the cover seen from inside: the same sheet, turned away from the light */
    coverInside: new THREE.MeshStandardMaterial({ color: "#86888a", roughness: 0.72, metalness: 0, side: THREE.BackSide }),
    /** the raised lettering: the same dark semi-matte as the concept, on real relief */
    letterFace: new THREE.MeshPhysicalMaterial({ color: "#222426", roughness: 0.4, metalness: 0.05, clearcoat: 0.45, clearcoatRoughness: 0.25 }),
    /* THE METALS (2 Nov 2026). A metal's colour is its reflectance at normal
       incidence, and that is a measured quantity: copper about (0.95, 0.64,
       0.54) linear, brass (0.91, 0.78, 0.42), polished stainless or chrome
       about 0.55 to 0.6. The old values were picked as paint (copper #c98459
       is 0.58, 0.23, 0.10 linear, a reflectance no metal has), which is why
       the runs read as orange plastic: a dark saturated metal reflects the
       studio as a muddy brown and never throws the pale highlight a pipe
       does. These are the measured values darkened toward an installed
       unit's, as copper and brass tarnish (copper here is about 0.80, 0.42,
       0.28), and the colour now comes from what they reflect. */
    brass: new THREE.MeshPhysicalMaterial({ color: "#e7ce95", roughness: 0.3, metalness: 1, envMapIntensity: 1.25 }),
    brassDull: new THREE.MeshPhysicalMaterial({ color: "#ceb782", roughness: 0.46, metalness: 1 }),
    copper: new THREE.MeshPhysicalMaterial({ color: "#e7ad90", roughness: 0.28, roughnessMap: streaks ?? undefined, metalness: 1, envMapIntensity: 1.3 }),
    stainless: new THREE.MeshPhysicalMaterial({ color: "#c9cbcd", roughness: 0.12, metalness: 1, envMapIntensity: 1.35 }),
    steelDark: new THREE.MeshPhysicalMaterial({ color: "#9a9c9e", roughness: 0.4, metalness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      depthWrite: false,
    }),
    dial: new THREE.MeshStandardMaterial({ color: "#f6f6f4", roughness: 0.7, metalness: 0 }),
    needle: new THREE.MeshStandardMaterial({ color: "#c8281e", roughness: 0.45, metalness: 0.1 }),
    red: new THREE.MeshPhysicalMaterial({ color: "#c9261c", roughness: 0.38, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
    bolt: new THREE.MeshPhysicalMaterial({ color: "#2a2b2d", roughness: 0.42, metalness: 0.9 }),
    screw: new THREE.MeshPhysicalMaterial({ color: "#c9cbcd", roughness: 0.26, metalness: 1 }),
    valveBlue: new THREE.MeshPhysicalMaterial({ color: "#1f5fb0", roughness: 0.42, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
    /** the sediment cartridge's three grades of spun fibre, coarse outside */
    cartWhite: bed(media.fibreCoarse, { roughness: 1 }),
    cartMid: bed(media.fibreMid, { roughness: 1 }),
    cartFine: bed(media.fibreFine, { roughness: 1 }),
    /** the moulded end caps: plain white-grey polypropylene */
    capPlain: new THREE.MeshPhysicalMaterial({ color: "#e4e4e1", roughness: 0.46, clearcoat: 0.15, clearcoatRoughness: 0.4 }),
    capBlue: new THREE.MeshPhysicalMaterial({ color: "#2c48c9", roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
    /** stage 2: a hex mesh over the media, then the beds inside */
    mesh2: new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.7,
      map: hex?.map ?? undefined,
      side: THREE.DoubleSide,
    }),
    kdf: bed(media.kdf, { metalness: 0.7 }),
    gac: bed(media.gac, {}),
    /** stage 3: pale limescale-reduction crystals outside, carbon inside */
    beads: bed(media.beads, {}),
    /** the cartridge's core tube. The water in the cut housings is not here:
     *  it is drawn on the section's own faces (water.ts) */
    core: new THREE.MeshPhysicalMaterial({ emissive: new THREE.Color("#3cb4ea"), emissiveIntensity: 0, color: "#eceeec", roughness: 0.5, side: THREE.DoubleSide }),
    /** the floor the machine stands on */
    floor: new THREE.MeshStandardMaterial({ color: "#f2f3f3", roughness: 0.95, metalness: 0 }),
  };
}

/** every material that must be cut by a housing's section wedge */
export function cutMaterialsFor(m: MachineMaterials, i: number): THREE.Material[] {
  return [m.bowl[i], m.cartWhite, m.cartMid, m.cartFine, m.mesh2, m.kdf, m.gac, m.beads, m.core, m.capPlain, m.capBlue];
}

/** THE STUDIO, AT A MATERIAL'S OWN STRENGTH. three (r169) reads a material's
 *  own envMapIntensity only when the material carries its own envMap: lit by
 *  the scene's environment, every material reflects it at the scene's one
 *  strength, whatever number is written on it (WebGLRenderer.js: "envMapIntensity
 *  .value = scene.environmentIntensity"). These are the materials that need
 *  their own, and Machine.tsx hands each the scene's environment as its own
 *  map. The envMapIntensity written on any other material in this file does
 *  nothing, and never did. */
export function ownEnvMaterials(m: MachineMaterials): THREE.MeshStandardMaterial[] {
  return [m.head, m.frame, m.plate, ...m.bowl];
}

/** draw the cartridge media in idle time and swap them in; resolves when all are in */
const mediaDrawn = new WeakMap<MachineMaterials, Promise<void>>();
export function loadMachineMedia(m: MachineMaterials, size: number): Promise<void> {
  const known = mediaDrawn.get(m);
  if (known) return known;
  const job = (async () => {
    // the stage the visitor meets first is drawn first
    const order: MediaKind[] = ["fibreCoarse", "fibreMid", "fibreFine", "kdf", "gac", "beads"];
    for (const kind of order) {
      const drawn = await drawMedia(kind, size);
      if (drawn) {
        applyMedia(m.media[kind], drawn);
        // the scene draws on demand: a bed swapped in is a frame to draw
        wake();
      }
    }
    if (typeof document !== "undefined") document.documentElement.dataset.ngmedia = "1";
  })();
  mediaDrawn.set(m, job);
  return job;
}
