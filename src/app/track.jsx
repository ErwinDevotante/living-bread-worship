import { useEffect, useRef, useState } from 'preact/hooks';
import { auth, db, newId } from './store.js';
import { STEM_ORDER, audio, offline } from './audio/engine.js';
import { detectTrack } from './detect/run.js';
import { clock, guessKey, layoutSections, parseChart, semitonesBetween } from './music.js';
import { Choice, Icon, Loading, Modal, api, files as disk, toast, useDoc, user } from './ui.jsx';

const ACCEPT = 'audio/*,.mp3,.wav,.m4a,.mp4,.aac,.flac,.ogg';
const ext = n => n.split('.').pop().toLowerCase();
export const size = b => (b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
const guess = n => STEM_ORDER.find(s => n.toLowerCase().includes(s.replace(/s$/, ''))) || 'other';
const nice = s => (s > 90 ? `About ${Math.round(s / 60)} minutes left` : s > 5 ? `About ${Math.ceil(s / 5) * 5} seconds left` : 'Almost done');

function upload(blob, params, onProgress) {
  return auth.token().then(t => new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/upload?' + new URLSearchParams(params)); x.setRequestHeader('Authorization', 'Bearer ' + t);
    x.upload.onprogress = e => onProgress(e.loaded / e.total);
    x.onerror = () => no(new Error('The upload was interrupted.'));
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* not JSON */ } x.status < 300 ? ok(j) : no(Object.assign(new Error(j.error || 'The upload failed.'), { final: x.status < 500 })); };
    x.send(blob);
  }));
}
// Files are { part: Blob }. Shared tracks go to the band's storage, the others stay in this browser.
async function keep(files, share, onProgress) {
  const names = Object.keys(files), stems = {};
  let group = share ? '' : crypto.randomUUID();
  for (const [i, n] of names.entries()) {
    const f = files[n], e = f.name ? ext(f.name) : 'mp3';
    if (share) {
      for (let tries = 0; ; tries++) {
        try { const r = await upload(f, { name: n, ext: e, ...(group && { group }) }, v => onProgress((i + v) / names.length)); group = r.group; stems[n] = r.key; break; }
        catch (err) { if (err.final || tries >= 2) throw err; await new Promise(r => setTimeout(r, 2000)); }
      }
    } else { const k = `device:${group}/${n}.${e}`; await offline.keep(k, f); stems[n] = k; onProgress((i + 1) / names.length); }
  }
  if (!share) navigator.storage?.persist?.();
  return { stems, group };
}
// Every setlist of yours that holds this song keeps its own copy of the track. fn gives the new copy.
async function eachSetlist(songId, fn) {
  const u = user.get();
  const sets = await new Promise((ok, no) => { let off, done; off = db.watchList('setlists', { where: [['memberIds', 'array-contains', u.uid]] }, l => { if (done) return; done = true; ok(l); setTimeout(() => off?.()); }, no); });
  for (const s of sets) {
    const mine = (s.items || []).filter(i => i.songId === songId);
    if (!mine.length || !['owner', 'editor'].includes(s.members[u.uid]?.role)) continue;
    const p = `setlists/${s.id}/private/tracks`, items = { ...((await db.get(p))?.items || {}) };
    for (const i of mine) { const v = fn(items[i.id], i); if (v) items[i.id] = v; else delete items[i.id]; }
    await db.set(p, { items });
  }
}
async function attach(song, track, old) {
  const id = newId();
  await db.set('tracks/' + id, { ...track, ownerId: user.get().uid, songId: song.id, createdAt: Date.now() });
  await db.update('songs/' + song.id, { trackId: id, duration: Math.round(track.duration || song.duration || 0), ...(!song.bpm && track.bpm ? { bpm: Math.round(track.bpm) } : {}) });
  await eachSetlist(song.id, (_, i) => ({ ...track, id, key: track.key || song.key || i.key }));
  if (old) await deleteTrack(old);
}
// Better timing on the song reaches its setlists too.
export async function saveTrack(track, patch) {
  await db.update('tracks/' + track.id, patch);
  await eachSetlist(track.songId, t => (t?.id === track.id ? { ...t, ...patch } : t)).catch(console.warn);
}
export async function deleteTrack(t, everywhere) {
  if (everywhere) await eachSetlist(t.songId, x => (x?.id === t.id ? null : x)).catch(console.warn);
  await db.del('tracks/' + t.id);
  const keys = Object.values(t.stems || {});
  if (keys.some(k => k.startsWith('device:'))) await offline.drop(keys);
  else if (t.group) await api('/audio/delete', { body: { group: t.group } }).catch(console.warn);
}

