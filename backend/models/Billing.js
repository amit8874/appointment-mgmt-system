import mongoose from 'mongoose';

const billingSchema = new mongoose.Schema({
  // Multi-tenancy: Organization/Tenant ID
  organizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: true,
  },
  invoiceNumber: {
    type: String,
    sparse: true
  },
  receiptNumber: {
    type: String,
    sparse: true
  },
  billType: {
    type: String,
    enum: ['General', 'Pharmacy', 'Lab', 'Dental', 'DoctorVisit'],
    default: 'General'
  },
  billId: {
    type: String,
    required: true
  },
  patientId: {
    type: String,
    required: false // Optional for fast retail sales
  },
  patientName: {
    type: String,
    default: 'Walk-in Patient'
  },
  patientPhone: {
    type: String,
    default: ''
  },
  patientAddress: {
    type: String,
    default: ''
  },
  age: {
    type: String,
    default: ''
  },
  gender: {
    type: String,
    default: ''
  },
  doctorId: {
    type: String,
    default: ''
  },
  doctorName: {
    type: String,
    default: ''
  },
  amount: {
    type: Number,
    required: true
  },
  subtotal: {
    type: Number,
    default: 0
  },
  taxAmount: {
    type: Number,
    default: 0
  },
  discount: {
    type: Number,
    default: 0
  },
  // Pharmacy/Detailed Billing Fields
  grossAmount: {
    type: Number,
    default: 0
  },
  discountAmount: {
    type: Number,
    default: 0
  },
  taxableAmount: {
    type: Number,
    default: 0
  },
  grandTotal: {
    type: Number,
    default: 0
  },
  netAmount: {
    type: Number,
    default: 0
  },
  paidAmount: {
    type: Number,
    default: 0
  },
  dueAmount: {
    type: Number,
    default: 0
  },
  status: {
    type: String,
    enum: ['Paid', 'Pending', 'Due', 'Partial', 'Refunded', 'Cancelled', 'Dead'],
    default: 'Pending'
  },
  paymentMethod: {
    type: String,
    enum: ['Cash', 'Card', 'UPI', 'Bank Transfer', 'Insurance', 'Multiple', 'Split', 'Other', 'N/A'],
    default: 'N/A'
  },
  transactionId: {
    type: String,
    default: null
  },
  date: {
    type: Date,
    default: Date.now
  },
  appointmentId: {
    type: String,
    default: null
  },
  appointmentDate: {
    type: String,
    default: null
  },
  appointmentTime: {
    type: String,
    default: null
  },
  templateId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InvoiceTemplate',
    default: null
  },
  items: [{
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    description: String,
    qty: { type: Number, default: 1 },
    unitPrice: Number,
    cost: Number,
    tax: { type: Number, default: 0 },
    subtotal: Number,
    batchNo: String,
    expiryDate: String,
    mrp: Number,
    discountPercentage: Number,
    gstPercentage: Number,
    // Dental procedure-specific fields
    procedureName: String,
    toothNumber: String,
    price: Number,
    discount: { type: Number, default: 0 },
    total: Number,
    paymentMode: { type: String, default: 'Cash' },
    paymentMethod: { type: String, default: 'Cash' },
    status: { type: String, default: 'Paid' },
    paidAmount: { type: Number, default: 0 },
    dueAmount: { type: Number, default: 0 }
  }],
  // Visiting Doctor Billing Fields
  visitingDoctorDetails: {
    doctorName: { type: String, default: '' },
    doctorSpecialty: { type: String, default: '' },
    doctorPhone: { type: String, default: '' },
    procedureName: { type: String, default: '' },
    procedures: [{
      name: { type: String, default: '' },
      amount: { type: Number, default: 0 }
    }],
    doctorFee: { type: Number, default: 0 },
    paidToDoctor: { type: Number, default: 0 },
    doctorDue: { type: Number, default: 0 },
    doctorPayoutStatus: { type: String, enum: ['Paid', 'Pending', 'Partially Paid'], default: 'Paid' },
    doctorPaymentMode: { type: String, default: 'Cash' },
    clinicShare: { type: Number, default: 0 },
    expenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'OtherExpense' }
  },
  notes: String,
  storageProvider: { type: String, default: 'local' }, // 'local', 'cloudinary', 'aws_s3'
  invoiceS3Bucket: { type: String },
  invoiceS3Key: { type: String },
  invoiceUrl: { type: String },
  invoiceFileName: { type: String },
  invoiceMimeType: { type: String },
  installments: [{
    date: { type: Date, default: Date.now },
    amount: { type: Number, required: true },
    paymentMethod: { type: String, enum: ['Cash', 'Card', 'UPI', 'Bank Transfer', 'Insurance', 'Multiple', 'Split', 'Other', 'N/A'], required: true },
    transactionId: { type: String, default: '' },
    receiptNumber: { type: String, default: '' },
    procedureName: { type: String, default: '' },
    notes: { type: String, default: '' }
  }]
}, {
  timestamps: true
});

// Auto recalculate paidAmount, dueAmount, and status on save when installments are present
billingSchema.pre('save', function (next) {
  if (this.status === 'Cancelled' || this.status === 'Dead' || this.status === 'Refunded') {
    return next();
  }
  if (this.installments && this.installments.length > 0) {
    const r = (num) => Math.round((Number(num || 0) + Number.EPSILON) * 100) / 100;
    const totalAmount = r(this.amount || this.grandTotal || 0);
    this.paidAmount = r(this.installments.reduce((sum, inst) => sum + (Number(inst.amount) || 0), 0));
    this.dueAmount = r(Math.max(0, totalAmount - this.paidAmount));
    
    if (this.dueAmount === 0 && (totalAmount > 0 || this.paidAmount > 0)) {
      this.status = 'Paid';
    } else if (this.paidAmount > 0) {
      this.status = 'Due';
    } else {
      this.status = 'Pending';
    }
  }
  next();
});

// Indexes for performance
billingSchema.index({ organizationId: 1, billId: 1 }, { unique: true });
billingSchema.index({ organizationId: 1, invoiceNumber: 1 });
billingSchema.index({ organizationId: 1 });
billingSchema.index({ organizationId: 1, patientId: 1 });

export default mongoose.model('Billing', billingSchema);

