// Chord directory auto-search, chart extraction, and YouTube search (no music-platform metadata search).
const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

const ENTITY_MAP = {
  quot: '"',
  apos: "'",
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  hellip: '...',
};

export function decodeHtml(str = '') {
  const safePoint = cp => (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ' ');
  return String(str || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, k) => ENTITY_MAP[k.toLowerCase()] ?? m);
}

export function isSafeHttpUrl(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl || '').trim()); } catch { return false; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  const host = u.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (/^127\.|^10\.|^192\.168\.|^169\.254\.|^0\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  if (host === '::1' || host.startsWith('[') || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return false;
  return /\./.test(host);
}

function stripTagsToText(html = '') {
  return decodeHtml(
    String(html || '')
      .replace(/<(script|style|noscript|svg|nav|header|footer)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|pre|blockquote|section|article)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

async function searchUltimateGuitar(q) {
  const r = await fetch(`https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(q)}`, {
    headers: UA,
    signal: AbortSignal.timeout(5500),
  });
  if (!r.ok) return [];
  const html = await r.text();
  const m = html.match(/data-content="([^"]+)"/);
  if (!m) return [];
  const json = JSON.parse(decodeHtml(m[1]));
  const raw = json?.store?.page?.data?.results || [];
  return raw
    .filter(x => x.tab_url && /chord/i.test(String(x.type || '')))
    .sort((a, b) => ((b.votes || 0) * (b.rating || 1)) - ((a.votes || 0) * (a.rating || 1)))
    .slice(0, 6)
    .map(x => ({
      title: x.song_name || q,
      artist: x.artist_name || '',
      url: x.tab_url,
      domain: 'ultimate-guitar.com',
      source: 'Ultimate Guitar',
      rating: x.rating ? Number(x.rating).toFixed(1) : '',
      snippet: x.version_description || `${x.votes || 0} votes`,
    }));
}

async function searchGuitareTab(q) {
  const r = await fetch(`https://www.guitaretab.com/fetch/?type=tab&query=${encodeURIComponent(q)}`, {
    headers: UA,
    signal: AbortSignal.timeout(5500),
  });
  if (!r.ok) return [];
  const html = await r.text();
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/<a[^>]+href="(\/[a-z0-9]\/[^"]+\.html)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const rel = m[1];
    const title = decodeHtml(m[2].replace(/<[^>]+>/g, '')).trim();
    if (!title || seen.has(rel)) continue;
    if (!/chord/i.test(title) && out.length >= 4) continue;
    seen.add(rel);
    const parts = rel.split('/');
    const artistSlug = (parts[2] || '').replace(/-/g, ' ');
    out.push({
      title: title.replace(/\s*\(?(?:chords?|tab|ver\s*\d+)\)?/gi, '').trim() || title,
      artist: artistSlug.replace(/\b\w/g, c => c.toUpperCase()),
      url: `https://www.guitaretab.com${rel}`,
      domain: 'guitaretab.com',
      source: 'GuitareTab',
      rating: '',
      snippet: title,
    });
    if (out.length >= 5) break;
  }
  return out;
}

