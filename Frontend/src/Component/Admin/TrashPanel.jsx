import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Trash2,
  Search,
  RotateCcw,
  Calendar,
  FileText,
  Users,
  Wallet,
  Bell,
  Receipt,
  FlaskConical,
  Package,
  Settings,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  X,
  AlertTriangle,
  RefreshCw,
  Clock,
  Check,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { trashApi } from '../../services/api';

const CATEGORIES = [
  'All',
  'Patients',
  'Billing & Payments',
  'Appointments',
  'Notes & Documents',
  'Doctors & Staff',
  'Tasks & Reminders',
  'Expenses',
  'Dental & Lab',
  'Pharmacy',
  'Templates & Settings',
];

const getCategoryIcon = (category) => {
  switch (category) {
    case 'Patients':
      return Users;
    case 'Billing & Payments':
      return Wallet;
    case 'Appointments':
      return Calendar;
    case 'Notes & Documents':
      return FileText;
    case 'Doctors & Staff':
      return Users;
    case 'Tasks & Reminders':
      return Bell;
    case 'Expenses':
      return Receipt;
    case 'Dental & Lab':
      return FlaskConical;
    case 'Pharmacy':
      return Package;
    case 'Templates & Settings':
      return Settings;
    default:
      return FileText;
  }
};

