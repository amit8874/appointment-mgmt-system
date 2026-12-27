import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema({
  organizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: true,
  },
  subscriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subscription',
  },
  planName: {
    type: String,
    required: true,
  },
  amount: {
    type: Number,
    required: true,
  },
  currency: {
    type: String,
    default: 'INR',
  },
  razorpayOrderId: {
    type: String,
    required: true,
  },
  razorpayPaymentId: {
    type: String,
  },
  razorpaySignature: {
    type: String,
  },
  status: {
    type: String,
    enum: ['created', 'paid', 'failed'],
    default: 'created',
  },
  paymentType: {
    type: String,
    enum: ['subscription', 'ai_addon', 'ai_topup', 'whatsapp_credits'],
    default: 'subscription',
  },
  paidAt: {
    type: Date,
  },
  paymentGateway: {
    type: String,
    default: 'razorpay',
  },
  notes: {
    type: mongoose.Schema.Types.Mixed,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
}, {
  timestamps: true,
});

paymentSchema.index({ organizationId: 1 });
paymentSchema.index({ razorpayOrderId: 1 }, { unique: true });

export default mongoose.model('Payment', paymentSchema);
