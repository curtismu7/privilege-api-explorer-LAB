// The in-process mock binds a random port at every start, while saved connections persist on disk. A connection created as the mock must
// survive a restart as the mock: re-pointed at the new mock origin, never sent its credentials to the old loopback port (which may by now be
// a different local listener), and never shown as a Real console. Runs under the REAL netguard (src/netguard.js).
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { installNetguard } from '../src/netguard.js';
import { startApp, tmpDir, withMockUrl } from './helpers.js';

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
