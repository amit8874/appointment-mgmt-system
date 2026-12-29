import mongoose from 'mongoose';

const skinChartMarkerSchema = new mongoose.Schema(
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
    view: {
      type: String,
      enum: ['face', 'scalp', 'body'],
      default: 'face',
      required: true,
    },
    zoneId: {
      type: String,
      trim: true,
      default: 'custom',
    },
    zoneLabel: {
      type: String,
      required: true,
      trim: true,
    },
    x: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    y: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    category: {
      type: String,
      enum: ['acne', 'pigmentation', 'scar', 'hair_loss', 'lesion', 'rash', 'injectable', 'laser'],
      default: 'acne',
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    severity: {
      type: String,
      enum: ['Mild', 'Moderate', 'Severe', 'Maintained'],
      default: 'Moderate',
    },
    status: {
      type: String,
      enum: ['Active', 'Improving', 'Resolved'],
      default: 'Active',
      index: true,
    },
    treatmentApplied: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    recordedDate: {
      type: Date,
      default: Date.now,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

skinChartMarkerSchema.index({ organizationId: 1, patientId: 1, view: 1, createdAt: -1 });

export default mongoose.model('SkinChartMarker', skinChartMarkerSchema);
