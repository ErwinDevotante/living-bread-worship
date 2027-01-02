// The parts that make planning and practising nicer: artwork, set flow, arranging, search, insights and the words display.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import * as M from './music.js';
import { arrange, lead, slides } from './flow.js';
import { day, putItems, today } from './data.js';
import { audioSize, pin, pinning, pins, unpin, useSet, useSets } from './pins.js';
import { db, isLocal } from './store.js';
import { size } from './track.jsx';
import { pad } from './audio/pad.js';
import { ScriptureSlideModal } from './qol.jsx';
import { TEAM_ID } from './worship-utils.js';
import { Art, Choice, Empty, Icon, IconBtn, Link, Loading, Modal, attempt, go, panel, prefs, setPref, toast, useDoc, useList, useNet, user } from './ui.jsx';

/* ---------- the sky behind the next service ---------- */
export const partOfDay = (h = new Date().getHours()) => (h < 5 || h >= 19 ? 'night' : h < 9 ? 'dawn' : h < 16 ? 'day' : 'dusk');
export function Sky({ at = partOfDay() }) {
  const sun = { dawn: [292, 102], day: [352, 38], dusk: [294, 98], night: [352, 40] }[at];
  return <svg class={'sky ' + at} viewBox="0 0 400 200" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">
    {at === 'night' && [[130, 22], [164, 58], [200, 26], [232, 70], [262, 18], [292, 52], [318, 16], [384, 78], [384, 14], [310, 84]].map(([x, y], i) => <circle key={i} class="star" cx={x} cy={y} r={i % 3 ? 1.1 : 1.8} style={{ animationDelay: i * 0.7 + 's' }} />)}
    <g class="glow1"><circle cx={sun[0]} cy={sun[1]} r="50" /><circle cx={sun[0]} cy={sun[1]} r="33" /></g><circle class="orb" cx={sun[0]} cy={sun[1]} r="18" />
    {at !== 'night' && <g class="clouds"><path d="M246 30q3-10 13-8 5-9 14-5 10-2 11 8 7 1 6 7h-42q-6-1-2-2z" /></g>}
    <path class="hill h1" d="M0 156C80 120 160 150 230 146S320 118 345 124 400 140 400 140V200H0z" /><path class="hill h2" d="M0 176Q90 150 190 166T400 154V200H0z" />
    <g class="onhill slat-hill" transform="translate(310 54) scale(0.56)">
      <defs>
        <clipPath id={`hill-slat-${at}`}>
          {Array.from({ length: 24 }, (_, i) => {
            const x = [4, 7, 2, 6, 3, 8, 2, 5, 7, 3, 6, 2, 5, 8, 3, 6, 2, 7, 4, 8, 3, 6, 2, 5][i];
            const w = [86, 84, 88, 82, 87, 81, 89, 85, 83, 88, 84, 87, 86, 81, 88, 84, 89, 83, 86, 82, 88, 85, 87, 84][i];
            return <rect key={i} x={x} y={i * 5.2 + 2} width={w} height="4.4" rx="0.6" />;
          })}
        </clipPath>
        <radialGradient id={`hill-glow-${at}`} cx="50%" cy="38%" r="48%">
          <stop offset="0%" stop-color="#fff8e0" stop-opacity="0.72" />
          <stop offset="48%" stop-color="#ffd580" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#ffd580" stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="56" fill={`url(#hill-glow-${at})`} />
      <g>
        {Array.from({ length: 24 }, (_, i) => {
          const x = [4, 7, 2, 6, 3, 8, 2, 5, 7, 3, 6, 2, 5, 8, 3, 6, 2, 7, 4, 8, 3, 6, 2, 5][i];
          const w = [86, 84, 88, 82, 87, 81, 89, 85, 83, 88, 84, 87, 86, 81, 88, 84, 89, 83, 86, 82, 88, 85, 87, 84][i];
          return <rect key={i} class={`hw${i % 4}`} x={x} y={i * 5.2 + 2} width={w} height="4.4" rx="0.6" />;
        })}
      </g>
      <g clip-path={`url(#hill-slat-${at})`}>
        <rect class="hcross" x="45" y="14" width="10" height="114" rx="1" />
        <rect class="hcross" x="23" y="42" width="54" height="10" rx="1" />
      </g>
    </g><path class="hill h3" d="M120 200Q250 160 400 178V200z" />
  </svg>;
}

