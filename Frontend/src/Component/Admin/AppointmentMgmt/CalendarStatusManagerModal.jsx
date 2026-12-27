import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, Palette, RotateCcw, Loader2, Check } from 'lucide-react';
import ServiceColorPicker from '../ServiceColorPicker';
import {
  DEFAULT_CALENDAR_STATUSES,
  normalizeHex,
  getContrastTextColor,
} from '../../../utils/calendarStatusConfig';

const QUEUE_GROUP_OPTIONS = [
  { value: 'scheduled', label: 'Scheduled', baseStatus: 'confirmed' },
  { value: 'waiting', label: 'Waiting / Just Visited', baseStatus: 'arrived' },
  { value: 'engaged', label: 'In Dr Room (Engaged)', baseStatus: 'in-progress' },
  { value: 'done', label: 'Checkout Done', baseStatus: 'completed' },
];

export default function CalendarStatusManagerModal({
  isOpen,
  onClose,
  statuses = DEFAULT_CALENDAR_STATUSES,
  onSave,
}) {
  const [drafts, setDrafts] = useState([]);
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState('#2563EB');
  const [newQueueGroup, setNewQueueGroup] = useState('scheduled');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDrafts(
        (statuses && statuses.length > 0 ? statuses : DEFAULT_CALENDAR_STATUSES).map(
          (item, idx) => ({
            ...item,
            color: normalizeHex(item.color || '#1A73E8'),
            order: idx,
          })
        )
      );
      setNewLabel('');
      setNewColor('#2563EB');
      setNewQueueGroup('scheduled');
      setError('');
    }
  }, [isOpen, statuses]);

  if (!isOpen) return null;

  const handleUpdateItem = (key, patch) => {
    setDrafts((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  };

  const handleAddCustom = (e) => {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) {
      setError('Please enter a label name.');
      return;
    }

    const baseKey =
      trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || `label_${Date.now()}`;

    let uniqueKey = baseKey;
    const existingKeys = new Set(drafts.map((d) => d.key));
    let suffix = 2;
    while (existingKeys.has(uniqueKey)) {
      uniqueKey = `${baseKey}_${suffix++}`;
    }

    const qMeta =
      QUEUE_GROUP_OPTIONS.find((q) => q.value === newQueueGroup) ||
      QUEUE_GROUP_OPTIONS[0];

    setDrafts((prev) => [
      ...prev,
      {
        key: uniqueKey,
        label: trimmed,
        color: normalizeHex(newColor || '#2563EB'),
        baseStatus: qMeta.baseStatus,
        queueGroup: qMeta.value,
        isSystem: false,
        order: prev.length,
      },
    ]);
    setNewLabel('');
    setNewColor('#2563EB');
    setError('');
  };

  const handleRemoveCustom = (key) => {
    setDrafts((prev) => prev.filter((item) => item.key !== key));
  };

  const handleResetDefaultColors = () => {
    const defaultByKey = new Map(DEFAULT_CALENDAR_STATUSES.map((d) => [d.key, d]));
    setDrafts((prev) =>
      prev.map((item) => {
        const def = defaultByKey.get(item.key);
        return def
          ? {
              ...item,
              label: def.label,
              color: def.color,
              queueGroup: def.queueGroup,
              baseStatus: def.baseStatus,
            }
          : item;
      })
    );
  };

  const handleSubmit = async () => {
    if (drafts.some((d) => !String(d.label || '').trim())) {
      setError('Status names cannot be empty.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(
        drafts.map((item, idx) => ({
          ...item,
          label: item.label.trim(),
          color: normalizeHex(item.color),
          order: idx,
        }))
      );
      onClose();
    } catch (err) {
      setError(
        err?.response?.data?.message || 'Failed to save calendar labels & colors.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10060] flex items-center justify-center p-4 sm:p-6 bg-slate-900/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-[96vw] max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col h-[90vh] max-h-[860px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Calendar Statuses & Colors
              </h3>
              <p className="text-xs sm:text-sm text-slate-500">
                Customize appointment card colors, edit names, or add new clinic statuses for your organization (Admin only)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 min-h-0">
          {error && (
            <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Add new custom status form */}
          <form
            onSubmit={handleAddCustom}
            className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                + Add Custom Calendar Label
              </span>
              <span className="text-xs text-slate-500">
                Preview:{' '}
                <span
                  className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold ml-1 shadow-2xs"
                  style={{
                    backgroundColor: newColor || '#2563EB',
                    color: getContrastTextColor(newColor || '#2563EB'),
                  }}
                >
                  {newLabel.trim() || 'Custom Label'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Label Name
                </label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Ortho Follow-up, Lab Ready, Emergency"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Today&apos;s Schedule Tab
                </label>
                <select
                  value={newQueueGroup}
                  onChange={(e) => setNewQueueGroup(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  {QUEUE_GROUP_OPTIONS.map((q) => (
                    <option key={q.value} value={q.value}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Card Color
                </label>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1">
                    <ServiceColorPicker
                      value={newColor}
                      onChange={(c) => setNewColor(c || '#2563EB')}
                      compact
                      allowClear={false}
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* Existing statuses & custom labels */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Active Calendar Labels & Colors ({drafts.length})
              </span>
              <button
                type="button"
                onClick={handleResetDefaultColors}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset defaults</span>
              </button>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
              {/* Column Header */}
              <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <div className="col-span-3">Calendar Preview</div>
                <div className="col-span-4">Label Name</div>
                <div className="col-span-2">Queue Group</div>
                <div className="col-span-2">Color Picker</div>
                <div className="col-span-1 text-right">Type</div>
              </div>

              <div className="divide-y divide-slate-100">
                {drafts.map((item) => (
                  <div
                    key={item.key}
                    className="px-4 py-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center hover:bg-slate-50/70 transition-colors"
                  >
                    {/* Preview Pill */}
                    <div className="md:col-span-3 flex items-center gap-2 min-w-0">
                      <span
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold truncate w-full shadow-2xs"
                        style={{
                          backgroundColor: item.color,
                          color: getContrastTextColor(item.color),
                        }}
                      >
                        11:00 • {item.label || 'Untitled'}
                      </span>
                    </div>

                    {/* Editable Name */}
                    <div className="md:col-span-4">
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) =>
                          handleUpdateItem(item.key, { label: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    {/* Queue Group */}
                    <div className="md:col-span-2">
                      <select
                        value={item.queueGroup || 'scheduled'}
                        onChange={(e) => {
                          const qMeta = QUEUE_GROUP_OPTIONS.find(
                            (q) => q.value === e.target.value
                          );
                          handleUpdateItem(item.key, {
                            queueGroup: e.target.value,
                            ...(item.isSystem ? {} : { baseStatus: qMeta?.baseStatus || 'confirmed' }),
                          });
                        }}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                      >
                        {QUEUE_GROUP_OPTIONS.map((q) => (
                          <option key={q.value} value={q.value}>
                            {q.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Color Picker */}
                    <div className="md:col-span-2">
                      <ServiceColorPicker
                        value={item.color}
                        onChange={(color) =>
                          handleUpdateItem(item.key, {
                            color: color || '#1A73E8',
                          })
                        }
                        compact
                        allowClear={false}
                      />
                    </div>

                    {/* Core vs Delete */}
                    <div className="md:col-span-1 flex items-center justify-end">
                      {item.isSystem ? (
                        <span
                          className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-500"
                          title="Core clinic status"
                        >
                          Core
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRemoveCustom(item.key)}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete custom label"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/80 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Save Colors & Labels</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
