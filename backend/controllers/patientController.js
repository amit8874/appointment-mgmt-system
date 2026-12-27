import mongoose from 'mongoose';
import Patient from '../models/PaitentEditProfile.js';
import User from '../models/User.js';
import Appointment from '../models/Appointment.js';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import CancelledAppointment from '../models/CancelledAppointment.js';
import Billing from '../models/Billing.js';
import DentalTreatment from '../models/DentalTreatment.js';
import Notification from '../models/Notification.js';
import MedicalRecord from '../models/MedicalRecord.js';
import {
  normalizeServiceName,
  isConsultationFeeName,
  getMergedServicesForOrganization,
  getDeterministicServiceColor,
  CONSULTATION_FEE_SERVICE_NAME,
  CONSULTATION_FEE_DEFAULT_COLOR,
} from '../utils/serviceCatalogHelper.js';
import { generatePatientId, getMonthlyPrefix } from '../utils/idGenerator.js';
import { syncPatientDataToDependents } from '../utils/patientSync.js';
import { formatPatientFullName, cleanPatientName, sanitizePatientNames, splitPatientFullName } from '../utils/nameUtils.js';
import { moveToTrash } from '../utils/trashHelper.js';
import { getIstDateYMD } from '../utils/dateUtils.js';
import { escapeRegex } from '../utils/securityHelpers.js';
import { createGroqChatCompletion } from '../utils/groqHelper.js';

// New route to get patient by patientId (string) instead of _id (ObjectId)

// Helper to check if a single patient record has any Oviaan public-portal booking
const enrichPatientOviaanFlag = async (patientDoc) => {
  if (!patientDoc) return patientDoc;
  const obj = typeof patientDoc.toObject === 'function' ? patientDoc.toObject() : { ...patientDoc };
  if (obj.isOviaanBooked || obj.bookingSource === 'public_website') {
    return {
      ...obj,
      isOviaanBooked: true,
      bookingSource: obj.bookingSource || 'public_website',
    };
  }

  const pidKeys = [obj.patientId, obj._id ? String(obj._id) : ''].filter(Boolean);
  if (pidKeys.length === 0) return obj;

  const scope = {
    ...(obj.organizationId ? { organizationId: obj.organizationId } : {}),
    patientId: { $in: pidKeys },
    $or: [{ isOviaanBooked: true }, { bookingSource: 'public_website' }],
  };

  const [pMatch, cMatch, oMatch, xMatch] = await Promise.all([
    PendingAppointment.exists(scope),
    ConfirmedAppointment.exists(scope),
    Appointment.exists(scope),
    CancelledAppointment.exists(scope),
  ]);

  if (pMatch || cMatch || oMatch || xMatch) {
    return {
      ...obj,
      isOviaanBooked: true,
      bookingSource: 'public_website',
    };
  }
  return obj;
};

export const getPatientByPatientId = async (req, res) => {
  try {
    const { patientId } = req.query;
    if (!patientId) {
      return res.status(400).json({ message: 'Patient ID is required' });
    }

    const patient = await Patient.findOne({ organizationId: req.tenantId, patientId: patientId });
    if (!patient) {
      return res.status(404).json({ message: 'Patient not found' });
    }

    res.json(await enrichPatientOviaanFlag(patient));
  } catch (error) {
    console.error('Error fetching patient by ID:', error);
    res.status(500).json({ message: 'Error fetching patient', error: error.message });
  }
};

// Get patient by mobile number (Modified to return all matches)
export const getPatientByMobile = async (req, res) => {
  try {
    const patients = await Patient.find({ organizationId: req.tenantId, mobile: req.params.mobile });

    if (!patients || patients.length === 0) {
      return res.status(404).json({ message: "Patient not found" });
    }

    const enriched = await Promise.all(patients.map((p) => enrichPatientOviaanFlag(p)));
    res.json(enriched);
  } catch (error) {
    res.status(500).json({ message: "Server error", error });
  }
};


