import { SUPABASE_URL } from '../config/supabase.js';

// Keep signed paths and their expiration intact. Never pass a token to a third party.
function photoRoutes(value) {
  const url = new URL(value);
  const base = new URL(SUPABASE_URL);
  const hosted = /^([a-z0-9]{20})\.supabase\.co$/.exec(base.hostname);
  const storage = hosted && 'https://' + hosted[1] + '.storage.supabase.co';
  if (url.username || url.password || (url.origin !== base.origin && url.origin !== storage) ||
      !url.pathname.startsWith('/storage/v1/object/sign/tree-share-photos/') ||
      !url.searchParams.get('token')) throw new Error('照片链接无效');
  const routes = [value];
  if (storage) {
    routes.push((url.origin === storage ? base.origin : storage) + url.pathname + url.search);
  }
  return routes;
}

async function fetchPhoto(value, fetchImpl, timeoutMs, preferred) {
  const routes = photoRoutes(value);
  if (routes.length > 1 && preferred.origin === new URL(routes[1]).origin) routes.reverse();
  for (const url of routes) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        signal: controller.signal, redirect: 'error', referrerPolicy: 'no-referrer', credentials: 'omit',
      });
      if (!response.ok) continue;
      const blob = await response.blob();
      if (blob.size && blob.size <= 300 * 1024 && blob.type.split(';')[0] === 'image/jpeg') {
        preferred.origin = new URL(url).origin;
        return URL.createObjectURL(blob);
      }
    } catch {
      // The next attempt uses only this project's own Storage domain.
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  throw new Error('照片暂时无法读取');
}

// One transient URL per unique JPEG, shared by the gallery, textures and fireworks.
// Object URLs live only for the life of the document and never enter local photo storage.
export async function loadSharedPhotos(photos, onReady, {
  fetchImpl = globalThis.fetch, timeoutMs = 8000, budgetMs = 40000,
} = {}) {
  const pending = new Map();
  for (const photo of photos) {
    if (!pending.has(photo.url)) pending.set(photo.url, []);
    pending.get(photo.url).push(photo);
  }
  const queue = pending.entries();
  const deadline = Date.now() + budgetMs;
  const preferred = {};
  const missing = [];
  async function worker() {
    for (const [url, entries] of queue) {
      let src;
      try {
        if (Date.now() >= deadline) {
          missing.push(...entries);
          continue;
        }
        src = await fetchPhoto(url, fetchImpl, timeoutMs, preferred);
      } catch {
        missing.push(...entries);
        continue;
      }
      for (const photo of entries) onReady({ id: photo.id, url: src });
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, pending.size) }, worker));
  return missing;
}
