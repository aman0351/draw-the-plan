/* =========================================================================
   MAIN: Bootstrapper Wiring All ES Modules & Resize/Orientation Listeners
   ========================================================================= */
import {
  state, getMainCanvas, registerStateCallbacks,
  pushHistory, hydrateImagesFromDB, applyTheme
} from './state.js';
import { loadBoardFromStorage } from './storage.js';
import { render } from './renderer.js';
import { renderMinimap, resizeMinimap, initMinimap } from './minimap.js';
import { initTextEditor, syncActiveTextEditor } from './textEditor.js';
import { initPresentation, refitCurrentSlide } from './presentation.js';
import { initTools } from './tools.js';
import { initUI, closeDrawers, updateQuickBar, syncPropsPanel, syncToolIndicator, updateDockScrollState } from './ui.js';

function resizeCanvas() {
  const canvas = getMainCanvas();
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  resizeMinimap();
  refitCurrentSlide();
  syncActiveTextEditor();
  syncToolIndicator(false);
  updateDockScrollState();
}

function updateHistoryButtons() {
  const undoBtn = document.getElementById('btnUndo');
  const redoBtn = document.getElementById('btnRedo');
  if (undoBtn) undoBtn.disabled = state.historyIdx <= 0;
  if (redoBtn) redoBtn.disabled = state.historyIdx >= state.history.length - 1;
}

function loadSavedBoard() {
  const saved = loadBoardFromStorage();
  if (!saved) return;
  state.name = saved.name || 'Untitled';
  state.boardTheme = saved.boardTheme || 'studio';
  state.dark = !!saved.dark;
  state.elements = saved.elements;

  const titleInp = document.getElementById('boardTitleInput');
  if (titleInp) titleInp.value = state.name;
  document.title = `${state.name} — Draw The Plan`;
  hydrateImagesFromDB();
}

function loop() {
  render();
  renderMinimap();
  requestAnimationFrame(loop);
}

function init() {
  registerStateCallbacks({
    selectionChange: () => {
      updateQuickBar();
      syncPropsPanel();
    },
    historyChange: updateHistoryButtons,
    toolChange: () => syncToolIndicator(true)
  });

  resizeCanvas();
  loadSavedBoard();

  initMinimap();
  initTextEditor();
  initPresentation();
  initTools(closeDrawers);
  initUI();

  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 80));

  applyTheme();
  pushHistory();
  syncPropsPanel();
  requestAnimationFrame(() => {
    syncToolIndicator(false);
    updateDockScrollState();
  });
  loop();
}

window.addEventListener('DOMContentLoaded', init);
