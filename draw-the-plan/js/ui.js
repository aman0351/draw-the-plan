/* =========================================================================
   UI: Style Inspector, Clamped Theme Menu, 13-Item Shape Library,
       Command Palette, Keyboard Shortcuts, Confirm Modal & Icon Animations
   ========================================================================= */
import {
  state, TEXT_CAPABLE, getMainCanvas, uid, clamp, showToast,
  screenToWorld, makeEl, saveState, pushHistory, undo, redo,
  expandGroups, setTool, applyTheme, notifySelectionChange
} from './state.js';
import { BOARD_THEMES, STROKE_PALETTE, BG_PALETTE } from './themes.js';
import { syncConnectors, hitTest } from './geometry.js';
import { fitToScreen } from './renderer.js';
import { toggleMinimap } from './minimap.js';
import { commitTextEditor, openTextEditor } from './textEditor.js';
import { startPresentation, goToSlide, exitPresentation } from './presentation.js';
import { exportPng, exportSvg, exportJson, importJsonFile, handleImageFile } from './export.js';
import { zoomAt } from './tools.js';

export const SHAPE_LIB = [
  { name: '3D Sticky Note', icon: 'ti-note',           make: () => makeEl('sticky', 0, 0, 185, 160, { backgroundColor: '#fff3a8', text: '• Key idea\n• Next step' }) },
  { name: 'Thought Cloud',  icon: 'ti-cloud',          make: () => makeEl('cloud', 0, 0, 195, 120, { backgroundColor: '#e7f5ff', text: 'Thinking...' }) },
  { name: 'Idea Bulb',      icon: 'ti-bulb',           make: () => makeEl('bulb', 0, 0, 120, 145, { backgroundColor: '#ffec99', text: 'Idea!' }) },
  { name: 'Question Mark',  icon: 'ti-help-circle',    make: () => makeEl('question', 0, 0, 115, 135, { backgroundColor: '#d0bfff', text: 'Why?' }) },
  { name: 'User / Persona', icon: 'ti-user-circle',    make: () => makeEl('user', 0, 0, 115, 135, { backgroundColor: '#a5d8ff', text: 'User' }) },
  { name: 'Speech Bubble',  icon: 'ti-message-circle', make: () => makeEl('speech', 0, 0, 180, 105, { backgroundColor: '#ffffff', text: 'Note...' }) },
  { name: 'Database',       icon: 'ti-database',       make: () => makeEl('cylinder', 0, 0, 125, 110, { backgroundColor: '#b2f2bb', text: 'DB' }) },
  { name: 'Document',       icon: 'ti-file-text',      make: () => makeEl('document', 0, 0, 145, 160, { backgroundColor: '#f1f3f5', text: '1. Spec\n2. Plan' }) },
  { name: 'App Window',     icon: 'ti-browser',        make: () => makeEl('browser', 0, 0, 220, 150, { backgroundColor: '#ffffff', text: 'Dashboard' }) },
  { name: 'Mobile Screen',  icon: 'ti-device-mobile',  make: () => makeEl('phone', 0, 0, 115, 195, { backgroundColor: '#ffffff', text: 'Mobile' }) },
  { name: 'Star',           icon: 'ti-star',           make: () => makeEl('star', 0, 0, 125, 125, { backgroundColor: '#ffec99', text: 'Top' }) },
  { name: 'Process Box',    icon: 'ti-box',            make: () => makeEl('rectangle', 0, 0, 165, 76, { backgroundColor: '#d0bfff', text: 'Process' }) },
  { name: 'Decision',       icon: 'ti-diamond',        make: () => makeEl('diamond', 0, 0, 145, 110, { backgroundColor: '#ffe8cc', text: 'Valid?' }) }
];

let dragLibItem = null;
let cmdFiltered = [];
let cmdIdx = 0;

export function closeContextMenu() {
  const cm = document.getElementById('contextMenu');
  if (cm) {
    cm.classList.add('hidden');
    cm.classList.remove('popover-open');
  }
}

export function closeDrawers() {
  const wd = document.getElementById('workspaceDrawer');
  const ld = document.getElementById('libraryDrawer');
  const tm = document.getElementById('themeMenu');
  if (wd) { wd.classList.add('hidden'); wd.classList.remove('panel-enter'); }
  if (ld) { ld.classList.add('hidden'); ld.classList.remove('panel-enter'); }
  if (tm) {
    tm.classList.add('hidden');
    tm.classList.remove('popover-open');
  }
  closeContextMenu();
}

export function syncToolIndicator(scrollIntoView = false) {
  const toolbar = document.getElementById('mainToolbar');
  const indicator = document.getElementById('toolIndicator');
  if (!toolbar || !indicator) return;
  const activeBtn = toolbar.querySelector('.tool-btn.active');
  if (!activeBtn) {
    indicator.style.opacity = '0';
    return;
  }
  toolbar.classList.add('indicator-ready');
  indicator.style.opacity = '1';
  indicator.style.width = `${activeBtn.offsetWidth}px`;
  indicator.style.height = `${activeBtn.offsetHeight}px`;
  indicator.style.transform = `translate3d(${activeBtn.offsetLeft}px, 0, 0)`;

  if (scrollIntoView) {
    const left = activeBtn.offsetLeft;
    const right = left + activeBtn.offsetWidth;
    if (left < toolbar.scrollLeft + 8) {
      toolbar.scrollLeft = Math.max(0, left - 12);
    } else if (right > toolbar.scrollLeft + toolbar.clientWidth - 8) {
      toolbar.scrollLeft = right - toolbar.clientWidth + 12;
    }
  }
  updateDockScrollState();
}

