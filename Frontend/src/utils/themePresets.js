export const DEFAULT_THEME_PREFERENCE = {
  colorMode: 'light', // 'light' | 'dark' | 'system'
  presetId: 'oviaan',
  themeName: 'Oviaan',
  accentColor: '#5B1DB1',
  isCustom: false,
};

export const THEME_PRESETS = [
  {
    id: 'oviaan',
    name: 'Oviaan',
    accent: '#5B1DB1',
    sidebarTop: '#160B45',
    sidebarMid: '#110A3B',
    sidebarBottom: '#0B0628',
  },
  {
    id: 'squash',
    name: 'Squash',
    accent: '#D94B00',
    sidebarTop: '#2E1102',
    sidebarMid: '#1D0B01',
    sidebarBottom: '#100601',
  },
  {
    id: 'lapis',
    name: 'Lapis',
    accent: '#1D5BF2',
    sidebarTop: '#0B1D4A',
    sidebarMid: '#071334',
    sidebarBottom: '#040B22',
  },
  {
    id: 'moss',
    name: 'Moss',
    accent: '#0A7E70',
    sidebarTop: '#072A25',
    sidebarMid: '#041C19',
    sidebarBottom: '#02110F',
  },
  {
    id: 'blueberry',
    name: 'Blueberry',
    accent: '#0A7BF2',
    sidebarTop: '#0A2246',
    sidebarMid: '#061630',
    sidebarBottom: '#030C1D',
  },
  {
    id: 'basil',
    name: 'Basil',
    accent: '#278238',
    sidebarTop: '#0B2B12',
    sidebarMid: '#071E0C',
    sidebarBottom: '#031206',
  },
  {
    id: 'rose',
    name: 'Rose',
    accent: '#E25050',
    sidebarTop: '#330F12',
    sidebarMid: '#230A0C',
    sidebarBottom: '#140507',
  },
  {
    id: 'fuchsia',
    name: 'Fuchsia',
    accent: '#D63880',
    sidebarTop: '#320B1F',
    sidebarMid: '#210614',
    sidebarBottom: '#13030B',
  },
];

// 6-row x 12-hue swatch grid + 4 monochrome/accent extras matching reference picker
export const THEME_SWATCH_ROWS = [
  ['#9E93C9', '#CA92DC', '#E88EB3', '#ED8C66', '#E08792', '#F3B45A', '#8CBF58', '#B8BC38', '#44B5EE', '#1EC5A7', '#6CB2AE', '#A2AFF0'],
  ['#856AD0', '#C155D9', '#E03D7E', '#EC5D26', '#D5486A', '#F1B038', '#74AC49', '#A8AF19', '#2E9CE9', '#12B397', '#549697', '#6F80CE'],
  ['#6D32F0', '#961DC0', '#B30D4A', '#DC3B05', '#D63D49', '#EB900C', '#569032', '#998E26', '#168BE5', '#0B9980', '#16899D', '#374FA8'],
  ['#5B1DB1', '#7A1198', '#8F0638', '#B83405', '#B92935', '#E37705', '#347A1E', '#726515', '#046BE0', '#067560', '#1A6D7E', '#12508C'],
  ['#46118F', '#5E0C7A', '#6E042B', '#922C06', '#8F212B', '#DC6404', '#215D16', '#54460C', '#1D57C6', '#055D4B', '#185A68', '#0D3E6D'],
  ['#2A0D66', '#3B0851', '#480420', '#631D05', '#760B0F', '#D44B03', '#15430F', '#3C3207', '#08438D', '#044335', '#124653', '#0A2C4E'],
  ['#5B1DB1', '#111827', '#D1D5DB', '#F3F4F6'],
];

export const normalizeHex = (hex = '#5B1DB1') => {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean.split('').map((c) => c + c).join('').toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  return '#5B1DB1';
};

export const hexToRgb = (hex) => {
  const norm = normalizeHex(hex).slice(1);
  const num = parseInt(norm, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
};

export const rgbToHsl = ({ r, g, b }) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
};

export const hslToHex = (h, s, l) => {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const color = ln - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
};

