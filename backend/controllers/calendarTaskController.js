import CalendarTask from '../models/CalendarTask.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Receptionist from '../models/Receptionist.js';
import {
  syncCalendarTaskToGoogleCalendar,
  deleteGoogleCalendarEvent,
} from '../services/googleCalendarService.js';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';

const last10Digits = (val) => {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
};

const normalizeEmail = (val) => String(val || '').trim().toLowerCase();

const buildUnifiedTeamMembers = async (organizationId) => {
  const [users, doctors, receptionists] = await Promise.all([
    User.find({
      organizationId,
      role: { $in: ['orgadmin', 'admin', 'doctor', 'receptionist'] },
    })
      .select('_id name email mobile role')
      .lean(),
    Doctor.find({ organizationId })
      .select('_id doctorId name email phone specialization status')
      .lean(),
    Receptionist.find({ organizationId })
      .select('_id receptionistId name email phone status')
      .lean(),
  ]);

  const userByEmail = new Map();
  const userByPhone = new Map();
  const userById = new Map();

  users.forEach((u) => {
    const uid = String(u._id);
    userById.set(uid, u);
    const em = normalizeEmail(u.email);
    const ph = last10Digits(u.mobile);
    if (em) userByEmail.set(em, u);
    if (ph) userByPhone.set(ph, u);
  });

  const matchedUserIds = new Set();
  const result = [];

  // 1. Doctors
  doctors.forEach((doc) => {
    if (String(doc.status || '').toLowerCase() === 'inactive') return;
    const em = normalizeEmail(doc.email);
    const ph = last10Digits(doc.phone);
    const linkedUser = (em && userByEmail.get(em)) || (ph && userByPhone.get(ph)) || null;
    if (linkedUser) matchedUserIds.add(String(linkedUser._id));

    const cleanName = String(doc.name || 'Doctor').trim();
    const displayName = /^dr\.?\s/i.test(cleanName) ? cleanName : `Dr. ${cleanName}`;
    result.push({
      memberId: String(linkedUser?._id || doc._id),
      userId: linkedUser ? String(linkedUser._id) : '',
      staffId: String(doc._id),
      codeId: doc.doctorId || '',
      name: displayName,
      role: doc.specialization || 'Doctor',
      roleType: 'doctor',
      email: doc.email || linkedUser?.email || '',
      phone: doc.phone || linkedUser?.mobile || '',
    });
  });

  // 2. Receptionists
  receptionists.forEach((rec) => {
    if (String(rec.status || '').toLowerCase() === 'inactive') return;
    const em = normalizeEmail(rec.email);
    const ph = last10Digits(rec.phone);
    const linkedUser = (em && userByEmail.get(em)) || (ph && userByPhone.get(ph)) || null;
    if (linkedUser) matchedUserIds.add(String(linkedUser._id));

    result.push({
      memberId: String(linkedUser?._id || rec._id),
      userId: linkedUser ? String(linkedUser._id) : '',
      staffId: String(rec._id),
      codeId: rec.receptionistId || '',
      name: String(rec.name || 'Receptionist').trim(),
      role: 'Receptionist',
      roleType: 'receptionist',
      email: rec.email || linkedUser?.email || '',
      phone: rec.phone || linkedUser?.mobile || '',
    });
  });

  // 3. Remaining User accounts (Owner/Admin or staff created via User Management without Doctor/Receptionist profile)
  users.forEach((u) => {
    const uid = String(u._id);
    if (matchedUserIds.has(uid)) return;
    const rawRole = String(u.role || 'admin').toLowerCase();
    const roleLabel =
      rawRole === 'receptionist'
        ? 'Receptionist'
        : rawRole === 'doctor'
        ? 'Doctor'
        : rawRole === 'orgadmin'
        ? 'Owner / Admin'
        : 'Admin';

    result.push({
      memberId: uid,
      userId: uid,
      staffId: uid,
      codeId: '',
      name: String(u.name || roleLabel).trim(),
      role: roleLabel,
      roleType: rawRole === 'orgadmin' ? 'admin' : rawRole,
      email: u.email || '',
      phone: u.mobile || '',
    });
  });

  return result;
};

