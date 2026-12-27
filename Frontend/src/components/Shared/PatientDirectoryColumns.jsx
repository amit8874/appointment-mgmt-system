import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Search, GripVertical, Eye, EyeOff, Plus, RotateCcw } from 'lucide-react';

export const DEFAULT_PATIENT_COLUMNS = [
  { key: 'patientId', label: 'Patient ID' },
  { key: 'patientName', label: 'Patient Name' },
  { key: 'age', label: 'Age' },
  { key: 'phone', label: 'Phone' },
  { key: 'appointmentDate', label: 'Appointment Date' },
  { key: 'amount', label: 'Amount (₹)' },
  { key: 'services', label: 'Services' },
  { key: 'payment', label: 'Payment' },
  { key: 'actions', label: 'Actions' },
];

const DEFAULT_KEYS = DEFAULT_PATIENT_COLUMNS.map((c) => c.key);

const sanitizeConfig = (raw) => {
  const validSet = new Set(DEFAULT_KEYS);
  const rawOrder = Array.isArray(raw?.order) ? raw.order.filter((k) => validSet.has(k)) : [];
  const seen = new Set(rawOrder);
  const order = [...rawOrder];
  for (const k of DEFAULT_KEYS) {
    if (!seen.has(k)) {
      order.push(k);
      seen.add(k);
    }
  }
  const hidden = Array.isArray(raw?.hidden)
    ? [...new Set(raw.hidden.filter((k) => validSet.has(k)))]
    : [];
  return { order, hidden };
};

export const usePatientDirectoryColumns = (orgId) => {
  const storageKey = `patient_directory_columns_${orgId || 'default'}`;

  const readStored = useCallback(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (!saved) return { order: DEFAULT_KEYS, hidden: [] };
      return sanitizeConfig(JSON.parse(saved));
    } catch {
      return { order: DEFAULT_KEYS, hidden: [] };
    }
  }, [storageKey]);

  const [config, setConfig] = useState(readStored);

  useEffect(() => {
    setConfig(readStored());
  }, [readStored]);

  useEffect(() => {
    const syncHandler = (e) => {
      if (!e?.detail || e.detail.storageKey === storageKey) {
        setConfig(readStored());
      }
    };
    window.addEventListener('patient-directory-columns-updated', syncHandler);
    return () => window.removeEventListener('patient-directory-columns-updated', syncHandler);
  }, [storageKey, readStored]);

  const persist = useCallback(
    (next) => {
      const normalized = sanitizeConfig(next);
      setConfig(normalized);
      try {
        localStorage.setItem(storageKey, JSON.stringify(normalized));
      } catch {
        // ignore storage quota errors
      }
      window.dispatchEvent(
        new CustomEvent('patient-directory-columns-updated', { detail: { storageKey } })
      );
    },
    [storageKey]
  );

  const toggleColumn = useCallback(
    (key) => {
      const isHidden = config.hidden.includes(key);
      if (isHidden) {
        persist({
          order: config.order,
          hidden: config.hidden.filter((k) => k !== key),
        });
      } else {
        const visibleCount = config.order.filter((k) => !config.hidden.includes(k)).length;
        if (visibleCount <= 1) return; // Always keep at least 1 column visible
        persist({
          order: config.order,
          hidden: [...config.hidden, key],
        });
      }
    },
    [config, persist]
  );

  const reorderColumn = useCallback(
    (dragKey, targetKey) => {
      if (!dragKey || !targetKey || dragKey === targetKey) return;
      const nextOrder = [...config.order];
      const fromIdx = nextOrder.indexOf(dragKey);
      const toIdx = nextOrder.indexOf(targetKey);
      if (fromIdx === -1 || toIdx === -1) return;
      nextOrder.splice(fromIdx, 1);
      nextOrder.splice(toIdx, 0, dragKey);
      persist({ order: nextOrder, hidden: config.hidden });
    },
    [config, persist]
  );

  const resetToDefault = useCallback(() => {
    persist({ order: DEFAULT_KEYS, hidden: [] });
  }, [persist]);

  const visibleColumns = useMemo(() => {
    const colMap = new Map(DEFAULT_PATIENT_COLUMNS.map((c) => [c.key, c]));
    return config.order
      .filter((k) => !config.hidden.includes(k))
      .map((k) => colMap.get(k))
      .filter(Boolean);
  }, [config]);

  return {
    config,
    visibleColumns,
    toggleColumn,
    reorderColumn,
    resetToDefault,
  };
};

