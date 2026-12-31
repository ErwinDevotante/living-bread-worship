import { useEffect, useRef, useState } from 'preact/hooks';
import { audio, engine } from './audio/engine.js';
import { IconBtn, attempt } from './ui.jsx';

const idb = () => new Promise((ok, no) => { const r = indexedDB.open('livingbread-takes', 1); r.onupgradeneeded = () => r.result.createObjectStore('takes', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const d = await idb(); return new Promise((ok, no) => { const q = f(d.transaction('takes', mode).objectStore('takes')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };

export function Camera({ title, beforeStart, start, stop }) {
  const v = useRef(), rec = useRef(), stream = useRef(), nodes = useRef([]);
  const [on, setOn] = useState(false), [recording, setRecording] = useState(false), [takes, setTakes] = useState([]);
  const refresh = () => run('readonly', s => s.getAll()).then(l => setTakes(l.filter(t => t.title === title).reverse()));
  const off = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; nodes.current.forEach(n => n.disconnect()); nodes.current = []; };
  useEffect(() => { refresh(); return () => { if (rec.current?.state === 'recording') rec.current.stop(); off(); }; }, []);
  const open = attempt(async () => {
    try { stream.current = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 } }, audio: { echoCancellation: false, noiseSuppression: false } }); }
    catch { throw new Error('Allow the camera and microphone to record.'); }
    v.current.srcObject = stream.current; setOn(true);
  });
  const begin = attempt(async () => {
    if (!(await beforeStart())) return;
    // The recording gets the backing track directly, mixed with the microphone.
    const c = audio(), out = c.createMediaStreamDestination(), mic = c.createMediaStreamSource(stream.current);
    engine.master.connect(out); mic.connect(out); nodes.current = [mic];
    const type = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const r = rec.current = new MediaRecorder(new MediaStream([...stream.current.getVideoTracks(), ...out.stream.getAudioTracks()]), { mimeType: type }), parts = [];
    r.ondataavailable = e => e.data.size && parts.push(e.data);
    r.onstop = async () => { engine.master.disconnect(out); mic.disconnect(); setRecording(false); await run('readwrite', s => s.put({ id: Date.now(), title, blob: new Blob(parts, { type }) })); refresh(); };
    engine.addEventListener('ended', () => r.state === 'recording' && r.stop(), { once: true });
    r.start(1000); setRecording(true); start();
  });
  const save = t => { const a = document.createElement('a'); a.href = URL.createObjectURL(t.blob); a.download = `${title} take.${t.blob.type.includes('mp4') ? 'mp4' : 'webm'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return <div class="camera">
    <video ref={v} autoPlay muted playsInline hidden={!on} />
    <div>{!on ? <button class="main" onClick={open}>Turn on camera</button> : recording ? <button class="main" onClick={() => { rec.current.stop(); stop(); }}>Stop recording</button> : <button class="main" onClick={begin}>Record from the top</button>}
      <p class="quiet">Wear headphones so the microphone doesn't pick up the track. Takes stay on this device until you download or delete them.</p>
      <ul class="sections">{takes.map(t => <li key={t.id}><span class="grow">{new Date(t.id).toLocaleString()}</span><IconBtn n="download" label="Download take" onClick={() => save(t)} /><IconBtn n="trash" label="Delete take" onClick={() => run('readwrite', s => s.delete(t.id)).then(refresh)} /></li>)}</ul></div>
  </div>;
}
