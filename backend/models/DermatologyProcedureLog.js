import mongoose from 'mongoose';

const dermatologyProcedureLogSchema = new mongoose.Schema(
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
    procedureType: {
      type: String,
      enum: ['Laser', 'Chemical Peel', 'Injectable', 'PRP / GFC', 'Microneedling', 'Minor Surgery'],
      default: 'Laser',
      required: true,
    },
    procedureName: {
      type: String,
      required: true,
      trim: true,
    },
    treatmentArea: {
      type: String,
      trim: true,
      default: '',
    },
    procedureDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    // Structured parameters depending on procedureType (fluence, spotSize, peel%, batchNo, units, etc.)
    parameters: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    anesthesia: {
      type: String,
      trim: true,
      default: '',
    },
    immediateReaction: {
      type: String,
      trim: true,
      default: '',
    },
    postCareAdvice: {
      type: String,
      trim: true,
      default: '',
    },
    nextSittingDate: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

dermatologyProcedureLogSchema.index({ organizationId: 1, patientId: 1, procedureDate: -1 });

export default mongoose.model('DermatologyProcedureLog', dermatologyProcedureLogSchema);
