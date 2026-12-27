import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import mongoose from 'mongoose';
import CommunityUser from '../models/CommunityUser.js';
import CommunityQuestion from '../models/CommunityQuestion.js';
import Doctor from '../models/Doctor.js';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { sendWhatsAppTemplate, sendWhatsAppMessage } from '../services/whatsappService.js';
import { sanitizePhone } from '../utils/phoneUtils.js';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';
import { uploadToS3 } from '../utils/uploadToS3.js';
import { getJwtSecret } from '../utils/jwtConfig.js';
import { issueOtpRecord, verifyAndConsumeOtpRecord } from '../utils/otpHelper.js';
import { isSafePublicUrl, validateSafeImageOrPdfBuffer } from '../utils/securityHelpers.js';

const ANON_RATE_LIMIT = new Map();
const ANON_RATE_WINDOW_MS = 3600 * 1000;
const MAX_ANON_RATE_KEYS = 5000;

const pruneAnonRateLimit = (now = Date.now()) => {
  for (const [k, timestamps] of ANON_RATE_LIMIT.entries()) {
    const active = timestamps.filter((ts) => now - ts < ANON_RATE_WINDOW_MS);
    if (active.length === 0) {
      ANON_RATE_LIMIT.delete(k);
    } else if (active.length !== timestamps.length) {
      ANON_RATE_LIMIT.set(k, active);
    }
  }
  while (ANON_RATE_LIMIT.size > MAX_ANON_RATE_KEYS) {
    const oldestKey = ANON_RATE_LIMIT.keys().next().value;
    if (!oldestKey) break;
    ANON_RATE_LIMIT.delete(oldestKey);
  }
};

export const COMMUNITY_CATEGORIES = [
  'General Health',
  'Dentist',
  'Skin & Hair',
  'Child Care',
  "Women's Health",
  'Orthopedics',
  'Heart & BP',
  'ENT',
  'Eye Care',
  'Mental Health',
  'Stomach & Digestion',
  'Ayurveda',
  'Other'
];