const resolveCurrentUserStaffIds = async (organizationId, reqUser) => {
  const userIdStr = String(reqUser._id);
  const em = normalizeEmail(reqUser.email);
  const ph = last10Digits(reqUser.mobile);
  const ids = new Set([userIdStr]);

  const orFilters = [];
  if (em) orFilters.push({ email: em });
  if (ph) {
    orFilters.push({ phone: { $regex: `${ph}$` } });
  }

  if (orFilters.length > 0) {
    const [docs, recs] = await Promise.all([
      Doctor.find({ organizationId, $or: orFilters }).select('_id doctorId').lean(),
      Receptionist.find({ organizationId, $or: orFilters }).select('_id receptionistId').lean(),
    ]);
    docs.forEach((d) => {
      if (d._id) ids.add(String(d._id));
      if (d.doctorId) ids.add(String(d.doctorId));
    });
    recs.forEach((r) => {
      if (r._id) ids.add(String(r._id));
      if (r.receptionistId) ids.add(String(r.receptionistId));
    });
  }

  return Array.from(ids);
};

const resolveSelectionPayload = async (organizationId, body = {}) => {
  const allClinicMembers = await buildUnifiedTeamMembers(organizationId);
  const memberById = new Map();
  allClinicMembers.forEach((m) => {
    memberById.set(m.memberId, m);
    if (m.userId) memberById.set(m.userId, m);
    if (m.staffId) memberById.set(m.staffId, m);
    if (m.codeId) memberById.set(m.codeId, m);
  });

  const rawIds = new Set();
  if (body.allTeamSelected) {
    allClinicMembers.forEach((m) => rawIds.add(m.memberId));
  } else {
    if (Array.isArray(body.teamMemberIds)) {
      body.teamMemberIds.forEach((id) => {
        if (id) rawIds.add(String(id).trim());
      });
    }
    if (Array.isArray(body.teamMembers)) {
      body.teamMembers.forEach((tm) => {
        const id = typeof tm === 'string' ? tm : tm?.memberId || tm?.userId || tm?.staffId;
        if (id) rawIds.add(String(id).trim());
      });
    }
    if (rawIds.size === 0 && body.teamMemberId) {
      String(body.teamMemberId)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((id) => rawIds.add(id));
    }
  }

  const resolvedMembers = [];
  const seenKeys = new Set();
  const userIdsSet = new Set();
  const staffIdsSet = new Set();

  rawIds.forEach((id) => {
    const matched = memberById.get(id);
    if (matched) {
      if (seenKeys.has(matched.memberId)) return;
      seenKeys.add(matched.memberId);
      resolvedMembers.push({
        memberId: matched.memberId,
        userId: matched.userId || '',
        staffId: matched.staffId || '',
        name: matched.name,
        role: matched.role,
      });
      if (matched.userId) userIdsSet.add(matched.userId);
      if (matched.staffId) staffIdsSet.add(matched.staffId);
      if (matched.codeId) staffIdsSet.add(matched.codeId);
      staffIdsSet.add(matched.memberId);
    }
  });

  return {
    teamMembers: resolvedMembers,
    assignedUserIds: Array.from(userIdsSet),
    assignedStaffIds: Array.from(staffIdsSet),
    allTeamSelected:
      Boolean(body.allTeamSelected) ||
      (allClinicMembers.length > 0 && resolvedMembers.length >= allClinicMembers.length),
    teamMemberId: resolvedMembers.map((m) => m.memberId).join(','),
    teamMemberName: resolvedMembers.map((m) => m.name).join(', '),
  };
};

