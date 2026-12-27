import mongoose from 'mongoose';
import PatientClinicalNote from '../models/PatientClinicalNote.js';
import PatientNote from '../models/PatientNote.js';
import Organization from '../models/Organization.js';
import AuditLog from '../models/AuditLog.js';

const writeClinicalAudit = ({ userId, organizationId, action, targetId, details }) => {
  if (!userId) return;
  AuditLog.create({
    adminId: userId,
    ...(organizationId ? { organizationId } : {}),
    action,
    targetType: 'ClinicalNote',
    ...(targetId && mongoose.Types.ObjectId.isValid(targetId) ? { targetId } : {}),
    details,
  }).catch((err) => console.warn('[AuditLog] Failed to record clinical note audit:', err.message));
};
import { normalizeMobileLast10 } from '../utils/phoneUtils.js';
import { sendClinicalNoteEmail } from '../services/emailService.js';
import { createGroqChatCompletion } from '../utils/groqHelper.js';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';
import {
  CLINICAL_ONLY_FILTER,
  LEGACY_PATIENT_NOTE_FILTER,
  appendAndCondition,
} from '../utils/noteFilters.js';
import { getIstDateYMD, getIstDayBounds } from '../utils/dateUtils.js';
import { escapeRegex, sanitizeRichHtml, sanitizeSignatureUrl } from '../utils/securityHelpers.js';

