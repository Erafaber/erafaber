// A worker of the study (lib/browser.mjs): {module, fn, arg} in, {ok: the function's result} or {failed: message} out.
self.onmessage = async (e) => {
  try {
    const m = await import(e.data.module);
    self.postMessage({ ok: await m[e.data.fn](e.data.arg) });
  } catch (err) { self.postMessage({ failed: String(err && err.stack || err) }); }
};
