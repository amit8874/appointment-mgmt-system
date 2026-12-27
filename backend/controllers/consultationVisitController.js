import ConsultationVisit from '../models/ConsultationVisit.js';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';
import { getIstDateYMD, addDaysToIstYMD } from '../utils/dateUtils.js';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const getLocalTodayStr = () => getIstDateYMD();

const addDaysToDateStr = (dateStr, days) => addDaysToIstYMD(days, dateStr);

const summarizeVisits = (visits) => {
  let totalVisits = 0;
  let scheduledVisits = 0;
  let completedVisits = 0;
  let cancelledVisits = 0;
  let totalPaid = 0;
  let totalPending = 0;
  let totalExpense = 0;

  for (const v of visits) {
    totalVisits += 1;
    if (v.status === 'Scheduled') scheduledVisits += 1;
    else if (v.status === 'Completed') completedVisits += 1;
    else if (v.status === 'Cancelled') {
      cancelledVisits += 1;
      continue;
    }

    const amt = Number(v.amountPaid || 0);
    const exp = Number(v.expenseAmount || 0);

    if (v.paymentStatus === 'Paid') {
      totalPaid += amt;
    } else {
      totalPending += amt;
    }
    totalExpense += exp;
  }

  return {
    totalVisits,
    scheduledVisits,
    completedVisits,
    cancelledVisits,
    totalPaid,
    totalPending,
    totalExpense,
    netAmount: totalPaid - totalExpense,
  };
};

