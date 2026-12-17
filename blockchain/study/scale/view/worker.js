// A browser's worker of its own for the measurements of core.js (engines.mjs): {what, job} in, the result out, or
// {failed: message}. The Era sources are fetched beside this file.
import { measureFrame, measureGround } from './core.js';

self.onmessage = async (e) => {
  try {
    const text = async (f) => (await fetch('/study/scale/view/' + f)).text();
    const { what, job } = e.data;
    if (what === 'frame') self.postMessage(measureFrame({ ...job, views: await text('views.era') }));
    else if (what === 'ground') self.postMessage(measureGround({ ...job, ground: await text('ground.era') }));
    else self.postMessage({ failed: 'no measurement ' + what });
  } catch (err) {
    self.postMessage({ failed: String(err && err.stack || err) });
  }
};
