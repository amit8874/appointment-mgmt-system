import React from 'react';
import { getServerUrl } from '../../../services/api';

const PrintablePrescription = ({ 
  template, 
  orgTemplateUrl,
  printableArea,
  headerArea,
  bodyArea,
  templateMode,
  aiHeaderArea,
  aiBodyArea,
  fontSize,
  isTemplateEnabled,
  letterheadPrintMode,
  printBackground,
  prescription, 
  patient, 
  clinicName, 
  clinicContact,
  clinicEmail,
  clinicWebsite,
  clinicAddress,
  clinicLogo,
  footerBarcode,
  footerText,
  footerSubText,
  barcodeText,
  doctor
}) => {
  if (!prescription) return null;

  let parsedNotes = null;
  try {
    const raw = prescription?.notes || prescription?.description || prescription?.content || (prescription?.medications ? prescription : null);
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
      parsedNotes = JSON.parse(raw);
    } else if (typeof raw === 'object' && raw !== null) {
      parsedNotes = raw;
    }
  } catch (e) {
    parsedNotes = null;
  }

  const isJsonString = (str) => typeof str === 'string' && (str.trim().startsWith('{') || str.trim().startsWith('['));

  // 1. Context / Title
  const contextTitle = prescription?.title || (parsedNotes?.isDental ? 'Dental Examination & Prescription' : '');

  // 2. Medical & Dental History
  const finalMedicalHistoryText = parsedNotes?.medicalHistory || '';
  const kcoMedicationText = parsedNotes?.kcoMedication || parsedNotes?.kco || '';
  // If user entered dentalHistory explicitly, use it; otherwise fallback to medicalDentalHistory
  const finalDentalHistoryText = parsedNotes?.dentalHistory || parsedNotes?.medicalDentalHistory || '';

  // 3. Oral Examination Findings
  const activeOralExamItems = (() => {
    if (!parsedNotes?.oralExamination) return [];
    if (typeof parsedNotes.oralExamination === 'string') {
      return [parsedNotes.oralExamination];
    }
    const labelMap = {
      stains: 'Stains',
      calculus: 'Calculus',
      decayedTeeth: 'Decayed Teeth',
      grosslyDecayedTeeth: 'Grossly Decayed Teeth',
      mobileTeeth: 'Mobile Teeth',
      top: 'Tenderness on Percussion (TOP)',
      otherFindings: 'Other Findings'
    };
    const items = [];
    Object.entries(parsedNotes.oralExamination).forEach(([key, val]) => {
      if (val && (val.active || (typeof val === 'string' && val.trim() !== ''))) {
        const label = labelMap[key] || key;
        const severity = val.severity ? ` (${val.severity})` : '';
        const notes = val.notes ? `: ${val.notes}` : '';
        items.push(`${label}${severity}${notes}`);
      }
    });
    return items;
  })();

  // 4. Affected Teeth / Odontogram Findings & Procedures (Grouped cleanly)
  const teethChartItems = (() => {
    if (Array.isArray(parsedNotes?.selectedTeeth) && parsedNotes.selectedTeeth.length > 0) {
      const groups = new Map();
      parsedNotes.selectedTeeth.forEach(t => {
        const proc = t.procedure || t.condition || 'Procedure';
        const notes = t.notes ? ` (${t.notes})` : '';
        const key = `${proc}:::${notes}`;
        if (!groups.has(key)) groups.set(key, { proc, notes, teeth: [] });
        const tId = String(t.toothId || t.toothNumber);
        if (!groups.get(key).teeth.includes(tId)) {
          groups.get(key).teeth.push(tId);
        }
      });

      return Array.from(groups.values()).map(({ proc, notes, teeth }) => {
        if (teeth.length >= 28) {
          return `Full Mouth (All Teeth): ${proc}${notes}`;
        }
        if (teeth.length > 1) {
          return `Teeth #${teeth.join(', #')}: ${proc}${notes}`;
        }
        return `Tooth #${teeth[0]}: ${proc}${notes}`;
      });
    }
    return [];
  })();

  // 5. Done Today / Treatment Performed Today
  const treatmentPerformedToday = parsedNotes?.treatmentPerformedToday || parsedNotes?.procedureDone || '';

  // 6. Treatment Planned / Treatment
  const treatmentPlannedText = (() => {
    if (parsedNotes?.treatmentPlanned) return parsedNotes.treatmentPlanned;
    if (Array.isArray(parsedNotes?.treatmentPlans) && parsedNotes.treatmentPlans.length > 0) {
      return parsedNotes.treatmentPlans.map(t => typeof t === 'string' ? t : (t.procedure || t.name || t.treatmentName)).filter(Boolean).join(', ');
    }
    if (Array.isArray(parsedNotes?.dentalTreatments) && parsedNotes.dentalTreatments.length > 0) {
      return parsedNotes.dentalTreatments.map(t => typeof t === 'string' ? t : (t.procedure || t.name || t.treatmentName)).filter(Boolean).join(', ');
    }
    return '';
  })();

  // 7. Diagnosis Text
  const diagnosisList = (() => {
    if (Array.isArray(parsedNotes?.diagnosis) && parsedNotes.diagnosis.length > 0) {
      return parsedNotes.diagnosis.map(d => typeof d === 'string' ? d : (d.name || '')).filter(Boolean);
    }
    if (typeof parsedNotes?.diagnosis === 'string' && parsedNotes.diagnosis.trim()) {
      return [parsedNotes.diagnosis.trim()];
    }
    if (prescription?.diagnosis) {
      return Array.isArray(prescription.diagnosis) ? prescription.diagnosis : [prescription.diagnosis];
    }
    return [];
  })();

  // 8. Complaints List
  const complaintsList = (() => {
    if (Array.isArray(parsedNotes?.complaints) && parsedNotes.complaints.length > 0) {
      return parsedNotes.complaints.map(c => {
        if (typeof c === 'string') return c;
        const dur = c.duration ? ` (${c.duration})` : (parsedNotes?.complaintDuration ? ` (${parsedNotes.complaintDuration})` : '');
        return `${c.name || ''}${dur}`.trim();
      }).filter(Boolean);
    }
    if (typeof parsedNotes?.complaints === 'string' && parsedNotes.complaints.trim()) {
      const dur = parsedNotes?.complaintDuration ? ` (${parsedNotes.complaintDuration})` : '';
      return [`${parsedNotes.complaints.trim()}${dur}`];
    }
    if (prescription?.complaints?.length) {
      return prescription.complaints.map(c => typeof c === 'string' ? c : (c.name || '')).filter(Boolean);
    }
    if (parsedNotes?.chiefComplaint) {
      const dur = parsedNotes?.complaintDuration ? ` (${parsedNotes.complaintDuration})` : '';
      return [`${parsedNotes.chiefComplaint}${dur}`];
    }
    if (prescription?.chiefComplaint) return [prescription.chiefComplaint];
    if (prescription?.symptoms) return [prescription.symptoms];
    return [];
  })();

  // 9. Examination List (General / Physical / Vitals)
  const examinationList = (() => {
    if (Array.isArray(parsedNotes?.examination) && parsedNotes.examination.length > 0) {
      return parsedNotes.examination.map(e => typeof e === 'string' ? e : (e.name || '')).filter(Boolean);
    }
    if (typeof parsedNotes?.examination === 'string' && parsedNotes.examination.trim()) {
      return [parsedNotes.examination.trim()];
    }
    if (parsedNotes?.physicalExamination) {
      return [parsedNotes.physicalExamination];
    }
    if (parsedNotes?.vitals && Object.values(parsedNotes.vitals).some(v => v)) {
      const vStr = Object.entries(parsedNotes.vitals)
        .filter(([_,v]) => v)
        .map(([k,v]) => `${k.replace('_', ' ')}: ${v}`)
        .join(', ');
      return [`Vitals: ${vStr}`];
    }
    return [];
  })();

  // 10. Advice
  const rawAdvice = parsedNotes?.advice || prescription?.advice || '';
  const adviceText = isJsonString(rawAdvice) ? '' : rawAdvice;

  // 11. Next Visit / Follow Up
  const nextVisitDateStr = (() => {
    const nv = parsedNotes?.nextAppointmentDate || parsedNotes?.followUpDate || prescription?.followUpDate;
    if (!nv) return '';
    try {
      const d = new Date(nv);
      if (isNaN(d.getTime())) return String(nv);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    } catch (e) {
      return String(nv);
    }
  })();

  const rawNotes = parsedNotes?.nextAppointmentNotes || parsedNotes?.doctorNotes || parsedNotes?.visitNotes || prescription?.doctorNotes || '';
  const nextVisitNotesText = isJsonString(rawNotes) ? '' : rawNotes;
  const nextVisitText = nextVisitDateStr ? (nextVisitNotesText ? `${nextVisitDateStr} (${nextVisitNotesText})` : nextVisitDateStr) : '';

  // 12. Investigation List
  const investigationList = (() => {
    if (Array.isArray(parsedNotes?.testsRequested) && parsedNotes.testsRequested.length > 0) {
      return parsedNotes.testsRequested.map(t => typeof t === 'string' ? t : (t.name || t));
    }
    if (Array.isArray(parsedNotes?.investigation) && parsedNotes.investigation.length > 0) {
      return parsedNotes.investigation.map(i => typeof i === 'string' ? i : (i.name || i));
    }
    if (typeof parsedNotes?.investigation === 'string' && parsedNotes.investigation.trim()) {
      return [parsedNotes.investigation.trim()];
    }
    return [];
  })();

  // 13. Medications List
  const medicationsList = parsedNotes?.medications || prescription?.medications || [];

  // Helper to format medication frequency
  const formatFrequencyDashes = (freq) => {
    if (!freq) return '-';
    const clean = String(freq).trim();
    if (clean === '1-0-1') return '1 - 0 - 1';
    if (clean === '1-0-0') return '1 - 0 - 0';
    if (clean === '0-0-1') return '0 - 0 - 1';
    if (clean === '0-1-0') return '0 - 1 - 0';
    if (clean === '1-1-1') return '1 - 1 - 1';
    if (clean === '1-1-1-1') return '1 - 1 - 1 - 1';
    return clean;
  };

  const formatDuration = (dur) => {
    if (!dur) return '-';
    const clean = String(dur).trim();
    if (/^\d+$/.test(clean)) return `${clean} Day(S)`;
    if (/^\d+\s*d(ays?)?$/i.test(clean)) {
      const num = clean.match(/\d+/)[0];
      return `${num} Day(S)`;
    }
    return clean;
  };

  const getImageUrl = (path) => {
    if (!path) return null;
    const pathStr = typeof path === 'string' ? path : (path?.url || path?.src || String(path || ''));
    if (!pathStr || pathStr === '[object Object]') return null;
    if (pathStr.startsWith('data:') || pathStr.startsWith('http://') || pathStr.startsWith('https://') || pathStr.startsWith('blob:')) return pathStr; 
    const serverUrl = getServerUrl();
    const cleanPath = pathStr.startsWith('/') ? pathStr : `/${pathStr}`;
    return `${serverUrl}${cleanPath}`;
  };

  // A4 letterhead is used when explicitly selected by the doctor:
  // - 'global_a4': A4 Full Digital Letterhead (with background image and digital footer)
  // - 'global_a4_blank': Pre-Printed Letterhead Pad (Data Only, no background image, no digital header/footer)
  // Oviaan Default Template (default) NEVER uses the admin's uploaded background template.
  const finalOrgTemplateUrl = prescription?.resolvedTemplateUrl || orgTemplateUrl;
  const isA4 = isTemplateEnabled !== false && (
    template?._id === 'global_a4' || 
    template?._id === 'global_a4_blank' || 
    template?.headerType === 'a4' || 
    template?.headerType === 'a4_blank' || 
    template?.layoutType === 'a4'
  );

  // Check if printing in Pre-Printed Letterhead Pad Mode (Data Only)
  const isLetterheadPad = (
    template?._id === 'global_a4_blank' ||
    template?.headerType === 'a4_blank' ||
    template?.isLetterheadPad === true ||
    prescription?.isLetterheadPad === true ||
    printBackground === false ||
    (template?._id === 'global_a4' && letterheadPrintMode === 'content_only')
  );

  const isAi = templateMode === 'ai_vision';
  const effectiveHeaderArea = (isAi && aiHeaderArea) ? aiHeaderArea : (headerArea || { top: 45, left: 10, right: 10, height: 25 });
  const effectiveBodyArea = (isAi && aiBodyArea) ? aiBodyArea : (bodyArea || { top: 75, bottom: 25, left: 12, right: 12 });

  const baseFontSize = fontSize || 12;

  // Final clinic branding logo resolution
  const finalClinicLogo = prescription?.resolvedLogo || clinicLogo || prescription?.clinicLogo || prescription?.doctor?.clinicLogo;

  // Format Patient Name & Designation cleanly without double titles
  const { formattedPatientName, patientDisplayFullName } = (() => {
    const rawFullName = patient?.fullName || '';
    const rawFirst = patient?.firstName || '';
    const rawLast = patient?.lastName || '';
    const rawPatientName = parsedNotes?.patientName || '';
    
    let name = rawFullName.trim() || `${rawFirst} ${rawLast}`.trim() || rawPatientName.trim() || 'Patient';
    
    const prefixRegex = /^(MR|MRS|MS|MISS|DR|PROF|SHRI|SMT|BABY|MASTER)\.?$/i;
    let parts = name.split(/\s+/).filter(Boolean);
    
    let embeddedPrefix = '';
    while (parts.length > 0 && prefixRegex.test(parts[0])) {
      if (!embeddedPrefix) {
        embeddedPrefix = parts[0].replace(/\./g, '').toUpperCase();
      }
      parts.shift();
    }
    
    const cleanName = parts.length > 0 ? parts.join(' ') : name;
    
    let des = (patient?.designation || '').trim().replace(/\./g, '').toUpperCase();
    const gender = (patient?.gender || '').toLowerCase();
    
    if (!des) {
      des = embeddedPrefix;
    } else if (gender === 'female' && (des === 'MR' || des === 'SHRI')) {
      if (['MISS', 'MRS', 'MS', 'SMT'].includes(embeddedPrefix)) {
        des = embeddedPrefix;
      } else {
        des = 'MS';
      }
    }
    
    const titleMap = {
      'MR': 'Mr.',
      'MRS': 'Mrs.',
      'MS': 'Ms.',
      'MISS': 'Miss',
      'DR': 'Dr.',
      'PROF': 'Prof.',
      'SHRI': 'Shri',
      'SMT': 'Smt.',
      'BABY': 'Baby',
      'MASTER': 'Master'
    };
    
    const formattedPrefix = des ? (titleMap[des] || des) : '';
    const fullDisplayName = formattedPrefix ? `${formattedPrefix} ${cleanName}` : cleanName;
    
    return {
      formattedPatientName: cleanName,
      patientDisplayFullName: fullDisplayName
    };
  })();
  const patientDisplayAgeGender = `${patient?.age || '--'} ${patient?.ageType || 'Year'}(s)/${patient?.gender || '--'}`;
  
  // Real Patient ID without artificial OPD prefix or mock fallbacks
  const displayPatientId = patient?.customPatientId || patient?.patientId || prescription?.patientId || parsedNotes?.patientId || '';
  
  // Real patient phone
  const patientMobile = patient?.mobile || patient?.phone || patient?.contactNumber || patient?.patientPhone || prescription?.patientPhone || '';
  
  const rawDate = prescription?.date || parsedNotes?.examinationDate || parsedNotes?.date;
  const consultationDateStr = (() => {
    if (!rawDate) {
      const now = new Date();
      return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    }
    try {
      const d = new Date(rawDate);
      if (isNaN(d.getTime())) return String(rawDate);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    } catch (e) {
      return String(rawDate);
    }
  })();

  // Doctor details - REAL DATA ONLY, NO MOCK FALLBACKS
  const doctorObj = doctor || prescription?.doctor || null;
  const doctorRawName = doctorObj?.name || prescription?.doctorName || '';
  const doctorFormattedName = doctorRawName 
    ? (doctorRawName.toLowerCase().startsWith('dr') ? doctorRawName : `Dr. ${doctorRawName}`) 
    : '';
  const doctorQual = doctorObj?.qualification || prescription?.doctorQualification || prescription?.qualification || '';

  // Format Doctor Qualifications: split by commas or newlines so each degree/designation (e.g. BDS, MDS, MBBS) appears on a new line
  const doctorQualLines = (() => {
    if (!doctorQual) return [];
    if (Array.isArray(doctorQual)) {
      return doctorQual.flatMap(q => String(q).split(/[,;\n]+/)).map(s => s.trim()).filter(Boolean);
    }
    return String(doctorQual).split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
  })();

  const rawDocSpec = doctorObj?.specialization || doctorObj?.specialty || prescription?.doctorSpecialization || prescription?.specialty || '';
  const specLower = rawDocSpec.trim().toLowerCase();
  const doctorSpecialization = (specLower === 'dental' || specLower === 'dentist' || specLower === 'dental surgeon') ? '' : rawDocSpec;
  const doctorDesignation = doctorObj?.designation || prescription?.designation || prescription?.doctorDesignation || '';

  // Doctor Designation / Specialization lines: split by commas or newlines
  const doctorSpecLines = (() => {
    const rawList = [];
    if (doctorSpecialization) {
      rawList.push(...String(doctorSpecialization).split(/[,;\n]+/));
    }
    if (doctorDesignation) {
      rawList.push(...String(doctorDesignation).split(/[,;\n]+/));
    }
    const qualLowerSet = new Set(doctorQualLines.map(q => q.toLowerCase()));
    const seen = new Set();
    const result = [];
    rawList.map(s => s.trim()).filter(Boolean).forEach(item => {
      const lower = item.toLowerCase();
      if (!qualLowerSet.has(lower) && !seen.has(lower)) {
        seen.add(lower);
        result.push(item);
      }
    });
    return result;
  })();
  const doctorRegNo = doctorObj?.registrationNumber || doctorObj?.licenseNumber || prescription?.registrationNumber || '';
  const doctorSignatureUrl = getImageUrl(prescription?.resolvedSignature || doctorObj?.doctorSignature || prescription?.doctorSignature || parsedNotes?.doctorSignature);
  const doctorStampUrl = getImageUrl(prescription?.resolvedStamp || doctorObj?.doctorStamp || prescription?.doctorStamp || parsedNotes?.doctorStamp);
  const footerBarcodeUrl = getImageUrl(prescription?.resolvedBarcode || footerBarcode || prescription?.footerBarcode || parsedNotes?.footerBarcode || prescription?.parsedNotes?.footerBarcode);

  // Sub-qualifications / credentials lines - only real doctor education
  const doctorSubCreds = (() => {
    const edu = doctorObj?.education || prescription?.education;
    if (edu && Array.isArray(edu) && edu.length > 0) {
      return edu.map(e => `${e.degree || ''}${e.university ? `: ${e.university}` : ''}`).filter(Boolean);
    }
    const bio = doctorObj?.bio || prescription?.bio;
    if (bio) {
      const lines = bio.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length > 0) return lines.slice(0, 4);
    }
    return [];
  })();

  const doctorRegionalTitle = doctorObj?.specializationHindi || doctorObj?.secondaryTitle || prescription?.specializationHindi || '';
  const visitingConsultantText = doctorObj?.visitingConsultant || doctorObj?.affiliations || prescription?.visitingConsultant || '';
  
  // Dental specialization detection
  const isDental = Boolean(
    parsedNotes?.isDental || 
    (prescription?.title && prescription.title.toLowerCase().includes('dental')) ||
    (doctorSpecialization && doctorSpecialization.toLowerCase().includes('dent')) ||
    (rawDocSpec && rawDocSpec.toLowerCase().includes('dent')) ||
    (doctorQual && (doctorQual.toLowerCase().includes('bds') || doctorQual.toLowerCase().includes('mds')))
  );

  // Red strip banner: replace with "DENTAL EXAMINATION & PRESCRIPTION" for dental
  const bannerText = isDental ? 'DENTAL EXAMINATION & PRESCRIPTION' : (prescription?.title || 'PRESCRIPTION').toUpperCase();

  // Center clinic footer notice (in red strip) and additional footer sub-text (plain black text without strip)
  const resolvedFooterText = footerText || prescription?.footerText || parsedNotes?.footerText || '';
  let resolvedFooterSubText = 
    footerSubText || 
    prescription?.footerSubText || 
    parsedNotes?.footerSubText || 
    prescription?.additionalFooterNote || 
    parsedNotes?.additionalFooterNote || 
    '';
  if (!resolvedFooterSubText && (prescription?.customFooterText || parsedNotes?.customFooterText)) {
    const custom = prescription?.customFooterText || parsedNotes?.customFooterText;
    if (custom !== resolvedFooterText) {
      resolvedFooterSubText = custom;
    }
  }
  if (resolvedFooterSubText === resolvedFooterText) {
    resolvedFooterSubText = '';
  }

  // Fee / Treatment Charges Details (Dental Prescription Billing Summary)
  const feeDetails = parsedNotes?.feeDetails || prescription?.feeDetails || null;

  const hasConsultation = Boolean(feeDetails?.consultationFees && String(feeDetails.consultationFees).trim() !== '');
  const hasXray = Boolean(feeDetails?.xrayFees && String(feeDetails.xrayFees).trim() !== '');
  const hasProcedure = Boolean(
    (feeDetails?.procedureFees && String(feeDetails.procedureFees).trim() !== '') || 
    (feeDetails?.procedureName && String(feeDetails.procedureName).trim() !== '')
  );
  const discountType = feeDetails?.discountType || 'fixed';
  const discountVal = parseFloat(feeDetails?.discount) || 0;
  const hasDiscount = Boolean(discountVal > 0);
  const discountAmount = feeDetails?.discountAmount !== undefined && feeDetails?.discountAmount !== null && feeDetails?.discountAmount !== ''
    ? parseFloat(feeDetails.discountAmount)
    : (discountType === 'percentage'
        ? (((parseFloat(feeDetails?.consultationFees) || 0) + (parseFloat(feeDetails?.xrayFees) || 0) + (parseFloat(feeDetails?.procedureFees) || 0)) * discountVal) / 100
        : discountVal);

  const discountLabel = discountType === 'percentage' 
    ? `Discount (${discountVal}%)` 
    : 'Discount';
  const hasTotal = Boolean(feeDetails?.totalAmount && String(feeDetails.totalAmount).trim() !== '');
  const hasPaid = Boolean(feeDetails?.amountPaid && String(feeDetails.amountPaid).trim() !== '');
  const hasDue = Boolean(feeDetails?.amountDue && String(feeDetails.amountDue).trim() !== '');
  const isBlank = Boolean(feeDetails?.isBlank);

  // If doctor does not write in any part (and is not blank mode), NO table will print!
  const hasAnyEntered = hasConsultation || hasXray || hasProcedure || hasTotal || hasPaid || hasDue;
  const showFeeTable = isDental && feeDetails?.includeFeeTable !== false && (hasAnyEntered || isBlank);

  const xrayLabel = feeDetails?.xrayRequiredType === 'required' 
    ? 'Digital X-ray (Required)' 
    : 'Digital X-ray (If required)';

  const formatFeeValue = (val, isBlank) => {
    if (isBlank) return '';
    if (val === '' || val === null || val === undefined) return '';
    const num = Number(val);
    if (isNaN(num)) return String(val);
    return `₹${num.toLocaleString('en-IN')}`;
  };

  // Doctor last name for digital signature fallback
  const doctorLastName = (() => {
    if (!doctorRawName) return '';
    const parts = doctorRawName.replace(/^Dr\.?\s*/i, '').trim().split(/\s+/);
    return parts[parts.length - 1] || parts[0] || '';
  })();

  return (
    <div 
      className="bg-white w-[210mm] h-[297mm] max-w-[210mm] max-h-[297mm] mx-auto flex flex-col relative overflow-hidden" 
      style={{ backgroundColor: 'white', color: '#1e293b', boxSizing: 'border-box', fontSize: `${baseFontSize}px`, fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}
    >
      
      {/* A4 Background Image (Only if full digital letterhead mode is chosen; NOT in pre-printed letterhead pad mode) */}
      {isA4 && finalOrgTemplateUrl && !isLetterheadPad && (
        <img 
          src={getImageUrl(finalOrgTemplateUrl)} 
          alt="A4 Background" 
          loading="eager"
          decoding="sync"
          className="absolute inset-0 w-[210mm] h-[297mm] object-contain pointer-events-none" 
          style={{ zIndex: 0 }} 
        />
      )}

      {/* ========================================================= */}
      {/* 1. A4 MODE: LETTERHEAD PRE-PRINTED PAD OVERLAY             */}
      {/* ========================================================= */}
      {isA4 ? (
        <>
          {/* Header Margins Area */}
          <div
            style={{
              position: 'absolute',
              top: `${(effectiveHeaderArea?.top ?? 45)}mm`,
              left: `${(effectiveHeaderArea?.left ?? 10)}mm`,
              right: `${(effectiveHeaderArea?.right ?? 10)}mm`,
              minHeight: `${(effectiveHeaderArea?.height ?? 25)}mm`,
              zIndex: 10,
              fontSize: `${baseFontSize}px`,
              boxSizing: 'border-box'
            }}
          >
            <div className="flex items-center justify-between gap-4 mb-2 w-full">
              <div className="flex items-baseline gap-2 flex-1 min-w-0 pr-2">
                <span className="font-bold text-slate-800 whitespace-nowrap">Name :</span>
                <span className="flex-1 font-semibold text-slate-900 border-b-[1.5px] border-dotted border-slate-600 pb-0.5 truncate">
                  {patientDisplayFullName}
                </span>
              </div>
              {displayPatientId && (
                <div className="flex items-baseline gap-1.5 shrink-0 px-2">
                  <span className="font-bold text-slate-800 whitespace-nowrap">ID :</span>
                  <span className="font-semibold text-slate-900 border-b-[1.5px] border-dotted border-slate-600 pb-0.5 min-w-[50px] text-center">
                    {displayPatientId}
                  </span>
                </div>
              )}
              <div className="flex items-baseline gap-2 shrink-0 min-w-[130px] justify-end">
                <span className="font-bold text-slate-800 whitespace-nowrap">Age / Sex :</span>
                <span className="font-semibold text-slate-900 border-b-[1.5px] border-dotted border-slate-600 pb-0.5 min-w-[65px] text-center">
                  {patientDisplayAgeGender}
                </span>
              </div>
            </div>

            <div className="flex items-baseline gap-4 w-full">
              <div className="flex items-baseline gap-2 shrink-0 min-w-[160px]">
                <span className="font-bold text-slate-800 whitespace-nowrap">Date :</span>
                <span className="font-semibold text-slate-900 border-b-[1.5px] border-dotted border-slate-600 pb-0.5 min-w-[90px]">
                  {consultationDateStr}
                </span>
              </div>
              <div className="flex items-baseline gap-2 flex-1 min-w-0">
                <span className="font-bold text-slate-800 whitespace-nowrap">Chief Complain :</span>
                <span className="flex-1 font-semibold text-slate-900 border-b-[1.5px] border-dotted border-slate-600 pb-0.5 truncate">
                  {complaintsList.join(', ') || 'None'}
                </span>
              </div>
            </div>
          </div>

          {/* Body Area */}
          <div
            style={{
              position: 'absolute',
              top: `${(effectiveBodyArea?.top ?? 75)}mm`,
              bottom: `${(effectiveBodyArea?.bottom ?? 25)}mm`,
              left: `${(effectiveBodyArea?.left ?? 12)}mm`,
              right: `${(effectiveBodyArea?.right ?? 12)}mm`,
              zIndex: 10,
              fontSize: `${baseFontSize}px`,
              boxSizing: 'border-box',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div className="relative z-10 w-full flex-1">
              {medicationsList.length > 0 && (
                <table className="w-full text-left text-xs mb-4 border-collapse border border-slate-700">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-700 text-slate-900 font-bold text-[11px]">
                      <th className="py-1.5 px-2.5 border-r border-slate-700 text-center w-[5%]">#</th>
                      <th className="py-1.5 px-3 border-r border-slate-700 w-[35%]">Medicine</th>
                      <th className="py-1.5 px-2 border-r border-slate-700 text-center w-[12%]">Dose</th>
                      <th className="py-1.5 px-2.5 border-r border-slate-700 w-[16%]">Timing</th>
                      <th className="py-1.5 px-2.5 border-r border-slate-700 text-center w-[16%]">Frequency</th>
                      <th className="py-1.5 px-2.5 text-center w-[16%]">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700">
                    {medicationsList.map((m, idx) => (
                      <tr key={idx} className="border-b border-slate-700">
                        <td className="py-2 px-2 border-r border-slate-700 text-center font-bold text-slate-700 align-top">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-700 align-top">
                          <div className="font-bold text-slate-900 text-xs flex flex-wrap items-center gap-1.5">
                            <span>{m.name}</span>
                            {m.routine && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-slate-100 text-slate-700 border border-slate-300">
                                {m.routine === 'AM' ? 'AM Routine' : m.routine === 'PM' ? 'PM Routine' : m.routine === 'SPOT' ? 'Spot Care' : m.routine}
                              </span>
                            )}
                          </div>
                          {(m.composition || m.genericName) && (
                            <div className="text-[10px] text-slate-600 font-medium italic mt-0.5">
                              {m.composition || m.genericName}
                            </div>
                          )}
                          {m.instructions && (
                            <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                              {m.instructions}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 border-r border-slate-700 text-center text-slate-900 font-semibold align-top whitespace-nowrap">
                          {m.dose || m.form || '-'}
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-700 text-slate-800 font-medium align-top">
                          {m.when || '-'}
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-700 text-center font-bold text-slate-900 align-top whitespace-nowrap">
                          {m.frequency ? formatFrequencyDashes(m.frequency) : '-'}
                        </td>
                        <td className="py-2 px-2.5 text-center font-bold text-slate-900 align-top whitespace-nowrap">
                          {m.duration ? formatDuration(m.duration) : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {adviceText && (
                <div className="text-xs mb-3">
                  <span className="font-bold text-slate-900 underline">Advice:</span>{' '}
                  <span className="font-medium text-slate-800 whitespace-pre-line italic">"{adviceText}"</span>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        /* ========================================================= */
        /* 2. OVIAAN DEFAULT TEMPLATE (REAL DATA ONLY)               */
        /* ========================================================= */
        <div className="w-full flex flex-col flex-1 relative z-10 px-8 py-6 text-slate-800 h-full justify-between" style={{ boxSizing: 'border-box' }}>
          
          <div>
            {/* 1. TOP HEADER (Clinic on Left, Doctor on Right) */}
            <div className="flex justify-between items-start gap-4 pb-2 border-b border-slate-200">
              {/* Left Column: Clinic Details */}
              <div className="flex items-start gap-3.5 flex-1 max-w-[55%]">
                {finalClinicLogo ? (
                  <img 
                    src={getImageUrl(finalClinicLogo)} 
                    alt="Clinic Logo" 
                    loading="eager"
                    decoding="sync"
                    className="w-24 h-24 max-w-[100px] max-h-[100px] object-contain rounded-full flex-shrink-0 mt-0.5 border border-slate-200 p-1 bg-white shadow-xs" 
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full flex-shrink-0 mt-0.5 border-4 border-indigo-500/40 flex items-center justify-center p-1 bg-gradient-to-br from-indigo-50 to-blue-100 shadow-xs">
                    <span className="font-black text-indigo-800 text-2xl">{clinicName ? clinicName.charAt(0) : 'C'}</span>
                  </div>
                )}
                <div className="flex flex-col text-left">
                  <h2 className="text-xl font-black text-indigo-950 leading-tight">
                    {clinicName || "Clinic"}
                  </h2>
                  <div className="text-[11px] text-slate-600 mt-1 space-y-0.5 leading-snug font-medium">
                    {clinicAddress && <p>{clinicAddress}</p>}
                    {clinicWebsite && <p>Website: <span className="font-bold text-slate-800">{clinicWebsite}</span></p>}
                    {clinicEmail && <p>{clinicEmail}</p>}
                    {clinicContact && <p className="font-bold text-red-600">Contact NO.: {clinicContact}</p>}
                  </div>
                </div>
              </div>

              {/* Right Column: Doctor Details */}
              <div className="flex flex-col text-right flex-1 max-w-[45%] items-end">
                {doctorFormattedName && (
                  <h1 className="text-xl font-black text-indigo-950 leading-tight">
                    {doctorFormattedName}
                  </h1>
                )}
                {doctorQualLines.length > 0 && (
                  <div className="text-xs font-bold text-red-600 mt-0.5 space-y-0.5 leading-tight">
                    {doctorQualLines.map((line, idx) => (
                      <div key={idx}>{line}</div>
                    ))}
                  </div>
                )}
                {doctorSpecLines.length > 0 && (
                  <div className="text-[11px] font-bold text-slate-700 mt-0.5 space-y-0.5 leading-tight">
                    {doctorSpecLines.map((specLine, idx) => (
                      <div key={idx}>{specLine}</div>
                    ))}
                  </div>
                )}
                {doctorSubCreds.length > 0 && (
                  <div className="text-[10px] text-slate-600 mt-1 space-y-0.5 font-medium leading-tight">
                    {doctorSubCreds.map((line, idx) => (
                      <p key={idx}>{line}</p>
                    ))}
                  </div>
                )}
                {doctorRegionalTitle && (
                  <p className="font-bold text-red-600 text-[11px] mt-0.5">{doctorRegionalTitle}</p>
                )}
              </div>
            </div>

            {/* Visiting Consultant Line (ONLY if present) */}
            {visitingConsultantText && (
              <div className="py-1 text-center text-[10px] font-bold text-slate-600 tracking-tight">
                {visitingConsultantText}
              </div>
            )}

            {/* Specialty Banner Bar (ONLY if present) */}
            {bannerText && (
              <div className="bg-[#a83244] text-white py-1 px-4 rounded-md text-center text-[11px] font-bold uppercase tracking-wider shadow-xs mb-3">
                {bannerText}
              </div>
            )}

            {/* Patient Information Box */}
            <div className="border border-slate-300 rounded-lg p-2.5 mb-3 text-xs bg-white text-slate-800">
              <div className="grid grid-cols-3 gap-2 pb-1.5 border-b border-slate-100">
                <div>
                  <span className="font-bold text-slate-700">Patient ID: </span>
                  <span className="font-semibold text-slate-900">{displayPatientId || '--'}</span>
                </div>
                <div>
                  <span className="font-bold text-slate-700">Name: </span>
                  <span className="font-semibold text-slate-900">{patientDisplayFullName}</span>
                </div>
                <div>
                  <span className="font-bold text-slate-700">Age/Gender: </span>
                  <span className="font-semibold text-slate-900">{patientDisplayAgeGender}</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1.5">
                <div>
                  <span className="font-bold text-slate-700">Mobile No.: </span>
                  <span className="font-semibold text-slate-900">{patientMobile || '--'}</span>
                </div>
                <div>
                  <span className="font-bold text-slate-700">Consultation Dt: </span>
                  <span className="font-semibold text-slate-900">{consultationDateStr}</span>
                </div>
                <div></div>
              </div>
            </div>

            {/* Clinical Findings & Order (Strictly 1 to 9 as requested) */}
            <div className="space-y-1.5 mb-3 text-xs leading-snug">
              {/* 1. Chief Complaints */}
              {complaintsList.length > 0 && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Chief Complaints:</span>{' '}
                  <span className="font-medium text-slate-800">{complaintsList.join(', ')}</span>
                </div>
              )}

              {/* 2. Medical History */}
              {finalMedicalHistoryText && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Medical History:</span>{' '}
                  <span className="font-medium text-slate-800">{finalMedicalHistoryText}</span>
                </div>
              )}
              {kcoMedicationText && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">K/C/O - Medication:</span>{' '}
                  <span className="font-semibold text-slate-800">{kcoMedicationText}</span>
                </div>
              )}

              {/* 3. Dental History */}
              {finalDentalHistoryText && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Dental History:</span>{' '}
                  <span className="font-medium text-slate-800">{finalDentalHistoryText}</span>
                </div>
              )}

              {/* 4. Oral Examination */}
              {activeOralExamItems.length > 0 && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Oral Examination:</span>{' '}
                  <span className="font-medium text-slate-800">{activeOralExamItems.join(', ')}</span>
                </div>
              )}
              {examinationList.length > 0 && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">General Examination:</span>{' '}
                  <span className="font-medium text-slate-800">{examinationList.join(', ')}</span>
                </div>
              )}

              {/* 5. Diagnosis */}
              {diagnosisList.length > 0 && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Diagnosis:</span>{' '}
                  <span className="font-semibold text-slate-800">{diagnosisList.join(', ')}</span>
                </div>
              )}

              {/* 6. Teeth Chart */}
              {teethChartItems.length > 0 && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Teeth Chart:</span>{' '}
                  <span className="font-bold text-slate-900">{teethChartItems.join(', ')}</span>
                </div>
              )}

              {/* 7. Treatment Plan */}
              {treatmentPlannedText && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Treatment Plan:</span>{' '}
                  <span className="font-semibold text-slate-800">{treatmentPlannedText}</span>
                </div>
              )}

              {/* 8. Treatment Done Today */}
              {treatmentPerformedToday && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Treatment Done Today:</span>{' '}
                  <span className="font-semibold text-emerald-900">{treatmentPerformedToday}</span>
                </div>
              )}
            </div>

            {/* 9. Prescribed Medicine */}
            <div className="mb-1.5 flex items-baseline gap-2">
              <span className="font-bold text-base text-slate-900">Rx:</span>
              <span className="font-bold text-xs text-slate-700 uppercase tracking-wider">Prescribed Medicine</span>
            </div>

            {/* Medications Table */}
            {medicationsList.length > 0 ? (
              <table className="w-full text-left text-xs mb-3 border-collapse border border-slate-700">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-700 text-slate-900 font-bold text-[11px]">
                    <th className="py-1.5 px-2.5 border-r border-slate-700 text-center w-[5%]">#</th>
                    <th className="py-1.5 px-3 border-r border-slate-700 w-[35%]">Medicine</th>
                    <th className="py-1.5 px-2 border-r border-slate-700 text-center w-[12%]">Dose</th>
                    <th className="py-1.5 px-2.5 border-r border-slate-700 w-[16%]">Timing</th>
                    <th className="py-1.5 px-2.5 border-r border-slate-700 text-center w-[16%]">Frequency</th>
                    <th className="py-1.5 px-2.5 text-center w-[16%]">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700">
                  {medicationsList.map((m, idx) => (
                    <tr key={idx} className="border-b border-slate-700">
                      <td className="py-2 px-2 border-r border-slate-700 text-center font-bold text-slate-700 align-top">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-700 align-top">
                        <div className="font-bold text-slate-900 text-xs flex flex-wrap items-center gap-1.5">
                          <span>{m.name}</span>
                          {m.routine && (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-slate-100 text-slate-700 border border-slate-300">
                              {m.routine === 'AM' ? 'AM Routine' : m.routine === 'PM' ? 'PM Routine' : m.routine === 'SPOT' ? 'Spot Care' : m.routine}
                            </span>
                          )}
                        </div>
                        {(m.composition || m.genericName) && (
                          <div className="text-[10px] text-slate-600 font-medium mt-0.5 italic">
                            {m.composition || m.genericName}
                          </div>
                        )}
                        {m.instructions && (
                          <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                            {m.instructions}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 border-r border-slate-700 text-center text-slate-900 font-semibold align-top whitespace-nowrap">
                        {m.dose || m.form || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-700 text-slate-800 font-medium align-top">
                        {m.when || '-'}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-700 text-center font-bold text-slate-900 align-top whitespace-nowrap">
                        {m.frequency ? formatFrequencyDashes(m.frequency) : '-'}
                      </td>
                      <td className="py-2 px-2.5 text-center font-bold text-slate-900 align-top whitespace-nowrap">
                        {m.duration ? formatDuration(m.duration) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}

            {/* Advice, Next Visit & Investigation */}
            <div className="space-y-1.5 mb-3 text-xs leading-snug">
              {adviceText && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Advice:</span>{' '}
                  <span className="font-medium text-slate-800 whitespace-pre-line italic">"{adviceText}"</span>
                </div>
              )}

              {nextVisitDateStr && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Next Visit:</span>{' '}
                  <span className="font-bold text-indigo-950">{nextVisitDateStr}</span>
                </div>
              )}

              {nextVisitNotesText && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Notes:</span>{' '}
                  <span className="font-medium text-slate-800 whitespace-pre-line">{nextVisitNotesText}</span>
                </div>
              )}

              {investigationList.length > 0 && (
                <div>
                  <span className="font-bold text-slate-900 underline underline-offset-2">Investigation:</span>{' '}
                  <span className="font-medium text-slate-800">{investigationList.join(', ')}</span>
                </div>
              )}
            </div>
          </div>

          <div>
            {/* Treatment Fee Table on Left (if dental) & Doctor Signature on Right */}
            <div className={`flex items-end ${showFeeTable ? 'justify-between' : 'justify-end'} gap-4 mb-2 mt-3`}>
              {showFeeTable && (
                <div className="w-[305px] max-w-[55%] shrink-0 text-slate-900">
                  <table className="w-full border-collapse border border-slate-800 text-[11px] leading-tight bg-white">
                    <tbody>
                      {/* Consultation Fees - only if entered or blank mode */}
                      {(hasConsultation || isBlank) && (
                        <tr className="border-b border-slate-800">
                          <td className="py-1 px-2.5 border-r border-slate-800 font-semibold text-slate-900 w-[64%]">
                            Consultation Fees
                          </td>
                          <td className="py-1 px-2.5 text-right font-bold text-slate-900 w-[36%] min-w-[70px]">
                            {formatFeeValue(feeDetails?.consultationFees, isBlank)}
                          </td>
                        </tr>
                      )}

                      {/* Digital X-ray - only if entered or blank mode */}
                      {(hasXray || isBlank) && (
                        <tr className="border-b border-slate-800">
                          <td className="py-1 px-2.5 border-r border-slate-800 font-semibold text-slate-900">
                            {xrayLabel}
                          </td>
                          <td className="py-1 px-2.5 text-right font-bold text-slate-900">
                            {formatFeeValue(feeDetails?.xrayFees, isBlank)}
                          </td>
                        </tr>
                      )}

                      {/* Procedures Fees - only if entered or blank mode */}
                      {(hasProcedure || isBlank) && (
                        <tr className="border-b border-slate-800">
                          <td className="py-1 px-2.5 border-r border-slate-800 font-semibold text-slate-900">
                            <div>Procedures Fees</div>
                            {feeDetails?.procedureName ? (
                              <div className="text-[9px] font-normal text-slate-600 leading-tight truncate max-w-[170px]" title={feeDetails.procedureName}>
                                ({feeDetails.procedureName})
                              </div>
                            ) : null}
                          </td>
                          <td className="py-1 px-2.5 text-right font-bold text-slate-900">
                            {formatFeeValue(feeDetails?.procedureFees, isBlank)}
                          </td>
                        </tr>
                      )}

                      {/* Discount - only if entered > 0 and not blank mode */}
                      {hasDiscount && !isBlank && (
                        <tr className="border-b border-slate-800 bg-emerald-50/50">
                          <td className="py-1 px-2.5 border-r border-slate-800 font-semibold text-emerald-800">
                            {discountLabel}
                          </td>
                          <td className="py-1 px-2.5 text-right font-bold text-emerald-800">
                            - {formatFeeValue(discountAmount, false)}
                          </td>
                        </tr>
                      )}

                      {/* Total Amount - only if any charge is present or entered */}
                      {(hasTotal || hasConsultation || hasXray || hasProcedure || isBlank) && (
                        <tr className="border-b border-slate-800 bg-slate-50">
                          <td className="py-1 px-2.5 border-r border-slate-800 font-bold text-slate-900">
                            Total Amount
                          </td>
                          <td className="py-1 px-2.5 text-right font-black text-slate-900">
                            {formatFeeValue(feeDetails?.totalAmount, isBlank)}
                          </td>
                        </tr>
                      )}

                      {/* Amount Paid - only if entered or blank mode */}
                      {(hasPaid || isBlank) && (
                        <tr className="border-b border-slate-800">
                          <td className="py-1 px-2.5 border-r border-slate-800 font-semibold text-slate-900">
                            Amount Paid
                          </td>
                          <td className="py-1 px-2.5 text-right font-bold text-slate-900">
                            {formatFeeValue(feeDetails?.amountPaid, isBlank)}
                          </td>
                        </tr>
                      )}

                      {/* Amount Due - only if entered / charges exist or blank mode */}
                      {(hasDue || hasTotal || hasPaid || isBlank) && (
                        <tr>
                          <td className="py-1 px-2.5 border-r border-slate-800 font-bold text-slate-900">
                            Amount Due
                          </td>
                          <td className="py-1 px-2.5 text-right font-black text-slate-900">
                            {formatFeeValue(feeDetails?.amountDue, isBlank)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Doctor Signature & Stamp Area (Bottom Right) */}
              <div className="flex flex-col items-center text-center min-w-[180px] max-w-[45%]">
                {/* Doctor Signature (ONLY if uploaded) */}
                {doctorSignatureUrl && (
                  <img 
                    src={doctorSignatureUrl} 
                    alt="Signature" 
                    loading="eager"
                    decoding="sync"
                    className="h-12 object-contain mb-1" 
                  />
                )}
                
                {doctorFormattedName && (
                  <div className="text-xs font-bold text-slate-900">
                    {doctorFormattedName}
                  </div>
                )}
                {doctorRegNo && (
                  <div className="text-[10px] text-slate-600 font-medium">
                    {isDental ? 'Dental Registration Number' : 'Medical Registration Number'} : {doctorRegNo}
                  </div>
                )}

                {/* Doctor Stamp (ONLY if uploaded) */}
                {doctorStampUrl && (
                  <img 
                    src={doctorStampUrl} 
                    alt="Doctor Stamp" 
                    loading="eager"
                    decoding="sync"
                    className="h-16 object-contain mt-1" 
                  />
                )}
              </div>
            </div>

            {/* Footer Bar (Barcode on Left ONLY if uploaded + Custom Footer Text) - Hidden in Pre-Printed Pad Mode */}
            {!isLetterheadPad && (
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between w-full">
                {/* Barcode on Left: ONLY if uploaded by admin */}
                <div className="flex flex-col items-center justify-start shrink-0 min-w-[96px] max-w-[120px] text-center">
                  {footerBarcodeUrl ? (
                    <img 
                      src={footerBarcodeUrl} 
                      alt="Prescription QR Code" 
                      loading="eager"
                      decoding="sync"
                      className="w-20 h-20 object-contain border border-slate-200 p-1 rounded bg-white shadow-xs" 
                      onError={(e) => {
                        console.warn("Failed to load footer barcode image:", footerBarcodeUrl);
                      }}
                    />
                  ) : null}
                </div>

                {/* Clinic Custom Footer Notice (Red strip) + Additional Footer Sub-Text (Plain black text directly below) */}
                <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
                  {resolvedFooterText ? (
                    <div className="border border-red-200 bg-red-50/70 rounded-md py-1 px-4 max-w-lg shadow-2xs">
                      <p className="font-bold text-red-600 text-[10px] tracking-wide uppercase leading-tight whitespace-pre-line">
                        {resolvedFooterText}
                      </p>
                    </div>
                  ) : null}
                  {resolvedFooterSubText ? (
                    <p 
                      style={{ color: '#000000', fontSize: '10px', fontWeight: 500, lineHeight: 1.35, textAlign: 'center', marginTop: '4px', whiteSpace: 'pre-line', maxWidth: '440px' }}
                      className="font-medium text-black text-[10px] leading-tight text-center mt-1 whitespace-pre-line max-w-lg"
                    >
                      {resolvedFooterSubText}
                    </p>
                  ) : null}
                </div>

                {/* Right Spacer for balance */}
                <div className="w-24 shrink-0"></div>
              </div>
            )}
          </div>

        </div>
      )}

    </div>
  );
};

export default PrintablePrescription;
