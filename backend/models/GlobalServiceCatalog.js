import mongoose from 'mongoose';

const globalServiceCatalogSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  normalizedName: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    unique: true,
  },
  defaultCost: {
    type: Number,
    default: 0,
    min: 0,
  },
  category: {
    type: String,
    default: 'General',
    trim: true,
  },
  // Audit-only reference to the organization that first introduced this service;
  // never returned in cross-organization catalog responses.
  createdByOrganizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: false,
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true,
  },
}, { timestamps: true });

globalServiceCatalogSchema.index({ isActive: 1, name: 1 });

const GlobalServiceCatalog = mongoose.model('GlobalServiceCatalog', globalServiceCatalogSchema);

export default GlobalServiceCatalog;