const makeSlug = (title) => {
  const base = String(title || 'health-question')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'health-question';
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}-${suffix}`;
};

const signCommunityToken = (communityUser) => {
  return jwt.sign(
    {
      communityUserId: communityUser._id.toString(),
      userType: communityUser.userType,
      type: 'community'
    },
    getJwtSecret(),
    { expiresIn: '30d' }
  );
};

/**
 * Resolves an optional Community user from `x-community-token` or `Authorization` header.
 */
async function resolveCommunityUserFromReq(req) {
  const rawToken =
    req.headers['x-community-token'] ||
    (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.split(' ')[1]
      : null);

  if (!rawToken) return null;
  try {
    const decoded = jwt.verify(rawToken, getJwtSecret());
    if (decoded?.type !== 'community' || !decoded?.communityUserId) return null;
    const cu = await CommunityUser.findById(decoded.communityUserId);
    if (!cu || cu.isBlocked) return null;
    return cu;
  } catch {
    return null;
  }
}

/**
 * Resolves a Verified/Active CMS Doctor from a CMS User JWT (for doctor replies & viewing private photos).
 * Supports matching by email/phone/username AND organizationId fallback for clinic-owner doctors.
 */
async function resolveVerifiedDoctorFromReq(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded?.type === 'community' || !decoded?.id) return null;
    const cmsUser = await User.findById(decoded.id).lean();
    if (!cmsUser) return null;
    if (!['doctor', 'admin', 'orgadmin', 'superadmin'].includes(cmsUser.role)) return null;

    const matchConditions = [];
    if (cmsUser.email) matchConditions.push({ email: cmsUser.email.toLowerCase() });
    if (cmsUser.mobile) matchConditions.push({ phone: cmsUser.mobile });
    if (cmsUser.username) matchConditions.push({ username: cmsUser.username });

    let orgDoctors = [];
    if (cmsUser.organizationId) {
      orgDoctors = await Doctor.find({
        organizationId: cmsUser.organizationId,
        status: { $in: ['Verified', 'Active'] }
      })
        .populate('organizationId', 'name')
        .sort({ name: 1 });
    }

    const requestedDoctorId = req.body?.doctorId || req.query?.doctorId;
    let doctor = null;

    if (requestedDoctorId && orgDoctors.length > 0) {
      doctor = orgDoctors.find(
        (d) => d.doctorId === requestedDoctorId || d._id.toString() === String(requestedDoctorId)
      );
    }

    if (!doctor && matchConditions.length > 0) {
      doctor = await Doctor.findOne({
        status: { $in: ['Verified', 'Active'] },
        $or: matchConditions
      }).populate('organizationId', 'name');
    }

    if (!doctor && orgDoctors.length > 0) {
      doctor = orgDoctors[0];
    }

    if (!doctor) return null;

    const availableDoctors = orgDoctors.length > 0 ? orgDoctors : [doctor];
    return { cmsUser, doctor, availableDoctors };
  } catch {
    return null;
  }
}

function getVoterKey(req, communityUser) {
  if (communityUser) return `cu:${communityUser._id.toString()}`;
  const sid = req.headers['x-anonymous-session'] || req.ip || 'guest';
  return `anon:${crypto.createHash('sha256').update(String(sid)).digest('hex').slice(0, 16)}`;
}

function getViewerDoctorIds(resolved) {
  if (!resolved) return [];
  const docs = resolved.availableDoctors?.length ? resolved.availableDoctors : [resolved.doctor];
  const ids = [];
  for (const d of docs) {
    if (d?._id) ids.push(String(d._id));
    if (d?.doctorId) ids.push(String(d.doctorId));
  }
  return ids;
}

async function formatQuestionForResponse(q, { viewerIsVerifiedDoctor = false, viewerDoctorIds = [], voterKey = '' } = {}) {
  const obj = typeof q.toObject === 'function' ? q.toObject() : { ...q };
  const authorDoc = obj.authorUserId && typeof obj.authorUserId === 'object' ? obj.authorUserId : null;
  const hideAuthor = obj.isAnonymous || !authorDoc || authorDoc.userType === 'anonymous';

  const resolvedAuthorAvatar = !hideAuthor && authorDoc?.avatar
    ? await resolveS3UrlIfNeeded(authorDoc.avatar)
    : '';

  let resolvedAttachment = '';
  let attachmentLocked = false;
  if (obj.attachmentUrl) {
    if (!obj.attachmentDoctorsOnly || viewerIsVerifiedDoctor) {
      resolvedAttachment = await resolveS3UrlIfNeeded(obj.attachmentUrl);
    } else {
      attachmentLocked = true;
    }
  }

  const replies = await Promise.all(
    (obj.replies || []).map(async (r) => ({
      _id: r._id,
      doctorId: r.doctorId,
      doctorName: r.doctorName,
      doctorPhoto: r.doctorPhoto ? await resolveS3UrlIfNeeded(r.doctorPhoto) : '',
      specialization: r.specialization,
      qualification: r.qualification,
      experience: r.experience,
      clinicName: r.clinicName,
      isVerified: Boolean(r.isVerified),
      message: r.message,
      helpfulCount: r.helpfulCount || 0,
      hasVotedHelpful: voterKey ? (r.helpfulVoters || []).includes(voterKey) : false,
      canManage: viewerDoctorIds.length > 0 && (
        viewerDoctorIds.includes(String(r.doctorRef)) ||
        (r.doctorId && viewerDoctorIds.includes(String(r.doctorId)))
      ),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt || null
    }))
  );

  return {
    _id: obj._id,
    slug: obj.slug,
    title: obj.title,
    description: obj.description,
    category: obj.category,
    tags: obj.tags || [],
    patientAge: obj.patientAge || null,
    patientGender: obj.patientGender || '',
    city: obj.city || '',
    attachmentUrl: resolvedAttachment,
    attachmentDoctorsOnly: Boolean(obj.attachmentDoctorsOnly),
    attachmentLocked,
    isAnonymous: Boolean(hideAuthor),
    author: hideAuthor
      ? { name: 'Anonymous Patient', avatar: '', city: obj.city || '', isVerifiedUser: false }
      : {
          name: authorDoc.name || 'Community Member',
          avatar: resolvedAuthorAvatar,
          city: authorDoc.city || obj.city || '',
          isVerifiedUser: authorDoc.userType === 'whatsapp'
        },
    helpfulCount: obj.helpfulCount || 0,
    hasVotedHelpful: voterKey ? (obj.helpfulVoters || []).includes(voterKey) : false,
    viewsCount: obj.viewsCount || 0,
    repliesCount: replies.length,
    replies,
    status: obj.status,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt
  };
}

/**
 * POST /api/community/auth/send-otp
 * Sends a WhatsApp OTP for Community user login/profile creation.
 */
export const sendCommunityOtp = async (req, res) => {
  try {
    const rawPhone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
    if (!/^\d{10}$/.test(rawPhone)) {
      return res.status(400).json({ message: 'Please enter a valid 10-digit WhatsApp mobile number.' });
    }

    if (!process.env.WHATSAPP_TOKEN || !process.env.PHONE_NUMBER_ID) {
      return res.status(503).json({ message: 'WhatsApp OTP service is not configured.' });
    }

    const otp = await issueOtpRecord(rawPhone, 'community');
    const sanitizedPhone = sanitizePhone(rawPhone);
    const otpTemplate = process.env.WHATSAPP_OTP_TEMPLATE || 'registration_otp';
    const otpLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

    try {
      const response = await sendWhatsAppTemplate(sanitizedPhone, otpTemplate, otpLang, [otp], [otp]);
      if (response?.messages?.[0]?.id) {
        return res.json({
          success: true,
          phone: rawPhone,
          message: 'OTP sent to your WhatsApp number.'
        });
      }
      return res.status(500).json({ message: 'Failed to deliver WhatsApp OTP.' });
    } catch (wsErr) {
      console.error('[Community OTP] WhatsApp API error:', wsErr.response?.data || wsErr.message);
      return res.status(500).json({ message: 'Failed to send WhatsApp OTP. Please try again.' });
    }
  } catch (err) {
    console.error('sendCommunityOtp error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/auth/verify-otp
 * Verifies OTP and creates/loads a lightweight CommunityUser profile.
 */
export const verifyCommunityOtp = async (req, res) => {
  try {
    const rawPhone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
    const otp = String(req.body?.otp || '').trim();

    if (!/^\d{10}$/.test(rawPhone) || !otp) {
      return res.status(400).json({ message: 'Valid phone number and OTP are required.' });
    }

    const verification = await verifyAndConsumeOtpRecord(rawPhone, otp, 'community');
    if (!verification.valid) {
      return res.status(400).json({ message: verification.reason || 'Invalid or expired OTP.' });
    }

    let communityUser = await CommunityUser.findOne({ phone: rawPhone });
    let isNewProfile = false;

    if (!communityUser) {
      communityUser = await CommunityUser.create({
        userType: 'whatsapp',
        phone: rawPhone,
        name: '',
        lastActiveAt: new Date()
      });
      isNewProfile = true;
    } else {
      if (communityUser.isBlocked) {
        return res.status(403).json({ message: 'Your community account has been restricted.' });
      }
      communityUser.lastActiveAt = new Date();
      await communityUser.save();
      isNewProfile = !communityUser.name || communityUser.name === 'Anonymous Patient';
    }

    const token = signCommunityToken(communityUser);
    const avatarUrl = communityUser.avatar ? await resolveS3UrlIfNeeded(communityUser.avatar) : '';

    return res.json({
      token,
      isNewProfile,
      user: {
        _id: communityUser._id,
        userType: communityUser.userType,
        phone: communityUser.phone,
        name: communityUser.name,
        avatar: avatarUrl,
        city: communityUser.city,
        age: communityUser.age || ''
      }
    });
  } catch (err) {
    console.error('verifyCommunityOtp error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * GET /api/community/profile
 */
export const getCommunityProfile = async (req, res) => {
  try {
    const cu = await resolveCommunityUserFromReq(req);
    if (!cu) {
      return res.status(401).json({ message: 'Community authentication required.' });
    }
    const avatarUrl = cu.avatar ? await resolveS3UrlIfNeeded(cu.avatar) : '';
    res.json({
      _id: cu._id,
      userType: cu.userType,
      phone: cu.phone,
      name: cu.name,
      avatar: avatarUrl,
      city: cu.city,
      age: cu.age || '',
      questionsCount: cu.questionsCount || 0
    });
  } catch (err) {
    console.error('getCommunityProfile error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * PUT /api/community/profile
 * Minimal profile update: Display Name, Avatar, City, Age.
 */
export const updateCommunityProfile = async (req, res) => {
  try {
    const cu = await resolveCommunityUserFromReq(req);
    if (!cu) {
      return res.status(401).json({ message: 'Community authentication required.' });
    }

    const { name, avatar, city, age } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: 'Display name is required.' });
    }

    cu.name = String(name).trim().slice(0, 60);
    if (typeof avatar === 'string') cu.avatar = avatar.trim();
    if (typeof city === 'string') cu.city = city.trim().slice(0, 60);
    if (age !== undefined && age !== '' && !Number.isNaN(Number(age))) {
      cu.age = Math.max(0, Math.min(120, Number(age)));
    }
    cu.lastActiveAt = new Date();
    await cu.save();

    const resolvedAvatar = cu.avatar ? await resolveS3UrlIfNeeded(cu.avatar) : '';
    res.json({
      _id: cu._id,
      userType: cu.userType,
      phone: cu.phone,
      name: cu.name,
      avatar: resolvedAvatar,
      city: cu.city,
      age: cu.age || '',
      questionsCount: cu.questionsCount || 0
    });
  } catch (err) {
    console.error('updateCommunityProfile error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/upload-image
 * Uploads community avatar or question attachment image to S3.
 */
export const uploadCommunityImage = async (req, res) => {
  try {
    const cu = await resolveCommunityUserFromReq(req);
    const anonSession = String(req.headers?.['x-anonymous-session'] || '').trim();
    const doctorUser = !cu && req.headers?.authorization ? await resolveVerifiedDoctorFromReq(req) : null;
    if (!cu && !doctorUser && anonSession.length < 8) {
      return res.status(401).json({ message: 'Valid community session is required to upload images.' });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Please select an image file.' });
    }

    const magicCheck = validateSafeImageOrPdfBuffer(req.file.buffer, req.file.mimetype);
    if (!magicCheck.valid || magicCheck.detectedMime === 'application/pdf') {
      return res.status(400).json({ message: 'Only valid JPEG, PNG, WebP, or GIF image files are allowed.' });
    }

    const result = await uploadToS3({
      file: req.file,
      folderType: 'community',
      organizationId: 'public-community'
    });

    const url = result.signedUrl || result.fileUrl;
    const rawKeyOrUrl = result.s3Key ? `s3://${result.s3Key}` : url;
    // Store the canonical S3 fileUrl (resolved dynamically on read) while returning viewable URL too
    res.json({
      imageUrl: result.fileUrl || url,
      previewUrl: url,
      key: rawKeyOrUrl
    });
  } catch (err) {
    console.error('uploadCommunityImage error:', err);
    res.status(500).json({ message: 'Failed to upload image. Please try again.' });
  }
};

