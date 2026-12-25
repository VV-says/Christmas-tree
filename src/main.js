import './style.css';
import { Experience } from './scene/Experience.js';
import { HandController } from './interaction/HandController.js';
import { Controls } from './ui/Controls.js';
import { setupBackgroundMusic } from './ui/BackgroundMusic.js';
import { setupSyncedLyrics } from './ui/SyncedLyrics.js';
import { setupMobileLandscape } from './ui/MobileLandscape.js';
import { PhotoStore } from './storage/PhotoStore.js';
import { readTreeShare, treeShareUrl } from './storage/TreeShare.js';
import { parseLocalGreeting } from './storage/LocalGreeting.js';
import { loadSharedPhotos } from './storage/SharedPhotos.js';

const canvas = document.getElementById('scene');
const errorOverlay = document.getElementById('webgl-error');
const errorTitle = document.getElementById('webgl-error-title');
const errorText = document.getElementById('webgl-error-text');
const sharedId = new URL(location.href).searchParams.get('s');
const isGuest = sharedId !== null || location.hash.startsWith('#gift=');
const notice = document.getElementById('share-notice');
const noticeText = document.getElementById('share-notice-text');
const retry = document.getElementById('share-retry');
const dismiss = document.getElementById('share-dismiss');
const visiblePhotos = new Map();
let sharedTree;
let controls;
let sceneError;
let pendingShare = false;
const guestPreview = { greeting: 'Merry Christmas', blessing: { to: '', lines: [] }, themeId: 'classicEmerald', photos: [] };
const assetUrl = (path) => new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href;
const audio = document.getElementById('music-track');
setupBackgroundMusic({
  container: document.getElementById('background-music'),
  audio,
  button: document.getElementById('btn-music'),
  label: document.getElementById('music-label'),
  status: document.getElementById('music-status'),
  src: assetUrl('audio/slow-speed.mp3'),
  autoplay: true,
});
const lyrics = setupSyncedLyrics({
  audio,
  src: assetUrl('audio/slow-speed.lrc'),
  panel: document.getElementById('lyric-panel'),
  list: document.getElementById('lyric-list'),
  toggle: document.getElementById('btn-lyrics'),
  edit: document.getElementById('btn-edit-lyrics'),
  editor: document.getElementById('lyric-editor'),
  message: document.getElementById('lyric-message'),
  dialog: document.getElementById('lyric-dialog'),
});

function showFatalError(msg) {
  sceneError = msg;
  errorText.textContent = msg;
  errorOverlay.classList.remove('hidden');
  if (!isGuest) return;

  const fallback = document.getElementById('share-fallback');
  fallback.classList.remove('hidden');
  const makeTree = document.createElement('a');
  makeTree.href = treeShareUrl();
  makeTree.className = 'tool-btn';
  makeTree.textContent = '制作我的圣诞树';
  errorTitle.textContent = sharedTree?.greeting || '此浏览器暂时无法显示 3D 圣诞树';
  errorText.textContent = '可在手机浏览器中打开链接体验 3D 效果。';
  fallback.replaceChildren();
  if (sharedTree) {
    const blessing = document.createElement('p');
    blessing.textContent = [sharedTree.blessing?.to, ...(sharedTree.blessing?.lines || [])].filter(Boolean).join('\n');
    const grid = document.createElement('div');
    grid.className = 'photo-grid';
    for (const photo of visiblePhotos.values()) {
      const original = document.createElement('a');
      original.className = 'photo-thumb-card';
      original.href = photo.url;
      const img = document.createElement('img');
      img.src = photo.url;
      img.alt = '查看分享照片';
      img.loading = 'lazy';
      original.append(img);
      grid.append(original);
    }
    fallback.append(blessing);
    if (visiblePhotos.size) fallback.append(grid);
  }
  fallback.append(makeTree);
}

function showNotice(text, canRetry = false, canDismiss = false) {
  noticeText.textContent = text;
  retry.hidden = !canRetry;
  dismiss.hidden = !canDismiss;
  notice.hidden = !text;
}

