/* =========================================================================
   TOOLS: Mouse/Touch/Pinch, Text Focus Fix, Shift Multi-Select & 1:1,
          Curved Arrows & Pinch-Safe Deferred Drag-to-Erase
   ========================================================================= */
import {
  state, TEXT_CAPABLE, getMainCanvas, clamp,
  screenToWorld, makeEl, updateZoomLabel,
  pushHistory, expandGroups, setTool, notifySelectionChange
} from './state.js';
import {
  getElBounds, findNearestSnap, syncConnectors,
  hitHandle, hitTest, scaleElementFromOrigin
} from './geometry.js';
import { openTextEditor, commitTextEditor, syncActiveTextEditor } from './textEditor.js';

export function zoomAt(sx, sy, target) {
  const nz = clamp(target, 0.02, 8);
  const before = screenToWorld(sx, sy);
  state.camera.zoom = nz;
  const after = screenToWorld(sx, sy);
  state.camera.x += before.x - after.x;
  state.camera.y += before.y - after.y;
  updateZoomLabel();
  syncActiveTextEditor();
}

export function initTools(onCanvasInteract) {
  const canvas = getMainCanvas();
  if (!canvas) return;

  const activePtrs = new Map();
  let pinch = null;
  let lastTap = { time: 0, x: 0, y: 0, id: null };

  canvas.addEventListener('pointerdown', (e) => {
    if (state.presentMode) return; // Strict read-only lock during presentation
    if (e.button === 2) return; // Right-click handled by contextmenu
    const wasEditing = !!state.editingId;
    if (wasEditing) commitTextEditor();
    if (typeof onCanvasInteract === 'function') onCanvasInteract();
    if (wasEditing && state.tool === 'text') return; // First click outside commits text; next click creates a new one

    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Second finger detected: cancel draw/marquee/deferred eraser cleanly and start pinch-zoom
    if (activePtrs.size === 2) {
      if (state.interaction?.type === 'draw' && state.interaction.el) {
        state.elements = state.elements.filter((x) => x.id !== state.interaction.el.id);
      }
      state.pendingEraseIds.clear();
      state.interaction = null;
      state.marquee = null;
      const pts = [...activePtrs.values()];
      pinch = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        zoom: state.camera.zoom,
        camX: state.camera.x,
        camY: state.camera.y
      };
      return;
    }

    const w = screenToWorld(e.clientX, e.clientY);
    state.hoverWorld = w;

    if (state.tool === 'hand' || state.spaceDown || e.button === 1) {
      state.interaction = {
        type: 'pan',
        sx: e.clientX,
        sy: e.clientY,
        cx: state.camera.x,
        cy: state.camera.y
      };
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    // Pinch-safe deferred eraser: collect IDs while dragging; delete on pointerup
    if (state.tool === 'eraser') {
      state.pendingEraseIds.clear();
      state.interaction = {
        type: 'erase',
        sx: e.clientX,
        sy: e.clientY,
        wx: w.x,
        wy: w.y,
        dragged: false
      };
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    // Text tool (8): e.preventDefault() keeps the newly focused textarea open; stays on Text tool
    if (state.tool === 'text') {
      e.preventDefault();
      const el = makeEl('text', w.x - 90, w.y - 20, 180, 44, { text: '' });
      state.elements.push(el);
      state.selectedIds = new Set([el.id]);
      notifySelectionChange();
      openTextEditor(el);
      return;
    }

    if (state.tool === 'select') {
      // Check resize/line handles (24px touch / 10px mouse) BEFORE hitTest & marquee
      const h = hitHandle(w.x, w.y, e);
      if (h) {
        e.preventDefault();
        if (h.type === 'lineStart') {
          state.interaction = { type: 'lineStart', el: h.el, ex: h.el.x + h.el.w, ey: h.el.y + h.el.h };
        } else if (h.type === 'lineEnd') {
          state.interaction = { type: 'lineEnd', el: h.el };
        } else if (h.type === 'lineCurve') {
          state.interaction = { type: 'lineCurve', el: h.el };
        } else {
          const sel = state.elements.filter((x) => state.selectedIds.has(x.id));
          state.interaction = {
            type: 'resize',
            h: h.h,
            ob: h.sb,
            sx: w.x,
            sy: w.y,
            orig: sel.map((el) => ({
              el,
              x: el.x,
              y: el.y,
              w: el.w,
              h: el.h,
              obX: h.sb.x,
              obY: h.sb.y,
              points: el.points ? el.points.map((p) => ({ x: p.x, y: p.y })) : null
            }))
          };
        }
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      const hit = hitTest(w.x, w.y, isTouch);
      const isMultiKey = e.shiftKey || e.ctrlKey || e.metaKey;
      if (hit) {
        if (isMultiKey) {
          const groupSet = expandGroups(new Set([hit.id]));
          if (state.selectedIds.has(hit.id)) {
            groupSet.forEach((id) => state.selectedIds.delete(id));
            notifySelectionChange();
            return;
          }
          groupSet.forEach((id) => state.selectedIds.add(id));
        } else if (!state.selectedIds.has(hit.id)) {
          state.selectedIds = expandGroups(new Set([hit.id]));
        }
        notifySelectionChange();

        const sel = state.elements.filter((x) => state.selectedIds.has(x.id));
        if (sel.length && !sel.some((x) => x.locked)) {
          state.interaction = {
            type: 'drag',
            sx: w.x,
            sy: w.y,
            moved: false,
            orig: sel.map((el) => ({ el, x: el.x, y: el.y }))
          };
          canvas.setPointerCapture(e.pointerId);
        }
      } else {
        if (!isMultiKey) state.selectedIds.clear();
        notifySelectionChange();
        state.interaction = { type: 'marquee', sx: w.x, sy: w.y };
        state.marquee = { x: w.x, y: w.y, w: 0, h: 0 };
        canvas.setPointerCapture(e.pointerId);
      }
      return;
    }

    let sx = w.x;
    let sy = w.y;
    let startBind = null;
    if (state.tool === 'line' || state.tool === 'arrow') {
      const snap = findNearestSnap(w.x, w.y, isTouch);
      if (snap) {
        sx = snap.x;
        sy = snap.y;
        startBind = { shapeId: snap.shapeId, anchor: snap.anchor };
      }
    }
    const extra = state.tool === 'freedraw'
      ? { points: [{ x: 0, y: 0 }] }
      : (state.tool === 'frame'
        ? { text: `Slide ${state.elements.filter((x) => x.type === 'frame').length + 1}` }
        : {});
    if (startBind) extra.startBind = startBind;

    const el = makeEl(state.tool, sx, sy, 0, 0, extra);
    state.elements.push(el);
    state.selectedIds = new Set([el.id]);
    state.interaction = { type: 'draw', el, sx, sy };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (state.presentMode) return;
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const w = screenToWorld(e.clientX, e.clientY);
    state.hoverWorld = w;
    if (activePtrs.has(e.pointerId)) {
      activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinch && activePtrs.size === 2) {
      const pts = [...activePtrs.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const nz = clamp(pinch.zoom * (dist / pinch.dist), 0.02, 8);
      const wmx = (pinch.midX - canvas.clientWidth / 2) / pinch.zoom + pinch.camX;
      const wmy = (pinch.midY - canvas.clientHeight / 2) / pinch.zoom + pinch.camY;
      state.camera.zoom = nz;
      state.camera.x = wmx - (midX - canvas.clientWidth / 2) / nz;
      state.camera.y = wmy - (midY - canvas.clientHeight / 2) / nz;
      updateZoomLabel();
      return;
    }

    const it = state.interaction;
    if (!it) {
      state.activeSnapTarget = (state.tool === 'line' || state.tool === 'arrow')
        ? findNearestSnap(w.x, w.y, isTouch)
        : null;
      return;
    }
    if (state.editingId) return;

    if (it.type === 'pan') {
      state.camera.x = it.cx - (e.clientX - it.sx) / state.camera.zoom;
      state.camera.y = it.cy - (e.clientY - it.sy) / state.camera.zoom;
    } else if (it.type === 'erase') {
      if (Math.hypot(e.clientX - it.sx, e.clientY - it.sy) > 4) it.dragged = true;
      if (it.dragged) {
        const hit = hitTest(w.x, w.y, isTouch);
        if (hit && !hit.locked) {
          state.pendingEraseIds.add(hit.id);
        }
      }
    } else if (it.type === 'drag') {
      const dx = w.x - it.sx;
      const dy = w.y - it.sy;
      if (Math.hypot(dx, dy) > 1) it.moved = true;
      for (const o of it.orig) {
        o.el.x = o.x + dx;
        o.el.y = o.y + dy;
      }
      syncConnectors();
    } else if (it.type === 'lineStart') {
      const snap = findNearestSnap(w.x, w.y, isTouch, it.el.id);
      state.activeSnapTarget = snap;
      const nx = snap ? snap.x : w.x;
      const ny = snap ? snap.y : w.y;
      it.el.x = nx;
      it.el.y = ny;
      it.el.w = it.ex - nx;
      it.el.h = it.ey - ny;
      if (snap) it.el.startBind = { shapeId: snap.shapeId, anchor: snap.anchor };
      else delete it.el.startBind;
    } else if (it.type === 'lineEnd') {
      const snap = findNearestSnap(w.x, w.y, isTouch, it.el.id);
      state.activeSnapTarget = snap;
      const nx = snap ? snap.x : w.x;
      const ny = snap ? snap.y : w.y;
      it.el.w = nx - it.el.x;
      it.el.h = ny - it.el.y;
      if (snap) it.el.endBind = { shapeId: snap.shapeId, anchor: snap.anchor };
      else delete it.el.endBind;
    } else if (it.type === 'lineCurve') {
      const mx = it.el.x + it.el.w / 2;
      const my = it.el.y + it.el.h / 2;
      it.el.curveX = 2 * w.x - mx - mx;
      it.el.curveY = 2 * w.y - my - my;
    } else if (it.type === 'resize') {
      const ob = it.ob;
      const dx = w.x - it.sx;
      const dy = w.y - it.sy;
      let nx = ob.x, ny = ob.y, nw = ob.w, nh = ob.h;
      if (it.h.includes('e')) nw = Math.max(24, ob.w + dx);
      if (it.h.includes('s')) nh = Math.max(24, ob.h + dy);
      if (it.h.includes('w')) { nw = Math.max(24, ob.w - dx); nx = ob.x + (ob.w - nw); }
      if (it.h.includes('n')) { nh = Math.max(24, ob.h - dy); ny = ob.y + (ob.h - nh); }
      const sx = nw / Math.max(1, ob.w);
      const sy = nh / Math.max(1, ob.h);
      for (const o of it.orig) {
        scaleElementFromOrigin(o, nx, ny, sx, sy);
      }
      syncConnectors();
    } else if (it.type === 'marquee') {
      state.marquee = {
        x: Math.min(it.sx, w.x),
        y: Math.min(it.sy, w.y),
        w: Math.abs(w.x - it.sx),
        h: Math.abs(w.y - it.sy)
      };
    } else if (it.type === 'draw') {
      const el = it.el;
      if (el.type === 'freedraw') {
        el.points.push({ x: w.x - el.x, y: w.y - el.y });
      } else if (el.type === 'line' || el.type === 'arrow') {
        const snap = findNearestSnap(w.x, w.y, isTouch, el.id);
        state.activeSnapTarget = snap;
        const ex = snap ? snap.x : w.x;
        const ey = snap ? snap.y : w.y;
        el.w = ex - it.sx;
        el.h = ey - it.sy;
        if (snap) el.endBind = { shapeId: snap.shapeId, anchor: snap.anchor };
        else delete el.endBind;
      } else {
        let dw = w.x - it.sx;
        let dh = w.y - it.sy;
        if (e.shiftKey && ['ellipse', 'rectangle', 'diamond'].includes(el.type)) {
          const side = Math.max(Math.abs(dw), Math.abs(dh));
          dw = (dw < 0 ? -1 : 1) * side;
          dh = (dh < 0 ? -1 : 1) * side;
        }
        el.w = dw;
        el.h = dh;
      }
    }
  });

  function cancelPtr(e) {
    activePtrs.delete(e.pointerId);
    if (activePtrs.size < 2) pinch = null;
    if (state.interaction?.type === 'erase') {
      state.pendingEraseIds.clear();
    }
    state.interaction = null;
    state.marquee = null;
    state.activeSnapTarget = null;
  }

  function endPtr(e) {
    activePtrs.delete(e.pointerId);
    if (activePtrs.size < 2) pinch = null;
    if (state.presentMode) {
      state.interaction = null;
      state.pendingEraseIds.clear();
      return;
    }

    const it = state.interaction;
    if (!it) return;
    state.interaction = null;
    state.activeSnapTarget = null;

    if (it.type === 'erase') {
      if (!it.dragged) {
        const hit = hitTest(it.wx, it.wy, e.pointerType === 'touch' || e.pointerType === 'pen');
        if (hit && !hit.locked) {
          state.pendingEraseIds.add(hit.id);
        }
      }
      if (state.pendingEraseIds.size > 0) {
        state.elements = state.elements.filter((x) => x.locked || !state.pendingEraseIds.has(x.id));
        state.pendingEraseIds.forEach((id) => state.selectedIds.delete(id));
        state.pendingEraseIds.clear();
        syncConnectors();
        pushHistory();
        notifySelectionChange();
      }
      return;
    }

    if (it.type === 'marquee' && state.marquee) {
      const m = state.marquee;
      state.marquee = null;
      if (m.w > 4 || m.h > 4) {
        const next = new Set((e.shiftKey || e.ctrlKey || e.metaKey) ? state.selectedIds : []);
        for (const el of state.elements) {
          const b = getElBounds(el);
          if (!(b.x + b.w < m.x || b.x > m.x + m.w || b.y + b.h < m.y || b.y > m.y + m.h)) {
            next.add(el.id);
          }
        }
        state.selectedIds = expandGroups(next);
        notifySelectionChange();
      }
    } else if (it.type === 'draw') {
      const b = getElBounds(it.el);
      const tiny = it.el.type === 'freedraw' ? it.el.points.length < 3 : (b.w < 5 && b.h < 5);
      if (tiny) {
        state.elements = state.elements.filter((x) => x.id !== it.el.id);
        state.selectedIds.clear();
      } else {
        if (!['line', 'arrow', 'freedraw'].includes(it.el.type)) {
          it.el.x = b.x;
          it.el.y = b.y;
          it.el.w = b.w;
          it.el.h = b.h;
        }
        // Keep the selected drawing tool active until the user switches it manually
        pushHistory();
        notifySelectionChange();
      }
    } else if ((it.type === 'drag' && it.moved) || ['resize', 'lineStart', 'lineEnd', 'lineCurve'].includes(it.type)) {
      pushHistory();
    } else if (it.type === 'drag' && !it.moved && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
      // Touch double-tap to open inline text editor
      const now = performance.now();
      const w = screenToWorld(e.clientX, e.clientY);
      const hit = hitTest(w.x, w.y, true);
      if (hit && TEXT_CAPABLE.has(hit.type) && !hit.locked &&
          lastTap.id === hit.id && (now - lastTap.time) < 320 &&
          Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 28) {
        lastTap = { time: 0, x: 0, y: 0, id: null };
        state.selectedIds = new Set([hit.id]);
        notifySelectionChange();
        openTextEditor(hit);
      } else {
        lastTap = { time: now, x: e.clientX, y: e.clientY, id: hit ? hit.id : null };
      }
    }
  }

  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', cancelPtr);

  canvas.addEventListener('dblclick', (e) => {
    if (state.presentMode) return;
    e.preventDefault();
    e.stopPropagation();
    const w = screenToWorld(e.clientX, e.clientY);
    const hit = hitTest(w.x, w.y, false);
    if (hit && TEXT_CAPABLE.has(hit.type) && !hit.locked) {
      state.selectedIds = new Set([hit.id]);
      notifySelectionChange();
      openTextEditor(hit);
    }
  });

  canvas.addEventListener('wheel', (e) => {
    if (state.presentMode) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(e.clientX, e.clientY, state.camera.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
    } else {
      state.camera.x += e.deltaX / state.camera.zoom;
      state.camera.y += e.deltaY / state.camera.zoom;
      syncActiveTextEditor();
    }
  }, { passive: false });
}