// Get all patients with pagination
export const getAllPatients = async (req, res) => {
  try {
    const isAll = req.query.limit === 'all' || req.query.all === 'true' || parseInt(req.query.limit) === 0;
    const page = parseInt(req.query.page) || 1;
    const limit = isAll ? 0 : (parseInt(req.query.limit) || 15);
    const search = req.query.search || '';
    const skip = isAll ? 0 : (page - 1) * limit;

    let query = { organizationId: req.tenantId };
    
    if (req.query.religion && req.query.religion !== 'All') {
      query.religion = req.query.religion;
    }
    
    if (search) {
      const searchRegex = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [
        { fullName: searchRegex },
        { firstName: searchRegex },
        { lastName: searchRegex },
        { mobile: searchRegex },
        { patientId: searchRegex }
      ];
    }

    const totalPatients = await Patient.countDocuments(query);
    const totalPages = isAll ? 1 : Math.ceil(totalPatients / (limit || 15));

    let queryExec = Patient.find(query).sort({ createdAt: -1 });
    if (!isAll && limit > 0) {
      queryExec = queryExec.skip(skip).limit(limit);
    }
    const patients = await queryExec.lean();

    // Fetch billing data, dental treatment plans, and appointment data for this page of patients
    const patientIds = patients.map(p => p.patientId).filter(Boolean);
    const patientObjectIds = patients.map(p => p._id ? p._id.toString() : null).filter(Boolean);
    const allQueryIds = [...new Set([...patientIds, ...patientObjectIds])];
    const validObjectIds = patientObjectIds
      .filter(id => mongoose.Types.ObjectId.isValid(id) && String(id).length === 24)
      .map(id => new mongoose.Types.ObjectId(id));

    const [bills, treatments, appointments, pendingAppointments, confirmedAppointments, cancelledOviaanAppts, orgProcedures, prescriptionRecords] = await Promise.all([
      Billing.find({ 
        organizationId: req.tenantId, 
        patientId: { $in: allQueryIds },
        status: { $ne: 'Cancelled' }
      }).lean(),
      validObjectIds.length > 0 ? DentalTreatment.find({
        organizationId: req.tenantId,
        patientId: { $in: validObjectIds },
        status: { $ne: 'Cancelled' }
      }).lean() : [],
      Appointment.find({
        organizationId: req.tenantId,
        patientId: { $in: allQueryIds }
      }).sort({ date: -1 }).lean(),
      PendingAppointment.find({
        organizationId: req.tenantId,
        patientId: { $in: allQueryIds }
      }).lean(),
      ConfirmedAppointment.find({
        organizationId: req.tenantId,
        patientId: { $in: allQueryIds }
      }).lean(),
      allQueryIds.length > 0
        ? CancelledAppointment.find({
            organizationId: req.tenantId,
            patientId: { $in: allQueryIds },
            $or: [{ isOviaanBooked: true }, { bookingSource: 'public_website' }],
          })
            .select('patientId bookingSource isOviaanBooked')
            .lean()
        : [],
      req.tenantId
        ? getMergedServicesForOrganization(req.tenantId).catch(() => [])
        : [],
      validObjectIds.length > 0
        ? MedicalRecord.find({
            organizationId: req.tenantId,
            patientId: { $in: validObjectIds },
            type: 'Prescription',
          })
            .select('patientId description')
            .lean()
        : [],
    ]);

    // Build per-organization service color map from unified merged catalog (includes distinct default + org-custom colors)
    const orgColorByName = new Map();
    const orgCanonicalNameMap = new Map();
    for (const proc of (orgProcedures || [])) {
      const key = normalizeServiceName(proc.name);
      if (!key) continue;
      if (proc.name) orgCanonicalNameMap.set(key, String(proc.name).trim());
      if (proc.color && String(proc.color).trim()) {
        orgColorByName.set(key, String(proc.color).trim());
      } else {
        orgColorByName.set(key, getDeterministicServiceColor(proc.name));
      }
    }
    if (!orgColorByName.has('consultation fee')) {
      orgColorByName.set('consultation fee', CONSULTATION_FEE_DEFAULT_COLOR);
      orgCanonicalNameMap.set('consultation fee', CONSULTATION_FEE_SERVICE_NAME);
    }

    // Map billing, treatment, and appointment data to patients
    const patientsWithData = patients.map(p => {
      const pIdStr = p.patientId ? String(p.patientId) : '';
      const pObjIdStr = p._id ? String(p._id) : '';

      // 1. Find all non-cancelled bills for this patient
      const patientBills = bills.filter(b => {
        const bPid = String(b.patientId || '');
        return (pIdStr && bPid === pIdStr) || (pObjIdStr && bPid === pObjIdStr);
      });

      let billingPaid = 0;
      let billingDue = 0;
      const billedTreatmentIds = new Set();
      const performedNameMap = new Map();

      const registerPerformedService = (rawName) => {
        const clean = String(rawName || '').trim();
        if (!clean) return;
        const key = normalizeServiceName(clean);
        if (!key) return;
        if (!performedNameMap.has(key)) {
          performedNameMap.set(key, orgCanonicalNameMap.get(key) || clean);
        }
      };

      for (const b of patientBills) {
        const grandTotal = Number(b.grandTotal || b.netAmount || b.amount || 0);
        let paid = 0;
        let due = 0;

        if (b.status === 'Paid') {
          paid = Number(b.paidAmount !== undefined && b.paidAmount !== null && b.paidAmount > 0 ? b.paidAmount : grandTotal);
          due = 0;
        } else {
          paid = Number(b.paidAmount || 0);
          if (b.dueAmount !== undefined && b.dueAmount !== null) {
            due = Math.max(0, Number(b.dueAmount));
          } else {
            due = Math.max(0, grandTotal - paid);
          }
        }

        billingPaid += paid;
        billingDue += due;

        if (Array.isArray(b.items)) {
          for (const item of b.items) {
            if (item.treatmentId) {
              billedTreatmentIds.add(String(item.treatmentId));
            }
            const rawItemName = item.procedureName || item.description;
            if (isConsultationFeeName(rawItemName)) {
              const itemAmount = Number(
                item.subtotal ?? item.cost ?? item.unitPrice ?? item.price ?? 0
              );
              const feeCollected =
                itemAmount > 0 &&
                (b.status === 'Paid' ||
                  Number(b.paidAmount || 0) > 0 ||
                  Number(item.paidAmount || 0) > 0 ||
                  grandTotal > 0);
              if (feeCollected) {
                registerPerformedService(CONSULTATION_FEE_SERVICE_NAME);
              }
            } else {
              registerPerformedService(rawItemName);
            }
          }
        }
        if (b.visitingDoctorDetails?.procedureName) {
          registerPerformedService(b.visitingDoctorDetails.procedureName);
        }
        if (Array.isArray(b.visitingDoctorDetails?.procedures)) {
          for (const vp of b.visitingDoctorDetails.procedures) {
            registerPerformedService(vp?.procedureName || vp?.name);
          }
        }
      }

      // Check Dental/Clinical prescriptions where doctor explicitly took Consultation Fee (> 0)
      const patientRxRecords = (prescriptionRecords || []).filter(
        (rx) => pObjIdStr && String(rx.patientId || '') === pObjIdStr
      );
      for (const rx of patientRxRecords) {
        if (!rx.description || typeof rx.description !== 'string' || !rx.description.includes('consultationFees')) {
          continue;
        }
        try {
          const parsedRx = JSON.parse(rx.description);
          const rxConsultFee = parseFloat(parsedRx?.feeDetails?.consultationFees);
          if (!isNaN(rxConsultFee) && rxConsultFee > 0) {
            registerPerformedService(CONSULTATION_FEE_SERVICE_NAME);
            break;
          }
        } catch {
          // ignore non-JSON descriptions
        }
      }

      // 2. Find dental treatment plans for this patient
      const patientTreatments = treatments.filter(t => {
        const tPid = t.patientId ? String(t.patientId) : '';
        return (pObjIdStr && tPid === pObjIdStr) || (pIdStr && tPid === pIdStr);
      });

      let unbilledTreatmentPaid = 0;
      let unbilledTreatmentDue = 0;

      for (const t of patientTreatments) {
        if (
          t.status === 'Completed' ||
          t.status === 'In Progress' ||
          Number(t.paidAmount) > 0 ||
          billedTreatmentIds.has(String(t._id))
        ) {
          registerPerformedService(t.procedure || t.procedureName);
        }

        // Skip if this procedure was already billed in a Billing record to prevent double counting
        if (billedTreatmentIds.has(String(t._id))) {
          continue;
        }

        const tNet = Number(t.netAmount !== undefined && t.netAmount !== null ? t.netAmount : Math.max(0, Number(t.estimatedCost || 0) - Number(t.discount || 0)));
        const tPaid = Number(t.paidAmount || 0);
        const tDue = Number(t.dueAmount !== undefined && t.dueAmount !== null ? t.dueAmount : Math.max(0, tNet - tPaid));

        unbilledTreatmentPaid += tPaid;
        unbilledTreatmentDue += tDue;
      }

      const performedServiceNames = Array.from(performedNameMap.values());
      const performedServices = [];
      for (const [key, displayName] of performedNameMap.entries()) {
        const svcColor = orgColorByName.get(key) || getDeterministicServiceColor(displayName);
        if (svcColor) {
          performedServices.push({ name: displayName, color: svcColor });
        }
      }

      const totalPaidAmount = billingPaid + unbilledTreatmentPaid;
      const totalPendingAmount = billingDue + unbilledTreatmentDue;
      const totalAmount = totalPaidAmount + totalPendingAmount;

      const isDead = p.status === 'dead' || p.isDead || patientBills.some(b => b.status === 'Dead');
      const allCombinedAppts = [
        ...appointments,
        ...pendingAppointments,
        ...confirmedAppointments,
      ];
      const patientAppointments = allCombinedAppts.filter(a => {
        const aPid = String(a.patientId || '');
        return (pIdStr && aPid === pIdStr) || (pObjIdStr && aPid === pObjIdStr);
      });
      const sortedPatientAppts = [...patientAppointments].sort((a, b) =>
        String(b.date || b.appointmentDate || '').localeCompare(String(a.date || a.appointmentDate || ''))
      );
      const latestAppt = sortedPatientAppts[0];

      // Build normalized appointment metadata for Patient Directory "+ Appointment" filter
      const todayIso = getIstDateYMD();
      const parseIsoDate = (raw) => {
        if (!raw) return null;
        const str = String(raw).trim();
        const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (ymdMatch) return `${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}`;
        const d = new Date(str);
        if (isNaN(d.getTime())) return null;
        return getIstDateYMD(d);
      };

      const activeAppts = sortedPatientAppts
        .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled')
        .map((a) => ({
          date: parseIsoDate(a.date || a.appointmentDate),
          status: String(a.status || 'pending').toLowerCase(),
        }))
        .filter((a) => Boolean(a.date));

      const upcomingApptDates = activeAppts
        .filter((a) => a.date >= todayIso)
        .map((a) => a.date)
        .sort();

      const pastApptDates = activeAppts
        .filter((a) => a.date < todayIso || ['completed', 'checkout'].includes(a.status))
        .map((a) => a.date)
        .sort()
        .reverse();

      const fallbackVisitDate = parseIsoDate(p.lastVisit || p.date);
      const lastCompletedVisitDate =
        pastApptDates[0] || (fallbackVisitDate && fallbackVisitDate <= todayIso ? fallbackVisitDate : null);
      const nextAppointmentDate = upcomingApptDates[0] || null;

      let paymentStatus = 'paid';
      if (isDead) {
        paymentStatus = 'dead';
      } else if (totalPendingAmount > 0) {
        paymentStatus = 'pending';
      } else if (totalPaidAmount > 0 || totalAmount === 0) {
        paymentStatus = 'paid';
      } else {
        paymentStatus = p.paymentStatus || 'pending';
      }

      const hasCancelledOviaanBooking = (cancelledOviaanAppts || []).some((a) => {
        const aPid = String(a.patientId || '');
        return (pIdStr && aPid === pIdStr) || (pObjIdStr && aPid === pObjIdStr);
      });
      const isOviaanBooked = Boolean(
        p.isOviaanBooked ||
        p.bookingSource === 'public_website' ||
        hasCancelledOviaanBooking ||
        patientAppointments.some((a) => a.isOviaanBooked || a.bookingSource === 'public_website')
      );

      return {
        ...p,
        name: p.fullName || `${p.firstName} ${p.lastName || ''}`.trim(),
        status: p.status || 'active',
        paidAmount: totalPaidAmount,
        pendingAmount: totalPendingAmount,
        totalAmount: totalAmount,
        lastVisit: latestAppt ? (latestAppt.date || latestAppt.appointmentDate) : (p.lastVisit || p.date || 'No Visit'),
        assignedDoctor: p.assignedDoctor || latestAppt?.doctorName || 'Unassigned',
        paymentStatus,
        performedServices,
        performedServiceNames,
        upcomingAppointmentDates: upcomingApptDates,
        nextAppointmentDate,
        lastCompletedVisitDate,
        isOviaanBooked,
        bookingSource: isOviaanBooked ? (p.bookingSource || 'public_website') : (p.bookingSource || ''),
      };
    });

    res.json({
      patients: patientsWithData,
      totalPatients,
      totalPages: isAll ? 1 : totalPages,
      currentPage: isAll ? 1 : page
    });
  } catch (error) {
    console.error('Error fetching patients:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get patient count
export const getPatientCount = async (req, res) => {
  try {
    const count = await Patient.countDocuments({ organizationId: req.tenantId });
    res.json({ count });
  } catch (error) {
    console.error('Error fetching patient count:', error);
    res.status(500).json({ message: error.message });
  }
};

// Search patients who don't have a user account yet
export const searchAvailablePatients = async (req, res) => {
  try {
    const { query } = req.query;
    const organizationId = req.tenantId;

    if (!query || query.length < 2) {
      return res.json([]);
    }

    // 1. Find all users in this organization who are patients
    const existingUsers = await User.find({ 
      organizationId, 
      role: 'patient' 
    }).select('mobile');
    
    const existingMobiles = existingUsers.map(u => u.mobile);

    // 2. Search patients in this organization excluding those with existing mobiles
    const searchRegex = new RegExp(escapeRegex(String(query).trim()), 'i');
    const availablePatients = await Patient.find({
      organizationId,
      mobile: { $nin: existingMobiles },
      $or: [
        { fullName: searchRegex },
        { firstName: searchRegex },
        { lastName: searchRegex },
        { mobile: searchRegex },
        { patientId: searchRegex }
      ]
    }).limit(10).select('fullName firstName lastName mobile patientId _id age gender');

    res.json(availablePatients);
  } catch (error) {
    console.error('Error searching available patients:', error);
    res.status(500).json({ message: 'Error searching patients', error: error.message });
  }
};

// Get today's registered patient count
export const getTodayPatientStats = async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const count = await Patient.countDocuments({ organizationId: req.tenantId, createdAt: { $gte: today } });
    res.json({ count });
  } catch (error) {
    console.error('Error fetching today\'s patient count:', error);
    res.status(500).json({ message: error.message });
  }
};


// Create new patient
export const createPatient = async (req, res) => {
  try {
    const {
      firstName,
      middleName,
      lastName,
      fullName,
      age,
      gender,
      bloodGroup,
      religion,
      contactNumber,
      alternateMobile,
      email,
      address,
      city,
      state,
      zip,
      emergencyContact,
      emergencyPhone,
      pastMedicalHistory,
      allergies,
      currentMedications,
      assignedDoctor,
      assignedDoctorId,
      designation,
      ageType,
      reports = []
    } = req.body;



    // Validate required fields
    if (!firstName || !firstName.trim()) {
      return res.status(400).json({ message: 'First name is required' });
    }

    // lastName and contactNumber are now optional

    // Duplicate mobile check relaxed as frontend handles user choice (Family shared numbers)

    // Patient ID handling: allow custom patient ID, or auto-generate if omitted/blank
    let finalPatientId = (req.body.patientId && typeof req.body.patientId === 'string')
      ? req.body.patientId.trim()
      : '';

    if (finalPatientId && finalPatientId !== 'Loading...') {
      // Validate uniqueness within organization
      const existingWithId = await Patient.findOne({
        organizationId: req.tenantId,
        patientId: finalPatientId
      });
      if (existingWithId && finalPatientId.startsWith(getMonthlyPrefix())) {
        finalPatientId = await generatePatientId(req.tenantId);
      } else if (existingWithId) {
        return res.status(400).json({
          message: `Patient ID "${finalPatientId}" is already registered. Please enter a different Patient ID.`
        });
      }
    } else {
      finalPatientId = await generatePatientId(req.tenantId);
    }

    const resolvedInputNames = (!firstName && fullName)
      ? splitPatientFullName(fullName, designation)
      : { firstName: firstName || '', middleName: middleName || '', lastName: lastName || '', designation: designation || '' };
    const sanitizedNames = sanitizePatientNames(
      resolvedInputNames.designation,
      resolvedInputNames.firstName,
      resolvedInputNames.lastName,
      resolvedInputNames.middleName
    );

    // Create new patient
    const newPatient = new Patient({
      organizationId: req.tenantId,
      patientId: finalPatientId,
      designation: sanitizedNames.designation || '',
      fullName: sanitizedNames.fullName,
      firstName: sanitizedNames.firstName,
      middleName: sanitizedNames.middleName,
      lastName: sanitizedNames.lastName,
      age: age ? parseInt(age) : undefined,
      ageType: ageType || 'Year',
      gender: gender && gender.trim() ? gender.trim() : undefined,
      bloodGroup: bloodGroup && bloodGroup.trim() ? bloodGroup.trim() : undefined,
      religion: religion ? religion.trim() : '',
      mobile: contactNumber ? contactNumber.trim() : '',
      alternateMobile: alternateMobile ? alternateMobile.trim() : '',
      email: email ? email.trim().toLowerCase() : '',
      address: address ? address.trim() : '',
      city: city ? city.trim() : '',
      state: state ? state.trim() : '',
      zip: zip ? zip.trim() : '',
      emergencyContact: emergencyContact ? emergencyContact.trim() : '',
      emergencyPhone: emergencyPhone ? emergencyPhone.trim() : '',
      pastMedicalHistory: pastMedicalHistory ? pastMedicalHistory.trim() : '',
      allergies: allergies ? allergies.trim() : '',
      currentMedications: currentMedications ? currentMedications.trim() : '',
      assignedDoctor: assignedDoctor || '',
      assignedDoctorId: assignedDoctorId || '',
      reports: reports || []
    });

    await newPatient.save();

    res.status(201).json(newPatient);

  } catch (error) {
    console.error('Error creating patient:', error);

    // Handle validation errors
    if (error.name === 'ValidationError') {
      const validationErrors = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({ message: 'Validation failed: ' + validationErrors.join(', ') });
    }

    // Handle duplicate key error
    if (error.code === 11000) {
      const field = Object.keys(error.keyValue)[0];
      return res.status(400).json({ message: `${field} already exists` });
    }

    res.status(500).json({ message: 'Internal server error: ' + error.message });
  }
};

// Get patient by ID
export const getPatientById = async (req, res) => {
  try {
    const { id } = req.params;
    let patient = null;

    // 1. Try finding by MongoDB _id (if valid format)
    if (mongoose.Types.ObjectId.isValid(id)) {
      patient = await Patient.findOne({ organizationId: req.tenantId, _id: id });
    }

    // 2. Fallback: Try finding by custom patientId (e.g., "000311")
    if (!patient) {
      patient = await Patient.findOne({ organizationId: req.tenantId, patientId: id });
    }

    if (!patient) {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(404).json({ message: 'Patient not found' });
      }
      // If patient doesn't exist, try to create from User data
      const user = await User.findOne({ organizationId: req.tenantId, _id: req.params.id });
      if (!user) return res.status(404).json({ message: 'User not found' });

      // Check if a patient already exists with this mobile number
      patient = await Patient.findOne({ organizationId: req.tenantId, mobile: user.mobile });

      if (patient) {
        // If found by mobile, link the _id to the user's _id if not already done
        // (This might require an update if the IDs are different, but for now we just return it)
        return res.json(await enrichPatientOviaanFlag(patient));
      }

      // Generate unique Patient ID
      const patientId = await generatePatientId(req.tenantId);

      // Split fullName into firstName and lastName
      const nameParts = (user.name || '').trim().split(' ');
      const firstName = nameParts[0] || 'Patient';
      const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

      // Create patient record from user data
      patient = new Patient({
        _id: user._id,
        organizationId: req.tenantId || user.organizationId,
        patientId: patientId,
        fullName: user.name || '',
        firstName: firstName,
        lastName: lastName,
        mobile: user.mobile,
        email: user.email || '',
        gender: user.gender || '',
        dateOfBirth: user.dateOfBirth,
        age: user.age,
        bloodGroup: user.bloodGroup || '',
        address: user.address || '',
        city: user.city || '',
        state: user.state || '',
        country: user.country || '',
        allergies: user.allergies || '',
        currentMedications: user.currentMedications || '',
        medicalHistory: user.medicalHistory || '',
        bloodPressure: user.bloodPressure || '',
        weight: user.weight,
        height: user.height,
        username: user.username || '',
        profilePicture: user.profilePicture || '',
        idProof: user.idProof || '',
        insuranceDocument: user.insuranceDocument || '',
      });

      await patient.save();
    }

    res.json(await enrichPatientOviaanFlag(patient));
  } catch (error) {
    console.error('Error fetching patient:', error);
    res.status(500).json({ message: error.message });
  }
};

