import mongoose from 'mongoose';
import { buildNoteSchema } from './noteSchemaBase.js';

const patientNoteSchema = buildNoteSchema({
  defaultCategory: 'patient',
  defaultVisibility: 'both',
});

const PatientNote = mongoose.model('PatientNote', patientNoteSchema);

export default PatientNote;