const emitTargetedTaskNotifications = async ({
  req,
  organizationId,
  targetUserIds = [],
  task,
  actionType = 'assigned',
}) => {
  const uniqueIds = Array.from(
    new Set(targetUserIds.map((id) => String(id).trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return;

  const actorName = req.user?.name || 'Admin';
  const typeLabelMap = {
    task: 'Task',
    program: 'Program',
    reminder: 'Reminder',
    meeting: 'Meeting',
    out_of_office: 'Out of office',
  };
  const label = typeLabelMap[task.eventType] || 'Task';
  const notifTitle = actionType === 'updated' ? `${label} Updated` : `New ${label} Assigned`;
  const notifMessage = `${task.title || label} on ${task.date} (${task.startTime} – ${task.endTime}) ${
    actionType === 'updated' ? 'updated' : 'assigned'
  } by ${actorName}.`;

  try {
    const docsToInsert = uniqueIds.map((uid) => ({
      organizationId,
      userId: uid,
      title: notifTitle,
      message: notifMessage,
      actorName,
      type: 'info',
      category: 'calendar_task',
      isRead: false,
    }));
    const inserted = await Notification.insertMany(docsToInsert);

    const io = req.app?.get('io');
    if (io) {
      io.to(String(organizationId)).emit('clinic-activity-notification', {
        _id: inserted[0]?._id?.toString() || `task_${task._id}_${Date.now()}`,
        title: notifTitle,
        message: notifMessage,
        category: 'calendar_task',
        type: 'info',
        actorName,
        targetUserIds: uniqueIds,
        taskId: String(task._id),
        createdAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn('[CalendarTask] Targeted notification error:', err.message);
  }
};

export const getClinicTeamMembers = async (req, res) => {
  try {
    const members = await buildUnifiedTeamMembers(req.tenantId);
    res.json(members);
  } catch (error) {
    console.error('[CalendarTask] Team members fetch error:', error);
    res.status(500).json({ message: 'Failed to load team members' });
  }
};

export const getCalendarTasks = async (req, res) => {
  try {
    const userIdStr = String(req.user._id);
    const staffIds = await resolveCurrentUserStaffIds(req.tenantId, req.user);

    const query = {
      organizationId: req.tenantId,
      $or: [
        { createdBy: req.user._id },
        { assignedUserIds: userIdStr },
        ...(staffIds.length > 0
          ? [{ assignedStaffIds: { $in: staffIds } }, { teamMemberId: { $in: staffIds } }]
          : []),
      ],
    };

    if (req.query.date) {
      query.date = String(req.query.date).trim();
    }

    const tasks = await CalendarTask.find(query).sort({ date: 1, startTime: 1, createdAt: -1 }).lean();
    res.json(tasks);
  } catch (error) {
    console.error('[CalendarTask] Fetch error:', error);
    res.status(500).json({ message: 'Failed to load calendar tasks' });
  }
};

export const createCalendarTask = async (req, res) => {
  try {
    const {
      eventType = 'task',
      title,
      date,
      startTime = '16:00',
      endTime = '17:00',
      repeat = 'none',
      description = '',
    } = req.body || {};

    if (!date) {
      return res.status(400).json({ message: 'Date is required' });
    }

    const resolvedSelection = await resolveSelectionPayload(req.tenantId, req.body);

    if (eventType === 'task' && resolvedSelection.teamMembers.length === 0) {
      return res.status(400).json({ message: 'A team member is required' });
    }

    const cleanTitle = String(title || '').trim() || 'Task';
    const task = new CalendarTask({
      organizationId: req.tenantId,
      createdBy: req.user._id,
      eventType,
      title: cleanTitle,
      date: String(date).trim(),
      startTime: String(startTime || '16:00').trim(),
      endTime: String(endTime || '17:00').trim(),
      repeat: ['none', 'daily', 'weekly', 'monthly'].includes(repeat) ? repeat : 'none',
      ...resolvedSelection,
      description: String(description || '').slice(0, 1000),
      status: 'pending',
    });

    const saved = await task.save();
    const googleEventId = await syncCalendarTaskToGoogleCalendar(saved);

    // Notify ONLY selected team members (not unselected staff!)
    await emitTargetedTaskNotifications({
      req,
      organizationId: req.tenantId,
      targetUserIds: resolvedSelection.assignedUserIds,
      task: saved,
      actionType: 'assigned',
    });

    const refreshed = googleEventId
      ? await CalendarTask.findById(saved._id).lean()
      : saved.toObject();

    res.status(201).json(refreshed);
  } catch (error) {
    console.error('[CalendarTask] Create error:', error);
    res.status(500).json({ message: error.message || 'Failed to create task' });
  }
};

export const updateCalendarTask = async (req, res) => {
  try {
    const { id } = req.params;
    const userIdStr = String(req.user._id);
    const staffIds = await resolveCurrentUserStaffIds(req.tenantId, req.user);

    const existing = await CalendarTask.findOne({
      _id: id,
      organizationId: req.tenantId,
      $or: [
        { createdBy: req.user._id },
        { assignedUserIds: userIdStr },
        ...(staffIds.length > 0 ? [{ assignedStaffIds: { $in: staffIds } }] : []),
      ],
    });

    if (!existing) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const prevAssignedUserIds = new Set(existing.assignedUserIds || []);

    const allowedFields = [
      'eventType',
      'title',
      'date',
      'startTime',
      'endTime',
      'repeat',
      'description',
      'status',
    ];

    allowedFields.forEach((field) => {
      if (req.body?.[field] !== undefined) {
        existing[field] = req.body[field];
      }
    });

    const hasTeamUpdate =
      req.body?.allTeamSelected !== undefined ||
      req.body?.teamMemberIds !== undefined ||
      req.body?.teamMembers !== undefined ||
      req.body?.teamMemberId !== undefined;

    let newlyAddedUserIds = [];
    if (hasTeamUpdate) {
      const resolvedSelection = await resolveSelectionPayload(req.tenantId, req.body);
      Object.assign(existing, resolvedSelection);
      newlyAddedUserIds = resolvedSelection.assignedUserIds.filter(
        (uid) => !prevAssignedUserIds.has(uid)
      );
    }

    if (!String(existing.title || '').trim()) {
      existing.title = 'Task';
    }
    if (existing.eventType === 'task' && (!existing.teamMembers || existing.teamMembers.length === 0)) {
      return res.status(400).json({ message: 'A team member is required' });
    }

    const updated = await existing.save();
    await syncCalendarTaskToGoogleCalendar(updated);

    if (newlyAddedUserIds.length > 0) {
      await emitTargetedTaskNotifications({
        req,
        organizationId: req.tenantId,
        targetUserIds: newlyAddedUserIds,
        task: updated,
        actionType: 'assigned',
      });
    }

    const refreshed = await CalendarTask.findById(updated._id).lean();
    res.json(refreshed);
  } catch (error) {
    console.error('[CalendarTask] Update error:', error);
    res.status(500).json({ message: error.message || 'Failed to update task' });
  }
};

export const deleteCalendarTask = async (req, res) => {
  try {
    const { id } = req.params;
    const userIdStr = String(req.user._id);
    const staffIds = await resolveCurrentUserStaffIds(req.tenantId, req.user);

    const existing = await CalendarTask.findOne({
      _id: id,
      organizationId: req.tenantId,
      $or: [
        { createdBy: req.user._id },
        { assignedUserIds: userIdStr },
        ...(staffIds.length > 0 ? [{ assignedStaffIds: { $in: staffIds } }] : []),
      ],
    });

    if (!existing) {
      return res.status(404).json({ message: 'Task not found' });
    }

    await moveToTrash({
      req,
      organizationId: existing.organizationId || req.tenantId,
      category: 'Tasks & Reminders',
      itemType: existing.type || 'Task',
      title: existing.title || 'Task',
      subtitle: formatShortDate(existing.date, [existing.startTime, existing.endTime].filter(Boolean).join(' - ')),
      location: 'Calendar',
      modelName: 'CalendarTask',
      doc: existing,
    });

    if (existing.googleEventId) {
      await deleteGoogleCalendarEvent(
        existing.organizationId,
        existing.googleEventId,
        existing.googleCalendarId
      );
    }

    await CalendarTask.deleteOne({ _id: existing._id });
    res.json({ success: true, id: existing._id });
  } catch (error) {
    console.error('[CalendarTask] Delete error:', error);
    res.status(500).json({ message: 'Failed to delete task' });
  }
};
