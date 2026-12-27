import mongoose from 'mongoose';

const cancelledAppointmentSchema = new mongoose.Schema({
  // Multi-tenancy: Organization/Tenant ID
  organizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: true,
  },
  shortId: {
    type: String,
    unique: true,
    sparse: true
  },
  patientId: {
    type: String,
    required: true,
  },

  designation: {
    type: String,
  },
  firstName: {
    type: String,
  },
  lastName: {
    type: String,
  },
  patientName: {
    type: String,
    required: true,
  },
  patientPhone: {
    type: String,
    required: false,
  },
  patientEmail: {
    type: String,
    required: false,
    default: ''
  },
  patientAge: {
    type: Number,
  },
  ageType: {
    type: String,
    enum: ['Year', 'Month', 'Days'],
    default: 'Year'
  },
  rateListType: {
    type: String,
    default: 'Main'
  },
  dispatchMethods: {
    type: [String],
    default: []
  },
  doctorId: {
    type: String,
    required: false,
  },
  doctorName: {
    type: String,
    required: false,
  },
  specialty: {
    type: String,
    required: false,
  },
  date: {
    type: String,
    required: false,
  },
  appointmentDate: {
    type: String,
  },
  time: {
    type: String,
    required: false,
  },
  appointmentTime: {
    type: String,
  },
  reason: {
    type: String,
    trim: true,
  },
  cancellationReason: {
    type: String,
    trim: true,
  },
  symptoms: {
    type: String,
    trim: true,
  },
  notes: {
    type: String,
    trim: true,
  },
  calendarStatusKey: {
    type: String,
    trim: true,
    default: '',
  },
  isStarred: {
    type: Boolean,
    default: false,
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'refunded'],
    default: 'pending',
  },
  paymentMethod: {
    type: String,
    enum: ['Cash', 'Card', 'UPI', 'Bank Transfer', 'Insurance', 'N/A'],
    default: 'N/A'
  },
  amount: {
    type: Number,
    default: 0,
  },
  isRescheduled: {
    type: Boolean,
    default: false,
  },
  bookingSource: {
    type: String,
    trim: true,
    default: '',
  },
  isOviaanBooked: {
    type: Boolean,
    default: false,
  },
  isForSelf: {
    type: Boolean,
    default: true,
  },
  googleEventId: {
    type: String,
    default: null,
  },
  googleCalendarId: {
    type: String,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes for performance
cancelledAppointmentSchema.index({ organizationId: 1 });
cancelledAppointmentSchema.index({ organizationId: 1, date: 1 });
cancelledAppointmentSchema.index({ organizationId: 1, appointmentDate: 1 });

// Update the updatedAt field before saving
cancelledAppointmentSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

export default mongoose.model('CancelledAppointment', cancelledAppointmentSchema);
