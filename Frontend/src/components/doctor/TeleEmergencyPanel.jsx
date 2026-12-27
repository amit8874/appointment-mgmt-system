import React, { useEffect, useState } from 'react';
import { PhoneCall, History, Phone, Clock, Stethoscope, ShieldAlert, X, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '../../context/AuthContext';
import { centralDoctorApi } from '../../services/api';
import { DoctorScreenHeader, DoctorEmptyState } from './OviaanDoctorUI';

const STORAGE_KEY = 'oviaan_teleemergency_history';

const TeleEmergencyPanel = ({ onBack }) => {
  const { user } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [selectedContact, setSelectedContact] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    centralDoctorApi
      .getAll()
      .then((res) => {
        const arr = Array.isArray(res) ? res : res?.doctors || [];
        setDoctors(arr);
        const withPhone = arr.find((d) => d.phone);
        if (withPhone?.phone) {
          setSelectedContact(withPhone.phone);
        }
      })
      .catch(() => {});
  }, []);

  const clinicPhone =
    user?.organization?.phone || user?.organizationId?.phone || '';

  const startEmergencyCall = (numberToCall, label) => {
    const cleanNum = (numberToCall || selectedContact || clinicPhone || '108').trim();
    const entry = {
      id: Date.now(),
      label: label || 'Emergency Medical Call',
      number: cleanNum,
      timestamp: new Date().toISOString(),
      initiatedBy: user?.name || 'Doctor',
    };
    const next = [entry, ...history].slice(0, 30);
    setHistory(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}

    window.location.href = `tel:${cleanNum}`;
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  };

  return (
    <div className="oviaan-doctor-surface min-h-full pb-24 md:pb-8 flex flex-col">
      <DoctorScreenHeader
        title="TeleEmergency"
        subtitle="Urgent clinical consultation & emergency dispatch"
        onBack={onBack}
        rightSlot={
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              showHistory
                ? 'bg-[#5120C8] text-white border-[#5120C8]'
                : 'bg-white text-[#1E1B4B] border-[#E9E3FF] hover:bg-[#EDE7FF]'
            }`}
            title="Call History"
          >
            <History size={18} />
          </button>
        }
      />

      <div className="max-w-xl w-full mx-auto px-4 pt-5 space-y-5">
        {!showHistory ? (
          <div className="oviaan-card p-6 sm:p-8 text-center space-y-5">
            {/* Illustration Badge */}
            <div className="relative w-32 h-32 mx-auto rounded-3xl bg-[#EDE7FF] flex items-center justify-center">
              <div className="w-20 h-20 rounded-2xl bg-white shadow-sm flex items-center justify-center text-[#5120C8]">
                <Stethoscope size={40} />
              </div>
              <div className="absolute -top-2 -right-2 w-10 h-10 rounded-xl bg-[#5120C8] text-white shadow-md flex items-center justify-center">
                <ShieldAlert size={20} />
              </div>
            </div>

            <div>
              <h2 className="text-xl font-bold text-[#1E1B4B]">Need Immediate Help?</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-sm mx-auto leading-relaxed">
                Start a TeleEmergency call for urgent medical assistance or connect immediately with an on-call clinic specialist.
              </p>
            </div>

            {/* Optional On-call Doctor / Number Selector */}
            <div className="text-left space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Select Emergency Line or On-Call Doctor
              </label>
              <select
                value={selectedContact}
                onChange={(e) => setSelectedContact(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F5FF] border border-[#E9E3FF] text-sm font-medium text-[#1E1B4B] outline-none focus:border-[#5120C8]"
              >
                {clinicPhone && (
                  <option value={clinicPhone}>Clinic Helpline ({clinicPhone})</option>
                )}
                {doctors
                  .filter((d) => d.phone)
                  .map((d) => (
                    <option key={d._id || d.id} value={d.phone}>
                      Dr. {d.name} ({d.phone})
                    </option>
                  ))}
                <option value="108">National Medical Emergency (108)</option>
                <option value="112">Emergency Helpline (112)</option>
              </select>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  startEmergencyCall(
                    selectedContact || clinicPhone || '108',
                    'TeleEmergency Call'
                  )
                }
                className="w-full py-3.5 px-5 oviaan-btn-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <PhoneCall size={18} />
                <span>Start Call</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHistory(true)}
                className="w-full py-3 px-5 rounded-xl border border-[#DFD5FF] bg-white hover:bg-[#EDE7FF]/60 text-[#1E1B4B] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <History size={17} className="text-[#5120C8]" />
                <span>Call History ({history.length})</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1E1B4B]">Recent Emergency Calls</h2>
              <div className="flex items-center gap-2">
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="text-xs font-semibold text-rose-600 flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  className="text-xs font-semibold text-[#5120C8] flex items-center gap-1 cursor-pointer"
                >
                  <X size={14} />
                  <span>Close</span>
                </button>
              </div>
            </div>

            {history.length === 0 ? (
              <DoctorEmptyState
                icon={PhoneCall}
                title="No emergency calls yet"
                description="Calls initiated from TeleEmergency will be recorded here for quick redial."
                actionLabel="Start Emergency Call"
                onAction={() => setShowHistory(false)}
              />
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="oviaan-card p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                      <Phone size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1E1B4B] truncate">
                        {item.label}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5">
                        <span>{item.number}</span>
                        <span>&bull;</span>
                        <Clock size={11} />
                        <span>{format(new Date(item.timestamp), 'dd/MM/yyyy, h:mm a')}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEmergencyCall(item.number, item.label)}
                    className="px-3 py-1.5 text-xs font-semibold oviaan-btn-lavender cursor-pointer shrink-0"
                  >
                    Redial
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default TeleEmergencyPanel;