async function openShare() {
  if (pendingShare) return;
  pendingShare = true;
  showNotice('正在读取照片和祝福…');
  try {
    const tree = sharedId !== null ? await readTreeShare(sharedId) : parseLocalGreeting();
    const firstRead = !sharedTree;
    sharedTree = tree;
    if (firstRead && controls && !sceneError) {
      controls.applySharedGreeting(tree);
      if (controls.experience.introCompleted) controls.playIntroPoetry();
    }
    if (sceneError) showFatalError(sceneError);
    const waiting = tree.photos.filter(photo => !visiblePhotos.has(photo.id));
    if (!waiting.length) return showNotice('');
    const progress = () => showNotice('正在加载照片 ' + visiblePhotos.size + ' / ' + tree.photos.length);
    progress();
    const missing = await loadSharedPhotos(waiting, photo => {
      visiblePhotos.set(photo.id, photo);
      if (sceneError) showFatalError(sceneError);
      else controls?.addSharedPhoto(photo, tree.photos.findIndex(item => item.id === photo.id));
      progress();
    });
    if (missing.length) showNotice('还有 ' + missing.length + ' 张照片未加载', true, true);
    else showNotice('');
  } catch (error) {
    const invalid = sharedId === null || [400, 404, 410].includes(error.status);
    showNotice(invalid ? error.message : (sharedTree ? '照片加载中断，请重试' : '未能读取照片和祝福，可切换网络后重试'), !invalid, true);
  } finally {
    pendingShare = false;
  }
}

function start() {
  let landscape;
  const syncPlayback = () => landscape?.setPlaying(
    !experience.introCompleted || Boolean(controls?.openingPlaying) || experience.photoFireworks.playing
  );

  // Never display the viewer's own saved photos or message for an unresolved link.
  const photoStore = isGuest ? null : new PhotoStore();

  const experience = new Experience(canvas, {
    onLyricsFrame: (treeReady) => lyrics.update(treeReady),
    onStatus: (info) => controls?.updateStatus(info),
    onError: (msg) => showFatalError(msg),
    onIntroStart: () => {
      document.body.classList.add('intro-pending');
      controls?.cancelIntroPoetry();
      syncPlayback();
    },
    onIntroReveal: () => document.body.classList.remove('intro-pending'),
    onIntroComplete: () => {
      if (!isGuest || sharedTree) controls?.playIntroPoetry();
      syncPlayback();
      if (!experience.mobile && !isGuest) handController.schedulePreload();
    },
    onFocusChange: () => controls?.syncModeUI(),
    onReticleUpdate: (st) => controls?.updateReticle(st),
    onCanvasTap: () => landscape?.toggleControls(),
    onPhotoFireworksChange: (playing, failed) => {
      controls?.syncPhotoFireworksUI(playing, failed);
      syncPlayback();
    },
    playFireworksWithoutPhotos: (complete) => controls.playFireworksWithoutPhotos(complete),
  });

  const handController = new HandController({
    video: document.getElementById('webcam-video'),
    previewCanvas: document.getElementById('webcam-canvas'),
    onStateChange: (st) => controls?.handleCamState(st),
    onGestureLabel: (text, active) => controls?.handleGestureLabel(text, active),
    onFireworksGesture: () => controls?.startFireworks(),
    onModeCommand: (mode) => {
      if (experience.photoFireworks.playing) return;
      if (mode === 'SCATTER' && experience.mode === 'FOCUS') return;
      if (experience.mode !== mode) {
        experience.setMode(mode);
        controls?.syncModeUI();
      }
    },
    hasPhotos: () =>
      experience.photoWall.hasVisiblePhotos() &&
      (experience.mode === 'SCATTER' || experience.mode === 'FOCUS'),
    onPinchGrab: (ndcX, ndcY) => {
      experience.grabNearestPhoto(ndcX, ndcY, true);
    },
    onPinchRelease: () => experience.releasePinchedPhoto(),
    onPinchSpark: (ndcX, ndcY) => {
      experience.triggerSparkAtNDC(ndcX, ndcY);
    },
    onFrame: (handState, dt) => {
      experience.applyHandInput(handState, dt);
    },
  });

  controls = new Controls({ experience, handController, photoStore,
    sharedTree: isGuest ? guestPreview : null, onOpeningPlaybackChange: syncPlayback });
  landscape = setupMobileLandscape(
    document.getElementById('btn-landscape'),
    document.getElementById('btn-toolbar-landscape'),
    experience.mobile,
    () => controls.setToolbarHidden(true)
  );
  syncPlayback();
  controls.updateStatus({
    count: experience.treeParticles.particleCount,
    mode: experience.mode,
    theme: experience.targetTheme.name,
  });
}

try {
  start();
} catch (err) {
  console.error(err);
  showFatalError(err?.message || '初始化 WebGL 渲染环境失败，请检查浏览器硬件加速设置。');
}
if (isGuest) {
  retry.addEventListener('click', openShare);
  dismiss.addEventListener('click', () => showNotice(''));
  openShare();
}
// Navigating between a gift and the editor can be a hash-only navigation.
window.addEventListener('hashchange', event => {
  if ([event.oldURL, event.newURL].some(url => new URL(url).hash.startsWith('#gift='))) location.reload();
});
