/**
 * WAKING THE SCENE.
 *
 * Once it has settled, the scene draws only when something in it changes
 * (MachineStage's frame loop goes to "demand"). It used to draw every frame for
 * as long as it was on screen, so a visitor reading a beat with the scroll at
 * rest kept the GPU drawing the same picture 60 times a second: on a phone,
 * battery and heat spent on nothing. At rest it now draws no frames at all
 * (C4-main/_ngdemand.mjs, 2 Nov 2026).
 *
 * Inside the canvas, anything still moving (an easing camera, the hero's cover
 * settling, running water) asks for its own next frame. Outside it, whatever
 * changes what the scene shows calls wake(): the journey scalar and the scroll
 * (Journey.tsx), the hero's anchor box (useHeroMachine.ts), the pointer, a tap
 * on the cover, the cartridge media arriving. The canvas registers what waking
 * means; with no canvas on the page, wake() does nothing.
 */
let waker: (() => void) | null = null;

/** the canvas says how to wake it (null when it unmounts) */
export function setWaker(fn: (() => void) | null): void {
  waker = fn;
}

/** draw the scene again on the next frame */
export function wake(): void {
  waker?.();
}