// Update patient profile
export const updatePatient = async (req, res) => {
  try {
    const paramId = req.params.id;
    const updateData = req.body;

    // Filter out empty strings for enum fields to prevent validation errors,
    // while still allowing clearing text fields like conditions, allergies, and currentMedications
    const clearableTextFields = ['pastMedicalHistory', 'medicalHistory', 'allergies', 'currentMedications', 'middleName', 'preferredName', 'sex', 'preferredLanguage', 'dateFirstSeen', 'relationshipStatus', 'employmentStatus', 'ethnicity', 'patientNotes', 'alternateMobile', 'alternateEmail', 'email', 'address', 'city', 'state', 'zip', 'emergencyContact', 'emergencyPhone'];
    const filteredUpdateData = {};
    for (const [key, value] of Object.entries(updateData)) {
      if (value !== undefined && value !== null && (value !== '' || clearableTextFields.includes(key))) {
        filteredUpdateData[key] = value;
      }
    }

    // Clean name handling: strip designation/titles and never overwrite explicit firstName/middleName/lastName
    const hasExplicitParts =
      updateData.firstName !== undefined ||
      updateData.middleName !== undefined ||
      updateData.lastName !== undefined;

    if (hasExplicitParts) {
      const sanitized = sanitizePatientNames(
        updateData.designation !== undefined ? updateData.designation : '',
        updateData.firstName !== undefined ? updateData.firstName : '',
        updateData.lastName !== undefined ? updateData.lastName : '',
        updateData.middleName !== undefined ? updateData.middleName : ''
      );
      if (updateData.designation !== undefined && sanitized.designation) {
        filteredUpdateData.designation = sanitized.designation;
      }
      if (updateData.firstName !== undefined) {
        filteredUpdateData.firstName = sanitized.firstName;
      }
      if (updateData.middleName !== undefined) {
        filteredUpdateData.middleName = sanitized.middleName;
      }
      if (updateData.lastName !== undefined) {
        filteredUpdateData.lastName = sanitized.lastName;
      }
      if (filteredUpdateData.fullName !== undefined) {
        filteredUpdateData.fullName = formatPatientFullName(
          filteredUpdateData.designation || updateData.designation || '',
          sanitized.firstName,
          sanitized.lastName,
          sanitized.middleName
        ) || cleanPatientName(filteredUpdateData.fullName);
      }
    } else if (filteredUpdateData.fullName) {
      const split = splitPatientFullName(
        filteredUpdateData.fullName,
        filteredUpdateData.designation || ''
      );
      if (split.designation && !filteredUpdateData.designation) {
        filteredUpdateData.designation = split.designation;
      }
      filteredUpdateData.firstName = split.firstName || 'Patient';
      filteredUpdateData.middleName = split.middleName;
      filteredUpdateData.lastName = split.lastName;
      filteredUpdateData.fullName = formatPatientFullName(
        filteredUpdateData.designation || split.designation,
        split.firstName,
        split.lastName,
        split.middleName
      );
    }

    if (updateData.alternateMobile !== undefined) {
      filteredUpdateData.alternateMobile = updateData.alternateMobile;
    }

    if (updateData.religion !== undefined) {
      filteredUpdateData.religion = updateData.religion;
    }

    if (updateData.appointmentDate !== undefined) {
      filteredUpdateData.appointmentDate = updateData.appointmentDate;
      filteredUpdateData.lastVisit = updateData.appointmentDate;
    }
    if (updateData.appointmentTime !== undefined) {
      filteredUpdateData.appointmentTime = updateData.appointmentTime;
    }
    if (updateData.appointmentId !== undefined) {
      filteredUpdateData.appointmentId = updateData.appointmentId;
    }

    let patient = await Patient.findOne({ organizationId: req.tenantId, _id: paramId });

    if (!patient) {
      patient = await Patient.findOne({ organizationId: req.tenantId, patientId: paramId });
    }

    if (!patient) {
      // If patient doesn't exist, create from User data first
      const user = await User.findOne({ organizationId: req.tenantId, _id: paramId });
      if (!user) return res.status(404).json({ message: 'User not found' });

      // Check if a patient already exists with this mobile number
      patient = await Patient.findOne({ organizationId: req.tenantId, mobile: user.mobile });

      if (patient) {
         // Found by mobile, proceed to update this patient record
      } else {
        // Generate unique Patient ID
        const patientId = await generatePatientId(req.tenantId);

      // Split fullName if it exists
      const nameParts = (user.name || '').trim().split(' ');
      const firstName = nameParts[0] || 'Patient';
      const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

      // Filter out empty values for enum fields when creating
      const patientData = {
        _id: user._id,
        organizationId: req.tenantId || user.organizationId,
        patientId: patientId,
        fullName: user.name || '',
        firstName: firstName,
        lastName: lastName,
        mobile: user.mobile,
        email: user.email || '',
        gender: user.gender || '',
        dateOfBirth: user.dateOfBirth,
        age: user.age,
        address: user.address || '',
        city: user.city || '',
        state: user.state || '',
        country: user.country || '',
        allergies: user.allergies || '',
        currentMedications: user.currentMedications || '',
        medicalHistory: user.medicalHistory || '',
        bloodPressure: user.bloodPressure || '',
        weight: user.weight,
        height: user.height,
        username: user.username || '',
        profilePicture: user.profilePicture || '',
        idProof: user.idProof || '',
        insuranceDocument: user.insuranceDocument || '',
      };

      // Only add enum fields if they have valid values
      if (user.bloodGroup && user.bloodGroup.trim()) {
        patientData.bloodGroup = user.bloodGroup;
      }

      patient = new Patient(patientData);
      await patient.save();
    }
    }

    // Check if custom patientId is being updated
    if (updateData.patientId !== undefined) {
      const customPatientId = String(updateData.patientId).trim();
      if (customPatientId && customPatientId !== 'Loading...' && customPatientId !== patient.patientId) {
        const duplicate = await Patient.findOne({
          organizationId: req.tenantId,
          patientId: customPatientId,
          _id: { $ne: patient._id }
        });
        if (duplicate) {
          return res.status(400).json({
            message: `Patient ID "${customPatientId}" is already assigned to another patient.`
          });
        }
        filteredUpdateData.patientId = customPatientId;
      }
    }

    const oldPatientId = patient.patientId;

    // Now update the patient with filtered data
    const updatedPatient = await Patient.findByIdAndUpdate(patient._id, filteredUpdateData, { new: true, runValidators: true });
    if (!updatedPatient) return res.status(404).json({ message: 'Patient not found' });

    // Propagate changes to all dependent collections (Billing and Appointments)
    await syncPatientDataToDependents(req.tenantId, oldPatientId, updatedPatient._id, filteredUpdateData);

    res.json(updatedPatient);
  } catch (error) {
    console.error('Error updating patient:', error);
    res.status(400).json({ message: error.message });
  }
};

