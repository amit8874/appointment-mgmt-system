import React, { useState } from 'react';
import {
  User,
  Phone,
  Mail,
  Shield,
  Plus,
  Edit2,
  MapPin,
  X,
  Check,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { patientApi } from '../../../services/api';
import { formatDateDMY } from '../../../utils/billingCalculations';
import { resolveDisplayPatientNames } from '../../../utils/patientNameUtils';
import OviaanSourceBadge from '../../../components/common/OviaanSourceBadge';

const BigField = ({ label, value, badge, valueClassName = '' }) => {
  const display =
    value !== undefined && value !== null && String(value).trim() !== ''
      ? String(value).trim()
      : '—';

  return (
    <div className="min-w-0">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
        {label}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className={`text-base sm:text-lg font-extrabold text-slate-900 break-words leading-snug ${valueClassName}`}
        >
          {display}
        </span>
        {badge}
      </div>
    </div>
  );
};

const CardHeader = ({
  icon: Icon,
  title,
  iconBg,
  iconColor,
  onNewField,
  onEdit,
}) => (
  <div className="flex items-center justify-between gap-2 mb-5 pb-3 border-b border-slate-100">
    <div className="flex items-center gap-2.5 min-w-0">
      <div className={`w-9 h-9 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center shrink-0 shadow-2xs`}>
        <Icon size={18} strokeWidth={2.3} />
      </div>
      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
        {title}
      </h3>
    </div>

    <div className="flex items-center gap-3 shrink-0">
      <button
        type="button"
        onClick={onNewField}
        className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-violet-700 hover:text-violet-900 px-2 py-1 rounded-lg hover:bg-violet-50 transition-colors cursor-pointer"
      >
        <Plus size={14} strokeWidth={2.5} />
        <span>New field</span>
      </button>
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
      >
        <Edit2 size={13} />
        <span>Edit</span>
      </button>
    </div>
  </div>
);

const CustomFieldsList = ({ fields = [], section, onRemove }) => {
  const sectionFields = fields
    .map((f, idx) => ({ ...f, _idx: idx }))
    .filter((f) => f.section === section);

  if (sectionFields.length === 0) return null;

  return (
    <div className="mt-4 pt-4 border-t border-dashed border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {sectionFields.map((f) => (
        <div key={`${f.label}-${f._idx}`} className="min-w-0 group relative">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-500">
              {f.label}
            </span>
            <button
              type="button"
              onClick={() => onRemove(f._idx)}
              className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition-opacity cursor-pointer"
              title="Remove custom field"
            >
              <X size={13} />
            </button>
          </div>
          <div className="text-base sm:text-lg font-extrabold text-slate-900 break-words mt-0.5">
            {f.value || '—'}
          </div>
        </div>
      ))}
    </div>
  );
};

