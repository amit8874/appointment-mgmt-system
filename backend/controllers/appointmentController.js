import mongoose from 'mongoose';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import Billing from '../models/Billing.js';
import CancelledAppointment from '../models/CancelledAppointment.js';
import OldAppointment from '../models/Appointment.js';
import Notification from '../models/Notification.js';
import Patient from '../models/PaitentEditProfile.js';
import Doctor from '../models/Doctor.js';
import User from '../models/User.js';
import Counter from '../models/Counter.js';
import PatientClinicalNote from '../models/PatientClinicalNote.js';
import { incrementUsage } from '../middleware/subscription.js';
import { generatePatientId, getMonthlyPrefix } from '../utils/idGenerator.js';
import Organization from '../models/Organization.js';
import { sendWhatsAppTemplate } from '../services/whatsappService.js';
import { sanitizePhone } from '../utils/phoneUtils.js';
import OTP from '../models/OTP.js';
import { syncPatientDataToDependents } from '../utils/patientSync.js';
import { formatPatientFullName, cleanPatientName, sanitizePatientNames } from '../utils/nameUtils.js';

/**
 * Helper to safely create or link an appointment clinical note without creating duplicates.
 */
const saveAppointmentClinicalNote = async ({
  organizationId,
  patientId,
  doctorId,
  doctorName,
  appointmentId,
  patientName,
  patientPhone,
  date,
  time,
  title,
  note,
  noteType,
  priority,
  userId,
  userRole
}) => {
  if (!note || typeof note !== 'string' || !note.trim()) return null;
  try {
    const trimmedNote = note.trim();
    const recentThreshold = new Date(Date.now() - 5 * 60 * 1000); // 5 minutes

    const orConditions = [];
    if (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) {
      orConditions.push({ appointmentId });
    }
    const matchCond = {
      note: trimmedNote,
      createdAt: { $gte: recentThreshold }
    };
    if (patientId && mongoose.Types.ObjectId.isValid(patientId)) {
      matchCond.patientId = patientId;
    } else if (patientName) {
      matchCond.patientName = patientName;
    }
    orConditions.push(matchCond);

    const existingNote = await PatientClinicalNote.findOne({
      organizationId,
      $or: orConditions
    });

    if (existingNote) {
      if (appointmentId && (!existingNote.appointmentId || String(existingNote.appointmentId) !== String(appointmentId))) {
        existingNote.appointmentId = appointmentId;
        await existingNote.save();
      }
      return existingNote;
    }

    return await PatientClinicalNote.create({
      organizationId,
      patientId: (patientId && mongoose.Types.ObjectId.isValid(patientId)) ? patientId : undefined,
      doctorId: (doctorId && mongoose.Types.ObjectId.isValid(doctorId)) ? doctorId : undefined,
      appointmentId: (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) ? appointmentId : undefined,
      patientName: patientName || '',
      patientPhone: patientPhone || '',
      doctorName: doctorName || '',
      appointmentDate: date || '',
      appointmentTime: time || '',
      title: title || 'Appointment Note',
      note: trimmedNote,
      noteType: noteType || 'appointment',
      priority: priority || 'medium',
      createdBy: (userId && mongoose.Types.ObjectId.isValid(userId)) ? userId : undefined,
      createdByRole: userRole || 'doctor'
    });
  } catch (err) {
    console.error('[AppointmentController] Error in saveAppointmentClinicalNote:', err);
    return null;
  }
};

/**
 * Helper to send a dedicated WhatsApp appointment alert to the selected doctor.
 * Template:
 * Hello Dr. {{1}},
 * A new patient appointment has been scheduled for you at {{2}}.
 * Appointment Details:
 * • Patient Name: {{3}}
 * • Date: {{4}}
 * • Slot Time: {{5}}
 * Thank You.
 * Team Oviaan.
 */
const sendDoctorAppointmentWhatsApp = async ({
  organizationId,
  doctorId,
  doctorName,
  patientName,
  date,
  time,
  appointmentId,
  req
}) => {
  try {
    let doctorPhone = '';
    let targetDoctor = null;

    if (doctorId && mongoose.Types.ObjectId.isValid(doctorId)) {
      targetDoctor = await Doctor.findById(doctorId);
    } else if (doctorId) {
      targetDoctor = await Doctor.findOne({ organizationId, doctorId });
    }

    if (!targetDoctor && doctorName) {
      targetDoctor = await Doctor.findOne({ organizationId, name: doctorName });
    }

    if (targetDoctor) {
      doctorPhone = targetDoctor.phone || targetDoctor.mobile;
      if (!doctorPhone && targetDoctor.userId) {
        const docUser = await User.findById(targetDoctor.userId);
        doctorPhone = docUser?.mobile || docUser?.phone;
      }
    }

    if (!doctorPhone) {
      console.warn(`[WhatsApp] Cannot send doctor alert: No phone number found for doctor ${doctorName || doctorId}`);
      return null;
    }

    const sanitizedDocMobile = sanitizePhone(doctorPhone);
    const docTemplate = process.env.WHATSAPP_DOCTOR_APPOINTMENT_TEMPLATE || 'doctor_appointment_notification';
    const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

    const organization = await Organization.findById(organizationId);
    const clinicName = organization?.name || 'our clinic';

    const formattedDate = date ? (new Date(date).toLocaleDateString('en-US') === 'Invalid Date' ? date : new Date(date).toLocaleDateString('en-US')) : 'Not Specified';
    const formattedTime = time || 'Not Specified';
    const cleanDoctorName = (targetDoctor?.name || doctorName || 'Doctor').replace(/^Dr\.?\s*/i, '');

    const waResponse = await sendWhatsAppTemplate(
      sanitizedDocMobile,
      docTemplate,
      templateLang,
      [
        cleanDoctorName,          // {{1}}: Doctor Name
        clinicName,               // {{2}}: Clinic Name
        patientName || 'Patient', // {{3}}: Patient Name
        formattedDate,            // {{4}}: Date
        formattedTime             // {{5}}: Slot Time
      ],
      [],
      {
        organizationId,
        chargeCredit: true,
        messageType: 'DOCTOR_APPOINTMENT_ALERT',
        relatedEntityType: 'Appointment',
        relatedEntityId: appointmentId,
        metadata: {
          source: 'appointmentController',
          templateName: docTemplate,
          doctorId: targetDoctor?._id || doctorId,
          doctorPhone: sanitizedDocMobile
        },
        io: req?.app?.get ? req.app.get('io') : undefined
      }
    );

    if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
      console.log(`[WhatsApp] Doctor alert sent to ${cleanDoctorName} (${sanitizedDocMobile}). ID: ${waResponse.messages[0].id}`);
    }

    return waResponse;
  } catch (err) {
    console.error('Error sending doctor WhatsApp alert:', err);
    return null;
  }
};

