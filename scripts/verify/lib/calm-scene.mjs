// The 3D scene of the pages a scenario opens is drawn every 5 s and before every screenshot (run.mjs, for its
// heavy scenarios but `browser`). In headless browsers WebGL is drawn by the processor: a page that draws without
// pause keeps about 11.5 of the maintainer's 24 threads busy and still shows Chromium's player 3 or 4 frames a
// second; at one frame a second it keeps about 4.7, and the first minute of the suite has eight such pages.
// Only the draw calls of the frames in between are left out: the page's own code runs at every frame (its
// panels, camera, pointer, network and simulation, at 50 to 60 frames a second), three.js too, and the canvas
// keeps the last drawn picture. No check reads the canvas. `browser` draws every frame, as a player's page does;
// --draw-all: every scenario does.
import * as playwright from 'playwright-core';

export const DRAW_EVERY_MS = 5000;
const REDRAW_MS = 3000;   // a screenshot waits this long at most for its fresh picture

/** Runs in every page before its own scripts. window.__drawScene(): draws the next frame, resolves once it is drawn. */
export function calm(everyMs) {
  let drawn = -Infinity, skip = false, waiting = [];
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!C) continue;
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear']) {
      const draw = C.prototype[k];
      if (draw) C.prototype[k] = function (...a) { if (!skip) draw.apply(this, a); };
    }
  }
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    const now = performance.now();
    skip = now - drawn < everyMs;
    if (!skip) drawn = now;
    const done = skip ? [] : waiting.splice(0);
    try { cb(t); } finally { skip = false; for (const f of done) raf(f); }
  });
  window.__drawScene = () => new Promise((resolve) => { drawn = -Infinity; waiting.push(resolve); });
}

/** Every browser this process launches from now on opens its pages with the calm scene. */
export function calmScenes() {
  for (const engine of ['chromium', 'firefox']) {
    const type = playwright[engine], launch = type.launch.bind(type);
    type.launch = async (options) => {
      const browser = await launch(options), newContext = browser.newContext.bind(browser);
      browser.newContext = async (o) => {
        const context = await newContext(o);
        await context.addInitScript(calm, DRAW_EVERY_MS);
        context.on('page', (page) => {
          const screenshot = page.screenshot.bind(page);
          page.screenshot = async (p) => {
            // not a page of the game, or one that draws nothing any more: the picture it has
            const fresh = page.evaluate(() => window.__drawScene?.()).catch(() => {});
            await Promise.race([fresh, new Promise((done) => setTimeout(done, REDRAW_MS))]);
            return screenshot(p);
          };
        });
        return context;
      };
      return browser;
    };
  }
}
