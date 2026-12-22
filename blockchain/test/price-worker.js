// The price test in a worker of its own, where the box runs in a page (engines.mjs starts it).
// Message in: {files: the texts of the programs ({'programs/p1-craft.era': text, ...}), speed, price: false for the
// speed alone}; message out: {price: the result of priceTest, speed: calls a second of the samples, when asked},
// or {failed: message}.
import { priceTest, samplesOf, speed } from './price-measure.js';

self.onmessage = (event) => {
  const { files, speed: withSpeed, price: withPrice = true } = event.data;
  try {
    const fast = withSpeed ? speed(files) : null; // first, before the price test runs other programs in this worker
    self.postMessage({ price: withPrice ? priceTest(samplesOf(files)) : null, speed: fast });
  } catch (e) { self.postMessage({ failed: String(e && e.stack || e) }); }
};
