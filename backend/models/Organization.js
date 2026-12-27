import mongoose from 'mongoose';

const organizationSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Organization name is required'],
    trim: true,
  },
  slug: {
    type: String,
    required: false, // Will be auto-generated if not provided
    unique: true,
    sparse: true,
    lowercase: true,
    trim: true,
    // Used for subdomain: slug.myapp.com
  },
  subdomain: {
    type: String,
    unique: true,
    sparse: true,
    lowercase: true,
    trim: true,
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    trim: true,
    lowercase: true,
  },
  phone: {
    type: String,
    trim: true,
  },
  website: {
    type: String,
    trim: true,
    default: '',
  },
  address: {
    street: String,
    city: String,
    state: String,
    country: String,
    zipCode: String,
  },
  // Brand customization (white label)
  branding: {
    logo: String, // URL to logo
    primaryColor: {
      type: String,
      default: '#3B82F6', // Default blue
    },
    secondaryColor: {
      type: String,
      default: '#1E40AF',
    },
    clinicName: String, // Display name
    footerText: String,
    pharmacyTerms: {
      type: String,
      default: '1. Medicine can be returned only within 7 days with valid bill.\n2. Storage items (Fridge) and Loose Tablets cannot be returned.'
    },
    showPharmacyTerms: {
      type: Boolean,
      default: true
    },
    footerBarcode: {
      type: String,
      default: ''
    },
    footerText: {
      type: String,
      default: ''
    },
    footerSubText: {
      type: String,
      default: ''
    },
  },
  themePreference: {
    colorMode: { type: String, enum: ['light', 'dark', 'system'], default: 'light' },
    presetId: { type: String, trim: true, default: 'oviaan' },
    themeName: { type: String, trim: true, default: 'Oviaan' },
    accentColor: { type: String, trim: true, default: '#5B1DB1' },
    isCustom: { type: Boolean, default: false },
  },
  calendarStatuses: [
    {
      key: { type: String, required: true, trim: true },
      label: { type: String, required: true, trim: true },
      color: { type: String, default: '#1A73E8', trim: true },
      baseStatus: {
        type: String,
        enum: ['pending', 'confirmed', 'cancelled', 'completed', 'in-progress', 'missed', 'arrived', 'waiting', 'with-doctor', 'checkout'],
        default: 'confirmed',
      },
      queueGroup: {
        type: String,
        enum: ['scheduled', 'waiting', 'engaged', 'done'],
        default: 'scheduled',
      },
      isSystem: { type: Boolean, default: false },
      order: { type: Number, default: 0 },
    }
  ],
  // New clinic fields
  clinicType: {
    type: String,
    enum: ['General', 'Dental', 'Eye', 'Skin', 'Pediatric', 'Pet', 'Other'],
    default: 'General',
  },
  specialist: {
    type: String,
  },
  about: {
    type: String,
    default: '',
  },
  clinicImages: {
    type: [String],
    default: [],
  },
  facilities: {
    type: [String],
    default: [],
  },
  enabledModules: {
    dentist: { type: Boolean, default: false },
    dermatologist: { type: Boolean, default: false },
    pediatric: { type: Boolean, default: false },
    gynecology: { type: Boolean, default: false },
    ophthalmology: { type: Boolean, default: false },
    physiotherapy: { type: Boolean, default: false }
  },
  registrationNumber: String,
  gstNumber: String,
  consultationFee: {
    type: Number,
    default: 0,
  },
  doctorCapacity: {
    type: Number,
    default: 0,
  },
  // Clinic settings
  settings: {
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
    },
    currency: {
      type: String,
      default: 'INR',
    },
    dateFormat: {
      type: String,
      default: 'DD/MM/YYYY',
    },
    workingHours: {
      start: { type: String, default: '09:00' },
      end: { type: String, default: '17:00' },
    },
    services: [String], // Available services
    // Disabled by default: only clinic admins can opt in to automatic 8:30 AM patient reminders
    morningAppointmentReminderEnabled: {
      type: Boolean,
      default: false,
    },
  },
  // Organization owner/admin
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  // 1-way Google Calendar integration (managed only by organization owner/admin)
  googleCalendar: {
    connected: { type: Boolean, default: false },
    googleEmail: { type: String, default: '' },
    calendarId: { type: String, default: 'primary' },
    accessToken: { type: String, select: false },
    refreshToken: { type: String, select: false },
    tokenExpiry: { type: Date },
    syncEnabled: { type: Boolean, default: true },
    connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    connectedAt: { type: Date },
    lastSyncedAt: { type: Date },
    lastSyncCount: { type: Number, default: 0 },
    lastSyncError: { type: String, default: '' },
  },
  // Parent organization reference for multi-branch clinics
  parentOrganizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    default: null,
  },
  isBranch: {
    type: Boolean,
    default: false,
  },
  // Status
  status: {
    type: String,
    enum: ['active', 'inactive', 'suspended', 'trial'],
    default: 'trial',
  },
  // Subscription reference
  subscriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subscription',
  },
  // Trial information
  trialStartDate: {
    type: Date,
    default: Date.now,
  },
  trialEndDate: {
    type: Date,
  },
  trialDays: {
    type: Number,
    default: 14,
  },
  isTrialActive: {
    type: Boolean,
    default: true,
  },
  // New fields for 24h Auto-Reset
  planType: {
    type: String,
    enum: ['FREE_TRIAL', 'PAID'],
    default: 'FREE_TRIAL',
  },
  lastDataResetAt: {
    type: Date,
  },
  needsResetNotification: {
    type: Boolean,
    default: false,
  },
  // Metadata
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  // Feature flags
  features: {
    advancedAnalytics: { type: Boolean, default: false },
    customBranding: { type: Boolean, default: false },
    apiAccess: { type: Boolean, default: false },
    smsNotifications: { type: Boolean, default: false },
    emailNotifications: { type: Boolean, default: true },
    allowCustomBillNumbers: { type: Boolean, default: false },
  },
  // WhatsApp Credits System
  whatsappCredits: {
    totalAvailable: {
      type: Number,
      default: 0
    },
    monthlyIncluded: {
      type: Number,
      default: 0
    },
    usedThisMonth: {
      type: Number,
      default: 0
    },
    purchasedCredits: {
      type: Number,
      default: 0
    },
    lastResetAt: {
      type: Date,
      default: Date.now
    }
  },
  whatsappCreditsEnabled: {
    type: Boolean,
    default: true
  },
  // Oviaan Voice AI Add-On & Usage Metering
  oviaanAi: {
    plan: {
      type: String,
      enum: ['none', 'trial', 'ai_basic', 'ai_standard', 'ai_premium'],
      default: 'trial',
    },
    billingCycle: {
      type: String,
      enum: ['monthly', 'yearly'],
      default: 'monthly',
    },
    status: {
      type: String,
      enum: ['active', 'trial', 'expired', 'inactive'],
      default: 'trial',
    },
    totalSecondsAvailable: { type: Number, default: 900 },
    monthlyIncludedSeconds: { type: Number, default: 900 },
    usedSecondsThisMonth: { type: Number, default: 0 },
    purchasedTopupSeconds: { type: Number, default: 0 },
    usedSecondsToday: { type: Number, default: 0 },
    usageDateYMD: { type: String, default: '' },
    activatedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date },
    lastResetAt: { type: Date, default: Date.now },
    provisionedByAdmin: { type: Boolean, default: false },
    isBlockedByAdmin: { type: Boolean, default: false },
    blockedAt: { type: Date },
    paymentId: { type: String },
    orderId: { type: String },
  },
  // Custom Prescription Template
  prescriptionTemplate: {
    enabled: {
      type: Boolean,
      default: false
    },
    footerBarcode: {
      type: String,
      default: ''
    },
    footerText: {
      type: String,
      default: ''
    },
    footerSubText: {
      type: String,
      default: ''
    },
    templateMode: {
      type: String,
      enum: ['manual', 'ai_vision'],
      default: 'manual'
    },
    letterheadPrintMode: {
      type: String,
      enum: ['content_only', 'full_template'],
      default: 'content_only'
    },
    aiHeaderArea: {
      top: { type: Number },
      left: { type: Number },
      right: { type: Number },
      height: { type: Number }
    },
    aiBodyArea: {
      top: { type: Number },
      bottom: { type: Number },
      left: { type: Number },
      right: { type: Number }
    },
    templateUrl: {
      type: String,
      default: ""
    },
    templatePublicId: {
      type: String,
      default: ""
    },
    templateType: {
      type: String,
      enum: ["image", "pdf"],
      default: "image"
    },
    pageSize: {
      type: String,
      enum: ["A4"],
      default: "A4"
    },
    printableArea: {
      top: {
        type: Number,
        default: 55
      },
      left: {
        type: Number,
        default: 12
      },
      right: {
        type: Number,
        default: 12
      },
      bottom: {
        type: Number,
        default: 30
      }
    },
    headerArea: {
      top: { type: Number, default: 45 },
      left: { type: Number, default: 10 },
      right: { type: Number, default: 10 },
      height: { type: Number, default: 25 }
    },
    bodyArea: {
      top: { type: Number, default: 75 },
      bottom: { type: Number, default: 25 },
      left: { type: Number, default: 12 },
      right: { type: Number, default: 12 }
    },
    fontSize: {
      type: Number,
      default: 12
    },
    updatedAt: {
      type: Date
    }
  },
  footerBarcode: {
    type: String,
    default: ''
  },
  footerText: {
    type: String,
    default: ''
  },
  footerSubText: {
    type: String,
    default: ''
  },
  practiceLocations: [
    {
      type: {
        type: String,
        enum: ['physical', 'phone', 'google_meet', 'zoom', 'doxy', 'teams', 'other_video', 'oviaan_video'],
        default: 'physical',
      },
      displayName: {
        type: String,
        required: true,
        trim: true,
      },
      subtitle: {
        type: String,
        default: '',
        trim: true,
      },
      address: {
        type: String,
        default: '',
        trim: true,
      },
      phone: {
        type: String,
        default: '',
        trim: true,
      },
      link: {
        type: String,
        default: '',
        trim: true,
      },
      isDefault: {
        type: Boolean,
        default: false,
      },
      createdAt: {
        type: Date,
        default: Date.now,
      },
    },
  ],
  onboardingProgress: {
    locations: {
      status: { type: String, enum: ['pending', 'completed', 'skipped'], default: 'pending' },
      updatedAt: Date,
    },
    services: {
      status: { type: String, enum: ['pending', 'completed', 'skipped'], default: 'pending' },
      updatedAt: Date,
    },
    team: {
      status: { type: String, enum: ['pending', 'completed', 'skipped'], default: 'pending' },
      updatedAt: Date,
    },
    patients: {
      status: { type: String, enum: ['pending', 'completed', 'skipped'], default: 'pending' },
      updatedAt: Date,
    },
  },
  teamSettings: {
    inviteToken: { type: String, default: '', trim: true },
    inviteLinkActive: { type: Boolean, default: true },
    defaultPermissions: { type: mongoose.Schema.Types.Mixed, default: undefined },
    serviceAccessMode: { type: String, enum: ['all', 'specific'], default: 'all' },
    allowedServices: { type: [String], default: [] },
    invitedEmails: [
      {
        email: { type: String, trim: true, lowercase: true },
        invitedAt: { type: Date, default: Date.now },
        invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      },
    ],
  },
});

