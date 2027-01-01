// Modular quality-of-life components for Living Bread Worship.
import { useEffect, useState } from 'preact/hooks';
import { Icon, Modal, attempt, confirmBox, go, share, toast, useDoc, useList, useNet, user } from './ui.jsx';
import { QR } from './extras.jsx';
import { db, isLocal } from './store.js';
import { createSetlist, day, today } from './data.js';
import { APP_CHANGELOG, APP_VERSION, MOOD_TAGS, SETLIST_TEMPLATES, findDuplicates, formatSetlistChat, restedSongs, sha256Hex, verifyAdminPin } from './qol-utils.js';

export function CopySetlistButton({ set, roster = [] }) {
  const copy = attempt(async () => {
    const text = formatSetlistChat({ ...set, roster }, location.origin);
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      toast('Copied setlist summary for group chat');
    } else {
      await share({ title: set.title, text });
    }
  });
  return <button onClick={copy}><Icon n="copy" />Copy for chat</button>;
}

export function SetlistQRModal({ set, onClose }) {
  const url = `${location.origin}/setlists/${set.id}`;
  return <Modal title="Guest handout QR" onClose={onClose}>
    <p class="quiet">Scan to open <b>{set.title}</b> ({day(set.date)}) on any phone.</p>
    <div class="qr-wrap"><QR text={url} /></div>
    <p class="center quiet"><small>{url}</small></p>
    <footer><button class="main" onClick={() => { navigator.clipboard?.writeText(url); toast('Link copied'); }}>Copy link</button></footer>
  </Modal>;
}

export function LiveBanner({ sets }) {
  const active = (sets || []).find(s => s.date === today() && (s.items || []).length > 0);
  if (!active) return null;
  return <button class="live-banner noprint" onClick={() => go(`/perform/${active.id}/${active.items[0].id}`)}>
    <i class="live-pulse" aria-hidden="true" />
    <span><b>Today: {active.title}</b> · Tap to jump into live setlist</span>
    <Icon n="next" />
  </button>;
}

export function PendingSyncBadge() {
  const on = useNet();
  if (on) return null;
  return <div class="offline-banner noprint" role="status">
    <Icon n="saved" />
    <span>Offline mode — saved songs work; edits will sync when back online.</span>
  </div>;
}

export function QuickMoodChips({ value, onChange }) {
  return <div class="chips mood-chips noprint" role="group" aria-label="Mood filter">
    <button class={!value ? 'on' : ''} onClick={() => onChange('')}>All</button>
    {MOOD_TAGS.map(t => <button key={t} class={value === t ? 'on' : ''} onClick={() => onChange(value === t ? '' : t)}>{t}</button>)}
  </div>;
}

export function SongNotesBox({ songId, canEdit, initialNote = '' }) {
  const [note, setNote] = useState(initialNote);
  const [open, setOpen] = useState(false);
  useEffect(() => { setNote(initialNote || ''); }, [songId, initialNote]);
  if (!note && !canEdit) return null;
  const save = attempt(async () => {
    await db.update('songs/' + songId, { teamCue: note.trim(), updatedAt: Date.now() });
    setOpen(false);
    toast('Team cue saved');
  });
  return <div class="song-cue noprint">
    {!open ? (
      <div class="row">
        {note ? <p class="cue-text"><Icon n="note" /><span>{note}</span></p> : <span class="quiet"><small>No team cue yet.</small></span>}
        {canEdit && <button class="plain" onClick={() => setOpen(true)}>{note ? 'Edit cue' : '+ Team cue'}</button>}
      </div>
    ) : (
      <div class="cue-edit">
        <input value={note} onInput={e => setNote(e.target.value)} placeholder="e.g. Slow intro, keys + pad only; modulate up on last chorus" />
        <button class="main" onClick={save}>Save</button>
        <button onClick={() => setOpen(false)}>Cancel</button>
      </div>
    )}
  </div>;
}

