import mongoose from 'mongoose';

const consultationVisitSchema = new mongoose.Schema(
  {
    // Multi-tenancy: strictly isolated per organization
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    clinicName: {
      type: String,
      required: [true, 'Clinic name is required'],
      trim: true,
    },
    visitDate: {
      type: String, // YYYY-MM-DD (timezone-safe for calendar & monthly/yearly reporting)
      required: [true, 'Visit date is required'],
      trim: true,
    },
    visitTime: {
      type: String,
      trim: true,
      default: '',
    },
    amountPaid: {
      type: Number,
      default: 0,
      min: [0, 'Amount cannot be negative'],
    },
    paymentStatus: {
      type: String,
      enum: ['Paid', 'Pending'],
      default: 'Paid',
    },
    paymentMode: {
      type: String,
      enum: ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Other'],
      default: 'Cash',
    },
    expenseAmount: {
      type: Number,
      default: 0,
      min: [0, 'Expense amount cannot be negative'],
    },
    status: {
      type: String,
      enum: ['Scheduled', 'Completed', 'Cancelled'],
      default: 'Completed',
    },
    reminderEnabled: {
      type: Boolean,
      default: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

consultationVisitSchema.index({ organizationId: 1, visitDate: 1 });
consultationVisitSchema.index({ organizationId: 1, status: 1, visitDate: 1 });

export default mongoose.model('ConsultationVisit', consultationVisitSchema);
