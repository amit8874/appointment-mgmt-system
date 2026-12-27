import mongoose from 'mongoose';

const teamMemberRefSchema = new mongoose.Schema(
  {
    memberId: { type: String, trim: true, required: true },
    userId: { type: String, trim: true, default: '' },
    staffId: { type: String, trim: true, default: '' },
    name: { type: String, trim: true, default: '' },
    role: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const calendarTaskSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: ['task', 'program', 'reminder', 'meeting', 'out_of_office'],
      default: 'task',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      default: 'Task',
      maxlength: 200,
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
      trim: true,
    },
    startTime: {
      type: String, // HH:mm (24h) or "04:00 PM"
      required: true,
      trim: true,
      default: '16:00',
    },
    endTime: {
      type: String, // HH:mm (24h) or "05:00 PM"
      required: true,
      trim: true,
      default: '17:00',
    },
    repeat: {
      type: String,
      enum: ['none', 'daily', 'weekly', 'monthly'],
      default: 'none',
    },
    // Multi-select team members (doctors, receptionists, admins)
    teamMembers: {
      type: [teamMemberRefSchema],
      default: [],
    },
    assignedUserIds: {
      type: [String],
      default: [],
      index: true,
    },
    assignedStaffIds: {
      type: [String],
      default: [],
      index: true,
    },
    allTeamSelected: {
      type: Boolean,
      default: false,
    },
    // Summary/compatibility strings
    teamMemberId: {
      type: String,
      trim: true,
      default: '',
    },
    teamMemberName: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ['pending', 'completed'],
      default: 'pending',
    },
    googleEventId: {
      type: String,
      default: null,
    },
    googleCalendarId: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

calendarTaskSchema.index({ organizationId: 1, date: 1 });
calendarTaskSchema.index({ organizationId: 1, createdBy: 1, date: 1 });

const CalendarTask = mongoose.model('CalendarTask', calendarTaskSchema);
export default CalendarTask;
