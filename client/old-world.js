// Who was there before (the site's first World, which every browser kept a copy of, and the solo worlds before it): told once that a new World has begun, in one sentence, with a button to close it; and what this browser still keeps of
// them is deleted only when the player presses the button that says so. The player's key is another database ("erafaber", client/identity.js), and nothing here opens or names it.
import { $ } from './util.js';

/** What the old game kept: its databases, and its names in localStorage: that this browser was in the World, a solo world's id, the token of a server that a land was once played on. (scripts/verify/lib/old-world-browser.json: such a browser, recorded.) */
export const OLD_DATABASES = Object.freeze(['erafaber-world', 'erafaber-worlds']);
export const OLD_FLAGS = Object.freeze(['erafaber.worldJoined', 'erafaber.localWorld', 'erafaber.token']);
/** Said of them when a solo world of an earlier version is there too: it goes with the rest, and this page cannot open or save it. */
export const SOLO = ' A solo world of yours is kept here too: the button deletes both.';
/** Said already in this browser. */
export const TOLD = 'erafaber.oldWorldTold';
/** Ms after which a database that another tab holds open is said to be in use; it goes by itself when that tab closes. */
const WAIT_MS = 3000;

/** Whether this browser keeps something of the old World: read, and nothing made. */
export async function hasOldWorld({ databases = () => indexedDB.databases(), store = localStorage } = {}) {
  const flag = store.getItem(OLD_FLAGS[0]) === '1' || OLD_FLAGS.slice(1).some((k) => !!store.getItem(k));
  return flag || (await databases()).some((d) => OLD_DATABASES.includes(d.name));
}

/** Whether a solo world is among it. */
export async function hasSoloWorld({ databases = () => indexedDB.databases(), store = localStorage } = {}) {
  return !!store.getItem(OLD_FLAGS[1]) || (await databases()).some((d) => d.name === OLD_DATABASES[1]);
}

/** Deletes it. → whether all of it is gone: false when another tab holds a database open still. */
export async function deleteOldWorld({ remove = (name) => indexedDB.deleteDatabase(name), store = localStorage, waitMs = WAIT_MS } = {}) {
  const gone = await Promise.all(OLD_DATABASES.map((name) => new Promise((resolve, reject) => {
    const req = remove(name);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error || new Error('the browser did not delete it'));
    req.onblocked = () => setTimeout(resolve, waitMs, false);
  })));
  for (const k of OLD_FLAGS) store.removeItem(k);
  return gone.every(Boolean);
}

/** Shows the notice to who has not closed it yet. */
export async function oldWorldNotice() {
  try { if (localStorage.getItem(TOLD) === '1' || !(await hasOldWorld())) return; } catch { return; }   // (a browser that keeps nothing has nothing of the old World)
  const say = (text) => { $('old-world-text').textContent = text; }, erase = $('old-world-delete');
  $('old-world-close').onclick = () => { try { localStorage.setItem(TOLD, '1'); } catch { /* it is said again next time */ } $('old-world').classList.add('hidden'); };
  erase.onclick = async () => {
    erase.disabled = true;
    try {
      say(await deleteOldWorld() ? 'The old World is deleted from this browser. Your key is untouched.' : 'The old World is still open in another tab: it is deleted when you close that tab. Your key is untouched.');
      erase.classList.add('hidden');
    } catch (err) { say(`The old World could not be deleted (${err.message}). Your key is untouched.`); erase.disabled = false; }
  };
  try { if (await hasSoloWorld()) say($('old-world-text').textContent + SOLO); } catch { /* the notice is shown as it is */ }
  $('old-world').classList.remove('hidden');
}
