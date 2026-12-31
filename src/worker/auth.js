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

export async function requireUser(req, env, url) {
  if (env.DEV_NO_AUTH === 'true' && isLocal(url)) return { uid: 'local', email: 'local', allowed: true };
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
  // An unverified email could belong to anyone, so it never counts towards the list.
  const allowed = list.includes('*') || (p.email_verified === true && list.includes(String(p.email).toLowerCase()));
  return { uid: p.sub, email: p.email, allowed };
}

export async function requireAllowed(req, env, url) {
  const u = await requireUser(req, env, url);
  if (!u.allowed) throw new HttpError(403, 'This account can\'t share tracks with the band yet. Ask whoever runs the app to add your email. You can still keep tracks on your device.');
  return u;
}