// GET /api/consultation-visits
export const getConsultationVisits = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { year, month, status, paymentStatus, search, date } = req.query;

    const query = { organizationId };

    if (date) {
      query.visitDate = date;
    } else if (year && month) {
      const prefix = `${year}-${String(month).padStart(2, '0')}`;
      query.visitDate = { $regex: `^${prefix}` };
    } else if (year) {
      query.visitDate = { $regex: `^${year}-` };
    }

    if (status && status !== 'All') {
      query.status = status;
    }
    if (paymentStatus && paymentStatus !== 'All') {
      query.paymentStatus = paymentStatus;
    }
    if (search && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { clinicName: { $regex: escaped, $options: 'i' } },
        { notes: { $regex: escaped, $options: 'i' } },
      ];
    }

    const visits = await ConsultationVisit.find(query)
      .sort({ visitDate: -1, visitTime: -1, createdAt: -1 })
      .lean();

    res.json({ success: true, visits });
  } catch (error) {
    console.error('[ConsultationVisit] Error fetching visits:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/consultation-visits/dashboard
export const getConsultationDashboard = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const now = new Date();
    const year = parseInt(req.query.year, 10) || now.getFullYear();
    const month = parseInt(req.query.month, 10) || now.getMonth() + 1;
    const scope = req.query.scope === 'year' ? 'year' : 'month';

    const yearPrefix = `${year}-`;
    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

    const yearVisits = await ConsultationVisit.find({
      organizationId,
      visitDate: { $regex: `^${yearPrefix}` },
    })
      .sort({ visitDate: 1 })
      .lean();

    const monthVisits = yearVisits.filter((v) => v.visitDate?.startsWith(monthPrefix));

    const monthlySummary = summarizeVisits(monthVisits);
    const yearlySummary = summarizeVisits(yearVisits);

    const monthlyBreakdown = MONTH_NAMES.map((label, idx) => {
      const mStr = `${year}-${String(idx + 1).padStart(2, '0')}`;
      const bucket = yearVisits.filter((v) => v.visitDate?.startsWith(mStr));
      const summary = summarizeVisits(bucket);
      return {
        month: label,
        monthNum: idx + 1,
        visits: summary.totalVisits - summary.cancelledVisits,
        paid: summary.totalPaid,
        pending: summary.totalPending,
        expense: summary.totalExpense,
        net: summary.netAmount,
      };
    });

    const clinicSource = scope === 'year' ? yearVisits : monthVisits;
    const clinicMap = new Map();
    for (const v of clinicSource) {
      if (v.status === 'Cancelled') continue;
      const key = (v.clinicName || 'Unknown Clinic').trim();
      if (!clinicMap.has(key)) {
        clinicMap.set(key, {
          clinicName: key,
          visits: 0,
          paid: 0,
          pending: 0,
          expense: 0,
          net: 0,
        });
      }
      const entry = clinicMap.get(key);
      entry.visits += 1;
      const amt = Number(v.amountPaid || 0);
      const exp = Number(v.expenseAmount || 0);
      if (v.paymentStatus === 'Paid') entry.paid += amt;
      else entry.pending += amt;
      entry.expense += exp;
      entry.net = entry.paid - entry.expense;
    }

    const clinicBreakdown = Array.from(clinicMap.values()).sort((a, b) => b.paid - a.paid);

    res.json({
      success: true,
      year,
      month,
      monthly: monthlySummary,
      yearly: yearlySummary,
      monthlyBreakdown,
      clinicBreakdown,
    });
  } catch (error) {
    console.error('[ConsultationVisit] Error loading dashboard:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/consultation-visits/reminders
export const getConsultationReminders = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const todayStr = /^\d{4}-\d{2}-\d{2}$/.test(req.query.clientDate || '')
      ? req.query.clientDate
      : getLocalTodayStr();
    const weekAheadStr = addDaysToDateStr(todayStr, 7);

    const [scheduledVisits, pendingPayments] = await Promise.all([
      ConsultationVisit.find({
        organizationId,
        status: 'Scheduled',
        reminderEnabled: true,
        visitDate: { $gte: todayStr, $lte: weekAheadStr },
      })
        .sort({ visitDate: 1, visitTime: 1 })
        .lean(),
      ConsultationVisit.find({
        organizationId,
        status: { $ne: 'Cancelled' },
        paymentStatus: 'Pending',
        amountPaid: { $gt: 0 },
      })
        .sort({ visitDate: -1 })
        .limit(10)
        .lean(),
    ]);

    const todayReminders = scheduledVisits.filter((v) => v.visitDate === todayStr);
    const upcomingReminders = scheduledVisits.filter((v) => v.visitDate > todayStr);

    res.json({
      success: true,
      todayDate: todayStr,
      todayReminders,
      upcomingReminders,
      pendingPayments,
    });
  } catch (error) {
    console.error('[ConsultationVisit] Error fetching reminders:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/consultation-visits
export const createConsultationVisit = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const {
      clinicName,
      visitDate,
      visitTime = '',
      amountPaid = 0,
      paymentStatus = 'Paid',
      paymentMode = 'Cash',
      expenseAmount = 0,
      status = 'Completed',
      reminderEnabled = true,
      notes = '',
    } = req.body;

    if (!clinicName || !clinicName.trim()) {
      return res.status(400).json({ success: false, message: 'Clinic name is required' });
    }
    if (!visitDate || !/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
      return res.status(400).json({ success: false, message: 'Valid visit date (YYYY-MM-DD) is required' });
    }

    const visit = await ConsultationVisit.create({
      organizationId,
      clinicName: clinicName.trim(),
      visitDate,
      visitTime: String(visitTime || '').trim(),
      amountPaid: Math.max(0, Number(amountPaid) || 0),
      paymentStatus: paymentStatus === 'Pending' ? 'Pending' : 'Paid',
      paymentMode: paymentMode || 'Cash',
      expenseAmount: Math.max(0, Number(expenseAmount) || 0),
      status: ['Scheduled', 'Completed', 'Cancelled'].includes(status) ? status : 'Completed',
      reminderEnabled: Boolean(reminderEnabled),
      notes: String(notes || '').trim(),
      createdBy: req.user?._id || req.user?.id,
    });

    res.status(201).json({ success: true, visit });
  } catch (error) {
    console.error('[ConsultationVisit] Error creating visit:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// PUT /api/consultation-visits/:id
export const updateConsultationVisit = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { id } = req.params;

    const updates = {};
    const {
      clinicName,
      visitDate,
      visitTime,
      amountPaid,
      paymentStatus,
      paymentMode,
      expenseAmount,
      status,
      reminderEnabled,
      notes,
    } = req.body;

    if (clinicName !== undefined) {
      if (!String(clinicName).trim()) {
        return res.status(400).json({ success: false, message: 'Clinic name cannot be empty' });
      }
      updates.clinicName = String(clinicName).trim();
    }
    if (visitDate !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
        return res.status(400).json({ success: false, message: 'Valid visit date (YYYY-MM-DD) is required' });
      }
      updates.visitDate = visitDate;
    }
    if (visitTime !== undefined) updates.visitTime = String(visitTime || '').trim();
    if (amountPaid !== undefined) updates.amountPaid = Math.max(0, Number(amountPaid) || 0);
    if (paymentStatus !== undefined) updates.paymentStatus = paymentStatus === 'Pending' ? 'Pending' : 'Paid';
    if (paymentMode !== undefined) updates.paymentMode = paymentMode;
    if (expenseAmount !== undefined) updates.expenseAmount = Math.max(0, Number(expenseAmount) || 0);
    if (status !== undefined && ['Scheduled', 'Completed', 'Cancelled'].includes(status)) updates.status = status;
    if (reminderEnabled !== undefined) updates.reminderEnabled = Boolean(reminderEnabled);
    if (notes !== undefined) updates.notes = String(notes || '').trim();

    const visit = await ConsultationVisit.findOneAndUpdate(
      { _id: id, organizationId },
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!visit) {
      return res.status(404).json({ success: false, message: 'Consultation visit not found' });
    }

    res.json({ success: true, visit });
  } catch (error) {
    console.error('[ConsultationVisit] Error updating visit:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// PATCH /api/consultation-visits/:id/status
export const patchConsultationVisitStatus = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { id } = req.params;
    const { status, paymentStatus } = req.body;

    const updates = {};
    if (status && ['Scheduled', 'Completed', 'Cancelled'].includes(status)) {
      updates.status = status;
    }
    if (paymentStatus && ['Paid', 'Pending'].includes(paymentStatus)) {
      updates.paymentStatus = paymentStatus;
    }

    const visit = await ConsultationVisit.findOneAndUpdate(
      { _id: id, organizationId },
      { $set: updates },
      { new: true }
    );

    if (!visit) {
      return res.status(404).json({ success: false, message: 'Consultation visit not found' });
    }

    res.json({ success: true, visit });
  } catch (error) {
    console.error('[ConsultationVisit] Error patching status:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// DELETE /api/consultation-visits/:id
export const deleteConsultationVisit = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { id } = req.params;

    const deleted = await ConsultationVisit.findOneAndDelete({ _id: id, organizationId });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Consultation visit not found' });
    }

    await moveToTrash({
      req,
      organizationId: deleted.organizationId || organizationId,
      category: 'Expenses',
      itemType: 'Consultation Visit',
      title: deleted.doctorName ? `Dr. ${deleted.doctorName}` : 'Consultation Visit',
      subtitle: [deleted.visitDate ? formatShortDate(deleted.visitDate) : '', deleted.fee ? `₹${deleted.fee}` : ''].filter(Boolean).join(' • '),
      clientName: deleted.patientName || '',
      location: 'Consultation Visits',
      modelName: 'ConsultationVisit',
      doc: deleted,
    });

    res.json({ success: true, message: 'Consultation visit deleted successfully' });
  } catch (error) {
    console.error('[ConsultationVisit] Error deleting visit:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
