import { useEffect, useRef, useState } from 'preact/hooks';
import { auth, db, isLocal, newId } from '../store.js';
import { detectKey, detectTempo, toMono } from '../audio/analysis.js';
import { STEM_ORDER, audio, offline } from '../audio/engine.js';
import { clock, layoutSections, parseChart } from '../music.js';
import { Choice, Icon, Link, Loading, api, go, toast, useDoc, user } from '../ui.jsx';
import { canManageRecord } from '../worship-utils.js';

const ACCEPT = 'audio/*,.mp3,.wav,.m4a,.mp4,.aac,.flac,.ogg';
const ext = n => n.split('.').pop().toLowerCase();
const size = b => (b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : Math.round(b / 1e6) + ' MB');
const guess = n => STEM_ORDER.find(s => n.toLowerCase().includes(s.replace(/s$/, ''))) || 'other';
const nice = s => (s > 90 ? `about ${Math.round(s / 60)} minutes left` : s > 5 ? `about ${Math.ceil(s / 5) * 5} seconds left` : 'almost done');

function upload(blob, params, onProgress) {
  return auth.token().then(t => new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/upload?' + new URLSearchParams(params)); x.setRequestHeader('Authorization', 'Bearer ' + t);
    x.upload.onprogress = e => onProgress(e.loaded / e.total);
    x.onerror = () => no(new Error('The upload was interrupted. Check your connection and try again.'));
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* not JSON */ } x.status < 300 ? ok(j) : no(new Error(j.error || 'The upload failed. Try again.')); };
    x.send(blob);
  }));
}
// Files are { part: Blob }. Shared tracks go to the team's storage, the others stay in this browser.
async function store(files, share, onProgress) {
  const names = Object.keys(files), stems = {};
  let group = share ? '' : crypto.randomUUID();
  for (const [i, n] of names.entries()) {
    const f = files[n], e = f.name ? ext(f.name) : 'mp3';
    if (share) { const r = await upload(f, { name: n, ext: e, ...(group && { group }) }, v => onProgress((i + v) / names.length)); group = r.group; stems[n] = r.key; }
    else { const k = `device:${group}/${n}.${e}`; await offline.keep(k, f); stems[n] = k; onProgress((i + 1) / names.length); }
  }
  if (!share) navigator.storage?.persist?.();
  return { stems, group };
}
// Saves the track on the song, and in every setlist of yours that already has this song.
async function attach(song, track, old) {
  const u = user.get(), id = newId(), { ...t } = track;
  await db.set('tracks/' + id, { ...t, ownerId: u.uid, songId: song.id, createdAt: Date.now() });
  await db.update('songs/' + song.id, { trackId: id, duration: Math.round(track.duration || song.duration || 0), ...(!song.bpm && track.bpm ? { bpm: Math.round(track.bpm) } : {}) });
  const [roleDoc, adminDoc] = await Promise.all([
    db.get(`roles/${u.uid}`).catch(() => null),
    db.get('app/admin').catch(() => null),
  ]);
  const appRole = adminDoc?.superAdminUid === u.uid ? 'super_admin' : (roleDoc?.role || 'member');
  const sets = await new Promise(ok => { let off, done; off = db.watchList('setlists', { limit: 300 }, l => { if (done) return; done = true; ok(l || []); setTimeout(() => off?.()); }); });
  for (const s of sets) {
    const mine = (s.items || []).filter(i => i.songId === song.id);
    if (!mine.length || (!canManageRecord(s, u, appRole) && !['owner', 'editor'].includes(s.members?.[u.uid]?.role))) continue;
    const p = `setlists/${s.id}/private/tracks`, had = await db.get(p);
    await db.set(p, { items: { ...(had?.items || {}), ...Object.fromEntries(mine.map(i => [i.id, { ...t, id, key: song.key || i.key }])) } });
  }
  if (old) await deleteTrack(old);
}
export async function deleteTrack(t) {
  await db.del('tracks/' + t.id);
  const keys = Object.values(t.stems || {});
  if (keys.some(k => k.startsWith('device:'))) await offline.drop(keys);
  else if (t.group) await api('/audio/delete', { body: { group: t.group } }).catch(console.warn);
}

