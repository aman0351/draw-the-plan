/* =========================================================================
   TEXT EDITOR: Locked to Shape Bounds, visualViewport Sync & Auto-Lists
   ========================================================================= */
import { state, worldToScreen, currentTextColor, pushHistory } from './state.js';
import { getElBounds } from './geometry.js';

function getEditor() {
  return document.getElementById('textEditor');
}

export function syncTextEditor(el) {
  const textEditor = getEditor();
  if (!textEditor || !el) return;
  const b = getElBounds(el);
  const z = state.camera.zoom;
  const tl = worldToScreen(b.x, b.y);
  const pad = Math.max(6, (el.type === 'text' ? 6 : 12) * z);
  const vv = window.visualViewport;
  const ox = vv ? vv.offsetLeft : 0;
  const oy = vv ? vv.offsetTop : 0;
  const align = el.textAlign || (el.type === 'text' || el.type === 'sticky' || el.type === 'document' ? 'left' : 'center');

  Object.assign(textEditor.style, {
    left: `${tl.x + pad + ox}px`,
    top: `${tl.y + pad + oy}px`,
    width: `${Math.max(24, b.w * z - pad * 2)}px`,
    height: `${Math.max(24, b.h * z - pad * 2)}px`,
    fontFamily: `'Patrick Hand', 'Inter', sans-serif`,
    fontSize: `${Math.max(12, (el.fontSize || 22) * z)}px`,
    fontWeight: el.bold ? '700' : '400',
    fontStyle: el.italic ? 'italic' : 'normal',
    color: currentTextColor(el),
    textAlign: align,
    transform: el.angle ? `rotate(${el.angle}rad)` : 'none'
  });
}

export function syncActiveTextEditor() {
  if (!state.editingId) return;
  const el = state.elements.find((x) => x.id === state.editingId);
  if (el) syncTextEditor(el);
}

export function openTextEditor(el) {
  const textEditor = getEditor();
  if (!textEditor || !el) return;
  state.editingId = el.id;
  textEditor.value = el.text || '';
  syncTextEditor(el);
  textEditor.classList.remove('hidden');
  try {
    textEditor.focus({ preventScroll: true });
  } catch {
    textEditor.focus();
  }
}

export function commitTextEditor() {
  if (!state.editingId) return;
  const textEditor = getEditor();
  const el = state.elements.find((x) => x.id === state.editingId);
  const val = textEditor ? textEditor.value : '';
  state.editingId = null;
  textEditor?.classList.add('hidden');
  if (el) {
    el.text = val;
    if (el.type === 'text' && !val.trim()) {
      state.elements = state.elements.filter((x) => x.id !== el.id);
      state.selectedIds.delete(el.id);
    }
    pushHistory();
  }
}

export function initTextEditor() {
  const textEditor = getEditor();
  if (!textEditor) return;

  textEditor.addEventListener('blur', commitTextEditor);
  textEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      commitTextEditor();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const pos = textEditor.selectionStart;
      const val = textEditor.value;
      const lineStart = val.lastIndexOf('\n', pos - 1) + 1;
      const line = val.slice(lineStart, pos);
      const bulletMatch = line.match(/^(\s*[•\-]\s+)/);
      const numMatch = line.match(/^(\s*)(\d+)\.\s+/);
      if (bulletMatch) {
        e.preventDefault();
        const ins = '\n' + bulletMatch[1];
        textEditor.value = val.slice(0, pos) + ins + val.slice(textEditor.selectionEnd);
        textEditor.selectionStart = textEditor.selectionEnd = pos + ins.length;
      } else if (numMatch) {
        e.preventDefault();
        const ins = `\n${numMatch[1]}${parseInt(numMatch[2], 10) + 1}. `;
        textEditor.value = val.slice(0, pos) + ins + val.slice(textEditor.selectionEnd);
        textEditor.selectionStart = textEditor.selectionEnd = pos + ins.length;
      }
    }
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncActiveTextEditor);
    window.visualViewport.addEventListener('scroll', syncActiveTextEditor);
  }
}