// Delete patient by ID
export const deletePatient = async (req, res) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId && req.user?.role !== 'superadmin') {
      return res.status(400).json({ message: 'Organization context is required' });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: 'Patient not found' });
    }

    // First get the patient scoped to the organization (superadmin without tenant header can target by _id)
    const patientQuery = tenantId
      ? { organizationId: tenantId, _id: req.params.id }
      : { _id: req.params.id };
    const patient = await Patient.findOne(patientQuery);
    if (!patient) {
      return res.status(404).json({ message: 'Patient not found' });
    }

    const orgId = patient.organizationId || tenantId;
    const patientIdsToDelete = [...new Set([
      patient.patientId,
      patient._id ? patient._id.toString() : null
    ].filter(Boolean))];

    const companions = [];

    // Strictly scope cascading deletes to THIS patient's organizationId only
    if (orgId && patientIdsToDelete.length > 0) {
      const scopedFilter = {
        organizationId: orgId,
        patientId: { $in: patientIdsToDelete }
      };

      const [appts, pendings, confirmeds, cancelleds, bills, notifs] = await Promise.all([
        Appointment.find(scopedFilter).lean(),
        PendingAppointment.find(scopedFilter).lean(),
        ConfirmedAppointment.find(scopedFilter).lean(),
        CancelledAppointment.find(scopedFilter).lean(),
        Billing.find(scopedFilter).lean(),
        Notification.find(scopedFilter).lean(),
      ]);

      appts.forEach((d) => companions.push({ modelName: 'Appointment', doc: d }));
      pendings.forEach((d) => companions.push({ modelName: 'PendingAppointment', doc: d }));
      confirmeds.forEach((d) => companions.push({ modelName: 'ConfirmedAppointment', doc: d }));
      cancelleds.forEach((d) => companions.push({ modelName: 'CancelledAppointment', doc: d }));
      bills.forEach((d) => companions.push({ modelName: 'Billing', doc: d }));
      notifs.forEach((d) => companions.push({ modelName: 'Notification', doc: d }));

      // Delete from all appointment collections within this organization
      await Appointment.deleteMany(scopedFilter);
      await PendingAppointment.deleteMany(scopedFilter);
      await ConfirmedAppointment.deleteMany(scopedFilter);
      await CancelledAppointment.deleteMany(scopedFilter);

      // Delete billing records associated with this patient within this organization
      await Billing.deleteMany(scopedFilter);

      // Delete notifications associated with this patient within this organization
      await Notification.deleteMany(scopedFilter);
    }

    const patientName =
      formatPatientFullName(patient.designation, patient.firstName, patient.lastName, patient.middleName) ||
      patient.patientName ||
      patient.patientId ||
      'Patient';
    await moveToTrash({
      req,
      organizationId: orgId,
      category: 'Patients',
      itemType: 'Patient',
      title: patientName,
      subtitle: [patient.patientId, patient.mobile].filter(Boolean).join(' • '),
      clientName: patientName,
      patientId: patient._id,
      location: 'Patients',
      modelName: 'Patient',
      doc: patient,
      companions,
    });

    // Delete the patient document itself (scoped to organization when present)
    await Patient.findOneAndDelete(
      orgId ? { _id: patient._id, organizationId: orgId } : { _id: patient._id }
    );

    res.json({ message: 'Patient and all associated records deleted successfully' });
  } catch (error) {
    console.error('Error deleting patient:', error);
    res.status(500).json({ message: error.message });
  }
};
// Generate a new sequential Patient ID without creating a patient record
export const getNewPatientId = async (req, res) => {
  try {
    const organizationId = req.tenantId || req.query.organizationId;
    if (!organizationId) {
      return res.status(400).json({ message: 'Organization ID is required' });
    }
    const patientId = await generatePatientId(organizationId);
    res.json({ patientId });
  } catch (error) {
    console.error('Error generating patient ID:', error);
    res.status(500).json({ message: error.message });
  }
};