const TabPersonalInfo = ({ data, appointments = [], onEdit, onPatientUpdated }) => {
  const [newFieldSection, setNewFieldSection] = useState(null); // 'name' | 'about' | 'contact' | 'emergency' | null
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldValue, setNewFieldValue] = useState('');

  const [addingPhone, setAddingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');

  const [addingEmail, setAddingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState('');

  const [saving, setSaving] = useState(false);

  const customFields = Array.isArray(data?.customPersonalFields)
    ? data.customPersonalFields
    : [];

  const firstSeenRaw =
    data?.dateFirstSeen ||
    data?.appointmentDate ||
    data?.lastVisit ||
    (appointments && appointments[0]?.date) ||
    '';

  const formattedAddress =
    [data?.address, data?.city, data?.state, data?.zip].filter(Boolean).join(', ') || '—';

  const primaryPhone = data?.contactNumber || data?.mobile || '';
  const altPhone = data?.alternateMobile || data?.alternatePhone || '';
  const primaryEmail = data?.email || '';
  const altEmail = data?.alternateEmail || '';
  const cleanNames = resolveDisplayPatientNames(data);

  const persistUpdate = async (payload, successMsg) => {
    if (!data?._id) return;
    setSaving(true);
    try {
      const updated = await patientApi.update(data._id, payload);
      toast.success(successMsg);
      if (onPatientUpdated) {
        onPatientUpdated(updated || payload);
      }
      return true;
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save changes.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustomField = async (e) => {
    e.preventDefault();
    const label = newFieldLabel.trim();
    const value = newFieldValue.trim();
    if (!label) {
      toast.warning('Please enter a field name.');
      return;
    }
    const nextFields = [
      ...customFields,
      { section: newFieldSection, label, value: value || '—' },
    ];
    const ok = await persistUpdate(
      { customPersonalFields: nextFields },
      `Added "${label}" field!`
    );
    if (ok) {
      setNewFieldSection(null);
      setNewFieldLabel('');
      setNewFieldValue('');
    }
  };

  const handleRemoveCustomField = async (idxToRemove) => {
    const nextFields = customFields.filter((_, idx) => idx !== idxToRemove);
    await persistUpdate({ customPersonalFields: nextFields }, 'Custom field removed.');
  };

  const handleSavePhone = async (e) => {
    e.preventDefault();
    const clean = phoneInput.trim();
    if (!clean) {
      toast.warning('Please enter a phone number.');
      return;
    }
    const payload = primaryPhone
      ? { alternateMobile: clean }
      : { mobile: clean, contactNumber: clean };
    const ok = await persistUpdate(payload, 'Phone number saved!');
    if (ok) {
      setAddingPhone(false);
      setPhoneInput('');
    }
  };

  const handleSaveEmail = async (e) => {
    e.preventDefault();
    const clean = emailInput.trim().toLowerCase();
    if (!clean) {
      toast.warning('Please enter an email address.');
      return;
    }
    const payload = primaryEmail ? { alternateEmail: clean } : { email: clean };
    const ok = await persistUpdate(payload, 'Email address saved!');
    if (ok) {
      setAddingEmail(false);
      setEmailInput('');
    }
  };

  const genderBadge = data?.gender ? (
    <span
      className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
        data.gender === 'Male'
          ? 'bg-sky-50 text-sky-700 border-sky-200'
          : data.gender === 'Female'
          ? 'bg-pink-50 text-pink-700 border-pink-200'
          : 'bg-purple-50 text-purple-700 border-purple-200'
      }`}
    >
      {data.gender}
    </span>
  ) : null;

  const bloodBadge = data?.bloodGroup ? (
    <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
      {data.bloodGroup}
    </span>
  ) : null;

  return (
    <div className="mt-3 lg:mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* LEFT COLUMN: Name + About Client */}
      <div className="lg:col-span-6 space-y-5">
        {/* Card 1: Name */}
        <div className="bg-white rounded-2xl border border-slate-200/90 border-t-4 border-t-violet-600 shadow-sm p-5 sm:p-6">
          <CardHeader
            icon={User}
            title="Name"
            iconBg="bg-violet-100"
            iconColor="text-violet-700"
            onNewField={() => {
              setNewFieldSection('name');
              setNewFieldLabel('');
              setNewFieldValue('');
            }}
            onEdit={onEdit}
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-5">
            <BigField
              label="First name"
              value={cleanNames.firstName}
              badge={<OviaanSourceBadge record={data} size="xs" />}
            />
            <BigField label="Middle name" value={cleanNames.middleName} />
            <BigField label="Last name" value={cleanNames.lastName} />
            <BigField label="Preferred name" value={data?.preferredName} />
            {cleanNames.designation && <BigField label="Title" value={cleanNames.designation} />}
          </div>

          <CustomFieldsList
            fields={customFields}
            section="name"
            onRemove={handleRemoveCustomField}
          />
        </div>

        {/* Card 2: About Patient (Client) */}
        <div className="bg-white rounded-2xl border border-slate-200/90 border-t-4 border-t-emerald-500 shadow-sm p-5 sm:p-6">
          <CardHeader
            icon={Sparkles}
            title="About Patient"
            iconBg="bg-emerald-100"
            iconColor="text-emerald-700"
            onNewField={() => {
              setNewFieldSection('about');
              setNewFieldLabel('');
              setNewFieldValue('');
            }}
            onEdit={onEdit}
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-5">
            <BigField
              label="Date of birth"
              value={data?.dateOfBirth ? formatDateDMY(data.dateOfBirth) : ''}
            />
            <BigField
              label="Gender"
              value={data?.gender ? '' : '—'}
              badge={genderBadge}
            />
            <BigField label="Sex" value={data?.sex || data?.gender} />
            <BigField
              label="Preferred Language"
              value={data?.preferredLanguage || 'English'}
              valueClassName="text-emerald-800"
            />
            <BigField
              label="Date First Seen"
              value={firstSeenRaw ? formatDateDMY(firstSeenRaw) : ''}
            />
            <BigField label="Relationship Status" value={data?.relationshipStatus} />
            <BigField label="Employment Status" value={data?.employmentStatus} />
            <BigField label="Ethnicity" value={data?.ethnicity} />
            <BigField
              label="Age"
              value={data?.age ? `${data.age} ${data.ageType || 'Year'}` : ''}
            />
            <BigField
              label="Blood Group"
              value={data?.bloodGroup ? '' : '—'}
              badge={bloodBadge}
            />
            <BigField label="Religion" value={data?.religion} />
            <div className="col-span-2 sm:col-span-3">
              <BigField label="Patient Notes" value={data?.patientNotes} />
            </div>
          </div>

          <CustomFieldsList
            fields={customFields}
            section="about"
            onRemove={handleRemoveCustomField}
          />
        </div>
      </div>

      {/* RIGHT COLUMN: Contact Details + Emergency Contact */}
      <div className="lg:col-span-6 space-y-5">
        {/* Card 3: Contact Details */}
        <div className="bg-white rounded-2xl border border-slate-200/90 border-t-4 border-t-sky-500 shadow-sm p-5 sm:p-6">
          <CardHeader
            icon={Phone}
            title="Contact Details"
            iconBg="bg-sky-100"
            iconColor="text-sky-700"
            onNewField={() => {
              setNewFieldSection('contact');
              setNewFieldLabel('');
              setNewFieldValue('');
            }}
            onEdit={onEdit}
          />

          <div className="space-y-6">
            {/* Phone Number */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Phone number
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-base sm:text-lg font-extrabold text-slate-900">
                  {primaryPhone || '—'}
                </span>
                {primaryPhone && (
                  <>
                    <span className="px-2.5 py-0.5 rounded-md bg-violet-100 text-violet-800 text-xs font-bold">
                      Default
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-sky-100 text-sky-800 text-xs font-bold">
                      Mobile
                    </span>
                  </>
                )}
              </div>

              {altPhone && (
                <div className="mt-2 flex items-center gap-2.5 flex-wrap">
                  <span className="text-base sm:text-lg font-extrabold text-slate-800">
                    {altPhone}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-xs font-bold">
                    Alternate
                  </span>
                </div>
              )}

              {addingPhone ? (
                <form onSubmit={handleSavePhone} className="mt-3 flex items-center gap-2 flex-wrap">
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="Enter phone number..."
                    className="flex-1 min-w-[180px] rounded-xl border border-slate-300 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 px-3 py-2 text-sm font-bold text-slate-900 outline-none"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingPhone(false);
                      setPhoneInput('');
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPhoneInput(altPhone || '');
                    setAddingPhone(true);
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-bold text-violet-700 hover:text-violet-900 cursor-pointer"
                >
                  <Plus size={15} strokeWidth={2.5} />
                  <span>{altPhone ? 'Update alternate phone' : 'Add phone number'}</span>
                </button>
              )}
            </div>

            {/* Email */}
            <div className="pt-4 border-t border-slate-100">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Email
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-base sm:text-lg font-extrabold text-slate-900 break-all">
                  {primaryEmail || '—'}
                </span>
                {primaryEmail && (
                  <>
                    <span className="px-2.5 py-0.5 rounded-md bg-violet-100 text-violet-800 text-xs font-bold">
                      Default
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-xs font-bold">
                      Personal
                    </span>
                  </>
                )}
              </div>

              {altEmail && (
                <div className="mt-2 flex items-center gap-2.5 flex-wrap">
                  <span className="text-base sm:text-lg font-extrabold text-slate-800 break-all">
                    {altEmail}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-bold">
                    Secondary
                  </span>
                </div>
              )}

              {addingEmail ? (
                <form onSubmit={handleSaveEmail} className="mt-3 flex items-center gap-2 flex-wrap">
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="Enter email address..."
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-300 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 px-3 py-2 text-sm font-bold text-slate-900 outline-none"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingEmail(false);
                      setEmailInput('');
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEmailInput(altEmail || '');
                    setAddingEmail(true);
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-bold text-violet-700 hover:text-violet-900 cursor-pointer"
                >
                  <Plus size={15} strokeWidth={2.5} />
                  <span>{altEmail ? 'Update secondary email' : 'Add email'}</span>
                </button>
              )}
            </div>

            {/* Address */}
            <div className="pt-4 border-t border-slate-100">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1">
                <MapPin size={12} className="text-sky-600" />
                <span>Address</span>
              </div>
              <p className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                {formattedAddress}
              </p>
            </div>
          </div>

          <CustomFieldsList
            fields={customFields}
            section="contact"
            onRemove={handleRemoveCustomField}
          />
        </div>

        {/* Card 4: Emergency Contact (replaces Provider Details slot) */}
        <div className="bg-white rounded-2xl border border-slate-200/90 border-t-4 border-t-rose-500 shadow-sm p-5 sm:p-6">
          <CardHeader
            icon={Shield}
            title="Emergency Contact"
            iconBg="bg-rose-100"
            iconColor="text-rose-700"
            onNewField={() => {
              setNewFieldSection('emergency');
              setNewFieldLabel('');
              setNewFieldValue('');
            }}
            onEdit={onEdit}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <BigField label="Contact Person" value={data?.emergencyContact} />
            <BigField
              label="Emergency Phone"
              value={data?.emergencyPhone}
              valueClassName="text-rose-700"
            />
          </div>

          <CustomFieldsList
            fields={customFields}
            section="emergency"
            onRemove={handleRemoveCustomField}
          />
        </div>
      </div>

      {/* Add Custom Field Modal (+ New field) */}
      {newFieldSection && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => !saving && setNewFieldSection(null)}
          />
          <form
            onSubmit={handleSaveCustomField}
            className="relative w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-extrabold text-slate-900">
                Add New Field ({newFieldSection.charAt(0).toUpperCase() + newFieldSection.slice(1)})
              </h4>
              <button
                type="button"
                onClick={() => setNewFieldSection(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Field Label
              </label>
              <input
                type="text"
                value={newFieldLabel}
                onChange={(e) => setNewFieldLabel(e.target.value)}
                placeholder="e.g. Occupation, Guardian Name, Referral..."
                className="w-full rounded-xl border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-3 py-2 text-sm font-bold text-slate-900 outline-none"
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Value
              </label>
              <input
                type="text"
                value={newFieldValue}
                onChange={(e) => setNewFieldValue(e.target.value)}
                placeholder="Enter value..."
                className="w-full rounded-xl border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-3 py-2 text-sm font-bold text-slate-900 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewFieldSection(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>Save Field</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default TabPersonalInfo;
