import mongoose from 'mongoose';

const dayScheduleSchema = new mongoose.Schema(
  {
    isAvailable: { type: Boolean },
    shifts: [
      {
        _id: false,
        start: { type: String },
        end: { type: String },
      },
    ],
  },
  { _id: false }
);

const doctorSchema = new mongoose.Schema({
  // Multi-tenancy: Organization/Tenant ID
  organizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: false,
    default: null,
  },
  doctorId: {
    type: String,
    required: true,
  },
  firstName: {
    type: String,
    required: false,
    trim: true,
  },
  lastName: {
    type: String,
    required: false,
    trim: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  username: {
    type: String,
    trim: true,
  },
  clinicName: {
    type: String,
    trim: true,
  },
  isSuperAdminCreated: {
    type: Boolean,
    default: false,
  },
  specialization: {
    type: String,
    required: true,
    trim: true,
  },
  designation: {
    type: String,
    trim: true,
  },
  email: {
    type: String,
    trim: true,
    lowercase: true,
  },
  phone: {
    type: String,
    trim: true,
  },
  address: {
    type: String,
    trim: true,
  },
  addressInfo: {
    address1: String,
    address2: String,
    country: String,
    city: String,
    state: String,
    pincode: String,
  },
  qualification: {
    type: String,
    trim: true,
  },
  education: [{
    degree: String,
    university: String,
    from: Date,
    to: Date,
  }],
  awards: [{
    name: String,
    from: Date,
  }],
  certifications: [{
    name: String,
    from: Date,
  }],
  workingHours: [
    {
      start: { type: String, default: '09:00' },
      end: { type: String, default: '13:00' },
    },
    {
      start: { type: String, default: '17:00' },
      end: { type: String, default: '21:00' },
    }
  ],
  availability: {
    monday: { type: Boolean, default: true },
    tuesday: { type: Boolean, default: true },
    wednesday: { type: Boolean, default: true },
    thursday: { type: Boolean, default: true },
    friday: { type: Boolean, default: true },
    saturday: { type: Boolean, default: false },
    sunday: { type: Boolean, default: false },
  },
  // Per-weekday custom shifts (optional; falls back to `availability` + `workingHours` when unset)
  weeklySchedule: {
    monday: { type: dayScheduleSchema, default: undefined },
    tuesday: { type: dayScheduleSchema, default: undefined },
    wednesday: { type: dayScheduleSchema, default: undefined },
    thursday: { type: dayScheduleSchema, default: undefined },
    friday: { type: dayScheduleSchema, default: undefined },
    saturday: { type: dayScheduleSchema, default: undefined },
    sunday: { type: dayScheduleSchema, default: undefined },
  },
  slotDuration: {
    type: Number,
    default: 15,
  },
  dob: {
    type: Date,
  },
  gender: {
    type: String,
    enum: ['Male', 'Female', 'Other'],
    default: 'Male',
  },
  bloodGroup: {
    type: String,
    trim: true,
  },
  department: {
    type: String,
    trim: true,
  },
  licenseNumber: {
    type: String,
    trim: true,
  },
  registrationNumber: {
    type: String,
    trim: true,
  },
  registrationCouncil: {
    type: String,
    trim: true,
  },
  registrationYear: {
    type: String,
    trim: true,
  },
  certificateUrl: {
    type: String,
    trim: true,
  },
  idType: {
    type: String,
    enum: ['Aadhar Card', 'PAN Card', 'Driving License', 'Voter Card', 'Other'],
  },
  idNumber: {
    type: String,
    trim: true,
  },
  idDocumentUrl: {
    type: String,
    trim: true,
  },
  experience: {
    type: Number,
    default: 0,
  },
  fee: {
    type: Number,
    default: 0,
  },
  status: {
    type: String,
    enum: ['Active', 'Inactive', 'On Leave', 'Pending', 'Verified', 'Rejected'],
    default: 'Verified',
  },
  serviceLocation: {
    type: {
      type: String,
      enum: ['clinic', 'other'],
      default: 'clinic'
    },
    practiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Practice'
    },
    practiceName: String, // Cache name for easy display
    address: {
      street: String,
      city: String,
      state: String,
      pincode: String
    }
  },
  photo: {
    type: String,
    trim: true,
  },
  doctorStamp: {
    type: String,
    trim: true,
  },
  doctorSignature: {
    type: String,
    trim: true,
  },
  clinicImages: {
    type: [String],
    default: [],
  },
  images: {
    type: [String],
    default: [],
  },
  languages: [String],
  bio: {
    type: String,
    trim: true,
  },
  about: {
    type: String,
    trim: true,
  },
  featured: {
    type: Boolean,
    default: false,
  },
  hideBookAppointment: {
    type: Boolean,
    default: false,
  },
  appointmentInfo: {
    type: String,
    advanceBooking: Boolean,
    duration: Number,
    maxBookings: Number,
    displayOnBooking: Boolean,
  },
  startDate: {
    type: Date,
  },
  lastReviewDate: {
    type: Date,
  },
  emergencyContact: {
    type: String,
    trim: true,
  },
  licenseExpiry: {
    type: Date,
  },
  boardCertified: {
    type: String,
    trim: true,
  },
  npiNumber: {
    type: String,
    trim: true,
  },
  patientsTreatedTotal: {
    type: Number,
    default: 0,
  },
  totalRevenueYTD: {
    type: String,
    trim: true,
  },
  npsScore: {
    type: String,
    trim: true,
  },
  avgConsultationTime: {
    type: String,
    trim: true,
  },
  noShowRate: {
    type: String,
    trim: true,
  },
  activePatientCount: {
    type: Number,
    default: 0,
  },
  appointmentsPerMonth: [{
    month: String,
    count: Number,
  }],
  upcomingAppointments: [{
    id: String,
    time: String,
    reason: String,
    patient: String,
    status: String,
  }],
  completedAppointments: [{
    id: String,
    time: String,
    reason: String,
    patient: String,
    status: String,
  }],
  schedule: [{
    day: String,
    hours: String,
    editable: Boolean,
  }],
  likesPercentage: {
    type: Number,
    default: 0,
  },
  totalStories: {
    type: Number,
    default: 0,
  },
  availabilityOverrides: [
    {
      date: { type: String, required: true }, // Format: YYYY-MM-DD
      isAvailable: { type: Boolean, required: true },
      workingHours: [
        {
          start: { type: String, default: '09:00' },
          end: { type: String, default: '13:00' },
        },
        {
          start: { type: String, default: '17:00' },
          end: { type: String, default: '21:00' },
        }
      ],
    }
  ],
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// Update the updatedAt field before saving
doctorSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Create indexes for better query performance
doctorSchema.index({ organizationId: 1, doctorId: 1 }, { unique: true });
doctorSchema.index({ organizationId: 1, username: 1 }, { unique: true, partialFilterExpression: { username: { $type: "string" } } });
doctorSchema.index({ organizationId: 1 });
doctorSchema.index({ organizationId: 1, specialization: 1 });
doctorSchema.index({ organizationId: 1, status: 1 });

doctorSchema.add({
  clinicalSignature: {
    mode: { type: String, trim: true },
    text: { type: String, trim: true },
    font: { type: String, trim: true },
    dataUrl: { type: String },
    signedByName: { type: String, trim: true },
    updatedAt: { type: Date },
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  customRole: {
    type: String,
    default: 'Doctor',
    trim: true,
  },
  notes: {
    type: String,
    default: '',
    trim: true,
  },
  extraDetails: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  permissions: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
  serviceAccessMode: {
    type: String,
    enum: ['inherit', 'all', 'specific'],
    default: 'inherit',
  },
  allowedServices: {
    type: [String],
    default: [],
  },
});

export default mongoose.model('Doctor', doctorSchema);
