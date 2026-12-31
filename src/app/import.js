// Turns a file into chart text. PDFs are read by position so chords stay above the right words.
export async function fileToChart(file) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return pdfToChart(await file.arrayBuffer());
  return (await file.text()).replace(/^\uFEFF/, '');
}
export async function pdfToChart(data) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const { items } = await (await doc.getPage(p)).getTextContent();
    out.push(...layoutRows(items.filter(i => i.str?.trim()).map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || 10 }))));
    out.push('');
  }
  const text = out.join('\n').trim();
  if (!text) throw new Error('This PDF is a scanned image, so there is no text to read. Type or paste the chart instead.');
  return text;
}
export function layoutRows(items) {
  const rows = [];
  for (const it of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
    const r = rows.find(r => Math.abs(r.y - it.y) < it.h * 0.4);
    r ? r.items.push(it) : rows.push({ y: it.y, items: [it] });
  }
  const built = rows.map(r => {
    r.items.sort((a, b) => a.x - b.x);
    let str = ''; const xs = []; let end = null;
    for (const it of r.items) {
      const cw = it.w / it.str.length || 5;
      if (end != null && it.x - end > cw * 0.3 && !str.endsWith(' ')) { xs.push(end); str += ' '; }
      [...it.str].forEach((ch, i) => { str += ch; xs.push(it.x + i * cw); });
      end = it.x + it.w;
    }
    return { str, xs, y: r.y, h: r.items[0].h, items: r.items };
  });
  const lines = [];
  built.forEach((r, i) => {
    if (i && built[i - 1].y - r.y > r.h * 2.4) lines.push('');
    const words = [...r.str.matchAll(/\S+/g)].map(m => ({ s: m[0], x: r.xs[m.index] }));
    const next = built[i + 1];
    // Chords and lyrics often use different fonts, so re-space the chords to match the letters underneath.
    if (words.every(w => /^[A-G|(%/]/.test(w.s) && w.s.length < 9) && next) {
      let s = '';
      for (const w of words) {
        let at = next.xs.findIndex(x => x >= w.x - 2);
        if (at < 0) at = next.str.length + Math.max(0, Math.round((w.x - next.xs.at(-1)) / 6));
        s = s.padEnd(Math.max(at, s ? s.length + 1 : 0)) + w.s;
      }
      lines.push(s);
    } else lines.push(r.str.trimEnd());
  });
  return lines;
}