// Generate slug from name
organizationSchema.pre('save', async function (next) {
  // Always generate slug if not provided
  if (!this.slug && this.name) {
    this.slug = this.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    
    // Ensure uniqueness
    const OrganizationModel = mongoose.model('Organization');
    const existing = await OrganizationModel.findOne({ slug: this.slug });
    if (existing && existing._id.toString() !== this._id?.toString()) {
      this.slug = `${this.slug}-${Date.now()}`;
    }
  }
  
  // Set subdomain from slug if not provided
  if (!this.subdomain && this.slug) {
    this.subdomain = this.slug;
  }
  
  // Ensure slug is set (required for validation)
  if (!this.slug) {
    return next(new Error('Slug is required. It will be generated from name if not provided.'));
  }
  
  // Automatically enable dentist module if clinicType is Dental or specialist is Dentist
  if (this.clinicType === 'Dental' || this.specialist === 'Dentist') {
    if (!this.enabledModules) {
      this.enabledModules = {};
    }
    this.enabledModules.dentist = true;
  }
  
  this.updatedAt = Date.now();
  next();
});

// Indexes for performance
organizationSchema.index({ slug: 1 });
organizationSchema.index({ subdomain: 1 });
organizationSchema.index({ ownerId: 1 });
organizationSchema.index({ parentOrganizationId: 1 });
organizationSchema.index({ status: 1 });

export default mongoose.model('Organization', organizationSchema);
