// What a site of the World holds, file by file (blockchain/tab/site.mjs), written down: a file more, or one that is not there any more, is noticed, and is put here only by who meant it. No test's part is in a site but in one for tests.
//   siteHolds({pin, tests})      the files. pin: of a World that several people share; tests: with the neighbours of a World that one browser keeps alone (build.mjs --test without --shared)
//   notAsItLies(dir)             files of a built site that are not, to the byte, what lies in client/, net/, blockchain/ or node_modules, those that the build writes left out
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const inside = (folder, names) => names.split(' ').map((n) => folder + n);

/** client/ at the root, and net/. */
const PAGE = [...inside('', 'index.html style.css account.js advisor.js ai-link.js hud.js identity.js lands.js link-crypto.js main.js models.js net.js no-webrtc.js nodes.js old-world.js parts.js relay-crypto.js relay-link.js scene.js site.js tab-host.js textures.js transport.js units.js util.js work-worker.js'),
  ...inside('net/', 'auth.js limits.js relay-proto.js relay-work.js')];
const VENDOR = { 'vendor/noble-secp256k1/index.js': '@noble/secp256k1/index.js', 'vendor/three-addons/environments/RoomEnvironment.js': 'three/examples/jsm/environments/RoomEnvironment.js', 'vendor/three/three.core.js': 'three/build/three.core.js', 'vendor/three/three.module.js': 'three/build/three.module.js' };
/** The World's modules: blockchain/ as it lies. */
const WORLD = [...inside('world/game/', 'game-rules.js lands-numbers.js lands.js load.js notices.js orders.js page.js seat.js tools.js words.js world-genesis.js'),
  ...inside('world/relay/', 'bounds.js client.js codec-web.js wire.js'),
  ...inside('world/src/', 'box.js branches.js canon.js capture.js chain.js codes.js compile.js crypto.js declare.js doubles.js edwards.js faber.js groups.js judge.js keeper.js keepers.js limits.js links.js machine.js messages.js node.js opcodes.js past.js paths.js prices.js reach.js registry.js review.js rules.js sha256.js shelf.js state-store.js state.js store.js upgrade.js values.js'),
  ...inside('world/tab/', 'clock.js pin.js playback.js player.js players.js shared.js socket.js store.js world.js')];
/** Written by the build; of a World with a pin also the genesis for the Worker, and the note that keeps it from being served. */
const MADE = ['_headers', 'site-config.js', 'world/world.json'], WITH_A_PIN = ['.assetsignore', 'genesis.js'];
const FOR_TESTS = ['world/tab/neighbours.js'];

export const siteHolds = ({ pin = false, tests = false } = {}) => [...PAGE, ...Object.keys(VENDOR), ...WORLD, ...MADE, ...(pin ? WITH_A_PIN : []), ...(tests ? FOR_TESTS : [])].sort();

const sourceOf = (f) => (VENDOR[f] ? 'node_modules/' + VENDOR[f] : f.startsWith('world/') ? 'blockchain/' + f.slice(6) : f.startsWith('net/') ? f : 'client/' + f);
export function notAsItLies(dir) {
  const out = [], made = [...MADE, ...WITH_A_PIN];
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue; const file = path.join(e.parentPath, e.name), f = path.relative(dir, file).split(path.sep).join('/'), from = path.join(ROOT, sourceOf(f));
    if (!made.includes(f) && !(fs.existsSync(from) && fs.readFileSync(from).equals(fs.readFileSync(file)))) out.push(f);
  }
  return out.sort();
}
