// Song search across free public catalogues. Details only: title, artist, artwork, length, tempo.
const ua = { 'User-Agent': 'LivingBreadWorship/2.1 (church setlist app)' };

async function itunes(q) {
  const r = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=20&term=${encodeURIComponent(q)}`, { headers: ua });
  if (!r.ok) throw new Error('itunes ' + r.status);
  return (await r.json()).results.map(x => ({
    title: x.trackName, artist: x.artistName, album: x.collectionName, genre: x.primaryGenreName,
    duration: Math.round((x.trackTimeMillis || 0) / 1000), artwork: x.artworkUrl100, preview: x.previewUrl, link: x.trackViewUrl, source: 'Apple Music',
  }));
}
async function deezer(q) {
  const r = await fetch(`https://api.deezer.com/search?limit=20&q=${encodeURIComponent(q)}`, { headers: ua });
  const j = await r.json();
  if (!j.data) throw new Error('deezer');
  return j.data.map(x => ({
    title: x.title, artist: x.artist?.name, album: x.album?.title, duration: x.duration,
    artwork: x.album?.cover_medium, preview: x.preview, link: x.link, source: 'Deezer', deezerId: x.id,
  }));
}
async function musicbrainz(q) {
  const r = await fetch(`https://musicbrainz.org/ws/2/recording?fmt=json&limit=20&query=${encodeURIComponent(q)}`, { headers: ua });
  if (!r.ok) throw new Error('musicbrainz ' + r.status);
  return (await r.json()).recordings.map(x => ({
    title: x.title, artist: x['artist-credit']?.map(a => a.name).join(', '), album: x.releases?.[0]?.title,
    duration: Math.round((x.length || 0) / 1000), link: `https://musicbrainz.org/recording/${x.id}`, source: 'MusicBrainz',
  }));
}

export async function searchSongs(q) {
  for (const find of [itunes, deezer, musicbrainz]) {
    try {
      const seen = new Set();
      const out = (await find(q)).filter(s => {
        const k = `${s.title}|${s.artist}`.toLowerCase();
        return s.title && !seen.has(k) && seen.add(k);
      });
      if (out.length) return out;
    } catch { /* try the next catalogue */ }
  }
  return [];
}
