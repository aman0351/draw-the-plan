/* =========================================================================
   RENDERER: HiDPI Canvas, Adaptive Grid, Mulberry32 Roughness, 13 Presets
   ========================================================================= */
import {
  state, BOX_LIKE, TEXT_CAPABLE, getMainCanvas, clamp,
  screenToWorld, currentBoardDark, currentBoardBg, currentAdaptColor,
  currentTextColor, updateZoomLabel
} from './state.js';
import { mulberry32, getLineGeom, getElBounds, getSelBounds, getLinkagePoints } from './geometry.js';

function setDash(c, style, sw) {
  if (style === 'dashed') c.setLineDash([sw * 3.5, sw * 2.5]);
  else if (style === 'dotted') c.setLineDash([sw, sw * 2.2]);
  else c.setLineDash([]);
}

// Word-wrap with character-break for long words
export function wrapLines(c, text, maxW) {
  const paras = (text || '').split('\n');
  if (!maxW || maxW <= 0) return paras;
  const out = [];
  for (const p of paras) {
    if (!p) { out.push(''); continue; }
    let cur = '';
    for (const word of p.split(' ')) {
      if (c.measureText(word).width > maxW) {
        if (cur) { out.push(cur); cur = ''; }
        let chunk = '';
        for (const ch of word) {
          if (c.measureText(chunk + ch).width <= maxW || !chunk) chunk += ch;
          else { out.push(chunk); chunk = ch; }
        }
        cur = chunk;
        continue;
      }
      const test = cur ? cur + ' ' + word : word;
      if (c.measureText(test).width <= maxW || !cur) cur = test;
      else { out.push(cur); cur = word; }
    }
    out.push(cur);
  }
  return out;
}

function sketchLine(c, x1, y1, x2, y2, rough, rng) {
  const passes = rough >= 2 ? 2 : 1;
  const amp = rough * 2.2;
  for (let p = 0; p < passes; p++) {
    const j = () => (rng() - 0.5) * amp;
    const mx = (x1 + x2) / 2 + j();
    const my = (y1 + y2) / 2 + j();
    c.beginPath();
    c.moveTo(x1 + j(), y1 + j());
    c.quadraticCurveTo(mx, my, x2 + j(), y2 + j());
    c.stroke();
  }
}

