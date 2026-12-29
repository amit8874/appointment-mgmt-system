import React, { useState, useEffect, useMemo } from 'react';
import { Stethoscope, Clock, X, Calendar } from 'lucide-react';
import { centralDoctorApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { addDaysLocalYMD, getLocalTodayYMD } from '../../utils/dateUtils';
import WeeklyScheduleEditor from './WeeklyScheduleEditor';
import {
  buildInitialWeeklySchedule,
  weeklyScheduleToLegacyFields,
  validateWeeklySchedule,
  resolveDayScheduleForDate,
  generateTimeSlotsFromShifts,
} from '../../utils/doctorScheduleUtils';

/**
 * Shared Doctor Schedule modal used across Admin & Receptionist views.
 * Supports:
 *  - "weekly": Recurring per-weekday timings (Mon-Sun)
 *  - "date": Single-date overrides (leaves / special date shifts)
 */
const DoctorScheduleModal = ({ doctor: initialDoctor, onClose, onDoctorUpdated }) => {
  const { user } = useAuth();
  const canManageOverrides = user?.role !== 'doctor';
  const [doctor, setDoctor] = useState(initialDoctor);
  const [modeTab, setModeTab] = useState(canManageOverrides ? 'weekly' : 'weekly');

  // Weekly default schedule state
  const [weeklySchedule, setWeeklySchedule] = useState(() => buildInitialWeeklySchedule(initialDoctor));
  const [slotDuration, setSlotDuration] = useState(initialDoctor?.slotDuration || 15);
  const [weeklyError, setWeeklyError] = useState('');

  // Date override state
  const [selectedDate, setSelectedDate] = useState(getLocalTodayYMD());
  const [isEditingShifts, setIsEditingShifts] = useState(false);
  const [tempWorkingHours, setTempWorkingHours] = useState([]);

  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    setDoctor(initialDoctor);
    setWeeklySchedule(buildInitialWeeklySchedule(initialDoctor));
    setSlotDuration(initialDoctor?.slotDuration || 15);
  }, [initialDoctor]);

  const dateRange = Array.from({ length: 14 }, (_, i) => addDaysLocalYMD(i));
  const currentOverride = doctor?.availabilityOverrides?.find((o) => o.date === selectedDate);
  const resolvedDay = useMemo(() => resolveDayScheduleForDate(doctor, selectedDate), [doctor, selectedDate]);
  const isActuallyAvailable = resolvedDay.isAvailable;
  const currentWorkingHours = useMemo(
    () => (resolvedDay.workingHours.length > 0 ? resolvedDay.workingHours : [{ start: '09:00', end: '13:00' }]),
    [resolvedDay]
  );

  useEffect(() => {
    setTempWorkingHours(currentWorkingHours);
    setIsEditingShifts(false);
  }, [selectedDate, currentOverride, currentWorkingHours]);

  const slots = generateTimeSlotsFromShifts(currentWorkingHours, doctor?.slotDuration || 30);

  const notifyParentDoctorChanged = (updatedDoctor) => {
    if (onDoctorUpdated && updatedDoctor) {
      onDoctorUpdated(updatedDoctor);
    }
    window.dispatchEvent(new CustomEvent('doctors-updated', { detail: { source: 'scheduleModal' } }));
  };

  const handleSaveWeeklySchedule = async () => {
    const validationErr = validateWeeklySchedule(weeklySchedule);
    if (validationErr) {
      setWeeklyError(validationErr);
      return;
    }
    setWeeklyError('');
    setIsSaving(true);
    setMessage(null);
    try {
      const legacy = weeklyScheduleToLegacyFields(weeklySchedule);
      const targetId = doctor?._id || doctor?.id;
      const updated = await centralDoctorApi.update(targetId, {
        weeklySchedule,
        availability: legacy.availability,
        workingHours: legacy.workingHours,
        slotDuration,
      });
      const mergedDoctor = {
        ...doctor,
        ...(updated || {}),
        weeklySchedule: updated?.weeklySchedule || weeklySchedule,
        availability: updated?.availability || legacy.availability,
        workingHours: updated?.workingHours || legacy.workingHours,
        slotDuration: updated?.slotDuration || slotDuration,
      };
      setDoctor(mergedDoctor);
      notifyParentDoctorChanged(mergedDoctor);
      setMessage({ type: 'success', text: 'Weekly day-wise schedule saved successfully.' });
    } catch (error) {
      console.error('Error updating weekly schedule:', error);
      setMessage({
        type: 'error',
        text: error?.response?.data?.message || 'Failed to update weekly schedule.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateOverride = async (updateData = {}) => {
    setIsSaving(true);
    setMessage(null);
    try {
      const newOverride = {
        date: selectedDate,
        isAvailable: Object.prototype.hasOwnProperty.call(updateData, 'isAvailable')
          ? updateData.isAvailable
          : isActuallyAvailable,
        workingHours: Object.prototype.hasOwnProperty.call(updateData, 'workingHours')
          ? updateData.workingHours
          : currentWorkingHours,
      };
      const targetId = doctor?.id || doctor?._id;
      const response = await centralDoctorApi.setAvailabilityOverride(targetId, newOverride);
      const updatedDoctor = { ...doctor, availabilityOverrides: response.availabilityOverrides };
      setDoctor(updatedDoctor);
      notifyParentDoctorChanged(updatedDoctor);
      setMessage({ type: 'success', text: `Schedule updated for ${selectedDate}` });
      setIsEditingShifts(false);
    } catch (error) {
      console.error('Error updating override:', error);
      setMessage({ type: 'error', text: 'Failed to update schedule' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveOverride = async () => {
    setIsSaving(true);
    setMessage(null);
    try {
      const targetId = doctor?.id || doctor?._id;
      const response = await centralDoctorApi.removeAvailabilityOverride(targetId, selectedDate);
      const updatedDoctor = { ...doctor, availabilityOverrides: response.availabilityOverrides };
      setDoctor(updatedDoctor);
      notifyParentDoctorChanged(updatedDoctor);
      setMessage({ type: 'success', text: `Reverted to weekly schedule for ${selectedDate}` });
    } catch (error) {
      console.error('Error removing override:', error);
      setMessage({ type: 'error', text: 'Failed to remove override' });
    } finally {
      setIsSaving(false);
    }
  };

  if (!doctor) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden transition-all">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 sm:p-6 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-cyan-500 flex-shrink-0 flex items-center justify-center">
              {doctor.photo ? (
                <img src={doctor.photo} alt={doctor.name} className="w-full h-full object-cover" />
              ) : (
                <div className="text-white">
                  <Stethoscope size={28} />
                </div>
              )}
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-gray-800">{doctor.name}</h2>
              <p className="text-xs sm:text-sm text-indigo-600 font-medium">{doctor.specialization}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-all cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Mode Switcher */}
        {canManageOverrides && (
          <div className="px-5 sm:px-6 pt-3 border-b border-gray-100 flex items-center gap-2 shrink-0 bg-gray-50/60">
            <button
              type="button"
              onClick={() => {
                setModeTab('weekly');
                setMessage(null);
              }}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                modeTab === 'weekly'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
              }`}
            >
              <Clock size={14} />
              Weekly Schedule (Mon-Sun)
            </button>
            <button
              type="button"
              onClick={() => {
                setModeTab('date');
                setMessage(null);
              }}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                modeTab === 'date'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
              }`}
            >
              <Calendar size={14} />
              Specific Date Override
            </button>
          </div>
        )}

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {message && (
            <div
              className={`p-3 rounded-lg text-xs font-bold text-center transition-opacity ${
                message.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
              }`}
            >
              {message.text}
            </div>
          )}

          {modeTab === 'weekly' ? (
            <div className="space-y-4">
              <WeeklyScheduleEditor
                weeklySchedule={weeklySchedule}
                onChange={(next) => {
                  setWeeklySchedule(next);
                  if (weeklyError) setWeeklyError('');
                }}
                slotDuration={slotDuration}
                onSlotDurationChange={setSlotDuration}
                error={weeklyError}
              />
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleSaveWeeklySchedule}
                  disabled={isSaving}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isSaving ? 'Saving...' : 'Save Weekly Schedule'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Date Selector */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-700 uppercase tracking-widest">Select Date</h3>
                  {currentOverride && (
                    <span className="px-2 py-0.5 bg-amber-50 text-amber-600 text-[10px] font-bold rounded border border-amber-100 uppercase">
                      Custom Schedule Applied
                    </span>
                  )}
                </div>
                <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                  {dateRange.map((date) => {
                    const d = new Date(`${date}T00:00:00`);
                    const isSelected = selectedDate === date;
                    const hasOverride = doctor?.availabilityOverrides?.find((o) => o.date === date);
                    return (
                      <button
                        type="button"
                        key={date}
                        onClick={() => setSelectedDate(date)}
                        className={`flex-shrink-0 w-16 py-3 rounded-xl border flex flex-col items-center transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg'
                            : 'bg-white border-gray-100 text-gray-500 hover:border-indigo-200'
                        } ${hasOverride && !isSelected ? 'border-amber-200 bg-amber-50/30' : ''}`}
                      >
                        <span
                          className={`text-[10px] font-bold uppercase ${
                            isSelected ? 'text-indigo-100' : 'text-gray-400'
                          }`}
                        >
                          {d.toLocaleDateString('en-US', { weekday: 'short' })}
                        </span>
                        <span className="text-lg font-bold">{d.getDate()}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Status & Actions */}
              <div className="bg-gray-50 rounded-2xl p-5 border border-gray-100 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <h4 className="text-gray-800 font-bold">
                      {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </h4>
                    <p className="text-xs text-gray-400 font-medium">
                      {isActuallyAvailable ? 'Available for appointments' : 'Doctor is currently unavailable'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {currentOverride && (
                      <button
                        type="button"
                        onClick={handleRemoveOverride}
                        disabled={isSaving}
                        className="px-3 py-1.5 text-xs font-bold text-gray-500 hover:text-red-500 transition-colors cursor-pointer"
                      >
                        Reset to Default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleUpdateOverride({ isAvailable: !isActuallyAvailable })}
                      disabled={isSaving}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer ${
                        isActuallyAvailable
                          ? 'bg-red-50 text-red-600 border border-red-100 hover:bg-red-100'
                          : 'bg-green-50 text-green-600 border border-green-100 hover:bg-green-100'
                      }`}
                    >
                      {isSaving ? 'Saving...' : isActuallyAvailable ? 'Mark as Unavailable' : 'Make Available'}
                    </button>
                  </div>
                </div>

                {/* Slots Display & Editing */}
                {isActuallyAvailable && (
                  <div className="space-y-4 pt-2">
                    <div className="flex items-center justify-between">
                      <h5 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-2">
                        <Clock size={12} />
                        Expected Time Slots
                      </h5>
                      {!isEditingShifts ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingShifts(true)}
                          className="text-[10px] font-bold text-indigo-600 uppercase border-b border-indigo-200 hover:border-indigo-600 transition-all cursor-pointer"
                        >
                          Edit Shifts for this day
                        </button>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setIsEditingShifts(false)}
                            className="text-[10px] font-bold text-gray-400 uppercase cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateOverride({ workingHours: tempWorkingHours, isAvailable: true })}
                            disabled={isSaving}
                            className="text-[10px] font-bold text-indigo-600 uppercase cursor-pointer"
                          >
                            {isSaving ? 'Saving...' : 'Save Shifts'}
                          </button>
                        </div>
                      )}
                    </div>

                    {isEditingShifts ? (
                      <div className="space-y-3 bg-white p-4 rounded-xl border border-gray-100">
                        {tempWorkingHours.map((shift, idx) => (
                          <div key={idx} className="flex items-center gap-3">
                            <div className="flex-1">
                              <input
                                type="time"
                                value={shift.start}
                                onChange={(e) => {
                                  const newHours = [...tempWorkingHours];
                                  newHours[idx] = { ...newHours[idx], start: e.target.value };
                                  setTempWorkingHours(newHours);
                                }}
                                className="w-full p-2 bg-gray-50 border border-gray-100 rounded text-xs font-bold"
                              />
                            </div>
                            <span className="text-gray-300 text-xs">to</span>
                            <div className="flex-1">
                              <input
                                type="time"
                                value={shift.end}
                                onChange={(e) => {
                                  const newHours = [...tempWorkingHours];
                                  newHours[idx] = { ...newHours[idx], end: e.target.value };
                                  setTempWorkingHours(newHours);
                                }}
                                className="w-full p-2 bg-gray-50 border border-gray-100 rounded text-xs font-bold"
                              />
                            </div>
                            {tempWorkingHours.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setTempWorkingHours(tempWorkingHours.filter((_, i) => i !== idx))}
                                className="p-1.5 text-gray-300 hover:text-red-500 transition-colors cursor-pointer"
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => setTempWorkingHours([...tempWorkingHours, { start: '09:00', end: '13:00' }])}
                          className="w-full py-2 border border-dashed border-gray-200 rounded-lg text-[10px] font-bold text-gray-400 uppercase hover:border-indigo-200 hover:text-indigo-600 transition-all cursor-pointer"
                        >
                          + Add Shift
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                        {slots.length > 0 ? (
                          slots.map((slot, idx) => (
                            <div
                              key={idx}
                              className="p-2 bg-white border border-gray-100 rounded-lg text-center text-[11px] font-bold text-gray-600 shadow-sm"
                            >
                              {slot}
                            </div>
                          ))
                        ) : (
                          <p className="col-span-full text-center text-gray-400 py-4 italic text-xs">
                            No time slots configured
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DoctorScheduleModal;