export function updateDockScrollState() {
  const toolbar = document.getElementById('mainToolbar');
  const shell = document.getElementById('dockShell');
  if (!toolbar || !shell) return;
  const maxScroll = toolbar.scrollWidth - toolbar.clientWidth;
  shell.classList.toggle('has-overflow-left', maxScroll > 2 && toolbar.scrollLeft > 2);
  shell.classList.toggle('has-overflow-right', maxScroll > 2 && toolbar.scrollLeft < maxScroll - 2);
}

export function updateQuickBar() {
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  const bar = document.getElementById('selectionQuickBar');
  if (!bar) return;
  const hasGroup = sel.some((e) => !!e.groupId);
  const locked = sel.some((e) => !!e.locked);
  const canGroup = sel.length > 1 && !sel.every((e) => e.groupId && e.groupId === sel[0].groupId);
  bar.classList.toggle('hidden', state.presentMode || !(sel.length > 1 || hasGroup || locked));
  document.getElementById('qBtnGroup')?.classList.toggle('hidden', !canGroup);
  document.getElementById('qBtnUngroup')?.classList.toggle('hidden', !hasGroup);
  const qLock = document.getElementById('qBtnLock');
  if (qLock) qLock.textContent = locked ? 'Unlock' : 'Lock';
}

export function syncPropsPanel() {
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  const src = sel.length === 1 ? sel[0] : state.style;

  document.querySelectorAll('[data-prop]').forEach((group) => {
    const prop = group.dataset.prop;
    const val = src[prop];
    group.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', String(val) === btn.dataset.val);
    });
  });

  const op = src.opacity ?? 100;
  const opRange = document.getElementById('opacityRange');
  const opVal = document.getElementById('opacityVal');
  if (opRange) opRange.value = op;
  if (opVal) opVal.textContent = `${op}%`;

  const sp = document.getElementById('strokePicker');
  if (sp && /^#[0-9a-f]{6}$/i.test(src.strokeColor || '')) sp.value = src.strokeColor;
  const bp = document.getElementById('bgPicker');
  if (bp && /^#[0-9a-f]{6}$/i.test(src.backgroundColor || '')) bp.value = src.backgroundColor;

  document.querySelectorAll('#strokeSwatches .swatch').forEach((sw) => {
    sw.classList.toggle('swatch-selected', (sw.dataset.hex || '').toLowerCase() === (src.strokeColor || '').toLowerCase());
  });
  document.querySelectorAll('#bgSwatches .swatch').forEach((sw) => {
    sw.classList.toggle('swatch-selected', (sw.dataset.hex || '').toLowerCase() === (src.backgroundColor || '').toLowerCase());
  });

  document.getElementById('fmtBold')?.classList.toggle('active', !!src.bold);
  document.getElementById('fmtItalic')?.classList.toggle('active', !!src.italic);
  const align = src.textAlign || 'left';
  document.getElementById('alignLeft')?.classList.toggle('active', align === 'left');
  document.getElementById('alignCenter')?.classList.toggle('active', align === 'center');
  document.getElementById('alignRight')?.classList.toggle('active', align === 'right');

  const actLock = document.getElementById('actLock');
  if (actLock) actLock.textContent = sel.some((e) => e.locked) ? 'Unlock' : 'Lock';
}

function groupSelected() {
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  if (sel.length < 2) return;
  const gid = 'g_' + uid();
  sel.forEach((e) => { e.groupId = gid; });
  pushHistory();
  updateQuickBar();
  showToast(`Linked ${sel.length} objects`);
}

function ungroupSelected() {
  state.elements.filter((e) => state.selectedIds.has(e.id)).forEach((e) => { delete e.groupId; });
  pushHistory();
  updateQuickBar();
  showToast('Objects unlinked');
}

function toggleLock() {
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  if (!sel.length) return;
  const next = !sel.some((e) => e.locked);
  sel.forEach((e) => { e.locked = next; });
  pushHistory();
  updateQuickBar();
  syncPropsPanel();
  showToast(next ? 'Locked' : 'Unlocked');
}

function toggleList(kind) {
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id) && TEXT_CAPABLE.has(e.type) && !e.locked);
  if (!sel.length) {
    showToast('Select an unlocked note or text box first');
    return;
  }
  for (const el of sel) {
    const lines = (el.text || 'First item\nSecond item').split('\n');
    let idx = 1;
    el.text = lines.map((l) => {
      const clean = l.replace(/^\s*([•\-]|\d+\.)\s+/, '');
      return kind === 'bullet' ? `• ${clean}` : `${idx++}. ${clean}`;
    }).join('\n');
  }
  pushHistory();
}

function insertShapeCenter(item) {
  const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
  const el = item.make();
  el.x = c.x - el.w / 2;
  el.y = c.y - el.h / 2;
  state.elements.push(el);
  state.selectedIds = new Set([el.id]);
  pushHistory();
  notifySelectionChange();
  showToast(`Added ${item.name}`);
}

