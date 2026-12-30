/* =========================================================================
   GEOMETRY: Bounds, Mulberry32, Magnetic Snap Ports, Hit Testing & Scaling
   ========================================================================= */
import { state, BOX_LIKE, RECT_ANCHORS, DIAMOND_ANCHORS } from './state.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getLineGeom(el) {
  const x1 = el.x;
  const y1 = el.y;
  const x2 = el.x + el.w;
  const y2 = el.y + el.h;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const cpx = mx + (el.curveX || 0);
  const cpy = my + (el.curveY || 0);
  const isCurved = Math.hypot(el.curveX || 0, el.curveY || 0) > 2;
  return {
    x1, y1, x2, y2, cpx, cpy, isCurved,
    midX: 0.25 * x1 + 0.5 * cpx + 0.25 * x2,
    midY: 0.25 * y1 + 0.5 * cpy + 0.25 * y2
  };
}

export function getElBounds(el) {
  if (el.type === 'freedraw' && el.points && el.points.length) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of el.points) {
      minX = Math.min(minX, el.x + p.x);
      minY = Math.min(minY, el.y + p.y);
      maxX = Math.max(maxX, el.x + p.x);
      maxY = Math.max(maxY, el.y + p.y);
    }
    return { x: minX, y: minY, w: Math.max(4, maxX - minX), h: Math.max(4, maxY - minY) };
  }
  if (el.type === 'line' || el.type === 'arrow') {
    const g = getLineGeom(el);
    const minX = Math.min(g.x1, g.x2, g.midX);
    const maxX = Math.max(g.x1, g.x2, g.midX);
    const minY = Math.min(g.y1, g.y2, g.midY);
    const maxY = Math.max(g.y1, g.y2, g.midY);
    return { x: minX, y: minY, w: Math.max(6, maxX - minX), h: Math.max(6, maxY - minY) };
  }
  return {
    x: el.w < 0 ? el.x + el.w : el.x,
    y: el.h < 0 ? el.y + el.h : el.y,
    w: Math.abs(el.w),
    h: Math.abs(el.h)
  };
}

export function getSelBounds(els) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of els) {
    const b = getElBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: Math.max(4, maxX - minX), h: Math.max(4, maxY - minY) };
}

export function getAnchorPos(el, anchor) {
  const b = getElBounds(el);
  if (anchor.type === 'ellipse') {
    return {
      x: b.x + b.w / 2 + Math.cos(anchor.theta) * (b.w / 2),
      y: b.y + b.h / 2 + Math.sin(anchor.theta) * (b.h / 2)
    };
  }
  return { x: b.x + b.w * anchor.rx, y: b.y + b.h * anchor.ry };
}

export function getLinkagePoints(el) {
  if (BOX_LIKE.has(el.type)) {
    return RECT_ANCHORS.map(([rx, ry]) => ({
      anchor: { type: 'rel', rx, ry },
      ...getAnchorPos(el, { type: 'rel', rx, ry })
    }));
  }
  if (el.type === 'diamond') {
    return DIAMOND_ANCHORS.map(([rx, ry]) => ({
      anchor: { type: 'rel', rx, ry },
      ...getAnchorPos(el, { type: 'rel', rx, ry })
    }));
  }
  if (el.type === 'ellipse') {
    return Array.from({ length: 8 }, (_, i) => {
      const anchor = { type: 'ellipse', theta: (i * Math.PI) / 4 };
      return { anchor, ...getAnchorPos(el, anchor) };
    });
  }
  return [];
}

export function findNearestSnap(wx, wy, isTouch, excludeId) {
  const rad = (isTouch ? 28 : 18) / state.camera.zoom;
  let best = null;
  let bestD = rad;
  for (let i = state.elements.length - 1; i >= 0; i--) {
    const el = state.elements[i];
    if (el.id === excludeId) continue;
    if (!BOX_LIKE.has(el.type) && el.type !== 'diamond' && el.type !== 'ellipse') continue;
    if (el.type === 'ellipse') {
      const b = getElBounds(el);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const theta = Math.atan2(
        (wy - cy) / Math.max(1, b.h / 2),
        (wx - cx) / Math.max(1, b.w / 2)
      );
      const anchor = { type: 'ellipse', theta };
      const p = getAnchorPos(el, anchor);
      const d = Math.hypot(wx - p.x, wy - p.y);
      if (d < bestD) {
        bestD = d;
        best = { shapeId: el.id, anchor, x: p.x, y: p.y };
      }
    } else {
      for (const pt of getLinkagePoints(el)) {
        const d = Math.hypot(wx - pt.x, wy - pt.y);
        if (d < bestD) {
          bestD = d;
          best = { shapeId: el.id, anchor: pt.anchor, x: pt.x, y: pt.y };
        }
      }
    }
  }
  return best;
}