export function VoiceMemoBox({ songId }) {
  const key = `livingbread:memo:${songId}`;
  const [has, setHas] = useState(() => !!localStorage.getItem(key));
  const [rec, setRec] = useState(false);
  const [recorder, setRecorder] = useState(null);
  const [url, setUrl] = useState(() => localStorage.getItem(key) || '');

  const toggleRec = attempt(async () => {
    if (rec && recorder) {
      recorder.stop();
      setRec(false);
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mr = new MediaRecorder(stream);
    const chunks = [];
    mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
      const reader = new FileReader();
      reader.onload = () => {
        try {
          localStorage.setItem(key, String(reader.result));
          setUrl(String(reader.result));
          setHas(true);
          toast('Voice memo saved on this device');
        } catch {
          toast('Memo too large for device storage — try a shorter clip', true);
        }
      };
      reader.readAsDataURL(blob);
    };
    mr.start();
    setRecorder(mr);
    setRec(true);
  });

  const dropMemo = () => {
    localStorage.removeItem(key);
    setUrl('');
    setHas(false);
    toast('Voice memo removed');
  };

  return <div class="memo-box noprint">
    <button class={rec ? 'bad' : ''} onClick={toggleRec}><Icon n="mic" />{rec ? 'Stop recording' : has ? 'Re-record memo' : 'Voice memo'}</button>
    {url && <audio controls src={url} style="height:30px;max-width:190px" />}
    {has && <button class="plain" onClick={dropMemo} aria-label="Delete voice memo"><Icon n="trash" /></button>}
  </div>;
}

export function DuplicateFinder({ songs, onClose }) {
  const groups = findDuplicates(songs || []);
  const merge = attempt(async (keep, dropSong) => {
    if (!await confirmBox('Merge duplicate?', `Keep "${keep.title}" and remove "${dropSong.title}"?`, 'Merge')) return;
    await db.del('songs/' + dropSong.id);
    toast(`Kept "${keep.title}"`);
  });
  return <Modal title="Duplicate songs" onClose={onClose}>
    {!groups.length ? <p class="quiet">No near-identical song titles found.</p> : groups.map((g, gi) => (
      <section key={gi} class="dup-group">
        <h3>{g[0].title} ({g.length} versions)</h3>
        <ul class="list">
          {g.map(s => (
            <li key={s.id} class="item">
              <span class="names"><b>{s.title}</b><span>{s.artist || 'Unknown'} · {s.key || '?'} · {(s.chart || '').length} chars</span></span>
              {g.length > 1 && <button class="plain" onClick={() => { const other = g.find(x => x.id !== s.id); if (other) merge(s, other); }}>Keep this</button>}
            </li>
          ))}
        </ul>
      </section>
    ))}
  </Modal>;
}

export function RestedReport({ songs, sets, onClose }) {
  const list = restedSongs(songs || [], sets || [], 90, today());
  return <Modal title="Rested songs (90+ days)" onClose={onClose} wide>
    <p class="quiet">Songs in your library that haven't appeared in a setlist in the last 90 days.</p>
    {!list.length ? <p>Every song has been sung recently!</p> : <ul class="list">
      {list.slice(0, 40).map(({ song, lastSung }) => (
        <li key={song.id} class="item">
          <button class="hitbtn item" onClick={() => { onClose(); go('/songs/' + song.id); }}>
            <span class="names"><b>{song.title}</b><span>{lastSung ? `Last sung ${lastSung}` : 'Never scheduled yet'}</span></span>
            {song.key && <span class="keytag">{song.key}</span>}
          </button>
        </li>
      ))}
    </ul>}
  </Modal>;
}

export function TemplatePicker({ onClose }) {
  const [date, setDate] = useState(today());
  const pick = attempt(async tpl => {
    const id = await createSetlist(tpl.label, date);
    await db.update('setlists/' + id, { note: tpl.notes });
    onClose();
    go('/setlists/' + id);
    toast(`Created from ${tpl.label} template`);
  });
  return <Modal title="New from template" onClose={onClose}>
    <label class="field"><span>Service date</span><input type="date" value={date} onInput={e => setDate(e.target.value)} /></label>
    <div class="tpl-grid">
      {SETLIST_TEMPLATES.map(tpl => (
        <button key={tpl.id} class="tpl-card" onClick={() => pick(tpl)}>
          <b>{tpl.label}</b>
          <small>{tpl.desc}</small>
        </button>
      ))}
    </div>
  </Modal>;
}

