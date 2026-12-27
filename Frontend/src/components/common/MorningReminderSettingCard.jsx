import React, { useState, useEffect } from 'react';
import { BellOff, BellRing, Lock, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import { whatsappCreditsApi } from '../../services/api';

const MORNING_REMINDER_UPDATED_EVENT = 'oviaan:morning-reminder-updated';

/**
 * Reusable Admin-only Active/Deactive toggle card for the automatic 8:30 AM
 * future-appointment patient WhatsApp reminder. Disabled (`false`) by default.
 */
const MorningReminderSettingCard = ({ enabled, onChange }) => {
  const { user, updateUser } = useAuth();
  const isAdmin = ['admin', 'orgadmin', 'superadmin'].includes(
    String(user?.role || '').toLowerCase().trim()
  );

  const [localEnabled, setLocalEnabled] = useState(enabled === true);
  const [fetching, setFetching] = useState(enabled === undefined);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (typeof enabled === 'boolean') {
      setLocalEnabled(enabled === true);
      setFetching(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (typeof enabled === 'boolean') return undefined;
    let active = true;
    const loadSetting = async () => {
      try {
        setFetching(true);
        const res = await whatsappCreditsApi.getBalance();
        if (active && res?.success) {
          setLocalEnabled(res.data?.morningAppointmentReminderEnabled === true);
        }
      } catch (err) {
        console.error('Failed to load morning reminder setting:', err);
      } finally {
        if (active) setFetching(false);
      }
    };
    loadSetting();
    return () => {
      active = false;
    };
  }, [enabled]);

  useEffect(() => {
    const handleSync = (event) => {
      if (typeof event?.detail?.enabled === 'boolean') {
        const next = event.detail.enabled === true;
        setLocalEnabled(next);
        onChange?.(next);
      }
    };
    window.addEventListener(MORNING_REMINDER_UPDATED_EVENT, handleSync);
    return () => window.removeEventListener(MORNING_REMINDER_UPDATED_EVENT, handleSync);
  }, [onChange]);

  const isEnabled = localEnabled === true;

  const handleToggle = async () => {
    if (!isAdmin || saving || fetching) return;
    const nextValue = !isEnabled;
    try {
      setSaving(true);
      const res = await whatsappCreditsApi.updateMorningReminderSetting(nextValue);
      const confirmedValue = res?.data?.morningAppointmentReminderEnabled === true;

      setLocalEnabled(confirmedValue);
      onChange?.(confirmedValue);

      if (user) {
        const nextOrgFields = {};
        if (user.organization && typeof user.organization === 'object') {
          nextOrgFields.organization = {
            ...user.organization,
            settings: {
              ...(user.organization.settings || {}),
              morningAppointmentReminderEnabled: confirmedValue,
            },
          };
        }
        if (user.organizationId && typeof user.organizationId === 'object') {
          nextOrgFields.organizationId = {
            ...user.organizationId,
            settings: {
              ...(user.organizationId.settings || {}),
              morningAppointmentReminderEnabled: confirmedValue,
            },
          };
        }
        if (Object.keys(nextOrgFields).length > 0) {
          updateUser(nextOrgFields);
        }
      }

      window.dispatchEvent(
        new CustomEvent(MORNING_REMINDER_UPDATED_EVENT, {
          detail: { enabled: confirmedValue },
        })
      );

      toast.success(
        confirmedValue
          ? 'Automatic 8:30 AM patient reminders Activated.'
          : 'Automatic 8:30 AM patient reminders Deactivated.'
      );
    } catch (error) {
      console.error('Failed to update morning reminder setting:', error);
      toast.error(
        error?.response?.data?.message || 'Failed to update automatic reminder setting'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-gray-700 p-5 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              isEnabled
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
                : 'bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-slate-300'
            }`}
          >
            {isEnabled ? <BellRing size={20} /> : <BellOff size={20} />}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Automatic 8:30 AM Appointment Reminder
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                  isEnabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700/50'
                    : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-gray-700 dark:text-slate-300 dark:border-gray-600'
                }`}
              >
                {fetching ? 'Loading...' : isEnabled ? 'Active' : 'Deactive (Default)'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl">
              {isEnabled
                ? 'Patients booked for a future date will automatically receive a WhatsApp reminder at 8:30 AM on their appointment day.'
                : 'Disabled by default. No automatic 8:30 AM WhatsApp message will be sent to patients on their upcoming appointment date unless an Admin enables this.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
          {isAdmin ? (
            <button
              type="button"
              role="switch"
              aria-checked={isEnabled}
              aria-label="Toggle automatic 8:30 AM appointment reminder"
              onClick={handleToggle}
              disabled={saving || fetching}
              className={`inline-flex items-center gap-3 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                isEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-700/50 dark:text-emerald-300'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-gray-700/60 dark:border-gray-600 dark:text-slate-200'
              }`}
            >
              {saving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    isEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-gray-600'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                      isEnabled ? 'translate-x-[18px]' : 'translate-x-1'
                    }`}
                  />
                </span>
              )}
              <span>{saving ? 'Updating...' : isEnabled ? 'Active' : 'Deactive'}</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-gray-700 text-slate-500 dark:text-slate-300 text-xs font-semibold border border-slate-200 dark:border-gray-600">
              <Lock size={13} />
              <span>Admin Only</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MorningReminderSettingCard;
