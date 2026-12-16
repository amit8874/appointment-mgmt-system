import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Droplet,
  Edit3,
  Loader2,
  Mail,
  MapPin,
  Moon,
  Phone,
  PhoneCall,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { extractCleanNameAndDesignation } from '../../utils/patientNameUtils';

const categorizeSlotsHelper = (slots = []) => {
  const morning = [];
  const afternoon = [];
  const evening = [];

  (slots || []).forEach((s) => {
    const slotObj =
      typeof s === 'object' ? s : { time: s, isBooked: false, isPast: false };
    const tStr = String(slotObj.time || '').trim();
    const match = tStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!match) {
      morning.push(slotObj);
      return;
    }
    let hr = parseInt(match[1], 10);
    const mer = match[3]?.toUpperCase();
    if (mer === 'PM' && hr !== 12) hr += 12;
    if (mer === 'AM' && hr === 12) hr = 0;

    if (hr < 12) morning.push(slotObj);
    else if (hr < 17) afternoon.push(slotObj);
    else evening.push(slotObj);
  });

  return { morning, afternoon, evening };
};

const formatReadableDate = (dateStr) => {
  if (!dateStr) return 'Select Date';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    weekday: 'short',
  });
};

/**
 * 3-step mobile/Android booking & registration wizard used by both
 * HorizontalAppointmentForm (Admin) and NewAppointmentForm (Doctor/Receptionist),
 * supporting both New Registration + Booking and Existing Patient Rebook/Re-appointment.
 */