/* ---------- a weekend verse for praise & worship (NIV & Magandang Balita Biblia) ---------- */
const VERSES = [
  ['I am the bread of life. Whoever comes to me will never go hungry, and whoever believes in me will never be thirsty.', 'John 6:35', 'NIV'],
  ['Ako ang tinapay na nagbibigay-buhay. Ang lumalapit sa akin ay hindi na magugutom, at ang sumasampalataya sa akin ay hindi na mauuhaw.', 'Juan 6:35', 'MBB'],
  ['Come, let us sing for joy to the Lord; let us shout aloud to the Rock of our salvation.', 'Psalm 95:1', 'NIV'],
  ['Halina at awitan natin si Yahweh nang may kagalakan; purihin natin nang malakas ang Bato ng ating kaligtasan.', 'Awit 95:1', 'MBB'],
  ['Worship the Lord with gladness; come before him with joyful songs.', 'Psalm 100:2', 'NIV'],
  ['Si Yahweh ay inyong paglingkuran nang may kagalakan; lumapit kayo sa kanya na umaawit ng papuri.', 'Awit 100:2', 'MBB'],
  ['Sing to the Lord a new song; sing to the Lord, all the earth.', 'Psalm 96:1', 'NIV'],
  ['Umawit kayo kay Yahweh ng bagong awit; umawit kayo kay Yahweh, buong sanlibutan!', 'Awit 96:1', 'MBB'],
  ['Let everything that has breath praise the Lord. Praise the Lord.', 'Psalm 150:6', 'NIV'],
  ['Purihin si Yahweh ng lahat ng may hininga! Purihin si Yahweh!', 'Awit 150:6', 'MBB'],
  ['Sing to him a new song; play skillfully, and shout for joy.', 'Psalm 33:3', 'NIV'],
  ['Awitan ninyo siya ng bagong awit; tugtugin nang mahusay at sumigaw sa galak.', 'Awit 33:3', 'MBB'],
  ['Shout for joy to the Lord, all the earth, burst into jubilant song with music.', 'Psalm 98:4', 'NIV'],
  ['Buong daigdig, sumigaw kayo sa galak kay Yahweh; magalak at umawit ng papuri!', 'Awit 98:4', 'MBB'],
  ['I will sing to the Lord all my life; I will sing praise to my God as long as I live.', 'Psalm 104:33', 'NIV'],
  ['Aawit ako kay Yahweh habang ako\'y nabubuhay; pupurihin ko ang aking Diyos habang ako\'y may hininga.', 'Awit 104:33', 'MBB'],
  ['I will extol the Lord at all times; his praise will always be on my lips.', 'Psalm 34:1', 'NIV'],
  ['Laging pupurihin si Yahweh sa lahat ng oras; hindi mawawala sa aking labi ang papuri sa kanya.', 'Awit 34:1', 'MBB'],
  ['Enter his gates with thanksgiving and his courts with praise; give thanks to him and praise his name.', 'Psalm 100:4', 'NIV'],
  ['Pumasok kayo sa kanyang templo nang may pasasalamat, at sa kanyang bulwagan nang may pagpupuri.', 'Awit 100:4', 'MBB'],
  ['Praise the Lord, my soul; all my inmost being, praise his holy name.', 'Psalm 103:1', 'NIV'],
  ['Purihin mo si Yahweh, O kaluluwa ko; purihin ng buo kong katauhan ang banal niyang pangalan.', 'Awit 103:1', 'MBB'],
  ['Because your love is better than life, my lips will glorify you.', 'Psalm 63:3', 'NIV'],
  ['Ang pag-ibig mo ay higit pang mahalaga kaysa buhay, kaya\'t pupurihin ka ng aking mga labi.', 'Awit 63:3', 'MBB'],
  ['Sing to the Lord, for he has done glorious things; let this be known to all the world.', 'Isaiah 12:5', 'NIV'],
  ['Umawit kayo kay Yahweh sapagkat kamangha-mangha ang kanyang mga ginawa; ipaalam ito sa buong daigdig.', 'Isaias 12:5', 'MBB'],
  ['Through Jesus, therefore, let us continually offer to God a sacrifice of praise—the fruit of lips that openly profess his name.', 'Hebrews 13:15', 'NIV'],
  ['Kaya nga, sa pamamagitan ni Jesus ay lagi tayong maghandog ng papuri sa Diyos bilang hain ng mga labing nagpapahayag ng kanyang pangalan.', 'Hebreo 13:15', 'MBB'],
  ['Let the message of Christ dwell among you richly... singing to God with gratitude in your hearts.', 'Colossians 3:16', 'NIV'],
  ['Hayaan ninyong ang salita ni Cristo ay manatili nang sagana sa inyo habang umaawit kayo nang may pasasalamat sa Diyos.', 'Colosas 3:16', 'MBB'],
  ['Rejoice in the Lord always. I will say it again: Rejoice!', 'Philippians 4:4', 'NIV'],
  ['Magalak kayong lagi sa Panginoon. Inuulit ko, magalak kayo!', 'Filipos 4:4', 'MBB'],
  ['The Lord is my strength and my shield; my heart trusts in him, and he helps me. My heart leaps for joy, and with my song I praise him.', 'Psalm 28:7', 'NIV'],
  ['Give praise to the Lord, proclaim his name; make known among the nations what he has done.', '1 Chronicles 16:8', 'NIV'],
  ['Speaking to one another with psalms, hymns, and songs from the Spirit. Sing and make music from your heart to the Lord.', 'Ephesians 5:19', 'NIV'],
  ['Taste and see that the Lord is good; blessed is the one who takes refuge in him.', 'Psalm 34:8', 'NIV'],
];
export function Verse() {
  const d = new Date();
  // Changes cleanly every weekend (Saturday–Friday window) in sync for the whole church team.
  const utcDay = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const weekendIndex = Math.floor((utcDay + 1) / 7);
  // Deterministic shuffle per cycle so English (NIV) and Tagalog (MBB) praise verses alternate unpredictably.
  const n = (weekendIndex * 7 + 3) % VERSES.length;
  const [t, ref, ver] = VERSES[n];
  return <figure class="verse"><blockquote>“{t}”</blockquote><figcaption>{ref}, {ver}</figcaption></figure>;
}