/**
 * GET /api/community/doctor/status
 * Checks if currently logged-in CMS user is a Verified/Active Doctor eligible to reply.
 */
export const getVerifiedDoctorStatus = async (req, res) => {
  try {
    const [resolved, unansweredCount] = await Promise.all([
      resolveVerifiedDoctorFromReq(req),
      CommunityQuestion.countDocuments({
        status: { $ne: 'hidden' },
        'replies.0': { $exists: false }
      })
    ]);

    if (!resolved) {
      return res.json({
        isVerifiedDoctor: false,
        doctor: null,
        availableDoctors: [],
        unansweredCount,
        myRepliesCount: 0
      });
    }

    const { doctor, availableDoctors } = resolved;
    const docsList = availableDoctors?.length ? availableDoctors : [doctor];
    const refIds = docsList.map(d => d._id).filter(Boolean);
    const strIds = docsList.map(d => d.doctorId).filter(Boolean);
    const myRepliesCount = await CommunityQuestion.countDocuments({
      status: { $ne: 'hidden' },
      $or: [
        ...(refIds.length ? [{ 'replies.doctorRef': { $in: refIds } }] : []),
        ...(strIds.length ? [{ 'replies.doctorId': { $in: strIds } }] : [])
      ]
    });

    const formatDoc = async (d) => ({
      _id: d._id,
      doctorId: d.doctorId,
      name: d.name,
      specialization: d.specialization,
      qualification: d.qualification || '',
      experience: d.experience || 0,
      clinicName: d.clinicName || d.organizationId?.name || 'Verified Clinic',
      photo: d.photo ? await resolveS3UrlIfNeeded(d.photo) : ''
    });

    const [primaryDoc, formattedList] = await Promise.all([
      formatDoc(doctor),
      Promise.all(docsList.map(formatDoc))
    ]);

    return res.json({
      isVerifiedDoctor: true,
      doctor: primaryDoc,
      availableDoctors: formattedList,
      unansweredCount,
      myRepliesCount
    });
  } catch (err) {
    console.error('getVerifiedDoctorStatus error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * GET /api/community/questions
 * Public Q&A feed with filtering, search, sorting, category counts, and top doctors.
 */
export const getCommunityQuestions = async (req, res) => {
  try {
    const { category = 'All', search = '', sort = 'latest', page = 1, limit = 15 } = req.query;
    const verifiedDoc = await resolveVerifiedDoctorFromReq(req);
    const filter = { status: { $ne: 'hidden' } };
    const andConditions = [];

    if (category && category !== 'All') {
      filter.category = category;
    }

    if (sort === 'unanswered') {
      filter['replies.0'] = { $exists: false };
    } else if (sort === 'my-replies') {
      if (!verifiedDoc) {
        return res.json({
          questions: [],
          total: 0,
          page: 1,
          totalPages: 0,
          categories: COMMUNITY_CATEGORIES,
          categoryCounts: {},
          stats: { totalQuestions: 0, verifiedDoctorsCount: 0 },
          topDoctors: []
        });
      }
      const docsList = verifiedDoc.availableDoctors?.length ? verifiedDoc.availableDoctors : [verifiedDoc.doctor];
      const refIds = docsList.map(d => d._id).filter(Boolean);
      const strIds = docsList.map(d => d.doctorId).filter(Boolean);
      andConditions.push({
        $or: [
          ...(refIds.length ? [{ 'replies.doctorRef': { $in: refIds } }] : []),
          ...(strIds.length ? [{ 'replies.doctorId': { $in: strIds } }] : [])
        ]
      });
    }

    if (search && search.trim()) {
      const regex = { $regex: search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      andConditions.push({
        $or: [
          { title: regex },
          { description: regex },
          { category: regex },
          { tags: regex }
        ]
      });
    }

    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    const sortStage = sort === 'helpful'
      ? { helpfulCount: -1, createdAt: -1 }
      : { createdAt: -1 };

    const parsedLimit = Math.min(30, Math.max(1, Number(limit) || 15));
    const parsedPage = Math.max(1, Number(page) || 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const [questions, total, categoryStats, topDoctorsAgg, totalDoctorsCount] = await Promise.all([
      CommunityQuestion.find(filter)
        .populate('authorUserId', 'name avatar city userType')
        .sort(sortStage)
        .skip(skip)
        .limit(parsedLimit),
      CommunityQuestion.countDocuments(filter),
      CommunityQuestion.aggregate([
        { $match: { status: { $ne: 'hidden' } } },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ]),
      CommunityQuestion.aggregate([
        { $match: { status: { $ne: 'hidden' } } },
        { $unwind: '$replies' },
        {
          $group: {
            _id: '$replies.doctorId',
            doctorName: { $first: '$replies.doctorName' },
            specialization: { $first: '$replies.specialization' },
            clinicName: { $first: '$replies.clinicName' },
            doctorPhoto: { $first: '$replies.doctorPhoto' },
            repliesCount: { $sum: 1 },
            helpfulTotal: { $sum: '$replies.helpfulCount' }
          }
        },
        { $sort: { repliesCount: -1, helpfulTotal: -1 } },
        { $limit: 5 }
      ]),
      Doctor.countDocuments({ status: { $in: ['Active', 'Verified'] } })
    ]);

    const communityUser = await resolveCommunityUserFromReq(req);
    const voterKey = getVoterKey(req, communityUser);
    const viewerDoctorIds = getViewerDoctorIds(verifiedDoc);

    const formatted = await Promise.all(
      questions.map((q) =>
        formatQuestionForResponse(q, {
          viewerIsVerifiedDoctor: Boolean(verifiedDoc),
          viewerDoctorIds,
          voterKey
        })
      )
    );

    const topDoctors = await Promise.all(
      topDoctorsAgg.map(async (d) => ({
        ...d,
        doctorPhoto: d.doctorPhoto ? await resolveS3UrlIfNeeded(d.doctorPhoto) : ''
      }))
    );

    res.json({
      questions: formatted,
      total,
      page: parsedPage,
      totalPages: Math.ceil(total / parsedLimit),
      categories: COMMUNITY_CATEGORIES,
      categoryCounts: categoryStats.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      stats: {
        totalQuestions: categoryStats.reduce((sum, item) => sum + item.count, 0),
        verifiedDoctorsCount: totalDoctorsCount
      },
      topDoctors
    });
  } catch (err) {
    console.error('getCommunityQuestions error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * GET /api/community/questions/:slugOrId
 */
export const getSingleCommunityQuestion = async (req, res) => {
  try {
    const { slugOrId } = req.params;
    const isId = mongoose.Types.ObjectId.isValid(slugOrId);
    const query = isId
      ? { _id: slugOrId, status: { $ne: 'hidden' } }
      : { slug: slugOrId, status: { $ne: 'hidden' } };

    const question = await CommunityQuestion.findOneAndUpdate(
      query,
      { $inc: { viewsCount: 1 } },
      { new: true }
    ).populate('authorUserId', 'name avatar city userType');

    if (!question) {
      return res.status(404).json({ message: 'Question not found.' });
    }

    const verifiedDoc = await resolveVerifiedDoctorFromReq(req);
    const communityUser = await resolveCommunityUserFromReq(req);
    const voterKey = getVoterKey(req, communityUser);

    const formatted = await formatQuestionForResponse(question, {
      viewerIsVerifiedDoctor: Boolean(verifiedDoc),
      viewerDoctorIds: getViewerDoctorIds(verifiedDoc),
      voterKey
    });

    res.json(formatted);
  } catch (err) {
    console.error('getSingleCommunityQuestion error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/questions
 * Public endpoint: allows Anonymous guests or WhatsApp-OTP Community users to post a question.
 */
export const createCommunityQuestion = async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      patientAge,
      patientGender,
      city,
      attachmentUrl,
      attachmentDoctorsOnly,
      isAnonymous,
      anonymousSessionId
    } = req.body;

    if (!title || String(title).trim().length < 6) {
      return res.status(400).json({ message: 'Please write a clear question title (at least 6 characters).' });
    }
    if (!description || String(description).trim().length < 10) {
      return res.status(400).json({ message: 'Please describe your symptoms or problem (at least 10 characters).' });
    }

    // Basic spam protection (reject external links)
    const combinedText = `${title} ${description}`;
    if (/https?:\/\/|www\./i.test(combinedText)) {
      return res.status(400).json({ message: 'External links are not allowed in community questions.' });
    }

    let communityUser = await resolveCommunityUserFromReq(req);
    let postAsAnonymous = true;

    if (communityUser) {
      postAsAnonymous = Boolean(isAnonymous);
      communityUser.questionsCount = (communityUser.questionsCount || 0) + 1;
      communityUser.lastActiveAt = new Date();
      if (city && !communityUser.city) communityUser.city = String(city).trim();
      await communityUser.save();
    } else {
      // Rate limit anonymous posting (max 5/hour per session/IP, with periodic map cleanup)
      const anonKey = String(anonymousSessionId || req.ip || 'guest');
      const now = Date.now();
      pruneAnonRateLimit(now);
      const recent = (ANON_RATE_LIMIT.get(anonKey) || []).filter(ts => now - ts < ANON_RATE_WINDOW_MS);
      if (recent.length >= 5) {
        return res.status(429).json({ message: 'Anonymous post limit reached. Please login with WhatsApp OTP or try again later.' });
      }
      recent.push(now);
      ANON_RATE_LIMIT.set(anonKey, recent);

      const sessionHash = crypto
        .createHash('sha256')
        .update(anonKey)
        .digest('hex')
        .slice(0, 20);

      communityUser = await CommunityUser.findOne({ anonymousSessionId: sessionHash });
      if (!communityUser) {
        communityUser = await CommunityUser.create({
          userType: 'anonymous',
          anonymousSessionId: sessionHash,
          name: 'Anonymous Patient',
          city: city ? String(city).trim() : '',
          age: patientAge ? Number(patientAge) : undefined,
          questionsCount: 1,
          lastActiveAt: new Date()
        });
      } else {
        if (communityUser.isBlocked) {
          return res.status(403).json({ message: 'Posting has been restricted.' });
        }
        communityUser.questionsCount = (communityUser.questionsCount || 0) + 1;
        communityUser.lastActiveAt = new Date();
        if (city && !communityUser.city) communityUser.city = String(city).trim();
        await communityUser.save();
      }
      postAsAnonymous = true;
    }

    const safeCategory = COMMUNITY_CATEGORIES.includes(category) ? category : 'General Health';
    const slug = makeSlug(title);

    let cleanAttachmentUrl = '';
    if (typeof attachmentUrl === 'string' && attachmentUrl.trim()) {
      const candidate = attachmentUrl.trim();
      const isTrustedCommunityUpload =
        candidate.startsWith('s3://organizations/public-community/') ||
        (isSafePublicUrl(candidate) && (/amazonaws\.com|\.s3\./i.test(candidate) || candidate.includes('/public-community/')));
      if (!isTrustedCommunityUpload) {
        return res.status(400).json({ message: 'Invalid attachment URL.' });
      }
      cleanAttachmentUrl = candidate;
    }

    const created = await CommunityQuestion.create({
      slug,
      title: String(title).trim(),
      description: String(description).trim(),
      category: safeCategory,
      patientAge: patientAge !== undefined && patientAge !== '' && !Number.isNaN(Number(patientAge))
        ? Math.max(0, Math.min(120, Number(patientAge)))
        : undefined,
      patientGender: ['Male', 'Female', 'Other'].includes(patientGender) ? patientGender : '',
      city: city ? String(city).trim() : (communityUser.city || ''),
      attachmentUrl: cleanAttachmentUrl,
      attachmentDoctorsOnly: attachmentDoctorsOnly !== false,
      authorUserId: communityUser._id,
      isAnonymous: postAsAnonymous
    });

    await created.populate('authorUserId', 'name avatar city userType');
    const voterKey = getVoterKey(req, communityUser);
    const formatted = await formatQuestionForResponse(created, {
      viewerIsVerifiedDoctor: false,
      voterKey
    });

    // Notify matching Verified Doctor organizations via in-app Notification Bell (non-blocking)
    (async () => {
      try {
        const specKeyword = safeCategory === 'Dentist' ? 'dent'
          : safeCategory === 'Skin & Hair' ? 'dermat|skin'
          : safeCategory === 'Child Care' ? 'pediatr|child'
          : safeCategory === "Women's Health" ? 'gyne|obg'
          : safeCategory === 'Orthopedics' ? 'ortho'
          : safeCategory === 'Heart & BP' ? 'cardio'
          : safeCategory === 'ENT' ? 'ent'
          : safeCategory === 'Eye Care' ? 'ophthalm|eye'
          : '';

        const docMatch = {
          status: { $in: ['Verified', 'Active'] },
          organizationId: { $ne: null }
        };
        if (specKeyword) {
          docMatch.$or = [
            { specialization: { $regex: specKeyword, $options: 'i' } },
            { department: { $regex: specKeyword, $options: 'i' } }
          ];
        }

        let orgIds = await Doctor.distinct('organizationId', docMatch);
        if (!orgIds || orgIds.length === 0) {
          orgIds = await Doctor.distinct('organizationId', {
            status: { $in: ['Verified', 'Active'] },
            organizationId: { $ne: null }
          });
        }

        const targetOrgIds = (orgIds || []).slice(0, 25);
        if (targetOrgIds.length > 0) {
          await Notification.insertMany(
            targetOrgIds.map((orgId) => ({
              organizationId: orgId,
              title: 'New Community Question',
              message: `New patient question in ${safeCategory}: "${created.title}"`,
              type: 'info',
              category: 'community_question',
              actorName: 'Oviaan Community'
            }))
          );
        }
      } catch (notifErr) {
        console.warn('[Community Question Notification] Skipped:', notifErr.message);
      }
    })();

    res.status(201).json(formatted);
  } catch (err) {
    console.error('createCommunityQuestion error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/questions/:id/reply
 * Only Verified/Active Doctors in Oviaan CMS can reply.
 */
export const replyToCommunityQuestion = async (req, res) => {
  try {
    const resolved = await resolveVerifiedDoctorFromReq(req);
    if (!resolved) {
      return res.status(403).json({
        message: 'Only Verified Doctors logged into Oviaan can reply to community questions.'
      });
    }

    const { doctor } = resolved;
    const { id } = req.params;
    const message = String(req.body?.message || '').trim();
    if (message.length < 10) {
      return res.status(400).json({ message: 'Reply must be at least 10 characters long.' });
    }

    const question = await CommunityQuestion.findById(id).populate('authorUserId');
    if (!question || question.status === 'hidden') {
      return res.status(404).json({ message: 'Question not found.' });
    }

    let clinicName = doctor.clinicName || doctor.serviceLocation?.practiceName || '';
    if (!clinicName || clinicName === 'Own Clinic' || clinicName === 'External Clinic') {
      if (doctor.organizationId?.name) {
        clinicName = doctor.organizationId.name;
      } else if (doctor.organizationId) {
        const org = await Organization.findById(doctor.organizationId).select('name');
        clinicName = org?.name || 'Verified Clinic';
      }
    }

    question.replies.push({
      doctorRef: doctor._id,
      doctorId: doctor.doctorId,
      doctorName: doctor.name,
      doctorPhoto: doctor.photo || '',
      specialization: doctor.specialization || 'Medical Specialist',
      qualification: doctor.qualification || '',
      experience: doctor.experience || 0,
      clinicName: clinicName || 'Verified Clinic',
      isVerified: true,
      message
    });
    question.status = 'answered';
    await question.save();

    // Non-blocking WhatsApp notification to WhatsApp-verified question author
    const author = question.authorUserId;
    if (
      author &&
      author.userType === 'whatsapp' &&
      author.phone &&
      process.env.WHATSAPP_TOKEN &&
      process.env.PHONE_NUMBER_ID
    ) {
      const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://www.oviaan.com').replace(/\/+$/, '');
      const threadUrl = `${siteUrl}/community/q/${question.slug}`;
      const notifyMsg = `Hello${author.name ? ` ${author.name}` : ''}, Dr. ${doctor.name} (${doctor.specialization}) has replied to your question on Oviaan Community.\n\nRead the answer here: ${threadUrl}`;
      sendWhatsAppMessage(sanitizePhone(author.phone), notifyMsg, { chargeCredit: false }).catch((e) => {
        console.warn('[Community Reply Notification] Skipped:', e.message);
      });
    }

    const formatted = await formatQuestionForResponse(question, {
      viewerIsVerifiedDoctor: true,
      viewerDoctorIds: getViewerDoctorIds(resolved),
      voterKey: `doc:${doctor._id}`
    });

    res.status(201).json(formatted);
  } catch (err) {
    console.error('replyToCommunityQuestion error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * PUT /api/community/questions/:id/replies/:replyId
 * Allows a Verified Doctor to edit their own reply.
 */
export const updateCommunityReply = async (req, res) => {
  try {
    const resolved = await resolveVerifiedDoctorFromReq(req);
    if (!resolved) {
      return res.status(403).json({ message: 'Only Verified Doctors can modify replies.' });
    }

    const message = String(req.body?.message || '').trim();
    if (message.length < 10) {
      return res.status(400).json({ message: 'Reply must be at least 10 characters long.' });
    }

    const question = await CommunityQuestion.findById(req.params.id).populate('authorUserId', 'name avatar city userType');
    if (!question || question.status === 'hidden') {
      return res.status(404).json({ message: 'Question not found.' });
    }

    const reply = question.replies.id(req.params.replyId);
    if (!reply) {
      return res.status(404).json({ message: 'Reply not found.' });
    }

    const viewerDoctorIds = getViewerDoctorIds(resolved);
    const ownsReply =
      viewerDoctorIds.includes(String(reply.doctorRef)) ||
      (reply.doctorId && viewerDoctorIds.includes(String(reply.doctorId)));

    if (!ownsReply) {
      return res.status(403).json({ message: 'You can only edit your own doctor replies.' });
    }

    reply.message = message;
    reply.updatedAt = new Date();
    await question.save();

    const formatted = await formatQuestionForResponse(question, {
      viewerIsVerifiedDoctor: true,
      viewerDoctorIds,
      voterKey: `doc:${resolved.doctor._id}`
    });

    res.json(formatted);
  } catch (err) {
    console.error('updateCommunityReply error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * DELETE /api/community/questions/:id/replies/:replyId
 * Allows a Verified Doctor to delete their own reply.
 */
export const deleteCommunityReply = async (req, res) => {
  try {
    const resolved = await resolveVerifiedDoctorFromReq(req);
    if (!resolved) {
      return res.status(403).json({ message: 'Only Verified Doctors can delete replies.' });
    }

    const question = await CommunityQuestion.findById(req.params.id).populate('authorUserId', 'name avatar city userType');
    if (!question || question.status === 'hidden') {
      return res.status(404).json({ message: 'Question not found.' });
    }

    const reply = question.replies.id(req.params.replyId);
    if (!reply) {
      return res.status(404).json({ message: 'Reply not found.' });
    }

    const viewerDoctorIds = getViewerDoctorIds(resolved);
    const ownsReply =
      viewerDoctorIds.includes(String(reply.doctorRef)) ||
      (reply.doctorId && viewerDoctorIds.includes(String(reply.doctorId)));

    if (!ownsReply) {
      return res.status(403).json({ message: 'You can only delete your own doctor replies.' });
    }

    reply.deleteOne();
    question.status = question.replies.length === 0 ? 'open' : 'answered';
    await question.save();

    const formatted = await formatQuestionForResponse(question, {
      viewerIsVerifiedDoctor: true,
      viewerDoctorIds,
      voterKey: `doc:${resolved.doctor._id}`
    });

    res.json(formatted);
  } catch (err) {
    console.error('deleteCommunityReply error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/questions/:id/ai-draft
 * Generates a structured clinical guidance draft for Verified Doctors.
 */
export const generateAiReplyDraft = async (req, res) => {
  try {
    const resolved = await resolveVerifiedDoctorFromReq(req);
    if (!resolved) {
      return res.status(403).json({ message: 'Only Verified Doctors can use the AI draft assistant.' });
    }

    const { doctor } = resolved;
    const question = await CommunityQuestion.findById(req.params.id);
    if (!question) {
      return res.status(404).json({ message: 'Question not found.' });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const { GoogleGenAI } = await import('@google/genai');
        const ai = new GoogleGenAI({ apiKey: geminiKey });
        const prompt = `You are assisting Dr. ${doctor.name} (${doctor.specialization}) in drafting a helpful, empathetic public response on Oviaan Community.
Patient Question Category: ${question.category}
Title: ${question.title}
Details: ${question.description}
${question.patientAge ? `Age: ${question.patientAge}` : ''} ${question.patientGender ? `Gender: ${question.patientGender}` : ''}

Write a clear, concise, patient-friendly response (120-160 words):
1. Acknowledge the concern empathetically.
2. Share safe, general possible causes & practical self-care precautions.
3. Highlight warning signs when they should seek immediate in-person examination.
4. Invite them to book an in-clinic or video consultation for an accurate diagnosis (do not prescribe specific prescription dosages).`;

        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt
        });
        const draft = response?.text?.trim();
        if (draft) {
          return res.json({ draft });
        }
      } catch (aiErr) {
        console.warn('[Community AI Draft] Gemini fallback:', aiErr.message);
      }
    }

    const fallbackDraft = `Thank you for sharing your concern regarding "${question.title}".

Based on the symptoms described, this can happen due to several common factors related to ${question.category}. Until you are examined in person, keep the area clean/rested, stay well hydrated, and avoid self-medicating with over-the-counter antibiotics or strong painkillers without medical advice.

Please seek prompt in-clinic evaluation if you notice worsening pain, swelling, high fever, or symptoms lasting more than a few days. You are welcome to book an appointment so we can examine you properly and plan the right treatment.`;

    return res.json({ draft: fallbackDraft });
  } catch (err) {
    console.error('generateAiReplyDraft error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/questions/:id/helpful
 */
export const toggleQuestionHelpful = async (req, res) => {
  try {
    const communityUser = await resolveCommunityUserFromReq(req);
    const voterKey = getVoterKey(req, communityUser);
    const question = await CommunityQuestion.findById(req.params.id);
    if (!question || question.status === 'hidden') {
      return res.status(404).json({ message: 'Question not found.' });
    }

    const already = question.helpfulVoters.includes(voterKey);
    if (already) {
      question.helpfulVoters = question.helpfulVoters.filter(v => v !== voterKey);
    } else {
      question.helpfulVoters.push(voterKey);
    }
    question.helpfulCount = question.helpfulVoters.length;
    await question.save();

    res.json({
      helpfulCount: question.helpfulCount,
      hasVotedHelpful: !already
    });
  } catch (err) {
    console.error('toggleQuestionHelpful error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/questions/:id/replies/:replyId/helpful
 */
export const toggleReplyHelpful = async (req, res) => {
  try {
    const communityUser = await resolveCommunityUserFromReq(req);
    const voterKey = getVoterKey(req, communityUser);
    const question = await CommunityQuestion.findById(req.params.id);
    if (!question || question.status === 'hidden') {
      return res.status(404).json({ message: 'Question not found.' });
    }

    const reply = question.replies.id(req.params.replyId);
    if (!reply) {
      return res.status(404).json({ message: 'Reply not found.' });
    }

    const already = reply.helpfulVoters.includes(voterKey);
    if (already) {
      reply.helpfulVoters = reply.helpfulVoters.filter(v => v !== voterKey);
    } else {
      reply.helpfulVoters.push(voterKey);
    }
    reply.helpfulCount = reply.helpfulVoters.length;
    await question.save();

    res.json({
      helpfulCount: reply.helpfulCount,
      hasVotedHelpful: !already
    });
  } catch (err) {
    console.error('toggleReplyHelpful error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * POST /api/community/questions/:id/report
 */
export const reportCommunityQuestion = async (req, res) => {
  try {
    const communityUser = await resolveCommunityUserFromReq(req);
    const voterKey = getVoterKey(req, communityUser);
    const question = await CommunityQuestion.findById(req.params.id);
    if (!question) {
      return res.status(404).json({ message: 'Question not found.' });
    }
    if (!Array.isArray(question.reportedVoters)) {
      question.reportedVoters = [];
    }
    if (question.reportedVoters.includes(voterKey)) {
      return res.json({
        success: true,
        alreadyReported: true,
        message: 'You have already reported this post. Our moderation team is reviewing it.',
      });
    }
    question.reportedVoters.push(voterKey);
    question.reportsCount = question.reportedVoters.length;
    if (question.reportsCount >= 5) {
      question.status = 'hidden';
    }
    await question.save();
    res.json({ success: true, message: 'Thank you. Our moderation team has received your report.' });
  } catch (err) {
    console.error('reportCommunityQuestion error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * GET /api/superadmin/community-users
 * Privacy-first SuperAdmin directory: returns ONLY user details & question count,
 * NEVER question titles, descriptions, or medical content.
 */
export const getSuperAdminCommunityUsers = async (req, res) => {
  try {
    const { type = 'all', search = '' } = req.query;
    const filter = {};
    if (type === 'whatsapp' || type === 'anonymous') {
      filter.userType = type;
    }
    if (search && search.trim()) {
      const regex = { $regex: search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      filter.$or = [{ name: regex }, { phone: regex }, { city: regex }];
    }

    const [users, statsAgg] = await Promise.all([
      CommunityUser.find(filter)
        .select('userType name avatar phone city age questionsCount lastActiveAt isBlocked createdAt')
        .sort({ lastActiveAt: -1 })
        .lean(),
      CommunityUser.aggregate([
        {
          $group: {
            _id: '$userType',
            count: { $sum: 1 },
            totalQuestions: { $sum: '$questionsCount' }
          }
        }
      ])
    ]);

    const resolvedUsers = await Promise.all(
      users.map(async (u) => ({
        _id: u._id,
        userType: u.userType,
        name: u.userType === 'anonymous' ? 'Anonymous Patient' : (u.name || 'WhatsApp User'),
        avatar: u.avatar ? await resolveS3UrlIfNeeded(u.avatar) : '',
        phone: u.phone || '—',
        city: u.city || '—',
        age: u.age ?? null,
        questionsCount: u.questionsCount || 0,
        lastActiveAt: u.lastActiveAt,
        isBlocked: Boolean(u.isBlocked),
        createdAt: u.createdAt
      }))
    );

    const whatsappStats = statsAgg.find(s => s._id === 'whatsapp') || { count: 0, totalQuestions: 0 };
    const anonStats = statsAgg.find(s => s._id === 'anonymous') || { count: 0, totalQuestions: 0 };

    res.json({
      users: resolvedUsers,
      stats: {
        totalUsers: whatsappStats.count + anonStats.count,
        whatsappUsers: whatsappStats.count,
        anonymousUsers: anonStats.count,
        totalQuestionsAsked: whatsappStats.totalQuestions + anonStats.totalQuestions
      }
    });
  } catch (err) {
    console.error('getSuperAdminCommunityUsers error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

/**
 * PATCH /api/superadmin/community-users/:id/block
 */
export const toggleBlockCommunityUser = async (req, res) => {
  try {
    const cu = await CommunityUser.findById(req.params.id).select('isBlocked userType name');
    if (!cu) {
      return res.status(404).json({ message: 'Community user not found.' });
    }
    cu.isBlocked = !cu.isBlocked;
    await cu.save();
    res.json({ _id: cu._id, isBlocked: cu.isBlocked });
  } catch (err) {
    console.error('toggleBlockCommunityUser error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};
