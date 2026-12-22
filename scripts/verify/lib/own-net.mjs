// Each scenario in a network of its own (run.mjs): a loopback nobody else is on, and a card that leads nowhere with
// an address of a local network (LAN), as a machine has one: `helper` checks that the AI helper is not reached on it.
//   - A change of the machine's network (Wi-Fi or a VPN that drops, WSL's mirrored interfaces) does not reach it:
//     Chromium answers one by failing every request that waits for a connection, those to 127.0.0.1 too
//     (net::ERR_NETWORK_CHANGED), so a page of the game stayed half loaded.
//   - Two scenarios can use the same port: the AI helper's fixed ones, and one picked free and taken by another
//     scenario before its server listened. A helper of the player's own on 47800 is not met either.
//   - Nothing of a scenario can reach the internet.
// Linux only, and only where a user may make such a network (unshare, util-linux; no root needed); elsewhere the
// scenarios share the machine's, as before, with run.mjs LOCKS.
import { spawnSync } from 'node:child_process';

export const LAN = '192.0.2.1';   // an address kept for documents and tests (RFC 5737): no real network has it

/** Raises the loopback and the card as the new network's root, then goes back to the user's own id, no privilege left. */
const ENTER = `ip link set lo up && ip link add lan0 type dummy && ip addr add ${LAN}/24 dev lan0 && ip link set lan0 up`
  + ' && exec unshare --user --map-user="$1" --map-group="$2" -- "$0" "${@:3}"';

/** The command and arguments that run `command args` in a network of its own. */
export function inOwnNet(command, args) {
  return ['unshare', ['--user', '--map-root-user', '--net', '--', 'bash', '-c', ENTER, command, String(process.getuid()), String(process.getgid()), ...args]];
}

/** Whether this machine can: tried once, with a server and a client on the new loopback, as the user. */
export function canOwnNet() {
  if (process.platform !== 'linux' || process.getuid() === 0) return false;
  const probe = `const s = require('net').createServer((c) => c.end()).listen(0, '127.0.0.1', () => require('net').connect(s.address().port, '127.0.0.1')
    .on('connect', () => process.exit(process.getuid() === ${process.getuid()} && Object.keys(require('os').networkInterfaces()).join() === 'lo,lan0' ? 0 : 1)));`;
  const [c, a] = inOwnNet(process.execPath, ['-e', probe]);
  return spawnSync(c, a, { stdio: 'ignore', timeout: 10000 }).status === 0;
}
