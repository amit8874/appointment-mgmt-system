import React, { useState, useEffect } from 'react';
import { Plus, ChevronDown, Calendar as CalendarIcon, Loader2, Mic, MicOff, X, Clock, Star, Heart, RotateCcw, Mail, Droplet, MapPin, PhoneCall, ShieldAlert, FileText, Check, Sparkles } from 'lucide-react';
import api, { whatsappApi, clinicalNoteApi } from '../../services/api';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { extractCleanNameAndDesignation } from '../../utils/patientNameUtils';
import MobileAppointmentWizard from '../../components/doctor/MobileAppointmentWizard';

export default function HorizontalAppointmentForm({ doctors = [], onSuccess, openDoctorForm, initialData = null, limits, totalDoctors = 0 }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);
  const generatedPatientIdRef = React.useRef('Loading...');
  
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

  // Patient name autocomplete states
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
    appointmentDate: new Date().toISOString().split('T')[0],
    appointmentTime: '',
    symptoms: '',
    notes: '',
    noteTitle: 'Appointment Note',
    notePriority: 'medium',
    noteType: 'appointment',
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

  // Small Note Popup states
  const [isNotePopupOpen, setIsNotePopupOpen] = useState(false);
  const [noteForm, setNoteForm] = useState({
    title: 'Appointment Note',
    note: '',
    priority: 'medium',
    noteType: 'appointment'
  });
  const [isSavingNote, setIsSavingNote] = useState(false);

  const handleOpenNotePopup = () => {
    setNoteForm({
      title: formData.noteTitle || 'Appointment Note',
      note: formData.notes || '',
      priority: formData.notePriority || 'medium',
      noteType: formData.noteType || 'appointment'
    });
    setIsNotePopupOpen(true);
  };

  const handleSaveNotePopup = () => {
    if (!noteForm.note.trim()) {
      toast.warning('Please enter note text');
      return;
    }

    setFormData(prev => ({
      ...prev,
      notes: noteForm.note.trim(),
      noteTitle: noteForm.title || 'Appointment Note',
      notePriority: noteForm.priority || 'medium',
      noteType: noteForm.noteType || 'appointment'
    }));
    toast.success('Doctor note attached to appointment!');
    setIsNotePopupOpen(false);
  };

  const [activeExtraFields, setActiveExtraFields] = useState({
    email: false,
    bloodGroup: false,
    religion: false,
    address: false,
    alternateMobile: false,
    emergencyContact: false,
    medicalHistory: false,
  });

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

  const [bookingMode, setBookingMode] = useState('APPOINTMENT'); // Force APPOINTMENT mode to enable calendar and slots
  const [billingData, setBillingData] = useState({
    status: 'Pending',
    paymentMode: 'Pending'
  });
  const [sendWhatsApp, setSendWhatsApp] = useState(false);
  const [sendWhatsAppToDoctor, setSendWhatsAppToDoctor] = useState(false);
  const [skipBilling, setSkipBilling] = useState(false);

  const [availableSlots, setAvailableSlots] = useState([]);
  const [categorizedSlots, setCategorizedSlots] = useState({ morning: [], afternoon: [], evening: [] });
  const [isFetchingSlots, setIsFetchingSlots] = useState(false);
  const [slotError, setSlotError] = useState('');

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

  // Handle initialData for re-appointments or pre-filled forms
  useEffect(() => {
    if (initialData) {
      const { cleanFullName, designation } = extractCleanNameAndDesignation(initialData);
      setFormData(prev => ({
        ...prev,
        patientId: initialData.patientId || prev.patientId,
        designation: designation || prev.designation || 'MR.',
        fullName: cleanFullName,
        age: initialData.age || initialData.patientAge || '',
        ageType: initialData.ageType || 'Year',
        gender: initialData.gender
          ? (initialData.gender.charAt(0).toUpperCase() + initialData.gender.slice(1).toLowerCase())
          : 'Male',
        phone: initialData.phone || initialData.patientPhone || '',
        department: initialData.department || initialData.specialty || '',
        doctor: initialData.doctor || initialData.doctorId || '',
        symptoms: initialData.symptoms || initialData.reason || '',
      }));
      // Use the existing patient record (don't generate a new patient ID)
      if (initialData.patientId) {
        setSelectedExistingId(initialData.patientId);
      }
    }
  }, [initialData]);

  useEffect(() => {
    const fetchPatientId = async () => {
      // If we already have a patient ID from initialData (re-appointment), don't fetch a new one
      if (initialData && initialData.patientId) return;
      
      try {
        const orgId = user?.organizationId?._id || user?.organizationId || user?.organization?._id;
        if (!orgId) return;
        const response = await api.get(`/patients/generate-id?organizationId=${orgId}`);
        if (response.data && response.data.patientId) {
          generatedPatientIdRef.current = response.data.patientId;
          setFormData(prev => ({ ...prev, patientId: response.data.patientId }));
        }
      } catch (error) {
        console.error('Error fetching patient ID:', error);
      }
    };
    fetchPatientId();
  }, [user, initialData]);

  const handleRegenerateId = async () => {
    try {
      const orgId = user?.organizationId?._id || user?.organizationId || user?.organization?._id;
      if (!orgId) return;
      const response = await api.get(`/patients/generate-id?organizationId=${orgId}`);
      if (response.data && response.data.patientId) {
        generatedPatientIdRef.current = response.data.patientId;
        setSelectedExistingId(null);
        setFormData(prev => ({ ...prev, patientId: response.data.patientId }));
        toast.info(`Generated Patient ID: ${response.data.patientId}`);
      }
    } catch (error) {
      console.error('Error generating patient ID:', error);
      toast.error('Failed to generate patient ID');
    }
  };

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
    setSelectedExistingId(p.patientId || p._id);
    const { cleanFullName, designation } = extractCleanNameAndDesignation(p);
    
    setActiveExtraFields(prev => ({
      ...prev,
      email: !!p.email || prev.email,
      bloodGroup: !!p.bloodGroup || prev.bloodGroup,
      religion: !!p.religion || prev.religion,
      address: !!(p.address || p.city || p.state || p.zip) || prev.address,
      alternateMobile: !!(p.alternateMobile || p.alternatePhone) || prev.alternateMobile,
      emergencyContact: !!(p.emergencyContact || p.emergencyPhone) || prev.emergencyContact,
      medicalHistory: !!(p.pastMedicalHistory || p.allergies) || prev.medicalHistory,
    }));

    setFormData(prev => ({
      ...prev,
      fullName: cleanFullName,
      designation: designation,
      age: p.age || '',
      ageType: p.ageType || 'Year',
      gender: p.gender || 'Male',
      phone: p.mobile || p.contactNumber || p.phone || '',
      patientId: p.patientId || prev.patientId,
      email: p.email || '',
      address: p.address || '',
      city: p.city || '',
      state: p.state || '',
      zip: p.zip || '',
      bloodGroup: p.bloodGroup || '',
      religion: p.religion || '',
      alternateMobile: p.alternateMobile || p.alternatePhone || '',
      emergencyContact: p.emergencyContact || '',
      emergencyPhone: p.emergencyPhone || '',
      allergies: p.allergies || '',
      pastMedicalHistory: p.pastMedicalHistory || '',
    }));
    setNameSearchResults([]);
    setShowNameSuggestions(false);
    toast.info(`Using existing record for ${cleanFullName}`);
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

  // Auto-select doctor and department if there is only a single doctor in the clinic
  useEffect(() => {
    if (doctors && doctors.length === 1) {
      const singleDoc = doctors[0];
      setFormData(prev => ({
        ...prev,
        doctor: singleDoc._id,
        department: singleDoc.specialization || ''
      }));
    }
  }, [doctors]);

  // Live-sync fields from "Hey Oviaan" Voice Agent into the New Appointment form
  useEffect(() => {
    const handleOviaanFormSync = (event) => {
      const draft = event.detail;
      if (!draft || draft.type !== 'patient_registration' || !draft.data) return;
      const d = draft.data;

      const matchedDoc = doctors.find(
        (doc) =>
          (d.doctorMongoId && doc._id === d.doctorMongoId) ||
          (d.doctorName && doc.name?.toLowerCase().includes(d.doctorName.toLowerCase()))
      );

      setFormData((prev) => ({
        ...prev,
        designation: d.designation || prev.designation,
        fullName: [d.firstName, d.lastName].filter(Boolean).join(' ').trim() || prev.fullName,
        age: d.age !== undefined && d.age !== null ? String(d.age) : prev.age,
        ageType: d.ageType || prev.ageType,
        gender: d.gender || prev.gender,
        phone: d.phone || prev.phone,
        doctor: matchedDoc?._id || prev.doctor,
        department: d.department || matchedDoc?.specialization || prev.department,
        appointmentDate: d.appointmentDate || prev.appointmentDate,
        appointmentTime: d.appointmentTime || prev.appointmentTime,
        symptoms: d.symptoms || prev.symptoms,
        notes: d.notes !== undefined ? d.notes : prev.notes,
        noteTitle: d.noteTitle || prev.noteTitle,
        notePriority: d.notePriority || prev.notePriority,
        noteType: d.noteType || prev.noteType,
      }));

      if (d.skipBilling !== undefined) setSkipBilling(Boolean(d.skipBilling));
      if (d.sendWhatsApp !== undefined) setSendWhatsApp(Boolean(d.sendWhatsApp));
      if (d.sendWhatsAppToDoctor !== undefined) setSendWhatsAppToDoctor(Boolean(d.sendWhatsAppToDoctor));
      if (d.paymentMode) {
        const normalizedMode = d.skipBilling ? 'Pending' : d.paymentMode === 'N/A' ? 'Pending' : d.paymentMode;
        setBillingData((prev) => ({ ...prev, paymentMode: normalizedMode }));
      }
    };

    const handleOviaanDataUpdated = (event) => {
      if (event.detail?.type === 'patient_registered') {
        resetForm();
        if (onSuccess) onSuccess();
      }
    };

    window.addEventListener('oviaan:form-sync', handleOviaanFormSync);
    window.addEventListener('oviaan:data-updated', handleOviaanDataUpdated);
    return () => {
      window.removeEventListener('oviaan:form-sync', handleOviaanFormSync);
      window.removeEventListener('oviaan:data-updated', handleOviaanDataUpdated);
    };
  }, [doctors, onSuccess]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    
    let extraUpdates = {};
    if (name === 'fullName' && selectedExistingId) {
      setSelectedExistingId(null);
      extraUpdates = { patientId: generatedPatientIdRef.current };
    }

    // Gender changes should automatically synchronize the salutation/designation
    if (name === 'gender') {
      const g = (value || '').toLowerCase();
      const currentDes = (formData.designation || '').toUpperCase().replace(/\./g, '');
      if (g === 'female' && (currentDes === 'MR' || currentDes === 'SHRI')) {
        extraUpdates.designation = 'MS.';
      } else if (g === 'male' && ['MS', 'MRS', 'MISS', 'SMT'].includes(currentDes)) {
        extraUpdates.designation = 'MR.';
      }
    }

    // Full name typing with salutation/prefix should automatically select appropriate designation and gender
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

    setFormData(prev => ({ 
      ...prev, 
      [name]: value,
      ...extraUpdates
    }));
    
    if (name === 'doctor' || name === 'appointmentDate') {
      setAvailableSlots([]);
      setCategorizedSlots({ morning: [], afternoon: [], evening: [] });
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

  const fetchAvailableSlots = async () => {
    if (!formData.doctor || !formData.appointmentDate) return;
    setIsFetchingSlots(true);
    setAvailableSlots([]);
    setCategorizedSlots({ morning: [], afternoon: [], evening: [] });
    setSlotError('');
    try {
      const response = await api.get(`/doctors/${formData.doctor}/slots?date=${formData.appointmentDate}&allowPast=true`);
      const data = response.data;
      if (response.status === 200 && data.available && data.slots && data.slots.length > 0) {
        setAvailableSlots(data.slots);
        setCategorizedSlots(data.categorizedSlots || { morning: [], afternoon: [], evening: [] });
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
    } else {
      setAvailableSlots([]);
      setCategorizedSlots({ morning: [], afternoon: [], evening: [] });
    }
  }, [formData.doctor, formData.appointmentDate]);

  // Real-time Patient Lookup by Phone
  useEffect(() => {
    const checkPhone = async () => {
      if (formData.phone.length === 10) {
        // If already linked to an existing patient, skip re-lookup
        if (selectedExistingId) {
          return;
        }
        setIsCheckingPhone(true);
        try {
          const res = await api.get(`/patients/by-mobile/${formData.phone}`);
          let patients = [];
          if (res.data && Array.isArray(res.data)) {
            patients = res.data;
          } else if (res.data && typeof res.data === 'object' && (res.data._id || res.data.patientId)) {
            patients = [res.data];
          }

          if (patients.length > 0) {
            // Find best matching patient if full name is already entered, otherwise pick first patient
            const bestMatch = patients.find(p => {
              const pName = (p.fullName || `${p.firstName || ''} ${p.lastName || ''}`).trim().toLowerCase();
              return formData.fullName && pName && (pName.includes(formData.fullName.trim().toLowerCase()) || formData.fullName.trim().toLowerCase().includes(pName));
            }) || patients[0];

            // Auto-fill all patient details immediately into the form
            handleUseExistingPatient(bestMatch);

            // If more than 1 family member registered on this number, keep them available to switch
            if (patients.length > 1) {
              setExistingPatients(patients);
            } else {
              setExistingPatients([]);
            }
          } else {
            setExistingPatients([]);
          }
        } catch (err) {
          setExistingPatients([]);
        } finally {
          setIsCheckingPhone(false);
        }
      } else {
        setExistingPatients([]);
        if (selectedExistingId) {
          setSelectedExistingId(null);
        }
      }
    };
    checkPhone();
  }, [formData.phone, selectedExistingId]);

  const handleUseExistingPatient = (p) => {
    setSelectedExistingId(p.patientId || p._id);
    const { cleanFullName, designation } = extractCleanNameAndDesignation(p);

    setActiveExtraFields(prev => ({
      ...prev,
      email: !!p.email || prev.email,
      bloodGroup: !!p.bloodGroup || prev.bloodGroup,
      religion: !!p.religion || prev.religion,
      address: !!(p.address || p.city || p.state || p.zip) || prev.address,
      alternateMobile: !!(p.alternateMobile || p.alternatePhone) || prev.alternateMobile,
      emergencyContact: !!(p.emergencyContact || p.emergencyPhone) || prev.emergencyContact,
      medicalHistory: !!(p.pastMedicalHistory || p.allergies) || prev.medicalHistory,
    }));

    setFormData(prev => ({
      ...prev,
      fullName: cleanFullName,
      designation: designation,
      age: p.age || '',
      ageType: p.ageType || 'Year',
      gender: p.gender || 'Male',
      patientId: p.patientId || prev.patientId,
      email: p.email || '',
      address: p.address || '',
      city: p.city || '',
      state: p.state || '',
      zip: p.zip || '',
      bloodGroup: p.bloodGroup || '',
      religion: p.religion || '',
      alternateMobile: p.alternateMobile || p.alternatePhone || '',
      emergencyContact: p.emergencyContact || '',
      emergencyPhone: p.emergencyPhone || '',
      allergies: p.allergies || '',
      pastMedicalHistory: p.pastMedicalHistory || '',
    }));
    setExistingPatients([]);
    toast.info(`Using existing record for ${cleanFullName}`);
  };

  const handleRegisterNewPatient = () => {
    setSelectedExistingId(null);
    setExistingPatients([]);
    setFormData(prev => ({
      ...prev,
      fullName: '',
      age: '',
    }));
    toast.success("Proceeding with new patient registration.");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setIsLoading(true);
    try {
      const orgId = user?.organizationId?._id || user?.organizationId || user?.organization?._id;
      if (!orgId) {
        toast.error('Organization information not found. Please log in again.');
        return;
      }
      
      const selectedDoc = doctors.find(d => d._id === formData.doctor);
      
      const { cleanFullName, designation: finalDes } = extractCleanNameAndDesignation({
        fullName: formData.fullName,
        designation: formData.designation,
        gender: formData.gender
      });
      const nameParts = (cleanFullName || '').trim().split(/\s+/);
      const firstName = nameParts[0] || '';
      const lastName = nameParts.slice(1).join(' ') || '';
      
      if (bookingMode === 'WALK_IN') {
        const walkInData = {
          patientId: selectedExistingId || formData.patientId,
          isNewPatient: !selectedExistingId,
          designation: finalDes,
          firstName: firstName,
          lastName: lastName,
          fullName: cleanFullName,
          age: formData.age,
          ageType: formData.ageType,
          mobileNumber: formData.phone,
          gender: formData.gender || 'Male',
          department: formData.department || (selectedDoc ? selectedDoc.specialization : ''),
          date: formData.appointmentDate,
          time: formData.appointmentTime,
          doctorId: formData.doctor,
          doctorName: selectedDoc ? selectedDoc.name : '',
          symptoms: '',
          administrativeNotes: formData.notes || '',
          notes: formData.notes || '',
          noteTitle: formData.noteTitle || 'Appointment Note',
          notePriority: formData.notePriority || 'medium',
          noteType: formData.noteType || 'appointment',
          billingStatus: billingData.paymentMode === 'Pending' ? 'Pending' : 'Paid',
          paymentMode: billingData.paymentMode === 'Pending' ? 'N/A' : billingData.paymentMode,
          sendWhatsApp: sendWhatsApp,
          sendWhatsAppToDoctor: sendWhatsAppToDoctor,
          skipBilling: skipBilling,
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
        };

        const response = await api.post('/appointments/walk-in', walkInData);
        if (response.data.success) {
          toast.success(response.data.message);
          if (response.data.warning) toast.warn(response.data.warning);
          
          resetForm();
          if (onSuccess) onSuccess();
        }
      } else {
        const paymentStatus = billingData.paymentMode === 'Pending' ? 'pending' : 'paid';
        const paymentMethod = billingData.paymentMode === 'Pending' ? 'N/A' : billingData.paymentMode;

        // Standard Appointment
        const appointmentData = {
          organizationId: orgId,
          patientId: selectedExistingId || formData.patientId,
          isNewPatient: !selectedExistingId,
          doctorId: formData.doctor,
          doctorName: selectedDoc ? selectedDoc.name : '',
          specialty: selectedDoc ? selectedDoc.specialization : 'General',
          date: formData.appointmentDate,
          time: formData.appointmentTime,
          paymentStatus,
          paymentMethod,
          sendWhatsApp: sendWhatsApp,
          sendWhatsAppToDoctor: sendWhatsAppToDoctor,
          skipBilling: skipBilling,
          status: 'confirmed',
          patientDetails: {
            designation: finalDes,
            firstName: firstName,
            lastName: lastName,
            fullName: cleanFullName,
            age: formData.age,
            ageType: formData.ageType,
            gender: formData.gender || 'Male',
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
          reason: '',
          symptoms: '',
          notes: formData.notes || '',
          noteTitle: formData.noteTitle || 'Appointment Note',
          notePriority: formData.notePriority || 'medium',
          noteType: formData.noteType || 'appointment',
        };

        const response = await api.post('/appointments/book-patient', appointmentData);
        if (response.status === 200 || response.status === 201) {
          toast.success('Appointment booked successfully!');
          resetForm();
          
          const patientIdStr = response.data.patientDbId || response.data.patientId;
          if (patientIdStr) {
             const basePath = user?.role === 'receptionist' ? '/receptionist' : '/admin';
             navigate(`${basePath}/patient/${patientIdStr}`);
          } else {
             if (onSuccess) onSuccess();
          }
        }
      }
    } catch (error) {
      console.error('Error creating appointment:', error);
      toast.error(error.response?.data?.message || 'Failed to create appointment');
    } finally {
      setIsLoading(false);
    }
  };

  const resetForm = () => {
    setFormData(prev => ({
      ...prev,
      fullName: '',
      age: '',
      phone: '',
      symptoms: '',
      notes: '',
    noteTitle: 'Appointment Note',
    notePriority: 'medium',
    noteType: 'appointment',
      appointmentTime: '',
      patientId: generatedPatientIdRef.current,
      email: '',
      address: '',
      city: '',
      state: '',
      zip: '',
      bloodGroup: '',
      alternateMobile: '',
      emergencyContact: '',
      emergencyPhone: '',
      allergies: '',
      pastMedicalHistory: '',
    }));
    setActiveExtraFields({
      email: false,
      bloodGroup: false,
      address: false,
      alternateMobile: false,
      emergencyContact: false,
      medicalHistory: false,
    });
    setSelectedExistingId(null);
    setExistingPatients([]);
    setSendWhatsApp(false);
    setSendWhatsAppToDoctor(false);
    setSkipBilling(false);
  };

  const departments = [...new Set(doctors.map(d => d.specialization).filter(Boolean))];
  const selectedDoctor = doctors.find(d => d._id === formData.doctor || d.doctorId === formData.doctor);
  const doctorHasPhone = Boolean(selectedDoctor?.phone || selectedDoctor?.mobile);

  // Calculate if doctor limit is reached
  const isLimitReached = limits && typeof limits.doctors === 'number' && limits.doctors !== -1 && (totalDoctors >= limits.doctors);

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
        isLimitReached={isLimitReached}
        openDoctorForm={openDoctorForm}
        selectedExistingId={selectedExistingId}
        setSelectedExistingId={setSelectedExistingId}
        existingPatients={existingPatients}
        setExistingPatients={setExistingPatients}
        isCheckingPhone={isCheckingPhone}
        handleUseExistingPatient={handleUseExistingPatient}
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
        categorizedSlots={categorizedSlots}
        isFetchingSlots={isFetchingSlots}
        slotError={slotError}
        sendWhatsApp={sendWhatsApp}
        setSendWhatsApp={setSendWhatsApp}
        sendWhatsAppToDoctor={sendWhatsAppToDoctor}
        setSendWhatsAppToDoctor={setSendWhatsAppToDoctor}
        skipBilling={skipBilling}
        setSkipBilling={setSkipBilling}
        paymentMode={billingData.paymentMode}
        setPaymentMode={(mode) => setBillingData((prev) => ({ ...prev, paymentMode: mode }))}
        isLoading={isLoading}
        onBack={() => {
          if (typeof window.handleTabChange === 'function') window.handleTabChange('Dashboard');
          else navigate(-1);
        }}
        isRebook={Boolean(initialData)}
      />

      <div className="hidden md:block bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 w-full mb-6 relative">
      
      {/* Interactive AI Agent Overlay */}
      {voiceAgent.isActive && (
        <div className="absolute inset-0 z-20 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md rounded-xl flex flex-col items-center justify-center p-8 border border-blue-200 dark:border-blue-900 shadow-2xl">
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
             // Force stop and keep what we have
             toast.success('Agent gracefully stopped. Extracted fields preserved.');
             stopVoiceAgent();
          }} className="mt-8 px-6 py-2 bg-gray-200 text-gray-700 font-bold rounded-lg hover:bg-gray-300 transition-colors">
            Exit Early & Review Form
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Action Row */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-6">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 uppercase tracking-wide">
              Add Patient
            </h3>
            {selectedExistingId && (
              <span className="text-[10px] bg-emerald-100 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 rounded-full font-bold flex items-center gap-1.5 animate-fade select-none">
                Linked Patient: {formData.patientId}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExistingId(null);
                    setFormData(prev => ({
                      ...prev,
                      fullName: '',
                      age: '',
                      phone: '',
                      patientId: generatedPatientIdRef.current
                    }));
                    toast.success("Patient linkage cleared.");
                  }}
                  className="text-emerald-900 dark:text-emerald-300 hover:text-red-600 font-bold ml-1 cursor-pointer transition-colors"
                  title="Clear linked patient"
                >
                  ✕
                </button>
              </span>
            )}
          </div>
        </div>

        {/* Fields Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-4 md:grid-cols-9 gap-4">
          <div className="flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Patient ID</label>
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
                if (selectedExistingId) setSelectedExistingId(null);
                setFormData(prev => ({ ...prev, patientId: val }));
              }}
              placeholder="e.g. 20261001"
              className="w-full border border-blue-400 dark:border-blue-500 p-2 rounded text-sm font-bold text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500 text-center tracking-wide"
            />
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
              Designation
            </label>
            <div className="relative">
              <select
                name="designation"
                value={formData.designation}
                onChange={handleChange}
                className="w-full border border-blue-400 p-2 rounded text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 pr-8 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
              >
                <option value="MR.">MR.</option>
                <option value="MS.">MS.</option>
                <option value="MRS.">MRS.</option>
                <option value="MISS">MISS</option>
                <option value="SHRI">SHRI</option>
                <option value="SMT.">SMT.</option>
              </select>
              <ChevronDown className="w-4 h-4 absolute right-2 top-2.5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col sm:col-span-2 md:col-span-2">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
              <span className="text-red-500 mr-1">*</span> Gender
            </label>
            <div className="flex items-center space-x-4 h-[38px]">
              {['Male', 'Female', 'Other'].map(option => (
                <label key={option} className="flex items-center cursor-pointer">
                  <div className="relative flex items-center">
                    <input
                      type="radio"
                      name="gender"
                      value={option}
                      checked={formData.gender === option}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    <div className={`w-5 h-5 rounded-full border ${formData.gender === option ? 'border-blue-500 bg-blue-50' : 'border-gray-300'} flex items-center justify-center transition-all`}>
                      {formData.gender === option && <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />}
                    </div>
                  </div>
                  <span className={`ml-2 text-sm ${formData.gender === option ? 'text-gray-900 dark:text-white font-medium' : 'text-gray-500'}`}>
                    {option}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:col-span-2 md:col-span-2 relative" ref={nameSearchRef}>
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
              <span className="text-red-500 mr-1">*</span> Full Name
            </label>
            <input
              type="text"
              name="fullName"
              value={formData.fullName}
              onChange={handleChange}
              onBlur={handleFullNameBlur}
              placeholder="Enter full name"
              className="w-full border border-gray-300 p-2 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
              required
              autoComplete="off"
            />
            {showNameSuggestions && nameSearchResults.length > 0 && (
              <div className="absolute top-full left-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-50 w-80 max-h-48 overflow-y-auto">
                <div className="px-3 py-1.5 bg-gray-50 dark:bg-gray-700/50 text-[10px] font-bold text-gray-400 dark:text-gray-300 uppercase border-b border-gray-100 dark:border-gray-600 select-none">Database Match</div>
                {nameSearchResults.map(p => {
                  const { cleanFullName, designation } = extractCleanNameAndDesignation(p);
                  return (
                    <button
                      key={p._id}
                      type="button"
                      onClick={() => handleSelectPatientByName(p)}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 dark:hover:bg-gray-700/50 flex justify-between items-center border-b border-gray-100 dark:border-gray-700 last:border-0 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                          {designation} {cleanFullName}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-gray-400 font-medium truncate">Phone: {p.mobile || p.contactNumber || p.phone || 'N/A'} • Age: {p.age || 'N/A'}</p>
                      </div>
                      <span className="text-[9px] bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 px-1.5 py-0.5 rounded font-black uppercase shrink-0 ml-2">Select</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
              Age
            </label>
            <input
              type="number"
              name="age"
              value={formData.age}
              onChange={handleChange}
              placeholder="Enter age"
              className="w-full border border-gray-300 p-2 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
            />
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
              Type
            </label>
            <div className="relative">
              <select
                name="ageType"
                value={formData.ageType}
                onChange={handleChange}
                className="w-full border border-gray-300 p-2 rounded text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 pr-8 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
              >
                <option value="Year">Year</option>
                <option value="Month">Month</option>
                <option value="Days">Days</option>
              </select>
              <ChevronDown className="w-4 h-4 absolute right-2 top-2.5 text-gray-400 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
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
              placeholder="10 digit mobile"
              className="w-full border border-gray-300 p-2 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
            />
            {isCheckingPhone && <div className="text-[10px] text-blue-500 mt-1 animate-pulse font-bold">Checking...</div>}
          </div>
        </div>

        {/* Multiple Family Members Switcher (Only shown if >1 patient shares this number) */}
        {existingPatients.length > 1 && (
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-300">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-blue-900 dark:text-blue-200">Other family member(s) on this number:</span>
              <div className="flex flex-wrap gap-1.5">
                {existingPatients.map(p => {
                  const isCurrent = selectedExistingId === (p.patientId || p._id);
                  const { cleanFullName, designation } = extractCleanNameAndDesignation(p);
                  return (
                    <button
                      key={p._id}
                      type="button"
                      onClick={() => handleUseExistingPatient(p)}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all ${
                        isCurrent 
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                          : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 border-blue-200 hover:bg-blue-50'
                      }`}
                    >
                      {designation} {cleanFullName} ({p.patientId})
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExistingPatients([])}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xs font-bold px-2 py-1"
              title="Dismiss"
            >
              ✕
            </button>
          </div>
        )}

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
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-gray-200 dark:border-gray-700">
              {activeExtraFields.email && (
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                      <Mail className="w-3 h-3 text-blue-500" /> Email Address
                    </label>
                    <button type="button" onClick={() => toggleExtraField('email')} className="text-gray-400 hover:text-red-500 cursor-pointer"><X className="w-3 h-3" /></button>
                  </div>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="patient@example.com"
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
                  />
                </div>
              )}

              {activeExtraFields.bloodGroup && (
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-700 dark:text-gray-300 font-bold flex items-center gap-1">
                      <Droplet className="w-3 h-3 text-red-500" /> Blood Group
                    </label>
                    <button type="button" onClick={() => toggleExtraField('bloodGroup')} className="text-gray-400 hover:text-red-500 cursor-pointer"><X className="w-3 h-3" /></button>
                  </div>
                  <div className="relative">
                    <select
                      name="bloodGroup"
                      value={formData.bloodGroup}
                      onChange={handleChange}
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 pr-8"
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
                    <button type="button" onClick={() => toggleExtraField('religion')} className="text-gray-400 hover:text-red-500 cursor-pointer"><X className="w-3 h-3" /></button>
                  </div>
                  <div className="relative">
                    <select
                      name="religion"
                      value={formData.religion}
                      onChange={handleChange}
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 pr-8"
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
                    <button type="button" onClick={() => toggleExtraField('alternateMobile')} className="text-gray-400 hover:text-red-500 cursor-pointer"><X className="w-3 h-3" /></button>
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
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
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
                      <button type="button" onClick={() => toggleExtraField('emergencyContact')} className="text-gray-400 hover:text-red-500 cursor-pointer"><X className="w-3 h-3" /></button>
                    </div>
                    <input
                      type="text"
                      name="emergencyContact"
                      value={formData.emergencyContact}
                      onChange={handleChange}
                      placeholder="Relation / Name"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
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
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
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
                      <button type="button" onClick={() => toggleExtraField('address')} className="text-gray-400 hover:text-red-500 cursor-pointer"><X className="w-3 h-3" /></button>
                    </div>
                    <input
                      type="text"
                      name="address"
                      value={formData.address}
                      onChange={handleChange}
                      placeholder="Flat, House no., Building, Street"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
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
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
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
                        className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
                      />
                      <input
                        type="text"
                        name="zip"
                        value={formData.zip}
                        onChange={handleChange}
                        placeholder="PIN Code"
                        className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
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
                      <button type="button" onClick={() => toggleExtraField('medicalHistory')} className="text-gray-400 hover:text-red-500 cursor-pointer"><X className="w-3 h-3" /></button>
                    </div>
                    <input
                      type="text"
                      name="pastMedicalHistory"
                      value={formData.pastMedicalHistory}
                      onChange={handleChange}
                      placeholder="e.g. Hypertension, Diabetes, Thyroid"
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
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
                      className="w-full border border-gray-300 p-2 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Department, Doctor, Date Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {doctors && doctors.length === 1 ? (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 font-semibold">Department</label>
              <div className="w-full border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-2 rounded text-sm text-gray-800 dark:text-gray-200 font-medium">
                {formData.department || 'General'}
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 font-semibold">Department</label>
              <div className="relative">
                <select
                  name="department"
                  value={formData.department}
                  onChange={handleChange}
                  className="w-full border border-gray-300 p-2 rounded text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 pr-8 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
                >
                  <option value="">All Departments</option>
                  {departments.map(dept => <option key={dept} value={dept}>{dept}</option>)}
                </select>
                <ChevronDown className="w-4 h-4 absolute right-2 top-2.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
          )}

          {doctors && doctors.length === 1 ? (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
                Doctor
              </label>
              <div className="w-full border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-2 rounded text-sm text-gray-800 dark:text-gray-200 font-medium">
                Dr. {doctors[0].name}
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
                Doctor
              </label>
              <div className="flex space-x-2">
                <div className="relative flex-1">
                  <select
                    name="doctor"
                    value={formData.doctor}
                    onChange={handleChange}
                    className="w-full border border-gray-300 p-2 rounded text-sm appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 pr-8 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
                  >
                    <option value="">Select Doctor</option>
                    {doctors.filter(d => !formData.department || d.specialization === formData.department).map(doc => (
                      <option key={doc._id} value={doc._id}>Dr. {doc.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 absolute right-2 top-2.5 text-gray-400 pointer-events-none" />
                </div>
                <button 
                  type="button" 
                  onClick={isLimitReached ? null : openDoctorForm}
                  disabled={isLimitReached}
                  className={`p-2 border rounded transition-colors ${
                    isLimitReached 
                    ? "bg-gray-100 dark:bg-gray-700 text-gray-400 cursor-not-allowed border-gray-200" 
                    : "border-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                  }`}
                  title={isLimitReached ? "Doctor limit reached. Upgrade your plan to add more." : "Add New Doctor"}
                >
                  <Plus className={`w-4 h-4 ${isLimitReached ? 'text-gray-300' : 'text-gray-600 dark:text-gray-300'}`} />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col">
            <label className="text-xs text-gray-700 dark:text-gray-300 mb-1 flex items-center font-semibold">
              {bookingMode === 'WALK_IN' ? 'Visit Date' : 'Date'}
            </label>
            <div className="relative">
              <input 
                type="date" 
                name="appointmentDate" 
                value={formData.appointmentDate} 
                onChange={handleChange} 
                className="w-full border border-gray-300 p-2 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 pl-8 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100" 
              />
              <CalendarIcon className="w-4 h-4 text-gray-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Time Slots Section */}
        {formData.doctor && formData.appointmentDate && (
          <div className="pt-4 border-t border-gray-100 dark:border-gray-700 space-y-4">
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">Available Slots</label>
            
            {isFetchingSlots ? (
              <div className="flex items-center gap-2 text-xs text-blue-500 py-4 font-medium">
                <Loader2 className="w-5 h-5 animate-spin" /> Fetching latest availability...
              </div>
            ) : slotError ? (
              <div className="p-4 bg-orange-50 dark:bg-orange-500/10 border border-orange-100 dark:border-orange-500/20 rounded-xl text-xs text-orange-600 dark:text-orange-400 font-bold">
                {slotError}
              </div>
            ) : categorizedSlots.morning.length === 0 && categorizedSlots.afternoon.length === 0 && categorizedSlots.evening.length === 0 ? (
              <div className="p-4 bg-orange-50 dark:bg-orange-500/10 border border-orange-100 dark:border-orange-500/20 rounded-xl text-xs text-orange-600 dark:text-orange-400 font-bold">
                No slots available on this date. Please try another date.
              </div>
            ) : (
              <div className="space-y-4">
                {/* Morning Slots */}
                {categorizedSlots.morning.length > 0 && (
                  <div className="flex flex-col md:flex-row gap-4 items-start border-b border-gray-50 dark:border-gray-700/30 pb-3">
                    <div className="w-28 flex items-center gap-1.5 text-gray-400 dark:text-gray-500 font-bold text-xs uppercase tracking-wider pt-2.5">
                      <Clock size={14} /> Morning
                    </div>
                    <div className="flex-1 flex flex-wrap gap-2">
                      {categorizedSlots.morning.map((slot, idx) => (
                        <button
                          key={`morning-${idx}`}
                          type="button"
                          disabled={slot.isBooked}
                          onClick={() => setFormData(prev => ({ ...prev, appointmentTime: slot.time }))}
                          className={`px-3 py-1.5 border font-bold rounded-lg transition-all text-xs flex flex-col items-center justify-center min-w-[75px] ${
                            formData.appointmentTime === slot.time
                              ? "bg-blue-600 text-white border-blue-600 shadow-md transform scale-105"
                              : slot.isBooked
                              ? "bg-gray-50 text-gray-300 border-gray-100 cursor-not-allowed opacity-50 dark:bg-gray-700/20 dark:border-gray-800"
                              : "border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 bg-white dark:bg-gray-800"
                          }`}
                        >
                          {slot.time}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Afternoon Slots */}
                {categorizedSlots.afternoon.length > 0 && (
                  <div className="flex flex-col md:flex-row gap-4 items-start border-b border-gray-50 dark:border-gray-700/30 pb-3">
                    <div className="w-28 flex items-center gap-1.5 text-gray-400 dark:text-gray-500 font-bold text-xs uppercase tracking-wider pt-2.5">
                      <Star size={14} /> Afternoon
                    </div>
                    <div className="flex-1 flex flex-wrap gap-2">
                      {categorizedSlots.afternoon.map((slot, idx) => (
                        <button
                          key={`afternoon-${idx}`}
                          type="button"
                          disabled={slot.isBooked}
                          onClick={() => setFormData(prev => ({ ...prev, appointmentTime: slot.time }))}
                          className={`px-3 py-1.5 border font-bold rounded-lg transition-all text-xs flex flex-col items-center justify-center min-w-[75px] ${
                            formData.appointmentTime === slot.time
                              ? "bg-blue-600 text-white border-blue-600 shadow-md transform scale-105"
                              : slot.isBooked
                              ? "bg-gray-50 text-gray-300 border-gray-100 cursor-not-allowed opacity-50 dark:bg-gray-700/20 dark:border-gray-800"
                              : "border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 bg-white dark:bg-gray-800"
                          }`}
                        >
                          {slot.time}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Evening Slots */}
                {categorizedSlots.evening.length > 0 && (
                  <div className="flex flex-col md:flex-row gap-4 items-start pb-2">
                    <div className="w-28 flex items-center gap-1.5 text-gray-400 dark:text-gray-500 font-bold text-xs uppercase tracking-wider pt-2.5">
                      <Heart size={14} /> Evening
                    </div>
                    <div className="flex-1 flex flex-wrap gap-2">
                      {categorizedSlots.evening.map((slot, idx) => (
                        <button
                          key={`evening-${idx}`}
                          type="button"
                          disabled={slot.isBooked}
                          onClick={() => setFormData(prev => ({ ...prev, appointmentTime: slot.time }))}
                          className={`px-3 py-1.5 border font-bold rounded-lg transition-all text-xs flex flex-col items-center justify-center min-w-[75px] ${
                            formData.appointmentTime === slot.time
                              ? "bg-blue-600 text-white border-blue-600 shadow-md transform scale-105"
                              : slot.isBooked
                              ? "bg-gray-50 text-gray-300 border-gray-100 cursor-not-allowed opacity-50 dark:bg-gray-700/20 dark:border-gray-800"
                              : "border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 bg-white dark:bg-gray-800"
                          }`}
                        >
                          {slot.time}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Doctor Note Section with Small Popup trigger */}
        <div className="bg-indigo-50/40 dark:bg-gray-800/60 p-4 rounded-xl border border-indigo-100 dark:border-indigo-900/40 mt-4">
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

        {/* Small Note Pop-up Modal */}
        {isNotePopupOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="bg-white dark:bg-gray-800 w-full max-w-md rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 dark:border-gray-700 bg-slate-50 dark:bg-gray-900/50">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white">
                    Doctor's Appointment Note
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNotePopupOpen(false)}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Note Title
                  </label>
                  <input
                    type="text"
                    value={noteForm.title}
                    onChange={(e) => setNoteForm(prev => ({ ...prev, title: e.target.value }))}
                    placeholder="E.g., Appointment Note, Tooth Evaluation..."
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                      Priority
                    </label>
                    <select
                      value={noteForm.priority}
                      onChange={(e) => setNoteForm(prev => ({ ...prev, priority: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900 text-gray-900 dark:text-white font-medium"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                      Category
                    </label>
                    <select
                      value={noteForm.noteType}
                      onChange={(e) => setNoteForm(prev => ({ ...prev, noteType: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900 text-gray-900 dark:text-white font-medium"
                    >
                      <option value="appointment">Appointment</option>
                      <option value="general">General</option>
                      <option value="diagnosis">Diagnosis</option>
                      <option value="treatment">Treatment</option>
                      <option value="follow_up">Follow-up</option>
                      <option value="observation">Observation</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Doctor's Note <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows="4"
                    value={noteForm.note}
                    onChange={(e) => setNoteForm(prev => ({ ...prev, note: e.target.value }))}
                    placeholder="Type doctor's notes, observations, advice, or next steps here..."
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-100 dark:border-gray-700 bg-slate-50 dark:bg-gray-900/50">
                <button
                  type="button"
                  onClick={() => setIsNotePopupOpen(false)}
                  className="px-3.5 py-1.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSavingNote}
                  onClick={handleSaveNotePopup}
                  className="inline-flex items-center px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs transition-all shadow-sm shadow-indigo-600/20 disabled:opacity-50 gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingNote ? 'Saving...' : 'Save Note'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* WhatsApp & Register button row */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 pt-4 border-t border-gray-100 dark:border-gray-700">
          <div className="flex flex-col sm:flex-row gap-4">
            <label className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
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
                : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50'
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

            <label className="flex items-center gap-3 cursor-pointer p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
              <input
                type="checkbox"
                checked={skipBilling}
                onChange={(e) => setSkipBilling(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <div className="flex flex-col">
                <span className="text-xs font-bold text-gray-700 dark:text-gray-300">No Billing (Free Visit)</span>
                <span className="text-[10px] text-gray-400">Skip generating consultation bill</span>
              </div>
            </label>

            {!skipBilling && (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-gray-50 dark:bg-gray-700/30 border border-gray-150 dark:border-gray-700">
                <span className="text-xs font-bold text-gray-750 dark:text-gray-250">Payment Mode:</span>
                <select
                  value={billingData.paymentMode}
                  onChange={(e) => setBillingData({ ...billingData, paymentMode: e.target.value })}
                  className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-650 rounded px-2.5 py-1.5 text-xs font-bold text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="Pending">Pending / Unpaid</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="px-10 py-3 text-white rounded-xl font-extrabold shadow-lg hover:shadow-xl transition-all active:scale-95 flex items-center justify-center disabled:opacity-50 disabled:shadow-none bg-blue-600 hover:bg-blue-700 shadow-blue-500/30"
          >
            {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Register Patient
          </button>
        </div>
      </form>
    </div>
    </>
  );
}
