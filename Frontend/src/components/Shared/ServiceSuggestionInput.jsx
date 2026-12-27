import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import { getDeterministicServiceColor } from '../../Component/Admin/Patient/dentalUtils';

/**
 * Shared service / procedure autocomplete input with a portaled dropdown
 * that renders each service's color box in front along with its clinic price.
 */
const ServiceSuggestionInput = ({
  value = '',
  onChange,
  onSelectService,
  services = [],
  placeholder = 'Type or select service...',
  className = '',
  wrapperClassName = '',
  required = false,
  disabled = false,
  showSelectedColor = true,
  appendMode = false,
  dropdownHeader = 'Clinic & Dental Services',
  emptyText = 'Type to add custom service (auto-saves for future)',
  inputStyle,
  showDropdownButton = true,
  minDropdownWidth = 300,
}) => {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState({
    top: 0,
    bottom: undefined,
    left: 0,
    width: 320,
    maxHeight: 380,
    openUpward: false,
  });

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const menuRef = useRef(null);

  const normalizedQuery = useMemo(() => {
    const raw = String(value || '');
    if (appendMode) {
      const lastCommaIdx = raw.lastIndexOf(',');
      return (lastCommaIdx >= 0 ? raw.slice(lastCommaIdx + 1) : raw).trim().toLowerCase();
    }
    return raw.trim().toLowerCase();
  }, [value, appendMode]);

  const activeTokenMatch = useMemo(() => {
    if (!services || services.length === 0) return null;
    const raw = String(value || '').trim();
    if (!raw) return null;
    const lookupToken = appendMode
      ? raw.split(',').map((s) => s.trim()).filter(Boolean).pop() || ''
      : raw;
    if (!lookupToken) return null;
    const lower = lookupToken.toLowerCase();
    return services.find((s) => String(s?.name || '').trim().toLowerCase() === lower) || null;
  }, [value, services, appendMode]);

  const filteredServices = useMemo(() => {
    const list = Array.isArray(services) ? services : [];
    if (!normalizedQuery) return list;
    // If the typed value already matches an exact service name (and user opens dropdown via chevron/focus),
    // show exact matches first, or all services when exact single match is already selected.
    const exactMatch = !appendMode && list.some((s) => String(s?.name || '').trim().toLowerCase() === normalizedQuery);
    if (exactMatch) return list;
    return list.filter((s) => {
      const name = String(s?.name || '').toLowerCase();
      const cat = String(s?.category || '').toLowerCase();
      return name.includes(normalizedQuery) || cat.includes(normalizedQuery);
    });
  }, [services, normalizedQuery, appendMode]);

  const updatePosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const maxViewportWidth = Math.max(240, window.innerWidth - 24);
    const width = Math.min(Math.max(rect.width, minDropdownWidth), maxViewportWidth);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 280 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.min(480, Math.max(180, availableSpace - 44));
    const top = openUpward ? undefined : Math.max(12, rect.bottom + 6);
    const bottom = openUpward ? Math.max(12, window.innerHeight - rect.top + 6) : undefined;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    setCoords({ top, bottom, left, width, maxHeight, openUpward });
  }, [minDropdownWidth]);

  useEffect(() => {
    if (!open) return undefined;
    updatePosition();
    const handleOutside = (e) => {
      if (containerRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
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

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [normalizedQuery, open]);

  const commitServiceSelection = (srv) => {
    if (!srv) return;
    const pickedName = String(srv.name || '').trim();
    if (!pickedName) return;

    let nextValue = pickedName;
    if (appendMode) {
      const raw = String(value || '');
      const lastCommaIdx = raw.lastIndexOf(',');
      if (lastCommaIdx >= 0) {
        const prefix = raw.slice(0, lastCommaIdx + 1).trimEnd();
        nextValue = `${prefix} ${pickedName}`;
      } else {
        nextValue = pickedName;
      }
    }

    if (typeof onSelectService === 'function') {
      onSelectService(srv, nextValue);
    } else if (typeof onChange === 'function') {
      onChange(nextValue);
    }
    setOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' && filteredServices.length > 0) {
        setOpen(true);
        setHighlightedIndex(0);
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'Escape') {
      setOpen(false);
      setHighlightedIndex(-1);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredServices.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredServices.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredServices.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? filteredServices.length - 1 : prev - 1));
      }
      return;
    }
    if (e.key === 'Enter' && highlightedIndex >= 0 && filteredServices[highlightedIndex]) {
      e.preventDefault();
      commitServiceSelection(filteredServices[highlightedIndex]);
    }
  };

  const matchedColor =
    showSelectedColor && activeTokenMatch
      ? activeTokenMatch.color || getDeterministicServiceColor(activeTokenMatch.name)
      : '';

  const paddingAdjustStyle = useMemo(() => {
    const extra = {};
    if (matchedColor) extra.paddingLeft = '2.35rem';
    if (showDropdownButton && !disabled) extra.paddingRight = '2.1rem';
    return { ...extra, ...inputStyle };
  }, [matchedColor, showDropdownButton, disabled, inputStyle]);

  return (
    <div ref={containerRef} className={`relative w-full ${wrapperClassName}`}>
      {matchedColor && (
        <span
          className="w-3.5 h-3.5 rounded-[4px] border border-black/15 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-[1] shadow-2xs"
          style={{ backgroundColor: matchedColor }}
          title={`${activeTokenMatch.name} color`}
        />
      )}

      <input
        ref={inputRef}
        type="text"
        value={value}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        style={paddingAdjustStyle}
        onFocus={() => {
          if (disabled) return;
          updatePosition();
          setOpen(true);
        }}
        onChange={(e) => {
          if (typeof onChange === 'function') onChange(e.target.value);
          if (!open) {
            updatePosition();
            setOpen(true);
          }
        }}
        onKeyDown={handleKeyDown}
        className={className}
        autoComplete="off"
      />

      {showDropdownButton && !disabled && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            if (!open) {
              updatePosition();
              setOpen(true);
              inputRef.current?.focus();
            } else {
              setOpen(false);
            }
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Browse clinic services"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {open &&
        !disabled &&
        createPortal(
          <div
            ref={menuRef}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-[10090]"
          >
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 truncate">
                {dropdownHeader}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                {filteredServices.length} {filteredServices.length === 1 ? 'service' : 'services'}
              </span>
            </div>

            {filteredServices.length === 0 ? (
              <div className="px-4 py-3.5 text-xs text-slate-500 font-medium">
                {emptyText}
              </div>
            ) : (
              <div
                style={{ maxHeight: `${coords.maxHeight}px` }}
                className={`overflow-y-auto p-1.5 ${
                  coords.width >= 520 ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5' : 'space-y-1'
                }`}
              >
                {filteredServices.map((srv, idx) => {
                  const srvColor = srv.color || getDeterministicServiceColor(srv.name);
                  const isActive =
                    activeTokenMatch &&
                    String(activeTokenMatch.name || '').toLowerCase() === String(srv.name || '').toLowerCase();
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={srv._id || `${srv.name}_${idx}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        commitServiceSelection(srv);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left text-[13px] transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-950 font-bold'
                          : isActive
                          ? 'bg-indigo-50/80 border-indigo-200 text-indigo-900 font-bold'
                          : 'bg-white border-slate-100 text-slate-800 hover:bg-indigo-50/50 hover:border-indigo-200 font-semibold'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className="w-4 h-4 rounded-[4px] border border-black/15 shrink-0 shadow-2xs"
                          style={{ backgroundColor: srvColor }}
                        />
                        <span className="truncate">{srv.name}</span>
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0">
                        {Number(srv.defaultCost) > 0 && (
                          <span className="text-xs font-bold text-indigo-600 tabular-nums">
                            ₹{Number(srv.defaultCost).toLocaleString('en-IN')}
                          </span>
                        )}
                        {isActive && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

export default ServiceSuggestionInput;
