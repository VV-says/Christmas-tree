import { SUPABASE_URL } from '../config/supabase.js';

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readError(message, status = 0) {
  return Object.assign(new Error(message), { status });
}

// Both addresses belong to the same Supabase project. Never derive a second
// hostname from a custom domain or from a parameter in the shared link.
function readEndpoints() {
  const base = SUPABASE_URL.replace(/\/+$/, '');
  if (!base) throw readError('这个站点尚未配置云端照片分享。');
  const urls = [base + '/functions/v1/tree-share'];
  const hosted = /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(base);
  if (hosted) urls.push('https://' + hosted[1] + '.functions.supabase.co/tree-share');
  return urls;
}

export async function requestSharedSnapshot(input, {
  fetchImpl = globalThis.fetch, hedgeMs = 2600, timeoutMs = 14500,
} = {}) {
  const { action, shareId } = input || {};
  if (action !== 'read' || typeof shareId !== 'string' || !uuidV4.test(shareId)) {
    throw readError('分享链接无效，请扫描完整的二维码', 400);
  }

  const urls = readEndpoints();
  const controller = new AbortController();
  // This public read accepts JSON as plain text. No API key, cookies or
  // management secrets are needed, and WeChat can skip the OPTIONS round trip.
  const options = {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ protocolVersion: 1, action: 'read', shareId }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: controller.signal,
  };

  return new Promise((resolve, reject) => {
    let started = 0;
    let failed = 0;
    const hedge = urls.length > 1 ? setTimeout(startNext, hedgeMs) : undefined;
    const deadline = setTimeout(() => finish(readError('读取照片和祝福超时，请重试')), timeoutMs);

    function finish(error, snapshot) {
      if (controller.signal.aborted) return;
      clearTimeout(hedge);
      clearTimeout(deadline);
      controller.abort();
      if (error) reject(error);
      else resolve({ snapshot });
    }

    async function startNext() {
      if (controller.signal.aborted || started >= urls.length) return;
      const url = urls[started++];
      try {
        const response = await fetchImpl(url, options);
        if (response.ok) {
          const { snapshot } = await response.json();
          if (Array.isArray(snapshot?.photos) &&
              snapshot.photos.every((photo) => typeof photo?.url === 'string' && photo.url.trim())) {
            return finish(null, snapshot);
          }
        } else if (response.status >= 400 && response.status < 500) {
          // A revoked or missing share is authoritative. An HTML block page or
          // a gateway response without the application's error field is not.
          const result = await response.json();
          if (typeof result?.error === 'string' && result.error.trim()) {
            return finish(readError(result.error, response.status));
          }
        }
      } catch {
        // Transport failure or malformed JSON. Try the other route immediately.
      }
      if (controller.signal.aborted) return;
      if (++failed === urls.length) {
        finish(readError('暂时无法读取照片和祝福，请切换网络后重试'));
      } else {
        startNext();
      }
    }

    startNext();
  });
}
