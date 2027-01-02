import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFirestoreRole, resolveAllowed } from '../src/worker/auth.js';

function makeFetch(roleValue, superAdminUid = 'other') {
  return async url => {
    if (url.includes('/roles/')) {
      return {
        ok: Boolean(roleValue),
        json: async () => ({ fields: roleValue ? { role: { stringValue: roleValue } } : {} }),
      };
    }
    if (url.includes('/app/admin')) {
      return {
        ok: true,
        json: async () => ({ fields: { superAdminUid: { stringValue: superAdminUid } } }),
      };
    }
    return { ok: false, json: async () => ({}) };
  };
}

test('checkFirestoreRole allows leader, super_admin, and app/admin owner while denying member', async () => {
  assert.equal(await checkFirestoreRole('proj', 'u-leader', 'tok', makeFetch('leader')), true);
  assert.equal(await checkFirestoreRole('proj', 'u-sadmin', 'tok', makeFetch('super_admin')), true);
  assert.equal(await checkFirestoreRole('proj', 'u-owner', 'tok', makeFetch('member', 'u-owner')), true);
  assert.equal(await checkFirestoreRole('proj', 'u-member', 'tok', makeFetch('member', 'someone-else')), false);
});

test('resolveAllowed respects email fallback and Firestore role check', async () => {
  const fromEmail = { uid: 'u-email', allowed: true, token: '', project: 'proj' };
  assert.equal(await resolveAllowed(fromEmail, {}, makeFetch('member')), true);

  const fromRole = { uid: 'u-role-leader', allowed: false, token: 'tok', project: 'proj' };
  assert.equal(await resolveAllowed(fromRole, {}, makeFetch('leader')), true);
  assert.equal(fromRole.allowed, true);
});
