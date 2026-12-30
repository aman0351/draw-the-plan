/* =========================================================================
   STATE: Central State, Element Factory, History (No Theme Pollution), Toasts
   ========================================================================= */
import { saveBoardToStorage, loadImageFromDB } from './storage.js';
import { BOARD_THEMES, isBoardDark, getBoardBg, adaptColor, getTextColorForEl } from './themes.js';

export const BOX_LIKE = new Set([
  'rectangle', 'sticky', 'cloud', 'bulb', 'question',
  'user', 'cylinder', 'document', 'browser', 'phone', 'star', 'speech'
]);
export const TEXT_CAPABLE = new Set(['text', 'rectangle', 'diamond', 'ellipse', 'frame', ...BOX_LIKE]);
export const RECT_ANCHORS = [[0,0],[0.5,0],[1,0],[1,0.5],[1,1],[0.5,1],[0,1],[0,0.5]];
export const DIAMOND_ANCHORS = [[0.5,0],[0.75,0.25],[1,0.5],[0.75,0.75],[0.5,1],[0.25,0.75],[0,0.5],[0.25,0.25]];

export const state = {
  name: 'Untitled',
  elements: [],
  selectedIds: new Set(),
  pendingEraseIds: new Set(),
  clipboard: [],
  camera: { x: 0, y: 0, zoom: 1 },
  prePresentCamera: null,
  tool: 'select',
  dark: false,
  boardTheme: 'studio',
  style: {
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    strokeWidth: 2.5,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    fontSize: 22,
    fontFamily: 'Patrick Hand',
    textAlign: 'left',
    bold: false,
    italic: false
  },
  history: [],
  historyIdx: -1,
  interaction: null,
  marquee: null,
  activeSnapTarget: null,
  hoverWorld: null,
  spaceDown: false,
  editingId: null,
  presentMode: false,
  presentSlides: [],
  presentIdx: 0,
  imageCache: new Map(),
  imageDataCache: new Map()
};

const listeners = {
  selectionChange: () => {},
  historyChange: () => {},
  toolChange: () => {}
};

export function registerStateCallbacks(cbs) {
  Object.assign(listeners, cbs);
}

export function getMainCanvas() {
  return document.getElementById('mainCanvas');
}

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

let toastTimer = null;
export function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('toast-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('toast-visible'); }, 2200);
}

export function currentBoardDark() {
  return isBoardDark(state.boardTheme, state.dark);
}

export function currentBoardBg() {
  return getBoardBg(state.boardTheme, state.dark);
}

export function currentAdaptColor(hex, role = 'stroke') {
  return adaptColor(hex, role, state.boardTheme, state.dark);
}

export function currentTextColor(el) {
  return getTextColorForEl(el, state.boardTheme, state.dark);
}

export function screenToWorld(sx, sy) {
  const c = getMainCanvas();
  return {
    x: (sx - c.clientWidth / 2) / state.camera.zoom + state.camera.x,
    y: (sy - c.clientHeight / 2) / state.camera.zoom + state.camera.y
  };
}

export function worldToScreen(wx, wy) {
  const c = getMainCanvas();
  return {
    x: (wx - state.camera.x) * state.camera.zoom + c.clientWidth / 2,
    y: (wy - state.camera.y) * state.camera.zoom + c.clientHeight / 2
  };
}

export function updateZoomLabel() {
  const el = document.getElementById('btnZoomReset');
  if (el) el.textContent = Math.round(state.camera.zoom * 100) + '%';
}

export function makeEl(type, x, y, w, h, extra = {}) {
  return {
    id: uid(),
    seed: Math.floor(Math.random() * 1e9),
    type, x, y, w, h,
    strokeColor: state.style.strokeColor,
    backgroundColor: state.style.backgroundColor,
    strokeWidth: state.style.strokeWidth,
    strokeStyle: state.style.strokeStyle,
    roughness: state.style.roughness,
    opacity: state.style.opacity,
    fontSize: state.style.fontSize,
    fontFamily: state.style.fontFamily,
    textAlign: state.style.textAlign,
    bold: state.style.bold,
    italic: state.style.italic,
    text: '',
    ...extra
  };
}

export function serializeForStorage() {
  return state.elements.map((el) => {
    if (el.type === 'image' && el.imageId) {
      const { src, ...rest } = el;
      return rest;
    }
    return el;
  });
}

export function saveState() {
  saveBoardToStorage({
    name: state.name,
    boardTheme: state.boardTheme,
    dark: state.dark,
    elements: serializeForStorage()
  }, showToast);
}

export function pushHistory() {
  state.history = state.history.slice(0, state.historyIdx + 1);
  state.history.push(JSON.stringify(serializeForStorage()));
  if (state.history.length > 50) state.history.shift();
  state.historyIdx = state.history.length - 1;
  saveState();
  listeners.historyChange();
}

export function hydrateImagesFromDB() {
  state.elements.forEach((el) => {
    if (el.type === 'image' && el.imageId && !state.imageCache.has(el.imageId)) {
      loadImageFromDB(el.imageId).then((dataUrl) => {
        if (!dataUrl) return;
        const img = new Image();
        img.src = dataUrl;
        state.imageCache.set(el.imageId, img);
        state.imageDataCache.set(el.imageId, dataUrl);
      });
    }
  });
}

// Always persist state inside undo() and redo()
export function undo() {
  if (state.historyIdx <= 0) return;
  state.elements = JSON.parse(state.history[--state.historyIdx]);
  hydrateImagesFromDB();
  state.selectedIds.clear();
  listeners.selectionChange();
  listeners.historyChange();
  saveState();
}

export function redo() {
  if (state.historyIdx >= state.history.length - 1) return;
  state.elements = JSON.parse(state.history[++state.historyIdx]);
  hydrateImagesFromDB();
  state.selectedIds.clear();
  listeners.selectionChange();
  listeners.historyChange();
  saveState();
}

export function expandGroups(idSet) {
  const out = new Set(idSet);
  const gids = new Set();
  for (const el of state.elements) {
    if (out.has(el.id) && el.groupId) gids.add(el.groupId);
  }
  for (const el of state.elements) {
    if (el.groupId && gids.has(el.groupId)) out.add(el.id);
  }
  return out;
}

export function setTool(t) {
  if (t === 'image') {
    document.getElementById('imageFileInput')?.click();
    return;
  }
  state.tool = t;
  document.querySelectorAll('#mainToolbar .tool-btn[data-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === t);
  });
  listeners.toolChange(t);
}

// Does NOT push undo history when toggling Dark Mode or Board Themes
export function applyTheme() {
  document.body.classList.toggle('dark', state.dark);
  document.body.dataset.boardTheme = state.boardTheme;
  const darkIco = document.getElementById('darkIcon');
  if (darkIco) {
    darkIco.className = `ti ${state.dark ? 'ti-sun' : 'ti-moon'} text-[17px] btn-ico ico-spin`;
  }
  const badge = document.getElementById('themeBadge');
  if (badge) {
    badge.textContent = (BOARD_THEMES[state.boardTheme] || BOARD_THEMES.studio).label;
  }
  document.querySelectorAll('.theme-opt').forEach((opt) => {
    opt.classList.toggle('theme-active', opt.dataset.theme === state.boardTheme);
  });
  saveState();
}

export function notifySelectionChange() {
  listeners.selectionChange();
}
