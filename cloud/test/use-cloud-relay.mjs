// Loaded with `node --import ./cloud/test/use-cloud-relay.mjs --test test/relay.test.js`
// (test/cloud.test.js does it): test/relay.test.js then imports cloud/test/relay-fixture.mjs where it
// imports scripts/dev-relay.mjs, so its protocol tests run, body for body, against the relay
// function on Cloudflare in local mode instead of the dev relay. Only that one import of that one
// file is redirected; scripts/dev-relay.mjs itself (run by a test as a program) is unchanged.
import { registerHooks } from 'node:module';

const FIXTURE = new URL('./relay-fixture.mjs', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    if (r.url.endsWith('/scripts/dev-relay.mjs') && context.parentURL?.endsWith('/test/relay.test.js')) return { ...r, url: FIXTURE };
    return r;
  },
});
