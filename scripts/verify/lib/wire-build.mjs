// The site's build (scripts/build-site.mjs) on sources that name the peer connection of WebRTC, which the game may never use: in a copy of what the build needs, for the name stands in no file of the project.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { command, files } from './chain-world-lib.mjs';
import { PEER } from './wire-page.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** pin: the world.json of a World for tests; site: what that World's host serves. */
export async function builds(r, { pin, site, tmp }) {
  const build = async (name, plant) => {
    const tree = path.join(tmp, name), out = path.join(tmp, name + '-site'); for (const d of ['blockchain/game', 'blockchain/relay', 'blockchain/src', 'blockchain/tab', 'blockchain/CHARTER.md', 'client', 'net', 'scripts', 'package.json']) fs.cpSync(path.join(ROOT, d), path.join(tree, d), { filter: (s) => !['.wrangler', 'node_modules', 'verify'].includes(path.basename(s)) && !path.basename(s).startsWith('erafaber-identity'), recursive: true });
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tree, 'node_modules'), 'dir'); if (plant) { const f = path.join(tree, plant.file), text = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, plant.at ? text.replace(plant.at, (x) => plant.text + x) : text + plant.text); }
    const x = await command(path.join(tree, 'scripts/build-site.mjs'), '--world', pin, '--test', '--work-bits', '8', '--out', out); return { ...x, there: fs.existsSync(path.join(out, 'index.html')) };
  };
  const [plain, module, page] = await Promise.all([build('plain'), build('module', { file: 'client/hud.js', text: `\nexport const planted = () => new globalThis.${PEER}();\n` }), build('page', { at: '</body>', file: 'client/index.html', text: `<p>webkit${PEER}</p>` })]);
  r.ok('the sources as they are: the site is built', plain.code === 0 && plain.there, plain); const says = (x, file) => x.code === 1 && new RegExp(`${file.replace('.', '\\.')} names WebRTC's peer connection`).test(x.text);
  r.ok('the peer connection named in a module of the page: the build fails and names the file', says(module, 'hud.js'), module); r.ok('... an older name of it in the page itself: the same', says(page, 'index.html'), page);
  r.equal('files that the host serves which name it', files(site).filter((f) => fs.readFileSync(path.join(site, f), 'utf8').includes(PEER)), []);
}
