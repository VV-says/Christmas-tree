import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineAt, parseLrc } from '../src/ui/SyncedLyrics.js';

test('reads three decimal places, repeated timestamps and offset', () => {
  const lines = parseLrc('[offset:100]\n[00:04.020][00:02.50]甲\n[00:09.000]乙');
  assert.deepEqual(lines.map(({time, text}) => [Math.round(time * 1000), text]), [[2600, '甲'], [4120, '甲'], [9100, '乙']]);
});

test('selects by timestamp and resets on an audio loop', () => {
  const lines = parseLrc('[00:03]甲\n[00:06.500]乙');
  assert.equal(lineAt(lines, 6.5), 1);
  assert.equal(lineAt(lines, 5), 0);
  assert.equal(lineAt(lines, 0), -1);
});
