import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSharedPhotos } from '../src/storage/SharedPhotos.js';
import { SUPABASE_URL } from '../src/config/supabase.js';

const signed = SUPABASE_URL + '/storage/v1/object/sign/tree-share-photos/test/file.jpg?token=mock%2Etoken';
const backup = signed.replace('.supabase.co', '.storage.supabase.co');
const jpeg = () => new Response(new Uint8Array([255,216,255,217]), { headers: { 'Content-Type': 'image/jpeg' } });

test('one signed photo download is shared by duplicate references and retries the same project only', async () => {
  const requests = [], items = [];
  const missing = await loadSharedPhotos([{id:'1',url:signed}, {id:'2',url:signed}], photo => items.push(photo), {
    fetchImpl: async (url, options) => {
      requests.push(url);
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      return url === signed ? new Response('network error') : jpeg();
    },
  });
  assert.deepEqual(requests, [signed, backup]);
  assert.deepEqual(missing, []);
  assert.deepEqual(items.map(x => x.id), ['1','2']);
  assert.match(items[0].url, /^blob:/);
  assert.equal(items[0].url, items[1].url);
  URL.revokeObjectURL(items[0].url);
});

test('invalid, foreign, unsigned or oversized photos do not block the other photos', async () => {
  const bad = ['data:,bad', signed.replace('.co/', '.co.evil.test/'), signed.split('?')[0],
    signed.replace('tree-share-photos', 'other'), signed + 'big'];
  const calls = [], ready = [];
  const missing = await loadSharedPhotos([...bad, signed].map((url,id) => ({url,id})), item => ready.push(item), {
    fetchImpl: async url => {
      calls.push(url);
      return url.endsWith('big') ? new Response(new Uint8Array(307201), {headers:{'Content-Type':'image/jpeg'}}) : jpeg();
    },
  });
  assert.equal(calls.length, 3);
  assert.equal(ready.length, 1);
  assert.deepEqual(missing.map(x => x.id).sort(), [0,1,2,3,4]);
  URL.revokeObjectURL(ready[0].url);
});

test('a stalled download is aborted and the alternate Storage host is tried', async () => {
  const calls = [], ready = [];
  const missing = await loadSharedPhotos([{id:'one', url:signed}], item => ready.push(item), {
    timeoutMs: 10,
    fetchImpl: (url, {signal}) => {
      calls.push(url);
      if (url === backup) return jpeg();
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    },
  });
  assert.deepEqual(missing, []);
  assert.deepEqual(calls, [signed, backup]);
  URL.revokeObjectURL(ready[0].url);
});
