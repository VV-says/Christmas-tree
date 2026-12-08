import assert from 'node:assert/strict';
import test from 'node:test';
import { setupBackgroundMusic } from '../src/ui/BackgroundMusic.js';

function setup() {
  const container = { hidden: true };
  const button = new EventTarget();
  button.attributes = new Map();
  button.setAttribute = (name, value) => button.attributes.set(name, value);
  button.classList = { toggle() {} };
  const audio = new EventTarget();
  audio.paused = true;
  audio.getAttribute = (name) => audio[name] ?? null;
  audio.pause = () => {
    audio.paused = true;
    audio.dispatchEvent(new Event('pause'));
  };
  audio.play = async () => {
    audio.paused = false;
    audio.dispatchEvent(new Event('playing'));
  };
  const label = { textContent: '' };
  const status = { textContent: '' };
  const src = '/example/audio/track.wav';
  setupBackgroundMusic({ container, audio, button, label, status, src });
  const click = () => button.dispatchEvent(new Event('click'));
  return { container, audio, button, label, status, src, click };
}

test('starts silent, loads only on click, and can pause and resume', () => {
  const { container, audio, button, label, src, click } = setup();
  assert.equal(container.hidden, false);
  assert.equal(audio.src, undefined);
  assert.equal(label.textContent, '播放音乐');
  click();
  assert.equal(audio.src, src);
  assert.equal(button.attributes.get('aria-pressed'), 'true');
  click();
  assert.equal(audio.paused, true);
  assert.equal(label.textContent, '播放音乐');
  click();
  assert.equal(audio.paused, false);
});

test('reports a blocked play, then clears the message after retry', async () => {
  const { audio, label, status, click } = setup();
  const play = audio.play;
  audio.play = async () => { throw new DOMException('Blocked', 'NotAllowedError'); };
  click();
  await Promise.resolve();
  assert.match(status.textContent, /浏览器限制/);
  assert.equal(label.textContent, '重试音乐');
  audio.play = play;
  click();
  assert.equal(status.textContent, '');
  assert.equal(label.textContent, '暂停音乐');
});

test('cancels a pending playback without turning its abort into a failure', async () => {
  const { audio, label, status, click } = setup();
  let abort;
  audio.play = () => new Promise((_, reject) => { abort = reject; });
  click();
  assert.equal(label.textContent, '取消播放');
  click();
  abort(new DOMException('Paused', 'AbortError'));
  await Promise.resolve();
  assert.equal(status.textContent, '');
  assert.equal(label.textContent, '播放音乐');
});
