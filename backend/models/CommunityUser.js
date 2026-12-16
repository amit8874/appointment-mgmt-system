import mongoose from 'mongoose';

const communityUserSchema = new mongoose.Schema(
  {
    userType: {
      type: String,
      enum: ['whatsapp', 'anonymous'],
      required: true,
      default: 'anonymous'
    },
    phone: {
      type: String,
      trim: true,
      sparse: true,
      unique: true
    },
    anonymousSessionId: {
      type: String,
      trim: true,
      sparse: true,
      index: true
    },
    name: {
      type: String,
      trim: true,
      default: 'Anonymous Patient'
    },
    avatar: {
      type: String,
      trim: true,
      default: ''
    },
    city: {
      type: String,
      trim: true,
      default: ''
    },
    age: {
      type: Number,
      min: 0,
      max: 120
    },
    questionsCount: {
      type: Number,
      default: 0
    },
    lastActiveAt: {
      type: Date,
      default: Date.now
    },
    isBlocked: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

communityUserSchema.index({ createdAt: -1 });
communityUserSchema.index({ userType: 1, lastActiveAt: -1 });

const CommunityUser = mongoose.model('CommunityUser', communityUserSchema);
export default CommunityUser;
