export function setupBackgroundMusic({ container, audio, button, label, status, src, autoplay = false }) {
  let pending = false;
  let playing = false;
  let failed = false;
  let request = 0;
  audio.volume = 0.45;

  function sync() {
    button.setAttribute('aria-pressed', String(playing));
    button.classList.toggle('active', playing);
    label.textContent = playing ? '暂停音乐' : pending ? '取消播放' : failed ? '重试音乐' : '播放音乐';
    button.title = label.textContent;
  }

  function reportFailure(message) {
    request += 1;
    pending = false;
    playing = false;
    failed = true;
    status.textContent = message;
    sync();
  }

  audio.addEventListener('playing', () => {
    if (audio.paused) return;
    pending = false;
    playing = true;
    status.textContent = '';
    sync();
  });
  audio.addEventListener('pause', () => {
    if (!audio.paused) return;
    request += 1;
    pending = false;
    playing = false;
    sync();
  });
  audio.addEventListener('error', () => reportFailure('音乐无法加载，请重试。'));

  button.addEventListener('click', () => {
    if (pending || !audio.paused) {
      request += 1;
      pending = false;
      playing = false;
      audio.pause();
      sync();
      return;
    }
    play();
  });

  async function play() {
    const id = ++request;
    if (!audio.getAttribute('src') || failed) audio.src = src;
    failed = false;
    pending = true;
    status.textContent = '';
    sync();
    try {
      // Keep play() in the actual click, including on mobile browsers.
      await audio.play();
      if (id !== request) return;
      pending = false;
      playing = !audio.paused;
      sync();
    } catch (error) {
      if (id !== request) return;
      reportFailure(error?.name === 'NotAllowedError' ? '浏览器限制有声自动播放，点击即可开启。' : '音乐无法播放，请重试。');
    }
  }

  sync();
  container.hidden = false;
  if (autoplay) play();
}
