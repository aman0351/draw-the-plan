/* =========================================================================
   EXPORT: HiDPI PNG, Complete Vector SVG, JSON Backup/Import & Image Upload
   ========================================================================= */
import {
  state, TEXT_CAPABLE, uid, clamp, showToast, screenToWorld,
  currentBoardBg, currentBoardDark, currentAdaptColor, currentTextColor,
  pushHistory, hydrateImagesFromDB, applyTheme, setTool
} from './state.js';
import { BOARD_THEMES } from './themes.js';
import { getLineGeom, getElBounds, getSelBounds } from './geometry.js';
import { drawElement, wrapLines, fitToScreen } from './renderer.js';
import { saveImageToDB } from './storage.js';

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escXml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n) {
  return Number(n).toFixed(2).replace(/\.00$/, '');
}

export function exportPng() {
  if (!state.elements.length) return showToast('Canvas is empty');
  const sb = getSelBounds(state.elements);
  const pad = 40;
  const off = document.createElement('canvas');
  off.width = Math.round((sb.w + pad * 2) * 2);
  off.height = Math.round((sb.h + pad * 2) * 2);
  const octx = off.getContext('2d');
  octx.scale(2, 2);
  octx.fillStyle = currentBoardBg();
  octx.fillRect(0, 0, sb.w + pad * 2, sb.h + pad * 2);
  octx.translate(-sb.x + pad, -sb.y + pad);
  state.elements.forEach((el) => drawElement(octx, el, { forExport: true, minStrokeZoom: 1 }));
  off.toBlob((b) => {
    if (b) downloadBlob(b, `${state.name || 'draw-the-plan'}.png`);
  });
}

