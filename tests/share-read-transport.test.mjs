import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPABASE_URL } from '../src/config/supabase.js';
import { requestSharedSnapshot } from '../src/storage/ShareReadTransport.js';

const shareId = '95c39200-6ebb-4ee8-8fd1-fc323b236d3b';
const read = { action: 'read', shareId };
const snapshot = { greeting: '圣诞快乐', blessing: { to: '', lines: [] }, photos: [] };
const ok = () => Response.json({ snapshot });
const main = SUPABASE_URL + '/functions/v1/tree-share';
const backup = SUPABASE_URL.replace('.supabase.co', '.functions.supabase.co') + '/tree-share';
const pending = () => new Promise(() => {});

test('public read uses one simple POST and strips all management fields', async () => {
  const calls = [];
  const result = await requestSharedSnapshot({ ...read, browserKey: 'private', protocolVersion: 99 }, {
    fetchImpl(url, options) { calls.push({ url, options }); return ok(); },
  });
  assert.deepEqual(result, { snapshot });
  assert.equal(calls.length, 1);
  const [{ url, options }] = calls;
  assert.equal(url, main);
  assert.equal(options.method, 'POST');
  assert.deepEqual(options.headers, { 'Content-Type': 'text/plain;charset=UTF-8' });
  assert.deepEqual(JSON.parse(options.body), { protocolVersion: 1, ...read });
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'error');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.signal.aborted, true);
});

test('invalid identifiers and writes never go to the public reader', async () => {
  let calls = 0;
  for (const input of [null, { ...read, action: 'revoke' }, { ...read, shareId: [shareId] },
    { ...read, shareId: shareId.replace('4ee8', '1ee8') }, { ...read, shareId: 'abc' }]) {
    await assert.rejects(requestSharedSnapshot(input, {
      fetchImpl() { calls++; return ok(); },
    }), { status: 400 });
  }
  assert.equal(calls, 0);
});

test('network errors, gateway pages, 5xx and malformed snapshots immediately use the backup', async () => {
  for (const fail of [
    () => { throw new TypeError('network'); },
    () => new Response('blocked', { status: 403 }),
    () => Response.json({ code: 'NOT_FOUND' }, { status: 404 }),
    () => Response.json({ error: 'server error' }, { status: 503 }),
    () => new Response('<html>'),
    () => Response.json({ snapshot: { photos: [{ url: '' }] } }),
  ]) {
    const calls = [];
    const result = await requestSharedSnapshot(read, {
      hedgeMs: 10_000, timeoutMs: 1000,
      fetchImpl(url) { calls.push(url); return url === main ? fail() : ok(); },
    });
    assert.deepEqual(calls, [main, backup]);
    assert.deepEqual(result, { snapshot });
  }
});

test('a definite application error stops at the first route and retains its status', async () => {
  const message = '这份星河圣诞树尚未分享或已失效';
  const calls = [];
  await assert.rejects(requestSharedSnapshot(read, {
    fetchImpl(url) { calls.push(url); return Response.json({ error: message }, { status: 404 }); },
  }), { status: 404, message });
  assert.deepEqual(calls, [main]);
});

test('a stalled response body does not block the backup and the losing request is cancelled', async () => {
  const calls = [];
  const result = await requestSharedSnapshot(read, {
    hedgeMs: 5, timeoutMs: 1000,
    fetchImpl(url, options) {
      calls.push({ url, signal: options.signal });
      return url === main ? { ok: true, json: pending } : ok();
    },
  });
  assert.deepEqual(result, { snapshot });
  assert.deepEqual(calls.map(call => call.url), [main, backup]);
  assert.ok(calls.every(call => call.signal.aborted));
});

test('a failed backup does not cancel a primary read still in progress', async () => {
  const primary = Promise.withResolvers();
  const calls = [];
  const result = await requestSharedSnapshot(read, {
    hedgeMs: 5, timeoutMs: 1000,
    fetchImpl(url) {
      calls.push(url);
      if (url === main) return primary.promise;
      setImmediate(() => primary.resolve(ok()));
      throw new TypeError('network');
    },
  });
  assert.deepEqual(result, { snapshot });
  assert.deepEqual(calls, [main, backup]);
});

test('both transports failing produces one retryable error, not a fabricated tree', async () => {
  const calls = [];
  await assert.rejects(requestSharedSnapshot(read, {
    fetchImpl(url) { calls.push(url); throw new TypeError('network'); },
  }), { status: 0, message: /重试/ });
  assert.deepEqual(calls, [main, backup]);
});

test('the shared deadline covers response bodies even for fetch implementations that ignore abort', async () => {
  const signals = [];
  await assert.rejects(requestSharedSnapshot(read, {
    hedgeMs: 5, timeoutMs: 40,
    fetchImpl(url, { signal }) {
      signals.push(signal);
      return { ok: true, json: pending };
    },
  }), { status: 0, message: /超时/ });
  assert.equal(signals.length, 2);
  assert.ok(signals.every(signal => signal.aborted));
});