export function drawElement(c, el, opts = {}) {
  const b = getElBounds(el);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const stroke = currentAdaptColor(el.strokeColor || '#1e1e1e', 'stroke');
  const fill = el.backgroundColor && el.backgroundColor !== 'transparent' ? el.backgroundColor : 'transparent';
  const zoomForSw = opts.minStrokeZoom ?? Math.max(0.02, state.camera.zoom);
  const sw = Math.max(el.strokeWidth || 2.5, 1.2 / zoomForSw);
  const rough = el.roughness || 0;
  const rng = mulberry32(el.seed || 12345);
  const pendingErase = !opts.forExport && !opts.forMinimap && state.pendingEraseIds.has(el.id);

  c.save();
  c.globalAlpha = ((el.opacity ?? 100) / 100) * (pendingErase ? 0.25 : 1);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = stroke;
  c.lineWidth = sw;
  setDash(c, el.strokeStyle, sw);

  if (el.type === 'rectangle') {
    if (fill !== 'transparent') { c.fillStyle = fill; c.fillRect(b.x, b.y, b.w, b.h); }
    if (rough > 0) {
      sketchLine(c, b.x, b.y, b.x + b.w, b.y, rough, rng);
      sketchLine(c, b.x + b.w, b.y, b.x + b.w, b.y + b.h, rough, rng);
      sketchLine(c, b.x + b.w, b.y + b.h, b.x, b.y + b.h, rough, rng);
      sketchLine(c, b.x, b.y + b.h, b.x, b.y, rough, rng);
    } else {
      c.strokeRect(b.x, b.y, b.w, b.h);
    }
  } else if (el.type === 'diamond') {
    c.beginPath();
    c.moveTo(cx, b.y); c.lineTo(b.x + b.w, cy); c.lineTo(cx, b.y + b.h); c.lineTo(b.x, cy);
    c.closePath();
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    if (rough > 0) {
      sketchLine(c, cx, b.y, b.x + b.w, cy, rough, rng);
      sketchLine(c, b.x + b.w, cy, cx, b.y + b.h, rough, rng);
      sketchLine(c, cx, b.y + b.h, b.x, cy, rough, rng);
      sketchLine(c, b.x, cy, cx, b.y, rough, rng);
    } else {
      c.stroke();
    }
  } else if (el.type === 'ellipse') {
    c.beginPath();
    c.ellipse(cx, cy, Math.max(1, b.w / 2), Math.max(1, b.h / 2), 0, 0, Math.PI * 2);
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    if (rough > 0) {
      const passes = rough >= 2 ? 2 : 1;
      for (let p = 0; p < passes; p++) {
        c.beginPath();
        const steps = 28;
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const j = (rng() - 0.5) * rough * 2;
          const px = cx + Math.cos(a) * (b.w / 2 + j);
          const py = cy + Math.sin(a) * (b.h / 2 + j);
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.stroke();
      }
    } else {
      c.stroke();
    }
  } else if (el.type === 'line' || el.type === 'arrow') {
    const g = getLineGeom(el);
    if (rough > 0 && !g.isCurved) {
      sketchLine(c, g.x1, g.y1, g.x2, g.y2, rough, rng);
    } else {
      c.beginPath();
      c.moveTo(g.x1, g.y1);
      if (g.isCurved) c.quadraticCurveTo(g.cpx, g.cpy, g.x2, g.y2);
      else c.lineTo(g.x2, g.y2);
      c.stroke();
    }
    if (el.type === 'arrow') {
      c.setLineDash([]);
      const ang = g.isCurved ? Math.atan2(g.y2 - g.cpy, g.x2 - g.cpx) : Math.atan2(g.y2 - g.y1, g.x2 - g.x1);
      const sz = Math.max(12, sw * 4.5);
      c.beginPath();
      c.moveTo(g.x2 - Math.cos(ang - 0.45) * sz, g.y2 - Math.sin(ang - 0.45) * sz);
      c.lineTo(g.x2, g.y2);
      c.lineTo(g.x2 - Math.cos(ang + 0.45) * sz, g.y2 - Math.sin(ang + 0.45) * sz);
      c.stroke();
    }
  } else if (el.type === 'freedraw' && el.points && el.points.length > 1) {
    c.beginPath();
    c.moveTo(el.x + el.points[0].x, el.y + el.points[0].y);
    for (let i = 1; i < el.points.length; i++) {
      c.lineTo(el.x + el.points[i].x, el.y + el.points[i].y);
    }
    c.stroke();
  } else if (el.type === 'frame') {
    c.strokeStyle = currentBoardDark() ? 'rgba(255,255,255,0.32)' : 'rgba(0,0,0,0.28)';
    c.setLineDash([8, 6]);
    c.beginPath();
    c.roundRect(b.x, b.y, b.w, b.h, 10);
    c.stroke();
    c.setLineDash([]);
    c.font = `600 14px 'Inter', sans-serif`;
    c.fillStyle = currentBoardDark() ? '#adb5bd' : '#495057';
    c.textBaseline = 'bottom';
    c.fillText(el.text || 'Slide Frame', b.x + 6, b.y - 6);
  } else if (el.type === 'image') {
    const key = el.imageId || el.src;
    let img = key ? state.imageCache.get(key) : null;
    if (!img && el.src) {
      img = new Image();
      img.src = el.src;
      state.imageCache.set(key, img);
    }
    if (img && img.complete && img.naturalWidth) {
      c.drawImage(img, b.x, b.y, b.w, b.h);
    } else {
      c.strokeRect(b.x, b.y, b.w, b.h);
    }
  } else if (el.type === 'sticky') {
    const fold = clamp(Math.min(b.w, b.h) * 0.16, 16, 28);
    const noteBg = fill !== 'transparent' ? fill : '#fff3a8';
    c.save();
    c.shadowColor = currentBoardDark() ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.22)';
    c.shadowBlur = 16; c.shadowOffsetX = 4; c.shadowOffsetY = 8;
    c.fillStyle = noteBg;
    c.beginPath();
    c.moveTo(b.x, b.y); c.lineTo(b.x + b.w, b.y); c.lineTo(b.x + b.w, b.y + b.h - fold);
    c.lineTo(b.x + b.w - fold, b.y + b.h); c.lineTo(b.x, b.y + b.h); c.closePath();
    c.fill();
    c.restore();
    c.fillStyle = 'rgba(0,0,0,0.06)';
    c.fillRect(b.x, b.y, b.w, Math.min(20, b.h * 0.15));
    c.fillStyle = 'rgba(0,0,0,0.16)';
    c.beginPath();
    c.moveTo(b.x + b.w - fold, b.y + b.h); c.lineTo(b.x + b.w - fold, b.y + b.h - fold);
    c.lineTo(b.x + b.w, b.y + b.h - fold); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 1.2; c.setLineDash([]);
    c.beginPath();
    c.moveTo(b.x, b.y); c.lineTo(b.x + b.w, b.y); c.lineTo(b.x + b.w, b.y + b.h - fold);
    c.lineTo(b.x + b.w - fold, b.y + b.h); c.lineTo(b.x, b.y + b.h); c.closePath(); c.stroke();
  } else if (el.type === 'cloud') {
    const x = b.x, y = b.y, w = b.w, h = b.h;
    c.beginPath();
    c.moveTo(x + w * 0.24, y + h * 0.80);
    c.bezierCurveTo(x + w * 0.04, y + h * 0.80, x + w * 0.02, y + h * 0.48, x + w * 0.18, y + h * 0.42);
    c.bezierCurveTo(x + w * 0.14, y + h * 0.16, x + w * 0.40, y + h * 0.06, x + w * 0.54, y + h * 0.22);
    c.bezierCurveTo(x + w * 0.66, y + h * 0.06, x + w * 0.90, y + h * 0.16, x + w * 0.84, y + h * 0.40);
    c.bezierCurveTo(x + w * 0.99, y + h * 0.46, x + w * 0.97, y + h * 0.80, x + w * 0.78, y + h * 0.80);
    c.closePath();
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = fill !== 'transparent' ? fill : currentBoardBg();
    c.beginPath(); c.arc(x + w * 0.18, y + h * 0.91, Math.max(3, h * 0.05), 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.arc(x + w * 0.10, y + h * 0.97, Math.max(2, h * 0.03), 0, Math.PI * 2); c.fill(); c.stroke();
  } else if (el.type === 'bulb') {
    const bx = cx, by = b.y + b.h * 0.42, r = Math.min(b.w, b.h) * 0.25;
    c.beginPath();
    c.arc(bx, by, r, Math.PI * 0.78, Math.PI * 0.22, false);
    c.lineTo(bx + r * 0.42, by + r * 1.48);
    c.lineTo(bx - r * 0.42, by + r * 1.48);
    c.closePath();
    c.fillStyle = fill !== 'transparent' ? fill : '#ffec99';
    c.fill(); c.stroke();
    c.setLineDash([]);
    c.beginPath(); c.moveTo(bx - r * 0.35, by + r * 1.66); c.lineTo(bx + r * 0.35, by + r * 1.66); c.stroke();
    for (const a of [-Math.PI / 2, -Math.PI * 0.75, -Math.PI * 0.25]) {
      c.beginPath();
      c.moveTo(bx + Math.cos(a) * r * 1.28, by + Math.sin(a) * r * 1.28);
      c.lineTo(bx + Math.cos(a) * r * 1.65, by + Math.sin(a) * r * 1.65);
      c.stroke();
    }
  } else if (el.type === 'question') {
    const qy = b.y + b.h * 0.45, r = Math.min(b.w, b.h) * 0.36;
    c.beginPath(); c.arc(cx, qy, r, 0, Math.PI * 2);
    c.fillStyle = fill !== 'transparent' ? fill : '#d0bfff';
    c.fill(); c.stroke();
    c.setLineDash([]);
    c.font = `700 ${Math.round(r * 1.15)}px 'Inter', sans-serif`;
    c.fillStyle = '#1e1e1e';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('?', cx, qy + 2);
  } else if (el.type === 'user') {
    const uy = b.y + b.h * 0.42, r = Math.min(b.w, b.h) * 0.34;
    c.beginPath(); c.arc(cx, uy, r, 0, Math.PI * 2);
    c.fillStyle = fill !== 'transparent' ? fill : '#a5d8ff';
    c.fill(); c.stroke();
    c.save(); c.beginPath(); c.arc(cx, uy, r, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#1e1e1e';
    c.beginPath(); c.arc(cx, uy - r * 0.22, r * 0.32, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(cx, uy + r * 0.84, r * 0.68, r * 0.56, 0, 0, Math.PI * 2); c.fill();
    c.restore();
  } else if (el.type === 'cylinder') {
    const ry = Math.min(18, b.h * 0.16);
    c.beginPath();
    c.moveTo(b.x, b.y + ry);
    c.ellipse(cx, b.y + ry, b.w / 2, ry, 0, Math.PI, 0, false);
    c.lineTo(b.x + b.w, b.y + b.h - ry);
    c.ellipse(cx, b.y + b.h - ry, b.w / 2, ry, 0, 0, Math.PI, false);
    c.closePath();
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    c.stroke();
    c.beginPath(); c.ellipse(cx, b.y + ry, b.w / 2, ry, 0, 0, Math.PI * 2); c.stroke();
  } else if (el.type === 'document') {
    const fold = 20;
    c.beginPath();
    c.moveTo(b.x, b.y); c.lineTo(b.x + b.w - fold, b.y); c.lineTo(b.x + b.w, b.y + fold);
    c.lineTo(b.x + b.w, b.y + b.h); c.lineTo(b.x, b.y + b.h); c.closePath();
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    c.stroke();
    c.beginPath(); c.moveTo(b.x + b.w - fold, b.y); c.lineTo(b.x + b.w - fold, b.y + fold); c.lineTo(b.x + b.w, b.y + fold); c.stroke();
  } else if (el.type === 'browser') {
    const topH = Math.min(26, b.h * 0.22);
    c.beginPath(); c.roundRect(b.x, b.y, b.w, b.h, 10);
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    c.stroke();
    c.beginPath(); c.moveTo(b.x, b.y + topH); c.lineTo(b.x + b.w, b.y + topH); c.stroke();
    c.fillStyle = stroke;
    for (let i = 0; i < 3; i++) {
      c.beginPath(); c.arc(b.x + 14 + i * 11, b.y + topH / 2, 3, 0, Math.PI * 2); c.fill();
    }
  } else if (el.type === 'phone') {
    c.beginPath(); c.roundRect(b.x, b.y, b.w, b.h, 16);
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    c.stroke();
    c.beginPath(); c.moveTo(b.x + b.w * 0.36, b.y + 12); c.lineTo(b.x + b.w * 0.64, b.y + 12); c.stroke();
  } else if (el.type === 'star') {
    const oR = Math.min(b.w, b.h) / 2;
    const iR = oR * 0.44;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? oR : iR;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    c.stroke();
  } else if (el.type === 'speech') {
    const tH = Math.min(18, b.h * 0.2), bh = b.h - tH, r = 12;
    c.beginPath();
    c.moveTo(b.x + r, b.y);
    c.lineTo(b.x + b.w - r, b.y);
    c.quadraticCurveTo(b.x + b.w, b.y, b.x + b.w, b.y + r);
    c.lineTo(b.x + b.w, b.y + bh - r);
    c.quadraticCurveTo(b.x + b.w, b.y + bh, b.x + b.w - r, b.y + bh);
    c.lineTo(b.x + b.w * 0.34, b.y + bh);
    c.lineTo(b.x + b.w * 0.16, b.y + b.h);
    c.lineTo(b.x + b.w * 0.20, b.y + bh);
    c.lineTo(b.x + r, b.y + bh);
    c.quadraticCurveTo(b.x, b.y + bh, b.x, b.y + bh - r);
    c.lineTo(b.x, b.y + r);
    c.quadraticCurveTo(b.x, b.y, b.x + r, b.y);
    c.closePath();
    if (fill !== 'transparent') { c.fillStyle = fill; c.fill(); }
    c.stroke();
  }

  // Clipped word-wrapped text inside shapes (or standalone text)
  if ((el.type === 'text' || (el.text && TEXT_CAPABLE.has(el.type) && el.type !== 'frame')) &&
      (opts.forExport || opts.forMinimap || el.id !== state.editingId)) {
    c.save();
    const pad = el.type === 'text' ? 6 : 12;
    if (el.type !== 'text') {
      c.beginPath();
      c.rect(b.x + 4, b.y + 4, Math.max(4, b.w - 8), Math.max(4, b.h - 8));
      c.clip();
    }
    const fs = el.fontSize || 22;
    c.font = `${el.italic ? 'italic ' : ''}${el.bold ? '700 ' : '400 '}${fs}px 'Patrick Hand', 'Inter', sans-serif`;
    c.fillStyle = currentTextColor(el);
    c.textBaseline = 'top';
    const lines = wrapLines(c, el.text || '', Math.max(20, b.w - pad * 2));
    const lh = fs * 1.28;
    const sy = (el.type === 'sticky' || el.type === 'document')
      ? b.y + 22
      : (['user', 'bulb', 'question'].includes(el.type)
        ? b.y + b.h * 0.78
        : b.y + Math.max(pad, (b.h - lines.length * lh) / 2));
    const align = el.textAlign || (el.type === 'text' || el.type === 'sticky' || el.type === 'document' ? 'left' : 'center');
    c.textAlign = align;
    for (let i = 0; i < lines.length; i++) {
      const tx = align === 'center' ? cx : (align === 'right' ? b.x + b.w - pad : b.x + pad);
      c.fillText(lines[i], tx, sy + i * lh);
    }
    c.restore();
  }
  c.restore();
}

export function drawBackground(ctx, canvas) {
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  ctx.fillStyle = currentBoardBg();
  ctx.fillRect(0, 0, W, H);

  const z = state.camera.zoom;
  const tl = screenToWorld(0, 0);
  const br = screenToWorld(W, H);
  let step = state.boardTheme === 'mathcopy' ? 28 : 32;
  while (step * z < 16) step *= 2;
  while (step * z > 96) step /= 2;

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(z, z);
  ctx.translate(-state.camera.x, -state.camera.y);

  if (state.boardTheme === 'paper') {
    ctx.strokeStyle = 'rgba(120, 160, 210, 0.28)';
    ctx.lineWidth = 1 / z;
    ctx.beginPath();
    for (let y = Math.floor(tl.y / step) * step; y <= br.y; y += step) {
      ctx.moveTo(tl.x, y); ctx.lineTo(br.x, y);
    }
    ctx.stroke();
  } else if (state.boardTheme === 'mathcopy') {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.22)';
    ctx.lineWidth = 1 / z;
    ctx.beginPath();
    for (let x = Math.floor(tl.x / step) * step; x <= br.x; x += step) {
      ctx.moveTo(x, tl.y); ctx.lineTo(x, br.y);
    }
    for (let y = Math.floor(tl.y / step) * step; y <= br.y; y += step) {
      ctx.moveTo(tl.x, y); ctx.lineTo(br.x, y);
    }
    ctx.stroke();
  } else if (state.boardTheme === 'whiteboard') {
    const g = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
    g.addColorStop(0, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(226,232,240,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  } else {
    ctx.fillStyle = currentBoardDark() ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.10)';
    const r = 1.4 / z;
    for (let x = Math.floor(tl.x / step) * step; x <= br.x; x += step) {
      for (let y = Math.floor(tl.y / step) * step; y <= br.y; y += step) {
        ctx.fillRect(x - r / 2, y - r / 2, r, r);
      }
    }
  }
  ctx.restore();
}

export function drawLinkageGuides(ctx) {
  if (state.presentMode) return;
  const active = state.tool === 'line' || state.tool === 'arrow' ||
    (state.interaction && ['lineStart', 'lineEnd'].includes(state.interaction.type)) ||
    (state.interaction && state.interaction.type === 'draw' && (state.interaction.el.type === 'line' || state.interaction.el.type === 'arrow'));
  if (!active) return;

  const z = state.camera.zoom;
  const prox = 150 / z;
  ctx.save();
  for (const el of state.elements) {
    if (!BOX_LIKE.has(el.type) && el.type !== 'diamond' && el.type !== 'ellipse') continue;
    const b = getElBounds(el);
    const near = state.hoverWorld &&
      state.hoverWorld.x >= b.x - prox && state.hoverWorld.x <= b.x + b.w + prox &&
      state.hoverWorld.y >= b.y - prox && state.hoverWorld.y <= b.y + b.h + prox;
    if (!near && (!state.activeSnapTarget || state.activeSnapTarget.shapeId !== el.id)) continue;

    for (const pt of getLinkagePoints(el)) {
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 4.5 / z, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.strokeStyle = '#6965db'; ctx.lineWidth = 1.6 / z; ctx.stroke();
    }
  }
  if (state.activeSnapTarget) {
    const t = state.activeSnapTarget;
    ctx.beginPath(); ctx.arc(t.x, t.y, 9.5 / z, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(105,101,219,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(t.x, t.y, 4.8 / z, 0, Math.PI * 2);
    ctx.fillStyle = '#6965db'; ctx.fill();
  }
  ctx.restore();
}

export function drawSelectionChrome(ctx) {
  if (state.presentMode) return;
  const sel = state.elements.filter((e) => state.selectedIds.has(e.id));
  if (!sel.length) return;
  const z = state.camera.zoom;
  const locked = sel.some((e) => e.locked);
  ctx.save();

  if (sel.length === 1 && (sel[0].type === 'line' || sel[0].type === 'arrow')) {
    const g = getLineGeom(sel[0]);
    ctx.strokeStyle = locked ? '#f59f00' : '#6965db';
    ctx.lineWidth = 1.6 / z;
    if (!locked) {
      for (const [px, py] of [[g.x1, g.y1], [g.x2, g.y2]]) {
        ctx.beginPath(); ctx.arc(px, py, 6.5 / z, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(g.midX, g.midY, 6 / z, 0, Math.PI * 2);
      ctx.fillStyle = '#6965db'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const sb = getSelBounds(sel);
  const pad = 5 / z;
  ctx.strokeStyle = locked ? '#f59f00' : '#6965db';
  ctx.lineWidth = 1.6 / z;
  if (locked) ctx.setLineDash([6 / z, 4 / z]);
  ctx.strokeRect(sb.x - pad, sb.y - pad, sb.w + pad * 2, sb.h + pad * 2);
  ctx.setLineDash([]);

  if (!locked) {
    const hs = 9 / z;
    const x = sb.x - pad, y = sb.y - pad, w = sb.w + pad * 2, h = sb.h + pad * 2;
    ctx.fillStyle = '#fff';
    for (const [hx, hy] of [[x,y],[x+w,y],[x+w,y+h],[x,y+h]]) {
      ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
    }
  }
  ctx.restore();
}

export function render() {
  const canvas = getMainCanvas();
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, canvas);

  ctx.save();
  ctx.translate(canvas.clientWidth / 2, canvas.clientHeight / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);
  for (const el of state.elements) drawElement(ctx, el);
  drawLinkageGuides(ctx);
  drawSelectionChrome(ctx);
  if (state.marquee) {
    ctx.fillStyle = 'rgba(105,101,219,0.12)';
    ctx.strokeStyle = '#6965db';
    ctx.lineWidth = 1.2 / state.camera.zoom;
    ctx.fillRect(state.marquee.x, state.marquee.y, state.marquee.w, state.marquee.h);
    ctx.strokeRect(state.marquee.x, state.marquee.y, state.marquee.w, state.marquee.h);
  }
  ctx.restore();
}

export function fitToScreen() {
  const canvas = getMainCanvas();
  if (!canvas) return;
  if (!state.elements.length) {
    state.camera.x = 0;
    state.camera.y = 0;
    state.camera.zoom = 1;
    updateZoomLabel();
    return;
  }
  const sb = getSelBounds(state.elements);
  const pad = window.innerWidth < 640 ? 48 : 80;
  const zx = (canvas.clientWidth - pad * 2) / Math.max(1, sb.w);
  const zy = (canvas.clientHeight - pad * 2) / Math.max(1, sb.h);
  state.camera.zoom = clamp(Math.min(zx, zy, 2), 0.02, 8);
  state.camera.x = sb.x + sb.w / 2;
  state.camera.y = sb.y + sb.h / 2;
  updateZoomLabel();
}
