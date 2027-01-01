import { useState } from 'preact/hooks';
import { auth, db, isLocal } from './store.js';
import { Field, Modal, attempt, prefs, setPref, toast, user } from './ui.jsx';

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

export function ProfileSetup({ profile, onDone }) {
  const u = user.use();
  const [name, setName] = useState(profile?.name || u?.name || '');
  const [role, setRole] = useState(profile?.role || '');
  const [role2, setRole2] = useState(profile?.role2 || '');
  const [busy, setBusy] = useState(false);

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
        name: cleanName,
        role,
        role2: role2 || '',
        updatedAt: Date.now(),
      });
      if (role === 'vocals' || role === 'lyrics') {
        setPref({ instrument: 'all' });
      } else {
        setPref({ instrument: roleToInstrument(role) });
      }
      localStorage.setItem('livingbread:onboarded:' + u.uid, '1');
      toast(`Welcome, ${cleanName.split(' ')[0]}!`);
      onDone?.();
    } finally {
      setBusy(false);
    }
  });

  const skip = () => {
    if (u?.uid) localStorage.setItem('livingbread:onboarded:' + u.uid, '1');
    onDone?.();
  };

  return (
    <Modal title="Welcome to the team" onClose={skip} busy={busy}>
      <p class="quiet">Set your display name and what you serve on so setlists and chord views fit you right away.</p>
      <form onSubmit={save}>
        <Field label="Display name / username">
          <input required autoFocus value={name} onInput={e => setName(e.target.value)} placeholder="Your name" />
        </Field>
        <Field label="Primary role">
          <select required value={role} onChange={e => setRole(e.target.value)}>
            <option value="">Select your instrument or role…</option>
            {TEAM_ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <Field label="Secondary role (optional)">
          <select value={role2} onChange={e => setRole2(e.target.value)}>
            <option value="">None</option>
            {TEAM_ROLES.filter(([id]) => id !== role).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <footer>
          <button type="button" onClick={skip}>Skip for now</button>
          <button class="main" disabled={busy || !role}>Save profile</button>
        </footer>
      </form>
    </Modal>
  );
}
