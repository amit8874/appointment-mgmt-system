import mongoose from 'mongoose';

const contactMessageSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, default: '' },
    subject: { type: String, required: true },
    organization: { type: String, default: '' },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    clinicPlan: { type: String, default: '' },
    submittedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    submittedByRole: { type: String, default: '' },
    requestType: {
      type: String,
      enum: ['setup_call', 'team_chat', 'contact'],
      default: 'contact',
    },
    source: {
      type: String,
      enum: ['get_started', 'public_contact', 'app'],
      default: 'public_contact',
    },
    preferredDate: { type: String, default: '' },
    preferredSlot: { type: String, default: '' },
    message: { type: String, required: true },
    superAdminNotes: { type: String, default: '' },
    repliedMessage: { type: String, default: '' },
    repliedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['new', 'read', 'scheduled', 'replied', 'resolved'],
      default: 'new',
    },
  },
  { timestamps: true }
);

const ContactMessage = mongoose.model('ContactMessage', contactMessageSchema);
export default ContactMessage;
