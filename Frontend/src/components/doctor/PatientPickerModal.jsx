import React, { useEffect, useMemo, useState } from 'react';
import { X, Search, ChevronRight, Users, Loader2 } from 'lucide-react';
import api from '../../services/api';
import OviaanSourceBadge from '../common/OviaanSourceBadge';

/**
 * Reusable Patient Picker modal for Doctor Home Quick Actions and Billing Create Bill.
 * Supports preloaded patients plus live backend search so every registered patient is reachable.
 */
const PatientPickerModal = ({
  isOpen,
  onClose,
  onSelectPatient,
  initialPatients = [],
  title = 'Select Patient',
  subtitle = 'Choose a patient to continue',
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [patients, setPatients] = useState(initialPatients || []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    if (initialPatients?.length) {
      setPatients(initialPatients);
    } else {
      setLoading(true);
      api
        .get('/patients?limit=50')
        .then((res) => {
          const list = Array.isArray(res.data) ? res.data : res.data?.patients || [];
          setPatients(list);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const q = searchQuery.trim();
    if (!q) {
      if (initialPatients?.length) setPatients(initialPatients);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        const res = await api.get(`/patients?limit=30&search=${encodeURIComponent(q)}`);
        const list = Array.isArray(res.data) ? res.data : res.data?.patients || [];
        setPatients(list);
      } catch {
        // Keep local filter fallback silently
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [searchQuery, isOpen]);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = Array.isArray(patients) ? patients : [];
    if (!q) return list.slice(0, 30);
    return list
      .filter((p) => {
        const name = (p.fullName || p.name || `${p.firstName || ''} ${p.lastName || ''}`).toLowerCase();
        const pid = String(p.patientId || p.id || '').toLowerCase();
        const phone = String(p.phone || p.mobile || p.contactNumber || '').toLowerCase();
        return name.includes(q) || pid.includes(q) || phone.includes(q);
      })
      .slice(0, 30);
  }, [patients, searchQuery]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 max-h-[85vh] flex flex-col shadow-2xl border border-[#E9E3FF]">
        <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mb-3 sm:hidden" />
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-base font-bold text-[#1E1B4B]">{title}</h3>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-[#F7F5FF] text-slate-500 hover:text-[#5120C8] cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative mb-3">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by patient name, ID, or phone..."
            className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl outline-none focus:border-[#5120C8] text-[#1E1B4B]"
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 min-h-[220px]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-2">
              <Loader2 size={22} className="animate-spin text-[#5120C8]" />
              <span className="text-xs font-medium">Searching patients...</span>
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500 flex flex-col items-center gap-2">
              <Users size={26} className="text-[#5120C8]/40" />
              <span>No matching patients found.</span>
            </div>
          ) : (
            filteredPatients.map((p) => {
              const fullName =
                p.fullName ||
                p.name ||
                `${p.firstName || ''} ${p.lastName || ''}`.trim() ||
                'Patient';
              const phone = p.phone || p.mobile || p.contactNumber || '';
              return (
                <button
                  key={p._id || p.patientId}
                  type="button"
                  onClick={() => onSelectPatient(p)}
                  className="w-full p-3 rounded-2xl border border-[#ECE7FF] hover:bg-[#F7F5FF] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#EDE7FF] text-[#5120C8] font-bold text-xs flex items-center justify-center shrink-0">
                      {fullName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1E1B4B] truncate flex items-center gap-1.5">
                        <OviaanSourceBadge record={p} size="xs" />
                        <span className="truncate">{fullName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        P. ID: {p.patientId || 'N/A'} {phone ? `• ${phone}` : ''}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-[#5120C8] shrink-0" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default PatientPickerModal;