export function AvailabilityPanel({ onClose }) {
  const u = user.use();
  const path = u ? `users/${u.uid}/profile/main` : null;
  const prof = useDoc(path);
  const [date, setDate] = useState(today());
  const away = Array.isArray(prof?.awayDates) ? prof.awayDates : [];
  const add = attempt(async () => {
    if (!path || !date || away.includes(date)) return;
    await db.set(path, { ...(prof || {}), awayDates: [...away, date].sort() }, { merge: true });
    toast(`Marked unavailable: ${date}`);
  });
  const del = attempt(async d => {
    if (!path) return;
    await db.set(path, { ...(prof || {}), awayDates: away.filter(x => x !== d) }, { merge: true });
  });
  return <Modal title="Can't serve dates" onClose={onClose}>
    <p class="quiet">Mark dates you're away so leaders know before scheduling.</p>
    <div class="row">
      <input type="date" value={date} onInput={e => setDate(e.target.value)} />
      <button class="main" onClick={add}>Add date</button>
    </div>
    {away.length ? <ul class="list">{away.map(d => <li key={d} class="item"><b>{day(d)}</b><button class="plain" onClick={() => del(d)}><Icon n="x" /></button></li>)}</ul> : <p class="quiet">No unavailable dates marked.</p>}
  </Modal>;
}

export function TeamDirectory({ members = [] }) {
  if (!members.length) return null;
  return <section class="col">
    <h3>Team directory</h3>
    <ul class="list">
      {members.map((m, i) => (
        <li key={m.uid || i} class="item">
          <span class="names"><b>{m.name || 'Member'}</b><span>{m.role || 'Worship team'}</span></span>
          <span class="tag">{m.role || 'Team'}</span>
        </li>
      ))}
    </ul>
  </section>;
}

export function FeedbackModal({ onClose }) {
  const [msg, setMsg] = useState('');
  const [kind, setKind] = useState('Bug report');
  const send = attempt(async e => {
    e.preventDefault();
    const u = user.get();
    const body = `[${kind}] ${msg.trim()}\nUser: ${u?.name || 'Guest'}\nPage: ${location.pathname}\nUA: ${navigator.userAgent}`;
    if (!isLocal && u?.uid) {
      await db.set(`users/${u.uid}/feedback/${Date.now()}`, { kind, msg: msg.trim(), page: location.pathname, at: Date.now() });
      toast('Feedback saved — thank you!');
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(body);
      toast('Feedback copied — paste to team chat');
    }
    onClose();
  });
  return <Modal title="Feedback / bug report" onClose={onClose}>
    <form onSubmit={send}>
      <label class="field"><span>Type</span><select value={kind} onChange={e => setKind(e.target.value)}><option>Bug report</option><option>Feature idea</option><option>UI polish</option></select></label>
      <label class="field"><span>Details</span><textarea rows={4} required value={msg} onInput={e => setMsg(e.target.value)} placeholder="What happened, or what would help on Sunday?" /></label>
      <footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Send feedback</button></footer>
    </form>
  </Modal>;
}

export function ScriptureSlideModal({ onClose, onInsert }) {
  const [ref, setRef] = useState('Psalm 100:1-2');
  const [text, setText] = useState('Make a joyful noise unto the LORD, all ye lands. Serve the LORD with gladness.');
  return <Modal title="Scripture slide" onClose={onClose}>
    <label class="field"><span>Reference</span><input value={ref} onInput={e => setRef(e.target.value)} placeholder="e.g. Psalm 23:1" /></label>
    <label class="field"><span>Verse text</span><textarea rows={4} value={text} onInput={e => setText(e.target.value)} /></label>
    <footer><button onClick={onClose}>Cancel</button><button class="main" onClick={() => { onInsert?.({ ref: ref.trim(), text: text.trim() }); onClose(); }}>Show on screen</button></footer>
  </Modal>;
}