/* ---------- first steps for someone new ---------- */
export function FirstSteps({ songs, sets, onPlan, onAdd }) {
  const team = useDoc(isLocal ? null : 'teams/' + TEAM_ID), [gone, setGone] = useState(() => !!localStorage.getItem('livingbread:started'));
  if (gone || !songs || !sets || (!isLocal && team === undefined)) return null;
  const hasMembers = (team?.memberIds?.length || 0) > 1;
  const steps = [['Add your first song', songs.length > 0, onAdd], ['Plan a service', sets.length > 0, onPlan], !isLocal && ['Invite the team', hasMembers, () => go('/team/members')]].filter(Boolean), done = steps.filter(s => s[1]).length;
  if (done === steps.length) return null;
  return <section class="steps"><div class="titlebar"><h2>Get started</h2><button class="plain" onClick={() => { localStorage.setItem('livingbread:started', 1); setGone(true); }}>Hide</button></div><ol>{steps.map(([t, ok, f]) => <li key={t} class={ok ? 'ok' : ''}><button onClick={f} disabled={ok}><i>{ok && <Icon n="check" />}</i>{t}</button></li>)}</ol></section>;
}

export const Ring = ({ of, n, size: s = 46 }) => <svg class="ring" viewBox="0 0 46 46" width={s} height={s} role="img" aria-label={`${n} of ${of} ready`}><circle cx="23" cy="23" r="19" /><circle class="on" cx="23" cy="23" r="19" pathLength="100" stroke-dasharray={`${of ? (n / of) * 100 : 0} 100`} transform="rotate(-90 23 23)" /><text x="23" y="28.5" text-anchor="middle">{n}/{of}</text></svg>;
/* ---------- which songs I know already. Only you see this. ---------- */
export function useReady(set) {
  const u = user.use(), path = u && set?.id ? `users/${u.uid}/ready/${set.id}` : null, d = useDoc(path), items = set?.items || [], on = d?.items || {};
  return { n: items.filter(i => on[i.id]).length, on, flip: attempt(async id => { const next = { ...on, [id]: !on[id] }; await db.set(path, { items: next, at: Date.now() }); if (items.length > 1 && items.every(i => next[i.id])) party(); }) };
}
export function Practice({ set }) {
  const r = useReady(set), items = set.items || []; if (!items.length) return null;
  return <section class="practice noprint"><div class="row"><Ring n={r.n} of={items.length} /><div class="names"><h2>My practice</h2><span class="wrap">{r.n === items.length ? 'You\'re ready for this one.' : 'Tap a song once you know it. Only you see this.'}</span></div></div><div class="ticks">{items.map(i => <button key={i.id} aria-pressed={!!r.on[i.id]} onClick={() => r.flip(i.id)}><Icon n={r.on[i.id] ? 'check' : 'music'} />{i.title}</button>)}</div></section>;
}
function party() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.body.appendChild(Object.assign(document.createElement('canvas'), { className: 'party', width: innerWidth, height: innerHeight })), x = c.getContext('2d'), t0 = performance.now();
  const bits = Array.from({ length: 90 }, (_, i) => ({ x: innerWidth / 2, y: innerHeight * 0.55, vx: (Math.random() - 0.5) * 760, vy: -Math.random() * 760 - 180, c: ['#ffd97a', '#a9d3e8', '#f5c9a0', '#f3b0b6', '#b9dcb5'][i % 5], r: Math.random() * 6 }));
  (function f(now) { const t = (now - t0) / 1000; if (t > 2 || !x) return c.remove(); x.clearRect(0, 0, c.width, c.height); x.globalAlpha = Math.max(0, 1 - t / 2); for (const b of bits) { x.save(); x.translate(b.x + b.vx * t, b.y + b.vy * t + 760 * t * t); x.rotate(b.r + t * 5); x.fillStyle = b.c; x.fillRect(-5, -3, 10, 6); x.restore(); } requestAnimationFrame(f); })(t0);
}

