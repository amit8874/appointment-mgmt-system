import mongoose from 'mongoose';

const communityReplySchema = new mongoose.Schema(
  {
    doctorRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true
    },
    doctorId: {
      type: String,
      trim: true
    },
    doctorName: {
      type: String,
      required: true,
      trim: true
    },
    doctorPhoto: {
      type: String,
      trim: true,
      default: ''
    },
    specialization: {
      type: String,
      trim: true,
      default: 'Medical Specialist'
    },
    qualification: {
      type: String,
      trim: true,
      default: ''
    },
    experience: {
      type: Number,
      default: 0
    },
    clinicName: {
      type: String,
      trim: true,
      default: ''
    },
    isVerified: {
      type: Boolean,
      default: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    helpfulCount: {
      type: Number,
      default: 0
    },
    helpfulVoters: {
      type: [String],
      default: []
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const communityQuestionSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 220
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'General Health'
    },
    tags: {
      type: [String],
      default: []
    },
    patientAge: {
      type: Number,
      min: 0,
      max: 120
    },
    patientGender: {
      type: String,
      enum: ['', 'Male', 'Female', 'Other'],
      default: ''
    },
    city: {
      type: String,
      trim: true,
      default: ''
    },
    attachmentUrl: {
      type: String,
      trim: true,
      default: ''
    },
    attachmentDoctorsOnly: {
      type: Boolean,
      default: true
    },
    authorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommunityUser',
      required: true
    },
    isAnonymous: {
      type: Boolean,
      default: true
    },
    helpfulCount: {
      type: Number,
      default: 0
    },
    helpfulVoters: {
      type: [String],
      default: []
    },
    viewsCount: {
      type: Number,
      default: 0
    },
    replies: {
      type: [communityReplySchema],
      default: []
    },
    status: {
      type: String,
      enum: ['open', 'answered', 'hidden'],
      default: 'open'
    },
    reportsCount: {
      type: Number,
      default: 0
    },
    reportedVoters: {
      type: [String],
      default: []
    }
  },
  {
    timestamps: true
  }
);

communityQuestionSchema.index({ category: 1, createdAt: -1 });
communityQuestionSchema.index({ status: 1, createdAt: -1 });
communityQuestionSchema.index({ title: 'text', description: 'text', category: 'text' });

const CommunityQuestion = mongoose.model('CommunityQuestion', communityQuestionSchema);
export default CommunityQuestion;