const ABOUT = {
  best: ['Best sound, six parts', 'Vocals, drums, bass, guitar, piano and the rest. Needs a computer with a graphics chip.'],
  six: ['Quick, six parts', 'Works on more computers. Guitar and piano can sound rougher.'],
  four: ['Quick, four parts', 'Vocals, drums, bass and everything else. The lightest choice.'],
};
/* ---------- the window where you choose what to do ---------- */
export function TrackModal({ song, onClose }) {
  const [way, setWay] = useState('split'), [file, setFile] = useState(null), [own, setOwn] = useState([]), [share, setShare] = useState(true), [models, setModels] = useState(), [model, setModel] = useState(null), [gpu, setGpu] = useState(null);
  const [err, setErr] = useState(''), [use, setUse] = useState(null), [drag, setDrag] = useState(false), [busy, setBusy] = useState(false), pick = useRef(), phone = matchMedia('(max-width: 760px)').matches;
  useEffect(() => {
    api('/usage').then(x => { setUse(x); if (!x.allowed) setShare(false); }).catch(() => { setUse({ allowed: false }); setShare(false); });
    (async () => {
      const g = !!(navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
      const l = await fetch('/model/list.json').then(r => r.json()).catch(() => []);
      setGpu(g); setModels(l); setModel((l.find(m => !m.gpu || (g && !phone)) || l[0])?.id);
    })();
  }, []);
  const parts = way === 'own' ? own.length : models?.find(m => m.id === model)?.parts || 4;
  const start = async () => {
    setErr('');
    if (way === 'own' && new Set(own.map(s => s.part)).size !== own.length) return setErr('Two files are set to the same part. Give each one its own.');
    if (way === 'split' && file.size > 400e6) return setErr('That file is over 400 MB. Save it as an MP3 first.');
    setBusy(true);
    try {
      await disk('jobs', s => s.put({ id: song.id, way, share, model, file, own }), true);
      location.assign('/split/' + song.id); // a full load, because splitting needs its own protected page
    } catch (e) { setBusy(false); setErr('This device couldn\'t hold the song. Free up some space and try again. ' + e.message); }
  };
  return <Modal title={song.trackId ? 'Replace the backing track' : 'Add a backing track'} onClose={onClose} wide busy={busy}>
    <Choice label="Where the parts come from" value={way} onChange={setWay} items={[['split', 'Split a recording'], ['own', 'I have the parts']]} />
    {way === 'split' ? <>
      <button class={'drop' + (drag ? ' over' : '')} onClick={() => pick.current.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}><Icon n={file ? 'music' : 'plus'} /><span><b>{file ? file.name : 'Choose a song'}</b><small>{file ? `${size(file.size)}. Press to choose another.` : 'MP3, WAV, M4A or MP4. It stays on this device while it\'s being split.'}</small></span></button>
      <input ref={pick} hidden type="file" accept={ACCEPT} onChange={e => { if (e.target.files[0]) setFile(e.target.files[0]); e.target.value = ''; }} />
      {models === undefined ? <Loading /> : !models.length ? <p class="bad">The splitting models are missing from the site. Publish the app again.</p>
        : <fieldset class="cards"><legend>How should it be split?</legend>{models.map(m => { const off = m.gpu && !gpu; return <label key={m.id} class={off ? 'off' : ''}><input type="radio" name="model" disabled={off} checked={model === m.id} onChange={() => setModel(m.id)} /><span><b>{ABOUT[m.id]?.[0] || m.id}</b><small>{off ? 'This browser can\'t reach a graphics chip. Try Chrome or Edge on a computer.' : ABOUT[m.id]?.[1]} First use downloads {size(m.size)}.</small></span></label>; })}</fieldset>}
      {phone && <p class="hint">Phones often run out of memory doing this. A computer is safer. Shared tracks play fine on phones afterwards.</p>}
    </> : <>
      <p>For multitracks you own or parts you split somewhere else. Choose all the files together.</p>
      <input type="file" multiple accept={ACCEPT} aria-label="Part files" onChange={e => setOwn([...e.target.files].map(f => ({ file: f, part: guess(f.name) })))} />
      {own.length > 0 && <ul class="sections">{own.map((s, i) => <li key={s.file.name}><span class="grow">{s.file.name}</span><select value={s.part} aria-label={`Part for ${s.file.name}`} onChange={e => setOwn(l => l.map((x, j) => (j === i ? { ...x, part: e.target.value } : x)))}>{STEM_ORDER.map(n => <option>{n}</option>)}</select></li>)}</ul>}</>}
    <label class="switch"><input type="checkbox" checked={share} disabled={!use?.allowed} onChange={e => setShare(e.target.checked)} /><span><b>Share with the band</b><small>{!use ? 'Checking the space left' : use.allowed ? `${size(use.limit - use.used)} of free space left. A song this way takes about ${parts * 4} MB.` : 'Your account can\'t share yet, so this stays on your device. Whoever runs the app can add your email.'}</small></span></label>
    {err && <p class="bad" role="alert">{err}</p>}
    <footer><button disabled={busy} onClick={onClose}>Cancel</button><button class="main" disabled={busy || (way === 'split' ? !file || !model : !own.length)} onClick={start}>{way === 'split' ? 'Split the song' : 'Add the parts'}</button></footer>
  </Modal>;
}

/* ---------- the page that does the work ---------- */
export function SplitPage({ id }) {
  const u = user.use(), song = useDoc('songs/' + id), old = useDoc(song?.trackId ? 'tracks/' + song.trackId : null);
  const [job, setJob] = useState(), [stage, setStage] = useState(null), [err, setErr] = useState(null), [done, setDone] = useState(null), worker = useRef(), began = useRef(false), stopped = useRef(new AbortController());
  const working = !!stage && !done && !err, leave = () => location.replace('/songs/' + id);
  useEffect(() => { disk('jobs', s => s.get(id)).then(j => setJob(j || null)).catch(() => setJob(null)); return () => { worker.current?.terminate(); stopped.current.abort(); }; }, [id]);
  // Warn before closing, but only while there is work to lose. Left on afterwards, this blocks going back to the song.
  useEffect(() => { if (!working) return; const f = e => e.preventDefault(); addEventListener('beforeunload', f); let l; navigator.wakeLock?.request('screen').then(x => { l = x; }).catch(() => {}); return () => { removeEventListener('beforeunload', f); l?.release().catch(() => {}); }; }, [working]);
  useEffect(() => { if (!done) return; const t = setTimeout(leave, 2500); return () => clearTimeout(t); }, [done]);
  const say = (name, at = null, note = '') => setStage({ name, at, note });

  async function split(c) {
    say('Reading the song');
    const buf = await c.decodeAudioData(await job.file.arrayBuffer()).catch(() => { throw new Error('This file couldn\'t be read. Try an MP3 or WAV.'); });
    if (buf.duration > 15 * 60) throw new Error('Songs can be up to 15 minutes long.');
    if (buf.duration < 5) throw new Error('That recording is too short.');
    const o = new OfflineAudioContext(2, Math.ceil(buf.duration * 44100), 44100), s = o.createBufferSource();
    s.buffer = buf; s.connect(o.destination); s.start();
    const r = await o.startRendering(), L = r.getChannelData(0), R = r.getChannelData(1), list = await fetch('/model/list.json').then(x => x.json());
    const go1 = (model, force) => new Promise((ok, no) => {
      const w = worker.current = new Worker('/splitter.js', { type: 'module' }), m = list.find(x => x.id === model); let stall;
      const fail = e => { clearTimeout(stall); w.terminate(); no(e); };
      const other = why => { const next = list.find(x => !x.gpu); clearTimeout(stall); w.terminate(); if (!next) return no(new Error('This computer\'s graphics chip couldn\'t run the splitter.')); toast(why + ' Using the quick model instead.'); go1(next.id, force).then(ok, no); };
      w.onerror = e => fail(new Error(e.message || 'The splitter couldn\'t start. Reload the page and try again.'));
      w.onmessage = ({ data: d }) => {
        if (d.step === 'model') say(d.saved ? 'Opening the splitter' : 'Downloading the splitter', d.at, d.saved ? '' : `${size(d.size)}, only the first time on this device`);
        if (d.step === 'warm') {
          say('Warming up', null, 'The first time takes longest');
          // Some graphics drivers hang instead of failing.
          if (force !== 'wasm' && navigator.gpu) stall = setTimeout(() => { if (m.gpu) other('The graphics chip stopped answering.'); else { w.terminate(); go1(model, 'wasm').then(ok, no); } }, m.gpu ? 240000 : 120000);
        }
        if (d.step === 'ready') { clearTimeout(stall); say('Splitting', 0, d.how === 'webgpu' ? 'Using your graphics chip' : 'Working out how long this takes'); }
        if (d.step === 'split') say('Splitting', d.at, nice(d.left));
        if (d.step === 'done') { w.terminate(); ok(d.files); }
        if (d.step === 'error') d.fallback ? other('The best model couldn\'t run on this graphics chip.') : fail(new Error(d.error));
      };
      w.postMessage({ L, R, model, force });
    });
    return go1(list.some(x => x.id === job.model) ? job.model : list[0].id, sessionStorage.livingbreadForce);
  }
  async function run() {
    setErr(null); setDone(null); say('Getting ready');
    try {
      const c = audio(), files = job.parts || (job.way === 'split' ? await split(c) : Object.fromEntries(job.own.map(s => [s.part, s.file])));
      // Hold on to the parts, so a dropped connection later doesn't mean splitting again.
      if (!job.parts) { job.parts = files; await disk('jobs', s => s.put(job), true).catch(() => {}); }
      const chart = parseChart(song.chart), key = song.key || chart.meta.key || guessKey(chart);
      const found = await detectTrack(files, { chart, hint: +song.bpm || +chart.meta.tempo || null, beatsPerBar: +song.beats || 4, language: song.language, onStep: (n, at) => say(n, at, 'So the click and the words follow the recording'), signal: stopped.current.signal })
        .catch(e => { console.warn(e); toast('The timing couldn\'t be worked out. You can set it by hand.'); return null; });
      if (stopped.current.signal.aborted) return;
      const duration = found?.duration || (await c.decodeAudioData(await Object.values(files)[0].arrayBuffer())).duration;
      const name = job.share ? 'Sharing with the band' : 'Saving on this device'; say(name, 0);
      const saved = await keep(files, job.share, at => say(name, at));
      await attach(song, { title: job.file?.name || 'Own parts', bpm: found?.bpm || +song.bpm || 100, offset: found?.offset || 0, beats: found?.beats || null, one: found?.one ?? null, heardKey: found?.heardKey || null, key: key || null, duration, ...saved, state: 'done', by: found?.by || 'none', cues: found?.cues || [], sections: found?.sections.length ? found.sections : layoutSections(chart, duration, found?.offset || 0) }, old);
      await disk('jobs', s => s.delete(id), true).catch(() => {});
      setDone(found?.by || 'none');
    } catch (e) { console.error(e); setErr(e.name === 'QuotaExceededError' ? 'This device is out of storage space. Free some up and try again.' : e.message || 'Something went wrong.'); }
  }
  const able = song && song.ownerId === u?.uid && (!song.trackId || old !== undefined);
  useEffect(() => { if (able && job && !began.current) { began.current = true; run(); } if (job === null && !began.current && song) location.replace(`/songs/${id}?track`); }, [able, job, song]);
  if (song === null || (song && song.ownerId !== u?.uid)) return <div class="empty"><h2>Only the person who added this song can add a backing track</h2><button onClick={() => location.replace('/songs')}>Go to songs</button></div>;
  if (!song || !stage) return <Loading />;
  const cancel = async () => { stopped.current.abort(); worker.current?.terminate(); await disk('jobs', s => s.delete(id), true).catch(() => {}); setStage(null); setTimeout(leave); };
  return <Modal title={done ? 'Your backing track is ready' : err ? 'That didn\'t work' : song.title} onClose={leave} busy={!done} class="work">
    {done ? <><p>{{ words: 'The words will follow the singing.', chords: 'The chart will follow the chords.', none: 'Open Timing on the song to line up the words.' }[done]} Taking you back to the song.</p><footer><button class="main" onClick={leave}>Open the song</button></footer></>
      : err ? <><p class="bad" role="alert">{err}</p>{job.parts && <p>The split itself is finished and saved on this device, so trying again is quick.</p>}<footer><button onClick={cancel}>Give up</button><button class="main" onClick={run}>Try again</button></footer></>
        : <><p class="stage" role="status">{stage.name}{stage.at != null && `, ${Math.round(stage.at * 100)}%`}</p><progress value={stage.at ?? undefined} max="1" aria-label={stage.name} /><p class="quiet">{stage.note || '\u00a0'}</p><p>Keep this page open until it finishes.</p><footer><button onClick={cancel}>Cancel</button></footer></>}
  </Modal>;
}
