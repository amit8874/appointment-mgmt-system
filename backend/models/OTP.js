import mongoose from 'mongoose';

const otpSchema = new mongoose.Schema({
  phone: {
    type: String,
    required: true,
    trim: true,
  },
  purpose: {
    type: String,
    enum: ['login', 'appointment', 'community', 'review', 'org_register', 'password_reset'],
    default: 'login',
  },
  otp: {
    type: String,
    required: true,
  },
  attempts: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 300, // OTP expires in 5 minutes
  },
});

otpSchema.index({ phone: 1, purpose: 1 });

export default mongoose.model('OTP', otpSchema);
