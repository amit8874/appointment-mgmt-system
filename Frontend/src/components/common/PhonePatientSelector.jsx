import React from 'react';
import { UserPlus, Check, Users } from 'lucide-react';
import { extractCleanNameAndDesignation } from '../../utils/patientNameUtils';
import OviaanSourceBadge from './OviaanSourceBadge';

/**
 * Displays existing patients registered on a shared mobile number and lets
 * staff either switch between them or register a new patient on that same number.
 */
const PhonePatientSelector = ({
  existingPatients = [],
  selectedExistingId = null,
  onSelectPatient,
  onRegisterNewPatient,
  onDismiss,
  variant = 'desktop',
}) => {
  if (!Array.isArray(existingPatients) || existingPatients.length === 0) {
    return null;
  }

  const isMultiple = existingPatients.length > 1;
  const needsSelection = isMultiple && !selectedExistingId;

  if (variant === 'mobile') {
    return (
      <div
        className={`rounded-2xl p-3 space-y-2 border ${
          needsSelection
            ? 'bg-amber-50/90 border-amber-300'
            : 'bg-[#EDE7FF]/70 border-[#DFD5FF]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[11px] font-bold flex items-center gap-1.5 ${
              needsSelection ? 'text-amber-900' : 'text-[#5120C8]'
            }`}
          >
            <Users size={13} />
            {needsSelection
              ? `${existingPatients.length} patients share this number — select which patient:`
              : isMultiple
              ? 'Patients on this number (tap to switch):'
              : 'Existing patient on this number:'}
          </span>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="text-xs text-slate-500 cursor-pointer px-1"
              title="Dismiss"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {existingPatients.map((p) => {
            const { cleanFullName, designation } = extractCleanNameAndDesignation(p);
            const pKey = p.patientId || p._id;
            const isCurrent = Boolean(selectedExistingId) && selectedExistingId === pKey;
            return (
              <button
                key={p._id || pKey}
                type="button"
                onClick={() => onSelectPatient?.(p, 'manual')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer flex items-center gap-1 transition-all ${
                  isCurrent
                    ? 'bg-[#5120C8] text-white border-[#5120C8] shadow-xs'
                    : 'bg-white text-[#1E1B4B] border-[#DFD5FF]'
                }`}
              >
                {isCurrent && <Check size={11} />}
                <OviaanSourceBadge record={p} size="xs" />
                <span>
                  {designation} {cleanFullName}
                  {p.patientId ? ` (${p.patientId})` : ''}
                  {p.age ? ` • ${p.age}Y` : ''}
                </span>
              </button>
            );
          })}

          {onRegisterNewPatient && (
            <button
              type="button"
              onClick={onRegisterNewPatient}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer flex items-center gap-1 transition-all ${
                !selectedExistingId
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <UserPlus size={11} />
              <span>{!selectedExistingId ? 'New Patient Selected' : '+ New Patient (Same No.)'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-200 border ${
        needsSelection
          ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700'
          : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`text-xs font-bold flex items-center gap-1.5 ${
            needsSelection
              ? 'text-amber-900 dark:text-amber-200'
              : 'text-blue-900 dark:text-blue-200'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          {needsSelection
            ? `${existingPatients.length} patients found on this number — choose which patient:`
            : isMultiple
            ? 'Patients on this number (click to select):'
            : 'Patient already registered on this number:'}
        </span>

        <div className="flex flex-wrap gap-1.5">
          {existingPatients.map((p) => {
            const pKey = p.patientId || p._id;
            const isCurrent = Boolean(selectedExistingId) && selectedExistingId === pKey;
            const { cleanFullName, designation } = extractCleanNameAndDesignation(p);
            return (
              <button
                key={p._id || pKey}
                type="button"
                onClick={() => onSelectPatient?.(p, 'manual')}
                className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  isCurrent
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 border-blue-200 dark:border-gray-600 hover:bg-blue-100/70'
                }`}
              >
                {isCurrent && <Check className="w-3 h-3" />}
                <OviaanSourceBadge record={p} size="xs" />
                <span>
                  {designation} {cleanFullName}
                  {p.patientId ? ` (${p.patientId})` : ''}
                  {p.age ? ` • ${p.age}Y` : ''}
                </span>
              </button>
            );
          })}

          {onRegisterNewPatient && (
            <button
              type="button"
              onClick={onRegisterNewPatient}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                !selectedExistingId
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <UserPlus className="w-3 h-3" />
              <span>
                {!selectedExistingId
                  ? 'Registering New Patient (Same No.)'
                  : '+ Register New Patient (Same No.)'}
              </span>
            </button>
          )}
        </div>
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xs font-bold px-2 py-1 cursor-pointer"
          title="Dismiss"
        >
          ✕
        </button>
      )}
    </div>
  );
};

export default PhonePatientSelector;