export const getDoctorAppointments = async (req, res) => {
  try {
    const { doctorId } = req.params;
    const organizationId = req.tenantId;
    const query = { doctorId, organizationId };
    
    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(query).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(query).sort({ createdAt: -1 }),
      CancelledAppointment.find(query).sort({ createdAt: -1 }),
      OldAppointment.find(query).sort({ createdAt: -1 })
    ]);


    const all = [
      ...pending.map(app => ({ ...app.toObject(), status: 'pending' })),
      ...confirmed.map(app => ({ ...app.toObject(), status: app.status || 'confirmed' })),
      ...cancelled.map(app => ({ ...app.toObject(), status: 'cancelled' })),
      ...oldAppointments.map(app => ({ ...app.toObject() }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(all);
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getPatientSummary = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;
    
    let patientFilter = {};
    
    if (/^[a-fA-F0-9]{24}$/.test(patientId)) {
      let patient = await Patient.findOne({
        $or: [
          { _id: patientId },
          { patientId: patientId }
        ],
        ...(organizationId ? { organizationId } : {})
      });
      
      // If no patient record found by that ID, it might be a User ID
      if (!patient) {
        const user = await User.findById(patientId);
        if (user && user.role === 'patient') {
          // Find clinical patient by user's mobile + name (standard link)
          patient = await Patient.findOne({ 
            mobile: user.mobile,
            ...(organizationId ? { organizationId } : { organizationId: user.organizationId })
          });
        }
      }

      if (patient) {
        patientFilter = {
          organizationId: patient.organizationId,
          $or: [
            { patientId: patient.patientId },
            { patientPhone: patient.mobile }
          ]
        };
      } else {
        patientFilter = {
          $or: [
            { patientId: patientId },
            { _id: patientId }
          ]
        };
        if (organizationId) {
          patientFilter.organizationId = organizationId;
        }
      }
    } else {
      patientFilter = { patientId: patientId };
      if (organizationId) {
        patientFilter.organizationId = organizationId;
      }
    }

    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 }),
      ConfirmedAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 }),
      CancelledAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 }),
      OldAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 })
    ]);

    const formatAppt = (app, status) => {
      const obj = app.toObject();
      return {
        ...obj,
        status: status || obj.status,
        organizationName: obj.organizationId ? obj.organizationId.name : 'Unknown Clinic'
      };
    };

    const allAppointments = [
      ...pending.map(app => formatAppt(app, app.status === 'cancelled' ? 'cancelled' : 'confirmed')),
      ...confirmed.map(app => formatAppt(app, app.status || 'confirmed')),
      ...cancelled.map(app => formatAppt(app, 'cancelled')),
      ...oldAppointments.map(app => formatAppt(app, app.status === 'cancelled' ? 'cancelled' : (app.status || 'confirmed')))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // Enrich appointments with Doctor qualification & specialization
    const doctorIds = [...new Set(allAppointments.map(a => a.doctorId).filter(Boolean))];
    let docMap = {};
    if (doctorIds.length > 0) {
      const doctors = await Doctor.find({
        $or: [
          { doctorId: { $in: doctorIds } },
          { _id: { $in: doctorIds.filter(id => mongoose.Types.ObjectId.isValid(id)) } }
        ]
      }).select('doctorId qualification specialization department name').lean();

      doctors.forEach(d => {
        if (d.doctorId) docMap[d.doctorId] = d;
        if (d._id) docMap[d._id.toString()] = d;
      });
    }

    const enrichedAppointments = allAppointments.map(app => {
      const doc = docMap[app.doctorId];
      return {
        ...app,
        doctorQualification: app.doctorQualification || doc?.qualification || '',
        doctorSpecialization: app.doctorSpecialization || app.specialty || doc?.specialization || doc?.department || ''
      };
    });

    res.json(enrichedAppointments);
  } catch (error) {
    console.error('Error fetching global appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const bookPatientAppointment = async (req, res) => {
  try {
    const { organizationId, patientId, doctorId, doctorName, specialty, date, time, reason, symptoms, notes, amount, paymentStatus, paymentMethod, patientDetails, sendWhatsApp = false, sendWhatsAppToDoctor = false, skipBilling = false, isNewPatient = false } = req.body;

    if (!organizationId) return res.status(400).json({ message: 'Organization is required' });
    if (!patientDetails || !patientDetails.firstName) {
      return res.status(400).json({ message: 'Patient first name is required' });
    }

    if (doctorId && date && time) {
      let docObjCheck = null;
      if (mongoose.Types.ObjectId.isValid(doctorId)) {
        docObjCheck = await Doctor.findById(doctorId);
      }
      if (!docObjCheck) {
        docObjCheck = await Doctor.findOne({ doctorId });
      }

      const doctorClauses = [{ doctorId: doctorId.toString() }];
      if (mongoose.Types.ObjectId.isValid(doctorId)) {
        doctorClauses.push({ doctorId: new mongoose.Types.ObjectId(doctorId) });
      }
      if (docObjCheck) {
        doctorClauses.push({ doctorId: docObjCheck._id.toString() });
        if (docObjCheck.doctorId) {
          doctorClauses.push({ doctorId: docObjCheck.doctorId });
        }
        if (docObjCheck.name) {
          const cleanName = docObjCheck.name.replace(/^Dr\.?\s*/i, '').trim();
          doctorClauses.push({ doctorName: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') });
        }
      }

      const tenantFilter = {
        organizationId,
        date,
        time,
        $or: doctorClauses
      };
      const [pending, confirmed] = await Promise.all([
        PendingAppointment.findOne(tenantFilter),
        ConfirmedAppointment.findOne(tenantFilter)
      ]);

      if (pending || confirmed) {
        return res.status(400).json({ message: 'This time slot is already booked for this doctor' });
      }
    }

    let existingPatient = null;
    const candidateId = (patientId || patientDetails?.patientId || '').toString().trim();
    
    // 1. First try to find by patientId OR MongoDB _id
    if (candidateId && candidateId !== 'Loading...') {
      existingPatient = await Patient.findOne({ organizationId, patientId: candidateId });
      if (!existingPatient && mongoose.Types.ObjectId.isValid(candidateId)) {
        existingPatient = await Patient.findOne({ organizationId, _id: candidateId });
      }
    }

    // If caller explicitly indicated this is a new patient registration, do not overwrite an existing patient record with this ID
    if (isNewPatient && existingPatient && !candidateId.startsWith(getMonthlyPrefix())) {
      return res.status(400).json({
        message: `Patient ID "${candidateId}" is already registered to ${existingPatient.fullName || existingPatient.firstName}. Please use a different Patient ID.`
      });
    }

    if (!existingPatient) {
      let newPatientId = '';
      if (candidateId && candidateId !== 'Loading...') {
        const dup = await Patient.findOne({ organizationId, patientId: candidateId });
        if (dup && candidateId.startsWith(getMonthlyPrefix())) {
          newPatientId = await generatePatientId(organizationId || req.tenantId);
        } else if (dup) {
          return res.status(400).json({
            message: `Patient ID "${candidateId}" is already registered to ${dup.fullName || dup.firstName}. Please use a different Patient ID.`
          });
        }
        newPatientId = candidateId;
      } else {
        newPatientId = await generatePatientId(organizationId);
      }

      const sanitizedNames = sanitizePatientNames(patientDetails.designation, patientDetails.firstName, patientDetails.lastName);

      existingPatient = new Patient({
        organizationId,
        patientId: newPatientId,
        designation: sanitizedNames.designation || '',
        firstName: sanitizedNames.firstName || '',
        lastName: sanitizedNames.lastName || '',
        fullName: sanitizedNames.fullName || 'Unknown Patient',
        mobile: patientDetails.phone || '',
        email: patientDetails.email || '',
        address: patientDetails.address || '',
        city: patientDetails.city || '',
        state: patientDetails.state || '',
        zip: patientDetails.zip || '',
        bloodGroup: patientDetails.bloodGroup || undefined,
        religion: patientDetails.religion || '',
        alternateMobile: patientDetails.alternateMobile || '',
        emergencyContact: patientDetails.emergencyContact || '',
        emergencyPhone: patientDetails.emergencyPhone || '',
        allergies: patientDetails.allergies || '',
        pastMedicalHistory: patientDetails.pastMedicalHistory || '',
        age: patientDetails.age,
        ageType: patientDetails.ageType || 'Year',
        gender: patientDetails.gender ? (patientDetails.gender.charAt(0).toUpperCase() + patientDetails.gender.slice(1).toLowerCase()) : undefined,
      });

      try {
        await existingPatient.save();
      } catch (saveError) {
        // Handle duplicate key error if it happens despite our preceding check
        if (saveError.code === 11000) {
          existingPatient = await Patient.findOne({ organizationId, mobile: patientDetails.phone });
          if (!existingPatient) throw saveError;
        } else {
          throw saveError;
        }
      }
    } else {
      if (!existingPatient.organizationId) {
        existingPatient.organizationId = organizationId;
      }
      if (patientDetails.email) existingPatient.email = patientDetails.email;
      if (patientDetails.address) existingPatient.address = patientDetails.address;
      if (patientDetails.city) existingPatient.city = patientDetails.city;
      if (patientDetails.state) existingPatient.state = patientDetails.state;
      if (patientDetails.zip) existingPatient.zip = patientDetails.zip;
      if (patientDetails.bloodGroup) existingPatient.bloodGroup = patientDetails.bloodGroup;
      if (patientDetails.religion) existingPatient.religion = patientDetails.religion;
      if (patientDetails.alternateMobile) existingPatient.alternateMobile = patientDetails.alternateMobile;
      if (patientDetails.emergencyContact) existingPatient.emergencyContact = patientDetails.emergencyContact;
      if (patientDetails.emergencyPhone) existingPatient.emergencyPhone = patientDetails.emergencyPhone;
      if (patientDetails.allergies) existingPatient.allergies = patientDetails.allergies;
      if (patientDetails.pastMedicalHistory) existingPatient.pastMedicalHistory = patientDetails.pastMedicalHistory;
    }
    
    // Always update the Patient's assigned doctor to the latest booked doctor
    existingPatient.assignedDoctor = doctorName || '';
    existingPatient.assignedDoctorId = doctorId || '';
    
    // Generate numeric shortId for appointment (standardizing)
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const baseId = 23440000;
    const shortId = (baseId + counter.value).toString();
    
    existingPatient.lastShortId = shortId;
    if (!existingPatient.lastVisit || new Date(date) >= new Date(existingPatient.lastVisit)) {
      existingPatient.lastVisit = date;
    }
    await existingPatient.save();
    
    const patientIdToUse = existingPatient.patientId || existingPatient._id.toString();
    const patientName = formatPatientFullName(patientDetails.designation, patientDetails.firstName, patientDetails.lastName) || 'Unknown Patient';

    // Look up doctor details
    let docObj = null;
    if (doctorId) {
      if (mongoose.Types.ObjectId.isValid(doctorId)) {
        docObj = await Doctor.findById(doctorId);
      }
      if (!docObj) {
        docObj = await Doctor.findOne({ doctorId });
      }
    }
    const finalAmount = Number(amount) || docObj?.fee || 500;

    const normalizedPaymentStatus = (paymentStatus || '').toLowerCase();
    const isPaid = normalizedPaymentStatus === 'paid';
    
    // Doctor appointments are always confirmed bookings
    const AppointmentModel = ConfirmedAppointment;

    // Use doctor's unique _id as doctorId to guarantee isolation between multiple doctors in the clinic
    const resolvedDoctorId = docObj ? docObj._id.toString() : (doctorId ? doctorId.toString() : '');
    const resolvedDoctorName = doctorName || docObj?.name || '';

    const appointment = new AppointmentModel({
      shortId,
      organizationId,
      patientId: patientIdToUse,
      designation: patientDetails.designation,
      firstName: patientDetails.firstName,
      lastName: patientDetails.lastName,
      doctorId: resolvedDoctorId,
      doctorName: resolvedDoctorName,
      specialty: specialty || docObj?.specialization || 'General',
      date: date || '',
      time: time || '',
      reason: reason || '',
      symptoms: symptoms || '',
      notes: notes || '',
      patientName,
      patientPhone: patientDetails.phone || '',
      patientEmail: patientDetails.email || '',
      patientAge: patientDetails.age,
      ageType: patientDetails.ageType || 'Year',
      rateListType: patientDetails.rateListType || 'Main',
      dispatchMethods: patientDetails.dispatchMethods || [],
      amount: finalAmount,
      paymentStatus: paymentStatus || 'pending',
      paymentMethod: paymentMethod || 'N/A',
      status: 'confirmed'
    });

    await appointment.save();

    if (notes && notes.trim() !== '') {
      await saveAppointmentClinicalNote({
        organizationId,
        patientId: existingPatient?._id,
        doctorId: docObj ? docObj._id : (mongoose.Types.ObjectId.isValid(doctorId) ? doctorId : undefined),
        appointmentId: appointment._id,
        patientName,
        patientPhone: patientDetails?.phone || '',
        doctorName: doctorName || (docObj ? docObj.name : ''),
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: notes,
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || existingPatient?._id,
        userRole: req.user?.role || 'doctor'
      });
    }

    try {
      const staffUsers = await User.find({ organizationId, role: { $in: ['superadmin', 'orgadmin', 'admin', 'receptionist'] } });
      const notifications = staffUsers.map(user => {
        let message = `New appointment booked by ${patientName} with Dr. ${doctorName || 'Unassigned'} on ${date || 'unscheduled date'} at ${time || 'unscheduled time'} - Fee: ₹${finalAmount}`;
        if (user.role === 'doctor') {
          message = `New appointment: ${patientName} booked with Dr. ${doctorName || 'Unassigned'} on ${date || 'unscheduled date'} at ${time || 'unscheduled time'} - Fee: ₹${finalAmount}`;
        }
        return {
          organizationId,
          message,
          type: 'info',
          userId: user._id,
          appointmentId: appointment._id,
          category: 'appointment_booking',
          createdAt: new Date()
        };
      });
      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    } catch (notifError) {
      console.error('Error creating notifications:', notifError);
    }

    // Create Billing Record
    if (!skipBilling) {
      try {
        const billCounter = await Counter.findOneAndUpdate(
          { name: `billId_${organizationId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        const billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
        
        const fee = finalAmount;
  
        const newBill = new Billing({
          billId,
          organizationId: organizationId,
          patientId: patientIdToUse,
          patientName,
          patientPhone: patientDetails.phone || '',
          doctorId: docObj ? docObj.doctorId : doctorId || '',
          doctorName: doctorName || '',
          amount: fee,
          paidAmount: paymentStatus === 'paid' ? fee : 0,
          dueAmount: paymentStatus === 'paid' ? 0 : fee,
          appointmentId: appointment._id.toString(),
          appointmentDate: date || '',
          appointmentTime: time || '',
          items: [{ description: 'Consultation Fee', cost: fee, unitPrice: fee, subtotal: fee, qty: 1 }],
          status: paymentStatus === 'paid' ? 'Paid' : 'Pending',
          notes: `Patient Web Booking on ${date || ''} at ${time || ''}`,
          paymentMethod: paymentMethod || 'N/A'
        });
        await newBill.save();
      } catch (billingError) {
        console.error('Error creating linked bill for patient booking:', billingError);
      }
    }

    const responseData = {
      ...appointment.toObject(),
      patientDbId: existingPatient._id
    };

    res.status(201).json(responseData);

    // 8. Send WhatsApp Confirmation Message to Patient
    if (sendWhatsApp) {
      try {
        const organization = await Organization.findById(organizationId);
      const clinicName = organization?.name || 'our clinic';
      
      // Construct full address
      let fullAddress = '';
      if (organization?.address) {
        const { street, city, state, zipCode } = organization.address;
        fullAddress = [street, city, state, zipCode].filter(Boolean).join(', ');
      }
      
      const sanitizedMobile = sanitizePhone(patientDetails.phone);
      const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        confirmationTemplate,
        templateLang,
        [
          patientName || 'Patient',
          doctorName || 'Doctor',
          clinicName,
          date ? (new Date(date).toLocaleDateString('en-US') === 'Invalid Date' ? date : new Date(date).toLocaleDateString('en-US')) : 'Not Specified',
          time || 'Not Specified'
        ],
        [],
        {
          organizationId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CONFIRMATION',
          relatedEntityType: 'Appointment',
          relatedEntityId: appointment._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_confirmation'
          },
          io: req.app.get('io')
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Intake booking confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send intake booking confirmation:', waError.message);
    }
  }

  // 9. Send WhatsApp Alert to Selected Doctor
  if (sendWhatsAppToDoctor) {
    await sendDoctorAppointmentWhatsApp({
      organizationId,
      doctorId,
      doctorName,
      patientName,
      date,
      time,
      appointmentId: appointment._id,
      req
    });
  }
} catch (error) {
    console.error('Error booking appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

// Send WhatsApp OTP
export const sendWhatsAppOTP = async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ message: 'Phone number is required' });

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Store OTP in database (will expire in 5 mins)
    await OTP.findOneAndUpdate(
      { phone },
      { otp, createdAt: new Date() },
      { upsert: true, new: true }
    );

    // Format phone for WhatsApp
    const sanitizedPhone = sanitizePhone(phone);

    // Send via WhatsApp Template
    try {
      const otpTemplate = process.env.WHATSAPP_OTP_TEMPLATE || 'registration_otp';
      const otpLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
      
      const response = await sendWhatsAppTemplate(sanitizedPhone, otpTemplate, otpLang, [otp], [otp]);
      
      if (response && response.messages && response.messages[0] && response.messages[0].id) {
        return res.json({ success: true, message: 'OTP sent successfully', wamid: response.messages[0].id });
      } else {
        console.error('[OTP] Meta API success but no message ID returned:', response);
        return res.status(500).json({ message: 'Failed to deliver OTP' });
      }
    } catch (waError) {
      console.error('WhatsApp Template Error:', waError.response?.data || waError.message);
      return res.status(500).json({ message: 'Failed to send OTP' });
    }
  } catch (error) {
    console.error('Error sending OTP:', error);
    res.status(500).json({ message: 'Failed to send OTP' });
  }
};

// Verify WhatsApp OTP
export const verifyWhatsAppOTP = async (req, res) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) return res.status(400).json({ message: 'Phone and OTP are required' });

    const record = await OTP.findOne({ phone, otp });
    if (!record) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    // Delete OTP once verified
    await OTP.deleteOne({ _id: record._id });

    res.json({ success: true, message: 'OTP verified successfully' });
  } catch (error) {
    console.error('Error verifying OTP:', error);
    res.status(500).json({ message: 'Failed to verify OTP' });
  }
};

export const getPatientAppointments = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;
    
    let patientFilter = {};
    
    if (mongoose.Types.ObjectId.isValid(patientId)) {
      // 1. Try to find by Patient _id
      let patient = await Patient.findOne({ _id: patientId, ...(organizationId ? { organizationId } : {}) });
      
      // 2. If not found, try to find a User, then the Patient by that User's mobile
      if (!patient) {
        const user = await User.findById(patientId);
        if (user && user.role === 'patient') {
          patient = await Patient.findOne({ 
            mobile: user.mobile,
            ...(organizationId ? { organizationId } : { organizationId: user.organizationId })
          });
        }
      }

      if (patient) {
        patientFilter = {
          organizationId: patient.organizationId,
          $or: [
            { patientId: patient.patientId },
            { patientPhone: patient.mobile }
          ]
        };
      } else {
        patientFilter = {
          $or: [
            { patientId: patientId },
            { _id: patientId }
          ]
        };
        if (organizationId) {
          patientFilter.organizationId = organizationId;
        }
      }
    } else {
      patientFilter = { patientId: patientId };
      if (organizationId) {
        patientFilter.organizationId = organizationId;
      }
    }
    
    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(patientFilter).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(patientFilter).sort({ createdAt: -1 }),
      CancelledAppointment.find(patientFilter).sort({ createdAt: -1 }),
      OldAppointment.find(patientFilter).sort({ createdAt: -1 })
    ]);

    const allAppointments = [
      ...pending.map(app => ({
        ...app.toObject(),
        status: 'pending',
        organizationId: app.organizationId,
        appointmentId: app._id
      })),
      ...confirmed.map(app => ({
        ...app.toObject(),
        status: 'confirmed',
        organizationId: app.organizationId,
        appointmentId: app._id
      })),
      ...cancelled.map(app => ({
        ...app.toObject(),
        status: 'cancelled',
        organizationId: app.organizationId,
        appointmentId: app._id
      })),
      ...oldAppointments.map(app => ({
        ...app.toObject(),
        status: app.status || 'completed',
        organizationId: app.organizationId,
        appointmentId: app._id
      }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(allAppointments);
  } catch (error) {
    console.error('Error fetching patient appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getPatientTenantAppointments = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;
    
    let patientFilter = { organizationId };
    
    // Check if the provided ID is a valid MongoDB ObjectId
    if (mongoose.Types.ObjectId.isValid(patientId)) {
      // 1. Try to find by Patient _id
      let patient = await Patient.findOne({ _id: patientId, organizationId });
      
      // 2. If not found, try to find a User, then the Patient by that User's mobile
      if (!patient) {
        const user = await User.findById(patientId);
        if (user && user.role === 'patient') {
          patient = await Patient.findOne({ mobile: user.mobile, organizationId });
        }
      }

      if (patient) {
        // We found a clinical record! Search by Clinical ID OR Mobile
        patientFilter.$or = [
          { patientId: patient.patientId },
          { patientPhone: patient.mobile }
        ];
      } else {
        // Could be a direct User ID login but no Patient record (unlikely with our sync)
        patientFilter.patientId = patientId; 
      }
    } else {
      // It's a clinical ID string (e.g., P0001)
      patientFilter.patientId = patientId;
    }

    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(patientFilter).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(patientFilter).sort({ createdAt: -1 }),
      CancelledAppointment.find(patientFilter).sort({ createdAt: -1 }),
      OldAppointment.find(patientFilter).sort({ createdAt: -1 })
    ]);

    const allAppointments = [
      ...pending.map(app => ({ ...app.toObject(), status: 'pending' })),
      ...confirmed.map(app => ({ ...app.toObject(), status: 'confirmed' })),
      ...cancelled.map(app => ({ ...app.toObject(), status: 'cancelled' })),
      ...oldAppointments.map(app => ({ ...app.toObject() }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(allAppointments);
  } catch (error) {
    console.error('Error fetching tenant-specific patient appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getAllAppointments = async (req, res) => {
  try {
    const { date } = req.query;
    let query = { organizationId: req.tenantId };
    if (date) {
      query.date = date;
    }

    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(query).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(query).sort({ createdAt: -1 }),
      CancelledAppointment.find(query).sort({ createdAt: -1 }),
      OldAppointment.find(query).sort({ createdAt: -1 })
    ]);

    const allAppointments = [
      ...pending.map(app => ({ ...app.toObject(), status: 'pending' })),
      ...confirmed.map(app => ({ ...app.toObject(), status: 'confirmed' })),
      ...cancelled.map(app => ({ ...app.toObject(), status: 'cancelled' })),
      ...oldAppointments.map(app => ({ ...app.toObject() }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(allAppointments);
  } catch (error) {
    console.error('Error fetching all appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const bookAppointment = async (req, res) => {
  try {
    const { patientId, doctorId, doctorName, specialty, date, time, reason, symptoms, patientDetails, amount, sendWhatsApp = false, sendWhatsAppToDoctor = false, skipBilling = false, isNewPatient = false } = req.body;

    if (!patientDetails || !patientDetails.firstName) return res.status(400).json({ message: 'Patient first name is required' });

    if (doctorId && date && time) {
      let docObjCheck = null;
      if (mongoose.Types.ObjectId.isValid(doctorId)) {
        docObjCheck = await Doctor.findById(doctorId);
      }
      if (!docObjCheck) {
        docObjCheck = await Doctor.findOne({ doctorId });
      }

      const doctorClauses = [{ doctorId: doctorId.toString() }];
      if (mongoose.Types.ObjectId.isValid(doctorId)) {
        doctorClauses.push({ doctorId: new mongoose.Types.ObjectId(doctorId) });
      }
      if (docObjCheck) {
        doctorClauses.push({ doctorId: docObjCheck._id.toString() });
        if (docObjCheck.doctorId) {
          doctorClauses.push({ doctorId: docObjCheck.doctorId });
        }
        if (docObjCheck.name) {
          const cleanName = docObjCheck.name.replace(/^Dr\.?\s*/i, '').trim();
          doctorClauses.push({ doctorName: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') });
        }
      }

      const tenantFilter = {
        organizationId: req.tenantId,
        date,
        time,
        $or: doctorClauses
      };
      const [pending, confirmed] = await Promise.all([
        PendingAppointment.findOne(tenantFilter),
        ConfirmedAppointment.findOne(tenantFilter)
      ]);

      if (pending || confirmed) {
        return res.status(400).json({ message: 'This time slot is already booked for this doctor' });
      }
    }

    // Generate numeric shortId for appointment (standardizing with public bookings)
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const baseId = 23440000;
    const shortId = (baseId + counter.value).toString();

    let candidateId = (patientId || patientDetails?.patientId || '').toString().trim();
    let existingPatient = null;

    // First try by ID
    if (candidateId && candidateId !== 'Loading...') {
      existingPatient = await Patient.findOne({ organizationId: req.tenantId, patientId: candidateId });
      if (!existingPatient && mongoose.Types.ObjectId.isValid(candidateId)) {
        existingPatient = await Patient.findOne({ organizationId: req.tenantId, _id: candidateId });
      }
    }

    if (isNewPatient && existingPatient && !candidateId.startsWith(getMonthlyPrefix())) {
      return res.status(400).json({
        message: `Patient ID "${candidateId}" is already registered to ${existingPatient.fullName || existingPatient.firstName}. Please use a different Patient ID.`
      });
    }

    if (!existingPatient) {
      let newPatientId = '';
      if (candidateId && candidateId !== 'Loading...') {
        const dup = await Patient.findOne({ organizationId: req.tenantId, patientId: candidateId });
        if (dup && candidateId.startsWith(getMonthlyPrefix())) {
          newPatientId = await generatePatientId(organizationId || req.tenantId);
        } else if (dup) {
          return res.status(400).json({
            message: `Patient ID "${candidateId}" is already registered to ${dup.fullName || dup.firstName}. Please use a different Patient ID.`
          });
        }
        newPatientId = candidateId;
      } else {
        newPatientId = await generatePatientId(req.tenantId);
      }

      existingPatient = new Patient({
        organizationId: req.tenantId,
        patientId: newPatientId,
        designation: patientDetails.designation || '',
        firstName: patientDetails.firstName || '',
        lastName: patientDetails.lastName || '',
        fullName: formatPatientFullName(patientDetails.designation, patientDetails.firstName, patientDetails.lastName) || 'Unknown Patient',
        mobile: patientDetails.phone || '',
        email: patientDetails.email || '',
        address: patientDetails.address || '',
        age: patientDetails.age,
        gender: patientDetails.gender ? (patientDetails.gender.charAt(0).toUpperCase() + patientDetails.gender.slice(1).toLowerCase()) : undefined,
        dateOfBirth: patientDetails.dateOfBirth,
        bloodGroup: patientDetails.bloodGroup || undefined,
        religion: patientDetails.religion || '',
        status: 'active'
      });

      await existingPatient.save();
    } else {
      const updateData = {};
      if (patientDetails.firstName) updateData.firstName = patientDetails.firstName;
      if (patientDetails.lastName) updateData.lastName = patientDetails.lastName;
      if (patientDetails.firstName || patientDetails.lastName) {
        const des = patientDetails.designation || existingPatient.designation;
        const first = patientDetails.firstName || existingPatient.firstName;
        const last = patientDetails.lastName || existingPatient.lastName;
        updateData.fullName = formatPatientFullName(des, first, last);
        updateData.firstName = first;
        updateData.lastName = last;
        if (patientDetails.designation) updateData.designation = patientDetails.designation;
      }
      if (patientDetails.email) updateData.email = patientDetails.email;
      if (patientDetails.address) updateData.address = patientDetails.address;
      if (patientDetails.age) updateData.age = patientDetails.age;
      if (patientDetails.gender) {
        const genderMap = { male: 'Male', female: 'Female', other: 'Other' };
        updateData.gender = genderMap[patientDetails.gender.toLowerCase()] || patientDetails.gender;
      }
      if (patientDetails.dateOfBirth) updateData.dateOfBirth = patientDetails.dateOfBirth;
      if (patientDetails.bloodGroup && patientDetails.bloodGroup.trim()) {
        updateData.bloodGroup = patientDetails.bloodGroup;
      }
      if (patientDetails.religion !== undefined) {
        updateData.religion = patientDetails.religion;
      }
      
      if (Object.keys(updateData).length > 0) {
        await Patient.findByIdAndUpdate(existingPatient._id, updateData, { runValidators: true });
        await syncPatientDataToDependents(req.tenantId, existingPatient.patientId, existingPatient._id, updateData);
      }
    }

    patientIdToUse = existingPatient.patientId || existingPatient._id.toString();

    const patientName = patientDetails?.firstName 
      ? `${patientDetails.firstName} ${patientDetails.lastName || ''}`.trim()
      : 'Unknown Patient';
    const patientPhone = patientDetails?.phone || '';
    const patientEmail = patientDetails?.email || '';

    // Look up doctor details
    let docObj = null;
    if (doctorId) {
      if (mongoose.Types.ObjectId.isValid(doctorId)) {
        docObj = await Doctor.findById(doctorId);
      }
      if (!docObj) {
        docObj = await Doctor.findOne({ doctorId });
      }
    }
    const fee = docObj?.fee || 500;

    const resolvedDoctorId = docObj ? docObj._id.toString() : (doctorId ? doctorId.toString() : '');
    const resolvedDoctorName = doctorName || docObj?.name || '';

    const appointment = new ConfirmedAppointment({
      shortId,
      organizationId: req.tenantId,
      patientId: patientIdToUse,
      doctorId: resolvedDoctorId,
      doctorName: resolvedDoctorName,
      specialty: specialty || docObj?.specialization || 'General',
      date: date || '',
      time: time || '',
      reason: reason || '',
      symptoms: symptoms || '',
      patientName,
      patientPhone,
      patientEmail,
      patientAge: patientDetails.age,
      amount: fee,
      paymentStatus: 'pending',
      status: 'confirmed'
    });

    await appointment.save();

    if (notes && notes.trim() !== '') {
      await saveAppointmentClinicalNote({
        organizationId,
        patientId: existingPatient?._id,
        doctorId: docObj ? docObj._id : (mongoose.Types.ObjectId.isValid(doctorId) ? doctorId : undefined),
        appointmentId: appointment._id,
        patientName,
        patientPhone: patientDetails?.phone || '',
        doctorName: doctorName || (docObj ? docObj.name : ''),
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: notes,
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || existingPatient?._id,
        userRole: req.user?.role || 'doctor'
      });
    }

    // Update patient's lastVisit date and reference the latest appointment ID
    if (existingPatient) {
      existingPatient.lastVisit = date || '';
      existingPatient.lastShortId = shortId;
      await existingPatient.save();
    }

    await incrementUsage('appointmentsThisMonth')(req, res, () => {});

    try {
      const notificationCount = await Notification.countDocuments({ organizationId: req.tenantId });

      if (notificationCount >= 50) {
        const oldestNotification = await Notification.findOne({ organizationId: req.tenantId }).sort({ createdAt: 1 });
        if (oldestNotification) {
          await Notification.findByIdAndDelete(oldestNotification._id);
        }
      }

      const notification = new Notification({
        organizationId: req.tenantId,
        message: `New appointment booked: ${patientDetails.firstName} ${patientDetails.lastName} with ${doctorName} on ${date} at ${time}`,
        type: 'info',
        category: 'appointment_booking',
        appointmentId: appointment._id,
      });
      await notification.save();
    } catch (notificationError) {
      console.error('Error creating notification:', notificationError);
    }
    
    // Create Billing Record
    if (!skipBilling) {
      try {
        const billCounter = await Counter.findOneAndUpdate(
          { name: `billId_${req.tenantId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        const billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
        
        // Look up doctor fee
        let docObj = await Doctor.findOne({ doctorId });
        if (!docObj) {
          docObj = await Doctor.findById(doctorId);
        }
        const fee = Number(amount) || docObj?.fee || 500;
  
        const newBill = new Billing({
          billId,
          organizationId: req.tenantId,
          patientId: patientIdToUse,
          patientName,
          patientPhone: patientPhone || '',
          doctorId: docObj ? docObj.doctorId : doctorId,
          doctorName: doctorName || '',
          amount: fee,
          paidAmount: 0,
          dueAmount: fee,
          appointmentId: appointment._id.toString(),
          appointmentDate: date,
          appointmentTime: time,
          items: [{ description: 'Consultation Fee', cost: fee, unitPrice: fee, subtotal: fee, qty: 1 }],
          status: 'Pending',
          notes: `Auto-generated for appointment on ${date} at ${time}`,
          paymentMethod: 'N/A'
        });
        await newBill.save();
      } catch (billingError) {
        console.error('Error creating linked bill:', billingError);
      }
    }

    res.status(201).json(appointment);

    // 7. Send WhatsApp Confirmation Message to Patient
    if (sendWhatsApp) {
      try {
      const organization = await Organization.findById(req.tenantId);
      const clinicName = organization?.name || 'our clinic';
      
      // Construct full address
      let fullAddress = '';
      if (organization?.address) {
        const { street, city, state, zipCode } = organization.address;
        fullAddress = [street, city, state, zipCode].filter(Boolean).join(', ');
      }
      
      const sanitizedMobile = sanitizePhone(patientPhone);
      const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        confirmationTemplate,
        templateLang,
        [
          patientName || 'Patient',
          doctorName || 'Doctor',
          clinicName,
          date ? (new Date(date).toLocaleDateString('en-US') === 'Invalid Date' ? date : new Date(date).toLocaleDateString('en-US')) : 'Not Specified',
          time || 'Not Specified'
        ],
        [],
        {
          organizationId: req.tenantId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CONFIRMATION',
          relatedEntityType: 'Appointment',
          relatedEntityId: appointment._id,
          createdBy: req.user?._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_confirmation'
          },
          io: req.app.get('io')
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Internal booking confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      } else {
        console.error('[WhatsApp] Meta API success but no message ID returned:', waResponse);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send internal booking confirmation:', waError.message);
      }
    }

    // 8. Send WhatsApp Alert to Selected Doctor
    if (sendWhatsAppToDoctor) {
      await sendDoctorAppointmentWhatsApp({
        organizationId: req.tenantId,
        doctorId,
        doctorName,
        patientName,
        date,
        time,
        appointmentId: appointment._id,
        req
      });
    }
  } catch (error) {
    console.error('Error booking appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

export const updateAppointmentStatus = async (req, res) => {
  try {
    const { status, cancellationReason } = req.body;
    const appointmentId = req.params.id;

    if (!status) return res.status(400).json({ message: 'Status is required' });

    const orgScope = req.tenantId ? { organizationId: req.tenantId } : {};
    let appointment = await PendingAppointment.findOne({ _id: appointmentId, ...orgScope });
    let currentModel = PendingAppointment;
    if (!appointment) {
      appointment = await ConfirmedAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = ConfirmedAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = CancelledAppointment;
    }
    if (!appointment) {
      appointment = await OldAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = OldAppointment;
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    if (status && status !== appointment.status) {
      let newModel;
      if (status === 'confirmed' || status === 'in-progress' || status === 'arrived' || status === 'waiting' || status === 'with-doctor') newModel = ConfirmedAppointment;
      else if (status === 'completed' || status === 'checkout' || status === 'missed') newModel = OldAppointment;
      else if (status === 'cancelled') newModel = CancelledAppointment;
      else if (status === 'pending') newModel = PendingAppointment;

      const newAppointment = new newModel({
        ...appointment.toObject(),
        _id: appointment._id, // Explicitly preserve the _id across collections
        status: status,
        cancellationReason: cancellationReason || appointment.cancellationReason
      });

      await newAppointment.save();
      await currentModel.findByIdAndDelete(appointmentId);

      // Send WhatsApp Confirmation if status is now 'confirmed'
      if (status === 'confirmed') {
        try {
          const organization = await Organization.findById(appointment.organizationId);
          const clinicName = organization?.name || 'our clinic';
          const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
          
          let whatsappMobile = newAppointment.patientPhone;
          if (whatsappMobile && whatsappMobile.length === 10) {
            whatsappMobile = `91${whatsappMobile}`;
          }

          if (whatsappMobile) {
            const sanitizedMobile = sanitizePhone(whatsappMobile);
            const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
            const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
            
            const waResponse = await sendWhatsAppTemplate(
              sanitizedMobile,
              confirmationTemplate,
              templateLang,
              [
                patientName || 'Patient',
                newAppointment.doctorName || 'Doctor',
                clinicName,
                newAppointment.date ? (new Date(newAppointment.date).toLocaleDateString('en-US') === 'Invalid Date' ? newAppointment.date : new Date(newAppointment.date).toLocaleDateString('en-US')) : 'Not Specified',
                newAppointment.time || 'Not Specified'
              ],
              [],
              {
                organizationId: appointment.organizationId,
                chargeCredit: true,
                messageType: 'APPOINTMENT_CONFIRMATION',
                metadata: {
                  source: 'appointmentController',
                  templateName: 'appointment_confirmation'
                },
                relatedEntityType: 'Appointment',
                relatedEntityId: appointment._id,
                createdBy: req.user?._id
              }
            );
            
            if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
              console.log(`[WhatsApp] Appointment confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
            }
          }
        } catch (waError) {
          console.error('[WhatsApp] Failed to send appointment confirmation:', waError.message);
        }
      }

      // Sync with Billing: If appointment is cancelled, cancel the bill too
      if (status === 'cancelled') {
        try {
          console.log(`[SYNC DEBUG] Attempting to cancel bill for appointmentId: ${appointmentId}`);
          
          // Send WhatsApp Cancellation Notification
          try {
            const organization = await Organization.findById(appointment.organizationId);
            const clinicName = organization?.name || 'our clinic';
            const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
            
            let whatsappMobile = newAppointment.patientPhone;
            if (whatsappMobile && whatsappMobile.length === 10) {
              whatsappMobile = `91${whatsappMobile}`;
            }

            if (whatsappMobile) {
              const sanitizedMobile = sanitizePhone(whatsappMobile);
              const cancellationTemplate = process.env.WHATSAPP_APPOINTMENT_CANCELLATION_TEMPLATE || 'appointment_cancellation';
              const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

              const waResponse = await sendWhatsAppTemplate(
                sanitizedMobile,
                cancellationTemplate,
                templateLang,
                [
                  patientName || 'Patient',
                  newAppointment.doctorName || 'Doctor',
                  clinicName,
                  newAppointment.date ? (new Date(newAppointment.date).toLocaleDateString('en-US') === 'Invalid Date' ? newAppointment.date : new Date(newAppointment.date).toLocaleDateString('en-US')) : 'Not Specified',
                  newAppointment.time || 'Not Specified'
                ],
                [],
                {
                  organizationId: appointment.organizationId,
                  chargeCredit: true,
                  messageType: 'APPOINTMENT_CANCELLED',
                  relatedEntityType: 'Appointment',
                  relatedEntityId: appointment._id,
                  createdBy: req.user?._id,
                  metadata: {
                    source: 'appointmentController',
                    templateName: 'appointment_cancellation'
                  }
                }
              );
              
              if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
                console.log(`[WhatsApp] Appointment cancellation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
              }
            }
          } catch (waError) {
            console.error('[WhatsApp] Failed to send appointment cancellation:', waError.message);
          }

          // Use a more flexible query to ensure we find the bill within this appointment's organization
          const updatedBill = await Billing.findOneAndUpdate(
            {
              organizationId: appointment.organizationId,
              $or: [
                { appointmentId: appointmentId },
                { appointmentId: appointmentId.toString() }
              ]
            },
            { $set: { status: 'Cancelled' } },
            { new: true }
          );

          if (updatedBill) {
            console.log(`[SYNC DEBUG] Bill ${updatedBill.billId} successfully cancelled.`);
          } else {
            console.warn(`[SYNC DEBUG] No Bill record found with appointmentId: ${appointmentId}. Trying fallback...`);
            // Fallback: Find by patient details if appointmentId is missing/incorrect in Billing
            const latestBill = await Billing.findOne({
              patientId: appointment.patientId,
              organizationId: appointment.organizationId,
              status: 'Pending'
            }).sort({ createdAt: -1 });

            if (latestBill && latestBill.amount === appointment.amount) {
              latestBill.status = 'Cancelled';
              await latestBill.save();
              console.log(`[SYNC DEBUG] Fallback: Found and cancelled bill ${latestBill.billId} via patientId match.`);
            }
          }
        } catch (billingSyncError) {
          console.error('[SYNC DEBUG] Error syncing billing status:', billingSyncError);
        }
      }

      return res.json(newAppointment);
    }

    return res.json(appointment);
  } catch (error) {
    console.error('Error updating appointment status:', error);
    res.status(500).json({ message: error.message });
  }
};

export const updateAppointment = async (req, res) => {
  try {
    const { date, time, reason, symptoms, status, cancellationReason } = req.body;
    const appointmentId = req.params.id;

    const orgScope = req.tenantId ? { organizationId: req.tenantId } : {};
    let appointment = await PendingAppointment.findOne({ _id: appointmentId, ...orgScope });
    let currentModel = PendingAppointment;
    if (!appointment) {
      appointment = await ConfirmedAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = ConfirmedAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = CancelledAppointment;
    }
    if (!appointment) {
      appointment = await OldAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = OldAppointment;
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    if (date && time) {
      const slotScope = appointment.organizationId ? { organizationId: appointment.organizationId } : orgScope;
      const [pending, confirmed] = await Promise.all([
        PendingAppointment.findOne({ _id: { $ne: appointmentId }, ...slotScope, doctorId: appointment.doctorId, date, time }),
        ConfirmedAppointment.findOne({ _id: { $ne: appointmentId }, ...slotScope, doctorId: appointment.doctorId, date, time })
      ]);

      if (pending || confirmed) {
        return res.status(400).json({ message: 'This time slot is already booked' });
      }
    }

    if (status && status !== appointment.status) {
      let newModel;
      if (status === 'confirmed' || status === 'in-progress') newModel = ConfirmedAppointment;
      else if (status === 'completed' || status === 'missed') newModel = OldAppointment;
      else if (status === 'cancelled') newModel = CancelledAppointment;
      else if (status === 'pending') newModel = PendingAppointment;

      const newAppointment = new newModel({
        ...appointment.toObject(),
        _id: appointment._id, // Explicitly preserve the _id across collections
        date: date || appointment.date,
        time: time || appointment.time,
        reason: reason !== undefined ? reason : appointment.reason,
        symptoms: symptoms !== undefined ? symptoms : appointment.symptoms,
        notes: req.body.notes !== undefined ? req.body.notes : appointment.notes,
        visitNotes: req.body.visitNotes !== undefined ? req.body.visitNotes : appointment.visitNotes,
        cancellationReason: cancellationReason !== undefined ? cancellationReason : appointment.cancellationReason,
      });

      await newAppointment.save();
      await currentModel.findByIdAndDelete(appointmentId);

      // Send WhatsApp Confirmation if status is now 'confirmed'
      if (status === 'confirmed') {
        try {
          const organization = await Organization.findById(appointment.organizationId);
          const clinicName = organization?.name || 'our clinic';
          const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
          
          let whatsappMobile = newAppointment.patientPhone;
          if (whatsappMobile && whatsappMobile.length === 10) {
            whatsappMobile = `91${whatsappMobile}`;
          }

          if (whatsappMobile) {
            const sanitizedMobile = sanitizePhone(whatsappMobile);
            const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
            const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

            const waResponse = await sendWhatsAppTemplate(
              sanitizedMobile,
              confirmationTemplate,
              templateLang,
              [
                patientName || 'Patient',
                newAppointment.doctorName || 'Doctor',
                clinicName,
                newAppointment.date ? (new Date(newAppointment.date).toLocaleDateString('en-US') === 'Invalid Date' ? newAppointment.date : new Date(newAppointment.date).toLocaleDateString('en-US')) : 'Not Specified',
                newAppointment.time || 'Not Specified'
              ],
              [],
              {
                organizationId: appointment.organizationId,
                chargeCredit: true,
                messageType: 'APPOINTMENT_CONFIRMATION',
                metadata: {
                  source: 'appointmentController',
                  templateName: 'appointment_confirmation'
                },
                relatedEntityType: 'Appointment',
                relatedEntityId: appointment._id,
                createdBy: req.user?._id
              }
            );
            
            if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
              console.log(`[WhatsApp] Appointment confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
            }
          }
        } catch (waError) {
          console.error('[WhatsApp] Failed to send appointment confirmation:', waError.message);
        }
      }

      try {
        if ((status === 'confirmed' || status === 'cancelled') && appointment.patientId) {
          const statusMessages = {
            confirmed: `✅ Your appointment with ${appointment.doctorName} on ${appointment.date} at ${appointment.time} has been confirmed.`,
            cancelled: `❌ Your appointment with ${appointment.doctorName} on ${appointment.date} at ${appointment.time} has been cancelled.`,
          };

          // If status is cancelled, also send WhatsApp
          if (status === 'cancelled') {
            try {
              const organization = await Organization.findById(appointment.organizationId);
              const clinicName = organization?.name || 'our clinic';
              const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
              
              let whatsappMobile = newAppointment.patientPhone;
              if (whatsappMobile && whatsappMobile.length === 10) {
                whatsappMobile = `91${whatsappMobile}`;
              }

              if (whatsappMobile) {
                const sanitizedMobile = sanitizePhone(whatsappMobile);
                const cancellationTemplate = process.env.WHATSAPP_APPOINTMENT_CANCELLATION_TEMPLATE || 'appointment_cancellation';
                const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

                const waResponse = await sendWhatsAppTemplate(
                  sanitizedMobile,
                  cancellationTemplate,
                  templateLang,
                  [
                    patientName || 'Patient',
                    newAppointment.doctorName || 'Doctor',
                    clinicName,
                    newAppointment.date ? (new Date(newAppointment.date).toLocaleDateString('en-US') === 'Invalid Date' ? newAppointment.date : new Date(newAppointment.date).toLocaleDateString('en-US')) : 'Not Specified',
                    newAppointment.time || 'Not Specified'
                  ],
                  [],
                  {
                    organizationId: appointment.organizationId,
                    chargeCredit: true,
                    messageType: 'APPOINTMENT_CANCELLED',
                    relatedEntityType: 'Appointment',
                    relatedEntityId: appointment._id,
                    createdBy: req.user?._id,
                    metadata: {
                      source: 'appointmentController',
                      templateName: 'appointment_cancellation'
                    }
                  }
                );
                
                if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
                  console.log(`[WhatsApp] Appointment cancellation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
                }
              }
            } catch (waError) {
              console.error('[WhatsApp] Failed to send appointment cancellation:', waError.message);
            }
          }

          const patientNotification = new Notification({
            message: statusMessages[status],
            type: status === 'confirmed' ? 'success' : 'warning',
            category: 'appointment_update',
            userId: appointment.patientId,
            appointmentId: newAppointment._id,
          });
          await patientNotification.save();
        }
      } catch (notifError) {
        console.error('Error creating patient notification:', notifError);
      }

      res.json(newAppointment);
    } else {
      const updateData = {};
      if (date) {
        updateData.date = date;
        if (date !== appointment.date) {
          updateData.whatsappReminderSent = false;
        }
      }
      if (time) {
        updateData.time = time;
        if (time !== appointment.time) {
          updateData.whatsappReminderSent = false;
        }
      }
      if (reason !== undefined) updateData.reason = reason;
      if (symptoms !== undefined) updateData.symptoms = symptoms;
      if (req.body.notes !== undefined) updateData.notes = req.body.notes;
      if (req.body.visitNotes !== undefined) updateData.visitNotes = req.body.visitNotes;

      const updatedAppointment = await currentModel.findByIdAndUpdate(
        appointmentId,
        updateData,
        { new: true, runValidators: true }
      );

      const noteToSync = req.body.notes !== undefined ? req.body.notes : req.body.visitNotes;
      if (noteToSync && typeof noteToSync === 'string' && noteToSync.trim() !== '') {
        try {
          await saveAppointmentClinicalNote({
            organizationId: updatedAppointment.organizationId,
            patientId: updatedAppointment.patientId,
            doctorId: updatedAppointment.doctorId,
            doctorName: updatedAppointment.doctorName,
            appointmentId: updatedAppointment._id,
            patientName: updatedAppointment.patientName,
            patientPhone: updatedAppointment.patientPhone || '',
            date: updatedAppointment.date || '',
            time: updatedAppointment.time || '',
            title: req.body.noteTitle || 'Appointment Note',
            note: noteToSync.trim(),
            noteType: req.body.noteType || 'appointment',
            priority: req.body.notePriority || 'medium',
            userId: req.user?._id,
            userRole: req.user?.role || 'doctor'
          });
        } catch (noteErr) {
          console.error('[AppointmentController] Error syncing clinical note in updateAppointment:', noteErr);
        }
      }

      res.json(updatedAppointment);
    }
  } catch (error) {
    console.error('Error updating appointment:', error);
    res.status(400).json({ message: error.message });
  }
};

export const deleteAppointment = async (req, res) => {
  try {
    const deleteFilter = {
      _id: req.params.id,
      ...(req.tenantId ? { organizationId: req.tenantId } : {})
    };
    let appointment = await PendingAppointment.findOneAndDelete(deleteFilter);
    if (!appointment) appointment = await ConfirmedAppointment.findOneAndDelete(deleteFilter);
    if (!appointment) appointment = await CancelledAppointment.findOneAndDelete(deleteFilter);
    if (!appointment) appointment = await OldAppointment.findOneAndDelete(deleteFilter);

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    res.json({ message: 'Appointment deleted successfully', appointment });
  } catch (error) {
    console.error('Error deleting appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getAvailableSlots = async (req, res) => {
  try {
    const { doctorId, date } = req.params;

    let doctor = null;
    if (mongoose.Types.ObjectId.isValid(doctorId)) {
      doctor = await Doctor.findById(doctorId);
    }
    if (!doctor) {
      doctor = await Doctor.findOne({ doctorId });
    }
    if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

    if (doctor.status !== 'Active') {
      return res.json({ available: false, availableSlots: [], message: 'Doctor is not available' });
    }

    const allowPast = req.query.allowPast === 'true' || req.query.allowPast === true;
    const appointmentDate = new Date(date);
    const dayOfWeek = appointmentDate.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();

    const dayAvailability = doctor.availability?.[dayOfWeek];
    if (!dayAvailability && !allowPast) {
      return res.json({
        available: false,
        availableSlots: [],
        message: `Doctor is not available on ${dayOfWeek}`
      });
    }

    const startTime = doctor.workingHours?.start || '09:00';
    const endTime = doctor.workingHours?.end || '17:00';

    const allSlots = [];
    const start = new Date(`1970-01-01T${startTime}:00`);
    const end = new Date(`1970-01-01T${endTime}:00`);
    while (start < end) {
      const time = `${start.getHours().toString().padStart(2, '0')}:${start.getMinutes().toString().padStart(2, '0')}`;
      allSlots.push(time);
      start.setMinutes(start.getMinutes() + 30);
    }

    const docIdStr = doctor._id ? doctor._id.toString() : '';
    const docCustomId = doctor.doctorId ? doctor.doctorId.trim() : null;
    const docName = (doctor.name || '').trim();

    const doctorMatchClauses = [];
    if (docIdStr) {
      doctorMatchClauses.push({ doctorId: docIdStr });
      if (mongoose.Types.ObjectId.isValid(docIdStr)) {
        doctorMatchClauses.push({ doctorId: doctor._id });
      }
    }
    if (docCustomId) {
      if (docName) {
        const cleanName = docName.replace(/^Dr\.?\s*/i, '').trim();
        doctorMatchClauses.push({
          doctorId: docCustomId,
          $or: [
            { doctorName: { $regex: new RegExp(cleanName, 'i') } },
            { doctorName: { $exists: false } },
            { doctorName: null },
            { doctorName: '' }
          ]
        });
      } else {
        doctorMatchClauses.push({ doctorId: docCustomId });
      }
    }
    if (docName) {
      const cleanName = docName.replace(/^Dr\.?\s*/i, '').trim();
      doctorMatchClauses.push({
        doctorName: { $regex: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') }
      });
    }

    const bookedQuery = {
      organizationId: doctor.organizationId,
      date,
      $or: doctorMatchClauses.length > 0 ? doctorMatchClauses : [{ doctorId: docIdStr }]
    };

    const [pending, confirmed, old] = await Promise.all([
      PendingAppointment.find(bookedQuery),
      ConfirmedAppointment.find(bookedQuery),
      OldAppointment.find({ ...bookedQuery, status: { $ne: 'cancelled' } })
    ]);

    const bookedTimes = [...pending, ...confirmed, ...old].map(app => app.time);
    const availableSlots = allSlots.filter(slot => !bookedTimes.includes(slot));

    res.json({ availableSlots });
  } catch (error) {
    console.error('Error fetching available slots:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getStatsToday = async (req, res) => {
  try {
    let localDate = req.query.date;
    if (!localDate) {
      const today = new Date();
      // Adjust timezone to India since the CMS is primarily localized
      const istTime = new Date(today.getTime() + (5.5 * 60 * 60 * 1000));
      localDate = istTime.getFullYear() + '-' + String(istTime.getMonth() + 1).padStart(2, '0') + '-' + String(istTime.getDate()).padStart(2, '0');
    }

    const [pending, confirmed, cancelled, old] = await Promise.all([
      PendingAppointment.countDocuments({ organizationId: req.tenantId, date: localDate }),
      ConfirmedAppointment.countDocuments({ organizationId: req.tenantId, date: localDate }),
      CancelledAppointment.countDocuments({ organizationId: req.tenantId, date: localDate }),
      OldAppointment.countDocuments({ organizationId: req.tenantId, date: localDate })
    ]);

    res.json({
      total: pending + confirmed + cancelled + old,
      pending,
      confirmed,
      cancelled,
      checkedIn: confirmed,
      waiting: pending
    });
  } catch (error) {
    console.error('Error fetching today\'s appointment stats:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * Book a public appointment
 * Handles patient creation/retrieval via mobile and generates numeric shortId.
 */
export const bookPublicAppointment = async (req, res) => {
  try {
    const { 
      doctorId, 
      date, 
      time, 
      patientName, 
      patientPhone, 
      patientEmail,
      isForSelf 
    } = req.body;

    if (!doctorId || !date || !time || !patientPhone || !patientName) {
      return res.status(400).json({ message: 'Missing required booking details' });
    }

    // 1. Find doctor to get organizationId and Fee
    let doctor = await Doctor.findOne({ doctorId }).populate('organizationId');
    if (!doctor) {
      doctor = await Doctor.findById(doctorId).populate('organizationId');
    }

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    const organizationId = doctor.organizationId?._id || doctor.organizationId;
    if (!organizationId) {
      return res.status(400).json({ message: 'Doctor is not associated with an organization' });
    }

    // NEW: Check if this slot is already booked
    const doctorIdValue = doctor.doctorId || doctor._id.toString();
    const [pending, confirmed] = await Promise.all([
      PendingAppointment.findOne({ doctorId: doctorIdValue, date, time }),
      ConfirmedAppointment.findOne({ doctorId: doctorIdValue, date, time })
    ]);

    if (pending || confirmed) {
      return res.status(400).json({ message: 'This time slot is already booked' });
    }

    // 2. Generate numeric shortId for appointment (e.g., 23449760)
    // We'll use a global counter or a random base for premium feel
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    
    // Starting from a high base for premium feel like in the screenshot
    const baseId = 23440000;
    const shortId = baseId + counter.value;

    // 3. Find or Create Patient based on mobile number and organization
    let patient = await Patient.findOne({ mobile: patientPhone, organizationId });

    if (!patient) {
      // Try globally because of the unique mobile index in the DB
      patient = await Patient.findOne({ mobile: patientPhone });
      if (patient && !patient.organizationId) {
        patient.organizationId = organizationId;
        await patient.save();
      }
    }

    if (!patient) {
      // Generate internal Patient ID
      const newPatientId = await generatePatientId(organizationId);

      // Split name for firstName requirement
      const nameParts = patientName.trim().split(' ');
      const firstName = nameParts[0];
      const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

      patient = new Patient({
        organizationId,
        patientId: newPatientId,
        firstName,
        lastName,
        fullName: patientName,
        mobile: patientPhone,
        email: patientEmail,
        status: 'active'
      });
      
      try {
        await patient.save();
      } catch (saveError) {
        if (saveError.code === 11000) {
          patient = await Patient.findOne({ mobile: patientPhone });
          if (!patient) throw saveError;
        } else {
          throw saveError;
        }
      }
    }


    // 4. Create Pending Appointment
    const appointment = new PendingAppointment({
      shortId: shortId.toString(),
      organizationId,
      patientId: patient.patientId || patient._id.toString(),
      doctorId: doctor.doctorId || doctor._id.toString(),
      doctorName: doctor.name,
      specialty: doctor.specialization,
      date,
      time,
      patientName,
      patientPhone,
      patientEmail: patientEmail || '',
      amount: doctor.fee || 500,
      paymentStatus: 'pending', // Pay at clinic
      bookingSource: 'public_website',
      isForSelf: isForSelf === undefined ? true : isForSelf
    });

    await appointment.save();

    if (notes && notes.trim() !== '') {
      await saveAppointmentClinicalNote({
        organizationId,
        patientId: existingPatient?._id,
        doctorId: docObj ? docObj._id : (mongoose.Types.ObjectId.isValid(doctorId) ? doctorId : undefined),
        appointmentId: appointment._id,
        patientName,
        patientPhone: patientDetails?.phone || '',
        doctorName: doctorName || (docObj ? docObj.name : ''),
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: notes,
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || existingPatient?._id,
        userRole: req.user?.role || 'doctor'
      });
    }

    // Update patient's lastVisit date and reference the latest appointment ID
    if (patient) {
      patient.lastVisit = date;
      patient.lastShortId = shortId.toString();
      await patient.save();
    }

    // 5. Create Notifications for all organization staff (admin, receptionist)
    try {
      const staffUsers = await User.find({ 
        organizationId, 
        role: { $in: ['superadmin', 'orgadmin', 'admin', 'receptionist'] } 
      });

      const notifications = staffUsers.map(user => ({
        organizationId,
        userId: user._id,
        message: `New Web Booking [ID: ${shortId}]: ${patientName} with ${doctor.name} on ${date} at ${time}`,
        type: 'info',
        category: 'appointment_booking',
        appointmentId: appointment._id,
      }));

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    } catch (err) {
      console.error('Notification error:', err);
    }

    // 6. Create Billing Record
    try {
      const billCounter = await Counter.findOneAndUpdate(
        { name: `billId_${organizationId}` },
        { $inc: { value: 1 } },
        { new: true, upsert: true }
      );
      const billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
      
      const fee = doctor.fee || 500;

      const newBill = new Billing({
        billId,
        organizationId,
        patientId: patient.patientId || patient._id.toString(),
        patientName,
        patientPhone: patientPhone || '',
        doctorId: doctor.doctorId || doctor._id.toString(),
        doctorName: doctor.name,
        amount: fee,
        paidAmount: 0,
        dueAmount: fee,
        appointmentId: appointment._id.toString(),
        appointmentDate: date,
        appointmentTime: time,
        items: [{ description: 'Consultation Fee', cost: fee, unitPrice: fee, subtotal: fee, qty: 1 }],
        status: 'Pending',
        notes: 'Auto-generated for website booking',
        paymentMethod: 'Cash' // Assume cash on arrival by default for web bookings
      });
      await newBill.save();
    } catch (billingError) {
      console.error('Error creating linked bill for public booking:', billingError);
    }

    // 7. Emit Real-time update for Admin/Receptionist popup
    try {
      const io = req.app.get("io");
      if (io) {
        const room = String(organizationId);
        io.to(room).emit("public-appointment-booked", { 
          appointment: {
            ...appointment.toObject(),
            patientDetails: {
              name: patientName,
              phone: patientPhone,
              email: patientEmail,
              age: patient.age,
              gender: patient.gender
            }
          }
        });
      }
    } catch (socketErr) {
      // Silent error for socket to not break the booking process
    }

    res.status(201).json({
      message: 'Appointment booked successfully',
      appointment: {
        id: appointment._id,
        shortId: appointment.shortId,
        date: appointment.date,
        time: appointment.time,
        patientName: appointment.patientName,
        patientEmail: appointment.patientEmail,
        patientPhone: appointment.patientPhone,
        doctorName: appointment.doctorName,
        amount: appointment.amount
      }
    });

    // 8. Send WhatsApp Confirmation Message to Patient
    try {
      const organization = await Organization.findById(organizationId);
      const clinicName = organization?.name || 'our clinic';
      
      // Construct full address
      let fullAddress = '';
      if (organization?.address) {
        const { street, city, state, zipCode } = organization.address;
        fullAddress = [street, city, state, zipCode].filter(Boolean).join(', ');
      }
      
      const sanitizedMobile = sanitizePhone(patientPhone);
      const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        confirmationTemplate,
        templateLang,
        [
          patientName || 'Patient',
          doctor.name || 'Doctor',
          clinicName,
          date ? (new Date(date).toLocaleDateString('en-US') === 'Invalid Date' ? date : new Date(date).toLocaleDateString('en-US')) : 'Not Specified',
          time || 'Not Specified'
        ],
        [],
        {
          organizationId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CONFIRMATION',
          relatedEntityType: 'Appointment',
          relatedEntityId: appointment._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_confirmation'
          },
          io: req.app.get('io')
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Public booking confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      } else {
        console.error('[WhatsApp] Meta API success but no message ID returned:', waResponse);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send public booking confirmation:', waError.message);
    }

  } catch (error) {
    console.error('Error booking public appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * Cancel a public appointment
 * Moves the appointment from Pending to Cancelled collection and deletes from Pending.
 */
export const cancelPublicAppointment = async (req, res) => {
  try {
    const { shortId } = req.params;

    if (!shortId) {
      return res.status(400).json({ message: 'Appointment ID is required' });
    }

    // 1. Find the pending appointment
    const pendingApp = await PendingAppointment.findOne({ shortId });
    if (!pendingApp) {
      return res.status(404).json({ message: 'Appointment not found or already processed' });
    }

    // 2. Create a record in CancelledAppointment
    const cancelledApp = new CancelledAppointment({
      ...pendingApp.toObject(),
      _id: undefined, // Let mongoose generate a new ID
      status: 'cancelled',
      cancelledAt: new Date(),
      reason: 'Cancelled by user from web portal'
    });

    await cancelledApp.save();

    // 3. Delete from PendingAppointment
    await PendingAppointment.deleteOne({ shortId });

    // 4. Create notifications for all organization staff
    try {
      const staffUsers = await User.find({ 
        organizationId: pendingApp.organizationId, 
        role: { $in: ['admin', 'receptionist', 'doctor'] } 
      });

      const notifications = staffUsers.map(user => ({
        organizationId: pendingApp.organizationId,
        userId: user._id,
        message: `Appointment [ID: ${shortId}] was cancelled by the patient (${pendingApp.patientName}).`,
        type: 'warning',
        category: 'appointment_cancellation',
        appointmentId: pendingApp._id // Note: Record still exists in memory
      }));

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    } catch (err) {
      console.error("Error creating cancellation notifications:", err);
    }

    // 5. Sync with Billing: If appointment is cancelled, cancel the bill too
    try {
      await Billing.findOneAndUpdate(
        { organizationId: pendingApp.organizationId, appointmentId: pendingApp._id.toString() },
        { $set: { status: 'Cancelled' } }
      );
    } catch (billingSyncError) {
      console.error('Error syncing billing status on public appointment cancellation:', billingSyncError);
    }

    // 6. Send WhatsApp Cancellation Message to Patient
    try {
      const organization = await Organization.findById(pendingApp.organizationId);
      const clinicName = organization?.name || 'our clinic';
      const sanitizedMobile = sanitizePhone(pendingApp.patientPhone);
      const cancellationTemplate = process.env.WHATSAPP_APPOINTMENT_CANCELLATION_TEMPLATE || 'appointment_cancellation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        cancellationTemplate,
        templateLang,
        [
          pendingApp.patientName || 'Patient',
          pendingApp.doctorName || 'Doctor',
          clinicName,
          pendingApp.date ? (new Date(pendingApp.date).toLocaleDateString('en-US') === 'Invalid Date' ? pendingApp.date : new Date(pendingApp.date).toLocaleDateString('en-US')) : 'Not Specified',
          pendingApp.time || 'Not Specified'
        ],
        [],
        {
          organizationId: pendingApp.organizationId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CANCELLED',
          relatedEntityType: 'Appointment',
          relatedEntityId: pendingApp._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_cancellation'
          }
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Public cancellation message sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send public cancellation message:', waError.message);
    }

    res.status(200).json({ message: 'Appointment cancelled successfully' });

  } catch (error) {
    console.error('Error cancelling public appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

// --- NEW STANDARDIZED ENDPOINTS WITH REAL-TIME SYNC ---

export const getTodayAppointments = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    
    // Read local date from frontend if provided, otherwise fallback to server UTC
    let today = req.query.date;
    if (!today) {
      const d = new Date();
      // Adjust to IST (+5:30) for better defaults since clinic is in India
      const istTime = new Date(d.getTime() + (5.5 * 60 * 60 * 1000));
      today = istTime.toISOString().split('T')[0];
    }
    
    const query = { organizationId, date: today };
    const [pending, confirmed, cancelled, old] = await Promise.all([
      PendingAppointment.find(query),
      ConfirmedAppointment.find(query),
      CancelledAppointment.find(query),
      OldAppointment.find(query)
    ]);

    const all = [
      ...pending.map(a => ({ ...a.toObject(), status: 'pending' })),
      ...confirmed.map(a => ({ ...a.toObject(), status: a.status || 'confirmed' })),
      ...cancelled.map(a => ({ ...a.toObject(), status: 'cancelled' })),
      ...old.map(a => ({ ...a.toObject() }))
    ];

    res.json(all);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const patchAppointmentStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, cancellationReason } = req.body;
    const organizationId = req.tenantId;

    // 1. Find the current appointment in any possible collection
    let appointment = null;
    let oldModel = null;
    
    const models = [PendingAppointment, ConfirmedAppointment, OldAppointment, CancelledAppointment];
    for (const model of models) {
      appointment = await model.findOne({ _id: id, ...(organizationId ? { organizationId } : {}) });
      if (appointment) {
        oldModel = model;
        break;
      }
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    // 2. Determine the target collection for the new status
    let newModel;
    if (status === 'confirmed' || status === 'in-progress' || status === 'arrived' || status === 'waiting' || status === 'with-doctor') newModel = ConfirmedAppointment;
    else if (status === 'completed' || status === 'checkout' || status === 'missed') newModel = OldAppointment;
    else if (status === 'cancelled') newModel = CancelledAppointment;
    else if (status === 'pending') newModel = PendingAppointment;

    let updatedAppointment;

    // 3. Handle Update in Place vs. Migration
    if (newModel.modelName === oldModel.modelName) {
      // Stay in the SAME collection, just update
      updatedAppointment = await newModel.findByIdAndUpdate(
        id,
        { 
          status, 
          cancellationReason: cancellationReason || appointment.cancellationReason,
          updatedAt: new Date()
        },
        { new: true }
      );
    } else {
      // MIGRATE to DIFFERENT collection
      const appointmentData = {
        ...appointment.toObject(),
        status,
        cancellationReason: cancellationReason || appointment.cancellationReason,
        updatedAt: new Date()
      };

      updatedAppointment = new newModel(appointmentData);
      await updatedAppointment.save();
      
      // Delete from original collection
      await oldModel.findByIdAndDelete(id);
    }

    // 4. Emit Real-time update
    const io = req.app.get("io");
    if (io) {
      const room = organizationId.toString();
      console.log(`[REAL-TIME] Emitting status_change for ${id} to room ${room}`);
      io.to(room).emit("appointment-updated", { 
        type: 'status_change', 
        appointment: updatedAppointment 
      });
    }

    res.json(updatedAppointment);
  } catch (error) {
    console.error('Status mapping error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const patchReschedule = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      appointmentDate,
      appointmentTime,
      doctorId,
      doctorName,
      specialty,
      reason,
      notes,
      sendWhatsAppToPatient = true,
      sendWhatsAppToDoctor = true
    } = req.body;
    const organizationId = req.tenantId;

    if (!appointmentDate || !appointmentTime) {
      return res.status(400).json({ message: 'Appointment date and time are required for rescheduling' });
    }

    const orgScope = organizationId ? { organizationId } : {};
    let appointment = await ConfirmedAppointment.findOne({ _id: id, ...orgScope });
    let currentModel = ConfirmedAppointment;
    if (!appointment) {
      appointment = await PendingAppointment.findOne({ _id: id, ...orgScope });
      currentModel = PendingAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findOne({ _id: id, ...orgScope });
      currentModel = CancelledAppointment;
    }
    if (!appointment) {
      appointment = await OldAppointment.findOne({ _id: id, ...orgScope });
      currentModel = OldAppointment;
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    // Target doctor resolution
    let targetDoctor = null;
    const reqDoctorId = doctorId || appointment.doctorId;
    const reqDoctorName = doctorName || appointment.doctorName;

    if (reqDoctorId && mongoose.Types.ObjectId.isValid(reqDoctorId)) {
      targetDoctor = await Doctor.findById(reqDoctorId);
    }
    if (!targetDoctor && reqDoctorId) {
      targetDoctor = await Doctor.findOne({ organizationId, doctorId: reqDoctorId });
    }
    if (!targetDoctor && reqDoctorName) {
      targetDoctor = await Doctor.findOne({ organizationId, name: reqDoctorName });
    }

    const resolvedDoctorId = targetDoctor ? targetDoctor._id.toString() : (reqDoctorId || appointment.doctorId);
    const resolvedDoctorName = targetDoctor ? targetDoctor.name : (reqDoctorName || appointment.doctorName);
    const resolvedSpecialty = targetDoctor ? (targetDoctor.specialty || targetDoctor.department || '') : (specialty || appointment.specialty || '');

    // Validate slot collision with multi-doctor isolation
    const doctorClauses = [];
    if (mongoose.Types.ObjectId.isValid(resolvedDoctorId)) {
      doctorClauses.push({ doctorId: resolvedDoctorId });
    }
    if (targetDoctor?.doctorId) {
      doctorClauses.push({ doctorId: targetDoctor.doctorId, doctorName: resolvedDoctorName });
    }
    if (resolvedDoctorName) {
      doctorClauses.push({ doctorName: new RegExp(`^${resolvedDoctorName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    }

    const existing = await ConfirmedAppointment.findOne({
      organizationId,
      date: appointmentDate,
      time: appointmentTime,
      _id: { $ne: id },
      ...(doctorClauses.length > 0 ? { $or: doctorClauses } : { doctorId: resolvedDoctorId })
    });

    if (existing) {
      return res.status(400).json({ message: `Selected time slot is already booked for Dr. ${resolvedDoctorName || 'this doctor'}. Please select another slot.` });
    }

    // 3. Update appointment fields
    appointment.date = appointmentDate;
    appointment.appointmentDate = appointmentDate;
    appointment.time = appointmentTime;
    appointment.appointmentTime = appointmentTime;
    appointment.doctorId = resolvedDoctorId;
    appointment.doctorName = resolvedDoctorName;
    if (resolvedSpecialty) appointment.specialty = resolvedSpecialty;
    if (reason !== undefined) appointment.reason = reason;
    if (notes !== undefined) appointment.notes = notes;
    appointment.status = 'confirmed';
    appointment.isRescheduled = true;
    appointment.updatedAt = new Date();

    let savedAppointment;
    if (currentModel !== ConfirmedAppointment) {
      savedAppointment = new ConfirmedAppointment({
        ...appointment.toObject(),
        _id: appointment._id,
        status: 'confirmed',
        isRescheduled: true,
        updatedAt: new Date()
      });
      await savedAppointment.save();
      await currentModel.findByIdAndDelete(id);
    } else {
      savedAppointment = await appointment.save();
    }

    // 4. Save clinical notes if provided
    if (notes && typeof notes === 'string' && notes.trim() !== '') {
      try {
        await saveAppointmentClinicalNote({
          organizationId,
          patientId: savedAppointment.patientId,
          doctorId: targetDoctor ? targetDoctor._id : (mongoose.Types.ObjectId.isValid(resolvedDoctorId) ? resolvedDoctorId : undefined),
          appointmentId: savedAppointment._id,
          patientName: savedAppointment.patientName || 'Patient',
          patientPhone: savedAppointment.patientPhone || '',
          doctorName: resolvedDoctorName,
          date: appointmentDate || '',
          time: appointmentTime || '',
          title: req.body.noteTitle || 'Rescheduled Appointment Note',
          note: notes,
          noteType: req.body.noteType || 'appointment',
          priority: req.body.notePriority || 'medium',
          userId: req.user?._id,
          userRole: req.user?.role || 'doctor'
        });
      } catch (noteErr) {
        console.warn('Could not save clinical note during reschedule:', noteErr.message);
      }
    }

    // 5. Update patient's lastVisit date
    try {
      const patientRecord = await Patient.findOne({ 
        $or: [
          { patientId: savedAppointment.patientId },
          { mobile: savedAppointment.patientPhone }
        ],
        organizationId: req.tenantId 
      });
      if (patientRecord) {
        patientRecord.lastVisit = appointmentDate;
        await patientRecord.save();
      }
    } catch (patErr) {
      console.warn('Could not update patient lastVisit during reschedule:', patErr.message);
    }

    // 6. Send WhatsApp Reschedule Message to Patient
    if (sendWhatsAppToPatient !== false) {
      try {
        const organization = await Organization.findById(organizationId);
        const clinicName = organization?.name || 'our clinic';
        const patientName = savedAppointment.patientName || `${savedAppointment.firstName || ''} ${savedAppointment.lastName || ''}`.trim() || 'Patient';
        
        let whatsappMobile = savedAppointment.patientPhone;
        if (whatsappMobile && whatsappMobile.length === 10) {
          whatsappMobile = `91${whatsappMobile}`;
        }

        if (whatsappMobile) {
          const sanitizedMobile = sanitizePhone(whatsappMobile);
          const rescheduleTemplate = process.env.WHATSAPP_APPOINTMENT_RESCHEDULE_TEMPLATE || 'appointment_reschedule';
          const fallbackTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
          const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

          const formattedDate = appointmentDate ? (new Date(appointmentDate).toLocaleDateString('en-US') === 'Invalid Date' ? appointmentDate : new Date(appointmentDate).toLocaleDateString('en-US')) : 'Not Specified';
          const formattedTime = appointmentTime || 'Not Specified';

          const bodyParams = [
            patientName || 'Patient',
            resolvedDoctorName || 'Doctor',
            clinicName,
            formattedDate,
            formattedTime
          ];

          try {
            const waResponse = await sendWhatsAppTemplate(
              sanitizedMobile,
              rescheduleTemplate,
              templateLang,
              bodyParams,
              [],
              {
                organizationId,
                chargeCredit: true,
                messageType: 'APPOINTMENT_RESCHEDULED',
                relatedEntityType: 'Appointment',
                relatedEntityId: savedAppointment._id,
                createdBy: req.user?._id,
                metadata: {
                  source: 'appointmentController',
                  templateName: rescheduleTemplate
                }
              }
            );
            if (waResponse?.messages?.[0]?.id) {
              console.log(`[WhatsApp] Reschedule notification sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
            }
          } catch (primaryErr) {
            console.warn(`[WhatsApp] Failed to send '${rescheduleTemplate}', trying fallback '${fallbackTemplate}':`, primaryErr.message);
            if (fallbackTemplate && fallbackTemplate !== rescheduleTemplate) {
              await sendWhatsAppTemplate(
                sanitizedMobile,
                fallbackTemplate,
                templateLang,
                bodyParams,
                [],
                {
                  organizationId,
                  chargeCredit: true,
                  messageType: 'APPOINTMENT_CONFIRMATION',
                  relatedEntityType: 'Appointment',
                  relatedEntityId: savedAppointment._id,
                  createdBy: req.user?._id,
                  metadata: {
                    source: 'appointmentController',
                    templateName: fallbackTemplate,
                    note: 'reschedule_fallback'
                  }
                }
              );
            }
          }
        }
      } catch (waError) {
        console.error('[WhatsApp] Failed to send patient reschedule notification:', waError.message);
      }
    }

    // 7. Send WhatsApp Alert to Doctor
    if (sendWhatsAppToDoctor !== false) {
      try {
        await sendDoctorAppointmentWhatsApp({
          organizationId,
          doctorId: resolvedDoctorId,
          doctorName: resolvedDoctorName,
          patientName: savedAppointment.patientName || `${savedAppointment.firstName || ''} ${savedAppointment.lastName || ''}`.trim() || 'Patient',
          date: appointmentDate,
          time: appointmentTime,
          appointmentId: savedAppointment._id,
          req
        });
      } catch (docWaError) {
        console.error('[WhatsApp] Failed to send doctor reschedule alert:', docWaError.message);
      }
    }

    // 8. Emit Real-time update
    const io = req.app.get("io");
    const orgIdStr = organizationId?._id?.toString() || organizationId?.toString();
    if (orgIdStr && orgIdStr !== '[object Object]') {
      io.to(orgIdStr).emit("appointment-updated", { 
        type: 'reschedule', 
        appointment: savedAppointment 
      });
    }

    res.json(savedAppointment);
  } catch (error) {
    console.error('Error rescheduling appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

export const deleteAppointmentV2 = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId;

    const apptFilter = { _id: id, ...(organizationId ? { organizationId } : {}) };
    let appointment = await PendingAppointment.findOne(apptFilter) || 
                      await ConfirmedAppointment.findOne(apptFilter);

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    const cancelledApp = new CancelledAppointment({
      ...appointment.toObject(),
      status: 'cancelled',
      updatedAt: new Date()
    });

    await cancelledApp.save();
    await appointment.constructor.findOneAndDelete(apptFilter);

    const io = req.app.get("io");
    const orgIdStr = organizationId?._id?.toString() || organizationId?.toString();
    if (orgIdStr && orgIdStr !== '[object Object]') {
      io.to(orgIdStr).emit("appointment-updated", { 
        type: 'cancelled', 
        appointmentId: id 
      });
    }

    res.json({ message: 'Appointment cancelled and archived' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateVisitNotes = async (req, res) => {
  try {
    const { id } = req.params;
    const { visitNotes, notes } = req.body;
    const organizationId = req.tenantId;

    // The appointment could be in Confirmed, Pending, Cancelled, or OldAppointment (Completed usually lands in OldAppointment or stays in Confirmed depending on system logic)
    let appointment = await OldAppointment.findById(id);
    let Model = OldAppointment;

    if (!appointment) {
      appointment = await ConfirmedAppointment.findById(id);
      Model = ConfirmedAppointment;
    }
    if (!appointment) {
      appointment = await PendingAppointment.findById(id);
      Model = PendingAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findById(id);
      Model = CancelledAppointment;
    }

    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    // Authorization check
    if (appointment.organizationId.toString() !== organizationId.toString()) {
      return res.status(403).json({ message: 'Unauthorized access to appointment' });
    }

    const noteToSave = notes !== undefined ? notes : visitNotes;
    if (visitNotes !== undefined) appointment.visitNotes = visitNotes;
    if (notes !== undefined) appointment.notes = notes;
    if (appointment.visitNotes === undefined && noteToSave !== undefined) appointment.visitNotes = noteToSave;
    if (appointment.notes === undefined && noteToSave !== undefined) appointment.notes = noteToSave;

    await appointment.save();

    if (noteToSave && typeof noteToSave === 'string' && noteToSave.trim() !== '') {
      try {
        await saveAppointmentClinicalNote({
          organizationId,
          patientId: appointment.patientId,
          doctorId: appointment.doctorId,
          doctorName: appointment.doctorName,
          appointmentId: appointment._id,
          patientName: appointment.patientName,
          patientPhone: appointment.patientPhone || '',
          date: appointment.date || '',
          time: appointment.time || '',
          title: req.body.noteTitle || 'Appointment Note',
          note: noteToSave.trim(),
          noteType: req.body.noteType || 'appointment',
          priority: req.body.notePriority || 'medium',
          userId: req.user?._id,
          userRole: req.user?.role || 'doctor'
        });
      } catch (errSync) {
        console.error('[AppointmentController] Error syncing clinical note in updateVisitNotes:', errSync);
      }
    }

    res.json({ message: 'Visit notes updated successfully', appointment });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Book a Walk-in Patient Appointment
 * Handles instant check-in and integrated billing
 */
export const bookWalkInAppointment = async (req, res) => {
  try {
    const { 
      designation,
      firstName,
      lastName,
      age,
      ageType,
      mobileNumber,
      gender,
      department,
      doctorId,
      doctorName,
      patientId,
      isNewPatient = false,
      symptoms,
      administrativeNotes,
      billingStatus,
      paymentMode,
      sendWhatsApp = false,
      sendWhatsAppToDoctor = false,
      skipBilling = false,
      email,
      address,
      city,
      state,
      zip,
      bloodGroup,
      religion,
      alternateMobile,
      emergencyContact,
      emergencyPhone,
      allergies,
      pastMedicalHistory
    } = req.body;

    const organizationId = req.tenantId;

    if (!firstName) {
      return res.status(400).json({ message: 'Patient first name is required' });
    }

    // 1. Find or Create Patient
    let existingPatient = null;
    const candidateId = (patientId || '').toString().trim();

    if (candidateId && candidateId !== 'Loading...') {
      existingPatient = await Patient.findOne({ organizationId, patientId: candidateId });
      if (isNewPatient && existingPatient && !candidateId.startsWith(getMonthlyPrefix())) {
        return res.status(400).json({
          message: `Patient ID "${candidateId}" is already registered to ${existingPatient.fullName || existingPatient.firstName}. Please use a different Patient ID.`
        });
      }
    }

    if (!existingPatient && mobileNumber && (!candidateId || candidateId === 'Loading...')) {
      existingPatient = await Patient.findOne({ organizationId, mobile: mobileNumber });
    }

    if (!existingPatient) {
      let newPatientId = '';
      if (candidateId && candidateId !== 'Loading...') {
        const dup = await Patient.findOne({ organizationId, patientId: candidateId });
        if (dup && candidateId.startsWith(getMonthlyPrefix())) {
          newPatientId = await generatePatientId(organizationId || req.tenantId);
        } else if (dup) {
          return res.status(400).json({
            message: `Patient ID "${candidateId}" is already registered to ${dup.fullName || dup.firstName}. Please use a different Patient ID.`
          });
        }
        newPatientId = candidateId;
      } else {
        newPatientId = await generatePatientId(organizationId);
      }

      const sanitizedNames = sanitizePatientNames(designation, firstName, lastName);

      existingPatient = new Patient({
        organizationId,
        patientId: newPatientId,
        designation: sanitizedNames.designation || '',
        firstName: sanitizedNames.firstName || '',
        lastName: sanitizedNames.lastName || '',
        fullName: sanitizedNames.fullName || 'Unknown Patient',
        mobile: mobileNumber || '',
        email: email || '',
        address: address || '',
        city: city || '',
        state: state || '',
        zip: zip || '',
        bloodGroup: bloodGroup || undefined,
        religion: religion || '',
        alternateMobile: alternateMobile || '',
        emergencyContact: emergencyContact || '',
        emergencyPhone: emergencyPhone || '',
        allergies: allergies || '',
        pastMedicalHistory: pastMedicalHistory || '',
        age: age,
        ageType: ageType || 'Year',
        gender: gender ? (gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase()) : undefined,
        status: 'active'
      });
      await existingPatient.save();
    } else {
      // Update patient info if provided
      if (age) existingPatient.age = age;
      if (ageType) existingPatient.ageType = ageType;
      if (gender) existingPatient.gender = gender ? (gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase()) : undefined;
      if (email) existingPatient.email = email;
      if (address) existingPatient.address = address;
      if (city) existingPatient.city = city;
      if (state) existingPatient.state = state;
      if (zip) existingPatient.zip = zip;
      if (bloodGroup) existingPatient.bloodGroup = bloodGroup;
      if (religion) existingPatient.religion = religion;
      if (alternateMobile) existingPatient.alternateMobile = alternateMobile;
      if (emergencyContact) existingPatient.emergencyContact = emergencyContact;
      if (emergencyPhone) existingPatient.emergencyPhone = emergencyPhone;
      if (allergies) existingPatient.allergies = allergies;
      if (pastMedicalHistory) existingPatient.pastMedicalHistory = pastMedicalHistory;
      await existingPatient.save();
    }

    // 2. Setup Visit Details (Supports past/custom date if provided)
    const visitDate = req.body.date || req.body.visitDate || req.body.appointmentDate;
    const visitTime = req.body.time || req.body.appointmentTime;

    const today = new Date();
    const istTime = new Date(today.getTime() + (5.5 * 60 * 60 * 1000));
    const defaultDate = istTime.getFullYear() + '-' + String(istTime.getMonth() + 1).padStart(2, '0') + '-' + String(istTime.getDate()).padStart(2, '0');
    const defaultTime = String(istTime.getHours()).padStart(2, '0') + ':' + String(istTime.getMinutes()).padStart(2, '0');

    const date = visitDate || defaultDate;
    const time = visitTime || defaultTime;

    // 3. Generate ShortID
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const shortId = (23440000 + counter.value).toString();

    // 4. Create Confirmed/Pending Appointment (as Walk-in)
    let docObj = null;
    if (doctorId) {
      if (mongoose.Types.ObjectId.isValid(doctorId)) {
        docObj = await Doctor.findById(doctorId);
      }
      if (!docObj) {
        docObj = await Doctor.findOne({ doctorId });
      }
    }
    const amount = docObj?.fee || 500;

    const normalizedBillingStatus = (billingStatus || '').toLowerCase();
    const isPaid = normalizedBillingStatus === 'paid';
    const AppointmentModel = ConfirmedAppointment;

    const resolvedDoctorId = docObj ? docObj._id.toString() : (doctorId ? doctorId.toString() : '');
    const resolvedDoctorName = doctorName || docObj?.name || '';

    const appointment = new AppointmentModel({
      shortId,
      organizationId,
      patientId: existingPatient.patientId || existingPatient._id.toString(),
      designation: designation || existingPatient.designation,
      firstName: firstName || existingPatient.firstName,
      lastName: lastName || existingPatient.lastName,
      patientName: existingPatient.fullName,
      patientPhone: mobileNumber || '',
      patientEmail: email || existingPatient.email || '',
      patientAge: age || existingPatient.age,
      ageType: ageType || existingPatient.ageType,
      doctorId: resolvedDoctorId,
      doctorName: resolvedDoctorName,
      specialty: department || docObj?.specialization || 'General',
      date,
      time,
      symptoms: symptoms || '',
      notes: notes || administrativeNotes || '',
      visitType: 'WALK_IN',
      status: 'confirmed',
      amount: amount,
      paymentStatus: isPaid ? 'paid' : 'pending'
    });

    await appointment.save();

    const walkInNoteToSync = notes || administrativeNotes;
    if (walkInNoteToSync && typeof walkInNoteToSync === 'string' && walkInNoteToSync.trim() !== '') {
      await saveAppointmentClinicalNote({
        organizationId,
        patientId: existingPatient?._id,
        doctorId: docObj ? docObj._id : (mongoose.Types.ObjectId.isValid(doctorId) ? doctorId : undefined),
        appointmentId: appointment._id,
        patientName,
        patientPhone: patientDetails?.phone || '',
        doctorName: doctorName || (docObj ? docObj.name : ''),
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: walkInNoteToSync.trim(),
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || existingPatient?._id,
        userRole: req.user?.role || 'doctor'
      });
    }

    // 5. Create Billing Record
    let billId = null;
    if (!skipBilling) {
      try {
        const billCounter = await Counter.findOneAndUpdate(
          { name: `billId_${organizationId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
        
        const newBill = new Billing({
          billId,
          organizationId,
          patientId: appointment.patientId,
          patientName: appointment.patientName,
          patientPhone: mobileNumber || '',
          doctorId: appointment.doctorId || '',
          doctorName: appointment.doctorName || '',
          amount: amount,
          paidAmount: billingStatus === 'Paid' ? amount : 0,
          dueAmount: billingStatus === 'Paid' ? 0 : amount,
          appointmentId: appointment._id.toString(),
          appointmentDate: date,
          appointmentTime: time,
          items: [{ description: 'Consultation Fee', cost: amount, unitPrice: amount, subtotal: amount, qty: 1 }],
          status: billingStatus === 'Paid' ? 'Paid' : 'Pending',
          notes: `Walk-in Visit on ${date}`,
          paymentMethod: billingStatus === 'Paid' ? (paymentMode || 'Cash') : 'N/A'
        });
        await newBill.save();
      } catch (billingError) {
        console.error('[Walk-in] Billing creation failed:', billingError);
      }
    }

    // 6. Handle WhatsApp (Optional)
    let waWarning = null;

    if (sendWhatsApp && mobileNumber) {
      try {
        const organization = await Organization.findById(organizationId);
        const clinicName = organization?.name || 'our clinic';
        const sanitizedMobile = sanitizePhone(mobileNumber);
        
        const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
        const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

        await sendWhatsAppTemplate(
          sanitizedMobile,
          confirmationTemplate,
          templateLang,
          [
            appointment.patientName || 'Patient',
            appointment.doctorName || 'Doctor',
            clinicName,
            date ? (new Date(date).toLocaleDateString('en-US') === 'Invalid Date' ? date : new Date(date).toLocaleDateString('en-US')) : 'Not Specified',
            time || 'Not Specified'
          ],
          [],
          {
            organizationId,
            chargeCredit: true,
            messageType: 'WALK_IN_CONFIRMATION',
            relatedEntityType: 'Appointment',
            relatedEntityId: appointment._id,
            createdBy: req.user?._id,
            io: req.app.get('io')
          }
        );
      } catch (waError) {
        console.error('[Walk-in] WhatsApp failed:', waError.message);
        waWarning = `Walk-in patient added, but WhatsApp message was not sent: ${waError.message}`;
      }
    }

    res.status(201).json({
      success: true,
      message: 'Walk-in patient added successfully',
      warning: waWarning,
      appointment,
      billId
    });

  } catch (error) {
    console.error('Error adding walk-in patient:', error);
    res.status(500).json({ message: error.message });
  }
};


