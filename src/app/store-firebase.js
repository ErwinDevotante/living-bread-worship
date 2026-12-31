import { initializeApp } from 'firebase/app';
import * as A from 'firebase/auth';
import * as F from 'firebase/firestore';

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
  const friendly = async p => {
    try { return await p; } catch (e) {
      throw new Error({
        'auth/invalid-credential': 'That email and password don\'t match.', 'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
        'auth/weak-password': 'Use at least 6 characters for the password.', 'auth/popup-closed-by-user': 'The Google window was closed before you finished.',
        'auth/unauthorized-domain': 'Add this site\'s address under Authentication, Settings, Authorized domains in Firebase.',
        'auth/operation-not-allowed': 'Turn on this sign-in method in the Firebase console first.',
      }[e.code] || e.message);
    }
  };
  // Offline writes are stored right away and sent later, so don't make the interface wait for the network.
  const write = p => (navigator.onLine ? p : (p.catch(console.error), Promise.resolve()));
  return {
    get: async p => out(await F.getDoc(ref(p))),
    set: (p, d) => write(F.setDoc(ref(p), d)),
    update: (p, d) => write(F.updateDoc(ref(p), ops(d))),
    del: p => write(F.deleteDoc(ref(p))),
    watch: (p, cb, err) => F.onSnapshot(ref(p), s => cb(out(s)), fail(cb, err)),
    watchList: (c, q, cb, err) => F.onSnapshot(F.query(F.collection(fs, c),
      ...(q.where || []).map(w => F.where(...w)), ...(q.order ? [F.orderBy(...q.order)] : []), ...(q.limit ? [F.limit(q.limit)] : [])),
    s => cb(s.docs.map(out)), fail(() => cb([]), err)),
    onAuth: cb => { renamed = () => cb(user(au.currentUser)); A.onAuthStateChanged(au, u => cb(user(u))); },
    google: () => friendly(A.signInWithPopup(au, new A.GoogleAuthProvider())),
    signIn: (e, p) => friendly(A.signInWithEmailAndPassword(au, e, p)),
    signUp: (e, p, n) => friendly((async () => {
      const { user: u } = await A.createUserWithEmailAndPassword(au, e, p);
      if (n) await A.updateProfile(u, { displayName: n });
      await A.sendEmailVerification(u);
      renamed();
    })()),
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
