export function parseLrc(source) {
  const offset = Number(source.match(/^\[offset:([+-]?\d+)\]/im)?.[1] || 0) / 1000;
  return source.split(/\r?\n/).flatMap(line => {
    const tags = [...line.matchAll(/^((?:\[\d+:\d{2}(?:[.:]\d{1,3})?\])+)/g)];
    if (!tags.length) return [];
    const prefix = tags[0][1];
    const text = line.slice(prefix.length).trim();
    if (!text) return [];
    return [...prefix.matchAll(/\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g)].map(([, m, s, fraction]) => ({
      time: Math.max(0, Number(m) * 60 + Number(s) + Number('0.' + (fraction || 0)) + offset),
      text,
    }));
  }).sort((a, b) => a.time - b.time);
}

export function lineAt(lines, seconds) {
  let low = 0, high = lines.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].time <= seconds) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

export function setupSyncedLyrics({ audio, src, panel, list, toggle, edit, editor, message, dialog }) {
  const key = 'galaxy_slow_song_lyrics_v1';
  let original = '', lines = [], active = -2, visible = false, enabled = true;
  let text = '';
  try { text = localStorage.getItem(key) || ''; } catch {}
  const setLyrics = value => {
    text = value;
    lines = parseLrc(value);
    list.replaceChildren(...lines.map(line => {
      const item = document.createElement('div');
      item.className = 'lyric-line';
      item.textContent = line.text;
      return item;
    }));
    active = -2;
  };
  const update = (treeReady) => {
    const next = treeReady && enabled && lines.length > 0;
    const changed = next !== visible;
    if (changed) {
      panel.hidden = !next;
      visible = next;
      active = -2;
    }
    if (!visible) return false;
    const i = lineAt(lines, audio.currentTime + 0.015);
    if (i === active) return true;
    const jump = changed || (active >= 0 && i < active) || active === -2;
    active = i;
    const center = Math.max(0, i);
    for (let j = 0; j < list.children.length; j++) {
      const item = list.children[j];
      const distance = Math.abs(j - center);
      item.style.opacity = j === i ? '1' : distance <= 1 ? '.48' : distance === 2 ? '.24' : '0';
      item.classList.toggle('current', j === i);
      if (j === i) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
    const item = list.children[center];
    const offset = panel.clientHeight / 2 - (item.offsetTop + item.offsetHeight / 2);
    list.classList.toggle('instant', jump);
    list.style.transform = `translateY(${offset}px)`;
    return true;
  };
  window.addEventListener('resize', () => { active = -2; });
  if (text) setLyrics(text);
  fetch(src).then(res => {
    if (!res.ok) throw new Error('lyrics unavailable');
    return res.text();
  }).then(value => {
    original = value;
    if (!text) setLyrics(original);
  }).catch(() => {
    if (!lines.length) toggle.title = '歌词未加载，可从编辑歌词添加';
  });
  toggle.addEventListener('click', () => {
    enabled = !enabled;
    toggle.setAttribute('aria-pressed', String(enabled));
  });
  edit.addEventListener('click', () => {
    editor.value = text;
    message.textContent = '';
    if (!dialog.open) dialog.showModal();
  });
  dialog.querySelector('[data-save]').addEventListener('click', () => {
    if (!parseLrc(editor.value).length) {
      message.textContent = '请至少输入一行带时间戳的 LRC，例如 [00:12.350]歌词。';
      return;
    }
    setLyrics(editor.value);
    try { localStorage.setItem(key, text); } catch {}
    dialog.close();
  });
  dialog.querySelector('[data-reset]').addEventListener('click', () => {
    editor.value = original;
    message.textContent = '已填回歌曲原歌词，点击保存生效。';
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  return { update };
}
