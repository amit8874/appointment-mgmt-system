import mongoose from 'mongoose';

const blogSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    quote: {
      type: String,
      default: '',
      trim: true,
      maxlength: 600,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    authorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    authorRole: {
      type: String,
      default: 'Dental & Clinic Practitioner',
      trim: true,
      maxlength: 120,
    },
    category: {
      type: String,
      default: 'Doctor Story',
      trim: true,
      maxlength: 80,
    },
    readMoreLabel: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    image: {
      type: String,
      default: '',
      trim: true,
    },
    showInGetStarted: {
      type: Boolean,
      default: true,
    },
    isPublished: {
      type: Boolean,
      default: true,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

blogSchema.index({ isPublished: 1, publishedAt: -1 });
blogSchema.index({ isPublished: 1, showInGetStarted: 1, publishedAt: -1 });

export default mongoose.model('Blog', blogSchema);
