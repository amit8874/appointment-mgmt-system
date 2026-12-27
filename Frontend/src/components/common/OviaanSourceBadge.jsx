import React from 'react';

/**
 * Determines whether a patient or appointment record originated from / booked via the Oviaan public portal.
 */
export const isOviaanSource = (record) => {
  if (!record || typeof record !== 'object') return false;
  return Boolean(
    record.isOviaanBooked ||
      record.isOviaanPatient ||
      record.bookingSource === 'public_website' ||
      record.patientDetails?.isOviaanBooked ||
      record.patientId?.isOviaanBooked ||
      record.patientId?.bookingSource === 'public_website' ||
      record.resource?.isOviaanBooked ||
      record.resource?.bookingSource === 'public_website' ||
      record.resource?.rawApp?.isOviaanBooked ||
      record.resource?.rawApp?.bookingSource === 'public_website'
  );
};

/**
 * Displays a simple dark "O" character badge in front of a patient's name
 * to indicate the patient or appointment came from Oviaan.
 */
const OviaanSourceBadge = ({ record, show, className = '', size = 'sm' }) => {
  const visible = show !== undefined ? Boolean(show) : isOviaanSource(record);
  if (!visible) return null;

  const sizeClasses =
    size === 'xs'
      ? 'w-4 h-4 text-[10px]'
      : size === 'lg'
      ? 'w-6 h-6 text-xs'
      : 'w-[18px] h-[18px] text-[11px]';

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 rounded-full bg-slate-900 dark:bg-slate-950 text-white font-black leading-none select-none shadow-2xs ring-1 ring-slate-900/15 dark:ring-white/25 ${sizeClasses} ${className}`}
      title="Booked online via Oviaan"
      aria-label="Oviaan patient"
    >
      O
    </span>
  );
};

export default OviaanSourceBadge;
