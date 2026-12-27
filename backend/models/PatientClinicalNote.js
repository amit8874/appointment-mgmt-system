import mongoose from 'mongoose';
import { buildNoteSchema } from './noteSchemaBase.js';

const patientClinicalNoteSchema = buildNoteSchema({
  defaultCategory: 'clinical',
  defaultVisibility: 'clinical',
});

const PatientClinicalNote = mongoose.model('PatientClinicalNote', patientClinicalNoteSchema);

export default PatientClinicalNote;