// Generate 10-Second AI Patient Summary using Groq
export const getPatientAISummary = async (req, res) => {
  const { id } = req.params;
  try {
    let patient = await Patient.findOne({ organizationId: req.tenantId, patientId: id });
    if (!patient) {
      if (id.match(/^[0-9a-fA-F]{24}$/)) {
        patient = await Patient.findOne({ organizationId: req.tenantId, _id: id });
      }
    }
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    
    const patientOrgId = patient.organizationId || req.tenantId;

    // Fetch recent medical records scoped to this patient's organization
    const records = await MedicalRecord.find({
      ...(patientOrgId ? { organizationId: patientOrgId } : {}),
      patientId: patient._id
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    
    // Fetch recent past appointments with visitNotes scoped to this patient's organization
    const pastAppointments = await Appointment.find({
      ...(patientOrgId ? { organizationId: patientOrgId } : {}),
      $or: [
        { patientId: patient.patientId },
        { _id: patient._id }
      ],
      visitNotes: { $exists: true, $ne: '' }
    })
      .sort({ createdAt: -1 })
      .limit(3)
      .lean();

    const pastNotesString = pastAppointments.length > 0 
      ? pastAppointments.map(a => `- Date: ${a.date} | Dr. ${a.doctorName} | Notes: ${a.visitNotes} | Reason: ${a.reason || 'N/A'}`).join('\n')
      : 'No past visit notes available.';

    const contextInfo = `
Patient: ${patient.fullName || patient.firstName + ' ' + (patient.lastName || '')}
Age: ${patient.age || 'Unknown'} ${patient.ageType || 'Year'}s
Gender: ${patient.gender || 'Not specified'}
Blood Group: ${patient.bloodGroup || 'Not specified'}

Past Medical History: ${patient.pastMedicalHistory || 'None logged.'}
Allergies: ${patient.allergies || 'None logged.'}
Current Medications: ${patient.currentMedications || 'None logged.'}

Recent Medical Records/Visits: 
${records.length > 0 ? records.map(r => `- [${r.type}] ${r.title} : ${r.description || ''} (Status: ${r.status})`).join('\n') : 'No recent records found.'}

Past Doctor Visit Notes:
${pastNotesString}
`;

    const systemPrompt = `You are an expert AI clinical assistant built into Oviaan. 
Your job is to read the patient's medical history context (provided by the user prompt) and provide an EXTREMELY fast, concise 3-bullet-point summary so a doctor can glance at it before the patient walks in.
Do NOT output any introductory or conversational text like "Here is the summary:" or "Based on the records...". 
ONLY output exactly 3 bullet points starting with "- " or a relevant emoji. Focus on chronic conditions, recent robust issues, and current medications/allergies. Keep the points short and punchy.`;

    const response = await createGroqChatCompletion({
      model: "llama-3.3-70b-versatile",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: contextInfo }
      ],
      max_tokens: 300,
      temperature: 0.2, 
    });

    const summary = response.choices[0].message.content;
    res.json({ text: summary });

  } catch (error) {
    console.error('Error generating AI Summary:', error);
    res.status(500).json({ message: 'Error generating AI patient summary', error: error.message });
  }
};
