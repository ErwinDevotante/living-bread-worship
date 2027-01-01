import { useEffect, useState } from 'preact/hooks';
import { auth, db, isLocal } from './store.js';
import { syncDirectory } from './data.js';
import { roleEmoji } from './worship-utils.js';
import { Field, Modal, attempt, setPref, store, toast, user } from './ui.jsx';

export const profileModal = store(false);

export const TEAM_ROLES = [
  ['vocals', 'Vocals / Worship Leader'],
  ['acoustic', 'Acoustic Guitar'],
  ['electric', 'Electric Guitar'],
  ['bass', 'Bass Guitar'],
  ['keys', 'Keys / Piano'],
  ['drums', 'Drums / Cajon'],
  ['sound', 'Sound / Tech'],
  ['lyrics', 'Lyrics / Slides'],
  ['other', 'Team Member'],
];

const roleToInstrument = r => {
  if (r === 'acoustic' || r === 'electric') return 'guitar';
  if (r === 'keys') return 'piano';
  if (r === 'bass') return 'bass';
  if (r === 'drums') return 'drums';
  return 'all';
};

export function ProfileSetup({ profile, editing = false, onDone }) {
  const u = user.use();
  const [name, setName] = useState(profile?.name || u?.name || '');
  const [role, setRole] = useState(profile?.role || '');
  const [role2, setRole2] = useState(profile?.role2 || '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(profile?.name || u?.name || '');
    setRole(profile?.role || '');
    setRole2(profile?.role2 || '');
  }, [profile?.name, profile?.role, profile?.role2, u?.name]);

  const save = attempt(async e => {
    e.preventDefault();
    if (!role) return toast('Pick your main role on the team.', true);
    setBusy(true);
    try {
      const cleanName = name.trim() || u?.name || 'Team Member';
      if (!isLocal && cleanName !== u?.name) {
        await auth.rename(cleanName).catch(() => {});
      }
      await db.set(`users/${u.uid}/profile/main`, {
        ...(profile || {}),
        name: cleanName,
        role,
        role2: role2 || '',
        updatedAt: Date.now(),
      }, { merge: true });
      await syncDirectory(u, {
        name: cleanName,
        role,
        role2: role2 || '',
        appRole: profile?.appRole || 'member',
        awayDates: Array.isArray(profile?.awayDates) ? profile.awayDates : [],
      });
      if (role === 'vocals' || role === 'lyrics') {
        setPref({ instrument: 'all' });
      } else {
        setPref({ instrument: roleToInstrument(role) });
      }
      localStorage.setItem('livingbread:onboarded:' + u.uid, '1');
      toast(editing ? 'Profile updated' : `Welcome, ${cleanName.split(' ')[0]}!`);
      onDone?.();
    } finally {
      setBusy(false);
    }
  });

  const cancel = () => {
    if (u?.uid) localStorage.setItem('livingbread:onboarded:' + u.uid, '1');
    onDone?.();
  };

  return (
    <Modal title={editing ? 'Edit your profile' : 'Welcome to the team'} onClose={cancel} busy={busy}>
      <p class="quiet">{editing ? 'Update your display name and instrument roles.' : 'Set your display name and what you serve on so setlists and chord views fit you right away.'}</p>
      <form onSubmit={save}>
        <Field label="Display name / username">
          <input required autoFocus value={name} onInput={e => setName(e.target.value)} placeholder="Your name" />
        </Field>
        <Field label="Primary role">
          <select required value={role} onChange={e => setRole(e.target.value)}>
            <option value="">Select your instrument or role…</option>
            {TEAM_ROLES.map(([id, label]) => <option key={id} value={id}>{roleEmoji(id)} {label}</option>)}
          </select>
        </Field>
        <Field label="Secondary role (optional)">
          <select value={role2} onChange={e => setRole2(e.target.value)}>
            <option value="">None</option>
            {TEAM_ROLES.filter(([id]) => id !== role).map(([id, label]) => <option key={id} value={id}>{roleEmoji(id)} {label}</option>)}
          </select>
        </Field>
        <footer>
          <button type="button" onClick={cancel}>{editing ? 'Cancel' : 'Skip for now'}</button>
          <button class="main" disabled={busy || !role}>{editing ? 'Save changes' : 'Save profile'}</button>
        </footer>
      </form>
    </Modal>
  );
}
