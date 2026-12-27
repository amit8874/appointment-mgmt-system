import mongoose from 'mongoose';
import User from './User.js';

const patientSchema = new mongoose.Schema({
  // Multi-tenancy: Organization/Tenant ID
  organizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: false, // Optional — patients can register independently without an org
    index: true
  },
  patientId: {
    type: String,
    required: true
  },
  designation: {
    type: String,
    trim: true,
  },
  firstName: {
    type: String,
    required: true,
    trim: true
  },
  lastName: {
    type: String,
    required: false,
    trim: true
  },
  fullName: {
    type: String,
    required: false,
    trim: true
  },
  middleName: {
    type: String,
    trim: true,
    default: ''
  },
  preferredName: {
    type: String,
    trim: true,
    default: ''
  },
  sex: {
    type: String,
    trim: true,
    default: ''
  },
  preferredLanguage: {
    type: String,
    trim: true,
    default: 'English'
  },
  dateFirstSeen: {
    type: String,
    trim: true,
    default: ''
  },
  relationshipStatus: {
    type: String,
    trim: true,
    default: ''
  },
  employmentStatus: {
    type: String,
    trim: true,
    default: ''
  },
  ethnicity: {
    type: String,
    trim: true,
    default: ''
  },
  patientNotes: {
    type: String,
    trim: true,
    default: ''
  },
  alternateEmail: {
    type: String,
    trim: true,
    lowercase: true,
    default: ''
  },
  customPersonalFields: [{
    section: { type: String, trim: true, default: 'about' },
    label: { type: String, trim: true, required: true },
    value: { type: String, trim: true, default: '' }
  }],
  age: {
    type: Number,
    min: [0, 'Age must be positive']
  },
  ageType: {
    type: String,
    enum: ['Year', 'Month', 'Days'],
    default: 'Year'
  },
  gender: {
    type: String,
    enum: ['Male', 'Female', 'Other'],
    default: undefined,
    set: v => v === '' ? undefined : v
  },
  bloodGroup: {
    type: String,
    enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
    default: undefined,
    set: v => v === '' ? undefined : v
  },
  religion: {
    type: String,
    trim: true,
    default: ''
  },
  mobile: {
    type: String,
    required: false,
    trim: true
  },
  alternateMobile: {
    type: String,
    required: false,
    trim: true
  },
  email: {
    type: String,
    trim: true,
    lowercase: true
  },
  address: {
    type: String,
    trim: true
  },
  city: {
    type: String,
    trim: true
  },
  state: {
    type: String,
    trim: true
  },
  zip: {
    type: String,
    trim: true
  },
  emergencyContact: {
    type: String,
    trim: true
  },
  emergencyPhone: {
    type: String,
    trim: true
  },
  pastMedicalHistory: {
    type: String,
    trim: true
  },
  allergies: {
    type: String,
    trim: true
  },
  currentMedications: {
    type: String,
    trim: true,
    default: ''
  },
  assignedDoctor: {
    type: String,
    trim: true,
    default: ''
  },
  assignedDoctorId: {
    type: String,
    trim: true,
    default: ''
  },
  status: {
    type: String,
    enum: ['active', 'dead'],
    default: 'active'
  },
  paymentStatus: {
    type: String,
    enum: ['paid', 'pending', 'cancelled', 'due'],
    default: 'pending'
  },
  vitals: {
    bloodPressure: { type: String, default: '', trim: true },
    heartRate: { type: String, default: '', trim: true },
    temperature: { type: String, default: '', trim: true },
    weight: { type: String, default: '-', trim: true },
    height: { type: String, default: '-', trim: true }
  },
  deathDate: {
    type: Date,
    default: null
  },
  appointmentDate: {
    type: String, // Stored as YYYY-MM-DD
    default: null,
    trim: true
  },
  appointmentTime: {
    type: String,
    default: null,
    trim: true
  },
  lastVisit: {
    type: String, // Stored as YYYY-MM-DD for easy filtering
    default: null
  },
  lastShortId: {
    type: String,
    default: null
  },
  bookingSource: {
    type: String,
    trim: true,
    default: ''
  },
  isOviaanBooked: {
    type: Boolean,
    default: false
  },
  oviaanBookedAt: {
    type: Date,
    default: null
  },
  reports: [{
    filename: String,
    url: String,
    uploadDate: {
      type: Date,
      default: Date.now
    }
  }],
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Add compound index for mobile + organizationId (Not unique to allow family shared numbers)
patientSchema.index({ mobile: 1, organizationId: 1 });

// Ensure patientId is unique within each organization
patientSchema.index({ organizationId: 1, patientId: 1 }, { unique: true });

// Update the updatedAt field on save
patientSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

// Ensure mobile is normalized: remove non-digits, and take last 10 digits
patientSchema.pre('save', function (next) {
  if (this.isModified('mobile') && this.mobile) {
    let normalized = this.mobile.replace(/\D/g, '');
    if (normalized.length > 10) {
      normalized = normalized.slice(-10);
    }
    this.mobile = normalized.trim();
  }
  if (this.isModified('email') && this.email) {
    this.email = this.email.toLowerCase().trim();
  }
  next();
});

// Sync basic info with User record if it exists
patientSchema.post('save', async function (doc) {
  try {
    const User = mongoose.model('User');
    // Only sync if basic info changed
    await User.findOneAndUpdate(
      { mobile: doc.mobile, organizationId: doc.organizationId, role: 'patient' },
      { 
        name: doc.fullName || `${doc.firstName} ${doc.lastName || ''}`.trim(),
        age: doc.age,
        gender: doc.gender 
      }
    );
  } catch (err) {
    console.error('Sync error (Patient -> User):', err);
  }
});

export default mongoose.model('Patient', patientSchema);
