import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, X } from 'lucide-react';
import { dentistApi } from '../../services/api';
import { getDeterministicServiceColor } from '../../Component/Admin/Patient/dentalUtils';
import { formatDateToYMD } from '../../utils/dateUtils';

const APPOINTMENT_FILTER_LABELS = {
  upcoming_today: 'Today',
  upcoming_week: 'This week',
  upcoming_30d: 'Next 30 days',
  not_booked: 'Not booked',
  last_30d: 'Over 30 days ago',
  last_60d: 'Over 60 days ago',
  last_90d: 'Over 90 days ago',
};

const getLocalIsoDateOffset = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
};

const normalizeToIso = (raw) => {
  if (!raw || raw === 'No Visit') return null;
  const str = String(raw).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(str);
  if (isNaN(d.getTime())) return null;
  return formatDateToYMD(d);
};

/**
 * Checks whether a patient record matches the selected "+ Appointment" dropdown filter.
 */
export const patientMatchesAppointmentFilter = (patient, filterKey) => {
  if (!filterKey) return true;
  const today = getLocalIsoDateOffset(0);

  const upcomingDates = Array.isArray(patient?.upcomingAppointmentDates)
    ? patient.upcomingAppointmentDates
    : (() => {
        const nextIso = patient?.nextAppointmentDate || normalizeToIso(patient?.lastVisit);
        return nextIso && nextIso >= today ? [nextIso] : [];
      })();

  if (filterKey === 'upcoming_today') {
    return upcomingDates.some((d) => d === today);
  }
  if (filterKey === 'upcoming_week') {
    const weekEnd = getLocalIsoDateOffset(7);
    return upcomingDates.some((d) => d >= today && d <= weekEnd);
  }
  if (filterKey === 'upcoming_30d') {
    const end30 = getLocalIsoDateOffset(30);
    return upcomingDates.some((d) => d >= today && d <= end30);
  }
  if (filterKey === 'not_booked') {
    return upcomingDates.length === 0 && !patient?.nextAppointmentDate;
  }

  const lastVisitIso =
    patient?.lastCompletedVisitDate || normalizeToIso(patient?.lastVisit || patient?.date);
  if (!lastVisitIso) return false;

  if (filterKey === 'last_30d') {
    return lastVisitIso < getLocalIsoDateOffset(-30);
  }
  if (filterKey === 'last_60d') {
    return lastVisitIso < getLocalIsoDateOffset(-60);
  }
  if (filterKey === 'last_90d') {
    return lastVisitIso < getLocalIsoDateOffset(-90);
  }
  return true;
};

/**
 * Checks whether a patient record had `selectedService` performed.
 */
export const patientMatchesServiceFilter = (patient, selectedService) => {
  if (!selectedService) return true;
  const target = String(selectedService).trim().toLowerCase();
  if (!target) return true;

  const names = Array.isArray(patient?.performedServiceNames) ? patient.performedServiceNames : [];
  if (names.some((n) => String(n || '').trim().toLowerCase() === target)) {
    return true;
  }

  const colored = Array.isArray(patient?.performedServices) ? patient.performedServices : [];
  return colored.some((s) => String(s?.name || '').trim().toLowerCase() === target);
};

/**
 * Renders blank color-only pill tags for services performed on a patient.
 * Displays '-' if no colored service was performed. Hovering any pill reveals its service name.
 */
export const ServiceColorPillsCell = ({ services = [] }) => {
  const coloredServices = (Array.isArray(services) ? services : []).filter(
    (s) => s && s.color && String(s.color).trim()
  );

  if (coloredServices.length === 0) {
    return <span className="text-slate-400 text-xs font-medium">-</span>;
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 max-w-[170px]">
      {coloredServices.map((srv, idx) => (
        <span
          key={`${srv.name}_${idx}`}
          title={srv.name}
          aria-label={srv.name}
          className="group/pill relative inline-flex h-4 w-7 rounded-full border border-black/15 shadow-2xs transition-transform hover:scale-110 cursor-default shrink-0"
          style={{ backgroundColor: srv.color }}
        >
          <span className="pointer-events-none opacity-0 group-hover/pill:opacity-100 transition-opacity absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold whitespace-nowrap shadow-lg z-50">
            {srv.name}
          </span>
        </span>
      ))}
    </div>
  );
};

/**
 * Dropdown button placed immediately to the right of the "Dead" tab in Patient Directory.
 * Lists clinic services with their custom colors and filters the table on click.
 */