// Complete vector SVG export of all shapes, presets, arrows, freehand paths, frames & wrapped text
export function exportSvg() {
  if (!state.elements.length) return showToast('Canvas is empty');
  const sb = getSelBounds(state.elements);
  const pad = 40;
  const W = Math.round(sb.w + pad * 2);
  const H = Math.round(sb.h + pad * 2);
  const ox = -sb.x + pad;
  const oy = -sb.y + pad;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  const defs = [];
  const parts = [`<rect width="100%" height="100%" fill="${currentBoardBg()}"/>`];

  state.elements.forEach((el, idx) => {
    const b = getElBounds(el);
    const x = b.x + ox;
    const y = b.y + oy;
    const w = b.w;
    const h = b.h;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const stroke = currentAdaptColor(el.strokeColor || '#1e1e1e', 'stroke');
    const fill = el.backgroundColor && el.backgroundColor !== 'transparent' ? el.backgroundColor : 'none';
    const sw = el.strokeWidth || 2.5;
    const op = ((el.opacity ?? 100) / 100).toFixed(2);
    const dash = el.strokeStyle === 'dashed'
      ? ` stroke-dasharray="${fmt(sw * 3.5)} ${fmt(sw * 2.5)}"`
      : (el.strokeStyle === 'dotted' ? ` stroke-dasharray="${fmt(sw)} ${fmt(sw * 2.2)}"` : '');
    const common = `stroke-linecap="round" stroke-linejoin="round" opacity="${op}"`;

    if (el.type === 'rectangle') {
      parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
    } else if (el.type === 'frame') {
      const fStroke = currentBoardDark() ? 'rgba(255,255,255,0.32)' : 'rgba(0,0,0,0.28)';
      const tFill = currentBoardDark() ? '#adb5bd' : '#495057';
      parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" rx="10" fill="none" stroke="${fStroke}" stroke-width="${sw}" stroke-dasharray="8 6" opacity="${op}"/>`);
      parts.push(`<text x="${fmt(x + 6)}" y="${fmt(y - 6)}" fill="${tFill}" font-family="Inter, sans-serif" font-size="14" font-weight="600">${escXml(el.text || 'Slide Frame')}</text>`);
    } else if (el.type === 'sticky') {
      const fold = clamp(Math.min(w, h) * 0.16, 16, 28);
      const noteBg = fill !== 'none' ? fill : '#fff3a8';
      const d = `M${fmt(x)},${fmt(y)} L${fmt(x + w)},${fmt(y)} L${fmt(x + w)},${fmt(y + h - fold)} L${fmt(x + w - fold)},${fmt(y + h)} L${fmt(x)},${fmt(y + h)} Z`;
      parts.push(`<path d="${d}" fill="${noteBg}" stroke="rgba(0,0,0,0.16)" stroke-width="1.2" ${common}/>`);
      parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(Math.min(20, h * 0.15))}" fill="rgba(0,0,0,0.06)" opacity="${op}"/>`);
      parts.push(`<path d="M${fmt(x + w - fold)},${fmt(y + h)} L${fmt(x + w - fold)},${fmt(y + h - fold)} L${fmt(x + w)},${fmt(y + h - fold)} Z" fill="rgba(0,0,0,0.16)" opacity="${op}"/>`);
    } else if (el.type === 'diamond') {
      const pts = `${fmt(cx)},${fmt(y)} ${fmt(x + w)},${fmt(cy)} ${fmt(cx)},${fmt(y + h)} ${fmt(x)},${fmt(cy)}`;
      parts.push(`<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
    } else if (el.type === 'ellipse') {
      parts.push(`<ellipse cx="${fmt(cx)}" cy="${fmt(cy)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
    } else if (el.type === 'cloud') {
      const d = [
        `M${fmt(x + w * 0.24)},${fmt(y + h * 0.80)}`,
        `C${fmt(x + w * 0.04)},${fmt(y + h * 0.80)} ${fmt(x + w * 0.02)},${fmt(y + h * 0.48)} ${fmt(x + w * 0.18)},${fmt(y + h * 0.42)}`,
        `C${fmt(x + w * 0.14)},${fmt(y + h * 0.16)} ${fmt(x + w * 0.40)},${fmt(y + h * 0.06)} ${fmt(x + w * 0.54)},${fmt(y + h * 0.22)}`,
        `C${fmt(x + w * 0.66)},${fmt(y + h * 0.06)} ${fmt(x + w * 0.90)},${fmt(y + h * 0.16)} ${fmt(x + w * 0.84)},${fmt(y + h * 0.40)}`,
        `C${fmt(x + w * 0.99)},${fmt(y + h * 0.46)} ${fmt(x + w * 0.97)},${fmt(y + h * 0.80)} ${fmt(x + w * 0.78)},${fmt(y + h * 0.80)} Z`
      ].join(' ');
      const dotFill = fill !== 'none' ? fill : currentBoardBg();
      parts.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
      parts.push(`<circle cx="${fmt(x + w * 0.18)}" cy="${fmt(y + h * 0.91)}" r="${fmt(Math.max(3, h * 0.05))}" fill="${dotFill}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      parts.push(`<circle cx="${fmt(x + w * 0.10)}" cy="${fmt(y + h * 0.97)}" r="${fmt(Math.max(2, h * 0.03))}" fill="${dotFill}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
    } else if (el.type === 'bulb') {
      const by = y + h * 0.42;
      const r = Math.min(w, h) * 0.25;
      const bf = fill !== 'none' ? fill : '#ffec99';
      const x1 = cx + Math.cos(Math.PI * 0.78) * r;
      const y1 = by + Math.sin(Math.PI * 0.78) * r;
      const x2 = cx + Math.cos(Math.PI * 0.22) * r;
      const y2 = by + Math.sin(Math.PI * 0.22) * r;
      const d = `M${fmt(x1)},${fmt(y1)} A${fmt(r)},${fmt(r)} 0 1 1 ${fmt(x2)},${fmt(y2)} L${fmt(cx + r * 0.42)},${fmt(by + r * 1.48)} L${fmt(cx - r * 0.42)},${fmt(by + r * 1.48)} Z`;
      parts.push(`<path d="${d}" fill="${bf}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      parts.push(`<line x1="${fmt(cx - r * 0.35)}" y1="${fmt(by + r * 1.66)}" x2="${fmt(cx + r * 0.35)}" y2="${fmt(by + r * 1.66)}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      for (const a of [-Math.PI / 2, -Math.PI * 0.75, -Math.PI * 0.25]) {
        parts.push(`<line x1="${fmt(cx + Math.cos(a) * r * 1.28)}" y1="${fmt(by + Math.sin(a) * r * 1.28)}" x2="${fmt(cx + Math.cos(a) * r * 1.65)}" y2="${fmt(by + Math.sin(a) * r * 1.65)}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      }
    } else if (el.type === 'question') {
      const qy = y + h * 0.45;
      const r = Math.min(w, h) * 0.36;
      const qf = fill !== 'none' ? fill : '#d0bfff';
      parts.push(`<circle cx="${fmt(cx)}" cy="${fmt(qy)}" r="${fmt(r)}" fill="${qf}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      parts.push(`<text x="${fmt(cx)}" y="${fmt(qy + 2)}" fill="#1e1e1e" font-family="Inter, sans-serif" font-size="${Math.round(r * 1.15)}" font-weight="700" text-anchor="middle" dominant-baseline="central">?</text>`);
    } else if (el.type === 'user') {
      const uy = y + h * 0.42;
      const r = Math.min(w, h) * 0.34;
      const uf = fill !== 'none' ? fill : '#a5d8ff';
      const cid = `uclip_${idx}`;
      defs.push(`<clipPath id="${cid}"><circle cx="${fmt(cx)}" cy="${fmt(uy)}" r="${fmt(r)}"/></clipPath>`);
      parts.push(`<circle cx="${fmt(cx)}" cy="${fmt(uy)}" r="${fmt(r)}" fill="${uf}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      parts.push(`<g clip-path="url(#${cid})" opacity="${op}"><circle cx="${fmt(cx)}" cy="${fmt(uy - r * 0.22)}" r="${fmt(r * 0.32)}" fill="#1e1e1e"/><ellipse cx="${fmt(cx)}" cy="${fmt(uy + r * 0.84)}" rx="${fmt(r * 0.68)}" ry="${fmt(r * 0.56)}" fill="#1e1e1e"/></g>`);
    } else if (el.type === 'cylinder') {
      const ry = Math.min(18, h * 0.16);
      const d = `M${fmt(x)},${fmt(y + ry)} A${fmt(w / 2)},${fmt(ry)} 0 0 1 ${fmt(x + w)},${fmt(y + ry)} L${fmt(x + w)},${fmt(y + h - ry)} A${fmt(w / 2)},${fmt(ry)} 0 0 1 ${fmt(x)},${fmt(y + h - ry)} Z`;
      parts.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
      parts.push(`<ellipse cx="${fmt(cx)}" cy="${fmt(y + ry)}" rx="${fmt(w / 2)}" ry="${fmt(ry)}" fill="none" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
    } else if (el.type === 'document') {
      const fold = 20;
      const d = `M${fmt(x)},${fmt(y)} L${fmt(x + w - fold)},${fmt(y)} L${fmt(x + w)},${fmt(y + fold)} L${fmt(x + w)},${fmt(y + h)} L${fmt(x)},${fmt(y + h)} Z`;
      parts.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
      parts.push(`<polyline points="${fmt(x + w - fold)},${fmt(y)} ${fmt(x + w - fold)},${fmt(y + fold)} ${fmt(x + w)},${fmt(y + fold)}" fill="none" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
    } else if (el.type === 'browser') {
      const topH = Math.min(26, h * 0.22);
      parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
      parts.push(`<line x1="${fmt(x)}" y1="${fmt(y + topH)}" x2="${fmt(x + w)}" y2="${fmt(y + topH)}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      for (let i = 0; i < 3; i++) {
        parts.push(`<circle cx="${fmt(x + 14 + i * 11)}" cy="${fmt(y + topH / 2)}" r="3" fill="${stroke}" opacity="${op}"/>`);
      }
    } else if (el.type === 'phone') {
      parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" rx="16" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
      parts.push(`<line x1="${fmt(x + w * 0.36)}" y1="${fmt(y + 12)}" x2="${fmt(x + w * 0.64)}" y2="${fmt(y + 12)}" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
    } else if (el.type === 'star') {
      const oR = Math.min(w, h) / 2;
      const iR = oR * 0.44;
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? oR : iR;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(`${fmt(cx + Math.cos(a) * r)},${fmt(cy + Math.sin(a) * r)}`);
      }
      parts.push(`<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
    } else if (el.type === 'speech') {
      const tH = Math.min(18, h * 0.2), bh = h - tH, r = 12;
      const d = [
        `M${fmt(x + r)},${fmt(y)}`,
        `L${fmt(x + w - r)},${fmt(y)} Q${fmt(x + w)},${fmt(y)} ${fmt(x + w)},${fmt(y + r)}`,
        `L${fmt(x + w)},${fmt(y + bh - r)} Q${fmt(x + w)},${fmt(y + bh)} ${fmt(x + w - r)},${fmt(y + bh)}`,
        `L${fmt(x + w * 0.34)},${fmt(y + bh)} L${fmt(x + w * 0.16)},${fmt(y + h)} L${fmt(x + w * 0.20)},${fmt(y + bh)}`,
        `L${fmt(x + r)},${fmt(y + bh)} Q${fmt(x)},${fmt(y + bh)} ${fmt(x)},${fmt(y + bh - r)}`,
        `L${fmt(x)},${fmt(y + r)} Q${fmt(x)},${fmt(y)} ${fmt(x + r)},${fmt(y)} Z`
      ].join(' ');
      parts.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
    } else if (el.type === 'line' || el.type === 'arrow') {
      const g = getLineGeom(el);
      const d = g.isCurved
        ? `M${fmt(g.x1 + ox)},${fmt(g.y1 + oy)} Q${fmt(g.cpx + ox)},${fmt(g.cpy + oy)} ${fmt(g.x2 + ox)},${fmt(g.y2 + oy)}`
        : `M${fmt(g.x1 + ox)},${fmt(g.y1 + oy)} L${fmt(g.x2 + ox)},${fmt(g.y2 + oy)}`;
      parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}"${dash} ${common}/>`);
      if (el.type === 'arrow') {
        const ang = g.isCurved
          ? Math.atan2(g.y2 - g.cpy, g.x2 - g.cpx)
          : Math.atan2(g.y2 - g.y1, g.x2 - g.x1);
        const sz = Math.max(12, sw * 4.5);
        const ax1 = g.x2 + ox - Math.cos(ang - 0.45) * sz;
        const ay1 = g.y2 + oy - Math.sin(ang - 0.45) * sz;
        const ax2 = g.x2 + ox - Math.cos(ang + 0.45) * sz;
        const ay2 = g.y2 + oy - Math.sin(ang + 0.45) * sz;
        parts.push(`<polyline points="${fmt(ax1)},${fmt(ay1)} ${fmt(g.x2 + ox)},${fmt(g.y2 + oy)} ${fmt(ax2)},${fmt(ay2)}" fill="none" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
      }
    } else if (el.type === 'freedraw' && el.points && el.points.length > 1) {
      const d = el.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(el.x + p.x + ox)},${fmt(el.y + p.y + oy)}`).join(' ');
      parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" ${common}/>`);
    } else if (el.type === 'image') {
      const href = (el.imageId && state.imageDataCache.get(el.imageId)) || el.src || '';
      if (href) {
        parts.push(`<image x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" href="${escXml(href)}" opacity="${op}"/>`);
      }
    }

    // Wrapped clipped text
    if (el.text && TEXT_CAPABLE.has(el.type) && el.type !== 'frame') {
      const cid = `clip_${idx}`;
      defs.push(`<clipPath id="${cid}"><rect x="${fmt(x + 4)}" y="${fmt(y + 4)}" width="${fmt(Math.max(4, w - 8))}" height="${fmt(Math.max(4, h - 8))}"/></clipPath>`);
      const fs = el.fontSize || 22;
      const lh = fs * 1.28;
      const padT = el.type === 'text' ? 6 : 12;
      mctx.font = `${el.italic ? 'italic ' : ''}${el.bold ? '700 ' : '400 '}${fs}px 'Patrick Hand', 'Inter', sans-serif`;
      const lines = wrapLines(mctx, el.text, Math.max(20, w - padT * 2));
      const align = el.textAlign || (el.type === 'text' || el.type === 'sticky' || el.type === 'document' ? 'left' : 'center');
      const anchor = align === 'center' ? 'middle' : (align === 'right' ? 'end' : 'start');
      const tx = align === 'center' ? cx : (align === 'right' ? x + w - padT : x + padT);
      const sy = ((el.type === 'sticky' || el.type === 'document')
        ? y + 22
        : (['user', 'bulb', 'question'].includes(el.type)
          ? y + h * 0.78
          : y + Math.max(padT, (h - lines.length * lh) / 2))) + fs;
      const tc = currentTextColor(el);
      const clipAttr = el.type === 'text' ? '' : ` clip-path="url(#${cid})"`;
      const tspans = lines.map((ln, i) => `<tspan x="${fmt(tx)}" y="${fmt(sy + i * lh)}">${escXml(ln)}</tspan>`).join('');
      parts.push(`<text${clipAttr} fill="${tc}" font-family="Patrick Hand, Inter, sans-serif" font-size="${fs}" font-weight="${el.bold ? '700' : '400'}" font-style="${el.italic ? 'italic' : 'normal'}" text-anchor="${anchor}" opacity="${op}">${tspans}</text>`);
    }
  });

  const defsBlock = defs.length ? `<defs>${defs.join('')}</defs>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defsBlock}${parts.join('')}</svg>`;
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${state.name || 'draw-the-plan'}.svg`);
}

export function exportJson() {
  const exportEls = state.elements.map((el) => {
    if (el.type === 'image' && el.imageId && state.imageDataCache.has(el.imageId)) {
      return { ...el, src: state.imageDataCache.get(el.imageId) };
    }
    return el;
  });
  downloadBlob(
    new Blob([JSON.stringify({
      name: state.name,
      boardTheme: state.boardTheme,
      dark: state.dark,
      elements: exportEls
    }, null, 2)], { type: 'application/json' }),
    `${state.name || 'draw-the-plan'}.json`
  );
}

export function handleImageFile(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const dataUrl = r.result;
    const img = new Image();
    img.onload = async () => {
      const imageId = 'img_' + uid();
      const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
      const sc = img.naturalWidth > 320 ? 320 / img.naturalWidth : 1;
      const el = {
        id: uid(),
        seed: Math.floor(Math.random() * 1e9),
        type: 'image',
        x: c.x - (img.naturalWidth * sc) / 2,
        y: c.y - (img.naturalHeight * sc) / 2,
        w: img.naturalWidth * sc,
        h: img.naturalHeight * sc,
        strokeColor: state.style.strokeColor,
        backgroundColor: 'transparent',
        strokeWidth: state.style.strokeWidth,
        strokeStyle: state.style.strokeStyle,
        roughness: 0,
        opacity: state.style.opacity,
        imageId
      };
      state.imageCache.set(imageId, img);
      state.imageDataCache.set(imageId, dataUrl);
      await saveImageToDB(imageId, dataUrl, showToast);
      state.elements.push(el);
      state.selectedIds = new Set([el.id]);
      setTool('select');
      pushHistory();
    };
    img.src = dataUrl;
  };
  r.readAsDataURL(file);
}

export function importJsonFile(file, titleInput) {
  if (!file) return;
  const r = new FileReader();
  r.onload = async () => {
    try {
      const d = JSON.parse(r.result);
      if (!Array.isArray(d.elements)) {
        showToast('Invalid JSON');
        return;
      }
      // Migrate any embedded data-URL images into IndexedDB
      for (const el of d.elements) {
        if (el.type === 'image' && el.src) {
          const imageId = el.imageId || ('img_' + uid());
          el.imageId = imageId;
          const img = new Image();
          img.src = el.src;
          state.imageCache.set(imageId, img);
          state.imageDataCache.set(imageId, el.src);
          await saveImageToDB(imageId, el.src, showToast);
          delete el.src;
        }
      }
      state.elements = d.elements;
      if (d.name) {
        state.name = d.name;
        if (titleInput) titleInput.value = d.name;
        document.title = `${d.name} — Draw The Plan`;
      }
      if (d.boardTheme && BOARD_THEMES[d.boardTheme]) {
        state.boardTheme = d.boardTheme;
      }
      if (typeof d.dark === 'boolean') {
        state.dark = d.dark;
      }
      applyTheme();
      hydrateImagesFromDB();
      pushHistory();
      fitToScreen();
      showToast('Imported JSON');
    } catch {
      showToast('Invalid JSON');
    }
  };
  r.readAsText(file);
}
