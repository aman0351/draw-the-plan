/* =========================================================================
   PRESENTATION: Frame Slides, 360ms Easing, Camera Restore & Read-Only Lock
   ========================================================================= */
import {
  state, getMainCanvas, clamp, showToast,
  updateZoomLabel, notifySelectionChange
} from './state.js';
import { getElBounds } from './geometry.js';
import { commitTextEditor } from './textEditor.js';
import { fitToScreen } from './renderer.js';

export function startPresentation(onBeforeEnter) {
  const frames = state.elements.filter((e) => e.type === 'frame');
  if (!frames.length) {
    if (state.elements.length) {
      fitToScreen();
      showToast('No frames found — showing all content. Add a Frame (F) for slides.');
    } else {
      showToast('Add a Frame (F) first to create presentation slides.');
    }
    return;
  }
  if (state.editingId) commitTextEditor();
  if (typeof onBeforeEnter === 'function') onBeforeEnter();
  state.selectedIds.clear();
  state.pendingEraseIds.clear();
  state.interaction = null;
  state.marquee = null;
  notifySelectionChange();

  // Save pre-presentation camera to restore on Exit
  state.prePresentCamera = {
    x: state.camera.x,
    y: state.camera.y,
    zoom: state.camera.zoom
  };
  state.presentSlides = frames;
  state.presentIdx = 0;
  state.presentMode = true;
  document.body.classList.add('zen-mode', 'present-mode');
  document.getElementById('presentBar')?.classList.remove('hidden');
  goToSlide(0, true);
}

export function goToSlide(idx, animate = true) {
  const canvas = getMainCanvas();
  const slides = state.presentSlides;
  if (!canvas || !slides.length) return;

  state.presentIdx = clamp(idx, 0, slides.length - 1);
  const b = getElBounds(slides[state.presentIdx]);
  const pad = window.innerWidth < 640 ? 24 : 48;
  const targetZoom = clamp(
    Math.min(
      (canvas.clientWidth - pad * 2) / Math.max(1, b.w),
      (canvas.clientHeight - pad * 2) / Math.max(1, b.h)
    ),
    0.05,
    8
  );
  const targetX = b.x + b.w / 2;
  const targetY = b.y + b.h / 2;

  const counter = document.getElementById('slideCounter');
  const prevBtn = document.getElementById('btnPrevSlide');
  const nextBtn = document.getElementById('btnNextSlide');
  if (counter) counter.textContent = `${state.presentIdx + 1} / ${slides.length}`;
  if (prevBtn) prevBtn.disabled = state.presentIdx === 0;
  if (nextBtn) nextBtn.disabled = state.presentIdx === slides.length - 1;

  if (!animate) {
    state.camera.x = targetX;
    state.camera.y = targetY;
    state.camera.zoom = targetZoom;
    updateZoomLabel();
    return;
  }

  const startX = state.camera.x;
  const startY = state.camera.y;
  const startZ = state.camera.zoom;
  const startT = performance.now();
  const dur = 360;

  const step = (now) => {
    const t = Math.min(1, (now - startT) / dur);
    const ease = 1 - Math.pow(1 - t, 3);
    state.camera.x = startX + (targetX - startX) * ease;
    state.camera.y = startY + (targetY - startY) * ease;
    state.camera.zoom = startZ + (targetZoom - startZ) * ease;
    updateZoomLabel();
    if (t < 1 && state.presentMode) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function refitCurrentSlide() {
  if (state.presentMode && state.presentSlides.length) {
    goToSlide(state.presentIdx, false);
  }
}

export function exitPresentation() {
  state.presentMode = false;
  document.body.classList.remove('zen-mode', 'present-mode');
  document.getElementById('presentBar')?.classList.add('hidden');
  if (state.prePresentCamera) {
    state.camera.x = state.prePresentCamera.x;
    state.camera.y = state.prePresentCamera.y;
    state.camera.zoom = state.prePresentCamera.zoom;
    state.prePresentCamera = null;
    updateZoomLabel();
  }
}

export function initPresentation() {
  document.getElementById('btnPrevSlide')?.addEventListener('click', () => goToSlide(state.presentIdx - 1, true));
  document.getElementById('btnNextSlide')?.addEventListener('click', () => goToSlide(state.presentIdx + 1, true));
  document.getElementById('btnExitPresent')?.addEventListener('click', exitPresentation);
}