export const ServicesFilterDropdown = ({
  selectedService = '',
  onSelectService,
  variant = 'admin', // 'admin' | 'receptionist' | 'pill'
}) => {
  const [open, setOpen] = useState(false);
  const [services, setServices] = useState([]);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    let active = true;
    const loadServices = () => {
      dentistApi
        .getCustomProcedures()
        .then((res) => {
          if (active && Array.isArray(res)) {
            setServices(res);
          }
        })
        .catch(() => {});
    };
    const handleUpdated = (evt) => {
      if (active && Array.isArray(evt?.detail)) {
        setServices(evt.detail);
      } else {
        loadServices();
      }
    };
    loadServices();
    window.addEventListener('clinicServicesUpdated', handleUpdated);
    return () => {
      active = false;
      window.removeEventListener('clinicServicesUpdated', handleUpdated);
    };
  }, []);

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = 270;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    const top = Math.min(window.innerHeight - 280, rect.bottom + 6);
    setCoords({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    updatePos();
    const handleOutside = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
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

  const selectedObj = services.find(
    (s) => String(s.name || '').trim().toLowerCase() === String(selectedService || '').trim().toLowerCase()
  );

  const isSelected = Boolean(selectedService);
  const buttonClasses = isSelected
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-dashed border-[var(--theme-dir-border,#110A3B)] bg-[var(--theme-dir-tint,#EEF2FF)] dark:bg-slate-800 text-[var(--theme-dir-primary,#110A3B)] dark:text-blue-300 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer shadow-2xs'
    : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-dashed border-[var(--theme-dir-border,#110A3B)] dark:border-blue-400 bg-white dark:bg-gray-800 text-[var(--theme-dir-primary,#110A3B)] dark:text-gray-200 hover:bg-[var(--theme-dir-tint,#EEF2FF)]/60 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer shadow-2xs';

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) updatePos();
          setOpen((prev) => !prev);
        }}
        className={buttonClasses}
        title="View service colors and filter patients by performed service"
      >
        {selectedObj ? (
          <span
            className="w-4 h-4 rounded-full border border-black/15 shrink-0"
            style={{ backgroundColor: selectedObj.color || getDeterministicServiceColor(selectedObj.name) }}
          />
        ) : (
          <span className="w-4 h-4 rounded-full bg-[var(--theme-dir-primary,#110A3B)] text-white inline-flex items-center justify-center shrink-0">
            <Plus className="w-2.5 h-2.5 stroke-[3]" />
          </span>
        )}
        <span className="max-w-[140px] truncate">{selectedService || 'Services'}</span>
        {selectedService && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onSelectService('');
              setOpen(false);
            }}
            className="ml-0.5 p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/15"
            title="Clear service filter"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: '270px',
            }}
            className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-slate-200 dark:border-gray-700 py-1.5 z-[10050]"
          >
            <div className="px-3 py-1.5 border-b border-slate-100 dark:border-gray-700 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-gray-400">
                Services & Colors
              </span>
              {selectedService && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectService('');
                    setOpen(false);
                  }}
                  className="text-[11px] font-semibold text-[var(--theme-dir-primary,#110A3B)] dark:text-blue-300 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-50 dark:divide-gray-700/60">
              <button
                type="button"
                onClick={() => {
                  onSelectService('');
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs font-semibold hover:bg-slate-50 dark:hover:bg-gray-700/50 cursor-pointer ${
                  !selectedService ? 'text-[var(--theme-dir-primary,#110A3B)] bg-[var(--theme-dir-tint,#EEF2FF)] dark:text-blue-300 dark:bg-slate-700/60' : 'text-slate-700 dark:text-gray-200'
                }`}
              >
                <span>All Services</span>
                {!selectedService && <Check className="w-3.5 h-3.5" />}
              </button>

              {services.length === 0 ? (
                <p className="px-3 py-3 text-xs text-slate-400">No clinic services found.</p>
              ) : (
                services.map((srv, idx) => {
                  const isActive =
                    String(selectedService || '').trim().toLowerCase() ===
                    String(srv.name || '').trim().toLowerCase();
                  return (
                    <button
                      key={srv._id || `${srv.name}_${idx}`}
                      type="button"
                      onClick={() => {
                        onSelectService(isActive ? '' : srv.name);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-gray-700/50 cursor-pointer ${
                        isActive ? 'bg-[var(--theme-dir-tint,#EEF2FF)] text-[var(--theme-dir-primary,#110A3B)] dark:bg-slate-700/60 dark:text-blue-300 font-bold' : 'text-slate-700 dark:text-gray-200 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-4 h-4 rounded-[4px] border border-black/15 shrink-0 flex items-center justify-center"
                          style={{ backgroundColor: srv.color || getDeterministicServiceColor(srv.name) }}
                        />
                        <span className="truncate">{srv.name}</span>
                      </span>
                      {isActive && <Check className="w-3.5 h-3.5 shrink-0 text-blue-600" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

/**
 * "+ Appointment" dashed-pill dropdown matching the Upcoming / Not booked / Last visit filter layout.
 */
export const AppointmentFilterDropdown = ({
  selectedFilter = '',
  onSelectFilter,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = 220;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    const top = Math.min(window.innerHeight - 340, rect.bottom + 6);
    setCoords({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    updatePos();
    const handleOutside = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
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

  const activeLabel = selectedFilter ? APPOINTMENT_FILTER_LABELS[selectedFilter] || 'Appointment' : '';

  const buttonClasses = selectedFilter
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-dashed border-[var(--theme-dir-border,#110A3B)] bg-[var(--theme-dir-tint,#EEF2FF)] dark:bg-slate-800 text-[var(--theme-dir-primary,#110A3B)] dark:text-blue-300 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer shadow-2xs'
    : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-dashed border-[var(--theme-dir-border,#110A3B)] dark:border-blue-400 bg-white dark:bg-gray-800 text-[var(--theme-dir-primary,#110A3B)] dark:text-gray-200 hover:bg-[var(--theme-dir-tint,#EEF2FF)]/60 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer shadow-2xs';

  const renderItem = (key, label) => {
    const isActive = selectedFilter === key;
    return (
      <button
        key={key}
        type="button"
        onClick={() => {
          onSelectFilter(isActive ? '' : key);
          setOpen(false);
        }}
        className={`w-full flex items-center justify-between px-3.5 py-2 text-left text-xs sm:text-[13px] hover:bg-slate-50 dark:hover:bg-gray-700/50 cursor-pointer ${
          isActive
            ? 'text-[var(--theme-dir-primary,#110A3B)] font-semibold bg-[var(--theme-dir-tint,#EEF2FF)] dark:bg-slate-700/60 dark:text-blue-300'
            : 'text-slate-800 dark:text-gray-200 font-normal'
        }`}
      >
        <span>{label}</span>
        {isActive && <Check className="w-3.5 h-3.5 text-[var(--theme-dir-primary,#110A3B)] dark:text-blue-300" />}
      </button>
    );
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) updatePos();
          setOpen((prev) => !prev);
        }}
        className={buttonClasses}
        title="Filter patients by appointment or last visit"
      >
        <span className="w-4 h-4 rounded-full bg-[var(--theme-dir-primary,#110A3B)] text-white inline-flex items-center justify-center shrink-0">
          <Plus className="w-2.5 h-2.5 stroke-[3]" />
        </span>
        <span>{activeLabel ? `Appointment: ${activeLabel}` : 'Appointment'}</span>
        {selectedFilter && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onSelectFilter('');
              setOpen(false);
            }}
            className="ml-0.5 p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/15"
            title="Clear appointment filter"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: '220px',
            }}
            className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-slate-200 dark:border-gray-700 py-1.5 z-[10060] overflow-hidden"
          >
            <div>
              <p className="px-3.5 pt-1.5 pb-1 text-xs font-medium text-slate-500 dark:text-gray-400">
                Upcoming
              </p>
              {renderItem('upcoming_today', 'Today')}
              {renderItem('upcoming_week', 'This week')}
              {renderItem('upcoming_30d', 'Next 30 days')}
            </div>

            <div className="my-1 border-t border-slate-100 dark:border-gray-700">
              {renderItem('not_booked', 'Not booked')}
            </div>

            <div className="border-t border-slate-100 dark:border-gray-700 pt-1">
              <p className="px-3.5 pt-1.5 pb-1 text-xs font-medium text-slate-500 dark:text-gray-400">
                Last visit
              </p>
              {renderItem('last_30d', 'Over 30 days ago')}
              {renderItem('last_60d', 'Over 60 days ago')}
              {renderItem('last_90d', 'Over 90 days ago')}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
