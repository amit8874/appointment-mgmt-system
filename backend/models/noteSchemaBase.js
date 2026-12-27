import mongoose from 'mongoose';

/**
 * Shared note schema builder for both Clinical Notes (PatientClinicalNote)
 * and Simple Patient / Appointment Notes (PatientNote), keeping the collections
 * separate while sharing all rich-note capabilities (attachments, signatures, history, trash).
 */
export const buildNoteSchema = ({
  defaultCategory = 'clinical',
  defaultVisibility = 'clinical',
} = {}) => {
  const schema = new mongoose.Schema(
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
        required: false,
        index: true,
      },
      patientName: {
        type: String,
        trim: true,
      },
      patientPhone: {
        type: String,
        trim: true,
      },
      doctorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Doctor',
      },
      doctorName: {
        type: String,
        trim: true,
      },
      appointmentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Appointment',
      },
      appointmentDate: {
        type: String,
        trim: true,
      },
      appointmentTime: {
        type: String,
        trim: true,
      },
      noteCategory: {
        type: String,
        enum: ['clinical', 'patient'],
        default: defaultCategory,
        index: true,
      },
      noteSource: {
        type: String,
        trim: true,
        default: '',
      },
      noteType: {
        type: String,
        enum: ['general', 'diagnosis', 'treatment', 'follow_up', 'observation', 'complaint', 'internal', 'appointment'],
        default: 'general',
        required: true,
      },
      title: {
        type: String,
        trim: true,
      },
      note: {
        type: String,
        default: '',
      },
      contentHtml: {
        type: String,
        default: '',
      },
      status: {
        type: String,
        enum: ['draft', 'signed'],
        default: 'draft',
        index: true,
      },
      signedAt: {
        type: Date,
      },
      signedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      signedByName: {
        type: String,
        trim: true,
      },
      signatureSnapshot: {
        mode: { type: String, trim: true }, // 'type' | 'draw' | 'upload'
        text: { type: String, trim: true },
        font: { type: String, trim: true },
        dataUrl: { type: String },
        signedByName: { type: String, trim: true },
        signedAt: { type: Date },
      },
      noteDateTime: {
        type: Date,
        default: Date.now,
      },
      editorRole: {
        type: String,
        trim: true,
        default: 'Editor',
      },
      medicalCodes: [
        {
          code: { type: String, trim: true },
          description: { type: String, trim: true },
          system: { type: String, trim: true, default: 'ICD-10' },
          addedAt: { type: Date, default: Date.now },
        },
      ],
      attachments: [
        {
          name: { type: String, trim: true },
          url: { type: String, trim: true },
          mimeType: { type: String, trim: true },
          size: { type: Number },
          uploadedAt: { type: Date, default: Date.now },
        },
      ],
      versionHistory: [
        {
          title: { type: String, trim: true },
          note: { type: String },
          contentHtml: { type: String },
          status: { type: String },
          savedByName: { type: String, trim: true },
          savedAt: { type: Date, default: Date.now },
          action: { type: String, trim: true },
        },
      ],
      privateNote: {
        type: String,
        trim: true,
      },
      visibility: {
        type: String,
        enum: ['clinical', 'internal', 'both'],
        default: defaultVisibility,
      },
      followUpRequired: {
        type: Boolean,
        default: false,
      },
      followUpDate: {
        type: Date,
      },
      priority: {
        type: String,
        enum: ['low', 'medium', 'high', 'urgent'],
        default: 'medium',
      },
      tags: [
        {
          type: String,
          trim: true,
        },
      ],
      createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: false,
      },
      createdByRole: {
        type: String,
        required: false,
        default: 'doctor',
      },
      isDeleted: {
        type: Boolean,
        default: false,
        index: true,
      },
    },
    {
      timestamps: true,
    }
  );

  schema.index({ organizationId: 1, patientId: 1 });
  schema.index({ organizationId: 1, patientId: 1, createdAt: -1 });
  schema.index({ organizationId: 1, doctorId: 1 });
  schema.index({ organizationId: 1, createdAt: -1 });
  schema.index({ organizationId: 1, noteCategory: 1, createdAt: -1 });

  return schema;
};