export function openConfirmClear() {
  closeDrawers();
  const modal = document.getElementById('confirmModal');
  const card = document.getElementById('confirmCard');
  modal?.classList.remove('hidden');
  if (card) {
    card.classList.remove('modal-enter');
    void card.offsetWidth;
    card.classList.add('modal-enter');
  }
}

export function loadDemoBoard() {
  closeDrawers();
  const f1 = makeEl('frame', -320, -170, 740, 340, { text: 'Slide 1 — Overview' });
  const u = makeEl('user', -260, -70, 110, 130, { backgroundColor: '#a5d8ff', text: 'User' });
  const box = makeEl('rectangle', -70, -45, 160, 80, { backgroundColor: '#b2f2bb', text: 'Plan' });
  const note = makeEl('sticky', 165, -75, 190, 150, { backgroundColor: '#fff3a8', text: '• Snap arrows\n• Edit text' });
  const a1 = makeEl('arrow', -150, -5, 80, 0, {
    startBind: { shapeId: u.id, anchor: { type: 'rel', rx: 1, ry: 0.5 } },
    endBind: { shapeId: box.id, anchor: { type: 'rel', rx: 0, ry: 0.5 } }
  });
  const a2 = makeEl('arrow', 90, -5, 75, 0, {
    startBind: { shapeId: box.id, anchor: { type: 'rel', rx: 1, ry: 0.5 } },
    endBind: { shapeId: note.id, anchor: { type: 'rel', rx: 0, ry: 0.5 } }
  });

  const f2 = makeEl('frame', 520, -170, 620, 340, { text: 'Slide 2 — Ship' });
  const dec = makeEl('diamond', 580, -65, 155, 120, { backgroundColor: '#ffe8cc', text: 'Ready?' });
  const db = makeEl('cylinder', 840, -60, 130, 115, { backgroundColor: '#b2f2bb', text: 'Cloud DB' });
  const bulb = makeEl('bulb', 1005, -75, 110, 140, { backgroundColor: '#ffec99', text: 'Launch!' });
  const a3 = makeEl('arrow', 735, -5, 105, 0, {
    startBind: { shapeId: dec.id, anchor: { type: 'rel', rx: 1, ry: 0.5 } },
    endBind: { shapeId: db.id, anchor: { type: 'rel', rx: 0, ry: 0.5 } }
  });

  state.elements = [f1, f2, u, box, note, a1, a2, dec, db, bulb, a3];
  state.selectedIds.clear();
  syncConnectors();
  pushHistory();
  notifySelectionChange();
  fitToScreen();
  showToast('Demo loaded (2 slides ready to Present)');
}

function getCommands() {
  return [
    { label: 'Present / Start Presentation', icon: 'ti-player-play', run: () => startPresentation(closeDrawers) },
    { label: 'Fit to Screen', icon: 'ti-focus-centered', run: () => fitToScreen() },
    { label: 'Toggle Minimap (M)', icon: 'ti-map', run: () => toggleMinimap() },
    { label: 'Toggle Dark Mode', icon: 'ti-moon', run: () => { state.dark = !state.dark; applyTheme(); } },
    { label: 'Toggle Zen Mode (Alt+Z)', icon: 'ti-focus-2', run: () => document.body.classList.toggle('zen-mode') },
    { label: 'Open Style & Colors', icon: 'ti-adjustments-horizontal', run: () => document.getElementById('propsPanel')?.classList.remove('hidden') },
    { label: 'Open Shape Library', icon: 'ti-layout-grid', run: () => document.getElementById('libraryDrawer')?.classList.remove('hidden') },
    { label: 'Add 3D Sticky Note', icon: 'ti-note', run: () => insertShapeCenter(SHAPE_LIB[0]) },
    { label: 'Add Thought Cloud', icon: 'ti-cloud', run: () => insertShapeCenter(SHAPE_LIB[1]) },
    { label: 'Link / Group Selected (Ctrl+G)', icon: 'ti-link', run: () => groupSelected() },
    { label: 'Unlink Selected (Ctrl+Shift+G)', icon: 'ti-unlink', run: () => ungroupSelected() },
    { label: 'Lock / Unlock Selected (Ctrl+Shift+L)', icon: 'ti-lock', run: () => toggleLock() },
    { label: 'Format as Bullet List', icon: 'ti-list', run: () => toggleList('bullet') },
    { label: 'Format as Numbered List', icon: 'ti-list-numbers', run: () => toggleList('number') },
    { label: 'Load Demo Diagram', icon: 'ti-sparkles', run: () => loadDemoBoard() },
    { label: 'Export PNG', icon: 'ti-photo-down', run: () => exportPng() },
    { label: 'Export SVG', icon: 'ti-file-vector', run: () => exportSvg() },
    { label: 'Export JSON Backup', icon: 'ti-download', run: () => exportJson() },
    { label: 'New / Clear Canvas', icon: 'ti-trash', run: () => openConfirmClear() }
  ];
}

function renderCmdList(query = '') {
  const list = document.getElementById('cmdList');
  if (!list) return;
  const q = query.trim().toLowerCase();
  cmdFiltered = getCommands().filter((c) => c.label.toLowerCase().includes(q));
  cmdIdx = 0;
  list.innerHTML = '';
  if (!cmdFiltered.length) {
    list.innerHTML = '<div class="p-4 text-center text-xs text-[var(--text-secondary)]">No matching commands</div>';
    return;
  }
  cmdFiltered.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'menu-item' + (i === 0 ? ' cmd-active' : '');
    b.innerHTML = `<span class="cmd-ico-pill"><i class="ti ${c.icon}"></i></span><span>${c.label}</span>`;
    b.onclick = () => { closeCmdPalette(); c.run(); };
    list.appendChild(b);
  });
}