const MobileAppointmentWizard = ({
  formData,
  setFormData,
  handleChange,
  handleSubmit,
  doctors = [],
  departments = [],
  selectedDoctor,
  doctorHasPhone,
  isLimitReached,
  openDoctorForm,
  selectedExistingId,
  setSelectedExistingId,
  existingPatients = [],
  setExistingPatients,
  isCheckingPhone,
  handleUseExistingPatient,
  nameSearchResults = [],
  showNameSuggestions,
  handleSelectPatientByName,
  handleFullNameBlur,
  nameSearchRef,
  handleRegenerateId,
  generatedPatientId,
  activeExtraFields = {},
  toggleExtraField,
  availableSlots = [],
  categorizedSlots: propCategorizedSlots,
  isFetchingSlots,
  slotError,
  sendWhatsApp,
  setSendWhatsApp,
  sendWhatsAppToDoctor,
  setSendWhatsAppToDoctor,
  skipBilling,
  setSkipBilling,
  paymentMode,
  setPaymentMode,
  isLoading,
  onBack,
  isRebook = false,
}) => {
  const [step, setStep] = useState(1);
  const [showAdditionalInfo, setShowAdditionalInfo] = useState(false);
  const dateInputRef = React.useRef(null);

  const slotsGrouped = useMemo(() => {
    const hasProp =
      propCategorizedSlots &&
      (propCategorizedSlots.morning?.length ||
        propCategorizedSlots.afternoon?.length ||
        propCategorizedSlots.evening?.length);
    return hasProp ? propCategorizedSlots : categorizeSlotsHelper(availableSlots);
  }, [propCategorizedSlots, availableSlots]);

  const handleBackAction = () => {
    if (step > 1) {
      setStep((s) => s - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (onBack) {
      onBack();
    } else {
      window.history.back();
    }
  };

  const handleNextStep1 = () => {
    if (!formData.fullName || !formData.fullName.trim()) {
      toast.error('Please enter Full Name');
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextStep2 = () => {
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const stepTitle =
    step === 1
      ? isRebook || selectedExistingId
        ? 'Rebook Appointment'
        : 'Patient Registration'
      : step === 2
      ? 'Select Appointment'
      : 'Additional Details';

  const totalExtraCount = Object.values(activeExtraFields).filter(Boolean).length;

  const renderSlotGroup = (title, iconEl, list) => {
    if (!list || list.length === 0) return null;
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E1B4B]">
          {iconEl}
          <span>{title}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {list.map((slot, idx) => {
            const slotTime = typeof slot === 'object' ? slot.time : slot;
            const isBooked = typeof slot === 'object' ? slot.isBooked : false;
            const isSelected = formData.appointmentTime === slotTime;
            return (
              <button
                key={`${title}-${idx}`}
                type="button"
                disabled={isBooked}
                onClick={() => setFormData((prev) => ({ ...prev, appointmentTime: slotTime }))}
                className={`py-2 px-1.5 rounded-xl text-xs font-semibold border transition-all text-center truncate cursor-pointer ${
                  isSelected
                    ? 'bg-[#5120C8] text-white border-[#5120C8] shadow-sm'
                    : isBooked
                    ? 'bg-slate-100 text-slate-300 border-slate-100 cursor-not-allowed'
                    : 'bg-white text-[#1E1B4B] border-[#E9E3FF] hover:border-[#5120C8]/50'
                }`}
              >
                {slotTime}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="md:hidden oviaan-doctor-surface min-h-screen pb-24 flex flex-col">
      {/* Sticky Wizard Header */}
      <header className="sticky top-0 z-20 bg-[#F7F5FF]/95 backdrop-blur-md border-b border-[#E9E3FF]">
        <div className="px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleBackAction}
              className="w-9 h-9 rounded-xl bg-white border border-[#E9E3FF] text-[#1E1B4B] flex items-center justify-center shadow-2xs hover:bg-[#EDE7FF] hover:text-[#5120C8] shrink-0 cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft size={18} />
            </button>
            <h1 className="text-base font-bold text-[#1E1B4B] truncate">{stepTitle}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-[#EDE7FF] text-[#5120C8] text-[11px] font-bold">
              {step} of 3
            </span>
            {step === 2 && (
              <span className="w-8 h-8 rounded-xl bg-white border border-[#E9E3FF] text-[#5120C8] flex items-center justify-center">
                <CalendarIcon size={15} />
              </span>
            )}
          </div>
        </div>

        {/* Step Progress Bar */}
        <div className="w-full h-1 bg-[#EDE7FF]">
          <div
            className="h-full bg-[#5120C8] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>
      </header>

      <form onSubmit={handleSubmit} className="flex-1 px-4 pt-4 space-y-4">
        {/* ================= STEP 1: PATIENT INFORMATION ================= */}
        {step === 1 && (
          <div className="space-y-3.5">
            <div className="oviaan-card p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                    <User size={16} />
                  </div>
                  <span className="text-sm font-bold text-[#1E1B4B]">Patient Information</span>
                </div>

                {selectedExistingId && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    <UserCheck size={11} /> Linked
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExistingId(null);
                        setFormData((prev) => ({
                          ...prev,
                          fullName: '',
                          age: '',
                          phone: '',
                          patientId: generatedPatientId || prev.patientId,
                        }));
                      }}
                      className="ml-0.5 text-emerald-800 hover:text-rose-600 cursor-pointer"
                    >
                      ✕
                    </button>
                  </span>
                )}
              </div>

              {/* Patient ID */}
              <div className="bg-[#F7F5FF] border border-[#E9E3FF] rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">
                    Patient ID
                  </label>
                  <input
                    type="text"
                    name="patientId"
                    value={formData.patientId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (selectedExistingId) setSelectedExistingId(null);
                      setFormData((prev) => ({ ...prev, patientId: val }));
                    }}
                    className="w-full bg-transparent text-sm font-bold text-[#1E1B4B] outline-none mt-0.5"
                    placeholder="Auto ID"
                  />
                </div>
                {handleRegenerateId && (
                  <button
                    type="button"
                    onClick={handleRegenerateId}
                    className="px-2.5 py-1 rounded-full bg-[#EDE7FF] text-[#5120C8] text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RotateCcw size={11} /> Auto
                  </button>
                )}
              </div>

              {/* Full Name */}
              <div className="relative" ref={nameSearchRef}>
                <label className="text-xs font-semibold text-[#1E1B4B] block mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5120C8]/70" />
                  <input
                    type="text"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleChange}
                    onBlur={handleFullNameBlur}
                    placeholder="Enter patient's full name"
                    autoComplete="off"
                    className="w-full pl-9 pr-3 py-2.5 bg-white border border-[#E9E3FF] rounded-2xl text-sm font-medium text-[#1E1B4B] placeholder-slate-400 focus:outline-none focus:border-[#5120C8] focus:ring-2 focus:ring-[#5120C8]/20"
                  />
                </div>

                {showNameSuggestions && nameSearchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#E9E3FF] rounded-2xl shadow-xl z-40 max-h-48 overflow-y-auto">
                    <div className="px-3 py-1.5 bg-[#F7F5FF] text-[10px] font-bold text-[#5120C8] uppercase border-b border-[#ECE7FF]">
                      Existing Patients
                    </div>
                    {nameSearchResults.map((p) => {
                      const { cleanFullName, designation } = extractCleanNameAndDesignation(p);
                      return (
                        <button
                          key={p._id}
                          type="button"
                          onClick={() => handleSelectPatientByName(p)}
                          className="w-full px-3 py-2 text-left hover:bg-[#F7F5FF] flex justify-between items-center border-b border-[#F1ECFF] last:border-0 cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#1E1B4B] truncate">
                              {designation} {cleanFullName}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {p.mobile || p.contactNumber || p.phone || 'N/A'} • Age: {p.age || 'N/A'}
                            </p>
                          </div>
                          <span className="text-[10px] bg-[#EDE7FF] text-[#5120C8] px-2 py-0.5 rounded-full font-bold shrink-0 ml-2">
                            Select
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Mobile Number (Optional) */}
              <div>
                <label className="text-xs font-semibold text-[#1E1B4B] block mb-1">
                  Mobile Number
                </label>
                <div className="flex items-center gap-2">
                  <div className="px-3 py-2.5 bg-[#F7F5FF] border border-[#E9E3FF] rounded-2xl text-xs font-bold text-[#1E1B4B] flex items-center gap-1.5 shrink-0">
                    <Phone size={13} className="text-[#5120C8]" />
                    <span>+91</span>
                  </div>
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setFormData((prev) => ({ ...prev, phone: val }));
                    }}
                    placeholder="10 digit mobile number"
                    className="flex-1 min-w-0 px-3.5 py-2.5 bg-white border border-[#E9E3FF] rounded-2xl text-sm font-medium text-[#1E1B4B] placeholder-slate-400 focus:outline-none focus:border-[#5120C8] focus:ring-2 focus:ring-[#5120C8]/20"
                  />
                </div>
                {isCheckingPhone && (
                  <p className="text-[11px] text-[#5120C8] font-medium mt-1 animate-pulse">
                    Checking existing patient...
                  </p>
                )}
              </div>

              {/* Family / Existing patients on same phone */}
              {existingPatients.length > 1 && (
                <div className="bg-[#EDE7FF]/70 border border-[#DFD5FF] rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#5120C8]">
                      Existing patient(s) on this number:
                    </span>
                    <button
                      type="button"
                      onClick={() => setExistingPatients([])}
                      className="text-xs text-slate-500 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {existingPatients.map((p) => {
                      const { cleanFullName, designation } = extractCleanNameAndDesignation(p);
                      const isCurrent = selectedExistingId === (p.patientId || p._id);
                      return (
                        <button
                          key={p._id}
                          type="button"
                          onClick={() => handleUseExistingPatient(p)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer ${
                            isCurrent
                              ? 'bg-[#5120C8] text-white border-[#5120C8]'
                              : 'bg-white text-[#1E1B4B] border-[#DFD5FF]'
                          }`}
                        >
                          {designation} {cleanFullName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Age & Age Type (Optional) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#1E1B4B] block mb-1">
                    Age
                  </label>
                  <input
                    type="number"
                    name="age"
                    value={formData.age}
                    onChange={handleChange}
                    placeholder="25"
                    className="w-full px-3.5 py-2.5 bg-white border border-[#E9E3FF] rounded-2xl text-sm font-medium text-[#1E1B4B] focus:outline-none focus:border-[#5120C8]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#1E1B4B] block mb-1">
                    Age Type
                  </label>
                  <div className="relative">
                    <select
                      name="ageType"
                      value={formData.ageType}
                      onChange={handleChange}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#E9E3FF] rounded-2xl text-sm font-medium text-[#1E1B4B] appearance-none pr-8 focus:outline-none focus:border-[#5120C8]"
                    >
                      <option value="Year">Years</option>
                      <option value="Month">Months</option>
                      <option value="Days">Days</option>
                    </select>
                    <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Gender Pills */}
              <div>
                <label className="text-xs font-semibold text-[#1E1B4B] block mb-1.5">
                  Gender <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {['Male', 'Female', 'Other'].map((option) => {
                    const active = formData.gender === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, gender: option }))}
                        className={`py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#5120C8] text-white border-[#5120C8] shadow-sm'
                            : 'bg-white text-slate-600 border-[#E9E3FF] hover:bg-[#F7F5FF]'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Designation */}
              <div>
                <label className="text-xs font-semibold text-[#1E1B4B] block mb-1">
                  Designation
                </label>
                <div className="relative">
                  <select
                    name="designation"
                    value={formData.designation}
                    onChange={handleChange}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#E9E3FF] rounded-2xl text-sm font-medium text-[#1E1B4B] appearance-none pr-8 focus:outline-none focus:border-[#5120C8]"
                  >
                    <option value="MR.">MR.</option>
                    <option value="MS.">MS.</option>
                    <option value="MRS.">MRS.</option>
                    <option value="MISS">MISS</option>
                    <option value="SHRI">SHRI</option>
                    <option value="SMT.">SMT.</option>
                  </select>
                  <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Additional Information Collapsible Card */}
            <div className="oviaan-card overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdditionalInfo((v) => !v)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                    <UserPlus size={15} />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-[#1E1B4B]">Additional Information</span>
                    {totalExtraCount > 0 && (
                      <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EDE7FF] text-[#5120C8]">
                        {totalExtraCount} added
                      </span>
                    )}
                  </div>
                </div>
                <ChevronDown
                  size={17}
                  className={`text-slate-400 transition-transform ${showAdditionalInfo ? 'rotate-180' : ''}`}
                />
              </button>

              {showAdditionalInfo && (
                <div className="px-4 pb-4 pt-1 border-t border-[#F1ECFF] space-y-3">
                  {/* Quick toggle chips */}
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {[
                      ['email', 'Email', Mail],
                      ['bloodGroup', 'Blood Group', Droplet],
                      ['address', 'Address', MapPin],
                      ['alternateMobile', 'Alt Mobile', PhoneCall],
                      ['emergencyContact', 'Emergency', ShieldAlert],
                      ['medicalHistory', 'Medical/Allergies', Sparkles],
                      ['religion', 'Religion', Sparkles],
                    ].map(([key, label, Icon]) => {
                      const on = activeExtraFields[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleExtraField(key)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
                            on
                              ? 'bg-[#5120C8] text-white border-[#5120C8]'
                              : 'bg-[#F7F5FF] text-[#1E1B4B] border-[#E9E3FF]'
                          }`}
                        >
                          <Icon size={11} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeExtraFields.email && (
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="Email address"
                      className="w-full px-3.5 py-2.5 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-sm"
                    />
                  )}

                  {activeExtraFields.bloodGroup && (
                    <select
                      name="bloodGroup"
                      value={formData.bloodGroup}
                      onChange={handleChange}
                      className="w-full px-3.5 py-2.5 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-sm"
                    >
                      <option value="">Select Blood Group</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  )}

                  {activeExtraFields.religion && (
                    <select
                      name="religion"
                      value={formData.religion}
                      onChange={handleChange}
                      className="w-full px-3.5 py-2.5 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-sm"
                    >
                      <option value="">Select Religion</option>
                      {['Hindu', 'Muslim', 'Sikh', 'Christian', 'Jain', 'Buddhist', 'Other'].map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  )}

                  {activeExtraFields.alternateMobile && (
                    <input
                      type="tel"
                      name="alternateMobile"
                      value={formData.alternateMobile}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          alternateMobile: e.target.value.replace(/\D/g, '').slice(0, 10),
                        }))
                      }
                      placeholder="Alternate 10-digit mobile"
                      className="w-full px-3.5 py-2.5 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-sm"
                    />
                  )}

                  {activeExtraFields.emergencyContact && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        name="emergencyContact"
                        value={formData.emergencyContact}
                        onChange={handleChange}
                        placeholder="Emergency Contact"
                        className="w-full px-3 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                      />
                      <input
                        type="tel"
                        name="emergencyPhone"
                        value={formData.emergencyPhone}
                        onChange={(e) =>
                          setFormData((prev) => ({
                            ...prev,
                            emergencyPhone: e.target.value.replace(/\D/g, '').slice(0, 10),
                          }))
                        }
                        placeholder="Emergency Phone"
                        className="w-full px-3 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                      />
                    </div>
                  )}

                  {activeExtraFields.address && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        name="address"
                        value={formData.address}
                        onChange={handleChange}
                        placeholder="Street Address"
                        className="w-full px-3.5 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          name="city"
                          value={formData.city}
                          onChange={handleChange}
                          placeholder="City"
                          className="w-full px-2.5 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                        />
                        <input
                          type="text"
                          name="state"
                          value={formData.state}
                          onChange={handleChange}
                          placeholder="State"
                          className="w-full px-2.5 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                        />
                        <input
                          type="text"
                          name="zip"
                          value={formData.zip}
                          onChange={handleChange}
                          placeholder="PIN"
                          className="w-full px-2.5 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {activeExtraFields.medicalHistory && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        name="pastMedicalHistory"
                        value={formData.pastMedicalHistory}
                        onChange={handleChange}
                        placeholder="Past Medical History (e.g. Diabetes, BP)"
                        className="w-full px-3.5 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                      />
                      <input
                        type="text"
                        name="allergies"
                        value={formData.allergies}
                        onChange={handleChange}
                        placeholder="Known Allergies"
                        className="w-full px-3.5 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleNextStep1}
              className="w-full py-3.5 oviaan-btn-primary text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <span>Next: Select Appointment</span>
              <span>→</span>
            </button>
          </div>
        )}

        {/* ================= STEP 2: SELECT APPOINTMENT ================= */}
        {step === 2 && (
          <div className="space-y-4">
            {/* Doctor & Department Selection */}
            {doctors.length > 1 ? (
              <div className="oviaan-card p-3.5 grid grid-cols-1 gap-2.5">
                {departments.length > 0 && (
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">Department</label>
                    <select
                      name="department"
                      value={formData.department}
                      onChange={handleChange}
                      className="w-full px-3 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs font-semibold text-[#1E1B4B]"
                    >
                      <option value="">All Departments</option>
                      {departments.map((dept) => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 block mb-1">Doctor *</label>
                  <div className="flex items-center gap-2">
                    <select
                      name="doctor"
                      value={formData.doctor}
                      onChange={handleChange}
                      className="flex-1 px-3 py-2.5 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-sm font-semibold text-[#1E1B4B]"
                    >
                      <option value="">Select Doctor</option>
                      {doctors
                        .filter((d) => !formData.department || d.specialization === formData.department)
                        .map((doc) => (
                          <option key={doc._id} value={doc._id}>Dr. {doc.name}</option>
                        ))}
                    </select>
                    {openDoctorForm && !isLimitReached && (
                      <button
                        type="button"
                        onClick={openDoctorForm}
                        className="p-2.5 rounded-xl bg-[#EDE7FF] text-[#5120C8] cursor-pointer"
                        title="Add Doctor"
                      >
                        <Plus size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : doctors.length === 1 ? (
              <div className="oviaan-card px-4 py-3 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Consulting Doctor</span>
                <span className="font-bold text-[#1E1B4B]">Dr. {doctors[0].name}</span>
              </div>
            ) : null}

            {/* Date Selector Card — real visible input + showPicker() so any past/future date opens cleanly */}
            <div
              onClick={() => {
                try {
                  dateInputRef.current?.showPicker?.();
                } catch {}
                dateInputRef.current?.focus();
              }}
              className="oviaan-card px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                  <CalendarIcon size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <label htmlFor="mobile-appt-date" className="text-[11px] text-slate-500 font-medium block">
                    Appointment Date ({formatReadableDate(formData.appointmentDate)})
                  </label>
                  <input
                    id="mobile-appt-date"
                    ref={dateInputRef}
                    type="date"
                    name="appointmentDate"
                    value={formData.appointmentDate}
                    onChange={handleChange}
                    className="w-full bg-transparent text-sm font-bold text-[#1E1B4B] outline-none mt-0.5 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Available Slots */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-[#1E1B4B]">Available Slots</h3>

              {isFetchingSlots ? (
                <div className="oviaan-card p-6 flex items-center justify-center gap-2 text-xs text-[#5120C8] font-semibold">
                  <Loader2 size={16} className="animate-spin" /> Loading available slots...
                </div>
              ) : slotError ? (
                <div className="oviaan-card p-4 bg-amber-50 border-amber-200 text-xs font-semibold text-amber-800">
                  {slotError}
                </div>
              ) : !formData.doctor || !formData.appointmentDate ? (
                <div className="oviaan-card p-4 text-xs text-slate-500">
                  Select a doctor and date to view available slots.
                </div>
              ) : slotsGrouped.morning.length === 0 &&
                slotsGrouped.afternoon.length === 0 &&
                slotsGrouped.evening.length === 0 ? (
                <div className="oviaan-card p-4 bg-amber-50 border-amber-200 text-xs font-semibold text-amber-800">
                  No slots available on this date. Please choose another date.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {renderSlotGroup('Morning', <Sun size={14} className="text-amber-500" />, slotsGrouped.morning)}
                  {renderSlotGroup('Afternoon', <Sun size={14} className="text-orange-500" />, slotsGrouped.afternoon)}
                  {renderSlotGroup('Evening', <Moon size={14} className="text-[#5120C8]" />, slotsGrouped.evening)}
                </div>
              )}
            </div>

            {formData.appointmentTime && (
              <div className="rounded-2xl bg-[#EDE7FF] border border-[#DDD2FF] px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-bold text-[#5120C8]">
                <Check size={14} />
                <span>Selected Slot: {formData.appointmentTime}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleNextStep2}
              className="w-full py-3.5 oviaan-btn-primary text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <span>Next: Add Notes</span>
              <span>→</span>
            </button>
          </div>
        )}

        {/* ================= STEP 3: ADDITIONAL DETAILS ================= */}
        {step === 3 && (
          <div className="space-y-4">
            {/* Doctor's Notes Card */}
            <div className="oviaan-card p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                  <Edit3 size={15} />
                </div>
                <span className="text-sm font-bold text-[#1E1B4B]">
                  Doctor&apos;s Notes <span className="font-normal text-slate-400">(Optional)</span>
                </span>
              </div>
              <div className="relative">
                <textarea
                  name="notes"
                  rows={4}
                  maxLength={500}
                  value={formData.notes || ''}
                  onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Add clinical observations or instructions..."
                  className="w-full p-3 bg-[#F7F5FF]/70 border border-[#E9E3FF] rounded-2xl text-sm text-[#1E1B4B] placeholder-slate-400 outline-none focus:border-[#5120C8] resize-none"
                />
                <span className="text-[10px] text-slate-400 float-right mt-1">
                  {(formData.notes || '').length}/500
                </span>
              </div>
            </div>

            {/* Registration Options Card */}
            <div className="oviaan-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                  <Settings size={15} />
                </div>
                <span className="text-sm font-bold text-[#1E1B4B]">Registration Options</span>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(sendWhatsApp)}
                    onChange={(e) => setSendWhatsApp(e.target.checked)}
                    className="w-4 h-4 rounded border-[#DDD2FF] accent-[#5120C8]"
                  />
                  <span className="text-xs font-medium text-[#1E1B4B]">
                    Send Message to Patient (WhatsApp)
                  </span>
                </label>

                <label
                  className={`flex items-center gap-3 ${
                    !selectedDoctor || !doctorHasPhone ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(sendWhatsAppToDoctor)}
                    disabled={!selectedDoctor || !doctorHasPhone}
                    onChange={(e) => setSendWhatsAppToDoctor(e.target.checked)}
                    className="w-4 h-4 rounded border-[#DDD2FF] accent-[#5120C8]"
                  />
                  <span className="text-xs font-medium text-[#1E1B4B]">
                    Send Message to Doctor
                    {selectedDoctor && !doctorHasPhone ? ' (No phone)' : ''}
                  </span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(skipBilling)}
                    onChange={(e) => setSkipBilling(e.target.checked)}
                    className="w-4 h-4 rounded border-[#DDD2FF] accent-[#5120C8]"
                  />
                  <span className="text-xs font-medium text-[#1E1B4B]">
                    No Billing (Free Visit)
                  </span>
                </label>
              </div>
            </div>

            {/* Payment Mode Card */}
            {!skipBilling && (
              <div className="oviaan-card px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                    <CreditCard size={15} />
                  </div>
                  <span className="text-xs font-bold text-[#1E1B4B]">Payment Mode</span>
                </div>

                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="px-3 py-2 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl text-xs font-semibold text-[#1E1B4B] outline-none"
                >
                  <option value="Pending">Pending / Unpaid</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 oviaan-btn-primary text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
            >
              {isLoading && <Loader2 size={16} className="animate-spin" />}
              <span>
                {isRebook || selectedExistingId
                  ? 'Book Re-Appointment'
                  : 'Register Patient & Book Appointment'}
              </span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default MobileAppointmentWizard;
