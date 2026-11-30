// The in-process mock binds a random port at every start, while saved connections persist on disk. A connection created as the mock must
// survive a restart as the mock: re-pointed at the new mock origin, never sent its credentials to the old loopback port (which may by now be
// a different local listener), and never shown as a Real console. Runs under the REAL netguard (src/netguard.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { createMock, isLegacyMockRecord, MOCK_PRESET } from '../src/mock.js';
import { installNetguard } from '../src/netguard.js';
import { startApp, TENANT, tmpDir, withMockUrl } from './helpers.js';

// First run: save a connection created against the mock, then stop. Returns the data dir, the saved id and the dead mock's origin.
async function firstRun(dir) {
  const s1 = await startApp({ dir });
  try {
    const created = await s1.call('POST', '/api/connections', withMockUrl(s1));
    assert.equal(created.status, 201, created.text);
    return { id: created.json.id, stale: s1.mock.base };
  } finally { await s1.close(); }
}
// Something else now listening on the old mock port: it records every request it receives (headers included).
async function listenOn(base) {
  const seen = [];
  const server = http.createServer((q, r) => { seen.push({ url: q.url, headers: q.headers }); r.end('{}'); });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(Number(new URL(base).port), '127.0.0.1', res); });
  return { seen, close: () => new Promise((r) => server.close(r)) };
}
const usersOp = async (s) => (await s.call('GET', '/api/spec?q=users')).json.operations.find((o) => o.method === 'GET' && o.path === '/api/{ObjectMeta.Tenant}/v1/users');

for (const mode of ['real', 'mock']) {
  test(`after a restart (new mock port) a saved mock connection is re-pointed before the call, in ${mode}: the old port gets nothing`, async () => {
    const dir = tmpDir();
    const { id, stale } = await firstRun(dir);
    const other = await listenOn(stale);
    const guard = installNetguard();
    const s2 = await startApp({ dir });
    try {
      assert.notEqual(s2.mock.base, stale, 'the restarted mock is on another port');
      assert.equal((await s2.call('POST', '/api/mode', { source: mode })).json.source, mode);
      const op = await usersOp(s2);
      const r = await s2.call('POST', `/api/connections/${id}/call`, { opId: op.id, values: {} });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(other.seen, [], 'the old port received no request, so no API key or secret');
      const listed = (await s2.call('GET', '/api/connections')).json.connections.find((c) => c.id === id);
      assert.equal(listed.mock, true, 'still listed as the mock');
      assert.equal(listed.url, s2.mock.base, 'pointed at the current mock origin');
      assert.deepEqual(guard.attempts, []);
    } finally { guard.restore(); await s2.close(); await other.close(); }
  });
}

test('after a restart the saved mock connection is listed as the mock at the current origin, not as a Real console', async () => {
  const dir = tmpDir();
  const { id, stale } = await firstRun(dir);
  const s2 = await startApp({ dir });
  try {
    assert.equal(s2.app.locals.store.get(id).mock, true, 'the flag was saved on disk by the first run');
    const listed = (await s2.call('GET', '/api/connections')).json.connections.find((c) => c.id === id);
    assert.notEqual(s2.mock.base, stale);
    assert.equal(listed.mock, true);
    assert.equal(listed.url, s2.mock.base);
  } finally { await s2.close(); }
});

test('a page cannot mark a Real connection as the mock: the flag is set by the server from the mock origin only', async () => {
  const s = await startApp();
  try {
    const r = await s.call('POST', '/api/connections', { ...withMockUrl(s, { url: 'http://127.0.0.1:1' }), mock: true });
    assert.equal(r.status, 201, r.text);
    assert.equal(s.app.locals.store.get(r.json.id).mock, undefined);
    assert.equal(r.json.mock, false);
  } finally { await s.close(); }
});

// ---- legacy records: saved by an earlier build, before the `mock: true` flag existed ----
// What that build wrote for "Add mock console connection": no `mock` field, the preset's label, the mock tenant and demo pair, the dead port.
const LEGACY_ID = 'legacy-mock';
const OWN_ID = 'own-console';
function writeLegacy(dir, records) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const all = {};
  for (const r of records) all[r.id] = { kind: 'privilege', createdAt: '2026-11-01T00:00:00.000Z', allowWrites: false, ...r };
  fs.writeFileSync(path.join(dir, 'connections.json'), JSON.stringify(all, null, 2), { mode: 0o600 });
}
const legacyMock = (stale, id = LEGACY_ID) => ({ id, label: MOCK_PRESET.label, url: stale, tenant: TENANT, apiKey: MOCK_PRESET.apiKey, apiSecret: MOCK_PRESET.apiSecret });
const ownConsole = (url, id = OWN_ID) => ({ id, label: 'My local console', url, tenant: TENANT, apiKey: 'own-key-xyz', apiSecret: 'own-secret-xyz' });
const stalePort = async () => { const m = createMock(); await m.start(); const b = m.base; await m.stop(); return b; };

