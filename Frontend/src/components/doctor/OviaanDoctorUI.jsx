import React from 'react';
import { ArrowLeft } from 'lucide-react';

/**
 * Consistent mobile/desktop top header bar for redesigned doctor screens.
 */
export const DoctorScreenHeader = ({
  title,
  subtitle,
  onBack,
  onMenu,
  leftSlot,
  rightSlot,
  className = '',
}) => (
  <header
    className={`sticky top-0 z-20 bg-[#F7F5FF]/95 backdrop-blur-md border-b border-[#E9E3FF] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-3 ${className}`}
  >
    <div className="flex items-center gap-3 min-w-0">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="w-9 h-9 rounded-xl bg-white border border-[#E9E3FF] text-[#1E1B4B] flex items-center justify-center shadow-2xs hover:bg-[#EDE7FF] hover:text-[#5120C8] transition-colors shrink-0 cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft size={18} />
        </button>
      )}
      {!onBack && onMenu && (
        <button
          type="button"
          onClick={onMenu}
          className="md:hidden w-9 h-9 rounded-xl bg-white border border-[#E9E3FF] text-[#1E1B4B] flex items-center justify-center shadow-2xs hover:bg-[#EDE7FF] hover:text-[#5120C8] transition-colors shrink-0 cursor-pointer"
          aria-label="Menu"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      )}
      {leftSlot}
      <div className="min-w-0">
        <h1 className="text-lg sm:text-xl font-bold text-[#1E1B4B] tracking-tight truncate">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[11px] font-medium text-slate-500 truncate">{subtitle}</p>
        )}
      </div>
    </div>
    {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
  </header>
);

/**
 * Consistent status pill badge across Appointments, Patients, Billing, and Queue.
 */
export const DoctorStatusBadge = ({ status = '', labelOverride }) => {
  const s = (status || '').toLowerCase();
  let tone = 'bg-[#EDE7FF] text-[#5120C8] border-[#DDD2FF]';
  let defaultLabel = status || 'Upcoming';

  if (['completed', 'checkout', 'paid', 'active', 'confirmed'].includes(s)) {
    tone = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (s === 'checkout') defaultLabel = 'Completed';
  } else if (['in-progress', 'with-doctor', 'in consultation', 'in room'].includes(s)) {
    tone = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (s === 'in-progress' || s === 'with-doctor') defaultLabel = 'In Consultation';
  } else if (['arrived', 'waiting', 'pending'].includes(s)) {
    tone = 'bg-amber-50 text-amber-700 border-amber-200';
    if (s === 'arrived') defaultLabel = 'Waiting';
  } else if (['cancelled', 'missed', 'expired', 'unpaid', 'failed'].includes(s)) {
    tone = 'bg-rose-50 text-rose-700 border-rose-200';
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${tone}`}
    >
      {labelOverride || defaultLabel}
    </span>
  );
};

/**
 * Soft tinted KPI summary tile matching the reference Overview and Billing grids.
 */
export const DoctorStatTile = ({
  icon: Icon,
  label,
  value,
  subtext,
  tone = 'lavender',
  onClick,
}) => {
  const tones = {
    lavender: {
      card: 'bg-[#EDE7FF]/70 border-[#DFD5FF]',
      iconBox: 'bg-white text-[#5120C8]',
      value: 'text-[#1E1B4B]',
    },
    blue: {
      card: 'bg-[#EEF4FF] border-[#DCE7FF]',
      iconBox: 'bg-white text-[#2563EB]',
      value: 'text-[#1E1B4B]',
    },
    green: {
      card: 'bg-[#E9F9F0] border-[#D0F1DF]',
      iconBox: 'bg-white text-[#059669]',
      value: 'text-[#1E1B4B]',
    },
    amber: {
      card: 'bg-[#FFF5E8] border-[#FCE6C8]',
      iconBox: 'bg-white text-[#D97706]',
      value: 'text-[#1E1B4B]',
    },
    rose: {
      card: 'bg-[#FFF0F3] border-[#FFD9E2]',
      iconBox: 'bg-white text-[#E11D48]',
      value: 'text-[#1E1B4B]',
    },
  };

  const t = tones[tone] || tones.lavender;

  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border p-3.5 transition-all ${t.card} ${
        onClick ? 'cursor-pointer hover:shadow-sm active:scale-[0.98]' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div
          className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-2xs ${t.iconBox}`}
        >
          {Icon && <Icon size={16} />}
        </div>
        {subtext && (
          <span className="text-[10px] font-semibold text-emerald-700 bg-white/80 px-1.5 py-0.5 rounded-full">
            {subtext}
          </span>
        )}
      </div>
      <div className={`text-lg sm:text-xl font-bold leading-tight truncate ${t.value}`}>
        {value}
      </div>
      <div className="text-[11px] font-medium text-slate-600 truncate mt-0.5">{label}</div>
    </div>
  );
};

/**
 * Clean empty state component for any doctor list or report section.
 */
export const DoctorEmptyState = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="oviaan-card p-8 text-center flex flex-col items-center justify-center">
    <div className="w-14 h-14 rounded-2xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center mb-3">
      {Icon && <Icon size={26} />}
    </div>
    <h3 className="text-sm font-bold text-[#1E1B4B]">{title}</h3>
    {description && (
      <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">{description}</p>
    )}
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 px-4 py-2 text-xs font-semibold oviaan-btn-primary cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