async function searchGenericDirectory(domain, q) {
  if (!isSafeHttpUrl(`https://${domain}`)) return [];
  const tokens = q.toLowerCase().split(/\s+/).filter(w => w.length > 1);
  // Try WordPress JSON search first
  try {
    const wp = await fetch(`https://${domain}/wp-json/wp/v2/posts?search=${encodeURIComponent(q)}&per_page=4`, {
      headers: UA,
      signal: AbortSignal.timeout(4000),
    });
    if (wp.ok) {
      const arr = await wp.json().catch(() => null);
      if (Array.isArray(arr) && arr.length) {
        return arr.map(p => ({
          title: stripTagsToText(p.title?.rendered || q),
          artist: '',
          url: p.link,
          domain,
          source: domain,
          rating: '',
          snippet: stripTagsToText(p.excerpt?.rendered || '').slice(0, 90),
        })).filter(x => x.url && isSafeHttpUrl(x.url));
      }
    }
  } catch { /* fallback below */ }

  // Try Blogger JSON feed for blogspot/blogger directories
  if (domain.includes('blogspot.') || domain.includes('blogger.')) {
    try {
      const bl = await fetch(`https://${domain}/feeds/posts/default?q=${encodeURIComponent(q)}&alt=json&max-results=4`, {
        headers: UA,
        signal: AbortSignal.timeout(4000),
      });
      if (bl.ok) {
        const j = await bl.json().catch(() => null);
        const entries = j?.feed?.entry || [];
        if (entries.length) {
          return entries.map(e => {
            const link = (e.link || []).find(l => l.rel === 'alternate')?.href || '';
            return {
              title: e.title?.$t || q,
              artist: '',
              url: link,
              domain,
              source: domain,
              rating: '',
              snippet: stripTagsToText(e.summary?.$t || e.content?.$t || '').slice(0, 90),
            };
          }).filter(x => x.url && isSafeHttpUrl(x.url));
        }
      }
    } catch { /* fallback below */ }
  }

  // Try standard site HTML search endpoints (?s= / /search?q=)
  for (const path of [`/?s=${encodeURIComponent(q)}`, `/search?q=${encodeURIComponent(q)}`]) {
    try {
      const r = await fetch(`https://${domain}${path}`, { headers: UA, signal: AbortSignal.timeout(4000) });
      if (!r.ok) continue;
      const html = await r.text();
      const out = [];
      const seen = new Set();
      for (const m of html.matchAll(/<a[^>]+href="(https?:\/\/[^"]+|\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const href = m[1].startsWith('/') ? `https://${domain}${m[1]}` : m[1];
        if (!isSafeHttpUrl(href)) continue;
        try { if (!new URL(href).hostname.endsWith(domain.replace(/^www\./, ''))) continue; } catch { continue; }
        const label = decodeHtml(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
        if (label.length < 4 || label.length > 100 || seen.has(href)) continue;
        const low = `${label} ${href}`.toLowerCase();
        if (!tokens.some(t => low.includes(t))) continue;
        if (/login|register|signup|privacy|terms|contact|about|category|tag/i.test(href)) continue;
        seen.add(href);
        out.push({ title: label, artist: '', url: href, domain, source: domain, rating: '', snippet: '' });
        if (out.length >= 4) break;
      }
      if (out.length) return out;
    } catch { /* ignore */ }
  }
  return [];
}

export async function searchChordDirectories(query, domains = []) {
  const q = String(query || '').trim().slice(0, 120);
  if (q.length < 2) return { results: [], searchedDomains: [] };
  const cleanDomains = [...new Set(
    (Array.isArray(domains) ? domains : [])
      .map(d => String(d || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase())
      .filter(d => d && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d)),
  )].slice(0, 10);

  const tasks = cleanDomains.map(async domain => {
    try {
      if (domain.endsWith('ultimate-guitar.com')) return await searchUltimateGuitar(q);
      if (domain.endsWith('guitaretab.com')) return await searchGuitareTab(q);
      return await searchGenericDirectory(domain, q);
    } catch {
      return [];
    }
  });

  const settled = await Promise.all(tasks);
  const results = [];
  const seenUrls = new Set();
  for (const list of settled) {
    for (const item of list) {
      if (!item?.url || seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      results.push(item);
    }
  }
  return { results: results.slice(0, 20), searchedDomains: cleanDomains };
}

export async function fetchChordChart(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) throw new Error('Invalid or blocked chord URL.');
  let u = new URL(rawUrl);
  let res;
  for (let hop = 0; hop < 4; hop++) {
    res = await fetch(u.toString(), { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(8500) });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Invalid redirect from chord site.');
      const next = new URL(loc, u).toString();
      if (!isSafeHttpUrl(next)) throw new Error('Redirect target was blocked for safety.');
      u = new URL(next);
      continue;
    }
    break;
  }
  if (!res || !res.ok) throw new Error(`Site returned status ${res?.status || 0}. Try another result or paste manually.`);
  const html = await res.text();

  // Ultimate Guitar dedicated extractor (preserves [ch]...[/ch] spacing over lyrics cleanly)
  if (u.hostname.endsWith('ultimate-guitar.com')) {
    const m = html.match(/data-content="([^"]+)"/);
    if (m) {
      const json = JSON.parse(decodeHtml(m[1]));
      const page = json?.store?.page?.data || {};
      const rawContent = page?.tab_view?.wiki_tab?.content || '';
      if (rawContent) {
        const clean = decodeHtml(rawContent)
          .replace(/\r\n?/g, '\n')
          .replace(/\[\/?tab\]/gi, '')
          .replace(/\[ch\](.*?)\[\/ch\]/gi, '$1')
          .trim();
        return {
          url: u.toString(),
          domain: u.hostname,
          title: page?.tab?.song_name || '',
          artist: page?.tab?.artist_name || '',
          key: page?.tab_view?.meta?.tonality || '',
          capo: Number(page?.tab_view?.meta?.capo || 0) || 0,
          rawText: clean,
        };
      }
    }
  }

  // GuitareTab and generic <pre> / chord block extractor
  const blocks = [];
  for (const m of html.matchAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi)) {
    const txt = stripTagsToText(m[1]);
    if (txt.length > 60) blocks.push(txt);
  }
  if (!blocks.length) {
    for (const cls of ['entry-content', 'post-body', 'chord-sheet', 'lyrics', 'tab-content', 'song-chords']) {
      const re = new RegExp(`<div[^>]+class="[^"]*${cls}[^"]*"[^>]*>([\\s\\S]{80,25000}?)<\\/div>`, 'i');
      const m = html.match(re);
      if (m) blocks.push(stripTagsToText(m[1]));
    }
  }
  if (!blocks.length) {
    const art = html.match(/<article[^>]*>([\s\S]{80,30000}?)<\/article>/i);
    if (art) blocks.push(stripTagsToText(art[1]));
  }
  blocks.sort((a, b) => b.length - a.length);
  const rawText = blocks[0] || stripTagsToText(html).slice(0, 12000);
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  const pageTitle = decodeHtml(h1.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').replace(/\s*[|\-–—]\s*(Ultimate Guitar|GuitareTab|Chordie|WorshipChords).*$/i, '').trim();
  return {
    url: u.toString(),
    domain: u.hostname,
    title: pageTitle,
    artist: '',
    key: '',
    capo: 0,
    rawText,
  };
}

export async function searchYouTube(query) {
  const q = String(query || '').trim().slice(0, 120);
  if (q.length < 2) return [];
  const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, {
    headers: UA,
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!m) return [];
  const data = JSON.parse(m[1]);
  const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const out = [];
  const seen = new Set();
  for (const sec of sections) {
    for (const item of sec?.itemSectionRenderer?.contents || []) {
      const v = item?.videoRenderer;
      if (!v?.videoId || seen.has(v.videoId)) continue;
      const duration = v.lengthText?.simpleText || '';
      if (!duration) continue; // skip live streams / premieres
      seen.add(v.videoId);
      out.push({
        id: v.videoId,
        title: (v.title?.runs || []).map(r => r.text).join('') || 'YouTube Video',
        channel: v.ownerText?.runs?.[0]?.text || '',
        duration,
        thumbnail: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
        url: `https://youtu.be/${v.videoId}`,
      });
      if (out.length >= 10) return out;
    }
  }
  return out;
}
