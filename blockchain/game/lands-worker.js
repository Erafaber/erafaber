// The measurement of the lands in a browser's worker (measure-lands.mjs): {cases} in, {cases: [landsCase ...]} out, one after another; or
// {scenario: its input, war} in, {summary} out: a recorded scenario of 24 participants (test/lands-programs.js). {failed: message} on an error.
import { landsCase } from './lands-core.js';

self.onmessage = async (e) => {
  try {
    if (e.data.cases) { self.postMessage({ cases: e.data.cases.map(landsCase) }); return; }
    const { landsSummary, landsScenario, warScenario } = await import('../test/lands-programs.js'), { ed25519 } = await import('../src/crypto.js');
    self.postMessage({ summary: await landsSummary(ed25519, e.data.scenario, e.data.war ? warScenario : landsScenario) });
  } catch (err) {
    self.postMessage({ failed: String((err && err.stack) || err) });
  }
};
