/* =========================================================================
   THEMES: 6 Board Themes, Dark Mode & Fill-Luminance Text Contrast
   ========================================================================= */
export const BOARD_THEMES = {
  studio:     { label: 'Studio',      bgLight: '#ffffff', bgDark: '#121215', dark: null },
  paper:      { label: 'Paper',       bgLight: '#fbf7ee', bgDark: '#fbf7ee', dark: false },
  blackboard: { label: 'Black Board', bgLight: '#1a1d21', bgDark: '#1a1d21', dark: true  },
  greenboard: { label: 'Green Board', bgLight: '#1c3b2e', bgDark: '#1c3b2e', dark: true  },
  mathcopy:   { label: 'Math Copy',   bgLight: '#f7fbff', bgDark: '#f7fbff', dark: false },
  whiteboard: { label: 'White Board', bgLight: '#f8fafc', bgDark: '#f8fafc', dark: false }
};

export const STROKE_PALETTE = [
  '#1e1e1e', '#495057', '#868e96', '#ffffff', '#e03131', '#f08c00', '#2f9e44',
  '#1971c2', '#6741d9', '#c2255c', '#0c8599', '#e8590c', '#5c940d', '#3b5bdb'
];

export const BG_PALETTE = [
  'transparent', '#ffffff', '#f1f3f5', '#ffc9c9', '#ffd8a8', '#fff3a8', '#b2f2bb',
  '#a5d8ff', '#d0bfff', '#fcc2d7', '#99e9f2', '#e9fac8', '#bac8ff', '#ffe8cc'
];

export function isBoardDark(boardTheme, uiDark) {
  const t = BOARD_THEMES[boardTheme] || BOARD_THEMES.studio;
  return t.dark === null ? !!uiDark : t.dark;
}

export function getBoardBg(boardTheme, uiDark) {
  const t = BOARD_THEMES[boardTheme] || BOARD_THEMES.studio;
  return isBoardDark(boardTheme, uiDark) ? t.bgDark : t.bgLight;
}

export function hexLuminance(hex) {
  if (!hex || hex === 'transparent' || hex[0] !== '#') return null;
  let h = hex.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length !== 6) return null;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function adaptColor(hex, role, boardTheme, uiDark) {
  if (!hex || hex === 'transparent') return 'transparent';
  const darkBoard = isBoardDark(boardTheme, uiDark);
  const lower = hex.toLowerCase();
  if (darkBoard && role === 'stroke' && (lower === '#1e1e1e' || lower === '#000000')) {
    return '#f1f3f5';
  }
  if (!darkBoard && role === 'stroke' && lower === '#ffffff') {
    return '#1e1e1e';
  }
  return hex;
}

export function getEffectiveFill(el) {
  if (el.backgroundColor && el.backgroundColor !== 'transparent') {
    return el.backgroundColor;
  }
  if (el.type === 'sticky') return '#fff3a8';
  if (el.type === 'bulb') return '#ffec99';
  if (el.type === 'question') return '#d0bfff';
  if (el.type === 'user') return '#a5d8ff';
  return 'transparent';
}

export function getTextColorForEl(el, boardTheme, uiDark) {
  const fill = getEffectiveFill(el);
  const lum = hexLuminance(fill);
  if (lum !== null) {
    return lum > 0.55 ? '#1e1e1e' : '#f1f3f5';
  }
  return adaptColor(el.strokeColor || '#1e1e1e', 'stroke', boardTheme, uiDark);
}
