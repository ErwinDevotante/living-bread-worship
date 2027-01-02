import { initializeApp } from 'firebase/app';
import * as A from 'firebase/auth';
import * as F from 'firebase/firestore';
import { lastSynced, net } from './store.js';

export async function create(config) {
  const app = initializeApp(config);
  const au = A.getAuth(app);
  const fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  const ref = p => F.doc(fs, p);
  const out = s => (s.exists() ? { id: s.id, ...s.data() } : null);
  const ops = d => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v?.__op === 'union' ? F.arrayUnion(v.v) : v?.__op === 'remove' ? F.arrayRemove(v.v) : v?.__op === 'drop' ? F.deleteField() : v]));
  let renamed = () => {};
  const user = u => u && { uid: u.uid, name: u.displayName || u.email?.split('@')[0] || 'Someone', email: u.email, verified: u.emailVerified };
  const fail = (cb, err) => e => { console.error(e); err ? err(e) : cb(null); };
  const NOMATCH = 'That email and password don\'t match. If you joined with Google, use the Google button.';
  const friendly = async p => {
    try { return await p; } catch (e) {
      throw new Error({
        'auth/invalid-credential': NOMATCH, 'auth/wrong-password': NOMATCH, 'auth/user-not-found': NOMATCH, 'auth/email-already-in-use': 'That email already has an account. Sign in instead, with Google if that\'s how you joined.',
        'auth/invalid-email': 'That email address doesn\'t look right.', 'auth/network-request-failed': 'Couldn\'t reach the sign-in service. Check your connection and try again.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
        'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, or use your email.', 'auth/cancelled-popup-request': 'The Google window was closed before you finished.', 'auth/user-disabled': 'This account has been turned off.',
        'auth/weak-password': 'Use at least 6 characters for the password.', 'auth/popup-closed-by-user': 'The Google window was closed before you finished.',
        'auth/unauthorized-domain': 'Add this site\'s address under Authentication, Settings, Authorized domains in Firebase.',
        'auth/operation-not-allowed': 'Turn on this sign-in method in the Firebase console first.',
      }[e.code] || e.message);
    }
  };
  // Offline writes are stored right away and sent later, so don't make the interface wait for the network.
  // On weak Wi-Fi the answer can take minutes, so after a moment the app carries on. If the server refuses later, it says so.
  const write = p => { let waiting = true; p.catch(e => { console.error(e); if (!waiting) dispatchEvent(new CustomEvent('livingbread:refused', { detail: e })); }); return Promise.race([p, new Promise(ok => setTimeout(ok, navigator.onLine && net.get() ? 2500 : 60))]).finally(() => { waiting = false; }); };
  let offTimer = null;
  const reach = (s, empty) => {
    if (!s.metadata.fromCache) {
      clearTimeout(offTimer); offTimer = null;
      lastSynced.set(Date.now());
      net.set(true);
      return;
    }
    if (!navigator.onLine) {
      clearTimeout(offTimer); offTimer = null;
      net.set(false);
      return;
    }
    // Navigation can briefly emit empty local-cache snapshots before the server answers.
    if (empty && net.get() && !offTimer) {
      offTimer = setTimeout(() => {
        offTimer = null;
        if (!navigator.onLine) net.set(false);
        else probe();
      }, 1500);
    }
  };
  // Waits quietly for the first answer that comes from the server itself, then confirms reachability.
  let probing = null;
  const probe = () => {
    probing?.();
    const u = au.currentUser;
    const seen = s => {
      if (!s.metadata.fromCache) {
        probing?.(); probing = null;
        lastSynced.set(Date.now());
        net.set(true);
      }
    };
    const quiet = () => { probing = null; if (!navigator.onLine) net.set(false); };
    probing = F.onSnapshot(u ? ref(`users/${u.uid}/device/check`) : F.query(F.collection(fs, 'songs'), F.where('public', '==', true), F.limit(1)), { includeMetadataChanges: true }, seen, quiet);
  };
  return {
    get: async p => out(await F.getDoc(ref(p))),
    set: (p, d, o) => write(o ? F.setDoc(ref(p), d, o) : F.setDoc(ref(p), d)),
    update: (p, d) => write(F.updateDoc(ref(p), ops(d))),
    del: p => write(F.deleteDoc(ref(p))),
    watch: (p, cb, err) => F.onSnapshot(ref(p), s => { reach(s, !s.exists()); cb(out(s)); }, fail(cb, err)),
    watchList: (c, q, cb, err) => F.onSnapshot(F.query(F.collection(fs, c),
      ...(q.where || []).map(w => F.where(...w)), ...(q.order ? [F.orderBy(...q.order)] : []), ...(q.limit ? [F.limit(q.limit)] : [])),
    s => { reach(s, s.empty); cb(s.docs.map(out)); }, fail(() => cb([]), err)),
    onAuth: cb => { renamed = () => cb(user(au.currentUser)); A.onAuthStateChanged(au, u => cb(user(u))); },
    google: () => friendly(A.signInWithPopup(au, new A.GoogleAuthProvider())),
    signIn: (e, p) => friendly(A.signInWithEmailAndPassword(au, e, p)),
    signUp: (e, p, n) => friendly((async () => {
      const { user: u } = await A.createUserWithEmailAndPassword(au, e, p);
      // The account exists from here on, so a problem with the name or the email must not look like a failed sign-up.
      if (n) await A.updateProfile(u, { displayName: n }).catch(console.warn);
      renamed();
      return A.sendEmailVerification(u).then(() => true, e => { console.warn(e); return false; });
    })()),
    verify: () => friendly(A.sendEmailVerification(au.currentUser)),
    reset: e => friendly(A.sendPasswordResetEmail(au, e)),
    rename: async n => { await A.updateProfile(au.currentUser, { displayName: n }); renamed(); },
    signOut: () => A.signOut(au),
    token: async () => {
      const u = au.currentUser;
      if (!u) return '';
      // Someone who just verified their email needs a fresh token before the server believes it.
      if (!u.emailVerified) { await u.reload().catch(() => {}); return au.currentUser.getIdToken(au.currentUser.emailVerified); }
      return u.getIdToken();
    },
  };
}