for (const mode of ['real', 'mock']) {
  test(`legacy mock record (no flag, mock preset identity, stale port) is migrated and re-pointed in ${mode}: the old port gets nothing`, async () => {
    const dir = tmpDir();
    const stale = await stalePort();
    writeLegacy(dir, [legacyMock(stale)]);
    const other = await listenOn(stale);
    const guard = installNetguard();
    const s = await startApp({ dir });
    try {
      assert.notEqual(s.mock.base, stale);
      assert.equal((await s.call('POST', '/api/mode', { source: mode })).json.source, mode);
      const rec = s.app.locals.store.get(LEGACY_ID);
      assert.equal(rec.mock, true, 'flagged on disk before the first request');
      assert.equal(rec.url, s.mock.base, 're-pointed at the current mock');
      const op = await usersOp(s);
      const r = await s.call('POST', `/api/connections/${LEGACY_ID}/call`, { opId: op.id, values: {} });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(other.seen, [], 'the old port received no request, so no API key or secret');
      assert.deepEqual(guard.attempts, []);
    } finally { guard.restore(); await s.close(); await other.close(); }
  });
}

test('a user\'s own loopback console (other name, id and credentials) is not migrated and not re-pointed', async () => {
  const dir = tmpDir();
  const stale = await stalePort();
  // Near-misses too: the preset label with own credentials, the preset credentials with own label, the preset identity on a Real-style https origin.
  const ids = [OWN_ID, 'own-console-preset-label', 'preset-creds-own-label', 'preset-identity-https'];
  writeLegacy(dir, [
    ownConsole(stale),
    { ...ownConsole(stale, ids[1]), label: MOCK_PRESET.label },
    { ...legacyMock(stale, ids[2]), label: 'My local console' },
    legacyMock('https://127.0.0.1:8643', ids[3]),
  ]);
  const before = fs.readFileSync(path.join(dir, 'connections.json'), 'utf8');
  const s = await startApp({ dir });
  try {
    for (const id of ids) {
      const rec = s.app.locals.store.get(id);
      assert.equal(rec.mock, undefined, `${id} not flagged`);
      assert.equal(rec.url, id === ids[3] ? 'https://127.0.0.1:8643' : stale, `${id} not re-pointed`);
      const listed = (await s.call('GET', '/api/connections')).json.connections.find((c) => c.id === id);
      assert.equal(listed.mock, false, `${id} stays Real`);
    }
    assert.equal(fs.readFileSync(path.join(dir, 'connections.json'), 'utf8'), before, 'the file is byte-identical');
  } finally { await s.close(); }
});

test('the legacy migration is idempotent: a second start changes nothing', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'connections.json');
  const stale = await stalePort();
  writeLegacy(dir, [legacyMock(stale), ownConsole(stale)]);
  const keep = createMock(); await keep.start(); // one mock origin across both starts, so the second has nothing to re-point
  try {
    const s1 = await startApp({ dir, mock: keep });
    await s1.close();
    const afterFirst = fs.readFileSync(file, 'utf8');
    assert.equal(JSON.parse(afterFirst)[LEGACY_ID].mock, true);
    assert.equal(JSON.parse(afterFirst)[LEGACY_ID].url, keep.base);
    const mtime = fs.statSync(file).mtimeMs;
    const s2 = await startApp({ dir, mock: keep });
    try {
      assert.equal(s2.app.locals.store.flagMock(isLegacyMockRecord), 0, 'nothing left to flag');
      assert.equal(fs.readFileSync(file, 'utf8'), afterFirst, 'the file is unchanged');
      assert.equal(fs.statSync(file).mtimeMs, mtime, 'and was not rewritten');
      assert.equal(s2.app.locals.store.get(OWN_ID).mock, undefined);
    } finally { await s2.close(); }
  } finally { await keep.stop(); }
});

test('the identity the migration matches is what the page and /api/mock-url save', async () => {
  const web = fs.readFileSync(new URL('../../web/src/pages/Connections.jsx', import.meta.url), 'utf8');
  assert.ok(web.includes(`label: "${MOCK_PRESET.label}"`), 'Connections.jsx saves the preset label');
  const s = await startApp();
  try {
    await s.call('POST', '/api/mode', { source: 'mock' });
    const mu = (await s.call('GET', '/api/mock-url')).json;
    assert.deepEqual([mu.tenant, mu.apiKey, mu.apiSecret], [TENANT, MOCK_PRESET.apiKey, MOCK_PRESET.apiSecret]);
    const created = await s.call('POST', '/api/connections', { kind: 'privilege', label: MOCK_PRESET.label, url: mu.base, tenant: mu.tenant, apiKey: mu.apiKey, apiSecret: mu.apiSecret });
    const { mock: _flag, ...legacyShape } = s.app.locals.store.get(created.json.id);
    assert.equal(isLegacyMockRecord(legacyShape), true, 'a fresh preset record, minus the flag, is what the migration matches');
  } finally { await s.close(); }
});