export const PatientColumnsDropdown = ({
  config,
  onToggleColumn,
  onReorderColumn,
  onResetDefault,
  variant = 'desktop', // 'desktop' | 'mobile'
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dragKey, setDragKey] = useState(null);
  const [dragOverKey, setDragOverKey] = useState(null);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  const colMap = useMemo(() => new Map(DEFAULT_PATIENT_COLUMNS.map((c) => [c.key, c])), []);

  const visibleCols = useMemo(
    () =>
      config.order
        .filter((k) => !config.hidden.includes(k))
        .map((k) => colMap.get(k))
        .filter(Boolean),
    [config, colMap]
  );

  const hiddenCols = useMemo(
    () =>
      config.order
        .filter((k) => config.hidden.includes(k))
        .map((k) => colMap.get(k))
        .filter(Boolean),
    [config, colMap]
  );

  const q = searchQuery.trim().toLowerCase();
  const filteredVisible = visibleCols.filter((c) => c.label.toLowerCase().includes(q));
  const filteredHidden = hiddenCols.filter((c) => c.label.toLowerCase().includes(q));

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = 276;
    const maxHeight = Math.min(460, window.innerHeight - 24);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const openUpward = spaceBelow < 280 && rect.top > spaceBelow;
    const top = openUpward
      ? Math.max(12, rect.top - Math.min(maxHeight, 420) - 6)
      : Math.min(window.innerHeight - 280, rect.bottom + 6);
    const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12);
    setCoords({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    updatePos();
    const handleOutside = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (popoverRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open, updatePos]);

  const hiddenCount = hiddenCols.length;
  const isModified =
    hiddenCount > 0 || config.order.some((k, idx) => k !== DEFAULT_KEYS[idx]);

  const triggerClass = isModified
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-dashed border-[var(--theme-dir-border,#110A3B)] bg-[var(--theme-dir-tint,#EEF2FF)] dark:bg-slate-800 text-[var(--theme-dir-primary,#110A3B)] dark:text-blue-300 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer shadow-2xs'
    : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-dashed border-[var(--theme-dir-border,#110A3B)] dark:border-blue-400 bg-white dark:bg-gray-800 text-[var(--theme-dir-primary,#110A3B)] dark:text-gray-200 hover:bg-[var(--theme-dir-tint,#EEF2FF)]/60 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer shadow-2xs';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) updatePos();
          setOpen((prev) => !prev);
        }}
        className={triggerClass}
        title="Show, hide, and reorder Patient Directory columns"
      >
        <span className="w-4 h-4 rounded-full bg-[var(--theme-dir-primary,#110A3B)] text-white inline-flex items-center justify-center shrink-0">
          <Plus className="w-2.5 h-2.5 stroke-[3]" />
        </span>
        <span>Show</span>
        {hiddenCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[var(--theme-dir-tint,#EEF2FF)] text-[var(--theme-dir-primary,#110A3B)] text-[10px] font-black leading-none">
            {hiddenCount} hidden
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: '276px',
            }}
            className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden z-[10060] flex flex-col max-h-[450px]"
          >
            {/* Search Columns Input */}
            <div className="p-2.5 border-b border-slate-100 dark:border-gray-700">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search columns"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs text-slate-800 dark:text-gray-200 outline-none focus:border-[#5B21B6]"
                />
              </div>
            </div>

            {/* Columns List */}
            <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3">
              {/* Show columns section */}
              <div>
                <p className="px-1 text-[11px] font-semibold text-slate-500 dark:text-gray-400 mb-1.5">
                  Show columns
                </p>
                {filteredVisible.length === 0 ? (
                  <p className="px-1 py-2 text-xs text-slate-400">No matching columns</p>
                ) : (
                  <div className="space-y-0.5">
                    {filteredVisible.map((col) => {
                      const isDragging = dragKey === col.key;
                      const isOver = dragOverKey === col.key && dragKey !== col.key;
                      return (
                        <div
                          key={col.key}
                          draggable={!q}
                          onDragStart={(e) => {
                            setDragKey(col.key);
                            e.dataTransfer.effectAllowed = 'move';
                            try {
                              e.dataTransfer.setData('text/plain', col.key);
                            } catch {
                              // ignore IE/Edge quirk
                            }
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverKey !== col.key) setDragOverKey(col.key);
                          }}
                          onDragLeave={() => {
                            if (dragOverKey === col.key) setDragOverKey(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const dragged = dragKey || e.dataTransfer.getData('text/plain');
                            onReorderColumn(dragged, col.key);
                            setDragKey(null);
                            setDragOverKey(null);
                          }}
                          onDragEnd={() => {
                            setDragKey(null);
                            setDragOverKey(null);
                          }}
                          className={`flex items-center justify-between gap-2 px-1.5 py-1.5 rounded-lg transition-colors select-none ${
                            isDragging
                              ? 'opacity-50 bg-[var(--theme-dir-tint,#EEF2FF)]/60'
                              : isOver
                              ? 'border-t-2 border-[var(--theme-dir-border,#110A3B)] bg-[var(--theme-dir-tint,#EEF2FF)]/40'
                              : 'hover:bg-slate-50 dark:hover:bg-gray-700/50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-slate-400 shrink-0 ${
                                q ? 'opacity-30 cursor-default' : 'cursor-grab active:cursor-grabbing hover:text-slate-600'
                              }`}
                              title={q ? 'Clear search to drag-reorder' : 'Drag to reorder'}
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-xs sm:text-[13px] font-medium text-slate-800 dark:text-gray-200 truncate">
                              {col.label}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onToggleColumn(col.key)}
                            disabled={visibleCols.length <= 1}
                            title={
                              visibleCols.length <= 1
                                ? 'At least 1 column must stay visible'
                                : `Hide ${col.label}`
                            }
                            className="p-1 rounded-md text-[var(--theme-dir-primary,#110A3B)] hover:bg-[var(--theme-dir-tint,#EEF2FF)] dark:text-blue-400 dark:hover:bg-gray-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Hidden columns section */}
              <div className="border-t border-slate-100 dark:border-gray-700 pt-2">
                <p className="px-1 text-[11px] font-semibold text-slate-500 dark:text-gray-400 mb-1">
                  Hidden columns
                </p>
                {filteredHidden.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-400 italic">
                    {hiddenCols.length === 0 ? 'None' : 'No matching hidden columns'}
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {filteredHidden.map((col) => (
                      <div
                        key={col.key}
                        className="flex items-center justify-between gap-2 px-1.5 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-gray-700/50"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-3.5 shrink-0" />
                          <span className="text-xs sm:text-[13px] text-slate-400 line-through truncate">
                            {col.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleColumn(col.key)}
                          title={`Show ${col.label}`}
                          className="p-1 rounded-md text-slate-400 hover:text-[var(--theme-dir-primary,#110A3B)] hover:bg-[var(--theme-dir-tint,#EEF2FF)] dark:hover:bg-gray-700 cursor-pointer shrink-0"
                        >
                          <EyeOff className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Footer: Use default */}
            <div className="border-t border-slate-200 dark:border-gray-700 px-3 py-2.5 bg-slate-50/60 dark:bg-gray-900/40">
              <button
                type="button"
                onClick={onResetDefault}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-dir-primary,#110A3B)] hover:underline dark:text-blue-400 cursor-pointer"
              >
                {isModified && <RotateCcw className="w-3 h-3" />}
                <span>Use default</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