export function ChangelogModal({ onClose }) {
  return <Modal title={`What's new · v${APP_VERSION}`} onClose={onClose} wide>
    <p class="quiet">Complete version history for Living Bread Worship.</p>
    <div class="changelog-list">
      {APP_CHANGELOG.map(([ver, summary, items]) => (
        <section key={ver} class="changelog-item">
          <h3><b>{ver}</b> <span>— {summary}</span></h3>
          <ul>
            {items.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </section>
      ))}
    </div>
    <footer><button class="main" onClick={onClose}>Close</button></footer>
  </Modal>;
}

export function AdminPanel({ onClose, teams = [] }) {
  const u = user.use();
  const adminDoc = useDoc(u ? 'app/admin' : null);
  const myRoleDoc = useDoc(u ? `roles/${u.uid}` : null);
  const myProf = useDoc(u ? `users/${u.uid}/profile/main` : null);
  const allRoles = useList(u ? 'roles' : null);
  const roleByUid = Object.fromEntries((allRoles || []).map(r => [r.id, r.role]));
  const isOwner = !!(u && adminDoc?.superAdminUid === u.uid);
  const myAppRole = isOwner ? 'super_admin' : (myRoleDoc?.role || myProf?.appRole || 'member');
  const [pin, setPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [tries, setTries] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);
  const [customUid, setCustomUid] = useState('');
  const [customRole, setCustomRole] = useState('leader');

  const friendlyErr = e => {
    const msg = String(e?.message || e || '');
    if (/permission|insufficient/i.test(msg)) {
      return `Permission denied (${e?.code || 'rules'}). Make sure the latest firestore.rules is published and app/admin has your UID.`;
    }
    return msg || 'Could not update role.';
  };

  const setAppRole = async (uid, role, name = '') => {
    try {
      await db.set(`roles/${uid}`, { role, ...(name ? { name } : {}), updatedAt: Date.now() }, { merge: true });
      if (uid === u?.uid) {
        await db.set(`users/${uid}/profile/main`, { appRole: role, ...(name ? { name } : {}), updatedAt: Date.now() }, { merge: true }).catch(() => {});
      }
      toast(`Updated role to ${role === 'super_admin' ? 'Super Admin' : role === 'leader' ? 'Leader' : 'Member'}`);
    } catch (e) {
      toast(friendlyErr(e), true);
    }
  };

  const claimAdmin = async e => {
    e.preventDefault();
    if (!u) return;
    if (Date.now() < lockUntil) {
      return toast(`Too many tries. Wait ${Math.ceil((lockUntil - Date.now()) / 1000)}s.`, true);
    }
    const ok = await verifyAdminPin(pin, adminDoc?.pinHash);
    if (!ok) {
      const next = tries + 1;
      setTries(next);
      if (next >= 5) { setLockUntil(Date.now() + 30000); setTries(0); }
      return toast('Incorrect Admin PIN (4–8 digits).', true);
    }
    try {
      const hash = await sha256Hex(`lbw:${pin.trim()}`);
      await db.set('app/admin', {
        superAdminUid: u.uid,
        superAdminName: u.name || 'Owner',
        pinHash: adminDoc?.pinHash || hash,
        updatedAt: Date.now(),
      }, { merge: true });
      await db.set(`roles/${u.uid}`, { role: 'super_admin', name: u.name || 'Owner', updatedAt: Date.now() }, { merge: true });
      await db.set(`users/${u.uid}/profile/main`, { appRole: 'super_admin', updatedAt: Date.now() }, { merge: true }).catch(() => {});
      setPin('');
      setTries(0);
      toast('Super Admin unlocked on this account.');
    } catch (err) {
      toast(friendlyErr(err), true);
    }
  };

  const changePin = async e => {
    e.preventDefault();
    const clean = newPin.trim();
    if (!/^\d{4,8}$/.test(clean)) return toast('PIN must be 4 to 8 digits.', true);
    try {
      await db.set('app/admin', { superAdminUid: adminDoc?.superAdminUid || u?.uid, superAdminName: adminDoc?.superAdminName || u?.name || 'Owner', pinHash: await sha256Hex(`lbw:${clean}`), updatedAt: Date.now() }, { merge: true });
      setNewPin('');
      toast('Admin PIN updated.');
    } catch (err) {
      toast(friendlyErr(err), true);
    }
  };

  const memberMap = new Map();
  for (const t of teams || []) {
    for (const [uid, info] of Object.entries(t.members || {})) {
      if (!memberMap.has(uid)) {
        memberMap.set(uid, { uid, name: info?.name || 'Member', appRole: roleByUid[uid] || (uid === adminDoc?.superAdminUid ? 'super_admin' : 'member') });
      }
    }
  }
  const members = [...memberMap.values()];

  return <Modal title="Super Admin controls" onClose={onClose} wide>
    <p class="quiet">Your app role: <b>{myAppRole === 'super_admin' ? 'Super Admin' : myAppRole === 'leader' ? 'Leader' : 'Member'}</b>. Leaders can lead sets & live sync; Super Admins manage roles.</p>
    {myAppRole !== 'super_admin' && (
      <form class="hint col" style="margin-bottom:12px" onSubmit={claimAdmin}>
        <p>{adminDoc?.superAdminUid ? 'Enter the Admin PIN to verify ownership.' : 'Enter the church setup PIN to claim Super Admin on this account.'}</p>
        <div class="row tight">
          <input class="grow" type="password" inputMode="numeric" maxLength={8} value={pin} onInput={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="4–8 digit PIN" aria-label="Admin PIN" />
          <button class="main" disabled={pin.length < 4}>Unlock</button>
        </div>
      </form>
    )}
    {myAppRole === 'super_admin' && (
      <form class="hint col" style="margin-bottom:12px" onSubmit={changePin}>
        <p><b>Change Admin PIN</b></p>
        <div class="row tight">
          <input class="grow" type="password" inputMode="numeric" maxLength={8} value={newPin} onInput={e => setNewPin(e.target.value.replace(/\D/g, ''))} placeholder="New 4–8 digit PIN" aria-label="New Admin PIN" />
          <button class="main" disabled={newPin.length < 4}>Save PIN</button>
        </div>
      </form>
    )}
    <section class="col">
      <h3>Team members</h3>
      {!members.length ? <p class="quiet">No team members found yet. Invite members from the Band tab.</p> : (
        <ul class="list admin-list">
          {members.map(m => (
            <li key={m.uid} class="item admin-row">
              <span class="names"><b>{m.name}{m.uid === u?.uid ? ' (you)' : ''}</b><small>{m.appRole === 'super_admin' ? 'Super Admin' : m.appRole === 'leader' ? 'Leader' : 'Member'} · {m.uid.slice(0, 8)}…</small></span>
              {myAppRole === 'super_admin' && (
                <div class="row tight">
                  <button class={m.appRole === 'leader' ? 'main' : 'plain'} onClick={() => setAppRole(m.uid, 'leader', m.name)}>Leader</button>
                  <button class={m.appRole === 'member' ? 'main' : 'plain'} onClick={() => setAppRole(m.uid, 'member', m.name)}>Member</button>
                  <button class={m.appRole === 'super_admin' ? 'main' : 'plain'} onClick={() => setAppRole(m.uid, 'super_admin', m.name)}>Admin</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
    {myAppRole === 'super_admin' && (
      <section class="col" style="margin-top:12px">
        <h3>Assign role by User ID</h3>
        <div class="row tight">
          <input class="grow" value={customUid} onInput={e => setCustomUid(e.target.value)} placeholder="Firebase UID" />
          <select value={customRole} onChange={e => setCustomRole(e.target.value)}>
            <option value="leader">Leader</option>
            <option value="member">Member</option>
            <option value="super_admin">Super Admin</option>
          </select>
          <button class="main" disabled={!customUid.trim()} onClick={() => { setAppRole(customUid.trim(), customRole); setCustomUid(''); }}>Assign</button>
        </div>
      </section>
    )}
    <footer><button onClick={onClose}>Done</button></footer>
  </Modal>;
}
