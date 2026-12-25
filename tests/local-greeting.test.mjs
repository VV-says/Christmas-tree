import assert from 'node:assert/strict';
import test from 'node:test';
import { localGreetingUrl, parseLocalGreeting } from '../src/storage/LocalGreeting.js';

const base = 'https://vv-says.github.io/Christmas-tree/';
const tree = {
  greeting: '圣诞快乐🎄',
  themeId: 'classicEmerald',
  blessing: { to: '小雪', lines: ['冬至有暖阳', '', '愿来年皆如愿✨'], sender: 'vv', fireworkText: '常欢喜' },
};
const asGift = payload => base + '#gift=' + Buffer.from(JSON.stringify(payload)).toString('base64url');

test('a text-only greeting round-trips across all four themes, without reading photos or making a request', () => {
  for (const themeId of ['classicEmerald', 'pinkGold', 'auroraIce', 'violetNebula']) {
    const card = { ...tree, themeId };
    const url = localGreetingUrl({
      ...card, get photos() { throw new Error('unexpected photo access'); },
      browserKey: 'secret', url: 'https://private.example', captureTree() { throw new Error(); },
      blessing: { ...card.blessing, attachment: 'private.png' },
    }, base + '?s=secret&from=wx#old');
    assert.match(url, /^https:\/\/vv-says\.github\.io\/Christmas-tree\/#gift=[\w-]+$/);
    assert.equal(url, localGreetingUrl(card, base));
    assert.deepEqual(parseLocalGreeting(url), { ...card, photos: [] });
  }
});

test('the standard greeting uses a short stable code and does not need compression support', () => {
  const defaultTree = {
    themeId: 'pinkGold', greeting: 'Merry Christmas',
    blessing: {
      to: 'TO: 亲爱的你',
      lines: ['圣诞快乐！', '但愿这个冬天，爱与好运同在，', '在无法预料的未来里，', '我们平安就好。', '祝眉目舒展，顺问冬安。'],
    },
  };
  const url = localGreetingUrl(defaultTree, base);
  assert.ok(url.length < 100);
  assert.deepEqual(parseLocalGreeting(url), {
    ...defaultTree, blessing: { ...defaultTree.blessing, sender: '', fireworkText: '' }, photos: [],
  });
  assert.deepEqual(parseLocalGreeting(localGreetingUrl({ themeId: 'pinkGold' }, base)).blessing.lines, []);
});

test('regular and existing cloud links do not trigger a local greeting', () => {
  for (const suffix of ['', '?s=id', '#hello', '?gift=not-a-card', '#other=1&gift=test']) {
    assert.equal(parseLocalGreeting(base + suffix), null);
  }
});

test('oversized content and unapproved fields cannot be smuggled into the code', () => {
  const make = part => localGreetingUrl({ ...tree, blessing: { ...tree.blessing, ...part } }, base);
  for (const part of [
    { lines: Array(13).fill('a') }, { lines: ['字'.repeat(81)] }, { to: '字'.repeat(41) },
    { sender: '🎅'.repeat(17) }, { fireworkText: '字'.repeat(25) }, { lines: Array(5).fill('字'.repeat(60)) },
  ]) assert.throws(() => make(part), /过长/);
  assert.equal(parseLocalGreeting(make({ sender: '🎅'.repeat(16) })).blessing.sender, '🎅'.repeat(16));
  assert.throws(() => localGreetingUrl({ ...tree, greeting: 'x'.repeat(61) }, base), /过长/);
  assert.throws(() => localGreetingUrl({ ...tree, themeId: '__proto__' }, base), /无效/);
  assert.throws(() => localGreetingUrl(tree, 'https://account:secret@example.test/'), /无效/);
  for (const address of ['https://example.com', 'data:image/jpeg;base64,ABC', '//example.org', 'javascript:alert(1)']) {
    assert.throws(() => make({ lines: [address] }), /链接/);
  }
});

test('rejects damaged, oversized, noncanonical and malformed user-supplied gift payloads', () => {
  const payload = [1, 2, '标题', '你', ['平安'], '我', '烟花'];
  for (const url of [
    'broken', base + '#gift=', base + '#gift=$#', base + '#gift=' + 'x'.repeat(900),
    base + '#gift=_w', base + '#gift=e30', asGift(payload) + '=', asGift({ ...tree }),
    asGift([...payload, 'photo.jpg']), asGift([2, ...payload.slice(1)]),
    asGift([1, '1', ...payload.slice(2)]), asGift([1, 4, ...payload.slice(2)]),
    asGift([1, 0, '', '', [{}], '', '']), asGift([1, 0, '', '', ['https://private.example/a.jpg'], '', '']),
  ]) assert.throws(() => parseLocalGreeting(url), /链接/);
});
