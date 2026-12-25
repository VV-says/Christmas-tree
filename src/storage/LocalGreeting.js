// Version 1 is a public, text-only card. Keep these defaults and theme indexes
// stable so old printed QR codes still describe the same card after UI changes.
const themes = ['classicEmerald', 'pinkGold', 'auroraIce', 'violetNebula'];
const title = 'Merry Christmas';
const recipient = 'TO: 亲爱的你';
const message = [
  '圣诞快乐！', '但愿这个冬天，爱与好运同在，', '在无法预料的未来里，',
  '我们平安就好。', '祝眉目舒展，顺问冬安。',
];
const maxLength = 800;
const invalid = () => new Error('祝福链接无效，请重新扫描完整的二维码');
const tooLong = () => new Error('祝福内容过长，请缩短后再生成二维码');
const link = /(?:\/\/|(?:https?|blob|data|javascript|mailto|tel|weixin):|\bwww\.|[a-z0-9-]+\.[a-z]{2,}\b)/i;

function urlFrom(address) {
  try {
    return new URL(address);
  } catch {
    throw invalid();
  }
}

function text(value, limit, countCharacters = false) {
  if (typeof value !== 'string') throw invalid();
  if ((countCharacters ? Array.from(value).length : value.length) > limit) throw tooLong();
  if (link.test(value)) throw new Error('轻量祝福仅支持文字，请去掉链接后重试');
  return value;
}

function card(themeId, greeting, to, lines, sender, fireworkText) {
  if (!themes.includes(themeId) || !Array.isArray(lines)) throw invalid();
  if (lines.length > 12) throw tooLong();
  return {
    greeting: text(greeting, 60).replace(/\s+/g, ' ').trim() || title,
    blessing: {
      to: text(to, 40),
      lines: Array.from(lines, (line) => text(line, 80)),
      sender: text(sender, 16, true).trim().replace(/\s+/g, ' '),
      fireworkText: text(fireworkText, 24, true).trim().replace(/\s+/g, ' '),
    },
    themeId,
    photos: [],
  };
}

function encode(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function localGreetingUrl(tree, address = location.href) {
  const url = urlFrom(address);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw invalid();
  const b = tree?.blessing || {};
  const { themeId, greeting, blessing } = card(
    tree?.themeId, tree?.greeting ?? title, b.to ?? '', b.lines ?? [], b.sender ?? '', b.fireworkText ?? ''
  );
  const { to, lines, sender, fireworkText } = blessing;
  const standard = lines.length === message.length && lines.every((line, i) => line === message[i]);
  const payload = [
    1, themes.indexOf(themeId), greeting === title ? null : greeting,
    to === recipient ? null : to, standard ? null : lines, sender, fireworkText,
  ];
  url.search = '';
  url.hash = 'gift=' + encode(payload);
  if (url.href.length > maxLength) throw tooLong();
  return url.href;
}

export function parseLocalGreeting(address = location.href) {
  const { hash } = urlFrom(address);
  if (!hash.startsWith('#gift=')) return null;
  const code = hash.slice(6);
  if (hash.length > maxLength || !/^[A-Za-z0-9_-]+$/.test(code)) throw invalid();
  let payload;
  try {
    const binary = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(payload) || payload.length !== 7 || payload[0] !== 1 ||
      !Number.isInteger(payload[1]) || encode(payload) !== code) throw invalid();
  const [, index, greeting, to, lines, sender, fireworkText] = payload;
  return card(themes[index], greeting ?? title, to ?? recipient, lines ?? message, sender, fireworkText);
}
