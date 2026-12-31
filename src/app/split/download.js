// Joins a file that is served in pieces, keeping a copy on the device for next time.
export async function download({ files, size }, onBytes = () => {}) {
  const store = await caches.open('livingbread-model').catch(() => null), out = new Uint8Array(size);
  let at = 0;
  for (const url of files) {
    const from = at;
    for (let tries = 0; ; tries++) {
      at = from;
      try {
        const hit = await store?.match(url), r = hit || await fetch(url);
        if (!r.ok) throw new Error('status ' + r.status);
        const reader = r.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (at + value.length > size) throw new Error('unexpected size');
          out.set(value, at); at += value.length; onBytes(at / size, !!hit);
        }
        if (!hit) await store?.put(url, new Response(out.slice(from, at))).catch(() => {}); // a full disk is fine, it downloads again next time
        break;
      } catch (e) {
        console.warn(url, e); await store?.delete(url).catch(() => {});
        if (tries >= 3) throw new Error('The download kept stopping. Check your connection and try again. It will carry on from where it got to.');
        await new Promise(r => setTimeout(r, 1500 * (tries + 1)));
      }
    }
  }
  if (at !== size) throw new Error('The splitter didn\'t download completely. Try again.');
  return out;
}
