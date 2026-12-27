import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw } from 'lucide-react';

// 12 columns x 6 rows matching the split-swatch palette + bottom neutral row
const PALETTE_ROWS = [
  // Row 1 (light pastels)
  ['#9482B8', '#BA76C8', '#DD7BA4', '#EC8668', '#E08C8C', '#EFB24A', '#8DBE52', '#B7C73E', '#57B8EB', '#13BFA3', '#7BB8BA', '#8DA5EB'],
  // Row 2
  ['#875CC0', '#C14DC9', '#D64589', '#EC5628', '#CB5B7D', '#D7B04C', '#68B45D', '#9FB033', '#2F9CE8', '#0DA98C', '#63A8A8', '#6B82C0'],
  // Row 3
  ['#7547E5', '#AA2BB7', '#BE2B66', '#D92E00', '#ED534E', '#E89D32', '#528A30', '#96933E', '#2187D1', '#078E7B', '#118B9C', '#3452A6'],
  // Row 4
  ['#5B12CA', '#7F1597', '#8D1552', '#B32F0D', '#A72C33', '#E87609', '#317629', '#777112', '#0676E8', '#076E5F', '#0C5F72', '#0D5293'],
  // Row 5
  ['#4E1A94', '#58116D', '#6D113D', '#A32B09', '#942126', '#E55E00', '#2E5C1B', '#484915', '#215FE0', '#06574C', '#0A6466', '#10448A'],
  // Row 6 (deep shades)
  ['#35156A', '#401157', '#4E0E2A', '#7A270B', '#B9160A', '#D94D09', '#134218', '#333614', '#084D91', '#05443C', '#084B55', '#0D2F57'],
];

const BOTTOM_ROW_COLORS = ['#5B21B6', '#0F172A', '#CBD5E1', '#FFFFFF'];

/**
 * Helper to convert #RRGGBB hex to rgba with subtle light right-half tint for split swatches.
 */
export const getLightTintHex = (hex) => {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return '#EDE9FE';
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#EDE9FE';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => isNaN(v))) return '#EDE9FE';
  const blend = (c) => Math.round(c + (255 - c) * 0.78);
  return `rgb(${blend(r)}, ${blend(g)}, ${blend(b)})`;
};