export function SplitPage({ id }) {
  const u = user.use(), song = useDoc('songs/' + id), old = useDoc(song?.trackId ? 'tracks/' + song.trackId : null);
  const [way, setWay] = useState('split'), [file, setFile] = useState(null), [own, setOwn] = useState([]), [count, setCount] = useState(4), [share, setShare] = useState(true);
  const [stage, setStage] = useState(null), [err, setErr] = useState(''), [use, setUse] = useState(null), [drag, setDrag] = useState(false), worker = useRef(), pick = useRef();
  useEffect(() => { if (u && !isLocal) api('/usage').then(x => { setUse(x); if (!x.allowed) setShare(false); }).catch(() => setShare(false)); else setShare(false); return () => worker.current?.terminate(); }, [u?.uid]);
  useEffect(() => { if (!stage) return; const f = e => e.preventDefault(); addEventListener('beforeunload', f); let l; navigator.wakeLock?.request('screen').then(x => { l = x; }).catch(() => {}); return () => { removeEventListener('beforeunload', f); l?.release(); }; }, [!!stage]);
  if (song === undefined) return <Loading />;
  if (!song || song.ownerId !== u?.uid) return <div class="empty"><h2>Only the person who added this song can add a backing track</h2><Link class="btn" to="/songs">Go to songs</Link></div>;
  // A full page load, so the app leaves the isolated mode that this page needs.
  const leave = () => location.assign('/songs/' + id);
  const say = (name, at, note = '') => setStage({ name, at, note });
  const need = count * 1e6; // 128 kbps is close to 1 MB a minute for each part

  async function run() {
    setErr('');
    try {
      let files, info;
      const c = audio();
      if (way === 'split') {
        say('Reading the song', null);
        const buf = await c.decodeAudioData(await file.arrayBuffer()).catch(() => { throw new Error('This file couldn\'t be read. Try an MP3 or WAV.'); });
        if (buf.duration > 15 * 60) throw new Error('Songs can be up to 15 minutes long.');
        const mono = await toMono(buf), tempo = detectTempo(mono, 11025) || { bpm: 100, offset: 0 };
        info = { ...tempo, heardKey: detectKey(mono, 11025).key, duration: buf.duration };
        const o = new OfflineAudioContext(2, Math.ceil(buf.duration * 44100), 44100), s = o.createBufferSource();
        s.buffer = buf; s.connect(o.destination); s.start();
        const r = await o.startRendering(), L = r.getChannelData(0).slice(), R = r.getChannelData(1).slice();
        const attempt = force => new Promise((ok, no) => {
          const w = worker.current = new Worker('/splitter.js', { type: 'module' });
          let stall;
          w.onerror = e => no(new Error(e.message || 'The splitter couldn\'t start. Reload the page and try again.'));
          w.onmessage = ({ data: m }) => {
            if (m.step === 'model') say(m.saved ? 'Opening the splitter' : 'Downloading the splitter', m.at, m.saved ? '' : 'Only happens the first time on this device');
            if (m.step === 'warm') {
              say('Warming up', null, force ? 'Using the processor instead of the graphics chip' : '');
              // Some graphics drivers hang instead of failing. If so, start again on the processor.
              if (!force && navigator.gpu) stall = setTimeout(() => { w.terminate(); attempt('wasm').then(ok, no); }, 120000);
            }
            if (m.step === 'ready') { clearTimeout(stall); say('Splitting', 0, m.how === 'webgpu' ? 'Using your graphics chip' : 'Working out how long this will take'); }
            if (m.step === 'split') say('Splitting', m.at, nice(m.left));
            if (m.step === 'save') say('Saving the parts', m.at);
            if (m.step === 'done') { w.terminate(); ok(m.files); }
            if (m.step === 'error') { clearTimeout(stall); w.terminate(); no(new Error(m.error)); }
          };
          w.postMessage({ L, R, count, force });
        });
        files = await attempt();
      } else {
        const names = own.map(s => s.part);
        if (new Set(names).size !== names.length) throw new Error('Two files are set to the same part. Give each one its own.');
        say('Reading the parts', null);
        const find = n => (own.find(s => s.part === n) || own[0]).file, dec = async f => c.decodeAudioData(await f.arrayBuffer());
        const beat = await dec(find('drums')).catch(() => { throw new Error('One of these files couldn\'t be read. Try MP3 or WAV.'); });
        info = { ...(detectTempo(await toMono(beat), 11025) || { bpm: 100, offset: 0 }), heardKey: detectKey(await toMono(await dec(find(names.includes('piano') ? 'piano' : 'other'))), 11025).key, duration: beat.duration };
        files = Object.fromEntries(own.map(s => [s.part, s.file]));
      }
      say(share ? 'Sharing with the team' : 'Saving on this device', 0);
      const saved = await store(files, share, at => say(share ? 'Sharing with the team' : 'Saving on this device', at));
      await attach(song, { title: file?.name || 'Own parts', ...info, ...saved, state: 'done', sections: layoutSections(parseChart(song.chart), info.duration, info.offset || 0) }, old);
      setStage({ name: 'done' }); setTimeout(leave, 900);
    } catch (e) { console.error(e); setErr(e.message); setStage(null); }
  }
  const take = f => { if (!f) return; setErr(''); setFile(f); };
  if (stage) return <div class="page narrow working"><h1>{stage.name === 'done' ? 'Your backing track is ready' : song.title}</h1>
    {stage.name === 'done' ? <p>Taking you back to the song.</p> : <><div class="loaf" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <i style={{ transform: `scaleY(${Math.max(0.12, Math.min(1, (stage.at ?? 0) * 5 - i))})` }} class={stage.at == null ? 'idle' : ''} />)}</div>
      <p class="stage" role="status">{stage.name}{stage.at != null && `, ${Math.round(stage.at * 100)}%`}</p><progress value={stage.at ?? undefined} max="1" aria-label={stage.name} /><p class="quiet">{stage.note}</p><p>Keep this page open until it finishes.</p>
      <button onClick={() => { worker.current?.terminate(); setStage(null); }}>Cancel</button></>}</div>;
  return <div class="page narrow">
    <button class="plain" onClick={leave}><Icon n="back" />Back to {song.title}</button>
    <h1>{song.trackId ? 'Replace the backing track' : 'Add a backing track'}</h1>
    <Choice label="Where the parts come from" value={way} onChange={setWay} items={[['split', 'Split a recording'], ['own', 'I have the parts']]} />
    {way === 'split' ? <>
      <p>Your device separates the singing, drums, bass and the rest. The recording never leaves it, and it's free every time.</p>
      <button class={'drop' + (drag ? ' over' : '')} onClick={() => pick.current.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]); }}><Icon n={file ? 'music' : 'plus'} /><span><b>{file ? file.name : 'Choose a song'}</b><small>{file ? `${size(file.size)}. Press to choose another.` : 'MP3, WAV, M4A or MP4'}</small></span></button>
      <input ref={pick} hidden type="file" accept={ACCEPT} onChange={e => take(e.target.files[0])} />
      <fieldset class="cards"><legend>How many parts?</legend>
        <label><input type="radio" name="count" checked={count === 4} onChange={() => setCount(4)} /><span><b>Four parts</b><small>Vocals, drums, bass, everything else. Cleanest sound. First-time download is 174 MB.</small></span></label>
        <label><input type="radio" name="count" checked={count === 6} onChange={() => setCount(6)} /><span><b>Six parts</b><small>Adds guitar and piano, which can sound rougher. First-time download is 285 MB.</small></span></label></fieldset>
      {matchMedia('(max-width: 800px)').matches && <p class="hint">A laptop or desktop is much faster and has the memory for this. Once a track is shared, it plays fine on phones.</p>}
    </> : <>
      <p>Use this for multitracks you own, or parts you split somewhere else. Choose all the files at once.</p>
      <input type="file" multiple accept={ACCEPT} aria-label="Part files" onChange={e => setOwn([...e.target.files].map(f => ({ file: f, part: guess(f.name) })))} />
      <ul class="sections">{own.map((s, i) => <li key={s.file.name}><span class="grow">{s.file.name}</span><select value={s.part} aria-label={`Part for ${s.file.name}`} onChange={e => setOwn(l => l.map((x, j) => (j === i ? { ...x, part: e.target.value } : x)))}>{STEM_ORDER.map(n => <option>{n}</option>)}</select></li>)}</ul></>}
    <label class="switch"><input type="checkbox" checked={share} disabled={!use?.allowed} onChange={e => setShare(e.target.checked)} /><span><b>Share with the team</b><small>{use?.allowed ? `Everyone in your setlists can play it. ${size(use.limit - use.used)} of free space left; this needs about ${size(need * 4.5)}.` : 'Your account can\'t share yet, so this stays on your device. Whoever runs the app can add your email.'}</small></span></label>
    {err && <p class="bad" role="alert">{err}</p>}
    <button class="main big" disabled={way === 'split' ? !file : !own.length} onClick={run}>{way === 'split' ? 'Split the song' : 'Add the parts'}</button>
  </div>;
}
