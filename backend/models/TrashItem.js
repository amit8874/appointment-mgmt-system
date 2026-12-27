import mongoose from 'mongoose';

const trashCompanionSchema = new mongoose.Schema(
  {
    modelName: { type: String, required: true },
    originalId: { type: mongoose.Schema.Types.ObjectId, required: true },
    document: { type: mongoose.Schema.Types.Mixed, required: true },
    isSoftDeleted: { type: Boolean, default: false },
  },
  { _id: false }
);

const trashItemSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: [
        'Patients',
        'Billing & Payments',
        'Appointments',
        'Notes & Documents',
        'Doctors & Staff',
        'Tasks & Reminders',
        'Expenses',
        'Dental & Lab',
        'Pharmacy',
        'Templates & Settings',
      ],
      required: true,
      index: true,
    },
    itemType: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      default: 'Untitled item',
      trim: true,
    },
    subtitle: {
      type: String,
      default: '',
      trim: true,
    },
    clientName: {
      type: String,
      default: '',
      trim: true,
    },
    patientId: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    modelName: {
      type: String,
      required: true,
      trim: true,
    },
    originalId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    document: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    isSoftDeleted: {
      type: Boolean,
      default: false,
    },
    companions: {
      type: [trashCompanionSchema],
      default: [],
    },
    s3KeysToDeleteOnPurge: {
      type: [String],
      default: [],
    },
    deletedBy: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      name: { type: String, default: 'Staff' },
      role: { type: String, default: '' },
    },
    deletedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
  }
);

// MongoDB TTL index: automatically purge trash items 30 days after deletion
trashItemSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
trashItemSchema.index({ organizationId: 1, category: 1, deletedAt: -1 });
trashItemSchema.index({ organizationId: 1, deletedAt: -1 });

export default mongoose.model('TrashItem', trashItemSchema);