function highlightCmdRow() {
  const rows = document.querySelectorAll('#cmdList .menu-item');
  rows.forEach((r, i) => r.classList.toggle('cmd-active', i === cmdIdx));
  if (rows[cmdIdx]) rows[cmdIdx].scrollIntoView({ block: 'nearest' });
}

function openCmdPalette() {
  closeDrawers();
  const modal = document.getElementById('cmdModal');
  const card = document.getElementById('cmdCard');
  modal?.classList.remove('hidden');
  if (card) {
    card.classList.remove('modal-enter');
    void card.offsetWidth;
    card.classList.add('modal-enter');
  }
  const inp = document.getElementById('cmdInput');
  if (inp) {
    inp.value = '';
    renderCmdList('');
    setTimeout(() => inp.focus(), 10);
  }
}

function closeCmdPalette() {
  document.getElementById('cmdModal')?.classList.add('hidden');
}

function initSwatches() {
  const sWrap = document.getElementById('strokeSwatches');
  if (sWrap) {
    sWrap.innerHTML = '';
    STROKE_PALETTE.forEach((hex) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.hex = hex;
      b.style.background = hex;
      b.title = hex;
      b.onclick = () => {
        state.style.strokeColor = hex;
        state.elements
          .filter((e) => state.selectedIds.has(e.id) && !e.locked)
          .forEach((e) => { e.strokeColor = hex; });
        syncPropsPanel();
        pushHistory();
      };
      sWrap.appendChild(b);
    });
  }
  const bWrap = document.getElementById('bgSwatches');
  if (bWrap) {
    bWrap.innerHTML = '';
    BG_PALETTE.forEach((hex) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (hex === 'transparent' ? ' swatch-transparent' : '');
      b.dataset.hex = hex;
      if (hex !== 'transparent') b.style.background = hex;
      b.title = hex;
      b.onclick = () => {
        state.style.backgroundColor = hex;
        state.elements
          .filter((e) => state.selectedIds.has(e.id) && !e.locked)
          .forEach((e) => { e.backgroundColor = hex; });
        syncPropsPanel();
        pushHistory();
      };
      bWrap.appendChild(b);
    });
  }
}

function renderLibrary() {
  const wrap = document.getElementById('libraryList');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const item of SHAPE_LIB) {
    const b = document.createElement('button');
    b.draggable = true;
    b.className = 'library-card';
    b.innerHTML = `<span class="library-card-icon"><i class="ti ${item.icon} btn-ico"></i></span><span class="truncate max-w-full">${item.name}</span>`;
    b.onclick = () => { insertShapeCenter(item); closeDrawers(); };
    b.addEventListener('dragstart', () => { dragLibItem = item; });
    wrap.appendChild(b);
  }
}

function duplicateSelected() {
  const copies = state.elements
    .filter((e) => state.selectedIds.has(e.id))
    .map((e) => ({
      ...JSON.parse(JSON.stringify(e)),
      id: uid(),
      x: e.x + 24,
      y: e.y + 24,
      locked: false
    }));
  if (!copies.length) return;
  state.elements.push(...copies);
  state.selectedIds = new Set(copies.map((c) => c.id));
  pushHistory();
  updateQuickBar();
  syncPropsPanel();
}

function copySelected() {
  state.clipboard = state.elements
    .filter((el) => state.selectedIds.has(el.id))
    .map((el) => JSON.parse(JSON.stringify(el)));
  if (state.clipboard.length) showToast(`Copied ${state.clipboard.length} item(s)`);
}

function pasteClipboard(targetWorld = null) {
  if (!state.clipboard.length) return;
  let dx = 24;
  let dy = 24;
  if (targetWorld) {
    const minX = Math.min(...state.clipboard.map((c) => c.x));
    const minY = Math.min(...state.clipboard.map((c) => c.y));
    dx = targetWorld.x - minX;
    dy = targetWorld.y - minY;
  }
  const pasted = state.clipboard.map((el) => ({
    ...JSON.parse(JSON.stringify(el)),
    id: uid(),
    x: el.x + dx,
    y: el.y + dy,
    locked: false
  }));
  state.elements.push(...pasted);
  state.selectedIds = new Set(pasted.map((p) => p.id));
  pushHistory();
  updateQuickBar();
  syncPropsPanel();
}

function deleteSelected() {
  const before = state.elements.length;
  state.elements = state.elements.filter((el) => !state.selectedIds.has(el.id) || el.locked);
  state.selectedIds.clear();
  if (state.elements.length !== before) {
    syncConnectors();
    pushHistory();
  }
  updateQuickBar();
  syncPropsPanel();
}

function bringToFront() {
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  const rest = state.elements.filter((e) => !state.selectedIds.has(e.id));
  state.elements = [...rest, ...sel];
  pushHistory();
}

function sendToBack() {
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  const rest = state.elements.filter((e) => !state.selectedIds.has(e.id));
  state.elements = [...sel, ...rest];
  pushHistory();
}

function selectAllElements() {
  state.selectedIds = new Set(state.elements.map((e) => e.id));
  updateQuickBar();
  syncPropsPanel();
}

