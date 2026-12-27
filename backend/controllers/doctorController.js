import mongoose from 'mongoose';
import Doctor from '../models/Doctor.js';
import Organization from '../models/Organization.js';
import Counter from '../models/Counter.js';
import Appointment from '../models/Appointment.js';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import Review from '../models/Review.js';
import Subscription from '../models/Subscription.js';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';
import { resolveOrganizationUrls } from '../utils/fileUrlResolver.js';
import {
  parseDoctorSearchQuery,
  getKeywordSuggestions,
  escapeRegex
} from '../utils/doctorSearchKeywords.js';
import { moveToTrash } from '../utils/trashHelper.js';
import { getTeamPlanAllowance } from '../utils/teamPlanHelper.js';
import { ensureConsultationFeeServiceForOrg, syncConsultationFeeServicePrice } from '../utils/serviceCatalogHelper.js';
import { getIstDateYMD } from '../utils/dateUtils.js';

// Helper function to generate time slots with range format
const generateTimeSlots = (workingHours, intervalMinutes = 30) => {
  const slots = [];

  // If workingHours is not an array, convert to array for backward compatibility
  const hoursArray = Array.isArray(workingHours) ? workingHours : [workingHours];

  hoursArray.forEach(hours => {
    if (!hours || !hours.start || !hours.end) return;

    const start = new Date(`1970-01-01T${hours.start}:00`);
    const end = new Date(`1970-01-01T${hours.end}:00`);
    const current = new Date(start);

    while (current < end) {
      const slotStart = new Date(current);
      const slotEnd = new Date(current.getTime() + intervalMinutes * 60000);

      if (slotEnd > end) break;

      // Format start time
      const startHours = slotStart.getHours();
      const startMinutes = slotStart.getMinutes();
      const startAmpm = startHours >= 12 ? 'PM' : 'AM';
      const startDisplayHours = startHours % 12 || 12;
      const startStr = `${startDisplayHours}:${startMinutes.toString().padStart(2, '0')}`;

      // Format end time
      const endHours = slotEnd.getHours();
      const endMinutes = slotEnd.getMinutes();
      const endAmpm = endHours >= 12 ? 'PM' : 'AM';
      const endDisplayHours = endHours % 12 || 12;
      const endStr = `${endDisplayHours}:${endMinutes.toString().padStart(2, '0')}`;

      // Create range format like "10:00 AM - 10:30 AM" or "11:30 AM - 12:00 PM"
      const displayTime = `${startStr} ${startAmpm} - ${endStr} ${endAmpm}`;
      slots.push(displayTime);

      current.setMinutes(current.getMinutes() + intervalMinutes);
    }
  });

  return slots;
};

const resolveDoctorPhoto = async (doctor) => {
  if (!doctor) return null;
  const docObj = typeof doctor.toObject === 'function' ? doctor.toObject() : doctor;
  if (docObj.photo) {
    docObj.photo = await resolveS3UrlIfNeeded(docObj.photo);
  }
  if (docObj.doctorStamp) {
    docObj.doctorStamp = await resolveS3UrlIfNeeded(docObj.doctorStamp);
  }
  if (docObj.doctorSignature) {
    docObj.doctorSignature = await resolveS3UrlIfNeeded(docObj.doctorSignature);
  }
  if (docObj.clinicImages && Array.isArray(docObj.clinicImages)) {
    try {
      docObj.clinicImages = await Promise.all(
        docObj.clinicImages.map(img => resolveS3UrlIfNeeded(img))
      );
    } catch (err) {
      console.warn('[resolveDoctorPhoto] Failed to resolve clinic images:', err.message);
    }
  }
  return docObj;
};

