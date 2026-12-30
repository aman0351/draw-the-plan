/* =========================================================================
   MINIMAP: Real 1:1 Shape Rendering via Shared drawElement + Drag-to-Pan
   ========================================================================= */
import { state, getMainCanvas, currentBoardBg } from './state.js';
import { getSelBounds } from './geometry.js';
import { drawElement } from './renderer.js';

let minimapVisible = window.innerWidth >= 640;
let minimapTransform = { scale: 1, ox: 0, oy: 0, cx: 0, cy: 0 };

function getMinimapCanvas() {
  return document.getElementById('minimapCanvas');
}

export function isMinimapVisible() {
  return minimapVisible;
}

export function resizeMinimap() {
  const minimapCanvas = getMinimapCanvas();
  if (!minimapCanvas) return;
  const mctx = minimapCanvas.getContext('2d');
  if (!mctx) return;
  const dpr = window.devicePixelRatio || 1;
  const mw = minimapCanvas.clientWidth || 176;
  const mh = minimapCanvas.clientHeight || 112;
  minimapCanvas.width = Math.round(mw * dpr);
  minimapCanvas.height = Math.round(mh * dpr);
  mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function renderMinimap() {
  try {
    if (!minimapVisible || state.presentMode) return;
    const minimapCanvas = getMinimapCanvas();
    const canvas = getMainCanvas();
    if (!minimapCanvas || !canvas) return;
    const mctx = minimapCanvas.getContext('2d');
    if (!mctx) return;

    const W = minimapCanvas.clientWidth || 176;
    const H = minimapCanvas.clientHeight || 112;
    if (!W || !H) return;

    mctx.fillStyle = currentBoardBg();
    mctx.fillRect(0, 0, W, H);

    const vw = canvas.clientWidth / state.camera.zoom;
    const vh = canvas.clientHeight / state.camera.zoom;
    let minX = state.camera.x - vw / 2;
    let maxX = state.camera.x + vw / 2;
    let minY = state.camera.y - vh / 2;
    let maxY = state.camera.y + vh / 2;

    if (state.elements.length) {
      const sb = getSelBounds(state.elements);
      minX = Math.min(minX, sb.x - 100);
      maxX = Math.max(maxX, sb.x + sb.w + 100);
      minY = Math.min(minY, sb.y - 100);
      maxY = Math.max(maxY, sb.y + sb.h + 100);
    }

    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const scale = Math.min((W - 12) / bw, (H - 12) / bh);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    minimapTransform = { scale, ox: W / 2, oy: H / 2, cx, cy };

    mctx.save();
    mctx.translate(W / 2, H / 2);
    mctx.scale(scale, scale);
    mctx.translate(-cx, -cy);
    for (const el of state.elements) {
      mctx.save();
      drawElement(mctx, el, { forMinimap: true, minStrokeZoom: Math.max(0.15, state.camera.zoom) });
      mctx.restore();
    }

    mctx.strokeStyle = '#6965db';
    mctx.lineWidth = 1.6 / scale;
    mctx.fillStyle = 'rgba(105,101,219,0.10)';
    mctx.fillRect(state.camera.x - vw / 2, state.camera.y - vh / 2, vw, vh);
    mctx.strokeRect(state.camera.x - vw / 2, state.camera.y - vh / 2, vw, vh);
    mctx.restore();
  } catch {
    // Keep animation loop safe if canvas temporarily has zero dimensions
  }
}

export function toggleMinimap() {
  minimapVisible = !minimapVisible;
  document.getElementById('minimapPanel')?.classList.toggle('hidden', !minimapVisible);
  document.getElementById('btnMinimapToggle')?.classList.toggle('active', minimapVisible);
  if (minimapVisible) resizeMinimap();
}

export function initMinimap() {
  const minimapCanvas = getMinimapCanvas();
  document.getElementById('btnMinimapToggle')?.classList.toggle('active', minimapVisible);
  document.getElementById('minimapPanel')?.classList.toggle('hidden', !minimapVisible);

  if (!minimapCanvas) return;
  const panFromMinimap = (e) => {
    const r = minimapCanvas.getBoundingClientRect();
    state.camera.x = (e.clientX - r.left - minimapTransform.ox) / minimapTransform.scale + minimapTransform.cx;
    state.camera.y = (e.clientY - r.top - minimapTransform.oy) / minimapTransform.scale + minimapTransform.cy;
  };
  let mmDrag = false;
  minimapCanvas.addEventListener('pointerdown', (e) => {
    mmDrag = true;
    minimapCanvas.setPointerCapture(e.pointerId);
    panFromMinimap(e);
  });
  minimapCanvas.addEventListener('pointermove', (e) => {
    if (mmDrag) panFromMinimap(e);
  });
  minimapCanvas.addEventListener('pointerup', () => { mmDrag = false; });
  minimapCanvas.addEventListener('pointercancel', () => { mmDrag = false; });
}