export function syncConnectors() {
  const byId = new Map(state.elements.map((e) => [e.id, e]));
  for (const el of state.elements) {
    if (el.type !== 'line' && el.type !== 'arrow') continue;
    let x1 = el.x;
    let y1 = el.y;
    let x2 = el.x + el.w;
    let y2 = el.y + el.h;
    if (el.startBind && byId.has(el.startBind.shapeId)) {
      const p = getAnchorPos(byId.get(el.startBind.shapeId), el.startBind.anchor);
      x1 = p.x;
      y1 = p.y;
    }
    if (el.endBind && byId.has(el.endBind.shapeId)) {
      const p = getAnchorPos(byId.get(el.endBind.shapeId), el.endBind.anchor);
      x2 = p.x;
      y2 = p.y;
    }
    el.x = x1;
    el.y = y1;
    el.w = x2 - x1;
    el.h = y2 - y1;
  }
}

// 24px touch / 10px mouse screen-space resize handle hit radius
export function getHandleHitRadius(e) {
  const isTouch = e && (e.pointerType === 'touch' || e.pointerType === 'pen');
  return (isTouch ? 24 : 10) / state.camera.zoom;
}

export function hitHandle(wx, wy, e) {
  const sel = state.elements.filter((el) => state.selectedIds.has(el.id));
  if (!sel.length || sel.some((el) => el.locked)) return null;
  const tol = getHandleHitRadius(e);

  if (sel.length === 1 && (sel[0].type === 'line' || sel[0].type === 'arrow')) {
    const g = getLineGeom(sel[0]);
    if (Math.hypot(wx - g.x1, wy - g.y1) <= tol) return { type: 'lineStart', el: sel[0] };
    if (Math.hypot(wx - g.x2, wy - g.y2) <= tol) return { type: 'lineEnd', el: sel[0] };
    if (Math.hypot(wx - g.midX, wy - g.midY) <= tol) return { type: 'lineCurve', el: sel[0] };
    return null;
  }

  const sb = getSelBounds(sel);
  const pad = 5 / state.camera.zoom;
  const x = sb.x - pad;
  const y = sb.y - pad;
  const w = sb.w + pad * 2;
  const h = sb.h + pad * 2;
  for (const [key, hx, hy] of [['nw',x,y],['ne',x+w,y],['se',x+w,y+h],['sw',x,y+h]]) {
    if (Math.hypot(wx - hx, wy - hy) <= tol) {
      return { type: 'resize', h: key, sb };
    }
  }
  return null;
}

export function hitTest(wx, wy, isTouch) {
  const tol = (isTouch ? 18 : 9) / state.camera.zoom;
  for (let i = state.elements.length - 1; i >= 0; i--) {
    const el = state.elements[i];
    if (el.type === 'line' || el.type === 'arrow') {
      const g = getLineGeom(el);
      for (let t = 0; t <= 1; t += 0.05) {
        const mt = 1 - t;
        const px = mt * mt * g.x1 + 2 * mt * t * g.cpx + t * t * g.x2;
        const py = mt * mt * g.y1 + 2 * mt * t * g.cpy + t * t * g.y2;
        if (Math.hypot(wx - px, wy - py) <= tol) return el;
      }
      continue;
    }
    const b = getElBounds(el);
    if (wx >= b.x - tol && wx <= b.x + b.w + tol && wy >= b.y - tol && wy <= b.y + b.h + tol) {
      return el;
    }
  }
  return null;
}

// Proportional scaling for elements including freedraw/pencil stroke points
export function scaleElementFromOrigin(orig, nx, ny, sx, sy) {
  orig.el.x = nx + (orig.x - orig.obX) * sx;
  orig.el.y = ny + (orig.y - orig.obY) * sy;
  orig.el.w = orig.w * sx;
  orig.el.h = orig.h * sy;
  if (orig.el.type === 'freedraw' && orig.points) {
    orig.el.points = orig.points.map((p) => ({ x: p.x * sx, y: p.y * sy }));
  }
}