const getInitials = (name = '') => {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const formatDeletedTimestamp = (dateVal) => {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('en-GB');
  const timePart = d
    .toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
  return `${datePart} • ${timePart}`;
};

const getDaysRemaining = (expiresAt) => {
  if (!expiresAt) return 30;
  const diff = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
};

const TrashPanel = ({ onPatientsRefresh, refreshDoctors }) => {
  const [items, setItems] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');
  const [selectedIds, setSelectedIds] = useState([]);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [confirmState, setConfirmState] = useState(null); // { mode: 'single' | 'bulk' | 'empty', item?, count? }

  const dropdownRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setCategoryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const fetchTrash = useCallback(async () => {
    try {
      setLoading(true);
      const data = await trashApi.getAll({
        category: selectedCategory,
        search: debouncedSearch,
        sort: sortOrder,
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotalCount(data?.total ?? 0);
      setFilteredCount(data?.filteredTotal ?? (data?.items?.length || 0));
      setCategoryCounts(data?.categoryCounts || {});
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load Trash items');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, debouncedSearch, sortOrder]);

  useEffect(() => {
    fetchTrash();
  }, [fetchTrash]);

  const notifyParentRefreshIfNeeded = useCallback(
    (restoredCategories = []) => {
      const cats = new Set(restoredCategories);
      if (cats.has('Patients') && typeof onPatientsRefresh === 'function') {
        onPatientsRefresh();
      }
      if (cats.has('Doctors & Staff') && typeof refreshDoctors === 'function') {
        refreshDoctors();
      }
    },
    [onPatientsRefresh, refreshDoctors]
  );

  const handleRestoreSingle = async (item) => {
    try {
      setBusyId(item._id);
      const res = await trashApi.restore(item._id);
      toast.success(res?.message || `${item.itemType} restored to ${item.location}`);
      notifyParentRefreshIfNeeded([item.category]);
      await fetchTrash();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to restore item');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedIds.length === 0) return;
    try {
      setBulkBusy(true);
      const selectedCats = items
        .filter((it) => selectedIds.includes(it._id))
        .map((it) => it.category);
      const res = await trashApi.bulkRestore(selectedIds);
      toast.success(res?.message || `${selectedIds.length} item(s) restored`);
      notifyParentRefreshIfNeeded(selectedCats);
      await fetchTrash();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to restore selected items');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmState) return;
    try {
      setBulkBusy(true);
      if (confirmState.mode === 'single' && confirmState.item) {
        await trashApi.permanentDelete(confirmState.item._id);
        toast.success('Item permanently deleted');
      } else if (confirmState.mode === 'bulk') {
        await trashApi.bulkDelete(selectedIds);
        toast.success(`${selectedIds.length} item(s) permanently deleted`);
      } else if (confirmState.mode === 'empty') {
        await trashApi.emptyTrash(selectedCategory);
        toast.success(
          selectedCategory === 'All'
            ? 'Trash emptied permanently'
            : `All ${selectedCategory} trash items permanently deleted`
        );
      }
      setConfirmState(null);
      await fetchTrash();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to delete permanently');
    } finally {
      setBulkBusy(false);
    }
  };

  const allSelected = useMemo(
    () => items.length > 0 && selectedIds.length === items.length,
    [items, selectedIds]
  );

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((it) => it._id));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="min-h-full bg-white text-gray-900 px-5 sm:px-8 py-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-gray-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center text-gray-700">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-gray-900 tracking-tight">Trash</h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200/70">
                <Clock className="w-3 h-3" />
                Auto-deletes after 30 days
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Deleted records from Admin &amp; Receptionist are stored safely here before permanent removal.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchTrash}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200/70 transition-colors cursor-pointer"
            title="Refresh Trash"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={filteredCount === 0 || bulkBusy}
            onClick={() => setConfirmState({ mode: 'empty', count: filteredCount })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 disabled:cursor-not-allowed text-white shadow-sm transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            {selectedCategory === 'All' ? 'Empty trash' : `Empty ${selectedCategory}`}
          </button>
        </div>
      </div>

      {/* Sub-toolbar: Item count + Search + Category Filter + Bulk actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-gray-800 whitespace-nowrap">
            {filteredCount} {filteredCount === 1 ? 'item' : 'items'}
          </span>

          {/* Search items */}
          <div className="relative w-60 sm:w-64">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search items"
              className="w-full pl-9 pr-8 py-1.5 text-sm bg-gray-100/90 hover:bg-gray-100 focus:bg-white border border-transparent focus:border-indigo-300 rounded-lg outline-none transition-all text-gray-800 placeholder-gray-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Category Filter Pill + Dropdown matching screenshot */}
          <div className="relative" ref={dropdownRef}>
            <div className="inline-flex items-center bg-gray-100/90 hover:bg-gray-200/60 border border-gray-200/70 rounded-full px-2.5 py-1 text-xs font-medium transition-colors">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className="w-4 h-4 rounded-full bg-gray-600 text-white flex items-center justify-center mr-1.5 hover:bg-gray-800 cursor-pointer"
                title={selectedCategory === 'All' ? 'Showing all categories' : 'Reset filter to All'}
              >
                <X className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={() => setCategoryMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="text-gray-700 font-semibold">Category</span>
                <span className="text-[#6D28D9] font-semibold">
                  {selectedCategory}
                  {selectedCategory === 'All'
                    ? ` (${totalCount})`
                    : ` (${categoryCounts[selectedCategory] || 0})`}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
              </button>
            </div>

            {categoryMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-64 bg-white border border-gray-200 rounded-xl shadow-xl py-1.5 z-30">
                {CATEGORIES.map((cat) => {
                  const count = cat === 'All' ? totalCount : categoryCounts[cat] || 0;
                  const active = selectedCategory === cat;
                  const IconComp = getCategoryIcon(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setCategoryMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-50 text-[#5B21B6] font-semibold'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {cat !== 'All' && <IconComp className="w-3.5 h-3.5 text-gray-400" />}
                        {cat === 'All' && <Trash2 className="w-3.5 h-3.5 text-gray-400" />}
                        <span>{cat}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[11px] font-medium">
                          {count}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-[#5B21B6]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Bulk action bar when rows checked */}
        {selectedIds.length > 0 && (
          <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200/80 px-3 py-1.5 rounded-lg">
            <span className="text-xs font-semibold text-indigo-900">
              {selectedIds.length} selected
            </span>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={handleBulkRestore}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100/60 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Restore
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setConfirmState({ mode: 'bulk', count: selectedIds.length })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Delete forever
            </button>
          </div>
        )}
      </div>

      {/* Category quick chips (compact, only showing categories with items + All) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-3 no-scrollbar">
        {CATEGORIES.filter((c) => c === 'All' || (categoryCounts[c] || 0) > 0).map((cat) => {
          const count = cat === 'All' ? totalCount : categoryCounts[cat] || 0;
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#0B0B3B] text-white border-[#0B0B3B]'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {cat} ({count})
            </button>
          );
        })}
      </div>

      {/* Trash Table */}
      <div className="border-t border-gray-200 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="border-b border-gray-200 text-xs font-semibold text-gray-700 bg-white">
              <th className="py-3 px-3 w-10">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
              </th>
              <th className="py-3 px-3">Name</th>
              <th className="py-3 px-3 w-36">Type</th>
              <th className="py-3 px-3 w-44">Client</th>
              <th className="py-3 px-3 w-44">Location</th>
              <th className="py-3 px-3 w-52">
                <button
                  type="button"
                  onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
                  className="inline-flex items-center gap-1 hover:text-gray-900 cursor-pointer"
                >
                  <span>Deleted on</span>
                  {sortOrder === 'desc' ? (
                    <ArrowDown className="w-3.5 h-3.5 text-gray-500" />
                  ) : (
                    <ArrowUp className="w-3.5 h-3.5 text-gray-500" />
                  )}
                </button>
              </th>
              <th className="py-3 px-3 w-32 text-right pr-6">Deleted by</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100 text-sm">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-16 text-center text-gray-500 text-sm">
                  Loading deleted items...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-20 text-center">
                  <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                    <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center text-gray-400 mb-3">
                      <Trash2 className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-semibold text-gray-800">
                      {debouncedSearch || selectedCategory !== 'All'
                        ? 'No matching items in Trash'
                        : 'Trash is empty'}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      {debouncedSearch || selectedCategory !== 'All'
                        ? 'Try clearing your search or switching category filter.'
                        : 'Deleted patients, bills, appointments, notes, expenses, and staff records appear here for 30 days.'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const IconComp = getCategoryIcon(item.category);
                const checked = selectedIds.includes(item._id);
                const daysLeft = getDaysRemaining(item.expiresAt);
                const actorName = item.deletedBy?.name || 'Clinic Staff';
                const actorRole = item.deletedBy?.role ? ` (${item.deletedBy.role})` : '';
                const isRestoring = busyId === item._id;

                return (
                  <tr
                    key={item._id}
                    className={`group relative transition-colors ${
                      checked ? 'bg-indigo-50/50' : 'hover:bg-[#F3F2EF]'
                    }`}
                  >
                    <td className="py-3.5 px-3 align-middle">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectOne(item._id)}
                        className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    </td>

                    {/* Name + subtitle */}
                    <td className="py-3.5 px-3 align-middle">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-7 h-7 rounded-md bg-gray-100 border border-gray-200/70 flex items-center justify-center text-gray-500 shrink-0">
                          <IconComp className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-gray-900 truncate max-w-[260px]">
                            {item.title}
                          </div>
                          {item.subtitle && (
                            <div className="text-xs text-gray-500 truncate max-w-[260px] mt-0.5">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Type */}
                    <td className="py-3.5 px-3 align-middle text-gray-700 text-xs sm:text-sm">
                      {item.itemType}
                    </td>

                    {/* Client (Purple text like screenshot) */}
                    <td className="py-3.5 px-3 align-middle">
                      {item.clientName ? (
                        <span className="text-xs sm:text-sm font-medium text-[#6D28D9]">
                          {item.clientName}
                        </span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>

                    {/* Location */}
                    <td className="py-3.5 px-3 align-middle text-xs sm:text-sm text-gray-700">
                      {item.location}
                    </td>

                    {/* Deleted on */}
                    <td className="py-3.5 px-3 align-middle">
                      <div className="text-xs sm:text-sm text-gray-700 whitespace-nowrap">
                        {formatDeletedTimestamp(item.deletedAt)}
                      </div>
                      <div className="text-[11px] text-gray-400 mt-0.5">
                        {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
                      </div>
                    </td>

                    {/* Deleted by + Floating Hover Pill (Restore & Permanently Delete) */}
                    <td className="py-3.5 px-3 pr-6 align-middle text-right relative">
                      <div className="inline-flex items-center justify-end">
                        <div
                          title={`${actorName}${actorRole}`}
                          className="w-8 h-8 rounded-full bg-[#7C83CB] text-white text-xs font-semibold flex items-center justify-center shadow-xs select-none"
                        >
                          {getInitials(actorName)}
                        </div>
                      </div>

                      {/* Hover floating action pill matching screenshot 2 */}
                      <div className="hidden group-hover:flex focus-within:flex items-center gap-1 bg-white border border-gray-200/90 shadow-lg rounded-xl px-1.5 py-1 absolute right-3 top-1/2 -translate-y-1/2 z-20">
                        <button
                          type="button"
                          disabled={isRestoring}
                          onClick={() => handleRestoreSingle(item)}
                          className="group/btn relative w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                          aria-label="Restore"
                        >
                          <RotateCcw className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
                          <span className="pointer-events-none opacity-0 group-hover/btn:opacity-100 transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-[#0B0B3B] text-white text-[11px] font-medium whitespace-nowrap shadow-md">
                            Restore
                            <span className="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-x-4 border-x-transparent border-t-4 border-t-[#0B0B3B]" />
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={isRestoring}
                          onClick={() => setConfirmState({ mode: 'single', item })}
                          className="group/del relative w-8 h-8 rounded-lg hover:bg-red-50 text-[#DC2626] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                          aria-label="Delete permanently"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span className="pointer-events-none opacity-0 group-hover/del:opacity-100 transition-opacity absolute -top-9 right-0 px-2.5 py-1 rounded-md bg-[#0B0B3B] text-white text-[11px] font-medium whitespace-nowrap shadow-md">
                            Delete permanently
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Permanent Delete Confirmation Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-100 max-w-md w-full p-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-gray-900">
                  {confirmState.mode === 'empty'
                    ? 'Empty Trash permanently?'
                    : confirmState.mode === 'bulk'
                    ? `Delete ${confirmState.count} items permanently?`
                    : `Delete "${confirmState.item?.title}" permanently?`}
                </h3>
                <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">
                  This action cannot be undone. Permanently deleted items and any associated files will be removed everywhere and cannot be recovered.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 mt-6">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200/80 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] transition-colors cursor-pointer disabled:opacity-60"
              >
                {bulkBusy ? 'Deleting...' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TrashPanel;
