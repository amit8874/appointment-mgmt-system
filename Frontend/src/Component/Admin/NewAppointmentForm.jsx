import React, { useState, useEffect } from 'react';
import { X, Calendar as CalendarIcon, Loader2, Plus, Save, ChevronDown, Mic, MicOff, RotateCcw, Mail, Droplet, MapPin, PhoneCall, ShieldAlert, FileText, Check, Sparkles, User } from 'lucide-react';
import api, { whatsappApi, clinicalNoteApi } from '../../services/api';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { extractCleanNameAndDesignation, splitPatientFullName, buildPatientPrefillPatch, resolvePhoneLookupAction } from '../../utils/patientNameUtils';
import MobileAppointmentWizard from '../../components/doctor/MobileAppointmentWizard';
import PhonePatientSelector from '../../components/common/PhonePatientSelector';
import QuickNoteModal from '../../components/Shared/QuickNoteModal';
import DateInput from '../../components/common/DateInput';
import { getLocalTodayYMD } from '../../utils/dateUtils';

export default function NewAppointmentForm({ onClose, onSuccess, initialData, isDashboardIntegrated = false }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [availableSlots, setAvailableSlots] = useState([]);
  const [isFetchingSlots, setIsFetchingSlots] = useState(false);
  const [slotError, setSlotError] = useState('');

  // Interactive Conversational AI Voice Agent states
  const [voiceAgent, setVoiceAgent] = useState({
    isActive: false,
    isListening: false,
    isThinking: false,
    message: '',
    state: {},
  });

  const [existingPatients, setExistingPatients] = useState([]);
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);
  const [selectedExistingId, setSelectedExistingId] = useState(null);
  const linkedSourceRef = React.useRef(null);
  const generatedPatientIdRef = React.useRef('Loading...');
  const suppressAutoLinkPhoneRef = React.useRef(null);
  const selectedExistingIdRef = React.useRef(null);
  const fullNameRef = React.useRef('');
  const [nameSearchResults, setNameSearchResults] = useState([]);
  const [showNameSuggestions, setShowNameSuggestions] = useState(false);
  const nameSearchRef = React.useRef(null);

  const [formData, setFormData] = useState({
    patientId: 'Loading...',
    designation: 'MR.',
    fullName: '',
    age: '',
    ageType: 'Year',
    gender: 'Male',
    phone: '',
    department: '',
    doctor: '',
    appointmentDate: getLocalTodayYMD(),
    appointmentTime: '',
    symptoms: '',
    notes: '',
    noteTitle: 'Appointment Note',
    notePriority: 'medium',
    noteType: 'appointment',
    skipBilling: false,
    paymentMode: 'Pending',
    email: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    bloodGroup: '',
    religion: '',
    alternateMobile: '',
    emergencyContact: '',
    emergencyPhone: '',
    allergies: '',
    pastMedicalHistory: '',
  });

  const [activeExtraFields, setActiveExtraFields] = useState({
    email: false,
    bloodGroup: false,
    religion: false,
    address: false,
    alternateMobile: false,
    emergencyContact: false,
    medicalHistory: false,
  });

  // Small Note Popup states
  const [isNotePopupOpen, setIsNotePopupOpen] = useState(false);
  const [sendWhatsApp, setSendWhatsApp] = useState(false);
  const [sendWhatsAppToDoctor, setSendWhatsAppToDoctor] = useState(false);

  const handleOpenNotePopup = () => {
    setIsNotePopupOpen(true);
  };

  const handleSaveNotePopup = (draftNote) => {
    setFormData(prev => ({
      ...prev,
      notes: draftNote.note,
      noteTitle: draftNote.title || 'Appointment Note',
      noteHtml: draftNote.contentHtml || '',
      noteStatus: draftNote.status || 'draft',
      noteDateTime: draftNote.noteDateTime || '',
      noteEditorRole: draftNote.editorRole || 'Editor',
      noteMedicalCodes: draftNote.medicalCodes || [],
      noteAttachments: draftNote.attachments || [],
      noteSignatureSnapshot: draftNote.signatureSnapshot || null,
      noteTags: draftNote.tags || [],
      notePriority: draftNote.priority || 'medium',
      noteType: draftNote.noteType || 'appointment'
    }));
    toast.success('Doctor note attached to appointment!');
  };

  const toggleExtraField = (fieldKey) => {
    setActiveExtraFields(prev => ({
      ...prev,
      [fieldKey]: !prev[fieldKey]
    }));
  };

  const addAllExtraFields = () => {
    setActiveExtraFields({
      email: true,
      bloodGroup: true,
      religion: true,
      address: true,
      alternateMobile: true,
      emergencyContact: true,
      medicalHistory: true,
    });
  };

  // Handle Voice-to-Text Conversational Loop
  const stopVoiceAgent = () => {
    window.speechSynthesis.cancel();
    setVoiceAgent(prev => ({ ...prev, isActive: false, isListening: false }));
  };

  const startVoiceAgent = () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      toast.error('Browser does not support Speech Recognition. Please use Chrome.');
      return;
    }
    
    // Hard reset
    const initialState = {
       fullName: '', age: '', ageType: 'Year', gender: '', phone: '', doctor: '', symptoms: ''
    };

    setVoiceAgent({
      isActive: true,
      isListening: false,
      isThinking: true,
      message: 'Connecting to AI Assistant...',
      state: initialState
    });

    // Send empty transcript to trigger the first question safely
    processInteractiveTranscript('hello', initialState);
  };

  const speakAndListen = (text, currentState) => {
     window.speechSynthesis.cancel();
     const utterance = new SpeechSynthesisUtterance(text);
     
     utterance.onend = () => {
        // Start listening immediately after AI finishes speaking
        setVoiceAgent(prev => ({ ...prev, isListening: true, isThinking: false }));
        
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        let hasResult = false;

        recognition.onresult = async (event) => {
          hasResult = true;
          const currentTranscript = event.results[0][0].transcript;
          setVoiceAgent(prev => ({ ...prev, isListening: false, isThinking: true }));
          await processInteractiveTranscript(currentTranscript, currentState, text);
        };

        recognition.onerror = (event) => {
          if (event.error !== 'no-speech') {
             toast.error('Voice input failed: ' + event.error);
             stopVoiceAgent();
          }
        };
        
        recognition.onend = () => {
           if (!hasResult) {
              setVoiceAgent(prev => {
                  if (prev.isActive) {
                      try { recognition.start(); return { ...prev, isListening: true, isThinking: false }; } catch(e) {}
                  }
                  return prev;
              });
           }
        };
        
        try {
          recognition.start();
        } catch(e) {}
     };

     setVoiceAgent(prev => ({ ...prev, message: text }));
     window.speechSynthesis.speak(utterance);
  };

  const processInteractiveTranscript = async (transcript, currentState, lastAgentMessage = '') => {
    try {
      const res = await api.post('/appointments/intake-chat', { transcript, currentState, lastAgentMessage });
      if (res.data) {
        const { updatedState, reply, isComplete } = res.data;
        
        setVoiceAgent(prev => ({ ...prev, state: updatedState }));

        if (isComplete) {
           window.speechSynthesis.speak(new SpeechSynthesisUtterance("All done! I am filling the form now."));
           
           let matchingDoctorId = formData.doctor;
           if (updatedState.doctor) {
              const matchedDoc = doctors.find(d => d.name.toLowerCase().includes(updatedState.doctor.toLowerCase()));
              if (matchedDoc) matchingDoctorId = matchedDoc._id;
           }

           setFormData(prev => {
             let newDesignation = prev.designation;
             const returnedGender = (updatedState.gender || prev.gender)?.toLowerCase();
             if (returnedGender === 'female') {
                if (['MR.', 'SHRI.'].includes(prev.designation)) newDesignation = 'MS.';
             } else if (returnedGender === 'male') {
                if (['MS.', 'MRS.', 'MISS.', 'SMT.'].includes(prev.designation)) newDesignation = 'MR.';
             }

             return {
               ...prev,
               designation: newDesignation,
               fullName: updatedState.fullName || (updatedState.firstName ? `${updatedState.firstName} ${updatedState.lastName || ''}`.trim() : prev.fullName),
               age: updatedState.age || prev.age,
               ageType: updatedState.ageType || prev.ageType,
               gender: updatedState.gender || prev.gender,
               phone: updatedState.phone || prev.phone,
               symptoms: updatedState.symptoms || prev.symptoms,
               doctor: matchingDoctorId || prev.doctor
             };
           });

           setVoiceAgent(prev => ({ ...prev, isActive: false }));
           toast.success('Patient details successfully captured from AI Agent!');
        } else {
           speakAndListen(reply, updatedState);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('AI disconnected. Please try again.');
      stopVoiceAgent();
    }
  };

  useEffect(() => {
    fetchDoctors();

    const sourceData = location.state?.rebookData || initialData;
    if (sourceData) {
      const { resolvedPatientId, patientFields, appointmentFields, activeExtras } = buildPatientPrefillPatch(sourceData);
      setActiveExtraFields(prev => ({
        ...prev,
        email: activeExtras.email || prev.email,
        bloodGroup: activeExtras.bloodGroup || prev.bloodGroup,
        religion: activeExtras.religion || prev.religion,
        address: activeExtras.address || prev.address,
        alternateMobile: activeExtras.alternateMobile || prev.alternateMobile,
        emergencyContact: activeExtras.emergencyContact || prev.emergencyContact,
        medicalHistory: activeExtras.medicalHistory || prev.medicalHistory,
      }));

      if (resolvedPatientId) {
        linkedSourceRef.current = 'rebook';
        setSelectedExistingId(resolvedPatientId);
      } else {
        linkedSourceRef.current = null;
        setSelectedExistingId(null);
        fetchPatientId();
      }

      setFormData(prev => ({
        ...prev,
        ...patientFields,
        ...appointmentFields,
        patientId: resolvedPatientId || prev.patientId,
      }));
    } else {
      linkedSourceRef.current = null;
      setSelectedExistingId(null);
      fetchPatientId();
    }
  }, [initialData, location.state]);

  const fetchFreshPatientId = async ({ notify = false, unlink = false } = {}) => {
    try {
      const orgId = user?.organizationId?._id || user?.organizationId || user?.organization?._id;
      if (!orgId) return null;
      const response = await api.get(`/patients/generate-id?organizationId=${orgId}`);
      if (response.data && response.data.patientId) {
        generatedPatientIdRef.current = response.data.patientId;
        if (unlink) {
          linkedSourceRef.current = null;
          selectedExistingIdRef.current = null;
          setSelectedExistingId(null);
        }
        setFormData(prev => ({ ...prev, patientId: response.data.patientId }));
        if (notify) {
          toast.info(`Generated Patient ID: ${response.data.patientId}`);
        }
        return response.data.patientId;
      }
    } catch (error) {
      console.error('Error fetching patient ID:', error);
      if (notify) {
        toast.error('Failed to generate patient ID');
      }
    }
    return null;
  };

  const getNextNewPatientId = (currentPatientId = '') => {
    const candidate = generatedPatientIdRef.current;
    if (candidate && candidate !== 'Loading...' && candidate !== currentPatientId) {
      return candidate;
    }
    fetchFreshPatientId();
    return candidate && candidate !== 'Loading...' && candidate !== currentPatientId ? candidate : 'Loading...';
  };

  const handleRegenerateId = async () => {
    if ((formData.phone || '').length === 10 && selectedExistingId) {
      suppressAutoLinkPhoneRef.current = formData.phone;
    }
    await fetchFreshPatientId({ notify: true, unlink: true });
  };

  const fetchPatientId = () => fetchFreshPatientId();

  // Handle click outside to close name suggestions dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (nameSearchRef.current && !nameSearchRef.current.contains(event.target)) {
        setShowNameSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Search existing patients when typing in Full Name field
  useEffect(() => {
    if (selectedExistingId) {
      setNameSearchResults([]);
      setShowNameSuggestions(false);
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      if (formData.fullName.trim().length >= 2) {
        try {
          const response = await api.get('/patients', { params: { search: formData.fullName, limit: 8 } });
          const foundPatients = response.data?.patients || (Array.isArray(response.data) ? response.data : []);
          setNameSearchResults(foundPatients);
          setShowNameSuggestions(true);
        } catch (error) {
          console.error('Search patients failed:', error);
        }
      } else {
        setNameSearchResults([]);
        setShowNameSuggestions(false);
      }
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [formData.fullName, selectedExistingId]);

  const handleSelectPatientByName = (p) => {
    const { resolvedPatientId, patientFields, activeExtras } = buildPatientPrefillPatch(p);
    suppressAutoLinkPhoneRef.current = null;
    linkedSourceRef.current = 'name';
    const nextId = resolvedPatientId || p.patientId || p._id;
    selectedExistingIdRef.current = nextId;
    setSelectedExistingId(nextId);

    setActiveExtraFields(prev => ({
      ...prev,
      email: activeExtras.email || prev.email,
      bloodGroup: activeExtras.bloodGroup || prev.bloodGroup,
      religion: activeExtras.religion || prev.religion,
      address: activeExtras.address || prev.address,
      alternateMobile: activeExtras.alternateMobile || prev.alternateMobile,
      emergencyContact: activeExtras.emergencyContact || prev.emergencyContact,
      medicalHistory: activeExtras.medicalHistory || prev.medicalHistory,
    }));

    setFormData(prev => ({
      ...prev,
      ...patientFields,
      patientId: resolvedPatientId || prev.patientId,
    }));
    setNameSearchResults([]);
    setShowNameSuggestions(false);
    toast.info(`Using existing record for ${patientFields.fullName}`);
  };

  const fetchDoctors = async () => {
    try {
      const response = await api.get('/doctors?limit=100'); // Fetch a reasonable amount for the dropdown
      // Handle both array (legacy) and object (paginated) responses
      if (response.data && response.data.doctors && Array.isArray(response.data.doctors)) {
        setDoctors(response.data.doctors);
      } else if (Array.isArray(response.data)) {
        setDoctors(response.data);
      }
    } catch (error) {
      console.error('Error fetching doctors:', error);
    }
  };

  // Gender auto-selection based on Designation
  useEffect(() => {
    const des = formData.designation.toUpperCase().replace('.', '');
    if (['MR', 'SHRI'].includes(des)) {
      setFormData(prev => ({ ...prev, gender: 'Male' }));
    } else if (['MS', 'MRS', 'MISS', 'SMT'].includes(des)) {
      setFormData(prev => ({ ...prev, gender: 'Female' }));
    }
  }, [formData.designation]);

  const fetchAvailableSlots = async () => {
    if (!formData.doctor || !formData.appointmentDate) return;
    setIsFetchingSlots(true);
    setAvailableSlots([]);
    setSlotError('');
    try {
      const response = await api.get(`/doctors/${formData.doctor}/slots?date=${formData.appointmentDate}&allowPast=true`);
      const data = response.data;
      if (response.status === 200 && data.available && data.slots && data.slots.length > 0) {
        setAvailableSlots(data.slots);
      } else if (data.message) {
        setSlotError(data.message);
      } else {
        setSlotError('No slots available');
      }
    } catch (error) {
      console.error('Error fetching slots:', error);
      setSlotError('Failed to load slots');
    } finally {
      setIsFetchingSlots(false);
    }
  };

  useEffect(() => {
    if (formData.doctor && formData.appointmentDate) {
      fetchAvailableSlots();
    }
  }, [formData.doctor, formData.appointmentDate]);

  // Auto-select doctor if single doctor, or normalize prefilled doctorId/name and matching department
  useEffect(() => {
    if (!doctors || doctors.length === 0) return;
    if (doctors.length === 1 && !formData.doctor) {
      const singleDoc = doctors[0];
      setFormData(prev => ({
        ...prev,
        doctor: singleDoc._id,
        department: singleDoc.specialization || ''
      }));
      return;
    }
    if (formData.doctor) {
      const rawDoc = String(formData.doctor).trim().toLowerCase();
      const matched =
        doctors.find(d => d._id === formData.doctor) ||
        doctors.find(
          d =>
            String(d.doctorId || '').trim().toLowerCase() === rawDoc ||
            String(d.name || '').replace(/^Dr\.?\s*/i, '').trim().toLowerCase() === rawDoc.replace(/^Dr\.?\s*/i, '')
        );
      if (matched) {
        const targetDept = matched.specialization || '';
        if (formData.doctor !== matched._id || (formData.department && formData.department !== targetDept)) {
          setFormData(prev => ({
            ...prev,
            doctor: matched._id,
            department: targetDept
          }));
        }
      }
    }
  }, [doctors, formData.doctor]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    let extraUpdates = {};

    if (name === 'fullName' && selectedExistingId) {
      // Keep the shared phone number intact and prevent auto-reverting to the previous patient
      if ((formData.phone || '').length === 10) {
        suppressAutoLinkPhoneRef.current = formData.phone;
      }
      linkedSourceRef.current = null;
      selectedExistingIdRef.current = null;
      setSelectedExistingId(null);
      extraUpdates.patientId = getNextNewPatientId(formData.patientId);
    }

    if (name === 'gender') {
      const g = (value || '').toLowerCase();
      const currentDes = (formData.designation || '').toUpperCase().replace(/\./g, '');
      if (g === 'female' && (currentDes === 'MR' || currentDes === 'SHRI')) {
        extraUpdates.designation = 'MS.';
      } else if (g === 'male' && ['MS', 'MRS', 'MISS', 'SMT'].includes(currentDes)) {
        extraUpdates.designation = 'MR.';
      }
    }

    if (name === 'fullName' && value) {
      const firstWord = value.trim().split(/\s+/)[0]?.toUpperCase()?.replace(/\./g, '');
      if (['MISS', 'MRS', 'MS', 'SMT'].includes(firstWord)) {
        extraUpdates.designation = firstWord === 'MISS' ? 'MISS' : `${firstWord}.`;
        extraUpdates.gender = 'Female';
      } else if (['MR', 'SHRI'].includes(firstWord)) {
        extraUpdates.designation = `${firstWord}.`;
        extraUpdates.gender = 'Male';
      } else if (['DR', 'PROF'].includes(firstWord)) {
        extraUpdates.designation = `${firstWord}.`;
      }
    }

    if (name === 'department') {
      const currentDoc = doctors.find(d => d._id === formData.doctor);
      if (value && currentDoc && currentDoc.specialization !== value) {
        extraUpdates.doctor = '';
        extraUpdates.appointmentTime = '';
        setAvailableSlots([]);
        setSlotError('');
      }
    }

    setFormData(prev => ({ ...prev, [name]: value, ...extraUpdates }));
    if (name === 'doctor' || name === 'appointmentDate') {
      setAvailableSlots([]);
      setSlotError('');
      setFormData(prev => ({ ...prev, appointmentTime: '' }));
    }
  };

  const handleFullNameBlur = () => {
    if (formData.fullName) {
      const { cleanFullName, designation } = extractCleanNameAndDesignation({
        fullName: formData.fullName,
        designation: formData.designation,
        gender: formData.gender
      });
      if (cleanFullName && cleanFullName !== formData.fullName) {
        setFormData(prev => ({
          ...prev,
          fullName: cleanFullName,
          designation: designation || prev.designation
        }));
      }
    }
  };

  selectedExistingIdRef.current = selectedExistingId;
  fullNameRef.current = formData.fullName;

  // Real-time Patient Lookup by Phone (depends strictly on phone so editing name does not revert link)
  useEffect(() => {
    let cancelled = false;
    const checkPhone = async () => {
      if (formData.phone.length === 10) {
        setIsCheckingPhone(true);
        try {
          const res = await api.get(`/patients/by-mobile/${formData.phone}`);
          if (cancelled) return;
          let patients = [];
          if (res.data && Array.isArray(res.data)) {
            patients = res.data;
          } else if (res.data && typeof res.data === 'object' && (res.data._id || res.data.patientId)) {
            patients = [res.data];
          }

          if (patients.length > 0) {
            const lookupResult = resolvePhoneLookupAction({
              patients,
              currentFullName: fullNameRef.current,
              currentSelectedId: selectedExistingIdRef.current,
              suppressedPhone: suppressAutoLinkPhoneRef.current,
              phone: formData.phone,
            });
            setExistingPatients(lookupResult.existingPatients);

            if (lookupResult.action === 'select' && lookupResult.matchedPatient) {
              handleUseExistingPatient(lookupResult.matchedPatient, 'phone');
            } else if (lookupResult.action === 'prompt') {
              toast.info(`Found ${lookupResult.existingPatients.length} patients on this number. Select who to book for or register a new patient.`);
            }
          } else {
            setExistingPatients([]);
          }
        } catch (err) {
          if (!cancelled) setExistingPatients([]);
        } finally {
          if (!cancelled) setIsCheckingPhone(false);
        }
      } else {
        suppressAutoLinkPhoneRef.current = null;
        setExistingPatients([]);
        if (selectedExistingIdRef.current && linkedSourceRef.current === 'phone') {
          linkedSourceRef.current = null;
          selectedExistingIdRef.current = null;
          setSelectedExistingId(null);
          setFormData(prev => ({
            ...prev,
            patientId: getNextNewPatientId(prev.patientId),
          }));
        }
      }
    };
    checkPhone();
    return () => {
      cancelled = true;
    };
  }, [formData.phone]);

  const handleUseExistingPatient = (p, source = 'manual') => {
    const { resolvedPatientId, patientFields, activeExtras } = buildPatientPrefillPatch(p);
    linkedSourceRef.current = source;
    setSelectedExistingId(resolvedPatientId || p.patientId || p._id);

    // Automatically enable any extra fields present on this patient
    setActiveExtraFields(prev => ({
      ...prev,
      email: activeExtras.email || prev.email,
      bloodGroup: activeExtras.bloodGroup || prev.bloodGroup,
      religion: activeExtras.religion || prev.religion,
      address: activeExtras.address || prev.address,
      alternateMobile: activeExtras.alternateMobile || prev.alternateMobile,
      emergencyContact: activeExtras.emergencyContact || prev.emergencyContact,
      medicalHistory: activeExtras.medicalHistory || prev.medicalHistory,
    }));

    if (source !== 'phone') {
      suppressAutoLinkPhoneRef.current = null;
    }
    const { phone: _ignorePhone, ...fieldsWithoutPhone } = patientFields;
    setFormData(prev => ({
      ...prev,
      ...fieldsWithoutPhone,
      patientId: resolvedPatientId || prev.patientId,
    }));
    toast.info(`Using existing record for ${patientFields.fullName}`);
  };

  const handleRegisterNewPatient = () => {
    if ((formData.phone || '').length === 10) {
      suppressAutoLinkPhoneRef.current = formData.phone;
    }
    linkedSourceRef.current = null;
    selectedExistingIdRef.current = null;
    setSelectedExistingId(null);
    setActiveExtraFields({
      email: false,
      bloodGroup: false,
      religion: false,
      address: false,
      alternateMobile: false,
      emergencyContact: false,
      medicalHistory: false,
    });
    const nextPatientId = getNextNewPatientId(formData.patientId);
    setFormData(prev => ({
      ...prev,
      fullName: '',
      age: '',
      ageType: 'Year',
      email: '',
      bloodGroup: '',
      religion: '',
      address: '',
      city: '',
      state: '',
      zip: '',
      alternateMobile: '',
      emergencyContact: '',
      emergencyPhone: '',
      allergies: '',
      pastMedicalHistory: '',
      patientId: nextPatientId,
    }));
    toast.success("Ready to register a new patient on this mobile number.");
  };

  const handleClearLinkedPatient = () => {
    suppressAutoLinkPhoneRef.current = null;
    linkedSourceRef.current = null;
    selectedExistingIdRef.current = null;
    setSelectedExistingId(null);
    setExistingPatients([]);
    setFormData(prev => ({
      ...prev,
      fullName: '',
      age: '',
      phone: '',
      patientId: getNextNewPatientId(prev.patientId),
    }));
    toast.success("Patient linkage cleared.");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setIsLoading(true);
    try {
      const orgId = user?.organizationId?._id || user?.organizationId || user?.organization?._id;
      if (!orgId) {
        toast.error('Organization information not found. Please log in again.');
        setIsLoading(false);
        return;
      }

      const selectedDoctor = doctors.find(d => d._id === formData.doctor || d.doctorId === formData.doctor);
      const { cleanFullName, designation: finalDes } = extractCleanNameAndDesignation({
        fullName: formData.fullName,
        designation: formData.designation,
        gender: formData.gender
      });
      const { firstName, middleName, lastName } = splitPatientFullName(cleanFullName);

      if (initialData?.id) {
        const res = await api.patch(`/appointments/${initialData.id}/reschedule`, {
          appointmentDate: formData.appointmentDate,
          appointmentTime: formData.appointmentTime || '',
          doctorId: formData.doctor || '',
          doctorName: selectedDoctor ? selectedDoctor.name : '',
          specialty: selectedDoctor ? selectedDoctor.specialization : 'General',
          reason: formData.symptoms || '',
          notes: formData.notes || '',
          noteTitle: formData.noteTitle || 'Rescheduled Appointment Note',
          notePriority: formData.notePriority || 'medium',
          noteType: formData.noteType || 'appointment',
          sendWhatsAppToPatient: sendWhatsApp,
          sendWhatsAppToDoctor: sendWhatsAppToDoctor,
        });
        toast.success('Appointment rescheduled successfully!');
        if (onSuccess) await onSuccess(res.data);
        if (onClose) onClose();
        return;
      }

      const paymentStatus = formData.paymentMode === 'Pending' ? 'pending' : 'paid';
      const paymentMethod = formData.paymentMode === 'Pending' ? 'N/A' : formData.paymentMode;

      const appointmentData = {
        organizationId: orgId,
        patientId: selectedExistingId || formData.patientId,
        isNewPatient: !selectedExistingId,
        doctorId: formData.doctor,
        doctorName: selectedDoctor ? selectedDoctor.name : '',
        specialty: selectedDoctor ? selectedDoctor.specialization : 'General',
        date: formData.appointmentDate,
        time: formData.appointmentTime,
        patientDetails: {
          designation: finalDes || formData.designation || 'MR.',
          firstName: firstName,
          middleName: middleName,
          lastName: lastName,
          fullName: cleanFullName,
          age: formData.age,
          ageType: formData.ageType,
          gender: formData.gender,
          phone: formData.phone,
          email: formData.email,
          address: formData.address,
          city: formData.city,
          state: formData.state,
          zip: formData.zip,
          bloodGroup: formData.bloodGroup,
          religion: formData.religion || '',
          alternateMobile: formData.alternateMobile,
          emergencyContact: formData.emergencyContact,
          emergencyPhone: formData.emergencyPhone,
          allergies: formData.allergies,
          pastMedicalHistory: formData.pastMedicalHistory,
        },
        reason: formData.symptoms,
        symptoms: formData.symptoms,
        notes: formData.notes || '',
        noteTitle: formData.noteTitle || 'Appointment Note',
        noteHtml: formData.noteHtml || '',
        noteStatus: formData.noteStatus || 'draft',
        noteDateTime: formData.noteDateTime || undefined,
        noteEditorRole: formData.noteEditorRole || 'Editor',
        noteMedicalCodes: formData.noteMedicalCodes || [],
        noteAttachments: formData.noteAttachments || [],
        noteSignatureSnapshot: formData.noteSignatureSnapshot || null,
        noteTags: formData.noteTags || [],
        notePriority: formData.notePriority || 'medium',
        noteType: formData.noteType || 'appointment',
        skipBilling: formData.skipBilling || false,
        sendWhatsApp: sendWhatsApp,
        sendWhatsAppToDoctor: sendWhatsAppToDoctor,
        paymentStatus,
        paymentMethod,
        status: 'confirmed'
      };

      const response = await api.post('/appointments/book-patient', appointmentData);

      if (response.status === 200 || response.status === 201) {
        toast.success('Appointment booked successfully!');
        const patientIdStr = response.data?.patientDbId || response.data?.patientId;
        if (onSuccess) await onSuccess(response.data);
        if (onClose) onClose();

        if (!isDashboardIntegrated && !onClose) {
          if (patientIdStr) {
            const basePath = ['receptionist', 'doctor'].includes((user?.role || '').toLowerCase()) ? '/receptionist' : '/admin';
            navigate(`${basePath}/patient/${patientIdStr}`);
          } else if (['receptionist', 'doctor'].includes((user?.role || '').toLowerCase())) {
            navigate('/receptionist/appointments');
          } else {
            navigate('/admin-dashboard');
          }
        }
      } else {
        toast.error('Failed to create appointment');
      }
    } catch (error) {
      console.error('Error creating appointment:', error);
      toast.error(error.response?.data?.message || 'Failed to create appointment');
    } finally {
      setIsLoading(false);
    }
  };

  const departments = [...new Set(doctors.map(d => d.specialization).filter(Boolean))];
  const selectedDoctor = doctors.find(d => d._id === formData.doctor || d.doctorId === formData.doctor);
  const doctorHasPhone = Boolean(selectedDoctor?.phone || selectedDoctor?.mobile);

  return (
    <>
      <MobileAppointmentWizard
        formData={formData}
        setFormData={setFormData}
        handleChange={handleChange}
        handleSubmit={handleSubmit}
        doctors={doctors}
        departments={departments}
        selectedDoctor={selectedDoctor}
        doctorHasPhone={doctorHasPhone}
        selectedExistingId={selectedExistingId}
        setSelectedExistingId={setSelectedExistingId}
        existingPatients={existingPatients}
        setExistingPatients={setExistingPatients}
        isCheckingPhone={isCheckingPhone}
        handleUseExistingPatient={handleUseExistingPatient}
        handleRegisterNewPatient={handleRegisterNewPatient}
        onClearLinkedPatient={handleClearLinkedPatient}
        nameSearchResults={nameSearchResults}
        showNameSuggestions={showNameSuggestions}
        handleSelectPatientByName={handleSelectPatientByName}
        handleFullNameBlur={handleFullNameBlur}
        nameSearchRef={nameSearchRef}
        handleRegenerateId={handleRegenerateId}
        generatedPatientId={generatedPatientIdRef.current}
        activeExtraFields={activeExtraFields}
        toggleExtraField={toggleExtraField}
        availableSlots={availableSlots}
        isFetchingSlots={isFetchingSlots}
        slotError={slotError}
        sendWhatsApp={sendWhatsApp}
        setSendWhatsApp={setSendWhatsApp}
        sendWhatsAppToDoctor={sendWhatsAppToDoctor}
        setSendWhatsAppToDoctor={setSendWhatsAppToDoctor}
        skipBilling={formData.skipBilling}
        setSkipBilling={(val) => setFormData((prev) => ({ ...prev, skipBilling: val }))}
        paymentMode={formData.paymentMode}
        setPaymentMode={(mode) => setFormData((prev) => ({ ...prev, paymentMode: mode }))}
        isLoading={isLoading}
        onBack={() => (onClose ? onClose() : navigate(-1))}
        isRebook={Boolean(location.state?.rebookData || initialData)}
      />

      <div className={`hidden md:block ${isDashboardIntegrated ? 'bg-transparent shadow-none border-none' : 'bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800'} overflow-hidden transition-all duration-500`}>
      {!isDashboardIntegrated && (
        <div className="bg-blue-600 px-6 py-4 flex justify-between items-center text-white">
          <h2 className="text-xl font-bold tracking-tight">Assign New Appointment</h2>
          <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-full transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* Interactive AI Agent Overlay */}
      {voiceAgent.isActive && (
        <div className="absolute inset-0 z-20 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md rounded-2xl flex flex-col items-center justify-center p-8 border border-blue-200 dark:border-blue-900 shadow-2xl">
          <button onClick={stopVoiceAgent} className="absolute top-4 right-4 p-2 text-gray-500 hover:text-red-500 rounded-full hover:bg-red-50 transition-colors">
             <X className="w-6 h-6" />
          </button>
          
          {voiceAgent.isListening ? (
             <div className="flex flex-col items-center animate-pulse">
                <div className="p-6 bg-blue-100 dark:bg-blue-900 rounded-full mb-4 shadow-[0_0_25px_rgba(59,130,246,0.6)]">
                  <Mic className="w-12 h-12 text-blue-600 dark:text-blue-300" />
                </div>
                <p className="text-blue-700 dark:text-blue-300 font-black text-2xl mb-1">Listening...</p>
                <p className="text-gray-500 text-sm">Speak clearly to answer the agent.</p>
             </div>
          ) : voiceAgent.isThinking ? (
             <div className="flex flex-col items-center mb-4">
                <Loader2 className="w-12 h-12 text-purple-600 animate-spin mb-4" />
                <p className="text-purple-700 dark:text-purple-300 font-extrabold text-xl">AI is processing...</p>
             </div>
          ) : (
             <div className="flex flex-col items-center mb-4 hidden">
                <div className="p-6 bg-green-100 dark:bg-green-900 rounded-full mb-4 shadow-[0_0_15px_rgba(34,197,94,0.3)]">
                  <Mic className="w-12 h-12 text-green-600 dark:text-green-300" />
                </div>
                <p className="text-green-700 dark:text-green-300 font-extrabold text-2xl mb-1">Agent is Speaking...</p>
             </div>
          )}

          <div className="max-w-xl text-center mt-6 p-5 bg-blue-50 dark:bg-blue-900/20 rounded-2xl border border-blue-100 dark:border-blue-800 w-full shadow-inner transform transition-all hover:scale-105">
             <p className="text-xl text-blue-900 dark:text-blue-100 font-bold italic">"{voiceAgent.message}"</p>
          </div>

          <div className="mt-8 grid grid-cols-2 md:grid-cols-3 gap-3 w-full max-w-2xl text-sm">
             {[
               { key: 'fullName', label: 'Full Name' },
               { key: 'age', label: 'Age / Dob' },
               { key: 'phone', label: 'Mobile' },
               { key: 'gender', label: 'Gender' },
               { key: 'symptoms', label: 'Symptoms' }
             ].map(field => (
               <div key={field.key} className={`flex justify-between items-center p-3 rounded-lg border shadow-sm transition-colors ${
                 voiceAgent.state[field.key] ? 'bg-green-50 border-green-200 dark:bg-green-900/30 dark:border-green-800' : 'bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700'
               }`}>
                 <span className={`font-semibold ${voiceAgent.state[field.key] ? 'text-green-800 dark:text-green-300' : 'text-gray-500 dark:text-gray-400'}`}>
                   {field.label}
                 </span>
                 <span className="font-bold text-lg">{voiceAgent.state[field.key] ? '✅' : '⏳'}</span>
               </div>
             ))}
          </div>
          
          <button onClick={() => {
             toast.success('Agent gracefully stopped. Extracted fields preserved.');
             stopVoiceAgent();
          }} className="mt-8 px-6 py-2 bg-gray-200 text-gray-700 font-bold rounded-lg hover:bg-gray-300 transition-colors">
            Exit Early & Review Form
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className={`${isDashboardIntegrated ? 'p-8 sm:p-10' : 'p-6'} space-y-6 relative`}>
        {/* Row 1: Patient ID, Designation, Name, Age */}
        <div className="grid grid-cols-1 md:grid-cols-4 xl:grid-cols-6 gap-4 items-end">
          <div className="flex flex-col md:col-span-2 xl:col-span-1">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-gray-500 uppercase tracking-wider font-bold">Patient ID</label>
              <button
                type="button"
                onClick={handleRegenerateId}
                title="Generate next sequential ID"
                className="text-[10px] text-blue-600 hover:text-blue-800 dark:text-blue-400 flex items-center gap-0.5 font-bold cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" /> Auto
              </button>
            </div>
            <input
              type="text"
              name="patientId"
              value={formData.patientId}
              onChange={(e) => {
                const val = e.target.value;
                if (selectedExistingId) {
                  linkedSourceRef.current = null;
                  setSelectedExistingId(null);
                }
                setFormData(prev => ({ ...prev, patientId: val }));
              }}
              placeholder="e.g. 20261001"
              className="w-full border border-blue-400 dark:border-blue-500 p-2 rounded-lg text-sm font-bold text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-center tracking-wide"
            />
          </div>

          <div className="flex flex-col md:col-span-2 xl:col-span-1">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
              Designation
            </label>
            <div className="relative">
              <select
                name="designation"
                value={formData.designation}
                onChange={handleChange}
                className="w-full border border-blue-400 p-2.5 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 pr-8 bg-white dark:bg-gray-800"
              >
                <option value="MR.">MR.</option>
                <option value="MS.">MS.</option>
                <option value="MRS.">MRS.</option>
                <option value="MISS">MISS</option>
                <option value="SHRI">SHRI</option>
                <option value="SMT.">SMT.</option>
              </select>
              <ChevronDown className="w-4 h-4 absolute right-3 top-3.5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col md:col-span-2">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
              <span className="text-red-500 mr-1">*</span> Full Name
            </label>
            <input
              type="text"
              name="fullName"
              value={formData.fullName}
              onChange={handleChange}
              onBlur={handleFullNameBlur}
              placeholder="Enter full name"
              className="w-full border border-gray-300 p-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
              required
            />
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
              Age
            </label>
            <input
              type="number"
              name="age"
              value={formData.age}
              onChange={handleChange}
              placeholder="Age"
              className="w-full border border-gray-300 p-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
            />
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
              Type
            </label>
            <div className="relative">
              <select
                name="ageType"
                value={formData.ageType}
                onChange={handleChange}
                className="w-full border border-gray-300 p-2.5 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
              >
                <option value="Year">Year</option>
                <option value="Month">Month</option>
                <option value="Days">Days</option>
              </select>
              <ChevronDown className="w-4 h-4 absolute right-3 top-3.5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col md:col-span-2 xl:col-span-1">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
              Mobile Number
            </label>
            <input
              type="tel"
              name="phone"
              value={formData.phone}
              onChange={(e) => {
                const value = e.target.value.replace(/\D/g, '').slice(0, 10);
                setFormData(prev => ({ ...prev, phone: value }));
              }}
              placeholder="10 digit mobile number"
              className="w-full border border-gray-300 p-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
            />
            {isCheckingPhone && <div className="text-[10px] text-blue-500 mt-1 animate-pulse font-bold">Checking availability...</div>}
          </div>
        </div>

        {/* Registered Patients Switcher & New Patient on Same Number */}
        <PhonePatientSelector
          existingPatients={existingPatients}
          selectedExistingId={selectedExistingId}
          onSelectPatient={handleUseExistingPatient}
          onRegisterNewPatient={handleRegisterNewPatient}
          onDismiss={() => setExistingPatients([])}
          variant="desktop"
        />

        {/* Additional Patient Details (+ Add More) */}
        <div className="bg-slate-50/80 dark:bg-gray-800/50 p-4 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Additional Patient Details
              </span>
              <span className="text-[11px] text-gray-400 font-normal italic">(Click to add on-the-spot)</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleExtraField('email')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  activeExtraFields.email
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:border-blue-400'
                }`}
              >
                <Mail className="w-3 h-3 text-blue-500" />
                Email
                {activeExtraFields.email && <Check className="w-3 h-3 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => toggleExtraField('bloodGroup')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  activeExtraFields.bloodGroup
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:border-blue-400'
                }`}
              >
                <Droplet className="w-3 h-3 text-red-500" />
                Blood Group
                {activeExtraFields.bloodGroup && <Check className="w-3 h-3 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => toggleExtraField('address')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  activeExtraFields.address
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:border-blue-400'
                }`}
              >
                <MapPin className="w-3 h-3 text-emerald-500" />
                Address
                {activeExtraFields.address && <Check className="w-3 h-3 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => toggleExtraField('alternateMobile')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  activeExtraFields.alternateMobile
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:border-blue-400'
                }`}
              >
                <PhoneCall className="w-3 h-3 text-indigo-500" />
                Alt Mobile
                {activeExtraFields.alternateMobile && <Check className="w-3 h-3 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => toggleExtraField('emergencyContact')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  activeExtraFields.emergencyContact
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:border-blue-400'
                }`}
              >
                <ShieldAlert className="w-3 h-3 text-amber-500" />
                Emergency
                {activeExtraFields.emergencyContact && <Check className="w-3 h-3 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => toggleExtraField('medicalHistory')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  activeExtraFields.medicalHistory
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:border-blue-400'
                }`}
              >
                <FileText className="w-3 h-3 text-purple-500" />
                Medical / Allergies
                {activeExtraFields.medicalHistory && <Check className="w-3 h-3 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => toggleExtraField('religion')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                  activeExtraFields.religion
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:border-blue-400'
                }`}
              >
                <Sparkles className="w-3 h-3 text-amber-500" />
                Religion
                {activeExtraFields.religion && <Check className="w-3 h-3 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={addAllExtraFields}
                className="px-2 py-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 dark:text-blue-400 hover:underline cursor-pointer"
              >
                + Show All
              </button>
            </div>
          </div>

          {/* Active Field Inputs Grid */}
          {(activeExtraFields.email || activeExtraFields.bloodGroup || activeExtraFields.religion || activeExtraFields.alternateMobile || activeExtraFields.address || activeExtraFields.emergencyContact || activeExtraFields.medicalHistory) && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-gray-200 dark:border-gray-700">
              {activeExtraFields.email && (
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                      <Mail className="w-3 h-3 text-blue-500" /> Email Address
                    </label>
                    <button type="button" onClick={() => toggleExtraField('email')} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                  </div>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="patient@example.com"
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                  />
                </div>
              )}

              {activeExtraFields.bloodGroup && (
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                      <Droplet className="w-3 h-3 text-red-500" /> Blood Group
                    </label>
                    <button type="button" onClick={() => toggleExtraField('bloodGroup')} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                  </div>
                  <div className="relative">
                    <select
                      name="bloodGroup"
                      value={formData.bloodGroup}
                      onChange={handleChange}
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800 pr-8"
                    >
                      <option value="">Select Blood Group</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 absolute right-3 top-3 text-gray-400 pointer-events-none" />
                  </div>
                </div>
              )}

              {activeExtraFields.religion && (
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-500" /> Religion
                    </label>
                    <button type="button" onClick={() => toggleExtraField('religion')} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                  </div>
                  <div className="relative">
                    <select
                      name="religion"
                      value={formData.religion}
                      onChange={handleChange}
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800 pr-8"
                    >
                      <option value="">Select Religion</option>
                      {['Hindu', 'Muslim', 'Sikh', 'Christian', 'Jain', 'Buddhist', 'Other'].map(rel => (
                        <option key={rel} value={rel}>{rel}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 absolute right-3 top-3 text-gray-400 pointer-events-none" />
                  </div>
                </div>
              )}

              {activeExtraFields.alternateMobile && (
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                      <PhoneCall className="w-3 h-3 text-indigo-500" /> Alternate Mobile
                    </label>
                    <button type="button" onClick={() => toggleExtraField('alternateMobile')} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                  </div>
                  <input
                    type="tel"
                    name="alternateMobile"
                    value={formData.alternateMobile}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setFormData(prev => ({ ...prev, alternateMobile: value }));
                    }}
                    placeholder="Alternate 10-digit number"
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                  />
                </div>
              )}

              {activeExtraFields.emergencyContact && (
                <>
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3 text-amber-500" /> Emergency Person
                      </label>
                      <button type="button" onClick={() => toggleExtraField('emergencyContact')} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                    </div>
                    <input
                      type="text"
                      name="emergencyContact"
                      value={formData.emergencyContact}
                      onChange={handleChange}
                      placeholder="Relation / Name"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                    />
                  </div>
                  <div className="flex flex-col">
                    <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 font-bold flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3 text-amber-500" /> Emergency Phone
                    </label>
                    <input
                      type="tel"
                      name="emergencyPhone"
                      value={formData.emergencyPhone}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setFormData(prev => ({ ...prev, emergencyPhone: value }));
                      }}
                      placeholder="Emergency contact number"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                    />
                  </div>
                </>
              )}

              {activeExtraFields.address && (
                <>
                  <div className="flex flex-col md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-500" /> Street Address
                      </label>
                      <button type="button" onClick={() => toggleExtraField('address')} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                    </div>
                    <input
                      type="text"
                      name="address"
                      value={formData.address}
                      onChange={handleChange}
                      placeholder="Flat, House no., Building, Street"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                    />
                  </div>
                  <div className="flex flex-col">
                    <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 font-bold">City</label>
                    <input
                      type="text"
                      name="city"
                      value={formData.city}
                      onChange={handleChange}
                      placeholder="City"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                    />
                  </div>
                  <div className="flex flex-col">
                    <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 font-bold">State & PIN</label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        name="state"
                        value={formData.state}
                        onChange={handleChange}
                        placeholder="State"
                        className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                      />
                      <input
                        type="text"
                        name="zip"
                        value={formData.zip}
                        onChange={handleChange}
                        placeholder="PIN Code"
                        className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                      />
                    </div>
                  </div>
                </>
              )}

              {activeExtraFields.medicalHistory && (
                <>
                  <div className="flex flex-col md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                        <FileText className="w-3 h-3 text-purple-500" /> Past Medical History
                      </label>
                      <button type="button" onClick={() => toggleExtraField('medicalHistory')} className="text-gray-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                    </div>
                    <input
                      type="text"
                      name="pastMedicalHistory"
                      value={formData.pastMedicalHistory}
                      onChange={handleChange}
                      placeholder="e.g. Hypertension, Diabetes, Thyroid"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                    />
                  </div>
                  <div className="flex flex-col md:col-span-2">
                    <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 font-bold flex items-center gap-1 text-rose-500">
                      Known Allergies
                    </label>
                    <input
                      type="text"
                      name="allergies"
                      value={formData.allergies}
                      onChange={handleChange}
                      placeholder="e.g. Penicillin, Sulfa, Dust"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Row 2: Gender, Dept, Doctor, Date */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-center">
          <div>
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-2.5 flex items-center font-bold italic">
              Gender
            </label>
            <div className="flex items-center space-x-5">
              {['Male', 'Female', 'Other'].map(option => (
                <label key={option} className="flex items-center cursor-not-allowed group">
                  <div className="relative flex items-center">
                    <input
                      type="radio"
                      name="gender"
                      value={option}
                      checked={formData.gender === option}
                      readOnly
                      className="sr-only"
                    />
                    <div className={`w-5 h-5 rounded-full border-2 ${formData.gender === option ? 'border-blue-500 bg-blue-500/10' : 'border-gray-300'} flex items-center justify-center transition-all`}>
                      {formData.gender === option && <div className="w-2 h-2 rounded-full bg-blue-500 shadow-sm shadow-blue-500/50" />}
                    </div>
                  </div>
                  <span className={`ml-2 text-sm ${formData.gender === option ? 'text-gray-900 dark:text-white font-bold' : 'text-gray-400'}`}>
                    {option}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {doctors && doctors.length === 1 ? (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 font-bold">Department</label>
              <div className="w-full border border-gray-300 p-2.5 rounded-lg text-sm bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-gray-200 font-medium">
                {formData.department || 'General'}
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 font-bold">Department</label>
              <div className="relative">
                <select
                  name="department"
                  value={formData.department}
                  onChange={handleChange}
                  className="w-full border border-gray-300 p-2.5 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                >
                  <option value="">All Departments</option>
                  {departments.map(dept => <option key={dept} value={dept}>{dept}</option>)}
                </select>
                <ChevronDown className="w-4 h-4 absolute right-3 top-3.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
          )}

          {doctors && doctors.length === 1 ? (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
                Doctor
              </label>
              <div className="w-full border border-gray-300 p-2.5 rounded-lg text-sm bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-gray-200 font-medium">
                Dr. {doctors[0].name}
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
                Doctor
              </label>
              <div className="relative">
                <select
                  name="doctor"
                  value={formData.doctor}
                  onChange={handleChange}
                  className="w-full border border-gray-300 p-2.5 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800"
                >
                  <option value="">Select Doctor</option>
                  {doctors.filter(d => !formData.department || d.specialization === formData.department).map(doc => (
                    <option key={doc._id} value={doc._id}>Dr. {doc.name}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 absolute right-3 top-3.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
          )}

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
              Date
            </label>
            <div className="relative">
              <DateInput 
                name="appointmentDate" 
                value={formData.appointmentDate} 
                onChange={handleChange} 
                className="w-full border border-gray-300 p-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 pl-9 bg-white dark:bg-gray-800" 
              />
              <CalendarIcon className="w-4 h-4 text-gray-400 absolute left-3 top-3.5 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Row 3: Symptoms / Reason (Optional) */}
        <div>
          <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 font-bold flex items-center justify-between">
            <span>Symptoms / Reason for Visit <span className="text-gray-400 font-normal italic">(Optional)</span></span>
          </label>
          <textarea
            name="symptoms"
            value={formData.symptoms}
            onChange={handleChange}
            placeholder="E.g., Severe headache and fever for 2 days. Known allergy to penicillin."
            rows="2"
            className="w-full border border-gray-300 p-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 resize-none"
          ></textarea>
        </div>

          {/* Doctor Note Section */}
        <div className="bg-indigo-50/40 dark:bg-gray-800/60 p-4 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <label className="text-xs sm:text-sm font-bold text-gray-800 dark:text-gray-100 flex items-center gap-1.5">
                  Doctor's Notes
                  <span className="text-[11px] font-normal text-gray-500 italic">(Saved to Notes Page)</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenNotePopup}
              className="inline-flex items-center justify-center px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-sm shadow-indigo-600/20 gap-1.5 self-start sm:self-auto"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{formData.notes ? 'Edit Notes' : 'Notes'}</span>
            </button>
          </div>

          {/* Note Preview or Placeholder */}
          {formData.notes ? (
            <div className="bg-white dark:bg-gray-900 p-3 rounded-lg border border-indigo-200/80 dark:border-indigo-800/80 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  {formData.noteTitle || 'Appointment Note'}
                </span>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
                  {formData.notePriority || 'medium'}
                </span>
              </div>
              <p className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed line-clamp-3">
                {formData.notes}
              </p>
              <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1 border-t border-gray-100 dark:border-gray-800">
                <span className="text-emerald-600 font-semibold flex items-center gap-1">
                  ✓ Note will be saved to Notes Page
                </span>
                <button
                  type="button"
                  onClick={() => setFormData(prev => ({ ...prev, notes: '' }))}
                  className="text-red-500 hover:text-red-700 hover:underline"
                >
                  Clear Note
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              No note added yet. Click <span className="font-semibold text-indigo-600">"Notes"</span> to record doctor observations, clinical findings, or instructions.
            </p>
          )}
        </div>

        {/* Unified Simple Appointment Note Modal */}
        <QuickNoteModal
          isOpen={isNotePopupOpen}
          onClose={() => setIsNotePopupOpen(false)}
          noteScope="patient"
          patient={{
            _id: selectedExistingId || formData.patientId || undefined,
            fullName: formData.fullName,
            mobile: formData.phone,
            email: formData.email,
          }}
          initialValues={{
            title: formData.noteTitle || 'Appointment Note',
            note: formData.notes || '',
            contentHtml: formData.noteHtml || '',
            status: formData.noteStatus || 'draft',
            noteDateTime: formData.noteDateTime || undefined,
            editorRole: formData.noteEditorRole || 'Editor',
            medicalCodes: formData.noteMedicalCodes || [],
            attachments: formData.noteAttachments || [],
            signatureSnapshot: formData.noteSignatureSnapshot || null,
            tags: formData.noteTags || [],
            priority: formData.notePriority || 'medium',
            noteType: formData.noteType || 'appointment',
          }}
          onSaveDraft={handleSaveNotePopup}
        />

        {/* Skip Billing and Payment Mode Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center pt-2 border-t border-gray-100 dark:border-gray-800">
          {/* Skip Billing Checkbox */}
          <div className="flex items-center space-x-2.5 py-1">
            <label className="relative flex items-center cursor-pointer group">
              <input
                type="checkbox"
                name="skipBilling"
                checked={formData.skipBilling || false}
                onChange={(e) => setFormData(prev => ({ ...prev, skipBilling: e.target.checked }))}
                className="sr-only"
              />
              <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all ${formData.skipBilling ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 dark:border-gray-600 bg-transparent'}`}>
                {formData.skipBilling && (
                  <svg className="w-3.5 h-3.5 stroke-2 stroke-current" viewBox="0 0 24 24" fill="none">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </div>
              <span className="ml-2.5 text-sm font-bold text-gray-700 dark:text-gray-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                No Billing: Register patient and book appointment only
              </span>
            </label>
          </div>

          {/* Payment Mode Selector */}
          {!formData.skipBilling && (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1.5 flex items-center font-bold">
                Payment Mode
              </label>
              <div className="relative">
                <select
                  name="paymentMode"
                  value={formData.paymentMode}
                  onChange={handleChange}
                  className="w-full border border-gray-300 p-2.5 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-gray-800 font-semibold"
                >
                  <option value="Pending">Pending / Unpaid</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
                <ChevronDown className="w-4 h-4 absolute right-3 top-3.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
          )}
        </div>

        {/* Time Slots Section */}
        <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
          <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3 block">Available Slots</label>
          <div className="min-h-[80px]">
            {isFetchingSlots ? (
              <div className="flex items-center gap-2 text-xs text-blue-500 py-4 font-medium"><Loader2 className="w-5 h-5 animate-spin" /> Fetching latest availability...</div>
            ) : formData.doctor && formData.appointmentDate ? (
              availableSlots.length > 0 ? (
                <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-2.5">
                  {availableSlots.map(slot => {
                    const slotTime = typeof slot === 'object' ? slot.time : slot;
                    const isBooked = typeof slot === 'object' ? slot.isBooked : false;
                    const isPast = typeof slot === 'object' ? slot.isPast : false;
                    
                    return (
                      <button 
                        key={slotTime} 
                        type="button" 
                        disabled={isBooked}
                        onClick={() => setFormData(prev => ({
                          ...prev,
                          appointmentTime: prev.appointmentTime === slotTime ? '' : slotTime
                        }))}
                        className={`py-2 px-1 rounded-lg border text-[11px] font-bold transition-all ${
                          formData.appointmentTime === slotTime 
                            ? 'bg-blue-600 text-white border-blue-600 shadow-md transform scale-105' 
                            : isBooked
                              ? 'bg-gray-50 text-gray-300 border-gray-100 cursor-not-allowed opacity-50'
                              : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-blue-400 hover:text-blue-600'
                        }`}
                      >
                        {slotTime}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 bg-orange-50 dark:bg-orange-500/10 border border-orange-100 dark:border-orange-500/20 rounded-xl text-xs text-orange-600 dark:text-orange-400 font-bold">{slotError || 'No slots found for this selection.'}</div>
              )
            ) : (
              <div className="p-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-xl text-xs text-blue-600 dark:text-blue-400 italic">Please select both a doctor and a date to view current availability.</div>
            )}
          </div>
        </div>

        {/* WhatsApp Notification Options */}
        <div className="flex flex-col sm:flex-row gap-4 pt-4 border-t border-gray-100 dark:border-gray-800">
          {/* Option 1: Send Message to Patient */}
          <label className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
            <input
              type="checkbox"
              checked={sendWhatsApp}
              onChange={(e) => setSendWhatsApp(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <div className="flex flex-col">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300">Send Message to Patient</span>
              <span className="text-[10px] text-gray-400">Confirmation to {formData.phone || 'patient'}</span>
            </div>
          </label>

          {/* Option 2: Send Message to DR. */}
          <label className={`flex items-center gap-3 p-2 rounded-lg transition-colors ${
            !selectedDoctor
              ? 'opacity-60 cursor-not-allowed'
              : !doctorHasPhone
              ? 'opacity-70 cursor-not-allowed'
              : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}>
            <input
              type="checkbox"
              checked={sendWhatsAppToDoctor}
              disabled={!selectedDoctor || !doctorHasPhone}
              onChange={(e) => setSendWhatsAppToDoctor(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
            />
            <div className="flex flex-col">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1">
                Send Message to DR.
                {selectedDoctor && (
                  <span className="text-[11px] font-normal text-indigo-600 dark:text-indigo-400">
                    ({selectedDoctor.name})
                  </span>
                )}
              </span>
              <span className="text-[10px] text-gray-400">
                {!selectedDoctor
                  ? 'Select doctor from dropdown'
                  : !doctorHasPhone
                  ? `No phone number for ${selectedDoctor.name}`
                  : `Alert to ${selectedDoctor.phone || selectedDoctor.mobile}`}
              </span>
            </div>
          </label>
        </div>

        {/* Footer Actions */}
        <div className={`flex ${isDashboardIntegrated ? 'justify-end' : 'gap-4'} pt-6 border-t border-gray-100 dark:border-gray-800`}>
          {!isDashboardIntegrated && (
            <button 
              type="button" 
              onClick={onClose}
              className="flex-1 py-3 border border-gray-300 text-gray-700 dark:text-gray-300 rounded-xl font-bold hover:bg-gray-50 dark:hover:bg-gray-800 transition-all active:scale-95"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={isLoading}
            className={`${isDashboardIntegrated ? 'px-12 w-auto' : 'flex-[2]'} py-3 bg-blue-600 text-white rounded-xl font-extrabold hover:bg-blue-700 shadow-xl shadow-blue-600/30 transition-all active:scale-95 flex items-center justify-center disabled:opacity-50 disabled:shadow-none`}
          >
            {isLoading ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Save className="w-5 h-5 mr-2" />}
            {initialData?.id ? 'Update Appointment' : 'Book Appointment'}
          </button>
        </div>
      </form>
    </div>
    </>
  );
}
