import { createRemoteJWKSet, jwtVerify } from 'jose';

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const isLocal = url => ['localhost', '127.0.0.1'].includes(url.hostname);

export function firebaseConfig(env) {
  let c = env.FIREBASE_CONFIG;
  try { if (typeof c === 'string') c = c ? JSON.parse(c) : null; } catch { return null; }
  return c?.apiKey && c.projectId ? c : null;
}

const roleCache = new Map();
const ROLE_TTL_MS = 60_000;

export async function checkFirestoreRole(project, uid, token, fetchImpl = globalThis.fetch) {
  if (!project || !uid || !token) return false;
  const key = `${project}:${uid}`;
  const hit = roleCache.get(key);
  if (hit && Date.now() - hit.at < ROLE_TTL_MS) return hit.allowed;
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${token}` };
  let allowed = false;
  try {
    const [roleRes, adminRes] = await Promise.all([
      fetchImpl(`${base}/roles/${encodeURIComponent(uid)}`, { headers }),
      fetchImpl(`${base}/app/admin`, { headers }),
    ]);
    if (roleRes.ok) {
      const doc = await roleRes.json();
      const role = doc?.fields?.role?.stringValue || '';
      if (role === 'super_admin' || role === 'leader') allowed = true;
    }
    if (!allowed && adminRes.ok) {
      const doc = await adminRes.json();
      if (doc?.fields?.superAdminUid?.stringValue === uid) allowed = true;
    }
  } catch {
    allowed = false;
  }
  roleCache.set(key, { allowed, at: Date.now() });
  return allowed;
}

export async function requireUser(req, env, url) {
  if (env.DEV_NO_AUTH === 'true' && isLocal(url)) return { uid: 'local', email: 'local', allowed: true, token: '' };
  const project = firebaseConfig(env)?.projectId;
  if (!project) throw new HttpError(503, 'Firebase is not set up yet. Add FIREBASE_CONFIG in wrangler.jsonc.');
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!token) throw new HttpError(401, 'Sign in first.');
  let p;
  try {
    ({ payload: p } = await jwtVerify(token, keys, { issuer: `https://securetoken.google.com/${project}`, audience: project, algorithms: ['RS256'] }));
  } catch { throw new HttpError(401, 'Your session has expired. Sign in again.'); }
  if (!p.sub) throw new HttpError(401, 'Sign in first.');
  const list = (env.ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  // An unverified email could belong to anyone, so it never counts towards the email fallback list.
  const emailAllowed = list.includes('*') || (p.email_verified === true && list.includes(String(p.email).toLowerCase()));
  return { uid: p.sub, email: p.email, allowed: emailAllowed, token, project };
}

export async function resolveAllowed(u, env, fetchImpl = globalThis.fetch) {
  if (u.allowed) return true;
  if (!u.token || !u.project) return false;
  const roleOk = await checkFirestoreRole(u.project, u.uid, u.token, fetchImpl);
  if (roleOk) u.allowed = true;
  return u.allowed;
}

export async function requireAllowed(req, env, url, fetchImpl = globalThis.fetch) {
  const u = await requireUser(req, env, url);
  const ok = await resolveAllowed(u, env, fetchImpl);
  if (!ok) throw new HttpError(403, 'This account can\'t share tracks with the band yet. Ask a Leader or Super Admin to update your role. You can still keep tracks on your device.');
  return u;
}