function openContextMenu(clientX, clientY) {
  const cm = document.getElementById('contextMenu');
  if (!cm) return;
  closeDrawers();
  if (state.editingId) commitTextEditor();

  const w = screenToWorld(clientX, clientY);
  const hit = hitTest(w.x, w.y, false);

  if (hit) {
    if (!state.selectedIds.has(hit.id)) {
      state.selectedIds = expandGroups(new Set([hit.id]));
      notifySelectionChange();
    }
  } else {
    state.selectedIds.clear();
    notifySelectionChange();
  }

  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  const items = [];
  const addItem = (label, icon, run, opts = {}) => items.push({ type: 'item', label, icon, run, ...opts });
  const addSep = () => {
    if (items.length && items[items.length - 1].type !== 'sep') items.push({ type: 'sep' });
  };

  if (sel.length) {
    const allLocked = sel.every((e) => e.locked);
    const anyLocked = sel.some((e) => e.locked);
    const hasGroup = sel.some((e) => !!e.groupId);
    const canGroup = sel.length > 1 && !sel.every((e) => e.groupId && e.groupId === sel[0].groupId);
    const canEditText = sel.length === 1 && TEXT_CAPABLE.has(sel[0].type) && !sel[0].locked;
    const canFormatText = sel.some((e) => TEXT_CAPABLE.has(e.type) && !e.locked);

    if (canEditText) {
      addItem('Edit Text', 'ti-pencil', () => openTextEditor(sel[0]), { kbd: 'DblClick' });
      addSep();
    }

    addItem('Copy', 'ti-copy', copySelected, { kbd: 'Ctrl+C' });
    addItem('Paste', 'ti-clipboard', () => pasteClipboard(w), { kbd: 'Ctrl+V', disabled: !state.clipboard.length });
    addItem('Duplicate', 'ti-copy-plus', duplicateSelected, { kbd: 'Ctrl+D' });

    if (canGroup || hasGroup) {
      addSep();
      if (canGroup) addItem('Group / Link', 'ti-link', groupSelected, { kbd: 'Ctrl+G' });
      if (hasGroup) addItem('Ungroup / Unlink', 'ti-unlink', ungroupSelected, { kbd: 'Ctrl+⇧G' });
    }

    addSep();
    addItem('Bring to Front', 'ti-stack-front', bringToFront);
    addItem('Send to Back', 'ti-stack-back', sendToBack);

    if (canFormatText) {
      addSep();
      addItem('Bullet List', 'ti-list', () => toggleList('bullet'));
      addItem('Numbered List', 'ti-list-numbers', () => toggleList('number'));
    }

    addSep();
    addItem(anyLocked ? 'Unlock' : 'Lock', anyLocked ? 'ti-lock-open' : 'ti-lock', toggleLock, { kbd: 'Ctrl+⇧L' });
    addItem('Style & Colors', 'ti-adjustments-horizontal', () => {
      syncPropsPanel();
      const p = document.getElementById('propsPanel');
      if (p) {
        p.classList.remove('hidden', 'panel-enter');
        void p.offsetWidth;
        p.classList.add('panel-enter');
      }
    });

    addSep();
    addItem(
      sel.length > 1 ? `Delete (${sel.length})` : 'Delete',
      'ti-trash',
      deleteSelected,
      { kbd: 'Del', danger: true, disabled: allLocked }
    );
  } else {
    addItem('Paste Here', 'ti-clipboard', () => pasteClipboard(w), { kbd: 'Ctrl+V', disabled: !state.clipboard.length });
    addItem('Select All', 'ti-select-all', selectAllElements, { kbd: 'Ctrl+A', disabled: !state.elements.length });
    addSep();
    addItem('Fit to Screen', 'ti-focus-centered', fitToScreen);
    addItem('Command Palette', 'ti-bolt', openCmdPalette, { kbd: 'Ctrl+K' });
    addItem(state.dark ? 'Light Mode' : 'Dark Mode', state.dark ? 'ti-sun' : 'ti-moon', () => {
      state.dark = !state.dark;
      applyTheme();
    });
    addItem('Toggle Minimap', 'ti-map', toggleMinimap, { kbd: 'M' });
  }

  cm.innerHTML = '';
  for (const it of items) {
    if (it.type === 'sep') {
      const sep = document.createElement('div');
      sep.className = 'ctx-sep';
      cm.appendChild(sep);
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'menu-item' + (it.danger ? ' danger-item' : '');
    if (it.disabled) b.disabled = true;
    b.innerHTML =
      `<i class="ti ${it.icon} text-[16px] shrink-0"></i>` +
      `<span class="flex-1 truncate">${it.label}</span>` +
      (it.kbd ? `<span class="kbd-chip">${it.kbd}</span>` : '');
    b.onclick = (ev) => {
      ev.stopPropagation();
      closeContextMenu();
      if (!it.disabled) it.run();
    };
    cm.appendChild(b);
  }

  cm.classList.remove('hidden', 'popover-open');
  // Measure after showing so viewport clamping is exact
  const mw = cm.offsetWidth || 238;
  const mh = cm.offsetHeight || 220;
  const left = clamp(clientX, 8, Math.max(8, window.innerWidth - mw - 8));
  const top = clamp(clientY, 8, Math.max(8, window.innerHeight - mh - 8));
  cm.style.left = `${left}px`;
  cm.style.top = `${top}px`;
  void cm.offsetWidth;
  cm.classList.add('popover-open');
}

export function initUI() {
  const canvas = getMainCanvas();
  initSwatches();
  renderLibrary();

  // Capture-phase icon micro-animation listener so Library & Theme icons animate smoothly
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.ui-btn, .tool-btn, .seg-btn, .cta-btn');
    if (!btn || btn.disabled) return;
    const icon = btn.querySelector('.btn-ico');
    if (!icon) return;

    clearTimeout(btn._animTimer);
    btn.classList.remove('is-animating');
    requestAnimationFrame(() => {
      btn.classList.add('is-animating');
      const cleanup = () => {
        btn.classList.remove('is-animating');
        clearTimeout(btn._animTimer);
      };
      icon.addEventListener('animationend', cleanup, { once: true });
      btn._animTimer = setTimeout(cleanup, 600);
    });
  }, true);

  // Drag & drop from Shape Library onto canvas
  if (canvas) {
    canvas.addEventListener('dragover', (e) => {
      if (state.presentMode || !dragLibItem) return;
      e.preventDefault();
    });
    canvas.addEventListener('drop', (e) => {
      if (state.presentMode || !dragLibItem) return;
      e.preventDefault();
      const w = screenToWorld(e.clientX, e.clientY);
      const el = dragLibItem.make();
      el.x = w.x - el.w / 2;
      el.y = w.y - el.h / 2;
      state.elements.push(el);
      state.selectedIds = new Set([el.id]);
      dragLibItem = null;
      pushHistory();
      notifySelectionChange();
    });
    // Right-click context menu on drawn objects & empty canvas
    canvas.addEventListener('contextmenu', (e) => {
      if (state.presentMode) return;
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY);
    });
  }

  // Close context menu when clicking anywhere outside it or on wheel/resize
  document.addEventListener('pointerdown', (e) => {
    const cm = document.getElementById('contextMenu');
    if (cm && !cm.classList.contains('hidden') && !cm.contains(e.target)) {
      closeContextMenu();
    }
  });
  window.addEventListener('wheel', closeContextMenu, { passive: true });
  window.addEventListener('resize', closeContextMenu);

  // Toolbar tool buttons + smooth wheel horizontal scroll & chevron navigation
  document.querySelectorAll('#mainToolbar .tool-btn[data-tool]').forEach((b) => {
    b.onclick = () => setTool(b.dataset.tool);
  });

  const mainToolbar = document.getElementById('mainToolbar');
  if (mainToolbar) {
    mainToolbar.addEventListener('scroll', updateDockScrollState, { passive: true });
    mainToolbar.addEventListener('wheel', (e) => {
      if (mainToolbar.scrollWidth <= mainToolbar.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        mainToolbar.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }
  document.getElementById('btnDockPrev')?.addEventListener('click', () => {
    if (mainToolbar) mainToolbar.scrollLeft -= 160;
  });
  document.getElementById('btnDockNext')?.addEventListener('click', () => {
    if (mainToolbar) mainToolbar.scrollLeft += 160;
  });

  document.getElementById('btnMenu').onclick = (e) => {
    e.stopPropagation();
    const d = document.getElementById('workspaceDrawer');
    const h = d.classList.contains('hidden');
    closeDrawers();
    if (h) {
      d.classList.remove('hidden');
      d.classList.add('panel-enter');
    }
  };

  document.getElementById('btnLibrary').onclick = (e) => {
    e.stopPropagation();
    const d = document.getElementById('libraryDrawer');
    const h = d.classList.contains('hidden');
    closeDrawers();
    if (h) {
      d.classList.remove('hidden');
      d.classList.add('panel-enter');
    }
  };
  document.getElementById('btnCloseLib').onclick = () => {
    const d = document.getElementById('libraryDrawer');
    d?.classList.add('hidden');
    d?.classList.remove('panel-enter');
  };

  // Viewport-clamped Theme menu (fits safely inside 320px-360px screens)
  document.getElementById('btnThemePicker').onclick = (e) => {
    e.stopPropagation();
    const m = document.getElementById('themeMenu');
    const h = m.classList.contains('hidden');
    closeDrawers();
    if (h) {
      m.classList.remove('hidden');
      const r = e.currentTarget.getBoundingClientRect();
      const mw = m.offsetWidth || 206;
      const left = clamp(r.right - mw, 8, Math.max(8, window.innerWidth - mw - 8));
      const top = clamp(r.bottom + 6, 8, Math.max(8, window.innerHeight - (m.offsetHeight || 240) - 8));
      m.style.top = `${top}px`;
      m.style.left = `${left}px`;
      m.classList.add('popover-open');
    }
  };

  document.querySelectorAll('.theme-opt').forEach((b) => {
    b.onclick = () => {
      state.boardTheme = b.dataset.theme;
      closeDrawers();
      applyTheme();
      showToast(`Theme: ${BOARD_THEMES[state.boardTheme].label}`);
    };
  });

  document.getElementById('btnDarkTop').onclick = () => {
    state.dark = !state.dark;
    applyTheme();
  };
  document.getElementById('btnToggleProps').onclick = () => {
    const p = document.getElementById('propsPanel');
    if (!p) return;
    const willOpen = p.classList.contains('hidden');
    if (willOpen) {
      syncPropsPanel();
      p.classList.remove('hidden');
      p.classList.remove('panel-enter');
      void p.offsetWidth;
      p.classList.add('panel-enter');
    } else {
      p.classList.add('hidden');
      p.classList.remove('panel-enter');
    }
  };
  document.getElementById('btnCloseProps').onclick = () => {
    const p = document.getElementById('propsPanel');
    p?.classList.add('hidden');
    p?.classList.remove('panel-enter');
  };

  // Board title blur & Enter save
  const titleInp = document.getElementById('boardTitleInput');
  const commitTitle = () => {
    state.name = titleInp.value.trim() || 'Untitled';
    titleInp.value = state.name;
    document.title = `${state.name} — Draw The Plan`;
    saveState();
  };
  titleInp.addEventListener('blur', commitTitle);
  titleInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      titleInp.blur();
    }
  });

  // Persist custom color pickers & opacity slider on debounced input + change
  let styleSaveT = null;
  const debouncedStyleSave = () => {
    clearTimeout(styleSaveT);
    styleSaveT = setTimeout(() => saveState(), 250);
  };

  const strokePicker = document.getElementById('strokePicker');
  strokePicker.oninput = (e) => {
    state.style.strokeColor = e.target.value;
    state.elements
      .filter((el) => state.selectedIds.has(el.id) && !el.locked)
      .forEach((el) => { el.strokeColor = e.target.value; });
    debouncedStyleSave();
  };
  strokePicker.onchange = () => pushHistory();

  const bgPicker = document.getElementById('bgPicker');
  bgPicker.oninput = (e) => {
    state.style.backgroundColor = e.target.value;
    state.elements
      .filter((el) => state.selectedIds.has(el.id) && !el.locked)
      .forEach((el) => { el.backgroundColor = e.target.value; });
    debouncedStyleSave();
  };
  bgPicker.onchange = () => pushHistory();

  const opacityRange = document.getElementById('opacityRange');
  opacityRange.oninput = (e) => {
    const v = parseInt(e.target.value, 10);
    document.getElementById('opacityVal').textContent = `${v}%`;
    state.style.opacity = v;
    state.elements
      .filter((el) => state.selectedIds.has(el.id) && !el.locked)
      .forEach((el) => { el.opacity = v; });
    debouncedStyleSave();
  };
  opacityRange.onchange = () => pushHistory();

  document.querySelectorAll('[data-prop]').forEach((g) => {
    const prop = g.dataset.prop;
    g.querySelectorAll('.seg-btn').forEach((b) => {
      b.onclick = () => {
        const val = (prop === 'strokeWidth' || prop === 'roughness' || prop === 'fontSize')
          ? parseFloat(b.dataset.val)
          : b.dataset.val;
        state.style[prop] = val;
        state.elements
          .filter((el) => state.selectedIds.has(el.id) && !el.locked)
          .forEach((el) => { el[prop] = val; });
        g.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        pushHistory();
      };
    });
  });

  // Locked shape protection on Bold, Italic, Lists & Text Alignment
  document.getElementById('fmtBullet').onclick = () => toggleList('bullet');
  document.getElementById('fmtNumber').onclick = () => toggleList('number');
  document.getElementById('fmtBold').onclick = () => {
    state.style.bold = !state.style.bold;
    state.elements
      .filter((e) => state.selectedIds.has(e.id) && !e.locked)
      .forEach((e) => { e.bold = state.style.bold; });
    syncPropsPanel();
    pushHistory();
  };
  document.getElementById('fmtItalic').onclick = () => {
    state.style.italic = !state.style.italic;
    state.elements
      .filter((e) => state.selectedIds.has(e.id) && !e.locked)
      .forEach((e) => { e.italic = state.style.italic; });
    syncPropsPanel();
    pushHistory();
  };
  ['Left', 'Center', 'Right'].forEach((dir) => {
    document.getElementById('align' + dir).onclick = () => {
      const a = dir.toLowerCase();
      state.style.textAlign = a;
      state.elements
        .filter((e) => state.selectedIds.has(e.id) && !e.locked)
        .forEach((e) => { e.textAlign = a; });
      syncPropsPanel();
      pushHistory();
    };
  });

  // Layer / Duplicate / Delete / Group / Lock actions
  document.getElementById('actFront').onclick = bringToFront;
  document.getElementById('actBack').onclick = sendToBack;
  document.getElementById('actDup').onclick = duplicateSelected;
  document.getElementById('actDel').onclick = deleteSelected;
  document.getElementById('actGroup').onclick = groupSelected;
  document.getElementById('actUngroup').onclick = ungroupSelected;
  document.getElementById('actLock').onclick = toggleLock;
  document.getElementById('qBtnGroup').onclick = groupSelected;
  document.getElementById('qBtnUngroup').onclick = ungroupSelected;
  document.getElementById('qBtnLock').onclick = toggleLock;

  // Bottom bar controls
  document.getElementById('btnZoomIn').onclick = () => {
    zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, state.camera.zoom * 1.25);
  };
  document.getElementById('btnZoomOut').onclick = () => {
    zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, state.camera.zoom / 1.25);
  };
  document.getElementById('btnZoomReset').onclick = () => {
    state.camera.zoom = 1;
    document.getElementById('btnZoomReset').textContent = '100%';
  };
  document.getElementById('btnUndo').onclick = undo;
  document.getElementById('btnRedo').onclick = redo;
  document.getElementById('btnMinimapToggle').onclick = toggleMinimap;
  document.getElementById('btnFitScreen').onclick = fitToScreen;
  document.getElementById('btnMinimapFit').onclick = fitToScreen;

  // Command Palette
  document.getElementById('btnCmdToolbar').onclick = openCmdPalette;
  document.getElementById('btnCloseCmd').onclick = closeCmdPalette;
  document.getElementById('cmdInput').oninput = (e) => renderCmdList(e.target.value);
  document.getElementById('cmdInput').onkeydown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdFiltered.length) {
        cmdIdx = (cmdIdx + 1) % cmdFiltered.length;
        highlightCmdRow();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdFiltered.length) {
        cmdIdx = (cmdIdx - 1 + cmdFiltered.length) % cmdFiltered.length;
        highlightCmdRow();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (cmdFiltered[cmdIdx]) {
        const fn = cmdFiltered[cmdIdx].run;
        closeCmdPalette();
        fn();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCmdPalette();
    }
  };
  document.getElementById('cmdModal').addEventListener('click', (e) => {
    if (e.target.id === 'cmdModal') closeCmdPalette();
  });

  // Custom Confirmation Modal (New/Clear respects locked shapes & resets title)
  document.getElementById('btnConfirmCancel').onclick = () => {
    document.getElementById('confirmModal')?.classList.add('hidden');
  };
  document.getElementById('btnConfirmOk').onclick = () => {
    document.getElementById('confirmModal')?.classList.add('hidden');
    state.elements = state.elements.filter((e) => e.locked);
    state.selectedIds.clear();
    state.name = 'Untitled';
    titleInp.value = 'Untitled';
    document.title = 'Untitled — Draw The Plan';
    pushHistory();
    updateQuickBar();
    syncPropsPanel();
    showToast(state.elements.length ? 'Cleared unlocked shapes' : 'Board cleared');
  };

  // Workspace menu actions
  document.getElementById('menuDemo').onclick = loadDemoBoard;
  document.getElementById('menuZen').onclick = () => { closeDrawers(); document.body.classList.add('zen-mode'); };
  document.getElementById('exitZenBtn').onclick = () => document.body.classList.remove('zen-mode');
  document.getElementById('menuExportPng').onclick = () => { closeDrawers(); exportPng(); };
  document.getElementById('menuExportSvg').onclick = () => { closeDrawers(); exportSvg(); };
  document.getElementById('menuExportJson').onclick = () => { closeDrawers(); exportJson(); };
  document.getElementById('menuImportJson').onclick = () => {
    closeDrawers();
    document.getElementById('jsonFileInput')?.click();
  };
  document.getElementById('menuClear').onclick = openConfirmClear;

  // Present button
  document.getElementById('btnPresent').onclick = () => startPresentation(closeDrawers);

  // File inputs
  document.getElementById('imageFileInput').onchange = (e) => {
    const f = e.target.files?.[0];
    if (f) handleImageFile(f);
    e.target.value = '';
  };
  document.getElementById('jsonFileInput').onchange = (e) => {
    const f = e.target.files?.[0];
    if (f) importJsonFile(f, titleInp);
    e.target.value = '';
  };

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    // Only slide navigation & Escape allowed in Presentation Mode
    if (state.presentMode) {
      if (e.key === 'Escape') { e.preventDefault(); exitPresentation(); return; }
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault(); goToSlide(state.presentIdx + 1, true); return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault(); goToSlide(state.presentIdx - 1, true); return;
      }
      return;
    }

    if (e.key === 'Escape') {
      document.body.classList.remove('zen-mode');
      document.getElementById('confirmModal')?.classList.add('hidden');
      closeCmdPalette();
      closeDrawers();
      state.selectedIds.clear();
      updateQuickBar();
      syncPropsPanel();
      return;
    }

    if (state.editingId || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;

    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;

    if (e.altKey && k === 'z') { e.preventDefault(); document.body.classList.toggle('zen-mode'); return; }
    if (mod && k === 'k') { e.preventDefault(); openCmdPalette(); return; }
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? ungroupSelected() : groupSelected(); return; }
    if (mod && e.shiftKey && k === 'l') { e.preventDefault(); toggleLock(); return; }

    // Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+D run BEFORE single-key tool shortcuts
    if (mod && k === 'a') {
      e.preventDefault();
      selectAllElements();
      return;
    }
    if (mod && k === 'c') {
      e.preventDefault();
      copySelected();
      return;
    }
    if (mod && k === 'v') {
      e.preventDefault();
      pasteClipboard();
      return;
    }
    if (mod && k === 'd') {
      e.preventDefault();
      duplicateSelected();
      return;
    }

    if (mod || e.altKey) return;
    if (k === 'm') { toggleMinimap(); return; }
    if (e.key === ' ') { state.spaceDown = true; return; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteSelected();
      return;
    }

    const map = {
      h: 'hand', v: 'select', '1': 'select',
      r: 'rectangle', '2': 'rectangle',
      d: 'diamond', '3': 'diamond',
      o: 'ellipse', '4': 'ellipse',
      a: 'arrow', '5': 'arrow',
      l: 'line', '6': 'line',
      p: 'freedraw', '7': 'freedraw',
      t: 'text', '8': 'text',
      i: 'image', '9': 'image',
      f: 'frame', e: 'eraser'
    };
    if (map[k]) setTool(map[k]);
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') state.spaceDown = false;
  });
}