// Get all public doctors across all organizations with optional filtering
export const getGlobalPublicDoctors = async (req, res) => {
  try {
    const { speciality, city, query } = req.query;
    const dbQuery = { status: { $in: ['Active', 'Verified'] } };
    const parsed = parseDoctorSearchQuery(query);

    // If 'query' is provided, parse natural-language intents ("Best Dentist near me", etc.)
    if (query && query.trim() !== '') {
      if (parsed.searchTerms.length > 0) {
        const pattern = parsed.searchTerms.map(escapeRegex).join('|');
        const regex = { $regex: pattern, $options: 'i' };

        const matchingOrgs = await Organization.find({
          $or: [
            { name: regex },
            { 'address.city': regex },
            { 'address.street': regex },
            { 'address.state': regex },
            { 'address.country': regex }
          ]
        }).select('_id');
        const matchingOrgIds = matchingOrgs.map(org => org._id);

        const queryFields = [
          { name: regex },
          { specialization: regex },
          { department: regex },
          { qualification: regex },
          { clinicName: regex },
          { 'addressInfo.city': regex },
          { 'addressInfo.state': regex },
          { 'addressInfo.country': regex },
          { 'addressInfo.address1': regex },
          { 'addressInfo.address2': regex },
          { 'address': regex },
          { 'serviceLocation.address.city': regex },
          { 'serviceLocation.address.street': regex },
          { 'serviceLocation.address.state': regex }
        ];

        if (matchingOrgIds.length > 0) {
          queryFields.push({ 'organizationId': { $in: matchingOrgIds } });
        }

        dbQuery.$or = queryFields;
      } else if (!parsed.isGenericDoctorSearch) {
        const regex = { $regex: escapeRegex(query.trim()), $options: 'i' };

        const matchingOrgs = await Organization.find({
          $or: [
            { name: regex },
            { 'address.city': regex },
            { 'address.street': regex },
            { 'address.state': regex },
            { 'address.country': regex }
          ]
        }).select('_id');
        const matchingOrgIds = matchingOrgs.map(org => org._id);

        const queryFields = [
          { name: regex },
          { specialization: regex },
          { department: regex },
          { qualification: regex },
          { clinicName: regex },
          { 'addressInfo.city': regex },
          { 'addressInfo.state': regex },
          { 'addressInfo.country': regex },
          { 'addressInfo.address1': regex },
          { 'addressInfo.address2': regex },
          { 'address': regex },
          { 'serviceLocation.address.city': regex },
          { 'serviceLocation.address.street': regex },
          { 'serviceLocation.address.state': regex }
        ];

        if (matchingOrgIds.length > 0) {
          queryFields.push({ 'organizationId': { $in: matchingOrgIds } });
        }

        dbQuery.$or = queryFields;
      }
    } else if (speciality && speciality !== 'Any' && speciality.trim() !== '') {
      // Search in both specialization and department
      const spec = speciality.trim();
      const parsedSpec = parseDoctorSearchQuery(spec);
      const variations = parsedSpec.searchTerms.length > 0
        ? parsedSpec.searchTerms.map(escapeRegex)
        : [escapeRegex(spec)];

      if (spec.toLowerCase().endsWith('ist')) variations.push(escapeRegex(spec.slice(0, -3) + 'y'));
      if (spec.toLowerCase().endsWith('ian')) variations.push(escapeRegex(spec.slice(0, -3) + 's'));

      const variationRegex = Array.from(new Set(variations)).join('|');
      const fuzzyRegex = { $regex: variationRegex, $options: 'i' };

      dbQuery.$or = [
        { specialization: fuzzyRegex },
        { department: fuzzyRegex }
      ];
    }

    const effectiveCity = (city && city !== 'Any' && city !== 'Select Location' && city.trim() !== '')
      ? city.trim()
      : parsed.extractedCity;

    if (effectiveCity) {
      const cityRegex = { $regex: escapeRegex(effectiveCity), $options: 'i' };

      // Fetch organizations matching the city/location search criteria
      const matchingOrgs = await Organization.find({
        $or: [
          { 'address.city': cityRegex },
          { 'address.street': cityRegex },
          { 'address.state': cityRegex },
          { 'address.country': cityRegex }
        ]
      }).select('_id');
      const matchingOrgIds = matchingOrgs.map(org => org._id);

      const locationQuery = [
        { 'addressInfo.city': cityRegex },
        { 'addressInfo.state': cityRegex },
        { 'addressInfo.country': cityRegex },
        { 'addressInfo.address1': cityRegex },
        { 'addressInfo.address2': cityRegex },
        { 'address': cityRegex },
        { 'serviceLocation.address.city': cityRegex },
        { 'serviceLocation.address.street': cityRegex },
        { 'serviceLocation.address.state': cityRegex }
      ];

      if (matchingOrgIds.length > 0) {
        locationQuery.push({ 'organizationId': { $in: matchingOrgIds } });
      }

      if (dbQuery.$or) {
        dbQuery.$and = [
          { $or: dbQuery.$or },
          { $or: locationQuery }
        ];
        delete dbQuery.$or;
      } else {
        dbQuery.$or = locationQuery;
      }
    }

    const doctors = await Doctor.find(dbQuery)
      .populate('organizationId', 'name address phone')
      .sort({ name: 1 });

    // Remove duplicates based on doctorId to ensure unique doctors
    const uniqueDoctorsMap = new Map();
    doctors.forEach(doc => {
      if (!uniqueDoctorsMap.has(doc.doctorId)) {
        uniqueDoctorsMap.set(doc.doctorId, doc);
      }
    });
    const uniqueDoctors = Array.from(uniqueDoctorsMap.values());

    const formattedDoctors = await Promise.all(uniqueDoctors.map(async doctor => {
      // Prioritize doctor's explicit clinic name and address
      let displayClinic = doctor.clinicName || doctor.serviceLocation?.practiceName;
      if (!displayClinic || displayClinic === "Own Clinic" || displayClinic === "External Clinic") {
        displayClinic = doctor.organizationId?.name || "Clinic";
      }

      let displayAddress = doctor.address || '';
      if (!displayAddress) {
        if (doctor.serviceLocation?.address?.city) {
          const addr = doctor.serviceLocation.address;
          displayAddress = `${addr.street ? addr.street + ', ' : ''}${addr.city}${addr.state ? ', ' + addr.state : ''}`.trim();
        } else if (doctor.organizationId && doctor.organizationId.address && doctor.organizationId.address.city) {
          const addr = doctor.organizationId.address;
          displayAddress = `${addr.street ? addr.street + ', ' : ''}${addr.city}${addr.state ? ', ' + addr.state : ''}`.trim();
        }
      }

      return {
        id: doctor.doctorId,
        _id: doctor._id,
        name: doctor.name,
        gender: doctor.gender,
        specialization: doctor.specialization,
        experience: doctor.experience,
        fee: doctor.fee,
        qualification: doctor.qualification,
        workingHours: doctor.workingHours,
        availability: doctor.availability,
        photo: await resolveS3UrlIfNeeded(doctor.photo),
        address: displayAddress,
        clinicName: displayClinic,
        phone: doctor.phone,
        status: doctor.status,
        organizationId: doctor.organizationId,
        likesPercentage: doctor.likesPercentage || 0,
        totalStories: doctor.totalStories || 0,
        isSuperAdminCreated: Boolean(doctor.isSuperAdminCreated),
        hideBookAppointment: Boolean(doctor.isSuperAdminCreated || doctor.hideBookAppointment),
        doctorStamp: await resolveS3UrlIfNeeded(doctor.doctorStamp),
        doctorSignature: await resolveS3UrlIfNeeded(doctor.doctorSignature)
      };
    }));

    res.json(formattedDoctors);
  } catch (error) {
    console.error('Error fetching global public doctors:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Get search suggestions for specialities, doctors, and popular search keywords
export const getSearchSuggestions = async (req, res) => {
  try {
    const { q } = req.query;
    const trimmed = (q || '').trim();
    if (!trimmed) {
      return res.json(getKeywordSuggestions('', 10));
    }

    const keywordMatches = getKeywordSuggestions(trimmed, 8);
    const parsed = parseDoctorSearchQuery(trimmed);
    const pattern = parsed.searchTerms.length > 0
      ? parsed.searchTerms.map(escapeRegex).join('|')
      : escapeRegex(trimmed);
    const regex = { $regex: pattern, $options: 'i' };

    // Find specializations, departments and doctor names matching the query
    const results = await Doctor.find({ status: { $in: ['Active', 'Verified'] } })
      .or([{ name: regex }, { specialization: regex }, { department: regex }])
      .select('name specialization department')
      .limit(12);

    const dbSuggestions = new Set();
    const lowerQ = trimmed.toLowerCase();
    results.forEach(doc => {
      if (doc.specialization && (doc.specialization.toLowerCase().includes(lowerQ) || parsed.searchTerms.length > 0)) {
        dbSuggestions.add(doc.specialization);
      }
      if (doc.department && (doc.department.toLowerCase().includes(lowerQ) || parsed.searchTerms.length > 0)) {
        dbSuggestions.add(doc.department);
      }
      if (doc.name && doc.name.toLowerCase().includes(lowerQ)) {
        dbSuggestions.add(doc.name);
      }
    });

    // Combine keyword phrases first (exact user intent) + live DB entities
    const merged = Array.from(new Set([
      ...keywordMatches,
      ...Array.from(dbSuggestions)
    ])).slice(0, 12);

    res.json(merged);
  } catch (error) {
    console.error('Error fetching search suggestions:', error);
    res.status(500).json({ message: 'Server error' });
  }
};


// Get all doctors for a specific org (Public)
export const getPublicDoctors = async (req, res) => {
  try {
    const { organizationId } = req.params;
    const doctors = await Doctor.find({
      organizationId,
      status: { $in: ['Active', 'Verified'] }
    }).populate('organizationId', 'name address phone').sort({ name: 1 });

    const formattedDoctors = await Promise.all(doctors.map(async doctor => {
      let displayAddress = doctor.address || '';
      let displayClinic = doctor.serviceLocation?.type === 'other' ? "External Clinic" : "Own Clinic";

      // If a specific service location address is provided (Own or Other), use it
      if (doctor.serviceLocation?.address?.city) {
        const addr = doctor.serviceLocation.address;
        displayAddress = `${addr.street ? addr.street + ', ' : ''}${addr.city}${addr.state ? ', ' + addr.state : ''}`.trim();
        if (doctor.serviceLocation.practiceName) {
          displayClinic = doctor.serviceLocation.practiceName;
        }
      } else if (doctor.organizationId && doctor.organizationId.address && doctor.organizationId.address.city) {
        // Fallback to the clinic's own registration address!
        const addr = doctor.organizationId.address;
        displayAddress = `${addr.street ? addr.street + ', ' : ''}${addr.city}${addr.state ? ', ' + addr.state : ''}`.trim();
        displayClinic = doctor.organizationId.name || displayClinic;
      } else if (doctor.organizationId && doctor.organizationId.name) {
        displayClinic = doctor.organizationId.name;
      }

      return {
        id: doctor.doctorId,
        _id: doctor._id,
        name: doctor.name,
        specialization: doctor.specialization,
        experience: doctor.experience,
        gender: doctor.gender,
        languages: doctor.languages,
        fee: doctor.fee,
        qualification: doctor.qualification,
        workingHours: doctor.workingHours,
        availability: doctor.availability,
        photo: await resolveS3UrlIfNeeded(doctor.photo),
        address: displayAddress,
        clinicName: displayClinic,
        phone: doctor.phone,
        status: doctor.status,
        hideBookAppointment: doctor.hideBookAppointment || false,
        doctorStamp: await resolveS3UrlIfNeeded(doctor.doctorStamp),
        doctorSignature: await resolveS3UrlIfNeeded(doctor.doctorSignature)
      };
    }));

    res.json(formattedDoctors);
  } catch (error) {
    console.error('Error fetching public doctors:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Get available slots for a doctor on a specific date (Public)
export const getDoctorSlots = async (req, res) => {
  try {
    const { id } = req.params;
    const { date } = req.query;
    const allowPast = req.query.allowPast === 'true' || req.query.allowPast === true;

    if (!date) {
      return res.status(400).json({ message: 'Date parameter is required' });
    }

    // Find the doctor - check _id first if valid ObjectId, then doctorId
    let doctor = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      doctor = await Doctor.findById(id);
    }
    if (!doctor) {
      doctor = await Doctor.findOne({ doctorId: id });
    }
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    // Check if doctor is active
    if (!['Active', 'Verified'].includes(doctor.status)) {
      return res.json({ available: false, slots: [], message: 'Doctor is not available' });
    }

    // Check for availability overrides for this specific date
    const override = doctor.availabilityOverrides?.find(o => o.date === date);

    let isAvailable = false;
    let workingHours = [];

    if (override) {
      isAvailable = override.isAvailable;
      workingHours = override.workingHours;
    } else {
      // Parse date and get day of week in UTC to avoid timezone shifts
      const appointmentDate = new Date(date);
      const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const dayOfWeek = days[appointmentDate.getUTCDay()];

      isAvailable = doctor.availability?.[dayOfWeek] || false;
      workingHours = doctor.workingHours && doctor.workingHours.length > 0
        ? doctor.workingHours
        : [{ start: '09:00', end: '17:00' }];

      // If staff is booking with allowPast, allow fallback working hours even if off-day was set
      if (!isAvailable && allowPast) {
        isAvailable = true;
      }
    }

    // Check availability
    if (!isAvailable) {
      return res.json({
        available: false,
        slots: [],
        message: override ? 'Doctor is marked as unavailable for this date' : 'Doctor is not available on this day of the week',
        isOverride: !!override
      });
    }

    // Generate possible time slots
    const possibleSlotsStr = generateTimeSlots(workingHours, doctor.slotDuration || 15);

    if (possibleSlotsStr.length === 0) {
      return res.json({
        available: false,
        slots: [],
        message: 'Doctor has no working hours configured',
        workingHours: { start: startTime, end: endTime }
      });
    }

    // Get booked appointments for this doctor and date from all collections
    // Strictly isolate by doctor so multiple doctors in the same clinic have independent slots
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
        const cleanName = escapeRegex(docName.replace(/^Dr\.?\s*/i, '').trim());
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
      const cleanName = escapeRegex(docName.replace(/^Dr\.?\s*/i, '').trim());
      doctorMatchClauses.push({
        doctorName: { $regex: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') }
      });
    }

    const bookedQuery = {
      organizationId: doctor.organizationId,
      date: date,
      $or: doctorMatchClauses.length > 0 ? doctorMatchClauses : [{ doctorId: docIdStr }]
    };


    const [bookedPending, bookedConfirmed, bookedOld] = await Promise.all([
      PendingAppointment.find(bookedQuery).select('time'),
      ConfirmedAppointment.find(bookedQuery).select('time'),
      Appointment.find({ ...bookedQuery, status: { $ne: 'cancelled' } }).select('time')
    ]);

    // Combine all booked times
    const bookedTimes = [
      ...bookedPending.map(app => app.time),
      ...bookedConfirmed.map(app => app.time),
      ...bookedOld.map(app => app.time)
    ];

    // Convert booked times to standard 12-hour format "H:MM AM/PM" for comparison
    const bookedSlots12h = bookedTimes.map(time => {
      if (!time) return null;
      try {
        let raw = time.trim();
        let ampm = '';

        // Extract AM/PM if present anywhere in the string
        if (raw.toLowerCase().includes('am')) ampm = 'AM';
        else if (raw.toLowerCase().includes('pm')) ampm = 'PM';

        // Get the start time part (before hyphen if range)
        let startTimePart = raw.split('-')[0].trim();
        // Remove any existing AM/PM from the time part itself
        startTimePart = startTimePart.replace(/am|pm/i, '').trim();

        const parts = startTimePart.split(':');
        let h = parseInt(parts[0]);
        const m = parts[1] || '00';

        // If no AM/PM was found in string, assume 24h format
        if (!ampm) {
          ampm = h >= 12 ? 'PM' : 'AM';
          h = h % 12 || 12;
        } else {
          // If we have AM/PM, ensure we use it correctly (12 AM is 12)
          h = h % 12 || 12;
        }

        const displayMinutes = m.toString().padStart(2, '0').substring(0, 2);
        return `${h}:${displayMinutes} ${ampm}`;
      } catch (e) {
        console.error("Error parsing booked time:", time, e);
        return null;
      }
    }).filter(Boolean);

    // Map possible slots to object format with isBooked and isPast flags
    // Use IST (India Standard Time) for current time comparison to avoid server timezone issues (UTC)
    const istOffset = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(new Date().getTime() + istOffset);

    // Use ISO string for today comparison since 'date' is YYYY-MM-DD
    const todayIstStr = nowIst.toISOString().split('T')[0];
    const isToday = date === todayIstStr;
    const currentHours = nowIst.getUTCHours(); // This will be IST hours because of the manual offset
    const currentMinutes = nowIst.getUTCMinutes();

    const allSlots = possibleSlotsStr.map(slot => {
      const [range, ampm] = slot.split(' ');
      const startTimeStr = range.split('-')[0];

      // Parse slot start time for comparison
      const [sHours, sMinutes] = startTimeStr.split(':').map(Number);
      let slot24hHours = sHours;
      if (ampm === 'PM' && sHours !== 12) slot24hHours += 12;
      if (ampm === 'AM' && sHours === 12) slot24hHours = 0;

      const isBooked = bookedSlots12h.includes(`${startTimeStr} ${ampm}`);
      const isPastTime = isToday && (slot24hHours < currentHours || (slot24hHours === currentHours && sMinutes < currentMinutes));
      const isPastDate = date < todayIstStr;
      const isTimePassed = isPastDate || isPastTime;
      const shouldDisablePast = !allowPast && isTimePassed;

      return {
        time: slot, // "10:00-10:30 AM"
        isBooked: isBooked || shouldDisablePast, // Disable if booked OR (past and allowPast not set)
        isPast: isTimePassed
      };
    });

    // Categorize slots
    const categorizedSlots = {
      morning: [],
      afternoon: [],
      evening: []
    };

    allSlots.forEach(slotObj => {
      const [time, ampm] = slotObj.time.split(' ');
      const [hours] = time.split(':');
      const h = parseInt(hours) + (ampm === 'PM' && hours !== '12' ? 12 : (ampm === 'AM' && hours === '12' ? -12 : 0));

      if (h < 12) {
        categorizedSlots.morning.push(slotObj);
      } else if (h < 17) {
        categorizedSlots.afternoon.push(slotObj);
      } else {
        categorizedSlots.evening.push(slotObj);
      }
    });

    res.json({
      available: true,
      slots: allSlots, // Now an array of objects
      categorizedSlots,
      totalSlots: allSlots.length,
      bookedSlotsCount: allSlots.filter(s => s.isBooked).length,
      workingHours: workingHours
    });
  } catch (error) {
    console.error('Error fetching slots:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get availability summary for the next 7 days
export const getDoctorAvailabilitySummary = async (req, res) => {
  try {
    const { id } = req.params;

    let doctor = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      doctor = await Doctor.findById(id);
    }
    if (!doctor) {
      doctor = await Doctor.findOne({ doctorId: id });
    }
    if (!doctor || !['Active', 'Verified'].includes(doctor.status)) {
      return res.status(404).json({ message: 'Doctor not found or inactive' });
    }

    const summary = [];
    const istOffset = 5.5 * 60 * 60 * 1000;
    const today = new Date(new Date().getTime() + istOffset);

    for (let i = 0; i < 31; i++) {
      const date = new Date(today);
      date.setUTCDate(today.getUTCDate() + i);
      const dateStr = date.toISOString().split('T')[0];
      const dayOfWeek = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();

      const override = doctor.availabilityOverrides?.find(o => o.date === dateStr);

      let isAvailable = false;
      let workingHours = [];

      if (override) {
        isAvailable = override.isAvailable;
        workingHours = override.workingHours;
      } else {
        isAvailable = doctor.availability?.[dayOfWeek] || false;
        workingHours = doctor.workingHours && doctor.workingHours.length > 0
          ? doctor.workingHours
          : [{ start: '09:00', end: '17:00' }];
      }

      let slotCount = 0;

      if (isAvailable) {
        const possibleSlots = generateTimeSlots(workingHours, doctor.slotDuration || 15);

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
            const cleanName = escapeRegex(docName.replace(/^Dr\.?\s*/i, '').trim());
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
          const cleanName = escapeRegex(docName.replace(/^Dr\.?\s*/i, '').trim());
          doctorMatchClauses.push({
            doctorName: { $regex: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') }
          });
        }

        const bookedQuery = {
          organizationId: doctor.organizationId,
          date: dateStr,
          $or: doctorMatchClauses.length > 0 ? doctorMatchClauses : [{ doctorId: docIdStr }]
        };

        const [bookedPending, bookedConfirmed, bookedOld] = await Promise.all([
          PendingAppointment.countDocuments(bookedQuery),
          ConfirmedAppointment.countDocuments(bookedQuery),
          Appointment.countDocuments({ ...bookedQuery, status: { $ne: 'cancelled' } })
        ]);

        const totalBooked = bookedPending + bookedConfirmed + bookedOld;

        // If it's today, we also need to exclude slots that are in the past
        if (i === 0) {
          const currentHours = today.getUTCHours();
          const currentMinutes = today.getUTCMinutes();

          const futureSlots = possibleSlots.filter(slot => {
            const [range, ampm] = slot.split(' ');
            const startTimeStr = range.split('-')[0];
            const [sHours, sMinutes] = startTimeStr.split(':').map(Number);
            let slot24hHours = sHours;
            if (ampm === 'PM' && sHours !== 12) slot24hHours += 12;
            if (ampm === 'AM' && sHours === 12) slot24hHours = 0;

            return (slot24hHours > currentHours || (slot24hHours === currentHours && sMinutes > currentMinutes));
          });

          slotCount = Math.max(0, futureSlots.length - totalBooked);
        } else {
          slotCount = Math.max(0, possibleSlots.length - totalBooked);
        }
      }

      summary.push({
        date: dateStr,
        day: i === 0 ? 'Today' : (i === 1 ? 'Tomorrow' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })),
        available: isAvailable && slotCount > 0,
        slotsAvailable: slotCount
      });
    }

    res.json(summary);
  } catch (error) {
    console.error('Error fetching availability summary:', error);
    res.status(500).json({ message: 'Server error' });
  }
};


// Get a single doctor by _id or doctorId
export const getDoctor = async (req, res) => {
  const param = req.params.id;

  let doctor;

  // If param looks like ObjectId
  if (/^[0-9a-fA-F]{24}$/.test(param)) {
    doctor = await Doctor.findOne({ organizationId: req.tenantId, _id: param });
  } else {
    doctor = await Doctor.findOne({ organizationId: req.tenantId, doctorId: param });
  }

  if (!doctor) return res.status(404).json({ message: "Doctor not found" });

  res.json(await resolveDoctorPhoto(doctor));
};

// Get all doctors with pagination
export const getAllDoctors = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 15;
    const skip = (page - 1) * limit;

    const totalDoctors = await Doctor.countDocuments({ organizationId: req.tenantId });
    const totalPages = Math.ceil(totalDoctors / limit);

    const doctors = await Doctor.find({ organizationId: req.tenantId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    // Remove duplicates based on doctorId to ensure unique doctors (if still necessary in pagination context)
    // Note: If doctorId is always unique within an org, this Map is redundant but kept for safety.
    const uniqueDoctorsMap = new Map();
    doctors.forEach(doc => {
      if (!uniqueDoctorsMap.has(doc.doctorId)) {
        uniqueDoctorsMap.set(doc.doctorId, doc);
      }
    });
    const uniqueDoctors = Array.from(uniqueDoctorsMap.values());

    const formattedDoctors = await Promise.all(uniqueDoctors.map(async doctor => ({
      id: doctor.doctorId,
      _id: doctor._id,
      name: doctor.name,
      specialization: doctor.specialization,
      experience: doctor.experience,
      consultationFee: doctor.fee,
      fee: doctor.fee,
      status: doctor.status,
      email: doctor.email,
      phone: doctor.phone,
      address: doctor.address,
      qualification: doctor.qualification,
      workingHours: doctor.workingHours,
      availability: doctor.availability,
      dob: doctor.dob,
      gender: doctor.gender,
      department: doctor.department,
      licenseNumber: doctor.licenseNumber,
      firstName: doctor.firstName,
      lastName: doctor.lastName,
      photo: await resolveS3UrlIfNeeded(doctor.photo),
      startDate: doctor.startDate,
      lastReviewDate: doctor.lastReviewDate,
      emergencyContact: doctor.emergencyContact,
      licenseExpiry: doctor.licenseExpiry,
      boardCertified: doctor.boardCertified,
      npiNumber: doctor.npiNumber,
      patientsTreatedTotal: doctor.patientsTreatedTotal,
      totalRevenueYTD: doctor.totalRevenueYTD,
      npsScore: doctor.npsScore,
      avgConsultationTime: doctor.avgConsultationTime,
      noShowRate: doctor.noShowRate,
      activePatientCount: doctor.activePatientCount,
      appointmentsPerMonth: doctor.appointmentsPerMonth,
      upcomingAppointments: doctor.upcomingAppointments,
      completedAppointments: doctor.completedAppointments,
      schedule: doctor.schedule,
      registrationNumber: doctor.registrationNumber,
      registrationCouncil: doctor.registrationCouncil,
      registrationYear: doctor.registrationYear,
      idType: doctor.idType,
      idNumber: doctor.idNumber,
      idDocumentUrl: doctor.idDocumentUrl,
      serviceLocation: doctor.serviceLocation,
      doctorStamp: await resolveS3UrlIfNeeded(doctor.doctorStamp),
      doctorSignature: await resolveS3UrlIfNeeded(doctor.doctorSignature),
      customRole: doctor.customRole || doctor.designation || 'Doctor',
      notes: doctor.notes || '',
      extraDetails: doctor.extraDetails || {},
      permissions: doctor.permissions || null,
      serviceAccessMode: doctor.serviceAccessMode || 'inherit',
      allowedServices: Array.isArray(doctor.allowedServices) ? doctor.allowedServices : [],
    })));

    res.json({
      doctors: formattedDoctors,
      totalDoctors,
      totalPages,
      currentPage: page
    });
  } catch (error) {
    console.error('Error fetching doctors:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Get doctor count
export const getDoctorCount = async (req, res) => {
  try {
    const count = await Doctor.countDocuments({ organizationId: req.tenantId });
    res.json({ count });
  } catch (error) {
    console.error('Error fetching doctor count:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Add a new doctor
export const createDoctor = async (req, res) => {
  try {
    const doctorData = req.body;
    // If claiming an existing directory doctor, adopt and update that record
    const targetClaimId = doctorData.directoryDoctorId || doctorData.claimedDoctorId;
    if (targetClaimId) {
      const existingDirDoc = await Doctor.findById(targetClaimId);
      if (existingDirDoc && (!existingDirDoc.organizationId || existingDirDoc.isSuperAdminCreated)) {
        Object.assign(existingDirDoc, doctorData, {
          organizationId: req.tenantId,
          status: doctorData.status || 'Verified',
          isSuperAdminCreated: false
        });
        const savedDoctor = await existingDirDoc.save();
        return res.status(201).json(await resolveDoctorPhoto(savedDoctor));
      }
    }


    // Validate required fields
    if (!doctorData.name || !doctorData.specialization) {
      return res.status(400).json({ message: 'Name and specialization are required' });
    }

    // Check subscription plan & role-specific doctor limit (Basic/Trial: 1, Standard: 3, Premium: Unlimited)
    const teamPlan = await getTeamPlanAllowance(req.tenantId);
    if (!teamPlan.canAddDoctor) {
      return res.status(403).json({
        message: teamPlan.doctorUpgradeMessage || teamPlan.upgradeMessage,
        limitReached: true,
        roleLimitReached: 'doctor',
        noPlan: !teamPlan.hasPlan,
        limit: teamPlan.doctorLimit,
        used: teamPlan.doctorsCount,
        planLabel: teamPlan.planLabel,
      });
    }

    // Generate doctor ID using counter if not provided, ensuring uniqueness
    if (!doctorData.doctorId) {
      let uniqueDocId = '';
      let isUnique = false;
      while (!isUnique) {
        const counter = await Counter.findOneAndUpdate(
          { name: 'doctorId' },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        const candidate = `DOC${String(counter.value).padStart(3, '0')}`;
        const existing = await Doctor.findOne({ organizationId: req.tenantId, doctorId: candidate });
        if (!existing) {
          uniqueDocId = candidate;
          isUnique = true;
        }
      }
      doctorData.doctorId = uniqueDocId;
    }

    // Create and save new doctor
    const newDoctor = new Doctor({
      ...doctorData,
      status: doctorData.status || 'Verified', // Default to Verified so they can start immediately without SuperAdmin approval
      organizationId: req.tenantId
    });
    const savedDoctor = await newDoctor.save();

    if (req.tenantId && Number(savedDoctor.fee) > 0) {
      const org = await Organization.findById(req.tenantId).select('consultationFee');
      if (org && (!org.consultationFee || Number(org.consultationFee) === 0)) {
        org.consultationFee = Number(savedDoctor.fee);
        await org.save();
        await syncConsultationFeeServicePrice(req.tenantId, savedDoctor.fee).catch(() => {});
      } else {
        await ensureConsultationFeeServiceForOrg(req.tenantId).catch(() => {});
      }
    }

    res.status(201).json(await resolveDoctorPhoto(savedDoctor));
  } catch (error) {
    console.error('Error adding doctor:', error);
    if (error.code === 11000) {
      res.status(400).json({ message: 'Doctor ID or Username already exists' });
    } else {
      res.status(500).json({ message: 'Server error', error: error.message });
    }
  }
};

// Update a doctor
const ALLOWED_DOCTOR_UPDATE_FIELDS = new Set([
  'name', 'firstName', 'lastName', 'specialization', 'experience', 'fee', 'email',
  'phone', 'address', 'qualification', 'workingHours', 'availability', 'dob', 'gender',
  'department', 'licenseNumber', 'photo', 'startDate', 'lastReviewDate', 'emergencyContact',
  'licenseExpiry', 'designation', 'slotDuration', 'bio', 'about', 'languages', 'facilities',
  'clinicImages', 'clinicName', 'addressInfo', 'serviceLocation', 'council', 'registrationNumber',
  'registrationYear', 'signature', 'medicalRegNo', 'degree'
]);

const sanitizeDoctorUpdatePayload = (rawBody = {}) => {
  const safe = {};
  for (const [key, val] of Object.entries(rawBody)) {
    if (ALLOWED_DOCTOR_UPDATE_FIELDS.has(key) && val !== undefined) {
      safe[key] = val;
    }
  }
  if (safe.experience !== undefined) safe.experience = parseInt(safe.experience, 10) || 0;
  if (safe.fee !== undefined) safe.fee = Math.max(0, parseFloat(safe.fee) || 0);
  safe.updatedAt = new Date();
  return safe;
};

export const updateDoctor = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = sanitizeDoctorUpdatePayload(req.body);
    if (['admin', 'orgadmin', 'superadmin', 'receptionist'].includes(req.user?.role)) {
      if (req.body?.status !== undefined && ['Active', 'Inactive'].includes(req.body.status)) {
        updateData.status = req.body.status;
      }
      if (req.body?.permissions !== undefined) updateData.permissions = req.body.permissions;
      if (req.body?.serviceAccessMode !== undefined) updateData.serviceAccessMode = req.body.serviceAccessMode;
      if (req.body?.allowedServices !== undefined) updateData.allowedServices = req.body.allowedServices;
    }

    if (updateData.clinicImages !== undefined) {
      if (!Array.isArray(updateData.clinicImages)) {
        return res.status(400).json({ message: 'Clinic images must be an array of image URLs' });
      }
      if (updateData.clinicImages.length > 5) {
        return res.status(400).json({ message: 'Maximum 5 clinic images are allowed' });
      }
    }

    let query = { organizationId: req.tenantId };
    if (/^[0-9a-fA-F]{24}$/.test(id)) {
      query._id = id;
    } else {
      query.doctorId = id;
    }

    const existingDoc = await Doctor.findOne(query);
    if (!existingDoc) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    if (req.user?.role === 'doctor') {
      const ownsProfile =
        (req.user.email && existingDoc.email && req.user.email.toLowerCase() === existingDoc.email.toLowerCase()) ||
        (req.user.mobile && existingDoc.phone && existingDoc.phone.endsWith(String(req.user.mobile).slice(-10)));
      if (!ownsProfile) {
        return res.status(403).json({ message: 'Doctors can only update their own profile' });
      }
    }

    const doctor = await Doctor.findOneAndUpdate(
      query,
      { $set: updateData },
      { new: true }
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    res.json(await resolveDoctorPhoto(doctor));
  } catch (error) {
    console.error('Error updating doctor:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Get current logged-in doctor profile
export const getDoctorProfileMe = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    let doctor = await Doctor.findOne({
      organizationId: req.tenantId,
      $or: [
        { email: req.user.email },
        { phone: req.user.mobile }
      ]
    });

    if (!doctor && !req.tenantId) {
      // Fallback only when no tenant context is present
      doctor = await Doctor.findOne({
        $or: [
          { email: req.user.email },
          { phone: req.user.mobile }
        ]
      });
    }

  if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found for this user' });
    }

    res.json(await resolveDoctorPhoto(doctor));
  } catch (error) {
    console.error('Error fetching current doctor profile:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Update current logged-in doctor profile
export const updateDoctorProfileMe = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const updateData = sanitizeDoctorUpdatePayload(req.body);

    if (updateData.clinicImages !== undefined) {
      if (!Array.isArray(updateData.clinicImages)) {
        return res.status(400).json({ message: 'Clinic images must be an array of image URLs' });
      }
      if (updateData.clinicImages.length > 5) {
        return res.status(400).json({ message: 'Maximum 5 clinic images are allowed' });
      }
    }

    const doctor = await Doctor.findOneAndUpdate(
      {
        organizationId: req.tenantId,
        $or: [
          { email: req.user.email },
          { phone: req.user.mobile }
        ]
      },
      { $set: updateData },
      { new: true }
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found for this user' });
    }

    res.json(await resolveDoctorPhoto(doctor));
  } catch (error) {
    console.error('Error updating current doctor profile:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Delete a doctor
export const deleteDoctor = async (req, res) => {
  try {
    const { id } = req.params;
    const doctor = await Doctor.findOneAndDelete({ organizationId: req.tenantId, doctorId: id });

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    // Delete corresponding staff User login account if exists
    const companions = [];
    try {
      const UserModel = mongoose.model('User');
      if (doctor.phone) {
        const deletedUser = await UserModel.findOneAndDelete({
          mobile: doctor.phone,
          organizationId: doctor.organizationId,
          role: 'doctor'
        });
        if (deletedUser) {
          companions.push({ modelName: 'User', doc: deletedUser });
        }
        console.log(`[DeleteDoctor] Deleted login user for mobile: ${doctor.phone}`);
      }
    } catch (userDeleteError) {
      console.error('[DeleteDoctor] Failed to delete user login record:', userDeleteError.message);
    }

    await moveToTrash({
      req,
      organizationId: doctor.organizationId || req.tenantId,
      category: 'Doctors & Staff',
      itemType: 'Doctor',
      title: doctor.name || doctor.doctorId || 'Doctor',
      subtitle: [doctor.specialization, doctor.phone].filter(Boolean).join(' • '),
      location: 'Manage Doctors',
      modelName: 'Doctor',
      doc: doctor,
      companions,
    });

    res.json({ message: 'Doctor deleted successfully' });
  } catch (error) {
    console.error('Error deleting doctor:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Verify a doctor
export const verifyDoctor = async (req, res) => {
  try {
    const { id } = req.params;
    const doctor = await Doctor.findOneAndUpdate(
      { organizationId: req.tenantId, doctorId: id },
      { $set: { status: 'Verified' } },
      { new: true }
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    res.json({ message: 'Doctor verified successfully', doctor });
  } catch (error) {
    console.error('Error verifying doctor:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Reject a doctor
export const rejectDoctor = async (req, res) => {
  try {
    const { id } = req.params;
    const doctor = await Doctor.findOneAndUpdate(
      { organizationId: req.tenantId, doctorId: id },
      { $set: { status: 'Rejected' } },
      { new: true }
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    res.json({ message: 'Doctor rejected successfully', doctor });
  } catch (error) {
    console.error('Error rejecting doctor:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * Get Checkout details for a doctor (Public)
 * Fetches doctor info and populates organization (clinic) details for the checkout summary.
 */
export const getPublicDoctorCheckoutDetails = async (req, res) => {
  try {
    const { id } = req.params;

    // Find doctor and populate organization details
    // Check both doctorId (custom string) and _id (mongo object id)
    let doctor = await Doctor.findOne({ doctorId: id }).populate('organizationId', 'name address');
    if (!doctor) {
      doctor = await Doctor.findById(id).populate('organizationId', 'name address');
    }

    if (!doctor || !['Active', 'Verified'].includes(doctor.status)) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    const clinicAddress = doctor.organizationId?.address;
    let formattedAddress = "";
    if (typeof clinicAddress === 'object' && clinicAddress !== null) {
      formattedAddress = [
        clinicAddress.street,
        clinicAddress.city,
        clinicAddress.state,
        clinicAddress.zipCode
      ].filter(Boolean).join(', ');
    } else {
      formattedAddress = clinicAddress || doctor.address || "";
    }

    const checkoutDetails = {
      doctor: {
        id: doctor._id,
        doctorId: doctor.doctorId,
        name: doctor.name,
        specialization: doctor.specialization,
        photo: doctor.photo,
        qualification: doctor.qualification,
        experience: doctor.experience,
        fee: doctor.fee,
        designation: doctor.designation,
        department: doctor.department,
        bio: doctor.bio,
        about: doctor.about
      },
      clinic: {
        name: doctor.organizationId?.name || doctor.clinicName || "Clicnic Center",
        address: formattedAddress
      }
    };


    res.json(checkoutDetails);
  } catch (error) {
    console.error('Error fetching checkout details:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Update doctor availability override
export const updateAvailabilityOverride = async (req, res) => {
  try {
    const { id } = req.params;
    const { date, isAvailable, workingHours } = req.body;

    if (!date) {
      return res.status(400).json({ message: 'Date is required' });
    }

    const doctor = await Doctor.findOne({ organizationId: req.tenantId, doctorId: id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    // Find if override already exists for this date
    const overrideIndex = doctor.availabilityOverrides.findIndex(o => o.date === date);

    if (overrideIndex > -1) {
      // Update existing override
      doctor.availabilityOverrides[overrideIndex] = { date, isAvailable, workingHours };
    } else {
      // Add new override
      doctor.availabilityOverrides.push({ date, isAvailable, workingHours });
    }

    // Clean up old overrides (optional, e.g., keep only last 3 months and future)
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const threeMonthsAgoStr = getIstDateYMD(threeMonthsAgo);

    doctor.availabilityOverrides = doctor.availabilityOverrides.filter(o => o.date >= threeMonthsAgoStr);

    await doctor.save();
    res.json({ message: 'Availability override updated successfully', availabilityOverrides: doctor.availabilityOverrides });
  } catch (error) {
    console.error('Error updating availability override:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Remove availability override
export const removeAvailabilityOverride = async (req, res) => {
  try {
    const { id } = req.params;
    const { date } = req.query;

    if (!date) {
      return res.status(400).json({ message: 'Date is required' });
    }

    const doctor = await Doctor.findOne({ organizationId: req.tenantId, doctorId: id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    doctor.availabilityOverrides = doctor.availabilityOverrides.filter(o => o.date !== date);
    await doctor.save();

    res.json({ message: 'Availability override removed successfully', availabilityOverrides: doctor.availabilityOverrides });
  } catch (error) {
    console.error('Error removing availability override:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
// Get all reviews for a specific doctor
export const getDoctorReviews = async (req, res) => {
  try {
    const { id } = req.params;

    let doctor = await Doctor.findOne({ doctorId: id });
    if (!doctor && /^[0-9a-fA-F]{24}$/.test(id)) {
      doctor = await Doctor.findById(id);
    }
    if (!doctor) {
      doctor = await Doctor.findOne({ username: id });
    }

    const docSearchIds = [id];
    if (doctor) {
      if (doctor._id) docSearchIds.push(doctor._id.toString());
      if (doctor.doctorId) docSearchIds.push(doctor.doctorId);
    }

    // Find reviews for this doctorId or doctor _id
    const reviews = await Review.find({ doctorId: { $in: docSearchIds } }).sort({ createdAt: -1 });

    res.json(reviews);
  } catch (error) {
    console.error('Error fetching doctor reviews:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Add a review for a doctor
export const addDoctorReview = async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, comment, name: bodyName, patientName: bodyPatientName } = req.body;

    const patientName = (bodyName || bodyPatientName || req.user?.name || '').trim();

    if (!patientName) {
      return res.status(400).json({ message: 'Patient name is required to submit a review' });
    }

    if (!rating || !comment) {
      return res.status(400).json({ message: 'Rating and comment are required' });
    }

    // Find doctor to get organizationId and correct doctorId/_id
    let doctor = await Doctor.findOne({ doctorId: id });
    if (!doctor && /^[0-9a-fA-F]{24}$/.test(id)) {
      doctor = await Doctor.findById(id);
    }
    if (!doctor) {
      doctor = await Doctor.findOne({ username: id });
    }

    const orgId = doctor?.organizationId?._id || doctor?.organizationId || req.user?.organizationId || null;
    const targetDocId = doctor ? doctor._id.toString() : id;

    const newReview = new Review({
      doctorId: targetDocId,
      organizationId: orgId,
      patientName,
      rating: Number(rating),
      comment,
      isLike: Number(rating) >= 4 // 4 or 5 stars count as a "Like"
    });

    await newReview.save();

    // Recalculate and update Doctor stats
    const docSearchIds = [targetDocId, id];
    if (doctor?.doctorId) docSearchIds.push(doctor.doctorId);

    const allReviews = await Review.find({ doctorId: { $in: docSearchIds } });
    const totalStories = allReviews.length;
    const likes = allReviews.filter(r => r.isLike).length;
    const likesPercentage = totalStories > 0 ? Math.round((likes / totalStories) * 100) : 0;

    if (doctor) {
      doctor.totalStories = totalStories;
      doctor.likesPercentage = likesPercentage;
      await doctor.save();
    } else {
      await Doctor.findOneAndUpdate(
        { doctorId: id },
        { totalStories, likesPercentage }
      );
    }

    res.status(201).json(newReview);
  } catch (error) {
    console.error('Error adding doctor review:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get single doctor profile publicly (no tenant isolation required for public landing pages)
export const getPublicDoctorProfile = async (req, res) => {
  try {
    const { id } = req.params;
    let doctor = await Doctor.findOne({ doctorId: id, status: { $in: ['Active', 'Verified'] } }).populate('organizationId', 'name address phone about clinicImages facilities');
    if (!doctor && /^[0-9a-fA-F]{24}$/.test(id)) {
      doctor = await Doctor.findOne({ _id: id, status: { $in: ['Active', 'Verified'] } }).populate('organizationId', 'name address phone about clinicImages facilities');
    }
    if (!doctor) {
      doctor = await Doctor.findOne({ username: id, status: { $in: ['Active', 'Verified'] } }).populate('organizationId', 'name address phone about clinicImages facilities');
    }
    if (!doctor) {
      const allDoctors = await Doctor.find({ status: { $in: ['Active', 'Verified'] } }).populate('organizationId', 'name address phone about clinicImages facilities');
      doctor = allDoctors.find(d => {
        const slug = d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
        return slug === id.toLowerCase();
      });
    }
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found or inactive' });
    }
    
    // Prioritize doctor's explicit clinic name and address
    let displayClinic = doctor.clinicName || doctor.serviceLocation?.practiceName;
    if (!displayClinic || displayClinic === "Own Clinic" || displayClinic === "External Clinic") {
      displayClinic = doctor.organizationId?.name || "Clinic";
    }

    let displayAddress = doctor.address || '';
    if (!displayAddress) {
      if (doctor.serviceLocation?.address?.city) {
        const addr = doctor.serviceLocation.address;
        displayAddress = `${addr.street ? addr.street + ', ' : ''}${addr.city}${addr.state ? ', ' + addr.state : ''}`.trim();
      } else if (doctor.organizationId && doctor.organizationId.address && doctor.organizationId.address.city) {
        const addr = doctor.organizationId.address;
        displayAddress = `${addr.street ? addr.street + ', ' : ''}${addr.city}${addr.state ? ', ' + addr.state : ''}`.trim();
      }
    }

    const formattedDoctor = {
      _id: doctor._id,
      doctorId: doctor.doctorId,
      name: doctor.name,
      gender: doctor.gender,
      specialization: doctor.specialization,
      experience: doctor.experience,
      fee: doctor.fee,
      qualification: doctor.qualification,
      workingHours: doctor.workingHours,
      availability: doctor.availability,
      photo: await resolveS3UrlIfNeeded(doctor.photo),
      address: displayAddress,
      clinicName: displayClinic,
      phone: doctor.phone,
      status: doctor.status,
      bio: doctor.bio || doctor.about || '',
      about: doctor.about || doctor.bio || '',
      clinicImages: doctor.clinicImages ? await Promise.all(doctor.clinicImages.map(img => resolveS3UrlIfNeeded(img))) : [],
      images: (doctor.images && doctor.images.length > 0) ? await Promise.all(doctor.images.map(img => resolveS3UrlIfNeeded(img))) : (doctor.clinicImages ? await Promise.all(doctor.clinicImages.map(img => resolveS3UrlIfNeeded(img))) : []),
      likesPercentage: doctor.likesPercentage || 0,
      totalStories: doctor.totalStories || 0,
      isSuperAdminCreated: Boolean(doctor.isSuperAdminCreated),
      hideBookAppointment: Boolean(doctor.isSuperAdminCreated || doctor.hideBookAppointment),
      organizationId: doctor.organizationId ? await resolveOrganizationUrls(doctor.organizationId) : null
    };

    res.json(formattedDoctor);
  } catch (error) {
    console.error('Error fetching public doctor profile:', error);
    res.status(500).json({ message: 'Server error' });
  }
};


/**
 * @desc    Match unassigned SuperAdmin-created directory doctors for registration & onboarding recommendations
 * @route   GET /api/doctors/directory/match
 * @access  Public
 */
export const matchDirectoryDoctor = async (req, res) => {
  try {
    const { phone, email, name, query } = req.query;

    const conditions = [];

    if (phone && phone.trim().length >= 4) {
      const cleanPhone = phone.trim().replace(/\D/g, '').slice(-10);
      if (cleanPhone.length >= 4) {
        conditions.push({ phone: { $regex: cleanPhone, $options: 'i' } });
      }
    }

    if (email && email.trim().length >= 4) {
      conditions.push({ email: { $regex: email.trim(), $options: 'i' } });
    }

    if (name && name.trim().length >= 3) {
      const cleanName = name.trim().replace(/^dr\.?\s*/i, '');
      if (cleanName.length >= 2) {
        conditions.push({ name: { $regex: cleanName, $options: 'i' } });
      }
    }

    if (query && query.trim().length >= 3) {
      const cleanQ = query.trim().replace(/^dr\.?\s*/i, '');
      conditions.push(
        { name: { $regex: cleanQ, $options: 'i' } },
        { clinicName: { $regex: cleanQ, $options: 'i' } },
        { phone: { $regex: cleanQ, $options: 'i' } }
      );
    }

    if (conditions.length === 0) {
      return res.json({ match: null, matches: [] });
    }

    // Only match doctors who are platform/directory doctors or unassigned (not already part of an active registered clinic)
    const filter = {
      $and: [
        {
          $or: [
            { isSuperAdminCreated: true },
            { organizationId: null },
            { organizationId: { $exists: false } }
          ]
        },
        { $or: conditions }
      ]
    };

    const matches = await Doctor.find(filter)
      .select('_id doctorId name specialization qualification experience fee clinicName address city addressInfo phone email about bio photo gender')
      .limit(5);

    return res.json({
      match: matches[0] || null,
      matches
    });
  } catch (error) {
    console.error('Match directory doctor error:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};