const SplitCircleSwatch = ({ color, size = 20, selected = false, showDefaultCheck = false }) => {
  const safeColor = color || '#5B21B6';
  const tint = getLightTintHex(safeColor);
  const isWhite = safeColor.toUpperCase() === '#FFFFFF';

  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-full shrink-0 ${
        selected ? 'ring-2 ring-offset-2 ring-slate-500' : isWhite ? 'border border-slate-200' : 'border border-black/10'
      }`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        background: `linear-gradient(90deg, ${safeColor} 50%, ${tint} 50%)`,
      }}
    >
      {(selected || showDefaultCheck) && (
        <Check
          className={`w-3 h-3 stroke-[3] ${isWhite ? 'text-slate-700' : 'text-white drop-shadow-sm'}`}
        />
      )}
    </span>
  );
};

const ServiceColorPicker = ({ value = '', onChange, compact = false, allowClear = true }) => {
  const [open, setOpen] = useState(false);
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customHex, setCustomHex] = useState(value || '#5B21B6');
  const [coords, setCoords] = useState({ top: 0, left: 0, openUpward: true });

  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    if (value) setCustomHex(value);
  }, [value]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popoverWidth = 310;
    const popoverHeight = showCustomInput ? 340 : 285;
    const spaceAbove = rect.top - 12;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const openUpward = spaceAbove >= popoverHeight || spaceAbove > spaceBelow;
    const top = openUpward
      ? Math.max(12, rect.top - popoverHeight - 8)
      : Math.min(window.innerHeight - popoverHeight - 12, rect.bottom + 8);
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - popoverWidth - 12);
    setCoords({ top, left, openUpward });
  }, [showCustomInput]);

  useEffect(() => {
    if (!open) return undefined;
    updatePosition();
    const handleOutside = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (popoverRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  const handleSelectColor = (hex) => {
    onChange(hex);
    setCustomHex(hex);
    setOpen(false);
  };

  const displayColor = value || '#5B21B6';

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            if (!open) updatePosition();
            setOpen((prev) => !prev);
          }}
          className={`flex-1 flex items-center justify-center gap-2 ${
            compact ? 'px-3 py-1.5 rounded-lg text-xs' : 'px-4 py-2.5 rounded-xl text-xs sm:text-sm'
          } border font-semibold bg-white dark:bg-gray-900 transition-colors cursor-pointer whitespace-nowrap ${
            open
              ? 'border-[#5B21B6] ring-2 ring-[#ebe5fc]'
              : 'border-slate-300 dark:border-gray-600 hover:border-[#5B21B6]'
          }`}
        >
          <SplitCircleSwatch color={displayColor} size={compact ? 16 : 18} />
          <span className="text-[#5B21B6] dark:text-indigo-300">
            {compact ? (value ? value.toUpperCase() : 'Pick color') : 'Choose color'}
          </span>
          {!compact && value && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-gray-400">
              ({value.toUpperCase()})
            </span>
          )}
        </button>

        {allowClear && value && (
          <button
            type="button"
            onClick={() => onChange('')}
            title="Reset to normal (no custom color)"
            className="p-2.5 rounded-xl border border-slate-200 dark:border-gray-700 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
      </div>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: '310px',
            }}
            className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 p-4 z-[10100] space-y-3"
          >
            {/* 12x6 Color Matrix */}
            <div className="space-y-2">
              {PALETTE_ROWS.map((row, rIdx) => (
                <div key={rIdx} className="grid grid-cols-12 gap-1.5 justify-items-center">
                  {row.map((hex) => {
                    const isSelected = value?.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => handleSelectColor(hex)}
                        title={hex}
                        className="p-0.5 rounded-full hover:scale-110 transition-transform cursor-pointer"
                      >
                        <SplitCircleSwatch color={hex} size={18} selected={isSelected} />
                      </button>
                    );
                  })}
                </div>
              ))}

              {/* Bottom neutral / default row */}
              <div className="grid grid-cols-12 gap-1.5 justify-items-center pt-0.5">
                {BOTTOM_ROW_COLORS.map((hex, idx) => {
                  const isSelected =
                    value?.toUpperCase() === hex.toUpperCase() || (!value && idx === 0);
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handleSelectColor(hex)}
                      title={idx === 0 ? 'Default Oviaan Purple' : hex}
                      className="p-0.5 rounded-full hover:scale-110 transition-transform cursor-pointer"
                    >
                      <SplitCircleSwatch
                        color={hex}
                        size={18}
                        selected={isSelected}
                        showDefaultCheck={idx === 0 && !value}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-gray-700 pt-2.5">
              <button
                type="button"
                onClick={() => setShowCustomInput((prev) => !prev)}
                className="text-xs sm:text-sm font-semibold text-[#5B21B6] hover:underline cursor-pointer"
              >
                Use custom
              </button>

              {showCustomInput && (
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="color"
                    value={customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? customHex : '#5B21B6'}
                    onChange={(e) => {
                      const nextHex = e.target.value;
                      setCustomHex(nextHex);
                      onChange(nextHex);
                    }}
                    className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5 bg-white"
                  />
                  <input
                    type="text"
                    value={customHex}
                    onChange={(e) => setCustomHex(e.target.value)}
                    placeholder="#5B21B6"
                    maxLength={7}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs font-mono uppercase outline-none focus:border-[#5B21B6]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const normalized = /^#[0-9A-Fa-f]{6}$/.test(customHex.trim())
                        ? customHex.trim()
                        : '#5B21B6';
                      handleSelectColor(normalized);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#5B21B6] text-white text-xs font-semibold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default ServiceColorPicker;