/* ---------- how the set moves: tempo as a line, keys as dots, and how to get from song to song ---------- */
export function Flow({ set }) {
  const l = (set.items || []); if (l.length < 2) return null;
  const [open, setOpen] = useState(false);
  const known = l.map(i => +i.bpm || null), nums = known.filter(Boolean), avgBpm = nums.length ? Math.round(nums.reduce((a, c) => a + c, 0) / nums.length) : '—';
  const keysSummary = l.map(i => i.key || '?').join(' · ');
  const lo = Math.min(...nums, 60) - 8, hi = Math.max(...nums, 120) + 8, W = innerWidth < 760 ? 360 : 900, H = 140, side = 30, x = i => side + (i * (W - side * 2)) / (l.length - 1), y = b => H - 30 - ((b - lo) / (hi - lo)) * (H - 60);
  const pts = known.map((b, i) => [x(i), y(b || avgBpm || 90)]), curve = pts.map(([px, py], i) => (i ? `C${(pts[i - 1][0] + px) / 2} ${pts[i - 1][1]} ${(pts[i - 1][0] + px) / 2} ${py} ${px} ${py}` : `M${px} ${py}`)).join('');
  return (
    <section class="flow compact-flow-card">
      <div class="flow-header-strip" onClick={() => setOpen(!open)} role="button" tabIndex="0">
        <div class="flow-summary-left">
          <Icon n="activity" />
          <h2>How it flows</h2>
          <span class="flow-badge">Avg {avgBpm} BPM</span>
          <span class="flow-keys">{keysSummary}</span>
        </div>
        <button class="plain flow-toggle-btn" aria-label={open ? 'Collapse flow' : 'Expand flow'}>
          <Icon n={open ? 'up' : 'down'} />
          <span>{open ? 'Hide details' : 'View flow & transitions'}</span>
        </button>
      </div>
      {open && (
        <div class="flow-expanded-content">
          {nums.length > 1 && (
            <svg class="flow-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Tempo through the set`}>
              <path class="fill" d={`M0 ${H}V${pts[0][1]}H${pts[0][0]}${curve.replace(/^M[^C]*/, '')}H${W}V${H}z`} />
              <path class="path" d={curve} />
              {pts.map(([px, py], i) => (
                <g key={l[i].id}>
                  <circle cx={px} cy={py} r="15" class={known[i] ? '' : 'dim'} />
                  <text x={px} y={py + 4} text-anchor="middle">{l[i].key || '?'}</text>
                  <text class="bpm" x={px} y={py - 20} text-anchor="middle">{known[i] || ''}</text>
                  <text class="no" x={px} y={H - 4} text-anchor="middle">{i + 1}</text>
                </g>
              ))}
            </svg>
          )}
          <ul class="leads">
            {l.slice(1).map((b, i) => {
              const r = lead(l[i], b), jump = known[i] && known[i + 1] ? known[i + 1] - known[i] : 0;
              return (
                <li key={b.id} class={r.kind}>
                  <b>{i + 1} ({l[i].title}) → {i + 2} ({b.title})</b>
                  <span>{r.text}{Math.abs(jump) > 30 && ` It gets much ${jump > 0 ? 'faster' : 'slower'}.`}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ---------- arranging the parts of a song for one service ---------- */
export function Arrange({ set, item, onClose }) {
  const chart = useMemo(() => M.parseChart(item.chart), [item.chart]), whole = chart.sections.map((_, i) => i), [l, setL] = useState(() => { const o = (item.order || []).filter(i => chart.sections[i]); return o.length ? o : whole; });
  const move = (i, d) => setL(o => { const n = [...o], [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; }), plain = l.length === whole.length && l.every((x, i) => x === i);
  const save = attempt(async () => { const now = await db.get('setlists/' + set.id); await putItems(now, now.items.map(x => (x.id === item.id ? { ...x, order: plain ? [] : l } : x)), `arranged ${item.title}`); toast('Arrangement saved'); onClose(); });
  return <Modal title={`Arrange ${item.title}`} onClose={onClose}><p>Put the parts in the order you'll play them this time. The song itself stays the same.</p>
    <div class="chips wrapchips" role="group" aria-label="Add a part">{chart.sections.map((s, i) => <button key={i} onClick={() => setL([...l, i])}><Icon n="plus" />{s.name}</button>)}</div>
    {l.length ? <ol class="parts">{l.map((s, i) => <li key={i + '-' + s}><span class="n">{i + 1}</span><b class="grow">{chart.sections[s].name}</b><IconBtn n="up" label={`Move ${chart.sections[s].name} up`} disabled={!i} onClick={() => move(i, -1)} /><IconBtn n="down" label={`Move ${chart.sections[s].name} down`} disabled={i === l.length - 1} onClick={() => move(i, 1)} /><IconBtn n="x" label={`Take out ${chart.sections[s].name}`} onClick={() => setL(l.filter((_, j) => j !== i))} /></li>)}</ol> : <p class="quiet">Tap a part above to begin.</p>}
    <footer><button disabled={plain} onClick={() => setL(whole)}>Original order</button><button class="main" disabled={!l.length} onClick={save}>Save arrangement</button></footer></Modal>;
}

/* ---------- saving a setlist on this device ---------- */
export function SaveOffline({ set, tracks, onClose }) {
  const p = pins.use()[set.id], at = pinning.use()[set.id], on = useNet(), est = audioSize(tracks), [sound, setSound] = useState(p ? p.sound : est > 0), busy = at != null;
  const save = attempt(async () => { const x = await pin(set.id, sound); if (!x) return; toast(x.missing ? 'Saved. Some tracks are only on another device, so they couldn\'t be included.' : 'Saved on this device'); onClose(); });
  return <Modal title="Save on this device" onClose={onClose}>
    {p && !busy && <p class="hint okhint"><Icon n="saved" /><span>Saved {new Date(p.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{p.sound && p.bytes > 0 ? `, ${size(p.bytes)} with backing tracks` : p.sound ? '' : ', words and chords only'}. It updates by itself when you're online.</span></p>}
    <p>Everything in this setlist will work with no internet at all.</p>
    <fieldset class="cards" disabled={busy}><legend>What to save</legend><label><input type="radio" name="what" checked={!sound} onChange={() => setSound(false)} /><span><b>Words and chords</b><small>Takes almost no space.</small></span></label><label class={est ? '' : 'off'}><input type="radio" name="what" disabled={!est} checked={sound} onChange={() => setSound(true)} /><span><b>Words, chords and backing tracks</b><small>{est ? `About ${size(est)}. Best done on Wi-Fi.` : 'This setlist has no tracks to download.'}</small></span></label></fieldset>
    {busy && <progress value={at} aria-label="Saving the setlist" />}{!on && <p class="bad">You're offline. Connect once to save it.</p>}
    <footer>{p && <button class="danger" disabled={busy} onClick={attempt(async () => { await unpin(set.id); toast('Removed from this device'); onClose(); })}>Remove from this device</button>}<button class="main" disabled={busy || !on} onClick={save}>{busy ? `Saving, ${Math.round(at * 100)}%` : p ? 'Save again' : 'Save'}</button></footer></Modal>;
}

/* ---------- find anything ---------- */
export function Finder({ onClose, onAdd }) {
  const u = user.use(), [q, setQ] = useState(''), [i, setI] = useState(0), songs = useList(u && 'songs', { order: ['updatedAt', 'desc'], limit: 400 }), sets = useSets();
  const flat = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), hit = (...f) => flat(q).split(/\s+/).every(w => f.some(x => flat(x).includes(w)));
  const pages = [
    ['Toggle drone pad', 'pad', () => { if (pad.on) pad.stop(); else pad.play(pad.root ?? 0); toast(pad.on ? 'Drone pad on' : 'Drone pad off'); }, 'Command'],
    ['Saved tracks & storage', 'saved', () => go('/storage'), 'Page'],
    ...(onAdd ? [['Add a new song', 'plus', () => onAdd(''), 'Command']] : []),
    ['Tuner and metronome', 'tune', () => panel.set('tools'), 'Tool'],
    ['Preferences', 'gear', () => panel.set('settings'), 'Settings'],
    ['Team & messages', 'users', () => go('/team'), 'Page'],
    ['All setlists', 'list', () => go('/setlists'), 'Page'],
  ];
  // Words from inside a song count too, so a line you remember is enough.
  const found = [...(songs || []).filter(s => hit(s.title, s.artist, ...(s.tags || []))).map(s => [s.title, 'music', () => go('/songs/' + s.id), s.artist || 'Song', s.key]), ...(sets || []).filter(s => hit(s.title, day(s.date), s.date)).map(s => [s.title, 'list', () => go('/setlists/' + s.id), day(s.date)]), ...(q.trim().length > 3 ? (songs || []).filter(s => !hit(s.title, s.artist, ...(s.tags || [])) && flat(s.chart).replace(/\[[^\]]*\]/g, '').includes(flat(q.trim()))).map(s => [s.title, 'file', () => go('/songs/' + s.id), 'Found in the words']) : []), ...pages.filter(p => q && hit(p[0]))].slice(0, 30);
  const list = q.trim() ? found : [...(sets || []).filter(s => s.date >= today()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3).map(s => [s.title, 'list', () => go('/setlists/' + s.id), day(s.date)]), ...pages];
  const pick = r => { onClose(); r[2](); };
  return <Modal title="Find" onClose={onClose} class="tall finder"><label class="searchbox"><Icon n="search" /><input autoFocus type="search" enterKeyHint="go" aria-label="Find a song or setlist" placeholder="Song, setlist or a line of the words" value={q} onInput={e => { setQ(e.target.value); setI(0); }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(list.length - 1, i + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); } if (e.key === 'Enter' && list[i]) { e.preventDefault(); pick(list[i]); } }} /></label>
    {list.length ? <ul class="list">{list.map((r, n) => <li key={n}><button class={'item hitbtn' + (n === i ? ' sel' : '')} onClick={() => pick(r)}><Icon n={r[1]} /><span class="names"><b>{r[0]}</b>{r[3] && <span>{r[3]}</span>}</span>{r[4] && <span class="keytag">{r[4]}</span>}</button></li>)}</ul> : <Empty title="Nothing found">{onAdd && <button class="main" onClick={() => { onClose(); onAdd(q); }}>Add "{q}" as a song</button>}</Empty>}</Modal>;
}

/* ---------- what we've been singing ---------- */
const months = n => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 10); };
export function Insights({ sets, songs, onClose }) {
  const [span, setSpan] = useState(6), past = (sets || []).filter(s => s.date && s.date <= today() && s.date >= months(span)), count = {}, keys = {}, leaders = {};
  for (const s of past) for (const i of s.items || []) { const k = i.songId || i.title; (count[k] ??= { title: i.title, id: i.songId, n: 0 }).n++; if (i.key) keys[i.key] = (keys[i.key] || 0) + 1; if (i.leads) leaders[i.leads] = (leaders[i.leads] || 0) + 1; }
  const top = Object.values(count).sort((a, b) => b.n - a.n).slice(0, 8), rest = (songs || []).filter(s => !count[s.id] && s.chart?.trim()).slice(0, 6), Bars = ({ l }) => { const most = Math.max(1, ...l.map(x => x[1])); return <ul class="bars">{l.map(([t, n, id]) => <li key={t}><span>{id ? <Link to={'/songs/' + id} onClick={e => { e.preventDefault(); onClose(); go('/songs/' + id); }}>{t}</Link> : t}</span><i style={{ width: `${(n / most) * 100}%` }} /><b>{n}</b></li>)}</ul>; }, by = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return <Modal title="What we sing" onClose={onClose} wide><Choice label="Time" value={span} onChange={setSpan} items={[[3, '3 months'], [6, '6 months'], [12, 'A year']]} />
    {past.length ? <><p>{past.length} service{past.length === 1 ? '' : 's'}, {Object.keys(count).length} different songs.</p><section class="col"><h3>Sung most</h3><Bars l={top.map(x => [x.title, x.n, x.id])} /></section><div class="grid2"><section class="col"><h3>Keys</h3><Bars l={by(keys)} /></section>{Object.keys(leaders).length > 0 && <section class="col"><h3>Who leads</h3><Bars l={by(leaders)} /></section>}</div>{rest.length > 0 && <section class="col"><h3>Worth bringing back</h3><p class="quiet">In your songs, but not sung in this time.</p><div class="chips wrapchips">{rest.map(s => <button key={s.id} onClick={() => { onClose(); go('/songs/' + s.id); }}>{s.title}</button>)}</div></section>}</> : <p>No services with songs in this time yet. This fills in by itself from your setlists.</p>}</Modal>;
}
// Every time a song was in a setlist, with the key and who led it.
export function History({ song, onClose }) {
  const sets = useSets(), l = (sets || []).flatMap(s => (s.items || []).filter(i => i.songId === song.id).map(i => ({ s, i }))).sort((a, b) => (b.s.date || '').localeCompare(a.s.date || ''));
  return <Modal title={`${song.title} in setlists`} onClose={onClose}>{!sets ? <Loading /> : l.length ? <ul class="list">{l.map(({ s, i }) => <li key={i.id}><button class="item hitbtn" onClick={() => { onClose(); go('/setlists/' + s.id); }}><span class="names"><b>{day(s.date)}</b><span>{[s.title, i.leads && `${i.leads} led`].filter(Boolean).join('. ')}</span></span>{i.key && <span class="keytag">{i.key}</span>}</button></li>)}</ul> : <p>This song hasn't been in a setlist yet.</p>}</Modal>;
}

/* ---------- invites as a picture to scan ---------- */
export function QR({ text }) {
  const q = useMemo(() => { const x = qrcode(0, 'M'); x.addData(text); x.make(); return x; }, [text]), n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 3} ${r + 3}h1v1h-1z`;
  return <svg class="qr" viewBox={`0 0 ${n + 6} ${n + 6}`} role="img" aria-label="Invite code to scan"><rect width={n + 6} height={n + 6} fill="#fff" /><path d={d} fill="#17323f" /></svg>;
}

/* ---------- a calendar file any phone can open ---------- */
export function toCalendar(set) {
  const esc = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n'), next = new Date(set.date + 'T12:00'); next.setDate(next.getDate() + 1);
  const ymd = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`, text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Living Bread Worship//EN', 'BEGIN:VEVENT', `UID:${set.id}@livingbreadworship`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${set.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${ymd(next)}`, `SUMMARY:${esc(set.title)}`, `DESCRIPTION:${esc((set.items || []).map((i, n) => `${n + 1}. ${i.title}${i.key ? ` (${i.key})` : ''}`).join('\n') + '\n' + location.origin + '/setlists/' + set.id)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })); a.download = `${set.title.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'Service'}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

/* ---------- words on the big screen ---------- */
const BACKS = [['night', 'Night'], ['dawn', 'Morning'], ['wood', 'Stage'], ['black', 'Black'], ['green', 'Green screen']];
export function Show({ id, itemId }) {
  const { set, copy } = useSet(id), p = prefs.use(), u = user.use(), inside = !!u, live = useDoc(inside && !copy ? 'live/' + id : null), items = set?.items || [], it = items.find(x => x.id === itemId) || items[0];
  const list = useMemo(() => (it ? [{ title: it.title, lines: [] }, ...slides(arrange(M.parseChart(it.chart), it.order))] : []), [it?.id, it?.chart, it?.order]), [n, setN] = useState(0), [blank, setBlank] = useState(false), [clearText, setClearText] = useState(false), [stageMode, setStageMode] = useState(false), [scripture, setScripture] = useState(null), [scrOpen, setScrOpen] = useState(false), [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), [busy, setBusy] = useState(true), rest = useRef();
  useEffect(() => { const t = setInterval(() => setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), 15000); return () => clearInterval(t); }, []);
  const on = live?.active && Date.now() - live.stamp < 6 * 3600e3, at = Math.min(n, list.length - 1), s = list[at], where = items.indexOf(it);
  const song = (d, end) => { setScripture(null); const x = items[where + d]; if (x) { go(`/show/${id}/${x.id}`, true); setN(end ? 999 : 0); } }, step = d => { setBlank(false); setClearText(false); setScripture(null); if (at + d < 0) song(-1, true); else if (at + d >= list.length) song(1); else setN(at + d); };
  // While someone leads the team, the screen follows them.
  useEffect(() => { if (!on || !items.some(x => x.id === live.itemId)) return; if (live.itemId !== it?.id) return go(`/show/${id}/${live.itemId}`, true); const l = live.line, all = list.map((x, i) => [x, i]).filter(([x]) => x.s === live.section), hit = l && l.s === live.section ? all.findLast(([x]) => x.from <= l.l) : all[0]; if (hit) { setN(hit[1]); setBlank(false); } }, [on, live?.itemId, live?.section, live?.line?.l, it?.id, list]);
  const wake = () => { setBusy(true); clearTimeout(rest.current); rest.current = setTimeout(() => setBusy(false), 2600); };
  useEffect(() => { wake(); let l; const f = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then(x => { l = x; }).catch(() => {}); f(); document.addEventListener('visibilitychange', f); return () => { clearTimeout(rest.current); l?.release().catch(() => {}); document.removeEventListener('visibilitychange', f); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }; }, []);
  const keys = useRef(); keys.current = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || scrOpen) return;
    if (e.target.closest?.('select,input,textarea,[contenteditable]')) return;
    const d = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (d) { e.preventDefault(); e.stopImmediatePropagation(); step(d); }
    else if (e.key === 'b' || e.key === 'B') { setBlank(x => !x); setScripture(null); }
    else if (e.key === 'c' || e.key === 'C') { setClearText(x => !x); setScripture(null); }
    else if (e.key === 'm' || e.key === 'M') setStageMode(x => !x);
  };
  useEffect(() => { const f = e => keys.current(e); addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true); }, []);
  if (set === undefined) return <Loading />; if (!it) return <Empty title="There are no songs to show"><button onClick={() => go('/setlists/' + id)}>Back to the setlist</button></Empty>;
  return <div class={`show ${p.showBack}${busy ? '' : ' still'}`} onPointerMove={wake} onPointerDown={wake} onClick={e => { if (!e.target.closest('.showbar,dialog')) step(e.clientX < innerWidth * 0.3 ? -1 : 1); }}>
    <div class={`words fade-slide${stageMode ? ' stage-mon' : ''}`} key={scripture ? 'scr' + scripture.ref : it.id + at} style={{ '--big': p.showSize }} aria-live="polite">
      {stageMode && <div class="mon-top"><span>{it.title}{it.key ? ` · ${it.key}` : ''}{it.bpm ? ` · ${it.bpm} BPM` : ''}</span><span>{clock}</span></div>}
      {!blank && !clearText && (scripture ? <><p>{scripture.text}</p><small class="scr-ref">{scripture.ref}</small></> : (s.lines.length ? s.lines.map((l, i) => <p key={i}>{l}</p>) : <h1>{s.title}</h1>))}
      {stageMode && !blank && !scripture && list[at + 1]?.lines?.length > 0 && <div class="mon-next"><small>NEXT</small><p>{list[at + 1].lines[0]}</p></div>}
    </div>
    <div class="showbar"><IconBtn n="x" label="Close the words" onClick={() => go('/setlists/' + id)} /><select aria-label="Song" value={it.id} onChange={e => { go(`/show/${id}/${e.target.value}`, true); setN(0); }}>{items.map((x, i) => <option value={x.id}>{i + 1}. {x.title}</option>)}</select><span class="spot">{s.name || 'Title'}, {at + 1} of {list.length}</span>{on && <b class="livedot">Following {live.name}</b>}
      <span class="grow" /><IconBtn n="back" label="Back" onClick={() => step(-1)} /><IconBtn n="next" label="Forward" onClick={() => step(1)} /><button aria-pressed={stageMode} title="Stage monitor (M)" onClick={() => setStageMode(!stageMode)}>Stage</button><button aria-pressed={clearText} title="Clear text (C)" onClick={() => setClearText(!clearText)}>Clear</button><button aria-pressed={blank} title="Black screen (B)" onClick={() => setBlank(!blank)}>Black</button><button title="Insert scripture slide" onClick={() => setScrOpen(true)}>Verse</button><select aria-label="Background" value={p.showBack} onChange={e => setPref({ showBack: e.target.value })}>{BACKS.map(([k, t]) => <option value={k}>{t}</option>)}</select><IconBtn n="minus" label="Smaller words" onClick={() => setPref({ showSize: Math.max(0.5, +(p.showSize - 0.1).toFixed(1)) })} /><IconBtn n="plus" label="Bigger words" onClick={() => setPref({ showSize: Math.min(1.8, +(p.showSize + 0.1).toFixed(1)) })} />{document.fullscreenEnabled && <IconBtn n="full" label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})} />}</div>
    {scrOpen && <ScriptureSlideModal onClose={() => setScrOpen(false)} onInsert={v => { if (v.text) { setScripture(v); setBlank(false); setClearText(false); } }} />}
  </div>;
}