export const resolveThemeTokens = (pref = DEFAULT_THEME_PREFERENCE, systemDark = false) => {
  const merged = { ...DEFAULT_THEME_PREFERENCE, ...(pref || {}) };
  const preset = THEME_PRESETS.find((p) => p.id === merged.presetId);
  const accent = normalizeHex(merged.accentColor || preset?.accent || '#5B1DB1');
  const rgb = hexToRgb(accent);
  const hsl = rgbToHsl(rgb);

  const isDark =
    merged.colorMode === 'dark' || (merged.colorMode === 'system' && Boolean(systemDark));

  const isNeutral = hsl.s < 10;
  const sidebarTop =
    preset && !merged.isCustom && accent === preset.accent
      ? preset.sidebarTop
      : isNeutral
      ? '#18181B'
      : hslToHex(hsl.h, Math.min(82, Math.max(45, hsl.s)), 14);
  const sidebarMid =
    preset && !merged.isCustom && accent === preset.accent
      ? preset.sidebarMid
      : isNeutral
      ? '#111115'
      : hslToHex(hsl.h, Math.min(84, Math.max(45, hsl.s)), 9);
  const sidebarBottom =
    preset && !merged.isCustom && accent === preset.accent
      ? preset.sidebarBottom
      : isNeutral
      ? '#09090B'
      : hslToHex(hsl.h, Math.min(88, Math.max(48, hsl.s)), 5);

  const accentHover = hslToHex(hsl.h, hsl.s, Math.max(12, hsl.l - 7));
  const accentTint = isDark
    ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.22)`
    : hslToHex(hsl.h, Math.min(60, hsl.s), 94);
  const accentSoft = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isDark ? 0.22 : 0.12})`;

  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  const onAccentText = luminance > 0.72 ? '#111827' : '#FFFFFF';

  const pageBg = isDark
    ? '#0B1120'
    : isNeutral
    ? '#F8FAFC'
    : hslToHex(hsl.h, Math.min(35, Math.max(14, hsl.s)), 98);

  const isDefaultOviaan =
    (!merged.presetId || merged.presetId === 'oviaan') && !merged.isCustom && accent === '#5B1DB1';

  const palette = isNeutral
    ? {
        50: '#F8FAFC',
        100: '#F1F5F9',
        200: '#E2E8F0',
        300: '#CBD5E1',
        400: '#94A3B8',
        500: hsl.l > 50 ? accent : '#475569',
        600: accent,
        700: hslToHex(hsl.h, hsl.s, Math.max(8, hsl.l - 8)),
        800: hslToHex(hsl.h, hsl.s, Math.max(5, hsl.l - 15)),
        900: '#0F172A',
        950: '#09090B',
      }
    : {
        50: hslToHex(hsl.h, Math.min(65, hsl.s), 97),
        100: hslToHex(hsl.h, Math.min(68, hsl.s), 93),
        200: hslToHex(hsl.h, Math.min(72, hsl.s), 86),
        300: hslToHex(hsl.h, Math.min(76, hsl.s), 76),
        400: hslToHex(hsl.h, Math.min(84, hsl.s), Math.min(68, Math.max(52, hsl.l + 14))),
        500: hslToHex(hsl.h, hsl.s, Math.min(60, Math.max(44, hsl.l + 7))),
        600: accent,
        700: hslToHex(hsl.h, hsl.s, Math.max(16, hsl.l - 7)),
        800: hslToHex(hsl.h, hsl.s, Math.max(12, hsl.l - 14)),
        900: hslToHex(hsl.h, Math.min(85, Math.max(35, hsl.s)), Math.max(8, hsl.l - 22)),
        950: sidebarMid,
      };

  return {
    ...merged,
    accent,
    accentRgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    accentHover,
    accentTint,
    accentSoft,
    onAccentText,
    sidebarTop,
    sidebarMid,
    sidebarBottom,
    sidebarGradient: `linear-gradient(180deg, ${sidebarTop} 0%, ${sidebarMid} 58%, ${sidebarBottom} 100%)`,
    pageBg,
    palette,
    isDefaultOviaan,
    isDark,
  };
};
