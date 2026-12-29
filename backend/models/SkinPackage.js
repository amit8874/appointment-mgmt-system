import mongoose from 'mongoose';

const sittingHistorySchema = new mongoose.Schema(
  {
    sessionNumber: { type: Number, required: true, min: 1 },
    date: { type: Date, default: Date.now },
    doctorName: { type: String, trim: true, default: '' },
    treatmentArea: { type: String, trim: true, default: '' },
    parametersSummary: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    additionalPayment: { type: Number, default: 0, min: 0 },
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { _id: true, timestamps: true }
);

const skinPackageSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
    },
    doctorName: {
      type: String,
      trim: true,
      default: '',
    },
    packageName: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['Laser', 'Chemical Peel', 'PRP / GFC', 'Facial / Medi-Facial', 'Injectable', 'Hair Restoration', 'General'],
      default: 'General',
    },
    treatmentArea: {
      type: String,
      trim: true,
      default: '',
    },
    totalSessions: {
      type: Number,
      required: true,
      min: 1,
    },
    usedSessions: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingSessions: {
      type: Number,
      default: 1,
      min: 0,
    },
    packagePrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    balanceDue: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentMode: {
      type: String,
      default: 'UPI',
      trim: true,
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['Active', 'Completed', 'Expired', 'Cancelled'],
      default: 'Active',
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    sessions: {
      type: [sittingHistorySchema],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

skinPackageSchema.index({ organizationId: 1, patientId: 1, createdAt: -1 });

export default mongoose.model('SkinPackage', skinPackageSchema);