const stripHtmlToText = (html = '') => {
  if (!html || typeof html !== 'string') return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<td[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const resolveAuthorName = (user) => {
  if (!user) return 'Staff';
  return user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.role || 'Staff';
};

const resolveOrganizationId = (req) => {
  const rawOrg = req.tenantId || req.user?.organizationId;
  return rawOrg && typeof rawOrg === 'object' && rawOrg._id ? rawOrg._id : rawOrg;
};

const sanitizeNoteBody = ({ note, contentHtml, title }) => {
  const plainFromNote = typeof note === 'string' ? note.trim() : '';
  const plainFromHtml = stripHtmlToText(contentHtml);
  return plainFromNote || plainFromHtml || (typeof title === 'string' && title.trim() ? title.trim() : '');
};

// Helper to resolve patient ID (supporting both MongoDB ObjectId and custom sequential display patientId, strictly tenant-scoped)
const resolvePatientId = async (patientId, organizationId) => {
  if (!patientId || !organizationId) return null;
  const Patient = mongoose.model('Patient');
  if (mongoose.Types.ObjectId.isValid(patientId)) {
    const patient = await Patient.findOne({ _id: patientId, organizationId }).select('_id').lean();
    return patient ? patient._id : null;
  }
  const patient = await Patient.findOne({ patientId, organizationId }).select('_id').lean();
  return patient ? patient._id : null;
};

const buildPatientMatchOr = (resolvedPatientId, pDoc) => {
  const patientMatchOr = [{ patientId: resolvedPatientId }];
  const patientLast10 = normalizeMobileLast10(pDoc?.mobile || pDoc?.phone);
  if (patientLast10.length === 10) {
    const firstToken = String(pDoc?.firstName || pDoc?.fullName || '').trim().split(/\s+/)[0] || '';
    const phoneMatch = {
      $and: [
        { $or: [{ patientId: null }, { patientId: { $exists: false } }] },
        { patientPhone: { $regex: `${patientLast10}$` } },
      ],
    };
    // Guard orphan phone fallback so two family members on one phone don't mix notes by phone alone
    if (firstToken) {
      const escapedFirst = firstToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      phoneMatch.$and.push({
        $or: [
          { patientName: { $in: ['', null] } },
          { patientName: { $exists: false } },
          { patientName: new RegExp(escapedFirst, 'i') },
        ],
      });
    }
    patientMatchOr.push(phoneMatch);
  }
  return patientMatchOr;
};

const buildDuplicateCleanupKey = (doc) => doc?._collectionModelName || 'PatientClinicalNote';

const attachNoteScope = (noteDoc, scope) => {
  if (!noteDoc) return noteDoc;
  const obj = typeof noteDoc.toObject === 'function' ? noteDoc.toObject() : { ...noteDoc };
  delete obj._collectionModelName;
  return {
    ...obj,
    noteScope: scope,
    noteCategory: obj.noteCategory || scope,
  };
};

const PATIENT_POPULATE_FIELDS =
  'firstName lastName fullName patientId mobile email gender age ageType isOviaanBooked bookingSource';

const findSingleScopedNote = async ({ noteId, organizationId, scope, populate = false }) => {
  if (!noteId || !mongoose.Types.ObjectId.isValid(noteId)) {
    return { note: null, TargetModel: null };
  }

  const applyPopulate = (q) =>
    populate
      ? q
          .populate('createdBy', 'firstName lastName name role')
          .populate('patientId', PATIENT_POPULATE_FIELDS)
          .populate('doctorId', 'name specialization doctorId')
      : q;

  if (scope === 'clinical') {
    const note = await applyPopulate(
      PatientClinicalNote.findOne(
        appendAndCondition({ _id: noteId, organizationId, isDeleted: false }, CLINICAL_ONLY_FILTER)
      )
    );
    return { note, TargetModel: note ? PatientClinicalNote : null };
  }

  let note = await applyPopulate(
    PatientNote.findOne({ _id: noteId, organizationId, isDeleted: false })
  );
  if (note) {
    return { note, TargetModel: PatientNote };
  }

  // Fallback for legacy Registration / Rebook / Reschedule notes still residing in PatientClinicalNote
  note = await applyPopulate(
    PatientClinicalNote.findOne(
      appendAndCondition({ _id: noteId, organizationId, isDeleted: false }, LEGACY_PATIENT_NOTE_FILTER)
    )
  );
  return { note, TargetModel: note ? PatientClinicalNote : null };
};

const buildVersionSignaturePayload = ({ status, signatureSnapshot, authorName }) => {
  const sanitizedDataUrl = signatureSnapshot?.dataUrl
    ? sanitizeSignatureUrl(signatureSnapshot.dataUrl)
    : '';
  const safeSigText = typeof signatureSnapshot?.text === 'string' ? signatureSnapshot.text.trim() : '';
  const hasValidSig =
    Boolean(signatureSnapshot) &&
    typeof signatureSnapshot === 'object' &&
    Boolean(sanitizedDataUrl || safeSigText);
  const finalStatus = status === 'signed' ? 'signed' : 'draft';
  return {
    finalStatus,
    hasValidSig,
    signedAt: finalStatus === 'signed' && hasValidSig ? new Date() : undefined,
    signedByName:
      finalStatus === 'signed' && hasValidSig ? signatureSnapshot.signedByName || authorName : '',
    signatureSnapshotData:
      finalStatus === 'signed' && hasValidSig
        ? {
            ...signatureSnapshot,
            dataUrl: sanitizedDataUrl,
            text: safeSigText,
            signedByName: signatureSnapshot.signedByName || authorName,
            signedAt: signatureSnapshot.signedAt ? new Date(signatureSnapshot.signedAt) : new Date(),
          }
        : null,
  };
};

const createScopedNoteHandlers = ({ PrimaryModel, scope }) => {
  const allowedEditRoles =
    scope === 'patient'
      ? ['admin', 'orgadmin', 'superadmin', 'doctor', 'receptionist']
      : ['admin', 'orgadmin', 'superadmin', 'doctor'];

  const getAllClinicNotes = async (req, res) => {
    try {
      const organizationId = resolveOrganizationId(req);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Organization context missing' });
      }

      const { timeframe, priority, noteType, search, doctorId } = req.query;

      const baseQuery = {
        organizationId,
        isDeleted: false,
      };

      const canSeeInternal = ['admin', 'doctor', 'superadmin', 'orgadmin'].includes(req.user?.role);
      if (!canSeeInternal) {
        baseQuery.visibility = { $ne: 'internal' };
      }

      if (priority && priority !== 'all') {
        baseQuery.priority = priority;
      }

      if (noteType && noteType !== 'all') {
        baseQuery.noteType = noteType;
      }

      if (doctorId && doctorId !== 'all' && mongoose.Types.ObjectId.isValid(doctorId)) {
        baseQuery.doctorId = doctorId;
      }

      const { start: startOfToday, end: endOfToday, ymd: todayYMD } = getIstDayBounds();

      const todayFilter = {
        $or: [
          { createdAt: { $gte: startOfToday, $lte: endOfToday } },
          { appointmentDate: todayYMD },
        ],
      };

      let query = { ...baseQuery };
      if (timeframe === 'today') {
        query = {
          ...query,
          ...todayFilter,
        };
      }

      if (search && search.trim()) {
        const regex = new RegExp(escapeRegex(search.trim()), 'i');
        query = appendAndCondition(query, {
          $or: [
            { note: regex },
            { title: regex },
            { patientName: regex },
            { doctorName: regex },
            { patientPhone: regex },
          ],
        });
      }

      const fetchList = (ModelToQuery, q) =>
        ModelToQuery.find(q)
          .populate('patientId', PATIENT_POPULATE_FIELDS)
          .populate('doctorId', 'name specialization doctorId fee')
          .populate('createdBy', 'firstName lastName name role')
          .sort({ createdAt: -1 })
          .lean();

      let notes = [];
      if (scope === 'clinical') {
        const raw = await fetchList(PatientClinicalNote, appendAndCondition(query, CLINICAL_ONLY_FILTER));
        notes = raw.map((n) => ({ ...n, _collectionModelName: 'PatientClinicalNote' }));
      } else {
        const [newPatientNotes, legacyPatientNotes] = await Promise.all([
          fetchList(PatientNote, query),
          fetchList(PatientClinicalNote, appendAndCondition(query, LEGACY_PATIENT_NOTE_FILTER)),
        ]);
        notes = [
          ...newPatientNotes.map((n) => ({ ...n, _collectionModelName: 'PatientNote' })),
          ...legacyPatientNotes.map((n) => ({ ...n, _collectionModelName: 'PatientClinicalNote' })),
        ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      }

      const uniqueNotes = [];
      const duplicateDeletesByModel = {
        PatientClinicalNote: [],
        PatientNote: [],
      };

      for (let i = 0; i < notes.length; i++) {
        const current = notes[i];
        const curText = (current.note || '').trim();
        const curApt = current.appointmentId ? String(current.appointmentId) : '';
        const curPat = current.patientId?._id ? String(current.patientId._id) : current.patientName || '';

        const isDuplicate = uniqueNotes.some((prev) => {
          const prevText = (prev.note || '').trim();
          if (prevText !== curText) return false;

          if (curApt && prev.appointmentId && String(prev.appointmentId) === curApt) {
            return true;
          }

          const prevPat = prev.patientId?._id ? String(prev.patientId._id) : prev.patientName || '';
          if (curPat && prevPat && curPat === prevPat) {
            const timeDiff = Math.abs(new Date(prev.createdAt) - new Date(current.createdAt));
            if (timeDiff < 10 * 60 * 1000) {
              return true;
            }
          }
          return false;
        });

        if (!isDuplicate) {
          uniqueNotes.push(attachNoteScope(current, scope));
        }
      }

      const totalCount = uniqueNotes.length;
      const todayCount = uniqueNotes.filter((n) => {
        const cDate = new Date(n.createdAt);
        return (cDate >= startOfToday && cDate <= endOfToday) || n.appointmentDate === todayYMD;
      }).length;

      res.status(200).json({
        success: true,
        notes: uniqueNotes,
        stats: {
          totalCount,
          todayCount,
        },
      });
    } catch (error) {
      console.error(`[${scope}NoteController] getAllClinicNotes failed:`, error);
      res.status(500).json({ success: false, message: 'Failed to fetch notes', error: error.message });
    }
  };

  const createStandaloneNote = async (req, res) => {
    try {
      const organizationId = resolveOrganizationId(req);
      if (!organizationId) {
        return res.status(400).json({ success: false, message: 'Organization context missing' });
      }

      const {
        patientId,
        patientName,
        patientPhone,
        doctorId,
        doctorName,
        appointmentId,
        appointmentDate,
        appointmentTime,
        noteType = 'general',
        noteSource,
        title = 'Untitled note',
        note = '',
        contentHtml = '',
        status = 'draft',
        noteDateTime,
        editorRole = 'Editor',
        medicalCodes = [],
        attachments = [],
        signatureSnapshot = null,
        privateNote,
        visibility = scope === 'patient' ? 'both' : 'clinical',
        priority = 'medium',
        tags = [],
        followUpRequired = false,
        followUpDate,
      } = req.body;

      const cleanContentHtml = sanitizeRichHtml(contentHtml || '');
      const cleanNote = sanitizeNoteBody({ note, contentHtml: cleanContentHtml, title });
      if (!cleanNote && !cleanContentHtml.trim()) {
        return res.status(400).json({ success: false, message: 'Note content or title cannot be empty' });
      }

      let resolvedPatientId = null;
      let resolvedPatientName = patientName || '';
      let resolvedPatientPhone = patientPhone || '';

      const Patient = mongoose.model('Patient');
      if (patientId) {
        resolvedPatientId = await resolvePatientId(patientId, organizationId);
        if (resolvedPatientId) {
          const pDoc = await Patient.findOne({ _id: resolvedPatientId, organizationId });
          if (pDoc) {
            resolvedPatientName =
              resolvedPatientName || pDoc.fullName || `${pDoc.firstName} ${pDoc.lastName}`.trim();
            resolvedPatientPhone = resolvedPatientPhone || pDoc.mobile || '';
          }
        }
      } else if (resolvedPatientPhone) {
        const last10 = normalizeMobileLast10(resolvedPatientPhone);
        if (last10.length === 10) {
          const phoneMatchFilter = {
            organizationId,
            $or: [
              { mobile: { $regex: `${last10}$` } },
              { phone: { $regex: `${last10}$` } },
            ],
          };
          const matchedPatients = await Patient.find(phoneMatchFilter)
            .select('_id fullName firstName lastName mobile')
            .limit(2)
            .lean();
          // Auto-link only when phone belongs unambiguously to one patient (or matches entered patientName)
          const matchedPatient =
            matchedPatients.length === 1
              ? matchedPatients[0]
              : matchedPatients.find((p) => {
                  const pName = (p.fullName || `${p.firstName || ''} ${p.lastName || ''}`).trim().toLowerCase();
                  return resolvedPatientName && pName && pName === resolvedPatientName.trim().toLowerCase();
                });
          if (matchedPatient) {
            resolvedPatientId = matchedPatient._id;
            resolvedPatientName =
              resolvedPatientName ||
              matchedPatient.fullName ||
              `${matchedPatient.firstName || ''} ${matchedPatient.lastName || ''}`.trim();
          }
        }
      }

      let resolvedDoctorId = undefined;
      let resolvedDoctorName = doctorName || '';
      if (doctorId && mongoose.Types.ObjectId.isValid(doctorId)) {
        resolvedDoctorId = doctorId;
      } else if (req.user?.role === 'doctor') {
        resolvedDoctorId = req.user._id;
        resolvedDoctorName =
          resolvedDoctorName || req.user.name || `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim();
      }

      const authorName = resolveAuthorName(req.user);
      const { finalStatus, hasValidSig, signedAt, signedByName, signatureSnapshotData } =
        buildVersionSignaturePayload({ status, signatureSnapshot, authorName });
      const finalTitle = (title && title.trim()) || 'Untitled note';

      const newNote = new PrimaryModel({
        organizationId,
        patientId: resolvedPatientId || undefined,
        patientName: resolvedPatientName,
        patientPhone: resolvedPatientPhone,
        doctorId: resolvedDoctorId,
        doctorName: resolvedDoctorName,
        appointmentId:
          appointmentId && mongoose.Types.ObjectId.isValid(appointmentId) ? appointmentId : undefined,
        appointmentDate: appointmentDate || getIstDateYMD(),
        appointmentTime: appointmentTime || '',
        noteCategory: scope,
        noteSource: noteSource || (scope === 'patient' ? 'patient_notes' : 'clinical_notes'),
        noteType,
        title: finalTitle,
        note: cleanNote,
        contentHtml: cleanContentHtml,
        status: finalStatus,
        signedAt,
        signedBy: finalStatus === 'signed' && hasValidSig ? req.user?._id : undefined,
        signedByName,
        signatureSnapshot: signatureSnapshotData,
        noteDateTime: noteDateTime ? new Date(noteDateTime) : new Date(),
        editorRole,
        medicalCodes: Array.isArray(medicalCodes) ? medicalCodes : [],
        attachments: Array.isArray(attachments) ? attachments : [],
        privateNote,
        visibility,
        followUpRequired,
        followUpDate: followUpDate || undefined,
        priority,
        tags,
        versionHistory: [
          {
            title: finalTitle,
            note: cleanNote,
            contentHtml: cleanContentHtml,
            status: finalStatus,
            savedByName: authorName,
            savedAt: new Date(),
            action: finalStatus === 'signed' ? 'Signed & created' : 'Created draft',
          },
        ],
        createdBy: req.user?._id,
        createdByRole: req.user?.role || 'doctor',
      });

      await newNote.save();

      const populatedNote = await PrimaryModel.findById(newNote._id)
        .populate('patientId', PATIENT_POPULATE_FIELDS)
        .populate('doctorId', 'name specialization doctorId')
        .populate('createdBy', 'firstName lastName name role')
        .lean();

      res.status(201).json({
        success: true,
        note: attachNoteScope(populatedNote || newNote, scope),
      });
    } catch (error) {
      console.error(`[${scope}NoteController] createStandaloneNote failed:`, error);
      res.status(500).json({ success: false, message: 'Failed to create note', error: error.message });
    }
  };

  const createNote = async (req, res) => {
    try {
      const { patientId } = req.params;
      const organizationId = resolveOrganizationId(req);

      const resolvedPatientId = await resolvePatientId(patientId, organizationId);
      if (!resolvedPatientId) {
        return res.status(404).json({ success: false, message: 'Patient not found' });
      }

      const Patient = mongoose.model('Patient');
      const pDoc = await Patient.findOne({ _id: resolvedPatientId, organizationId });

      const {
        noteType = 'general',
        noteSource,
        title = 'Untitled note',
        note = '',
        contentHtml = '',
        status = 'draft',
        noteDateTime,
        editorRole = 'Editor',
        medicalCodes = [],
        attachments = [],
        signatureSnapshot = null,
        privateNote,
        visibility = scope === 'patient' ? 'both' : 'clinical',
        followUpRequired,
        followUpDate,
        priority = 'medium',
        tags = [],
        appointmentId,
        appointmentDate,
        appointmentTime,
        doctorName,
        doctorId,
      } = req.body;

      const cleanContentHtml = sanitizeRichHtml(contentHtml || '');
      const cleanNote = sanitizeNoteBody({ note, contentHtml: cleanContentHtml, title });
      if (!cleanNote && !cleanContentHtml.trim()) {
        return res.status(400).json({ success: false, message: 'Note content or title cannot be empty' });
      }

      const authorName = resolveAuthorName(req.user);
      const { finalStatus, hasValidSig, signedAt, signedByName, signatureSnapshotData } =
        buildVersionSignaturePayload({ status, signatureSnapshot, authorName });
      const finalTitle = (title && title.trim()) || 'Untitled note';

      const newNote = new PrimaryModel({
        organizationId,
        patientId: resolvedPatientId,
        patientName: pDoc ? pDoc.fullName || `${pDoc.firstName} ${pDoc.lastName}`.trim() : '',
        patientPhone: pDoc ? pDoc.mobile : '',
        doctorId: doctorId || (req.user?.role === 'doctor' ? req.user._id : undefined),
        doctorName: doctorName || (req.user?.role === 'doctor' ? authorName : ''),
        appointmentId:
          appointmentId && mongoose.Types.ObjectId.isValid(appointmentId) ? appointmentId : undefined,
        appointmentDate,
        appointmentTime,
        noteCategory: scope,
        noteSource: noteSource || (scope === 'patient' ? 'patient_notes' : 'clinical_notes'),
        noteType,
        title: finalTitle,
        note: cleanNote,
        contentHtml: cleanContentHtml,
        status: finalStatus,
        signedAt,
        signedBy: finalStatus === 'signed' && hasValidSig ? req.user?._id : undefined,
        signedByName,
        signatureSnapshot: signatureSnapshotData,
        noteDateTime: noteDateTime ? new Date(noteDateTime) : new Date(),
        editorRole,
        medicalCodes: Array.isArray(medicalCodes) ? medicalCodes : [],
        attachments: Array.isArray(attachments) ? attachments : [],
        privateNote,
        visibility,
        followUpRequired,
        followUpDate: followUpDate || undefined,
        priority,
        tags,
        versionHistory: [
          {
            title: finalTitle,
            note: cleanNote,
            contentHtml: cleanContentHtml,
            status: finalStatus,
            savedByName: authorName,
            savedAt: new Date(),
            action: finalStatus === 'signed' ? 'Signed & created' : 'Created draft',
          },
        ],
        createdBy: req.user?._id,
        createdByRole: req.user?.role || 'doctor',
      });

      await newNote.save();
      writeClinicalAudit({
        userId: req.user?._id,
        organizationId,
        action: finalStatus === 'signed' ? 'CREATE_AND_SIGN_CLINICAL_NOTE' : 'CREATE_CLINICAL_NOTE',
        targetId: newNote._id,
        details: { scope, patientId: resolvedPatientId, title: finalTitle, status: finalStatus },
      });
      res.status(201).json({ success: true, note: attachNoteScope(newNote, scope) });
    } catch (error) {
      console.error(`[${scope}NoteController] Create failed:`, error);
      res.status(500).json({
        success: false,
        message: scope === 'patient' ? 'Failed to create patient note' : 'Failed to create clinical note',
        error: error.message,
      });
    }
  };

  const listNotes = async (req, res) => {
    try {
      const { patientId } = req.params;
      const organizationId = resolveOrganizationId(req);

      const resolvedPatientId = await resolvePatientId(patientId, organizationId);
      if (!resolvedPatientId) {
        return res.status(404).json({ success: false, message: 'Patient not found' });
      }

      const { type, priority, followUp } = req.query;

      const Patient = mongoose.model('Patient');
      const pDoc = await Patient.findOne({ _id: resolvedPatientId, organizationId }).select('mobile phone firstName fullName').lean();
      const patientMatchOr = buildPatientMatchOr(resolvedPatientId, pDoc);

      let query = {
        organizationId,
        isDeleted: false,
        $or: patientMatchOr,
      };

      if (type) query.noteType = type;
      if (priority) query.priority = priority;
      if (followUp === 'true') query.followUpRequired = true;

      const canSeeInternal = ['admin', 'doctor', 'superadmin', 'orgadmin'].includes(req.user?.role);
      if (!canSeeInternal) {
        query.visibility = { $ne: 'internal' };
      }

      const fetchForModel = (ModelToQuery, q) =>
        ModelToQuery.find(q)
          .populate('createdBy', 'firstName lastName name role')
          .populate('doctorId', 'name specialization doctorId')
          .sort({ createdAt: -1 })
          .lean();

      let notes;
      if (scope === 'clinical') {
        const clinicalQuery = appendAndCondition(query, CLINICAL_ONLY_FILTER);
        const rows = await fetchForModel(PatientClinicalNote, clinicalQuery);
        notes = rows.map((n) => attachNoteScope(n, 'clinical'));
      } else {
        const [newRows, legacyRows] = await Promise.all([
          fetchForModel(PatientNote, query),
          fetchForModel(PatientClinicalNote, appendAndCondition(query, LEGACY_PATIENT_NOTE_FILTER)),
        ]);
        notes = [...newRows, ...legacyRows]
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .map((n) => attachNoteScope(n, 'patient'));
      }

      res.status(200).json({ success: true, notes });
    } catch (error) {
      console.error(`[${scope}NoteController] List failed:`, error);
      res.status(500).json({
        success: false,
        message: scope === 'patient' ? 'Failed to fetch patient notes' : 'Failed to fetch clinical notes',
        error: error.message,
      });
    }
  };

  const getNote = async (req, res) => {
    try {
      const { noteId } = req.params;
      const organizationId = resolveOrganizationId(req);

      const { note } = await findSingleScopedNote({
        noteId,
        organizationId,
        scope,
        populate: true,
      });

      if (!note) {
        return res.status(404).json({ success: false, message: 'Note not found' });
      }

      if (note.visibility === 'internal' && !['admin', 'doctor', 'superadmin', 'orgadmin'].includes(req.user?.role)) {
        return res.status(403).json({ success: false, message: 'Access denied to internal notes' });
      }

      res.status(200).json({ success: true, note: attachNoteScope(note, scope) });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to fetch note details' });
    }
  };

  const updateNote = async (req, res) => {
    try {
      const { noteId } = req.params;
      const organizationId = resolveOrganizationId(req);

      const { note, TargetModel } = await findSingleScopedNote({
        noteId,
        organizationId,
        scope,
      });

      if (!note || !TargetModel) {
        return res.status(404).json({ success: false, message: 'Note not found' });
      }

      const isAuthorized =
        !note.createdBy ||
        note.createdBy.toString() === req.user?._id?.toString() ||
        allowedEditRoles.includes(req.user?.role);

      if (!isAuthorized) {
        return res.status(403).json({ success: false, message: 'You are not authorized to edit this note' });
      }

      // Enforce immutability once a clinical note has been digitally signed
      if (note.status === 'signed') {
        return res.status(403).json({
          success: false,
          message: 'Signed notes are locked for medico-legal audit integrity and cannot be modified. Duplicate the note to create a revision or addendum.',
        });
      }

      const EDITABLE_NOTE_FIELDS = [
        'title', 'note', 'contentHtml', 'status', 'privateNote', 'visibility',
        'followUpRequired', 'followUpDate', 'priority', 'tags', 'noteType',
        'medicalCodes', 'attachments', 'signatureSnapshot', 'noteDateTime',
        'editorRole', 'visitDate', 'appointmentDate', 'appointmentTime', 'doctorName', 'doctorId'
      ];
      const authorName = resolveAuthorName(req.user);
      const updatePayload = { updatedAt: Date.now() };
      for (const field of EDITABLE_NOTE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(req.body, field) && req.body[field] !== undefined) {
          updatePayload[field] = req.body[field];
        }
      }
      const shouldRemoveSig =
        req.body?.removeSignature === true || req.body?.signatureSnapshot === null;

      if (updatePayload.contentHtml !== undefined) {
        updatePayload.contentHtml = sanitizeRichHtml(updatePayload.contentHtml || '');
      }

      if (updatePayload.contentHtml !== undefined || updatePayload.note !== undefined) {
        updatePayload.note = sanitizeNoteBody({
          note: updatePayload.note ?? note.note,
          contentHtml: updatePayload.contentHtml ?? note.contentHtml,
          title: updatePayload.title ?? note.title,
        });
      }

      if (shouldRemoveSig) {
        updatePayload.signatureSnapshot = null;
        updatePayload.signedByName = '';
        if (updatePayload.status !== 'signed') {
          updatePayload.signedAt = null;
          updatePayload.signedBy = null;
        }
      } else {
        if (updatePayload.status === 'signed' && note.status !== 'signed') {
          updatePayload.signedAt = new Date();
          updatePayload.signedBy = req.user?._id;
          updatePayload.signedByName = updatePayload.signatureSnapshot?.signedByName || authorName;
        }
        if (updatePayload.signatureSnapshot && typeof updatePayload.signatureSnapshot === 'object') {
          updatePayload.signatureSnapshot = {
            ...updatePayload.signatureSnapshot,
            dataUrl: updatePayload.signatureSnapshot.dataUrl
              ? sanitizeSignatureUrl(updatePayload.signatureSnapshot.dataUrl)
              : '',
            text: typeof updatePayload.signatureSnapshot.text === 'string'
              ? updatePayload.signatureSnapshot.text.trim()
              : '',
            signedByName: updatePayload.signatureSnapshot.signedByName || authorName,
            signedAt: updatePayload.signatureSnapshot.signedAt
              ? new Date(updatePayload.signatureSnapshot.signedAt)
              : new Date(),
          };
        }
      }

      const historyEntry = {
        title: updatePayload.title ?? note.title,
        note: updatePayload.note ?? note.note,
        contentHtml: sanitizeRichHtml(updatePayload.contentHtml ?? note.contentHtml ?? ''),
        status: updatePayload.status ?? note.status ?? 'draft',
        savedByName: authorName,
        savedAt: new Date(),
        action: shouldRemoveSig
          ? 'Removed signature & updated note'
          : updatePayload.status === 'signed' && note.status !== 'signed'
            ? 'Signed & completed'
            : 'Updated note',
      };

      const updatedNote = await TargetModel.findOneAndUpdate(
        { _id: noteId, organizationId },
        {
          $set: updatePayload,
          $push: {
            versionHistory: {
              $each: [historyEntry],
              $slice: -25,
            },
          },
        },
        { new: true }
      )
        .populate('patientId', PATIENT_POPULATE_FIELDS)
        .populate('doctorId', 'name specialization doctorId')
        .populate('createdBy', 'firstName lastName name role');

      writeClinicalAudit({
        userId: req.user?._id,
        organizationId,
        action: updatePayload.status === 'signed' ? 'SIGN_CLINICAL_NOTE' : 'UPDATE_CLINICAL_NOTE',
        targetId: noteId,
        details: { scope, title: updatedNote?.title || note.title, status: updatedNote?.status },
      });

      res.status(200).json({ success: true, note: attachNoteScope(updatedNote, scope) });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to update note' });
    }
  };

  const duplicateNote = async (req, res) => {
    try {
      const { noteId } = req.params;
      const organizationId = resolveOrganizationId(req);

      const { note: existing } = await findSingleScopedNote({
        noteId,
        organizationId,
        scope,
      });

      if (!existing) {
        return res.status(404).json({ success: false, message: 'Note not found' });
      }

      const existingObj = existing.toObject ? existing.toObject() : existing;
      const authorName = resolveAuthorName(req.user);
      const copyTitle = `${existingObj.title || 'Untitled note'} (Copy)`;

      const clonedSafeHtml = sanitizeRichHtml(existingObj.contentHtml || '');
      const cloned = await PrimaryModel.create({
        organizationId,
        patientId: existingObj.patientId,
        patientName: existingObj.patientName,
        patientPhone: existingObj.patientPhone,
        doctorId: existingObj.doctorId,
        doctorName: existingObj.doctorName,
        appointmentId: existingObj.appointmentId,
        appointmentDate: getIstDateYMD(),
        appointmentTime: existingObj.appointmentTime || '',
        noteCategory: scope,
        noteSource: existingObj.noteSource || (scope === 'patient' ? 'patient_notes' : 'clinical_notes'),
        noteType: existingObj.noteType || 'general',
        title: copyTitle,
        note: existingObj.note || '',
        contentHtml: clonedSafeHtml,
        status: 'draft',
        noteDateTime: new Date(),
        editorRole: existingObj.editorRole || 'Editor',
        medicalCodes: existingObj.medicalCodes || [],
        attachments: existingObj.attachments || [],
        privateNote: existingObj.privateNote || '',
        visibility: existingObj.visibility || (scope === 'patient' ? 'both' : 'clinical'),
        followUpRequired: existingObj.followUpRequired || false,
        followUpDate: existingObj.followUpDate,
        priority: existingObj.priority || 'medium',
        tags: existingObj.tags || [],
        versionHistory: [
          {
            title: copyTitle,
            note: existingObj.note || '',
            contentHtml: clonedSafeHtml,
            status: 'draft',
            savedByName: authorName,
            savedAt: new Date(),
            action: 'Duplicated from existing note',
          },
        ],
        createdBy: req.user?._id,
        createdByRole: req.user?.role || 'doctor',
      });

      const populated = await PrimaryModel.findById(cloned._id)
        .populate('patientId', 'firstName lastName fullName patientId mobile email gender age')
        .populate('doctorId', 'name specialization doctorId')
        .populate('createdBy', 'firstName lastName name role')
        .lean();

      res.status(201).json({ success: true, note: attachNoteScope(populated || cloned, scope) });
    } catch (error) {
      console.error(`[${scope}NoteController] Duplicate failed:`, error);
      res.status(500).json({ success: false, message: 'Failed to duplicate note' });
    }
  };

  const deleteNote = async (req, res) => {
    try {
      const { noteId } = req.params;
      const organizationId = resolveOrganizationId(req);

      const { note, TargetModel } = await findSingleScopedNote({
        noteId,
        organizationId,
        scope,
      });

      if (!note || !TargetModel) {
        return res.status(404).json({ success: false, message: 'Note not found' });
      }

      const isAuthorized =
        !note.createdBy ||
        note.createdBy.toString() === req.user?._id?.toString() ||
        allowedEditRoles.includes(req.user?.role);

      if (!isAuthorized) {
        return res.status(403).json({ success: false, message: 'You are not authorized to delete this note' });
      }

      if (note.status === 'signed' && !['admin', 'orgadmin', 'superadmin'].includes(req.user?.role)) {
        return res.status(403).json({
          success: false,
          message: 'Signed notes are locked and can only be archived/deleted by a clinic administrator.',
        });
      }

      note.isDeleted = true;
      await note.save();

      await moveToTrash({
        req,
        organizationId: note.organizationId || organizationId,
        category: 'Notes & Documents',
        itemType: scope === 'patient' ? 'Patient Note' : 'Note',
        title: note.title || note.templateName || (scope === 'patient' ? 'Patient Note' : 'Clinical Note'),
        subtitle: note.visitDate ? formatShortDate(note.visitDate) : formatShortDate(note.createdAt),
        clientName: note.patientName || '',
        location: 'Notes & Documents',
        modelName: TargetModel.modelName,
        doc: note,
        isSoftDeleted: true,
      });

      writeClinicalAudit({
        userId: req.user?._id,
        organizationId: note.organizationId || organizationId,
        action: 'DELETE_CLINICAL_NOTE',
        targetId: noteId,
        details: { scope, title: note.title, previousStatus: note.status },
      });

      res.status(200).json({ success: true, message: 'Note deleted successfully' });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to delete note' });
    }
  };

  return {
    getAllClinicNotes,
    createStandaloneNote,
    createNote,
    listNotes,
    getNote,
    updateNote,
    duplicateNote,
    deleteNote,
  };
};

// 1. Clinical Notes controller (strictly isolated to PatientClinicalNote)
const clinicalHandlers = createScopedNoteHandlers({
  PrimaryModel: PatientClinicalNote,
  scope: 'clinical',
});

export const {
  getAllClinicNotes,
  createStandaloneNote,
  createNote,
  listNotes,
  getNote,
  updateNote,
  duplicateNote,
  deleteNote,
} = clinicalHandlers;

// 2. Simple Patient / Appointment Notes controller (PatientNote + legacy non-clinical fallback)
export const patientNoteHandlers = createScopedNoteHandlers({
  PrimaryModel: PatientNote,
  scope: 'patient',
});

/**
 * Share a clinical/patient note via patient email
 */
export const shareNoteByEmail = async (req, res) => {
  try {
    const organizationId = resolveOrganizationId(req);
    const {
      email,
      patientName = 'Patient',
      title = 'Clinical Note',
      contentHtml = '',
      note = '',
      doctorName = '',
      noteDate = '',
      status = 'draft',
      medicalCodes = [],
      signatureSnapshot = null,
    } = req.body;

    if (!email || !email.trim()) {
      return res.status(400).json({ success: false, message: 'Patient email address is required' });
    }

    const org = organizationId ? await Organization.findById(organizationId).select('name').lean() : null;
    const clinicName = org?.name || 'Oviaan Clinic';

    await sendClinicalNoteEmail({
      patientEmail: email.trim(),
      patientName,
      noteTitle: title,
      noteHtml: contentHtml,
      noteText: note,
      doctorName: doctorName || resolveAuthorName(req.user),
      clinicName,
      noteDate,
      status,
      medicalCodes,
      signatureSnapshot,
    });

    res.status(200).json({ success: true, message: 'Note shared via email successfully' });
  } catch (error) {
    console.error('[ClinicalNoteController] Email share failed:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to send note email' });
  }
};

/**
 * Get logged-in clinician/user saved profile signature
 */
export const getProfileSignature = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const User = mongoose.model('User');
    const Doctor = mongoose.model('Doctor');

    const userDoc = await User.findById(userId).select('clinicalSignature name firstName lastName').lean();
    if (userDoc?.clinicalSignature?.dataUrl || userDoc?.clinicalSignature?.text) {
      return res.status(200).json({
        success: true,
        signature: userDoc.clinicalSignature,
      });
    }

    const docRecord = await Doctor.findById(userId).select('clinicalSignature name').lean();
    return res.status(200).json({
      success: true,
      signature: docRecord?.clinicalSignature || null,
    });
  } catch (error) {
    console.error('[ClinicalNoteController] getProfileSignature failed:', error);
    res.status(500).json({ success: false, message: 'Failed to load profile signature' });
  }
};

/**
 * Helper to clear saved signature from User and Doctor records
 */
const clearSavedSignatureForUser = async (userId) => {
  const User = mongoose.model('User');
  const Doctor = mongoose.model('Doctor');
  await Promise.all([
    User.findByIdAndUpdate(userId, { $unset: { clinicalSignature: '' } }).catch(() => null),
    Doctor.findByIdAndUpdate(userId, { $unset: { clinicalSignature: '' } }).catch(() => null),
  ]);
};

/**
 * Save or clear logged-in clinician/user profile signature
 */
export const saveProfileSignature = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { mode = 'draw', text = '', font = 'cursive', dataUrl = '', signedByName = '', clear = false } =
      req.body || {};
    const cleanDataUrl = typeof dataUrl === 'string' ? dataUrl.trim() : '';
    const cleanText = typeof text === 'string' ? text.trim() : '';

    if (clear === true || (!cleanDataUrl && !cleanText)) {
      await clearSavedSignatureForUser(userId);
      return res.status(200).json({ success: true, signature: null });
    }

    const payload = {
      mode,
      text: cleanText,
      font,
      dataUrl: cleanDataUrl,
      signedByName: (signedByName && signedByName.trim()) || resolveAuthorName(req.user),
      updatedAt: new Date(),
    };

    const User = mongoose.model('User');
    const Doctor = mongoose.model('Doctor');

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: { clinicalSignature: payload } },
      { new: true }
    )
      .select('clinicalSignature')
      .lean();

    if (!updatedUser) {
      await Doctor.findByIdAndUpdate(
        userId,
        { $set: { clinicalSignature: payload } },
        { new: true }
      ).lean();
    }

    res.status(200).json({ success: true, signature: payload });
  } catch (error) {
    console.error('[ClinicalNoteController] saveProfileSignature failed:', error);
    res.status(500).json({ success: false, message: 'Failed to save profile signature' });
  }
};

/**
 * Remove logged-in clinician/user saved profile signature
 */
export const clearProfileSignature = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    await clearSavedSignatureForUser(userId);
    res.status(200).json({ success: true, signature: null });
  } catch (error) {
    console.error('[ClinicalNoteController] clearProfileSignature failed:', error);
    res.status(500).json({ success: false, message: 'Failed to remove profile signature' });
  }
};

/**
 * AI Assistant inside New Note ("Ask" button)
 */
export const askClinicalNoteAi = async (req, res) => {
  try {
    const { prompt, currentTitle = '', currentNote = '', patientName = 'Patient', medicalCodes = [] } = req.body;
    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ success: false, message: 'Please enter a prompt for AI assistant' });
    }

    const codesSummary =
      Array.isArray(medicalCodes) && medicalCodes.length > 0
        ? medicalCodes.map((c) => `${c.code || ''} ${c.description || ''}`.trim()).join(', ')
        : 'None';

    const systemPrompt = `You are a concise, accurate clinical documentation assistant in Oviaan EMR.
Help the clinician draft, structure (e.g. SOAP format), summarize, or polish clinical consultation notes.
Never invent diagnoses, lab values, or medication dosages not provided by the clinician.
Return a JSON object with:
{
  "answer": "Clear summary/response text",
  "suggestedHtml": "Clean semantic HTML (<p>, <h3>, <ul>, <li>, <table>) ready to insert into the clinical note editor"
}`;

    const userContent = `Patient: ${patientName}
Note Title: ${currentTitle || 'Untitled note'}
Medical Codes: ${codesSummary}
Current Note Content:
${currentNote || '(Empty note)'}

Clinician Request: ${prompt.trim()}`;

    const completion = await createGroqChatCompletion({
      model: 'openai/gpt-oss-120b',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      temperature: 0.2,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { answer: raw, suggestedHtml: `<p>${raw.replace(/\n/g, '</p><p>')}</p>` };
    }

    res.status(200).json({
      success: true,
      answer: parsed.answer || '',
      suggestedHtml:
        parsed.suggestedHtml || (parsed.answer ? `<p>${parsed.answer.replace(/\n/g, '</p><p>')}</p>` : ''),
    });
  } catch (error) {
    console.error('[ClinicalNoteController] askClinicalNoteAi failed:', error);
    res.status(500).json({ success: false, message: 'AI assistant is currently unavailable' });
  }
};
