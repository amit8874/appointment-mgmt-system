import mongoose from 'mongoose';
import Patient from '../models/PaitentEditProfile.js';
import Appointment from '../models/Appointment.js';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import CancelledAppointment from '../models/CancelledAppointment.js';
import Billing from '../models/Billing.js';
import Counter from '../models/Counter.js';
import Doctor from '../models/Doctor.js';
import Medicine from '../models/Medicine.js';
import MedicalRecord from '../models/MedicalRecord.js';
import Notification from '../models/Notification.js';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import PatientClinicalNote from '../models/PatientClinicalNote.js';
import PatientNote from '../models/PatientNote.js';
import { CLINICAL_ONLY_FILTER, appendAndCondition } from '../utils/noteFilters.js';
import DentalEquipmentExpense from '../models/DentalEquipmentExpense.js';
import DentalConsumerProductExpense from '../models/DentalConsumerProductExpense.js';
import DentalLabExpense from '../models/DentalLabExpense.js';
import OtherExpense from '../models/OtherExpense.js';
import FollowUpReminder from '../models/FollowUpReminder.js';
import DentalTreatment from '../models/DentalTreatment.js';
import DentalLabCase from '../models/DentalLabCase.js';
import MedicineBatch from '../models/MedicineBatch.js';
import { generatePatientId } from '../utils/idGenerator.js';
import { sanitizePatientNames, formatPatientFullName } from '../utils/nameUtils.js';
import { formatDateDDMMYYYY, getIstDateYMD } from '../utils/dateUtils.js';
import { calculateInvoiceTotals } from '../utils/billingCalculations.js';
import { sendWhatsAppTemplate } from './whatsappService.js';
import { sanitizePhone } from '../utils/phoneUtils.js';
import { emitClinicActivityNotification } from '../utils/clinicActivityNotifier.js';
import { checkToolPermissionForTier } from './oviaanPlanService.js';
import { resolveDoctorScheduleForDate } from '../utils/doctorScheduleHelper.js';

/**
 * Gemini Live API Function Declarations for "Hey Oviaan" Voice Assistant.
 * Read tools execute immediately; write tools follow prepare_* -> confirm_*.
 */
export const oviaanToolDeclarations = [
  {
    name: 'search_patients',
    description:
      'Search patients in the clinic by name, phone number, or patient ID. Always call this before reading records or creating a bill/prescription/note if the patient is not yet selected.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Patient name, 10-digit phone number, or patient ID (e.g., "Rahul", "9876543210", "20261101").',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'select_active_patient',
    description:
      'Set a specific patient as the active patient for follow-up questions and actions.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientId: {
          type: 'STRING',
          description: 'Patient ID (e.g., "20261101") or MongoDB _id.',
        },
      },
      required: ['patientId'],
    },
  },
  {
    name: 'get_today_appointments',
    description:
      "Fetch today's clinic appointments and queue status. Optionally filter by status.",
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        status: {
          type: 'STRING',
          description: 'Optional status filter: pending, confirmed, arrived, waiting, with-doctor, completed, cancelled.',
        },
      },
    },
  },
  {
    name: 'get_patient_billing_summary',
    description:
      'Read billing history, total billed, total paid, pending/due amount, payment modes, and installment dates for the active or named patient (or for a specific date across the clinic). Use this whenever the doctor asks how much payment is pending, what was paid, or wants to review bills.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Patient name, ID, or phone (optional if active patient is already set, or omit to query clinic bills on a date).',
        },
        date: {
          type: 'STRING',
          description: 'Optional date filter in YYYY-MM-DD format.',
        },
        status: {
          type: 'STRING',
          description: 'Optional status filter: Paid, Pending, Due, Partial.',
        },
      },
    },
  },
  {
    name: 'get_patient_prescriptions',
    description:
      'Read past digital prescriptions (medicines, dosages, duration, diagnosis, complaints, advice, tests) for the active or named patient. Use this when the doctor asks what they prescribed on the last appointment or earlier.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Patient name, ID, or phone (optional if active patient is already set).',
        },
        limit: {
          type: 'NUMBER',
          description: 'Number of recent prescriptions to return (default 5).',
        },
      },
    },
  },
  {
    name: 'get_patient_notes',
    description:
      'Read clinical/appointment notes for the active or named patient, OR all clinic notes made on a specific date (YYYY-MM-DD). Use this when the doctor asks what notes were written on a date or for a patient.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Optional patient name, ID, or phone.',
        },
        date: {
          type: 'STRING',
          description: 'Optional date filter in YYYY-MM-DD format (e.g., today, yesterday, or specific date).',
        },
        limit: {
          type: 'NUMBER',
          description: 'Maximum notes to return (default 10).',
        },
      },
    },
  },
  {
    name: 'search_doctors',
    description: 'List or search active doctors in the clinic along with their consultation fee and specialization.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Optional doctor name or specialization to filter by.',
        },
      },
    },
  },
  {
    name: 'get_available_slots',
    description:
      'Fetch available appointment time slots for a doctor on a given date (YYYY-MM-DD). Always call this when scheduling an appointment so you can offer real available slots to the doctor.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        doctorName: {
          type: 'STRING',
          description: 'Doctor name (optional; defaults to logged-in or primary clinic doctor).',
        },
        date: {
          type: 'STRING',
          description: 'Appointment date in YYYY-MM-DD format (optional; defaults to today IST).',
        },
      },
    },
  },
  {
    name: 'search_medicines',
    description:
      'Search clinic and master medicines database to verify exact medicine names and strengths before adding to a prescription.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Medicine name or generic name (e.g., "Paracetamol", "Amoxicillin").',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'prepare_patient_registration',
    description:
      'Prepare a complete New Patient & Appointment registration draft matching the New Appointment screen (patient info, doctor & fee, appointment date, time slot, payment mode / free visit, doctor notes, and WhatsApp notification toggles). Updates the live HUD & form and asks the doctor for confirmation.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        firstName: { type: 'STRING', description: 'Patient first name (required).' },
        lastName: { type: 'STRING', description: 'Patient last name.' },
        age: { type: 'NUMBER', description: 'Patient age as a number.' },
        ageType: { type: 'STRING', description: 'Year, Month, or Days. Default Year.' },
        gender: { type: 'STRING', description: 'Male, Female, or Other.' },
        phone: { type: 'STRING', description: '10-digit mobile number.' },
        department: { type: 'STRING', description: 'Department / specialization if specified.' },
        doctorName: { type: 'STRING', description: 'Assigned doctor name.' },
        appointmentDate: {
          type: 'STRING',
          description: 'Appointment date in YYYY-MM-DD format. Default to today IST if not specified.',
        },
        appointmentTime: {
          type: 'STRING',
          description: 'Time slot string (e.g. "10:30 AM - 10:45 AM" or "10:30 AM" or "15:00").',
        },
        symptoms: { type: 'STRING', description: 'Chief complaints or symptoms if mentioned.' },
        notes: { type: 'STRING', description: "Doctor's appointment note to save to Notes Page." },
        noteTitle: { type: 'STRING', description: 'Title for the appointment note (default "Appointment Note").' },
        notePriority: { type: 'STRING', description: 'low, medium, high, or urgent.' },
        noteType: { type: 'STRING', description: 'appointment, general, diagnosis, treatment, follow_up, observation.' },
        paymentMode: {
          type: 'STRING',
          description: 'Payment mode: Pending (default if unpaid/not paid yet), Cash, UPI, or Card.',
        },
        skipBilling: {
          type: 'BOOLEAN',
          description: 'True for "No Billing (Free Visit)". Default false.',
        },
        consultationFee: {
          type: 'NUMBER',
          description: 'Optional override for consultation fee in INR; otherwise uses doctor.fee automatically.',
        },
        sendWhatsApp: {
          type: 'BOOLEAN',
          description: 'True if doctor wants to send WhatsApp confirmation message to the patient.',
        },
        sendWhatsAppToDoctor: {
          type: 'BOOLEAN',
          description: 'True if doctor wants a WhatsApp alert sent to the doctor.',
        },
        bloodGroup: { type: 'STRING', description: 'A+, A-, B+, B-, AB+, AB-, O+, or O-.' },
        allergies: { type: 'STRING', description: 'Known allergies if any.' },
        pastMedicalHistory: { type: 'STRING', description: 'Past medical history if mentioned.' },
        email: { type: 'STRING', description: 'Patient email if provided.' },
        address: { type: 'STRING', description: 'Patient address if provided.' },
      },
      required: ['firstName'],
    },
  },
  {
    name: 'confirm_patient_registration',
    description:
      'Commit and save the pending patient registration & appointment draft ONLY AFTER the doctor explicitly confirms.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'prepare_clinical_note',
    description:
      'Prepare a clinical note draft for the active or named patient. Displays on screen for doctor confirmation before saving.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Patient name, ID, or phone if not already the active patient.',
        },
        title: { type: 'STRING', description: 'Short title (e.g., "Consultation Note", "Follow-up").' },
        note: { type: 'STRING', description: 'Full clinical note text dictated by the doctor.' },
        noteType: {
          type: 'STRING',
          description: 'One of: general, diagnosis, treatment, follow_up, observation, complaint, internal.',
        },
        priority: { type: 'STRING', description: 'low, medium, high, or urgent.' },
        noteDate: {
          type: 'STRING',
          description: 'Optional date in YYYY-MM-DD format (defaults to today IST).',
        },
      },
      required: ['note'],
    },
  },
  {
    name: 'confirm_clinical_note',
    description:
      'Save the pending clinical note draft to the database ONLY AFTER the doctor has explicitly confirmed.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'prepare_prescription',
    description:
      'Prepare a digital prescription draft (complaints, diagnosis, medications, advice, tests) for the active or named patient. Updates the screen preview and waits for doctor confirmation.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Patient name, ID, or phone if not already the active patient.',
        },
        complaints: {
          type: 'ARRAY',
          description: 'Chief complaints.',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              duration: { type: 'STRING' },
            },
            required: ['name'],
          },
        },
        diagnosis: {
          type: 'ARRAY',
          description: 'Clinical diagnoses.',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
            },
            required: ['name'],
          },
        },
        medications: {
          type: 'ARRAY',
          description: 'Prescribed medicines.',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING', description: 'Medicine name and strength.' },
              dose: { type: 'STRING', description: 'e.g. "1 Tab", "5 ml".' },
              frequency: { type: 'STRING', description: 'e.g. "Twice Daily (BD)", "Thrice Daily (TDS)", "Daily", "SOS".' },
              when: { type: 'STRING', description: 'e.g. "After Food", "Before Food", "At Night".' },
              duration: { type: 'STRING', description: 'Number or duration string e.g. "5".' },
              durationUnit: { type: 'STRING', description: 'Days, Weeks, or Months.' },
              notes: { type: 'STRING', description: 'Extra instructions.' },
            },
            required: ['name'],
          },
        },
        testsRequested: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Lab tests or investigations requested.',
        },
        advice: { type: 'STRING', description: 'General patient advice and follow-up instructions.' },
      },
    },
  },
  {
    name: 'confirm_prescription',
    description:
      'Save the pending digital prescription draft to the patient medical records ONLY AFTER the doctor explicitly confirms.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'prepare_bill',
    description:
      'Prepare a new patient bill/invoice draft for today OR any previous/custom date, supporting full payment, partial payment (paidAmount vs pending due), or multi-date split installments (which date, how much paid, and payment mode). Shows draft on screen and asks for confirmation.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Patient name, ID, or phone if not already the active patient.',
        },
        billDate: {
          type: 'STRING',
          description: 'Date of the bill in YYYY-MM-DD format (supports previous dates or today IST).',
        },
        items: {
          type: 'ARRAY',
          description: 'Billable line items (consultation, procedures, tests, etc.).',
          items: {
            type: 'OBJECT',
            properties: {
              description: { type: 'STRING', description: 'Service or item name.' },
              qty: { type: 'NUMBER', description: 'Quantity, default 1.' },
              price: { type: 'NUMBER', description: 'Unit price in INR.' },
            },
            required: ['description', 'price'],
          },
        },
        discount: { type: 'NUMBER', description: 'Flat discount amount in INR (default 0).' },
        paidAmount: {
          type: 'NUMBER',
          description: 'Total amount paid so far in INR (for partial or full payment).',
        },
        paymentDate: {
          type: 'STRING',
          description: 'Date payment was received in YYYY-MM-DD (defaults to billDate).',
        },
        paymentMethod: {
          type: 'STRING',
          description: 'Cash, UPI, Card, Bank Transfer, Insurance, or N/A.',
        },
        isPaid: {
          type: 'BOOLEAN',
          description: 'True if fully paid, false if pending/unpaid (ignored if paidAmount or installments are given).',
        },
        installments: {
          type: 'ARRAY',
          description: 'Optional list of dated payment installments (use when payments were made on specific dates or via multiple modes).',
          items: {
            type: 'OBJECT',
            properties: {
              date: { type: 'STRING', description: 'Payment date in YYYY-MM-DD.' },
              amount: { type: 'NUMBER', description: 'Amount paid on that date in INR.' },
              paymentMethod: { type: 'STRING', description: 'Cash, UPI, Card, Bank Transfer, Insurance.' },
              notes: { type: 'STRING', description: 'Optional note for this payment.' },
            },
            required: ['amount', 'paymentMethod'],
          },
        },
        notes: { type: 'STRING', description: 'Optional billing remarks.' },
      },
      required: ['items'],
    },
  },
  {
    name: 'confirm_create_bill',
    description:
      'Create and save the pending bill in the database ONLY AFTER the doctor explicitly confirms.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'prepare_update_bill',
    description:
      'Prepare an update to an existing bill (by billId, or patient + targetDate, or patient latest bill): change bill date, edit items/discount, add a dated payment installment (date, amount, payment mode), update paid/pending amount, or change payment mode/status. Shows preview and asks doctor to confirm.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        billId: {
          type: 'STRING',
          description: 'Bill ID like "BIL000012" if known.',
        },
        patientQuery: {
          type: 'STRING',
          description: 'Patient name, ID, or phone if not already the active patient.',
        },
        targetDate: {
          type: 'STRING',
          description: 'Date of the existing bill to modify (YYYY-MM-DD).',
        },
        newDate: {
          type: 'STRING',
          description: 'New bill date (YYYY-MM-DD) if changing the date.',
        },
        items: {
          type: 'ARRAY',
          description: 'Replacement bill items if changing charges.',
          items: {
            type: 'OBJECT',
            properties: {
              description: { type: 'STRING' },
              qty: { type: 'NUMBER' },
              price: { type: 'NUMBER' },
            },
            required: ['description', 'price'],
          },
        },
        discount: { type: 'NUMBER', description: 'Updated flat discount in INR.' },
        addPayment: {
          type: 'OBJECT',
          description: 'Record an additional payment on a specific date with a specific payment mode.',
          properties: {
            date: { type: 'STRING', description: 'Payment date YYYY-MM-DD.' },
            amount: { type: 'NUMBER', description: 'Amount paid in INR.' },
            paymentMethod: { type: 'STRING', description: 'Cash, UPI, Card, Bank Transfer, Insurance.' },
            notes: { type: 'STRING' },
          },
          required: ['amount', 'paymentMethod'],
        },
        paidAmount: {
          type: 'NUMBER',
          description: 'Set explicit total paid amount in INR (if replacing rather than adding installment).',
        },
        paymentMethod: {
          type: 'STRING',
          description: 'Updated payment mode: Cash, UPI, Card, Bank Transfer, Insurance, or N/A.',
        },
        status: {
          type: 'STRING',
          description: 'Optional explicit status: Paid, Pending, Due.',
        },
        notes: { type: 'STRING', description: 'Updated billing notes.' },
      },
    },
  },
  {
    name: 'confirm_update_bill',
    description:
      'Commit the pending bill update to the database ONLY AFTER the doctor explicitly confirms.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'get_expenses_summary',
    description:
      'Read clinic expenses summary, category shares, unpaid vendor dues, and top/recent expense entries across Dental Equipment, Consumable Products, Lab Expenses, and More Expenses (Expense Dashboard).',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        expenseType: {
          type: 'STRING',
          description: 'Filter by type: all, equipment, consumer_products, lab, or other (default all).',
        },
        period: {
          type: 'STRING',
          description: 'Time period: today, yesterday, this_week, this_month, last_month, or all (default all).',
        },
        date: {
          type: 'STRING',
          description: 'Optional single date filter in YYYY-MM-DD format.',
        },
        startDate: {
          type: 'STRING',
          description: 'Optional custom start date YYYY-MM-DD.',
        },
        endDate: {
          type: 'STRING',
          description: 'Optional custom end date YYYY-MM-DD.',
        },
        limit: {
          type: 'NUMBER',
          description: 'Number of recent entries to return (default 12).',
        },
      },
    },
  },
  {
    name: 'prepare_expense',
    description:
      'Prepare a clinic expense draft for one of the 4 expense sections: equipment (Dental Equipment), consumer_products (Consumable Products), lab (Dental Lab Expenses), or other (More Expenses like rent, electricity, salary, cleaning, stationery). Updates the live HUD card and asks the doctor to confirm before saving.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        expenseType: {
          type: 'STRING',
          description: 'Must be one of: equipment, consumer_products, lab, other.',
        },
        name: {
          type: 'STRING',
          description: 'Equipment name, consumable product name, dental lab name (for lab expenses), or expense title (for more expenses).',
        },
        category: {
          type: 'STRING',
          description: 'Category for More Expenses (e.g., Clinic Rent, Electricity / Utilities, Staff Salary / Bonus, Clinic Cleaning / Maintenance, Office Supplies / Stationery, Marketing / Advertising, Software / IT Subscription, Doctor Visit / Fee, Other) or Consumable Product category.',
        },
        date: {
          type: 'STRING',
          description: 'Purchase date (or sentDate for lab expenses) in YYYY-MM-DD format. Defaults to today IST.',
        },
        quantity: {
          type: 'NUMBER',
          description: 'Quantity (default 1).',
        },
        unitPrice: {
          type: 'NUMBER',
          description: 'Unit price (or lab charges per unit) in INR.',
        },
        totalAmount: {
          type: 'NUMBER',
          description: 'Total amount in INR if doctor only gave total without unitPrice.',
        },
        gstAmount: {
          type: 'NUMBER',
          description: 'Optional GST amount in INR (default 0).',
        },
        vendor: {
          type: 'STRING',
          description: 'Vendor or supplier name.',
        },
        brand: {
          type: 'STRING',
          description: 'Brand name (for equipment or consumable products).',
        },
        modelNumber: {
          type: 'STRING',
          description: 'Model number (for equipment).',
        },
        invoiceNumber: {
          type: 'STRING',
          description: 'Invoice or bill number.',
        },
        unit: {
          type: 'STRING',
          description: 'Unit label for consumables (e.g., Box, Pack, Bottle, Piece).',
        },
        batchNumber: {
          type: 'STRING',
          description: 'Batch number (for consumables).',
        },
        expiryDate: {
          type: 'STRING',
          description: 'Expiry date YYYY-MM-DD (for consumables).',
        },
        warrantyExpiryDate: {
          type: 'STRING',
          description: 'Warranty expiry date YYYY-MM-DD (for equipment).',
        },
        treatmentType: {
          type: 'STRING',
          description: 'Lab work/treatment type (e.g., Crown, Bridge, Denture, Implant, Aligners) for lab expenses.',
        },
        workDescription: {
          type: 'STRING',
          description: 'Description of lab work for lab expenses.',
        },
        labTechnician: {
          type: 'STRING',
          description: 'Lab technician name (for lab expenses).',
        },
        patientName: {
          type: 'STRING',
          description: 'Patient name (for lab expenses).',
        },
        doctorName: {
          type: 'STRING',
          description: 'Doctor name (for lab expenses).',
        },
        expectedDeliveryDate: {
          type: 'STRING',
          description: 'Expected delivery date YYYY-MM-DD (for lab expenses).',
        },
        paymentMethod: {
          type: 'STRING',
          description: 'One of: Cash, Card, UPI, Net Banking, Cheque, Other. Default Cash.',
        },
        paymentStatus: {
          type: 'STRING',
          description: 'One of: Paid, Pending, Partially Paid. Default Paid.',
        },
        notes: {
          type: 'STRING',
          description: 'Optional remarks or notes.',
        },
      },
      required: ['expenseType', 'name'],
    },
  },
  {
    name: 'confirm_create_expense',
    description:
      'Save the pending expense draft to the database (and Expense Dashboard) ONLY AFTER the doctor explicitly confirms.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'cancel_pending_draft',
    description: 'Discard the current pending draft if the doctor says cancel or never mind.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'get_appointments_calendar',
    description:
      'View appointments across the Calendar View for any single date, custom date range, week, or month—optionally filtered by doctor or status (confirmed, pending, completed, cancelled).',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        period: {
          type: 'STRING',
          description: 'Optional preset: today, tomorrow, yesterday, this_week, this_month, last_month.',
        },
        date: {
          type: 'STRING',
          description: 'Optional specific date in YYYY-MM-DD format.',
        },
        startDate: {
          type: 'STRING',
          description: 'Optional range start YYYY-MM-DD.',
        },
        endDate: {
          type: 'STRING',
          description: 'Optional range end YYYY-MM-DD.',
        },
        month: {
          type: 'STRING',
          description: 'Optional month filter in YYYY-MM format (e.g. "2026-11").',
        },
        doctorName: {
          type: 'STRING',
          description: 'Optional doctor name filter.',
        },
        status: {
          type: 'STRING',
          description: 'Optional status filter: all, confirmed, pending, completed, cancelled (default all).',
        },
        limit: {
          type: 'NUMBER',
          description: 'Max appointments returned (default 30).',
        },
      },
    },
  },
  {
    name: 'get_clinic_analytics_dashboard',
    description:
      'Read the Clinic Analysis Dashboard & Expense Dashboard together: total/today/monthly revenue, pending payments, total expenses across all 4 categories, net profit & margin %, payment method split, doctor-wise performance, regular/repeat patient rankings, cancellation rate, pharmacy alerts, and optimization recommendations.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        period: {
          type: 'STRING',
          description: 'Analysis period: today, this_week, this_month, last_month, or all_time (default this_month).',
        },
        startDate: {
          type: 'STRING',
          description: 'Optional custom start date YYYY-MM-DD.',
        },
        endDate: {
          type: 'STRING',
          description: 'Optional custom end date YYYY-MM-DD.',
        },
      },
    },
  },
  {
    name: 'get_patient_full_profile',
    description:
      'Get a complete 360-degree view of a patient in one call: demographics, allergies, recent appointments, billing totals & pending dues, latest prescriptions, clinical notes, dental treatments, and follow-up reminders.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Patient name, phone, or patient ID (optional if already selected).',
        },
      },
    },
  },
  {
    name: 'get_followup_reminders',
    description:
      'Read clinic Follow-up & Reminder tasks (pending, overdue, completed, or for a specific patient/date).',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Optional patient name, phone, or ID filter.',
        },
        status: {
          type: 'STRING',
          description: 'PENDING, OVERDUE, COMPLETED, SNOOZED, or ALL (default PENDING).',
        },
        date: {
          type: 'STRING',
          description: 'Optional date YYYY-MM-DD.',
        },
      },
    },
  },
  {
    name: 'get_dental_and_lab_status',
    description:
      'Read ongoing or planned Dental Treatments and Dental Lab Cases (crowns, bridges, dentures, lab status & pending lab bills).',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        patientQuery: {
          type: 'STRING',
          description: 'Optional patient filter.',
        },
        status: {
          type: 'STRING',
          description: 'Optional status filter (e.g. Planned, In Progress, Sent to Lab, Received).',
        },
      },
    },
  },
  {
    name: 'get_pharmacy_inventory_summary',
    description:
      'Read Internal Pharmacy inventory value, low-stock alerts, out-of-stock items, and expiring or expired medicine batches.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Optional medicine name filter.',
        },
      },
    },
  },
  {
    name: 'navigate_app',
    description:
      'Navigate the Oviaan screen back or to ANY section/page or patient profile. ALWAYS call this whenever the doctor asks to open, go back to, or show any screen.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {
        target: {
          type: 'STRING',
          description:
            'One of: back, dashboard, analytics, patients, appointments, calendar_view, today_appointments, follow_ups, billing, notes, new_appointment, doctors, doctor_schedule, user_management, messages, whatsapp_credits, intelligence, dentist_dashboard, lab_work, pharmacy_dashboard, pharmacy_inventory, pharmacy_billing, pharmacy_expiry_low_stock, pharmacy_suppliers, pharmacy_reports, patient_profile, profile, expense_dashboard, expense_reports, expense_analytics, equipment_expenses, consumer_expenses, lab_expenses, more_expenses.',
        },
        patientId: {
          type: 'STRING',
          description: 'Optional patient _id or patientId when target is patient_profile.',
        },
        patientName: {
          type: 'STRING',
          description: 'Optional patient name/phone when target is patient_profile and patientId is not yet known.',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'end_voice_session',
    description:
      'End the active voice conversation and return Oviaan to standby mode when the doctor says goodbye, sleep, or thank you that is all.',
    behavior: 'NON_BLOCKING',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
];

// --- Helpers ---

export const getTodayISTDate = () => getIstDateYMD();

const toISTDateYMD = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  return getIstDateYMD(d);
};

const ymdToNoonISTDate = (ymd) => {
  const clean = normalizeDateYMD(ymd);
  return new Date(`${clean}T12:00:00+05:30`);
};

const getISTDayRange = (ymd) => {
  const clean = normalizeDateYMD(ymd);
  const start = new Date(`${clean}T00:00:00+05:30`);
  const end = new Date(`${clean}T23:59:59.999+05:30`);
  return { start, end, ymd: clean };
};

const buildOrgFilter = (organizationId) => {
  const orgStr = organizationId?.toString?.() || String(organizationId);
  try {
    return { $in: [new mongoose.Types.ObjectId(orgStr), orgStr] };
  } catch {
    return orgStr;
  }
};

const resolvePeriodRange = ({ period, date, startDate, endDate, month, defaultPeriod = 'all' } = {}) => {
  const todayYMD = getTodayISTDate();
  const [yr, mo] = todayYMD.split('-').map(Number);

  if (month && /^\d{4}-\d{2}$/.test(String(month).trim())) {
    const [mYr, mMo] = String(month).trim().split('-').map(Number);
    const lastDay = new Date(Date.UTC(mYr, mMo, 0)).getUTCDate();
    const startYMD = `${mYr}-${String(mMo).padStart(2, '0')}-01`;
    const endYMD = `${mYr}-${String(mMo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {
      startYMD,
      endYMD,
      startObj: new Date(`${startYMD}T00:00:00+05:30`),
      endObj: new Date(`${endYMD}T23:59:59.999+05:30`),
      label: String(month).trim(),
    };
  }

  if (date) {
    const clean = normalizeDateYMD(date);
    return {
      startYMD: clean,
      endYMD: clean,
      startObj: new Date(`${clean}T00:00:00+05:30`),
      endObj: new Date(`${clean}T23:59:59.999+05:30`),
      label: clean,
    };
  }

  if (startDate || endDate) {
    const s = normalizeDateYMD(startDate || endDate);
    const e = normalizeDateYMD(endDate || startDate);
    const [startYMD, endYMD] = s <= e ? [s, e] : [e, s];
    return {
      startYMD,
      endYMD,
      startObj: new Date(`${startYMD}T00:00:00+05:30`),
      endObj: new Date(`${endYMD}T23:59:59.999+05:30`),
      label: `${startYMD} to ${endYMD}`,
    };
  }

  const p = String(period || defaultPeriod).trim().toLowerCase();
  if (p === 'today' || p === 'yesterday' || p === 'tomorrow') {
    const d = normalizeDateYMD(p);
    return {
      startYMD: d,
      endYMD: d,
      startObj: new Date(`${d}T00:00:00+05:30`),
      endObj: new Date(`${d}T23:59:59.999+05:30`),
      label: p,
    };
  }

  if (p === 'this_week' || p === 'week') {
    const anchor = new Date(`${todayYMD}T12:00:00Z`);
    const dow = (anchor.getUTCDay() + 6) % 7; // Monday = 0
    const monday = new Date(anchor.getTime() - dow * 86400000);
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    const startYMD = monday.toISOString().split('T')[0];
    const endYMD = sunday.toISOString().split('T')[0];
    return {
      startYMD,
      endYMD,
      startObj: new Date(`${startYMD}T00:00:00+05:30`),
      endObj: new Date(`${endYMD}T23:59:59.999+05:30`),
      label: 'this_week',
    };
  }

  if (p === 'this_month' || p === 'month') {
    const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    const startYMD = `${yr}-${String(mo).padStart(2, '0')}-01`;
    const endYMD = `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {
      startYMD,
      endYMD,
      startObj: new Date(`${startYMD}T00:00:00+05:30`),
      endObj: new Date(`${endYMD}T23:59:59.999+05:30`),
      label: 'this_month',
    };
  }

  if (p === 'last_month') {
    const prevMo = mo === 1 ? 12 : mo - 1;
    const prevYr = mo === 1 ? yr - 1 : yr;
    const lastDay = new Date(Date.UTC(prevYr, prevMo, 0)).getUTCDate();
    const startYMD = `${prevYr}-${String(prevMo).padStart(2, '0')}-01`;
    const endYMD = `${prevYr}-${String(prevMo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {
      startYMD,
      endYMD,
      startObj: new Date(`${startYMD}T00:00:00+05:30`),
      endObj: new Date(`${endYMD}T23:59:59.999+05:30`),
      label: 'last_month',
    };
  }

  return { startYMD: null, endYMD: null, startObj: null, endObj: null, label: 'all_time' };
};

const fetchUnifiedAppointments = async ({
  organizationId,
  startYMD,
  endYMD,
  doctorName,
  status,
  includeCancelled = true,
}) => {
  const orgFilter = buildOrgFilter(organizationId);
  const query = { organizationId: orgFilter };

  if (startYMD && endYMD) {
    const dateCond = startYMD === endYMD ? startYMD : { $gte: startYMD, $lte: endYMD };
    query.$or = [{ date: dateCond }, { appointmentDate: dateCond }];
  }

  if (doctorName && String(doctorName).trim()) {
    const esc = String(doctorName).trim().replace(/^dr\.?\s*/i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.doctorName = new RegExp(esc, 'i');
  }

  const normStatus = status ? String(status).trim().toLowerCase() : 'all';
  if (normStatus && normStatus !== 'all') {
    query.status = new RegExp(`^${normStatus.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  }

  const queries = [
    ConfirmedAppointment.find(query).lean(),
    PendingAppointment.find(query).lean(),
    Appointment.find(query).lean(),
  ];
  if (includeCancelled || normStatus === 'cancelled') {
    queries.push(CancelledAppointment.find(query).lean());
  }

  const [confirmed, pending, legacy, cancelled = []] = await Promise.all(queries);
  const seen = new Set();
  const merged = [];
  for (const [bucketStatus, list] of [
    ['confirmed', confirmed],
    ['pending', pending],
    ['confirmed', legacy],
    ['cancelled', cancelled],
  ]) {
    for (const a of list) {
      const idKey = a._id?.toString();
      if (idKey && seen.has(idKey)) continue;
      if (idKey) seen.add(idKey);
      const apptDate = a.appointmentDate || a.date || toISTDateYMD(a.createdAt);
      const st = (a.status || bucketStatus || 'pending').toLowerCase();
      merged.push({
        _id: idKey,
        appointmentId: a.appointmentId || a.bookingId || idKey,
        patientId: a.patientId || '',
        patientName: a.patientName || '',
        phone: a.patientPhone || '',
        doctorName: a.doctorName || 'Doctor',
        date: apptDate,
        time: a.appointmentTime || a.time || 'Walk-in',
        status: st,
        visitType: a.visitType || 'Appointment',
        paymentStatus: a.paymentStatus || 'Pending',
        amount: Number(a.amount) || 0,
        symptoms: a.symptoms || '',
      });
    }
  }

  merged.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));
  return merged;
};

const normalizeDateYMD = (input) => {
  const todayStr = getTodayISTDate();
  if (!input || !String(input).trim()) return todayStr;
  const raw = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const lower = raw.toLowerCase();
  if (lower === 'today' || lower === 'aaj') return todayStr;
  if (lower === 'yesterday' || lower === 'beeta kal') {
    return getIstDateYMD(new Date(Date.now() - 24 * 60 * 60 * 1000));
  }
  if (lower === 'tomorrow' || lower === 'kal') {
    return getIstDateYMD(new Date(Date.now() + 24 * 60 * 60 * 1000));
  }
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return todayStr;
};

const normalizePhone = (phone = '') => String(phone).replace(/\D/g, '').slice(-10);

const normalizeGender = (gender) => {
  if (!gender) return undefined;
  const g = String(gender).trim().toLowerCase();
  if (g.startsWith('m')) return 'Male';
  if (g.startsWith('f')) return 'Female';
  if (g) return 'Other';
  return undefined;
};

const normalizePaymentMode = (mode) => {
  if (!mode) return 'Pending';
  const m = String(mode).trim().toLowerCase();
  if (m === 'upi' || m.includes('gpay') || m.includes('phonepe') || m.includes('paytm')) return 'UPI';
  if (m === 'card' || m.includes('credit') || m.includes('debit')) return 'Card';
  if (m.includes('bank') || m.includes('neft') || m.includes('imps') || m.includes('transfer')) return 'Bank Transfer';
  if (m.includes('insur')) return 'Insurance';
  if (m === 'cash' || m === 'paid') return 'Cash';
  if (m.includes('pending') || m.includes('unpaid') || m.includes('later') || m.includes('due')) return 'Pending';
  return 'Pending';
};

const normalizeBillPaymentMethod = (mode) => {
  const norm = normalizePaymentMode(mode);
  return norm === 'Pending' ? 'N/A' : norm;
};

const normalizeExpenseType = (raw = '') => {
  const s = String(raw).trim().toLowerCase();
  if (s.includes('equip') || s.includes('machine') || s.includes('chair')) return 'equipment';
  if (s.includes('consum') || s.includes('product') || s.includes('material') || s.includes('supply')) return 'consumer_products';
  if (s.includes('lab')) return 'lab';
  if (s.includes('other') || s.includes('more') || s.includes('misc') || s.includes('rent') || s.includes('salary') || s.includes('electr')) return 'other';
  return 'other';
};

const EXPENSE_TYPE_LABELS = {
  equipment: 'Dental Equipment',
  consumer_products: 'Consumable Products',
  lab: 'Lab Expenses',
  other: 'More Expenses',
};

const normalizeExpensePaymentMethod = (mode = 'Cash') => {
  const m = String(mode).trim().toLowerCase();
  if (m === 'upi' || m.includes('gpay') || m.includes('phonepe') || m.includes('paytm')) return 'UPI';
  if (m === 'card' || m.includes('credit') || m.includes('debit')) return 'Card';
  if (m.includes('net') || m.includes('bank') || m.includes('neft') || m.includes('imps') || m.includes('rtgs')) return 'Net Banking';
  if (m.includes('cheq') || m.includes('check')) return 'Cheque';
  if (m === 'cash') return 'Cash';
  if (m === 'other') return 'Other';
  return 'Cash';
};

const normalizeExpensePaymentStatus = (status = 'Paid') => {
  const s = String(status).trim().toLowerCase();
  if (s.includes('partial')) return 'Partially Paid';
  if (s.includes('pend') || s.includes('unpaid') || s.includes('due')) return 'Pending';
  return 'Paid';
};

const NAVIGATION_ALIASES = {
  back: 'back',
  go_back: 'back',
  previous: 'back',
  previous_page: 'back',
  return: 'back',
  dashboard: 'dashboard',
  home: 'dashboard',
  admin_dashboard: 'dashboard',
  analytics: 'analytics',
  analysis: 'analytics',
  analysis_dashboard: 'analytics',
  clinic_analytics: 'analytics',
  patients: 'patients',
  patient_directory: 'patients',
  patients_directory: 'patients',
  patient_list: 'patients',
  appointments: 'appointments',
  appointment_mgmt: 'appointments',
  appointment_management: 'appointments',
  calendar: 'calendar_view',
  calendar_view: 'calendar_view',
  today_appointment: 'today_appointments',
  today_appointments: 'today_appointments',
  todays_appointments: 'today_appointments',
  track_appointments: 'today_appointments',
  follow_up: 'follow_ups',
  follow_ups: 'follow_ups',
  followup: 'follow_ups',
  followups: 'follow_ups',
  followup_and_reminder: 'follow_ups',
  reminders: 'follow_ups',
  billing: 'billing',
  billing_and_payments: 'billing',
  billing_payments: 'billing',
  payments: 'billing',
  notes: 'notes',
  clinical_notes: 'notes',
  patient_notes: 'notes',
  new_appointment: 'new_appointment',
  book_appointment: 'new_appointment',
  register_patient: 'new_appointment',
  doctor: 'doctors',
  doctors: 'doctors',
  doctor_schedule: 'doctor_schedule',
  schedule: 'doctor_schedule',
  user_management: 'user_management',
  users: 'user_management',
  messages: 'messages',
  whatsapp_credits: 'whatsapp_credits',
  intelligence: 'intelligence',
  oviaan_intelligence: 'intelligence',
  dentist_dashboard: 'dentist_dashboard',
  lab_work: 'lab_work',
  lab_cases: 'lab_work',
  pharmacy: 'pharmacy_dashboard',
  pharmacy_dashboard: 'pharmacy_dashboard',
  inventory: 'pharmacy_inventory',
  pharmacy_inventory: 'pharmacy_inventory',
  pharmacy_billing: 'pharmacy_billing',
  expiry_low_stock: 'pharmacy_expiry_low_stock',
  pharmacy_expiry_low_stock: 'pharmacy_expiry_low_stock',
  suppliers: 'pharmacy_suppliers',
  pharmacy_suppliers: 'pharmacy_suppliers',
  pharmacy_reports: 'pharmacy_reports',
  reports: 'pharmacy_reports',
  expense_dashboard: 'expense_dashboard',
  expenses: 'expense_dashboard',
  expenses_dashboard: 'expense_dashboard',
  expense_reports: 'expense_reports',
  expense_analytics: 'expense_analytics',
  equipment: 'equipment_expenses',
  equipment_expenses: 'equipment_expenses',
  dental_equipment: 'equipment_expenses',
  consumer_expenses: 'consumer_expenses',
  consumer_products: 'consumer_expenses',
  consumable_products: 'consumer_expenses',
  dental_consumable_products: 'consumer_expenses',
  lab_expenses: 'lab_expenses',
  dental_lab_expenses: 'lab_expenses',
  more_expenses: 'more_expenses',
  other_expenses: 'more_expenses',
  patient_profile: 'patient_profile',
  profile: 'profile',
  admin_profile: 'profile',
};

const normalizeNavigationTarget = (raw = '') => {
  const key = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[&/]+/g, '_')
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return NAVIGATION_ALIASES[key] || key || 'dashboard';
};

const syncAppointmentPaymentStatus = async (appointmentId, billStatus) => {
  if (!appointmentId) return;
  let paymentStatus = 'pending';
  if (billStatus === 'Paid') paymentStatus = 'paid';
  else if (billStatus === 'Refunded') paymentStatus = 'refunded';

  const updateData = { paymentStatus };
  await Promise.all([
    PendingAppointment.findByIdAndUpdate(appointmentId, updateData).catch(() => null),
    ConfirmedAppointment.findByIdAndUpdate(appointmentId, updateData).catch(() => null),
    CancelledAppointment.findByIdAndUpdate(appointmentId, updateData).catch(() => null),
    Appointment.findByIdAndUpdate(appointmentId, updateData).catch(() => null),
  ]);
};

const generateTimeSlots = (workingHours, intervalMinutes = 15) => {
  const slots = [];
  const hoursArray = Array.isArray(workingHours) ? workingHours : [workingHours];

  hoursArray.forEach((hours) => {
    if (!hours || !hours.start || !hours.end) return;
    const start = new Date(`1970-01-01T${hours.start}:00Z`);
    const end = new Date(`1970-01-01T${hours.end}:00Z`);
    const current = new Date(start);

    while (current < end) {
      const slotStart = new Date(current);
      const slotEnd = new Date(current.getTime() + intervalMinutes * 60000);
      if (slotEnd > end) break;

      const format12 = (d) => {
        const h = d.getUTCHours();
        const m = d.getUTCMinutes();
        const ampm = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
      };
      slots.push(`${format12(slotStart)} - ${format12(slotEnd)}`);
      current.setUTCMinutes(current.getUTCMinutes() + intervalMinutes);
    }
  });

  return slots;
};

const toStartTime12hKey = (timeStr) => {
  if (!timeStr) return null;
  let raw = String(timeStr).trim();
  let ampm = '';
  if (raw.toLowerCase().includes('am')) ampm = 'AM';
  else if (raw.toLowerCase().includes('pm')) ampm = 'PM';

  let startPart = raw.split('-')[0].replace(/am|pm/i, '').trim();
  const parts = startPart.split(':');
  let h = parseInt(parts[0], 10);
  if (isNaN(h)) return null;
  const m = String(parseInt(parts[1] || '0', 10)).padStart(2, '0');

  if (!ampm) {
    ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
  } else {
    h = h % 12 || 12;
  }
  return `${h}:${m} ${ampm}`;
};

const computeDoctorSlots = async (organizationId, doctor, dateYMD) => {
  const schedule = resolveDoctorScheduleForDate(doctor, dateYMD, {
    defaultShifts: [
      { start: '09:00', end: '13:00' },
      { start: '17:00', end: '21:00' },
    ],
  });
  if (!schedule.isAvailable || schedule.workingHours.length === 0) {
    return {
      isAvailable: false,
      allSlots: [],
      openFutureSlots: [],
      openAnySlots: [],
    };
  }
  const interval = doctor?.slotDuration || 15;
  const possibleSlots = generateTimeSlots(schedule.workingHours, interval);

  const docIdStr = doctor?._id ? doctor._id.toString() : '';
  const docCustomId = doctor?.doctorId ? doctor.doctorId.trim() : null;
  const docName = (doctor?.name || '').trim();

  const doctorMatchClauses = [];
  if (docIdStr) {
    doctorMatchClauses.push({ doctorId: docIdStr });
    if (mongoose.Types.ObjectId.isValid(docIdStr)) {
      doctorMatchClauses.push({ doctorId: doctor._id });
    }
  }
  if (docCustomId) doctorMatchClauses.push({ doctorId: docCustomId });
  if (docName) {
    const cleanName = docName.replace(/^Dr\.?\s*/i, '').trim();
    doctorMatchClauses.push({
      doctorName: { $regex: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') },
    });
  }

  const bookedQuery = {
    organizationId,
    date: dateYMD,
    ...(doctorMatchClauses.length > 0 ? { $or: doctorMatchClauses } : {}),
  };

  const [bookedPending, bookedConfirmed, bookedOld] = await Promise.all([
    PendingAppointment.find(bookedQuery).select('time').lean(),
    ConfirmedAppointment.find(bookedQuery).select('time').lean(),
    Appointment.find({ ...bookedQuery, status: { $ne: 'cancelled' } }).select('time').lean(),
  ]);

  const bookedKeys = new Set(
    [...bookedPending, ...bookedConfirmed, ...bookedOld]
      .map((a) => toStartTime12hKey(a.time))
      .filter(Boolean)
  );

  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const todayIstStr = nowIst.toISOString().split('T')[0];
  const isToday = dateYMD === todayIstStr;
  const curH = nowIst.getUTCHours();
  const curM = nowIst.getUTCMinutes();

  const slots = possibleSlots.map((slot) => {
    const key = toStartTime12hKey(slot);
    const [timePart, ampm] = (key || '').split(' ');
    const [hStr, mStr] = (timePart || '0:0').split(':');
    let h24 = parseInt(hStr, 10);
    const mNum = parseInt(mStr, 10);
    if (ampm === 'PM' && h24 !== 12) h24 += 12;
    if (ampm === 'AM' && h24 === 12) h24 = 0;

    const isBooked = bookedKeys.has(key);
    const isPast = dateYMD < todayIstStr || (isToday && (h24 < curH || (h24 === curH && mNum < curM)));
    return { time: slot, key, isBooked, isPast };
  });

  return {
    allSlots: slots,
    openFutureSlots: slots.filter((s) => !s.isBooked && !s.isPast).map((s) => s.time),
    openAnySlots: slots.filter((s) => !s.isBooked).map((s) => s.time),
  };
};

const matchRequestedSlot = (requestedTime, openSlots) => {
  if (!requestedTime || !String(requestedTime).trim()) return '';
  const reqStr = String(requestedTime).trim();
  if (openSlots.includes(reqStr)) return reqStr;

  const reqKey = toStartTime12hKey(reqStr);
  if (reqKey) {
    const exactStart = openSlots.find((s) => toStartTime12hKey(s) === reqKey);
    if (exactStart) return exactStart;
    const [reqHM, reqAmPm] = reqKey.split(' ');
    const prefixMatch = openSlots.find((s) => s.includes(reqHM) && s.includes(reqAmPm));
    if (prefixMatch) return prefixMatch;
  }
  return reqStr;
};

const pickDoctorForSession = async (organizationId, user, doctorName) => {
  if (doctorName) {
    const clean = doctorName.replace(/^dr\.?\s+/i, '').trim();
    const match = await Doctor.findOne({
      organizationId,
      name: new RegExp(clean, 'i'),
    }).lean();
    if (match) return match;
  }

  if (user?.role === 'doctor') {
    const queryOr = [];
    if (user.email) queryOr.push({ email: user.email });
    if (user.mobile) queryOr.push({ phone: user.mobile });
    if (queryOr.length > 0) {
      const match = await Doctor.findOne({ organizationId, $or: queryOr }).lean();
      if (match) return match;
    }
  }

  const firstDoc = await Doctor.findOne({ organizationId }).sort({ createdAt: 1 }).lean();
  return (
    firstDoc || {
      _id: user?._id,
      doctorId: user?._id?.toString() || 'CLINIC_DOC',
      name: user?.name || 'Clinic Doctor',
      fee: 500,
      specialization: 'General',
    }
  );
};

const findPatientInTenant = async (organizationId, query) => {
  if (!query || !String(query).trim()) return [];
  const q = String(query).trim();
  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const orConditions = [
    { fullName: regex },
    { firstName: regex },
    { lastName: regex },
    { mobile: regex },
    { patientId: regex },
  ];
  if (mongoose.Types.ObjectId.isValid(q)) {
    orConditions.push({ _id: new mongoose.Types.ObjectId(q) });
  }
  return Patient.find({ organizationId, $or: orConditions })
    .sort({ createdAt: -1 })
    .limit(5)
    .select('_id patientId fullName firstName lastName age ageType gender mobile bloodGroup allergies')
    .lean();
};

const resolvePatientForAction = async (sessionState, organizationId, patientQuery) => {
  if (patientQuery && String(patientQuery).trim()) {
    const matches = await findPatientInTenant(organizationId, patientQuery);
    if (matches.length === 1) {
      sessionState.activePatient = matches[0];
      return { patient: matches[0], ambiguous: false, matches };
    }
    if (matches.length > 1) {
      return { patient: null, ambiguous: true, matches };
    }
    return { patient: null, ambiguous: false, matches: [] };
  }
  if (sessionState.activePatient) {
    return { patient: sessionState.activePatient, ambiguous: false, matches: [sessionState.activePatient] };
  }
  return { patient: null, ambiguous: false, matches: [] };
};

const formatBillSummary = (b) => ({
  billMongoId: b._id?.toString(),
  billId: b.billId,
  patientId: b.patientId,
  patientName: b.patientName,
  date: toISTDateYMD(b.date) || b.appointmentDate || '',
  amount: b.amount ?? b.grandTotal ?? 0,
  paidAmount: b.paidAmount ?? 0,
  dueAmount: b.dueAmount ?? Math.max(0, (b.amount ?? 0) - (b.paidAmount ?? 0)),
  status: b.status,
  paymentMethod: b.paymentMethod,
  items: (b.items || []).map((i) => ({
    description: i.description || i.procedureName || 'Consultation',
    qty: i.qty || 1,
    price: i.unitPrice ?? i.price ?? i.subtotal ?? 0,
    subtotal: i.subtotal ?? i.total ?? 0,
  })),
  installments: (b.installments || []).map((inst) => ({
    date: toISTDateYMD(inst.date),
    amount: inst.amount,
    paymentMethod: inst.paymentMethod,
    notes: inst.notes || '',
  })),
});

/**
 * Executes a single Oviaan tool call inside the authenticated user & tenant context.
 */
export const executeOviaanTool = async ({ name, args = {}, context }) => {
  const { organizationId, user, sessionState, emitToClient, io, aiCapabilityTier } = context;

  // Enforce Role-Based Access Control on clinical & financial AI actions
  const callerRole = String(user?.role || '').toLowerCase();
  const CLINICAL_WRITE_TOOLS = new Set([
    'prepare_prescription',
    'confirm_prescription',
    'prepare_clinical_note',
    'confirm_clinical_note',
  ]);
  const STAFF_WRITE_TOOLS = new Set([
    'prepare_patient_registration',
    'confirm_patient_registration',
    'prepare_bill',
    'confirm_create_bill',
    'prepare_update_bill',
    'confirm_update_bill',
    'prepare_expense',
    'confirm_create_expense',
  ]);
  if (CLINICAL_WRITE_TOOLS.has(name) && !['doctor', 'orgadmin', 'admin', 'superadmin'].includes(callerRole)) {
    return {
      accessDenied: true,
      message: 'Only authorized doctors or clinic administrators may author clinical notes or prescriptions.',
    };
  }
  if (STAFF_WRITE_TOOLS.has(name) && !['doctor', 'receptionist', 'orgadmin', 'admin', 'superadmin'].includes(callerRole)) {
    return {
      accessDenied: true,
      message: 'Insufficient role permissions to modify patient, billing, or expense records.',
    };
  }

  // Enforce Option B AI Plan Tier Gating
  if (aiCapabilityTier) {
    const permArgs = name === 'navigate_app' ? { ...args, target: normalizeNavigationTarget(args.target) } : args;
    const perm = checkToolPermissionForTier(aiCapabilityTier, name, permArgs);
    if (!perm.allowed) {
      emitToClient('oviaan:plan_locked', {
        tool: name,
        currentPlan: aiCapabilityTier,
        requiredPlan: perm.requiredPlan,
        message: perm.message,
      });
      return {
        accessDenied: true,
        locked: true,
        currentPlan: aiCapabilityTier,
        requiredPlan: perm.requiredPlan,
        message: perm.message,
      };
    }
  }

  const broadcastClinicUpdate = async (category, title, message, type = 'info', appointmentId = null) => {
    const actor =
      user?.name ||
      [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
      user?.role ||
      'Oviaan AI';
    await emitClinicActivityNotification({
      io,
      organizationId,
      category,
      title,
      message,
      type,
      actorName: actor,
      appointmentId,
    });
  };

  const setDraft = (draft) => {
    sessionState.pendingDraft = draft;
    emitToClient('oviaan:draft_update', {
      draft,
      activePatient: sessionState.activePatient || null,
    });
  };

  const clearDraft = () => {
    sessionState.pendingDraft = null;
    emitToClient('oviaan:draft_update', {
      draft: null,
      activePatient: sessionState.activePatient || null,
    });
  };

  switch (name) {
    case 'search_patients': {
      const matches = await findPatientInTenant(organizationId, args.query);
      if (matches.length === 1) {
        sessionState.activePatient = matches[0];
        emitToClient('oviaan:draft_update', {
          draft: sessionState.pendingDraft,
          activePatient: sessionState.activePatient,
        });
      }
      return {
        count: matches.length,
        patients: matches.map((p) => ({
          _id: p._id?.toString(),
          patientId: p.patientId,
          name: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim(),
          age: p.age,
          ageType: p.ageType,
          gender: p.gender,
          phone: p.mobile,
        })),
        activePatientSet: matches.length === 1,
      };
    }

    case 'select_active_patient': {
      const matches = await findPatientInTenant(organizationId, args.patientId);
      if (!matches.length) {
        return { error: `No patient found matching "${args.patientId}".` };
      }
      sessionState.activePatient = matches[0];
      emitToClient('oviaan:draft_update', {
        draft: sessionState.pendingDraft,
        activePatient: sessionState.activePatient,
      });
      return {
        selected: {
          _id: matches[0]._id?.toString(),
          patientId: matches[0].patientId,
          name: matches[0].fullName || `${matches[0].firstName} ${matches[0].lastName || ''}`.trim(),
          age: matches[0].age,
          gender: matches[0].gender,
          phone: matches[0].mobile,
        },
      };
    }

    case 'get_today_appointments': {
      const todayYMD = getTodayISTDate();
      const appts = await fetchUnifiedAppointments({
        organizationId,
        startYMD: todayYMD,
        endYMD: todayYMD,
        status: args.status || 'all',
        includeCancelled: true,
      });

      return {
        date: todayYMD,
        count: appts.length,
        appointments: appts.slice(0, 30),
      };
    }

    case 'get_patient_billing_summary': {
      let patient = null;
      if (args.patientQuery || sessionState.activePatient) {
        const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
        if (resolved.ambiguous) {
          return {
            needsClarification: true,
            message: 'Multiple patients matched. Ask the doctor which one they mean.',
            matches: resolved.matches.map((m) => ({
              patientId: m.patientId,
              name: m.fullName,
              age: m.age,
              phone: m.mobile,
            })),
          };
        }
        patient = resolved.patient;
        if (args.patientQuery && !patient) {
          return { error: `No patient found matching "${args.patientQuery}".` };
        }
      }

      if (!patient && !args.date) {
        return { error: 'Please specify a patient name/ID or a date to check billing.' };
      }

      const billQuery = {
        organizationId,
        status: { $ne: 'Cancelled' },
      };

      if (patient) {
        const idCandidates = [patient.patientId, patient._id?.toString()].filter(Boolean);
        billQuery.patientId = { $in: idCandidates };
      }

      if (args.status) {
        billQuery.status = new RegExp(`^${args.status}$`, 'i');
      }

      let bills = await Billing.find(billQuery).sort({ date: -1, createdAt: -1 }).limit(30).lean();

      if (args.date) {
        const targetYMD = normalizeDateYMD(args.date);
        bills = bills.filter((b) => {
          const bDate = toISTDateYMD(b.date);
          const hasInstOnDate = (b.installments || []).some((inst) => toISTDateYMD(inst.date) === targetYMD);
          return bDate === targetYMD || b.appointmentDate === targetYMD || hasInstOnDate;
        });
      }

      const totalBilled = bills.reduce((sum, b) => sum + (Number(b.amount ?? b.grandTotal) || 0), 0);
      const totalPaid = bills.reduce((sum, b) => sum + (Number(b.paidAmount) || 0), 0);
      const totalPendingDue = bills.reduce(
        (sum, b) => sum + (Number(b.dueAmount ?? Math.max(0, (b.amount || 0) - (b.paidAmount || 0))) || 0),
        0
      );

      return {
        patient: patient
          ? {
              patientId: patient.patientId,
              name: patient.fullName || `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
            }
          : null,
        dateFilter: args.date ? normalizeDateYMD(args.date) : null,
        billCount: bills.length,
        totalBilled,
        totalPaid,
        totalPendingDue,
        bills: bills.slice(0, 10).map(formatBillSummary),
      };
    }

    case 'get_patient_prescriptions': {
      const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
      if (resolved.ambiguous) {
        return {
          needsClarification: true,
          message: 'Multiple patients matched. Ask the doctor which one they mean.',
          matches: resolved.matches.map((m) => ({
            patientId: m.patientId,
            name: m.fullName,
            age: m.age,
            phone: m.mobile,
          })),
        };
      }
      if (!resolved.patient) {
        return { error: 'Patient not found. Ask the doctor for the patient name or ID.' };
      }

      const p = resolved.patient;
      const limit = Math.min(Number(args.limit) || 5, 15);
      const matchIds = [p._id, p._id?.toString(), p.patientId].filter(Boolean);

      const records = await MedicalRecord.find({
        organizationId,
        patientId: { $in: matchIds },
        type: 'Prescription',
      })
        .sort({ date: -1, createdAt: -1 })
        .limit(limit)
        .lean();

      const prescriptions = records.map((r) => {
        let parsed = {};
        try {
          parsed = typeof r.description === 'string' ? JSON.parse(r.description) : r.description || {};
        } catch {
          parsed = { rawNotes: r.description };
        }
        return {
          recordId: r._id?.toString(),
          date: toISTDateYMD(r.date || r.createdAt),
          doctorName: r.doctorName || '',
          title: r.title,
          complaints: parsed.complaints || [],
          diagnosis: parsed.diagnosis || [],
          medications: parsed.medications || [],
          testsRequested: parsed.testsRequested || [],
          advice: parsed.advice || '',
          rawNotes: parsed.rawNotes || undefined,
        };
      });

      return {
        patient: {
          patientId: p.patientId,
          name: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim(),
        },
        count: prescriptions.length,
        latestPrescription: prescriptions[0] || null,
        prescriptions,
      };
    }

    case 'get_patient_notes': {
      let patient = null;
      if (args.patientQuery || (!args.date && sessionState.activePatient)) {
        const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
        if (resolved.ambiguous) {
          return {
            needsClarification: true,
            message: 'Multiple patients matched. Ask the doctor which one they mean.',
            matches: resolved.matches.map((m) => ({
              patientId: m.patientId,
              name: m.fullName,
              age: m.age,
              phone: m.mobile,
            })),
          };
        }
        patient = resolved.patient;
        if (args.patientQuery && !patient) {
          return { error: `No patient found matching "${args.patientQuery}".` };
        }
      }

      const query = {
        organizationId,
        isDeleted: false,
      };
      if (patient) {
        query.patientId = patient._id;
      }
      if (args.date) {
        const { start, end, ymd } = getISTDayRange(args.date);
        query.$or = [
          { appointmentDate: ymd },
          { createdAt: { $gte: start, $lte: end } },
        ];
      }

      const limit = Math.min(Number(args.limit) || 10, 25);
      const [clinicalNotes, patientNotes] = await Promise.all([
        PatientClinicalNote.find(appendAndCondition(query, CLINICAL_ONLY_FILTER))
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean(),
        PatientNote.find(query)
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean(),
      ]);
      const notes = [...clinicalNotes, ...patientNotes]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, limit);

      return {
        patient: patient
          ? {
              patientId: patient.patientId,
              name: patient.fullName || `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
            }
          : null,
        dateFilter: args.date ? normalizeDateYMD(args.date) : null,
        count: notes.length,
        notes: notes.map((n) => ({
          noteId: n._id?.toString(),
          patientName: n.patientName || '',
          doctorName: n.doctorName || '',
          date: n.appointmentDate || toISTDateYMD(n.createdAt),
          time: n.appointmentTime || '',
          title: n.title || 'Clinical Note',
          noteType: n.noteType,
          priority: n.priority,
          note: n.note,
        })),
      };
    }

    case 'search_doctors': {
      const query = { organizationId };
      if (args.query && String(args.query).trim()) {
        const regex = new RegExp(String(args.query).trim(), 'i');
        query.$or = [{ name: regex }, { specialization: regex }];
      }
      const docs = await Doctor.find(query)
        .limit(10)
        .select('_id doctorId name specialization fee phone mobile')
        .lean();
      return { count: docs.length, doctors: docs };
    }

    case 'get_available_slots': {
      const doc = await pickDoctorForSession(organizationId, user, args.doctorName);
      const dateYMD = normalizeDateYMD(args.date);
      const { isAvailable, openFutureSlots, openAnySlots } = await computeDoctorSlots(organizationId, doc, dateYMD);

      return {
        doctorId: doc?._id?.toString(),
        doctorName: doc?.name || 'Doctor',
        consultationFee: Number(doc?.fee) > 0 ? Number(doc.fee) : 500,
        date: dateYMD,
        available: isAvailable !== false,
        availableSlots: openFutureSlots.length > 0 ? openFutureSlots.slice(0, 24) : openAnySlots.slice(0, 24),
        nextAvailableSlot: openFutureSlots[0] || openAnySlots[0] || null,
        hasDoctorPhone: Boolean(doc?.phone || doc?.mobile),
      };
    }

    case 'search_medicines': {
      const q = String(args.query || '').trim();
      if (!q) return { count: 0, medicines: [] };
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const meds = await Medicine.find({
        $and: [
          { $or: [{ organizationId }, { organizationId: null }, { organizationId: { $exists: false } }] },
          { $or: [{ name: regex }, { genericName: regex }] },
        ],
      })
        .limit(10)
        .select('name genericName strength form category')
        .lean();
      return { count: meds.length, medicines: meds };
    }

    case 'prepare_patient_registration': {
      const firstName = (args.firstName || '').trim();
      if (!firstName) {
        return { error: 'First name is required to prepare patient registration.' };
      }

      const gender = normalizeGender(args.gender);
      const designation = gender === 'Female' ? 'MS.' : 'MR.';
      const sanitized = sanitizePatientNames(designation, firstName, args.lastName || '');
      const phone = normalizePhone(args.phone || '');

      const doc = await pickDoctorForSession(organizationId, user, args.doctorName);
      const appointmentDate = normalizeDateYMD(args.appointmentDate);
      const slotInfo = await computeDoctorSlots(organizationId, doc, appointmentDate);
      const openSlots = slotInfo.openFutureSlots.length > 0 ? slotInfo.openFutureSlots : slotInfo.openAnySlots;

      let appointmentTime = matchRequestedSlot(args.appointmentTime, openSlots);
      if (!appointmentTime) {
        appointmentTime = openSlots[0] || '';
      }

      const skipBilling = Boolean(args.skipBilling);
      const paymentMode = skipBilling ? 'N/A' : normalizePaymentMode(args.paymentMode);
      const isPaid = !skipBilling && paymentMode !== 'Pending' && paymentMode !== 'N/A';

      const doctorFee = Number(doc?.fee) > 0 ? Number(doc.fee) : 500;
      const consultationFee = skipBilling
        ? 0
        : args.consultationFee !== undefined && args.consultationFee !== null
        ? Number(args.consultationFee)
        : doctorFee;

      const draftData = {
        designation: sanitized.designation,
        firstName: sanitized.firstName,
        lastName: sanitized.lastName,
        fullName: sanitized.fullName,
        age: args.age !== undefined && args.age !== null ? Number(args.age) : undefined,
        ageType: args.ageType || 'Year',
        gender,
        phone,
        email: args.email || '',
        address: args.address || '',
        bloodGroup: args.bloodGroup || '',
        allergies: args.allergies || '',
        pastMedicalHistory: args.pastMedicalHistory || '',
        department: args.department || doc?.specialization || '',
        doctorMongoId: doc?._id?.toString() || '',
        doctorId: doc?.doctorId || doc?._id?.toString() || '',
        doctorName: doc?.name || args.doctorName || '',
        doctorHasPhone: Boolean(doc?.phone || doc?.mobile),
        appointmentDate,
        appointmentTime,
        availableSlotsSample: openSlots.slice(0, 8),
        symptoms: args.symptoms || '',
        notes: args.notes || '',
        noteTitle: args.noteTitle || 'Appointment Note',
        notePriority: args.notePriority || 'medium',
        noteType: args.noteType || 'appointment',
        skipBilling,
        paymentMode,
        isPaid,
        consultationFee,
        sendWhatsApp: Boolean(args.sendWhatsApp),
        sendWhatsAppToDoctor: Boolean(args.sendWhatsAppToDoctor),
      };

      const summaryParts = [
        draftData.fullName,
        draftData.age ? `${draftData.age} ${draftData.ageType}` : null,
        draftData.gender || null,
        draftData.phone ? `phone ${draftData.phone}` : null,
        draftData.doctorName ? `with Dr. ${draftData.doctorName}` : null,
        `on ${draftData.appointmentDate}`,
        draftData.appointmentTime ? `at ${draftData.appointmentTime}` : null,
        draftData.skipBilling
          ? 'Free Visit (No Billing)'
          : `Fee ₹${draftData.consultationFee} (${draftData.isPaid ? `Paid via ${draftData.paymentMode}` : 'Payment Pending'})`,
        draftData.notes ? `Note: "${draftData.notes}"` : null,
        draftData.sendWhatsApp ? 'WhatsApp to patient: Yes' : 'WhatsApp to patient: No',
      ].filter(Boolean);

      setDraft({
        type: 'patient_registration',
        title: 'New Patient & Appointment',
        data: draftData,
        summary: summaryParts.join(', '),
        createdAt: Date.now(),
      });

      return {
        status: 'PENDING_CONFIRMATION',
        draft: draftData,
        instruction:
          'Read back these patient, date/slot, consultation fee/payment, note, and WhatsApp details concisely to the doctor and ask for confirmation before calling confirm_patient_registration.',
      };
    }

    case 'confirm_patient_registration': {
      const draft = sessionState.pendingDraft;
      if (!draft || draft.type !== 'patient_registration') {
        return { error: 'No pending patient registration draft found. Prepare it first.' };
      }
      const d = draft.data;

      let patientDoc = null;
      if (d.phone) {
        const byPhone = await Patient.find({ organizationId, mobile: d.phone });
        patientDoc =
          byPhone.find((p) => (p.firstName || '').toLowerCase() === d.firstName.toLowerCase()) || null;
      }

      if (!patientDoc) {
        const patientId = await generatePatientId(organizationId);
        patientDoc = new Patient({
          organizationId,
          patientId,
          designation: d.designation || '',
          fullName: d.fullName,
          firstName: d.firstName,
          lastName: d.lastName || '',
          age: d.age,
          ageType: d.ageType || 'Year',
          gender: d.gender,
          bloodGroup: d.bloodGroup || undefined,
          mobile: d.phone || '',
          email: d.email || '',
          address: d.address || '',
          allergies: d.allergies || '',
          pastMedicalHistory: d.pastMedicalHistory || '',
          assignedDoctor: d.doctorName || '',
          assignedDoctorId: d.doctorMongoId || d.doctorId || '',
          status: 'active',
        });
      } else {
        if (d.age) patientDoc.age = d.age;
        if (d.gender) patientDoc.gender = d.gender;
        if (d.doctorName) patientDoc.assignedDoctor = d.doctorName;
        if (d.doctorMongoId || d.doctorId) patientDoc.assignedDoctorId = d.doctorMongoId || d.doctorId;
      }

      const shortCounter = await Counter.findOneAndUpdate(
        { name: 'global_appointment_short_id' },
        { $inc: { value: 1 } },
        { new: true, upsert: true }
      );
      const shortId = (23440000 + shortCounter.value).toString();

      patientDoc.lastShortId = shortId;
      patientDoc.lastVisit = d.appointmentDate;
      await patientDoc.save();

      const patientIdToUse = patientDoc.patientId || patientDoc._id.toString();
      const fullName =
        formatPatientFullName(d.designation, d.firstName, d.lastName) || patientDoc.fullName;

      const resolvedDocId = d.doctorMongoId || d.doctorId || '';
      const resolvedDocName = d.doctorName || '';
      const finalFee = d.skipBilling ? 0 : Number(d.consultationFee || 500);
      const paymentStatus = !d.skipBilling && d.isPaid ? 'paid' : 'pending';
      const paymentMethod = !d.skipBilling && d.isPaid ? d.paymentMode : 'N/A';

      const appointment = await ConfirmedAppointment.create({
        shortId,
        organizationId,
        patientId: patientIdToUse,
        designation: patientDoc.designation || d.designation || '',
        firstName: patientDoc.firstName,
        lastName: patientDoc.lastName,
        patientName: fullName,
        patientPhone: d.phone || '',
        patientEmail: d.email || '',
        patientAge: d.age,
        ageType: d.ageType || 'Year',
        doctorId: resolvedDocId,
        doctorName: resolvedDocName,
        specialty: d.department || 'General',
        date: d.appointmentDate,
        appointmentDate: d.appointmentDate,
        time: d.appointmentTime,
        appointmentTime: d.appointmentTime,
        symptoms: d.symptoms || '',
        notes: d.notes || '',
        visitType: 'APPOINTMENT',
        status: 'confirmed',
        amount: finalFee,
        paymentStatus,
        paymentMethod,
      });

      if (d.notes && d.notes.trim()) {
        await PatientNote.create({
          organizationId,
          patientId: patientDoc._id,
          doctorId: mongoose.Types.ObjectId.isValid(resolvedDocId) ? resolvedDocId : undefined,
          appointmentId: appointment._id,
          patientName: fullName,
          patientPhone: d.phone || '',
          doctorName: resolvedDocName,
          appointmentDate: d.appointmentDate,
          appointmentTime: d.appointmentTime,
          noteCategory: 'patient',
          noteSource: 'registration_voice',
          title: d.noteTitle || 'Appointment Note',
          note: d.notes.trim(),
          noteType: d.noteType || 'appointment',
          priority: d.notePriority || 'medium',
          visibility: 'both',
          createdBy: user?._id,
          createdByRole: user?.role || 'receptionist',
        });
      }

      let createdBillId = null;
      if (!d.skipBilling) {
        const billCounter = await Counter.findOneAndUpdate(
          { name: `billId_${organizationId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        const seq = String(billCounter.value).padStart(6, '0');
        createdBillId = `BIL${seq}`;
        const receiptNumber = `RCPT-${seq}`;
        const isPaid = paymentStatus === 'paid';

        const installments = isPaid
          ? [
              {
                date: ymdToNoonISTDate(d.appointmentDate),
                amount: finalFee,
                paymentMethod,
                receiptNumber,
                procedureName: 'Consultation Fee',
                notes: `Consultation payment via ${paymentMethod}`,
              },
            ]
          : [];

        await Billing.create({
          billId: createdBillId,
          invoiceNumber: createdBillId,
          receiptNumber,
          date: ymdToNoonISTDate(d.appointmentDate),
          organizationId,
          patientId: patientIdToUse,
          patientName: fullName,
          patientPhone: d.phone || '',
          doctorId: d.doctorId || resolvedDocId,
          doctorName: resolvedDocName,
          amount: finalFee,
          grossAmount: finalFee,
          grandTotal: finalFee,
          taxableAmount: finalFee,
          paidAmount: isPaid ? finalFee : 0,
          dueAmount: isPaid ? 0 : finalFee,
          appointmentId: appointment._id.toString(),
          appointmentDate: d.appointmentDate,
          appointmentTime: d.appointmentTime,
          items: [
            {
              description: 'Consultation Fee',
              cost: finalFee,
              unitPrice: finalFee,
              price: finalFee,
              subtotal: finalFee,
              total: finalFee,
              qty: 1,
              paymentMode: isPaid ? paymentMethod : 'Pending',
              paymentMethod: isPaid ? paymentMethod : 'Pending',
              status: isPaid ? 'Paid' : 'Pending',
              paidAmount: isPaid ? finalFee : 0,
              dueAmount: isPaid ? 0 : finalFee,
            },
          ],
          status: isPaid ? 'Paid' : 'Pending',
          notes: `Appointment on ${d.appointmentDate}${d.appointmentTime ? ` at ${d.appointmentTime}` : ''}`,
          paymentMethod,
          billType: 'General',
          installments,
        });
      }

      await broadcastClinicUpdate(
        'user_registration',
        'New Patient Registered',
        `${fullName} (${d.age || '?'} ${d.ageType || 'yrs'}, ${d.gender || 'N/A'}) registered & booked with ${resolvedDocName || 'Doctor'} on ${d.appointmentDate}${d.appointmentTime ? ` at ${d.appointmentTime}` : ''} - Fee: ₹${finalFee}`,
        'success',
        appointment._id
      );

      let whatsappStatus = { patientSent: false, doctorSent: false };
      if (d.sendWhatsApp && d.phone) {
        try {
          const org = await Organization.findById(organizationId).select('name').lean();
          const clinicName = org?.name || 'our clinic';
          const sanitizedMobile = sanitizePhone(d.phone);
          const confirmationTemplate =
            process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
          const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
          const formattedDate = formatDateDDMMYYYY(d.appointmentDate, 'Not Specified');

          await sendWhatsAppTemplate(
            sanitizedMobile,
            confirmationTemplate,
            templateLang,
            [
              fullName,
              resolvedDocName || 'Doctor',
              clinicName,
              formattedDate,
              d.appointmentTime || 'Not Specified',
            ],
            [],
            {
              organizationId,
              chargeCredit: true,
              messageType: 'APPOINTMENT_CONFIRMATION',
              relatedEntityType: 'Appointment',
              relatedEntityId: appointment._id,
              createdBy: user?._id,
            }
          );
          whatsappStatus.patientSent = true;
        } catch (waErr) {
          console.error('[OviaanTools] Patient WhatsApp failed:', waErr.message);
          whatsappStatus.patientError = waErr.message;
        }
      }

      if (d.sendWhatsAppToDoctor && resolvedDocId) {
        try {
          let targetDoc = null;
          if (mongoose.Types.ObjectId.isValid(resolvedDocId)) {
            targetDoc = await Doctor.findById(resolvedDocId).lean();
          }
          if (!targetDoc && d.doctorId) {
            targetDoc = await Doctor.findOne({ organizationId, doctorId: d.doctorId }).lean();
          }
          let docPhone = targetDoc?.phone || targetDoc?.mobile;
          if (!docPhone && targetDoc?.userId) {
            const docUser = await User.findById(targetDoc.userId).lean();
            docPhone = docUser?.mobile || docUser?.phone;
          }
          if (docPhone) {
            const org = await Organization.findById(organizationId).select('name').lean();
            const clinicName = org?.name || 'our clinic';
            const docTemplate =
              process.env.WHATSAPP_DOCTOR_APPOINTMENT_TEMPLATE || 'doctor_appointment_notification';
            const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
            const cleanDocName = (resolvedDocName || 'Doctor').replace(/^Dr\.?\s*/i, '');
            const formattedDate = formatDateDDMMYYYY(d.appointmentDate, 'Not Specified');

            await sendWhatsAppTemplate(
              sanitizePhone(docPhone),
              docTemplate,
              templateLang,
              [cleanDocName, clinicName, fullName, formattedDate, d.appointmentTime || 'Not Specified'],
              [],
              {
                organizationId,
                chargeCredit: true,
                messageType: 'DOCTOR_APPOINTMENT_ALERT',
                relatedEntityType: 'Appointment',
                relatedEntityId: appointment._id,
                createdBy: user?._id,
              }
            );
            whatsappStatus.doctorSent = true;
          }
        } catch (docWaErr) {
          console.error('[OviaanTools] Doctor WhatsApp failed:', docWaErr.message);
        }
      }

      sessionState.activePatient = {
        _id: patientDoc._id,
        patientId: patientDoc.patientId,
        fullName: patientDoc.fullName,
        firstName: patientDoc.firstName,
        lastName: patientDoc.lastName,
        age: patientDoc.age,
        ageType: patientDoc.ageType,
        gender: patientDoc.gender,
        mobile: patientDoc.mobile,
      };
      clearDraft();

      emitToClient('oviaan:action_result', {
        type: 'patient_registered',
        message: `Booked ${fullName} (${patientDoc.patientId}) on ${d.appointmentDate}${d.appointmentTime ? ` at ${d.appointmentTime}` : ''} • ${d.skipBilling ? 'Free Visit' : `₹${finalFee} (${paymentStatus})`}`,
        patient: sessionState.activePatient,
        appointmentId: appointment._id.toString(),
        billId: createdBillId,
      });

      return {
        success: true,
        patientId: patientDoc.patientId,
        patientMongoId: patientDoc._id.toString(),
        fullName,
        appointmentId: appointment._id.toString(),
        date: d.appointmentDate,
        time: d.appointmentTime,
        consultationFee: finalFee,
        paymentStatus,
        paymentMethod,
        billId: createdBillId,
        noteSaved: Boolean(d.notes && d.notes.trim()),
        whatsappStatus,
      };
    }

    case 'prepare_clinical_note': {
      const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
      if (resolved.ambiguous) {
        return {
          needsClarification: true,
          message: 'Multiple patients matched. Ask the doctor which one they mean.',
          matches: resolved.matches.map((m) => ({
            patientId: m.patientId,
            name: m.fullName,
            age: m.age,
            phone: m.mobile,
          })),
        };
      }
      if (!resolved.patient) {
        return { error: 'Patient not found. Ask the doctor for the patient name or ID.' };
      }

      const p = resolved.patient;
      const doc = await pickDoctorForSession(organizationId, user);
      const noteDate = normalizeDateYMD(args.noteDate);
      const draftData = {
        patientMongoId: p._id.toString(),
        patientId: p.patientId,
        patientName: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim(),
        patientPhone: p.mobile || '',
        doctorId: doc?._id,
        doctorName: doc?.name || '',
        title: args.title || 'Clinical Note',
        noteType: args.noteType || 'general',
        priority: args.priority || 'medium',
        noteDate,
        note: String(args.note || '').trim(),
      };

      setDraft({
        type: 'clinical_note',
        title: `Clinical Note — ${draftData.patientName}`,
        data: draftData,
        summary: `Note for ${draftData.patientName} (${noteDate}): "${draftData.note}"`,
        createdAt: Date.now(),
      });

      return {
        status: 'PENDING_CONFIRMATION',
        draft: draftData,
        instruction: 'Read back the clinical note concisely and ask the doctor to confirm saving it.',
      };
    }

    case 'confirm_clinical_note': {
      const draft = sessionState.pendingDraft;
      if (!draft || draft.type !== 'clinical_note') {
        return { error: 'No pending clinical note draft found.' };
      }
      const d = draft.data;
      const newNote = await PatientClinicalNote.create({
        organizationId,
        patientId: d.patientMongoId,
        patientName: d.patientName,
        patientPhone: d.patientPhone,
        doctorId: mongoose.Types.ObjectId.isValid(d.doctorId) ? d.doctorId : undefined,
        doctorName: d.doctorName,
        appointmentDate: d.noteDate || getTodayISTDate(),
        noteCategory: 'clinical',
        noteSource: 'clinical_voice',
        noteType: d.noteType || 'general',
        title: d.title || 'Clinical Note',
        note: d.note,
        visibility: 'clinical',
        priority: d.priority || 'medium',
        createdBy: user?._id,
        createdByRole: user?.role || 'doctor',
      });

      clearDraft();
      emitToClient('oviaan:action_result', {
        type: 'clinical_note_saved',
        message: `Clinical note saved for ${d.patientName}`,
        noteId: newNote._id.toString(),
      });
      await broadcastClinicUpdate(
        'clinical_note',
        'Clinical Note Saved',
        `${d.title || 'Clinical Note'} saved for ${d.patientName}`,
        'info'
      );

      return { success: true, noteId: newNote._id.toString(), patientName: d.patientName };
    }

    case 'prepare_prescription': {
      const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
      if (resolved.ambiguous) {
        return {
          needsClarification: true,
          message: 'Multiple patients matched. Ask the doctor which one they mean.',
          matches: resolved.matches.map((m) => ({
            patientId: m.patientId,
            name: m.fullName,
            age: m.age,
            phone: m.mobile,
          })),
        };
      }
      if (!resolved.patient) {
        return { error: 'Patient not found. Ask the doctor for the patient name or ID.' };
      }

      const p = resolved.patient;
      const fullPatient = await Patient.findById(p._id).select('allergies currentMedications pastMedicalHistory').lean();
      const rawMeds = Array.isArray(args.medications) ? args.medications : [];

      // Clinical safety: never fabricate dosage, frequency, or duration when omitted
      const missingDosages = rawMeds
        .filter((m) => !String(m?.name || '').trim() || !String(m?.dose || '').trim() || !String(m?.frequency || '').trim() || !String(m?.duration || '').trim())
        .map((m) => m?.name || 'Unnamed medicine');
      if (rawMeds.length > 0 && missingDosages.length > 0) {
        return {
          needsClarification: true,
          patientAllergies: fullPatient?.allergies || 'None logged',
          currentMedications: fullPatient?.currentMedications || 'None logged',
          missingDosageFor: missingDosages,
          message: `Exact dose, frequency, and duration are required for: ${missingDosages.join(', ')}. Ask the doctor before preparing the prescription draft.`,
        };
      }

      // Clinical safety: screen prescribed medications against logged patient allergies
      const allergyStr = String(fullPatient?.allergies || '').trim();
      const allergyTokens = allergyStr.toLowerCase().split(/[,;\n/]+/).map((s) => s.trim()).filter((s) => s.length >= 3);
      const matchedAllergies = rawMeds
        .map((m) => String(m?.name || '').trim())
        .filter((medName) => {
          const lowerMed = medName.toLowerCase();
          return allergyTokens.some((tok) => lowerMed.includes(tok) || tok.includes(lowerMed));
        });

      const doc = await pickDoctorForSession(organizationId, user);
      const medications = rawMeds.map((m) => ({
        name: String(m.name).trim(),
        dose: String(m.dose).trim(),
        frequency: String(m.frequency).trim(),
        when: String(m.when || 'As Directed').trim(),
        duration: String(m.duration).trim(),
        durationUnit: String(m.durationUnit || 'Days').trim(),
        notes: String(m.notes || '').trim(),
      }));

      const draftData = {
        patientMongoId: p._id.toString(),
        patientId: p.patientId,
        patientName: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim(),
        doctorId: mongoose.Types.ObjectId.isValid(doc?._id) ? doc._id.toString() : undefined,
        doctorName: doc?.name || user?.name || 'Doctor',
        patientAllergies: allergyStr || 'None logged',
        currentMedications: fullPatient?.currentMedications || 'None logged',
        allergyConflicts: matchedAllergies,
        complaints: (args.complaints || []).map((c) => ({ name: c.name, duration: c.duration || '' })),
        diagnosis: (args.diagnosis || []).map((d) => ({ name: d.name })),
        medications,
        testsRequested: args.testsRequested || [],
        advice: args.advice || '',
      };

      setDraft({
        type: 'prescription',
        title: `Prescription — ${draftData.patientName}`,
        data: draftData,
        summary: `${medications.length} medicine(s) for ${draftData.patientName}`,
        createdAt: Date.now(),
      });

      return {
        status: 'PENDING_CONFIRMATION',
        draft: draftData,
        allergyWarning: matchedAllergies.length > 0
          ? `ALERT: Patient has logged allergies ("${allergyStr}") potentially matching: ${matchedAllergies.join(', ')}. Verify carefully with the doctor!`
          : (allergyStr ? `Note: Patient logged allergies: ${allergyStr}` : null),
        instruction:
          'Summarize any logged patient allergies/current medications first, then read back the diagnosis, medicines with exact dosage/duration, and advice, and ask for confirmation before saving.',
      };
    }

    case 'confirm_prescription': {
      const draft = sessionState.pendingDraft;
      if (!draft || draft.type !== 'prescription') {
        return { error: 'No pending prescription draft found.' };
      }
      const d = draft.data;
      const detailedData = {
        vitals: {},
        complaints: d.complaints || [],
        diagnosis: d.diagnosis || [],
        treatmentPlans: [],
        dentalTreatments: [],
        medications: d.medications || [],
        advice: d.advice || '',
        translatedAdvice: '',
        adviceLanguage: 'English',
        testsRequested: d.testsRequested || [],
      };

      const record = await MedicalRecord.create({
        patientId: d.patientMongoId,
        organizationId,
        doctorId: d.doctorId && mongoose.Types.ObjectId.isValid(d.doctorId) ? d.doctorId : undefined,
        doctorName: d.doctorName,
        type: 'Prescription',
        title: `Digital Prescription - ${formatDateDDMMYYYY(new Date())}`,
        description: JSON.stringify(detailedData),
        status: 'Completed',
        date: new Date(),
      });

      clearDraft();
      emitToClient('oviaan:action_result', {
        type: 'prescription_saved',
        message: `Prescription saved for ${d.patientName}`,
        recordId: record._id.toString(),
        patientMongoId: d.patientMongoId,
      });
      await broadcastClinicUpdate(
        'prescription',
        'Prescription Saved',
        `Digital prescription (${(d.medications || []).length} medicines) saved for ${d.patientName}`,
        'success'
      );

      return {
        success: true,
        recordId: record._id.toString(),
        patientName: d.patientName,
        medicineCount: (d.medications || []).length,
      };
    }

    case 'prepare_bill': {
      const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
      if (resolved.ambiguous) {
        return {
          needsClarification: true,
          message: 'Multiple patients matched. Ask the doctor which one they mean.',
          matches: resolved.matches.map((m) => ({
            patientId: m.patientId,
            name: m.fullName,
            age: m.age,
            phone: m.mobile,
          })),
        };
      }
      if (!resolved.patient) {
        return { error: 'Patient not found. Ask the doctor which patient this bill is for.' };
      }

      const p = resolved.patient;
      const doc = await pickDoctorForSession(organizationId, user);
      const billDate = normalizeDateYMD(args.billDate);
      const discount = Number(args.discount || 0);

      const rawItems = (args.items || []).map((it) => {
        const qty = Number(it.qty || 1);
        const unitPrice = Number(it.price || 0);
        return {
          description: it.description,
          qty,
          unitPrice,
          price: unitPrice,
          subtotal: qty * unitPrice,
          total: qty * unitPrice,
        };
      });

      const rawGross = rawItems.reduce((s, it) => s + it.subtotal, 0);
      const grandTotal = Math.max(0, rawGross - discount);

      let normalizedInstallments = [];
      if (Array.isArray(args.installments) && args.installments.length > 0) {
        normalizedInstallments = args.installments
          .filter((inst) => Number(inst.amount) > 0)
          .map((inst) => ({
            date: normalizeDateYMD(inst.date || args.paymentDate || billDate),
            amount: Number(inst.amount),
            paymentMethod: normalizeBillPaymentMethod(inst.paymentMethod || args.paymentMethod || 'Cash'),
            notes: inst.notes || '',
          }));
      } else {
        const explicitPaid =
          args.paidAmount !== undefined && args.paidAmount !== null
            ? Math.min(grandTotal, Math.max(0, Number(args.paidAmount)))
            : args.isPaid === true
            ? grandTotal
            : 0;
        const payMode = normalizeBillPaymentMethod(args.paymentMethod);
        if (explicitPaid > 0) {
          normalizedInstallments = [
            {
              date: normalizeDateYMD(args.paymentDate || billDate),
              amount: explicitPaid,
              paymentMethod: payMode === 'N/A' ? 'Cash' : payMode,
              notes: args.notes || '',
            },
          ];
        }
      }

      const paidAmount = Math.min(
        grandTotal,
        normalizedInstallments.reduce((s, inst) => s + inst.amount, 0)
      );
      const dueAmount = Math.max(0, grandTotal - paidAmount);
      const uniqueModes = [...new Set(normalizedInstallments.map((i) => i.paymentMethod).filter((m) => m && m !== 'N/A'))];
      const resolvedPaymentMethod =
        uniqueModes.length > 1
          ? 'Multiple'
          : uniqueModes.length === 1
          ? uniqueModes[0]
          : paidAmount > 0
          ? 'Cash'
          : 'N/A';

      const status = dueAmount === 0 && grandTotal > 0 ? 'Paid' : paidAmount > 0 ? 'Due' : 'Pending';

      const items = rawItems.map((it) => ({
        ...it,
        paymentMode: resolvedPaymentMethod === 'N/A' ? 'Pending' : resolvedPaymentMethod,
        paymentMethod: resolvedPaymentMethod === 'N/A' ? 'Pending' : resolvedPaymentMethod,
        status: dueAmount === 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Pending',
        paidAmount: dueAmount === 0 ? it.subtotal : 0,
        dueAmount: dueAmount === 0 ? 0 : it.subtotal,
      }));

      const draftData = {
        patientId: p.patientId || p._id.toString(),
        patientMongoId: p._id.toString(),
        patientName: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim(),
        patientPhone: p.mobile || '',
        doctorId: doc?.doctorId || doc?._id?.toString() || 'CLINIC_DOC',
        doctorName: doc?.name || user?.name || 'Doctor',
        billDate,
        items,
        discount,
        grossAmount: rawGross,
        grandTotal,
        paidAmount,
        dueAmount,
        status,
        paymentMethod: resolvedPaymentMethod,
        isPaid: dueAmount === 0,
        installments: normalizedInstallments,
        notes: args.notes || '',
      };

      setDraft({
        type: 'bill',
        title: `Bill (${billDate}) — ${draftData.patientName}`,
        data: draftData,
        summary: `₹${grandTotal} on ${billDate} (Paid: ₹${paidAmount}, Pending: ₹${dueAmount}, Mode: ${resolvedPaymentMethod})`,
        createdAt: Date.now(),
      });

      return {
        status: 'PENDING_CONFIRMATION',
        draft: draftData,
        instruction:
          'State the bill date, itemized charges, total, paid amount, pending amount, and payment mode(s)/dates to the doctor, and ask for confirmation before saving.',
      };
    }

    case 'confirm_create_bill': {
      const draft = sessionState.pendingDraft;
      if (!draft || draft.type !== 'bill') {
        return { error: 'No pending bill draft found.' };
      }
      const d = draft.data;
      const counter = await Counter.findOneAndUpdate(
        { name: `billId_${organizationId}` },
        { $inc: { value: 1 } },
        { new: true, upsert: true }
      );
      const seq = String(counter.value).padStart(6, '0');
      const billId = `BIL${seq}`;
      const receiptNumber = `RCPT-${seq}`;

      const installments = (d.installments || []).map((inst, idx, arr) => ({
        date: ymdToNoonISTDate(inst.date || d.billDate),
        amount: Number(inst.amount),
        paymentMethod: inst.paymentMethod || 'Cash',
        receiptNumber: arr.length > 1 ? `${receiptNumber}-${idx + 1}` : receiptNumber,
        procedureName: d.items.map((i) => i.description).join(', '),
        notes: inst.notes || `Payment on ${inst.date || d.billDate}`,
      }));

      const bill = await Billing.create({
        billId,
        invoiceNumber: billId,
        receiptNumber,
        date: ymdToNoonISTDate(d.billDate),
        appointmentDate: d.billDate,
        organizationId,
        patientId: d.patientId,
        patientName: d.patientName,
        patientPhone: d.patientPhone,
        doctorId: d.doctorId,
        doctorName: d.doctorName,
        amount: d.grandTotal,
        grossAmount: d.grossAmount,
        discountAmount: d.discount,
        discount: d.discount,
        taxAmount: 0,
        taxableAmount: d.grandTotal,
        grandTotal: d.grandTotal,
        paidAmount: d.paidAmount,
        dueAmount: d.dueAmount,
        items: d.items,
        status: d.status,
        notes: d.notes || '',
        paymentMethod: d.paymentMethod || 'N/A',
        billType: 'General',
        installments,
      });

      clearDraft();
      emitToClient('oviaan:action_result', {
        type: 'bill_created',
        message: `Bill ${billId} on ${d.billDate} (₹${d.grandTotal} • Paid ₹${d.paidAmount}, Due ₹${d.dueAmount}) created for ${d.patientName}`,
        billId,
        billMongoId: bill._id.toString(),
      });
      await broadcastClinicUpdate(
        'billing',
        'New Bill Created',
        `Bill ${billId} of ₹${d.grandTotal} (${bill.status}) created for ${d.patientName}`,
        'success'
      );

      return {
        success: true,
        billId,
        receiptNumber,
        billDate: d.billDate,
        amount: d.grandTotal,
        paidAmount: d.paidAmount,
        dueAmount: d.dueAmount,
        status: bill.status,
        paymentMethod: bill.paymentMethod,
        patientName: d.patientName,
      };
    }

    case 'prepare_update_bill': {
      let existingBill = null;

      if (args.billId) {
        existingBill = await Billing.findOne({
          organizationId,
          billId: new RegExp(`^${String(args.billId).trim()}$`, 'i'),
        }).lean();
      } else {
        const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
        if (resolved.ambiguous) {
          return {
            needsClarification: true,
            message: 'Multiple patients matched. Ask the doctor which one they mean.',
            matches: resolved.matches.map((m) => ({
              patientId: m.patientId,
              name: m.fullName,
              age: m.age,
              phone: m.mobile,
            })),
          };
        }
        if (!resolved.patient) {
          return { error: 'Specify the patient or bill ID whose bill you want to modify.' };
        }
        const idCandidates = [resolved.patient.patientId, resolved.patient._id?.toString()].filter(Boolean);
        const bills = await Billing.find({
          organizationId,
          patientId: { $in: idCandidates },
          status: { $ne: 'Cancelled' },
        })
          .sort({ date: -1, createdAt: -1 })
          .limit(20)
          .lean();

        if (args.targetDate) {
          const tYMD = normalizeDateYMD(args.targetDate);
          existingBill =
            bills.find((b) => toISTDateYMD(b.date) === tYMD || b.appointmentDate === tYMD) || null;
        } else {
          existingBill = bills[0] || null;
        }
      }

      if (!existingBill) {
        return { error: 'Matching bill not found for the specified bill ID, patient, or date.' };
      }

      const newBillDate = args.newDate ? normalizeDateYMD(args.newDate) : toISTDateYMD(existingBill.date);
      const nextItems = Array.isArray(args.items) && args.items.length > 0
        ? args.items.map((it) => {
            const qty = Number(it.qty || 1);
            const unitPrice = Number(it.price || 0);
            return {
              description: it.description,
              qty,
              unitPrice,
              price: unitPrice,
              subtotal: qty * unitPrice,
              total: qty * unitPrice,
            };
          })
        : existingBill.items || [];

      const grossAmount =
        nextItems.length > 0
          ? nextItems.reduce((s, it) => s + (Number(it.subtotal ?? it.total ?? it.price) || 0), 0)
          : Number(existingBill.grossAmount ?? existingBill.amount) || 0;
      const discount =
        args.discount !== undefined && args.discount !== null
          ? Number(args.discount)
          : Number(existingBill.discountAmount ?? existingBill.discount) || 0;
      const grandTotal = Math.max(0, grossAmount - discount);

      let nextInstallments = (existingBill.installments || []).map((inst) => ({
        date: toISTDateYMD(inst.date),
        amount: Number(inst.amount || 0),
        paymentMethod: inst.paymentMethod || 'Cash',
        notes: inst.notes || '',
        receiptNumber: inst.receiptNumber || '',
      }));

      if (args.addPayment && Number(args.addPayment.amount) > 0) {
        nextInstallments.push({
          date: normalizeDateYMD(args.addPayment.date || newBillDate),
          amount: Number(args.addPayment.amount),
          paymentMethod: normalizeBillPaymentMethod(args.addPayment.paymentMethod || 'Cash'),
          notes: args.addPayment.notes || '',
        });
      } else if (args.paidAmount !== undefined && args.paidAmount !== null) {
        const targetPaid = Math.min(grandTotal, Math.max(0, Number(args.paidAmount)));
        const payMode = normalizeBillPaymentMethod(args.paymentMethod || existingBill.paymentMethod || 'Cash');
        nextInstallments =
          targetPaid > 0
            ? [
                {
                  date: newBillDate,
                  amount: targetPaid,
                  paymentMethod: payMode === 'N/A' ? 'Cash' : payMode,
                  notes: 'Updated payment',
                },
              ]
            : [];
      } else if (args.status === 'Paid') {
        const currentPaid = nextInstallments.reduce((s, i) => s + i.amount, 0);
        const remaining = Math.max(0, grandTotal - currentPaid);
        if (remaining > 0) {
          const payMode = normalizeBillPaymentMethod(args.paymentMethod || existingBill.paymentMethod || 'Cash');
          nextInstallments.push({
            date: getTodayISTDate(),
            amount: remaining,
            paymentMethod: payMode === 'N/A' ? 'Cash' : payMode,
            notes: 'Marked Paid',
          });
        }
      }

      const paidAmount = Math.min(
        grandTotal,
        nextInstallments.reduce((s, inst) => s + inst.amount, 0)
      );
      const dueAmount = Math.max(0, grandTotal - paidAmount);

      let resolvedMode = args.paymentMethod
        ? normalizeBillPaymentMethod(args.paymentMethod)
        : existingBill.paymentMethod || 'N/A';

      const instModes = [...new Set(nextInstallments.map((i) => i.paymentMethod).filter((m) => m && m !== 'N/A'))];
      if (instModes.length > 1) resolvedMode = 'Multiple';
      else if (instModes.length === 1) resolvedMode = instModes[0];

      const nextStatus =
        args.status === 'Pending' && paidAmount === 0
          ? 'Pending'
          : dueAmount === 0 && grandTotal > 0
          ? 'Paid'
          : paidAmount > 0
          ? 'Due'
          : 'Pending';

      const draftData = {
        billMongoId: existingBill._id.toString(),
        billId: existingBill.billId,
        patientName: existingBill.patientName,
        previous: {
          date: toISTDateYMD(existingBill.date),
          amount: existingBill.amount,
          paidAmount: existingBill.paidAmount || 0,
          dueAmount: existingBill.dueAmount || 0,
          status: existingBill.status,
          paymentMethod: existingBill.paymentMethod,
        },
        billDate: newBillDate,
        items: nextItems,
        discount,
        grossAmount,
        grandTotal,
        paidAmount,
        dueAmount,
        status: nextStatus,
        paymentMethod: resolvedMode,
        installments: nextInstallments,
        notes: args.notes !== undefined ? args.notes : existingBill.notes || '',
      };

      setDraft({
        type: 'bill_update',
        title: `Update Bill ${existingBill.billId} — ${existingBill.patientName}`,
        data: draftData,
        summary: `Update ${existingBill.billId}: Date ${newBillDate}, Total ₹${grandTotal}, Paid ₹${paidAmount}, Due ₹${dueAmount} (${resolvedMode})`,
        createdAt: Date.now(),
      });

      return {
        status: 'PENDING_CONFIRMATION',
        draft: draftData,
        instruction:
          'Read back the updated bill details (date, total, paid amount, pending amount, and payment mode) to the doctor and ask for confirmation before calling confirm_update_bill.',
      };
    }

    case 'confirm_update_bill': {
      const draft = sessionState.pendingDraft;
      if (!draft || draft.type !== 'bill_update') {
        return { error: 'No pending bill update draft found.' };
      }
      const d = draft.data;
      const bill = await Billing.findOne({ _id: d.billMongoId, organizationId });
      if (!bill) {
        return { error: 'Target bill no longer exists.' };
      }

      const baseRcpt = bill.receiptNumber || `RCPT-${String(bill.billId || '').replace(/\D/g, '') || '1001'}`;
      bill.date = ymdToNoonISTDate(d.billDate);
      bill.appointmentDate = d.billDate;
      bill.items = d.items;
      bill.grossAmount = d.grossAmount;
      bill.discountAmount = d.discount;
      bill.discount = d.discount;
      bill.taxableAmount = d.grandTotal;
      bill.amount = d.grandTotal;
      bill.grandTotal = d.grandTotal;
      bill.paidAmount = d.paidAmount;
      bill.dueAmount = d.dueAmount;
      bill.status = d.status;
      bill.paymentMethod = d.paymentMethod;
      bill.notes = d.notes;
      bill.installments = (d.installments || []).map((inst, idx, arr) => ({
        date: ymdToNoonISTDate(inst.date || d.billDate),
        amount: Number(inst.amount),
        paymentMethod: inst.paymentMethod || 'Cash',
        receiptNumber: inst.receiptNumber || (arr.length > 1 ? `${baseRcpt}-${idx + 1}` : baseRcpt),
        procedureName: inst.procedureName || '',
        notes: inst.notes || '',
      }));
      bill.invoiceUrl = undefined;
      bill.invoiceS3Key = undefined;
      bill.storageProvider = undefined;

      await bill.save();

      if (bill.appointmentId) {
        await syncAppointmentPaymentStatus(bill.appointmentId, bill.status);
      }

      clearDraft();
      emitToClient('oviaan:action_result', {
        type: 'bill_updated',
        message: `Updated ${bill.billId}: ₹${bill.amount} (Paid ₹${bill.paidAmount}, Due ₹${bill.dueAmount})`,
        billId: bill.billId,
        billMongoId: bill._id.toString(),
      });
      await broadcastClinicUpdate(
        'billing',
        'Billing Updated',
        `Updated ${bill.billId}: ₹${bill.amount} (Paid ₹${bill.paidAmount}, Due ₹${bill.dueAmount})`,
        'info'
      );

      return {
        success: true,
        billId: bill.billId,
        billDate: d.billDate,
        amount: bill.amount,
        paidAmount: bill.paidAmount,
        dueAmount: bill.dueAmount,
        status: bill.status,
        paymentMethod: bill.paymentMethod,
      };
    }

    case 'get_expenses_summary': {
      const requestedType = args.expenseType && args.expenseType !== 'all'
        ? normalizeExpenseType(args.expenseType)
        : 'all';
      const range = resolvePeriodRange({
        period: args.period,
        date: args.date,
        startDate: args.startDate,
        endDate: args.endDate,
        defaultPeriod: 'all',
      });
      const limit = Math.min(Number(args.limit) || 12, 30);

      const baseQuery = { organizationId: buildOrgFilter(organizationId) };
      const dateMatch = (dateField) => {
        if (!range.startObj || !range.endObj) return {};
        return { [dateField]: { $gte: range.startObj, $lte: range.endObj } };
      };

      const [eqList, consList, labList, otherList] = await Promise.all([
        requestedType === 'all' || requestedType === 'equipment'
          ? DentalEquipmentExpense.find({ ...baseQuery, ...dateMatch('purchaseDate') }).sort({ purchaseDate: -1 }).lean()
          : [],
        requestedType === 'all' || requestedType === 'consumer_products'
          ? DentalConsumerProductExpense.find({ ...baseQuery, ...dateMatch('purchaseDate') }).sort({ purchaseDate: -1 }).lean()
          : [],
        requestedType === 'all' || requestedType === 'lab'
          ? DentalLabExpense.find({ ...baseQuery, ...dateMatch('sentDate') }).sort({ sentDate: -1 }).lean()
          : [],
        requestedType === 'all' || requestedType === 'other'
          ? OtherExpense.find({ ...baseQuery, ...dateMatch('purchaseDate') }).sort({ purchaseDate: -1 }).lean()
          : [],
      ]);

      const sumTotal = (arr) => arr.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0);
      const sumPending = (arr) =>
        arr.reduce((s, e) => s + (e.paymentStatus && e.paymentStatus !== 'Paid' ? (Number(e.totalAmount) || 0) : 0), 0);

      const equipmentTotal = sumTotal(eqList);
      const consumerTotal = sumTotal(consList);
      const labTotal = sumTotal(labList);
      const otherTotal = sumTotal(otherList);
      const grandTotal = equipmentTotal + consumerTotal + labTotal + otherTotal;
      const pendingVendorTotal = sumPending(eqList) + sumPending(consList) + sumPending(labList) + sumPending(otherList);

      const pct = (val) => (grandTotal > 0 ? Number(((val / grandTotal) * 100).toFixed(1)) : 0);

      const combined = [
        ...eqList.map((e) => ({
          expenseType: 'Dental Equipment',
          name: e.equipmentName,
          date: toISTDateYMD(e.purchaseDate),
          totalAmount: Number(e.totalAmount) || 0,
          paymentStatus: e.paymentStatus,
          paymentMethod: e.paymentMethod,
          vendor: e.vendor || '',
        })),
        ...consList.map((e) => ({
          expenseType: 'Consumable Products',
          name: e.productName,
          date: toISTDateYMD(e.purchaseDate),
          totalAmount: Number(e.totalAmount) || 0,
          paymentStatus: e.paymentStatus,
          paymentMethod: e.paymentMethod,
          vendor: e.vendor || '',
        })),
        ...labList.map((e) => ({
          expenseType: 'Lab Expenses',
          name: `${e.labName}${e.treatmentType || e.workType ? ` (${e.treatmentType || e.workType})` : ''}`,
          date: toISTDateYMD(e.sentDate || e.createdAt),
          totalAmount: Number(e.totalAmount) || 0,
          paymentStatus: e.paymentStatus,
          paymentMethod: e.paymentMethod,
          vendor: e.labName || '',
        })),
        ...otherList.map((e) => ({
          expenseType: 'More Expenses',
          name: `${e.expenseName}${e.category ? ` (${e.category})` : ''}`,
          date: toISTDateYMD(e.purchaseDate),
          totalAmount: Number(e.totalAmount) || 0,
          paymentStatus: e.paymentStatus,
          paymentMethod: e.paymentMethod,
          vendor: e.vendor || '',
        })),
      ];

      const recentExpenses = [...combined]
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, limit);
      const topExpenses = [...combined]
        .sort((a, b) => b.totalAmount - a.totalAmount)
        .slice(0, 5);

      return {
        periodLabel: range.label,
        startDate: range.startYMD,
        endDate: range.endYMD,
        equipmentTotal,
        consumerTotal,
        labTotal,
        otherTotal,
        grandTotal,
        pendingVendorTotal,
        categorySharesPct: {
          equipment: pct(equipmentTotal),
          consumerProducts: pct(consumerTotal),
          lab: pct(labTotal),
          other: pct(otherTotal),
        },
        count: combined.length,
        topExpenses,
        recentExpenses,
      };
    }

    case 'prepare_expense': {
      const expenseType = normalizeExpenseType(args.expenseType);
      const name = String(args.name || '').trim();
      if (!name) {
        return { error: 'Expense name (or Lab name for lab expenses) is required.' };
      }

      const quantity = Math.max(1, Number(args.quantity || 1));
      const gstAmount = Math.max(0, Number(args.gstAmount || 0));
      let unitPrice = args.unitPrice !== undefined && args.unitPrice !== null ? Number(args.unitPrice) : null;

      if ((unitPrice === null || isNaN(unitPrice)) && args.totalAmount !== undefined && args.totalAmount !== null) {
        const netBeforeGst = Math.max(0, Number(args.totalAmount) - gstAmount);
        unitPrice = Number((netBeforeGst / quantity).toFixed(2));
      }

      if (unitPrice === null || isNaN(unitPrice) || unitPrice < 0) {
        return { error: 'Please ask the doctor for the expense amount or unit price in rupees.' };
      }

      const totalAmount = Number(((quantity * unitPrice) + gstAmount).toFixed(2));
      const dateYMD = normalizeDateYMD(args.date);
      const paymentStatus = normalizeExpensePaymentStatus(args.paymentStatus || 'Paid');
      const paymentMethod = normalizeExpensePaymentMethod(args.paymentMethod || 'Cash');

      const draftData = {
        expenseType,
        expenseTypeLabel: EXPENSE_TYPE_LABELS[expenseType],
        name,
        category: args.category || (expenseType === 'other' ? 'Other' : ''),
        date: dateYMD,
        quantity,
        unitPrice,
        gstAmount,
        totalAmount,
        vendor: args.vendor || '',
        brand: args.brand || '',
        modelNumber: args.modelNumber || '',
        invoiceNumber: args.invoiceNumber || '',
        unit: args.unit || '',
        batchNumber: args.batchNumber || '',
        expiryDate: args.expiryDate ? normalizeDateYMD(args.expiryDate) : '',
        warrantyExpiryDate: args.warrantyExpiryDate ? normalizeDateYMD(args.warrantyExpiryDate) : '',
        treatmentType: args.treatmentType || '',
        workDescription: args.workDescription || '',
        labTechnician: args.labTechnician || '',
        patientName: args.patientName || sessionState.activePatient?.fullName || '',
        doctorName: args.doctorName || '',
        expectedDeliveryDate: args.expectedDeliveryDate ? normalizeDateYMD(args.expectedDeliveryDate) : '',
        paymentMethod,
        paymentStatus,
        notes: args.notes || '',
      };

      setDraft({
        type: 'expense',
        title: `${draftData.expenseTypeLabel} — ${name}`,
        data: draftData,
        summary: `${draftData.expenseTypeLabel}: ${name}, ₹${totalAmount} on ${dateYMD} (${paymentStatus} via ${paymentMethod})`,
        createdAt: Date.now(),
      });

      return {
        status: 'PENDING_CONFIRMATION',
        draft: draftData,
        instruction:
          'Read back the expense category/type, name, date, total amount in rupees, and payment status/mode concisely, and ask the doctor to confirm saving it.',
      };
    }

    case 'confirm_create_expense': {
      const draft = sessionState.pendingDraft;
      if (!draft || draft.type !== 'expense') {
        return { error: 'No pending expense draft found. Prepare it first.' };
      }
      const d = draft.data;
      const dateObj = ymdToNoonISTDate(d.date);
      let savedDoc = null;

      if (d.expenseType === 'equipment') {
        savedDoc = await DentalEquipmentExpense.create({
          organizationId,
          equipmentName: d.name,
          brand: d.brand || undefined,
          modelNumber: d.modelNumber || undefined,
          vendor: d.vendor || undefined,
          purchaseDate: dateObj,
          invoiceNumber: d.invoiceNumber || undefined,
          warrantyExpiryDate: d.warrantyExpiryDate ? ymdToNoonISTDate(d.warrantyExpiryDate) : undefined,
          quantity: d.quantity,
          unitPrice: d.unitPrice,
          gstAmount: d.gstAmount,
          totalAmount: d.totalAmount,
          paymentMethod: d.paymentMethod,
          paymentStatus: d.paymentStatus,
          notes: d.notes || undefined,
          createdBy: user?._id,
        });
      } else if (d.expenseType === 'consumer_products') {
        savedDoc = await DentalConsumerProductExpense.create({
          organizationId,
          productName: d.name,
          category: d.category || undefined,
          brand: d.brand || undefined,
          vendor: d.vendor || undefined,
          supplier: d.vendor || undefined,
          batchNumber: d.batchNumber || undefined,
          expiryDate: d.expiryDate ? ymdToNoonISTDate(d.expiryDate) : undefined,
          quantity: d.quantity,
          quantityPurchased: d.quantity,
          unit: d.unit || undefined,
          unitPrice: d.unitPrice,
          gstAmount: d.gstAmount,
          totalAmount: d.totalAmount,
          purchaseDate: dateObj,
          paymentMethod: d.paymentMethod,
          paymentStatus: d.paymentStatus,
          notes: d.notes || undefined,
          createdBy: user?._id,
        });
      } else if (d.expenseType === 'lab') {
        savedDoc = await DentalLabExpense.create({
          organizationId,
          labName: d.name,
          labTechnician: d.labTechnician || undefined,
          patientName: d.patientName || undefined,
          doctorName: d.doctorName || undefined,
          workType: d.treatmentType || '',
          treatmentType: d.treatmentType || undefined,
          workDescription: d.workDescription || undefined,
          sentDate: dateObj,
          expectedDeliveryDate: d.expectedDeliveryDate ? ymdToNoonISTDate(d.expectedDeliveryDate) : undefined,
          quantity: d.quantity,
          cost: d.unitPrice,
          labCharges: d.unitPrice,
          gstAmount: d.gstAmount,
          totalAmount: d.totalAmount,
          paymentMethod: d.paymentMethod,
          paymentStatus: d.paymentStatus,
          paymentDate: d.paymentStatus === 'Paid' ? dateObj : undefined,
          notes: d.notes || undefined,
          createdBy: user?._id,
        });
      } else {
        savedDoc = await OtherExpense.create({
          organizationId,
          expenseName: d.name,
          category: d.category || 'Other',
          vendor: d.vendor || undefined,
          purchaseDate: dateObj,
          invoiceNumber: d.invoiceNumber || undefined,
          quantity: d.quantity,
          unitPrice: d.unitPrice,
          gstAmount: d.gstAmount,
          totalAmount: d.totalAmount,
          paymentMethod: d.paymentMethod,
          paymentStatus: d.paymentStatus,
          notes: d.notes || undefined,
          createdBy: user?._id,
        });
      }

      clearDraft();
      emitToClient('oviaan:action_result', {
        type: 'expense_created',
        expenseType: d.expenseType,
        message: `${d.expenseTypeLabel} saved: ${d.name} (₹${d.totalAmount})`,
        expenseId: savedDoc._id.toString(),
      });
      await broadcastClinicUpdate(
        'expense',
        'Expense Added',
        `${d.expenseTypeLabel}: ${d.name} (₹${d.totalAmount}, ${d.paymentStatus})`,
        'info'
      );

      return {
        success: true,
        expenseId: savedDoc._id.toString(),
        expenseType: d.expenseTypeLabel,
        name: d.name,
        totalAmount: d.totalAmount,
        date: d.date,
        paymentStatus: d.paymentStatus,
        paymentMethod: d.paymentMethod,
      };
    }

    case 'get_appointments_calendar': {
      const range = resolvePeriodRange({
        period: args.period,
        date: args.date,
        startDate: args.startDate,
        endDate: args.endDate,
        month: args.month,
        defaultPeriod: 'this_week',
      });
      const appts = await fetchUnifiedAppointments({
        organizationId,
        startYMD: range.startYMD,
        endYMD: range.endYMD,
        doctorName: args.doctorName,
        status: args.status || 'all',
        includeCancelled: true,
      });

      const statusBreakdown = {};
      const doctorBreakdown = {};
      const dateBreakdown = {};
      for (const a of appts) {
        statusBreakdown[a.status] = (statusBreakdown[a.status] || 0) + 1;
        doctorBreakdown[a.doctorName] = (doctorBreakdown[a.doctorName] || 0) + 1;
        if (a.date) dateBreakdown[a.date] = (dateBreakdown[a.date] || 0) + 1;
      }

      const limit = Math.min(Number(args.limit) || 30, 60);
      return {
        periodLabel: range.label,
        startDate: range.startYMD,
        endDate: range.endYMD,
        totalCount: appts.length,
        statusBreakdown,
        doctorBreakdown,
        dateBreakdown,
        appointments: appts.slice(0, limit),
      };
    }

    case 'get_clinic_analytics_dashboard': {
      const orgFilter = buildOrgFilter(organizationId);
      const range = resolvePeriodRange({
        period: args.period,
        startDate: args.startDate,
        endDate: args.endDate,
        defaultPeriod: 'this_month',
      });

      const todayYMD = getTodayISTDate();
      const { start: todayStart, end: todayEnd } = getISTDayRange(todayYMD);
      const thisMonthRange = resolvePeriodRange({ period: 'this_month' });

      const billingDateMatch = range.startObj && range.endObj
        ? { date: { $gte: range.startObj, $lte: range.endObj } }
        : {};
      const expDateMatch = (field) =>
        range.startObj && range.endObj ? { [field]: { $gte: range.startObj, $lte: range.endObj } } : {};

      const paidAmountExpr = {
        $ifNull: [
          '$paidAmount',
          { $cond: [{ $eq: ['$status', 'Paid'] }, { $ifNull: ['$amount', '$grandTotal'] }, 0] },
        ],
      };
      const dueAmountExpr = {
        $max: [
          0,
          {
            $ifNull: [
              '$dueAmount',
              {
                $cond: [
                  { $eq: ['$status', 'Paid'] },
                  0,
                  {
                    $subtract: [
                      { $ifNull: ['$amount', '$grandTotal'] },
                      { $ifNull: ['$paidAmount', 0] },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      const [
        periodBillingAgg,
        todayRevenueAgg,
        thisMonthRevenueAgg,
        allTimePendingAgg,
        paymentModeAgg,
        topPendingBills,
        allPeriodAppts,
        allHistoryAppts,
        allPatients,
        clinicDoctors,
        eqPeriod,
        consPeriod,
        labPeriod,
        otherPeriod,
        batches,
        overdueRemindersCount,
      ] = await Promise.all([
        Billing.aggregate([
          { $match: { organizationId: orgFilter, ...billingDateMatch, status: { $nin: ['Cancelled', 'Dead'] } } },
          {
            $group: {
              _id: null,
              totalBilled: { $sum: { $ifNull: ['$amount', '$grandTotal'] } },
              collected: { $sum: paidAmountExpr },
              pending: { $sum: dueAmountExpr },
              billCount: { $sum: 1 },
            },
          },
        ]),
        Billing.aggregate([
          { $match: { organizationId: orgFilter, date: { $gte: todayStart, $lte: todayEnd }, status: { $nin: ['Cancelled', 'Dead'] } } },
          { $group: { _id: null, collected: { $sum: paidAmountExpr }, billCount: { $sum: 1 } } },
        ]),
        Billing.aggregate([
          {
            $match: {
              organizationId: orgFilter,
              date: { $gte: thisMonthRange.startObj, $lte: thisMonthRange.endObj },
              status: { $nin: ['Cancelled', 'Dead'] },
            },
          },
          { $group: { _id: null, collected: { $sum: paidAmountExpr } } },
        ]),
        Billing.aggregate([
          { $match: { organizationId: orgFilter, status: { $in: ['Pending', 'Partially Paid', 'Overdue'] } } },
          { $group: { _id: null, totalPending: { $sum: dueAmountExpr }, count: { $sum: 1 } } },
        ]),
        Billing.aggregate([
          { $match: { organizationId: orgFilter, ...billingDateMatch, status: { $nin: ['Cancelled', 'Dead'] } } },
          { $group: { _id: { $ifNull: ['$paymentMethod', 'Pending'] }, amount: { $sum: paidAmountExpr }, count: { $sum: 1 } } },
          { $sort: { amount: -1 } },
        ]),
        Billing.find({ organizationId: orgFilter, status: { $in: ['Pending', 'Partially Paid', 'Overdue'] } })
          .sort({ dueAmount: -1, amount: -1 })
          .limit(5)
          .select('billId patientId patientName amount paidAmount dueAmount date status')
          .lean(),
        fetchUnifiedAppointments({
          organizationId,
          startYMD: range.startYMD,
          endYMD: range.endYMD,
          includeCancelled: true,
        }),
        fetchUnifiedAppointments({
          organizationId,
          includeCancelled: false,
        }),
        Patient.find({ organizationId: orgFilter })
          .select('_id patientId fullName firstName lastName mobile createdAt')
          .lean(),
        Doctor.find({ organizationId: orgFilter, status: { $nin: ['Inactive', 'Rejected'] } })
          .select('_id doctorId name firstName lastName fee')
          .lean(),
        DentalEquipmentExpense.find({ organizationId: orgFilter, ...expDateMatch('purchaseDate') }).lean(),
        DentalConsumerProductExpense.find({ organizationId: orgFilter, ...expDateMatch('purchaseDate') }).lean(),
        DentalLabExpense.find({ organizationId: orgFilter, ...expDateMatch('sentDate') }).lean(),
        OtherExpense.find({ organizationId: orgFilter, ...expDateMatch('purchaseDate') }).lean(),
        MedicineBatch.find({ organizationId: orgFilter, status: 'Active' })
          .select('stockQuantity purchasePrice expiryDate')
          .lean(),
        FollowUpReminder.countDocuments({
          organizationId: orgFilter,
          status: 'PENDING',
          reminderAt: { $lt: new Date() },
        }),
      ]);

      const periodRevenue = periodBillingAgg[0]?.collected || 0;
      const periodBilled = periodBillingAgg[0]?.totalBilled || 0;
      const periodPendingDues = periodBillingAgg[0]?.pending || 0;
      const periodBillCount = periodBillingAgg[0]?.billCount || 0;
      const todayRevenue = todayRevenueAgg[0]?.collected || 0;
      const thisMonthRevenue = thisMonthRevenueAgg[0]?.collected || 0;
      const allTimePendingDues = allTimePendingAgg[0]?.totalPending || 0;
      const unpaidBillsCount = allTimePendingAgg[0]?.count || 0;

      const sumExp = (list) => list.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0);
      const sumUnpaidExp = (list) =>
        list.reduce((s, e) => s + (e.paymentStatus && e.paymentStatus !== 'Paid' ? (Number(e.totalAmount) || 0) : 0), 0);

      const eqTotal = sumExp(eqPeriod);
      const consTotal = sumExp(consPeriod);
      const labTotal = sumExp(labPeriod);
      const otherTotal = sumExp(otherPeriod);
      const periodExpenses = eqTotal + consTotal + labTotal + otherTotal;
      const unpaidVendorExpenses = sumUnpaidExp(eqPeriod) + sumUnpaidExp(consPeriod) + sumUnpaidExp(labPeriod) + sumUnpaidExp(otherPeriod);
      const netProfit = Number((periodRevenue - periodExpenses).toFixed(2));
      const profitMarginPct = periodRevenue > 0 ? Number(((netProfit / periodRevenue) * 100).toFixed(1)) : 0;

      // Appointment breakdown & cancellation rate
      const apptStatusCounts = {};
      const visitTypeCounts = {};
      const doctorApptCounts = {};
      for (const a of allPeriodAppts) {
        apptStatusCounts[a.status] = (apptStatusCounts[a.status] || 0) + 1;
        visitTypeCounts[a.visitType] = (visitTypeCounts[a.visitType] || 0) + 1;
        doctorApptCounts[a.doctorName] = (doctorApptCounts[a.doctorName] || 0) + 1;
      }
      const cancelledCount = apptStatusCounts.cancelled || 0;
      const cancellationRatePct = allPeriodAppts.length > 0
        ? Number(((cancelledCount / allPeriodAppts.length) * 100).toFixed(1))
        : 0;

      // Doctor revenue in period
      const doctorRevAgg = await Billing.aggregate([
        { $match: { organizationId: orgFilter, ...billingDateMatch, status: { $nin: ['Cancelled', 'Dead'] } } },
        { $group: { _id: { $ifNull: ['$doctorName', 'Clinic'] }, revenue: { $sum: paidAmountExpr }, bills: { $sum: 1 } } },
        { $sort: { revenue: -1 } },
      ]);
      const doctorPerformance = clinicDoctors.map((doc) => {
        const docName = doc.name || `${doc.firstName || ''} ${doc.lastName || ''}`.trim();
        const revRow = doctorRevAgg.find((r) => (r._id || '').toLowerCase() === docName.toLowerCase());
        return {
          doctorName: docName,
          appointmentsInPeriod: doctorApptCounts[docName] || 0,
          revenueInPeriod: revRow?.revenue || 0,
        };
      });

      // Regular / repeat patients computed across appointment history + patient billing spend
      const visitCountByPatientKey = {};
      const lastVisitByPatientKey = {};
      const patientNameByKey = {};
      for (const a of allHistoryAppts) {
        const key = a.patientId || a.phone || (a.patientName || '').toLowerCase();
        if (!key) continue;
        visitCountByPatientKey[key] = (visitCountByPatientKey[key] || 0) + 1;
        if (a.patientName && !patientNameByKey[key]) patientNameByKey[key] = a.patientName;
        if (a.date && (!lastVisitByPatientKey[key] || a.date > lastVisitByPatientKey[key])) {
          lastVisitByPatientKey[key] = a.date;
        }
      }

      const spendByPatientKey = {};
      const billCountByPatientKey = {};
      const allPaidBills = await Billing.aggregate([
        { $match: { organizationId: orgFilter, status: { $nin: ['Cancelled', 'Dead'] } } },
        {
          $group: {
            _id: '$patientId',
            patientName: { $first: '$patientName' },
            totalSpent: { $sum: paidAmountExpr },
            billCount: { $sum: 1 },
          },
        },
      ]);
      for (const b of allPaidBills) {
        if (!b._id) continue;
        spendByPatientKey[b._id] = b.totalSpent || 0;
        billCountByPatientKey[b._id] = b.billCount || 0;
        if (!patientNameByKey[b._id] && b.patientName) patientNameByKey[b._id] = b.patientName;
      }

      const regularPatientsList = [];
      let repeatPatientsCount = 0;
      for (const p of allPatients) {
        const keys = [p.patientId, p._id?.toString(), p.mobile].filter(Boolean);
        let visits = 0;
        let lastVisit = '';
        let spent = 0;
        for (const k of keys) {
          visits = Math.max(visits, visitCountByPatientKey[k] || 0);
          spent = Math.max(spent, spendByPatientKey[k] || 0);
          if (lastVisitByPatientKey[k] && lastVisitByPatientKey[k] > lastVisit) lastVisit = lastVisitByPatientKey[k];
        }
        visits = Math.max(visits, billCountByPatientKey[p.patientId] || 0);
        if (visits >= 2) repeatPatientsCount += 1;
        if (visits >= 1 || spent > 0) {
          regularPatientsList.push({
            patientId: p.patientId,
            name: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim(),
            phone: p.mobile || '',
            visitCount: visits,
            totalSpent: spent,
            lastVisitDate: lastVisit || toISTDateYMD(p.createdAt),
          });
        }
      }
      regularPatientsList.sort((a, b) => b.visitCount - a.visitCount || b.totalSpent - a.totalSpent);

      const newPatientsInPeriod = range.startObj && range.endObj
        ? allPatients.filter((p) => p.createdAt >= range.startObj && p.createdAt <= range.endObj).length
        : allPatients.length;
      const retentionRatePct = allPatients.length > 0
        ? Number(((repeatPatientsCount / allPatients.length) * 100).toFixed(1))
        : 0;

      // Pharmacy alerts summary
      const now = new Date();
      const soon = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
      let pharmacyStockValue = 0;
      let lowStockBatches = 0;
      let expiringSoonBatches = 0;
      for (const b of batches) {
        pharmacyStockValue += (Number(b.stockQuantity) || 0) * (Number(b.purchasePrice) || 0);
        if ((Number(b.stockQuantity) || 0) < 10) lowStockBatches += 1;
        if (b.expiryDate && new Date(b.expiryDate) <= soon && new Date(b.expiryDate) >= now) expiringSoonBatches += 1;
      }

      // Actionable recommendations
      const recommendations = [];
      if (allTimePendingDues > 0) {
        recommendations.push(`₹${allTimePendingDues.toLocaleString('en-IN')} is pending across ${unpaidBillsCount} unpaid bills — following up with top due patients will improve cash flow.`);
      }
      if (periodExpenses > 0) {
        const cats = [
          { name: 'Dental Equipment', amt: eqTotal },
          { name: 'Consumable Products', amt: consTotal },
          { name: 'Lab Expenses', amt: labTotal },
          { name: 'More Expenses', amt: otherTotal },
        ].sort((a, b) => b.amt - a.amt);
        if (cats[0].amt > 0) {
          const share = Number(((cats[0].amt / periodExpenses) * 100).toFixed(0));
          recommendations.push(`${cats[0].name} is your largest expense (${share}% of expenses, ₹${cats[0].amt.toLocaleString('en-IN')}). Negotiating bulk/vendor rates there saves the most.`);
        }
      }
      if (cancellationRatePct > 15) {
        recommendations.push(`Appointment cancellation rate is ${cancellationRatePct}% — sending WhatsApp confirmation reminders 24 hours prior can cut no-shows.`);
      }
      if (retentionRatePct < 25 && allPatients.length >= 10) {
        recommendations.push(`Repeat patient rate is ${retentionRatePct}% — scheduling 6-month dental/follow-up reminders can increase repeat visits.`);
      }
      if (overdueRemindersCount > 0) {
        recommendations.push(`${overdueRemindersCount} follow-up reminders are overdue — clearing these call-backs brings patients back in.`);
      }
      if (lowStockBatches > 0 || expiringSoonBatches > 0) {
        recommendations.push(`Pharmacy check: ${lowStockBatches} low-stock batches and ${expiringSoonBatches} batches expiring within 90 days.`);
      }

      return {
        periodLabel: range.label,
        startDate: range.startYMD,
        endDate: range.endYMD,
        overview: {
          todayRevenue,
          thisMonthRevenue,
          periodBilled,
          periodRevenue,
          periodPendingDues,
          allTimePendingDues,
          unpaidBillsCount,
          periodBillCount,
          totalPatients: allPatients.length,
          newPatientsInPeriod,
          repeatPatientsCount,
          retentionRatePct,
          totalAppointmentsInPeriod: allPeriodAppts.length,
          cancellationRatePct,
          overdueRemindersCount,
        },
        profitability: {
          periodRevenue,
          periodExpenses,
          netProfit,
          profitMarginPct,
          expenseBreakdown: {
            equipment: eqTotal,
            consumerProducts: consTotal,
            lab: labTotal,
            other: otherTotal,
          },
          unpaidVendorExpenses,
        },
        paymentModes: paymentModeAgg.map((m) => ({ mode: m._id, amount: m.amount, count: m.count })),
        topPendingDuesPatients: topPendingBills.map((b) => ({
          billId: b.billId,
          patientId: b.patientId,
          patientName: b.patientName,
          dueAmount: b.dueAmount ?? Math.max(0, (b.amount || 0) - (b.paidAmount || 0)),
          date: toISTDateYMD(b.date),
        })),
        appointments: {
          statusBreakdown: apptStatusCounts,
          visitTypeCounts,
        },
        doctorPerformance,
        topRegularPatients: regularPatientsList.filter((p) => p.visitCount >= 2).slice(0, 10),
        topPatientsBySpend: [...regularPatientsList].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 5),
        pharmacySummary: {
          inventoryValue: Math.round(pharmacyStockValue),
          lowStockBatches,
          expiringSoonBatches,
        },
        recommendations,
      };
    }

    case 'get_patient_full_profile': {
      const resolved = await resolvePatientForAction(sessionState, organizationId, args.patientQuery);
      if (resolved.ambiguous) {
        return {
          needsClarification: true,
          message: 'Multiple patients matched. Ask the doctor which one they mean.',
          matches: resolved.matches.map((m) => ({
            patientId: m.patientId,
            name: m.fullName,
            age: m.age,
            phone: m.mobile,
          })),
        };
      }
      const patient = resolved.patient;
      if (!patient) {
        return { error: 'Please tell me which patient to inspect.' };
      }

      const orgFilter = buildOrgFilter(organizationId);
      const patientKeys = [patient.patientId, patient._id?.toString()].filter(Boolean);
      const billQuery = {
        organizationId: orgFilter,
        patientId: { $in: patientKeys },
        status: { $nin: ['Cancelled', 'Dead'] },
      };

      const [patientDoc, appts, bills, rxRecords, clinicalNotes, treatments, reminders] = await Promise.all([
        Patient.findById(patient._id).lean(),
        fetchUnifiedAppointments({ organizationId, includeCancelled: true }),
        Billing.find(billQuery).sort({ date: -1 }).limit(15).lean(),
        MedicalRecord.find({ organizationId: orgFilter, patientId: { $in: patientKeys }, type: 'Prescription' })
          .sort({ date: -1, createdAt: -1 })
          .limit(5)
          .lean(),
        PatientClinicalNote.find(
          appendAndCondition({ organizationId: orgFilter, patientId: patient._id, isDeleted: false }, CLINICAL_ONLY_FILTER)
        )
          .sort({ createdAt: -1 })
          .limit(8)
          .lean(),
        DentalTreatment.find({ organizationId: orgFilter, patientId: { $in: [patient._id, patient.patientId] } })
          .sort({ date: -1 })
          .limit(8)
          .lean(),
        FollowUpReminder.find({ organizationId: orgFilter, patientId: patient._id })
          .sort({ reminderAt: -1 })
          .limit(5)
          .lean(),
      ]);

      const patientAppts = appts
        .filter((a) => patientKeys.includes(a.patientId) || (patient.mobile && a.phone === patient.mobile))
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 10);

      let totalPaid = 0;
      let totalPending = 0;
      for (const b of bills) {
        const amt = b.amount ?? b.grandTotal ?? 0;
        const paid = b.paidAmount ?? (b.status === 'Paid' ? amt : 0);
        const due = b.dueAmount ?? Math.max(0, amt - paid);
        totalPaid += paid;
        totalPending += due;
      }

      return {
        patient: {
          _id: patientDoc?._id?.toString(),
          patientId: patientDoc?.patientId,
          name: patientDoc?.fullName || `${patientDoc?.firstName || ''} ${patientDoc?.lastName || ''}`.trim(),
          age: patientDoc?.age,
          ageType: patientDoc?.ageType,
          gender: patientDoc?.gender,
          phone: patientDoc?.mobile,
          email: patientDoc?.email || '',
          bloodGroup: patientDoc?.bloodGroup || '',
          allergies: patientDoc?.allergies || [],
          medicalHistory: patientDoc?.medicalHistory || '',
          registeredOn: toISTDateYMD(patientDoc?.createdAt),
        },
        billingSummary: {
          billCount: bills.length,
          totalPaid,
          totalPending,
          recentBills: bills.slice(0, 6).map(formatBillSummary),
        },
        appointmentsCount: patientAppts.length,
        recentAppointments: patientAppts,
        recentPrescriptions: rxRecords.map((r) => ({
          date: toISTDateYMD(r.date || r.createdAt),
          doctorName: r.doctorName,
          title: r.title,
          description: r.description,
        })),
        recentNotes: clinicalNotes.map((n) => ({
          date: n.appointmentDate || toISTDateYMD(n.createdAt),
          title: n.title || 'Clinical Note',
          noteType: n.noteType,
          priority: n.priority,
          note: n.note,
        })),
        dentalTreatments: treatments.map((t) => ({
          toothNumber: t.toothNumber,
          procedure: t.procedure,
          status: t.status,
          estimatedCost: t.estimatedCost,
          paidAmount: t.paidAmount,
          dueAmount: t.dueAmount,
          date: toISTDateYMD(t.date),
        })),
        followUpReminders: reminders.map((r) => ({
          title: r.title,
          reminderType: r.reminderType,
          priority: r.priority,
          status: r.status,
          reminderAt: toISTDateYMD(r.reminderAt),
        })),
      };
    }

    case 'get_followup_reminders': {
      const orgFilter = buildOrgFilter(organizationId);
      const query = { organizationId: orgFilter };

      if (args.patientQuery) {
        const matches = await findPatientInTenant(organizationId, args.patientQuery);
        if (!matches.length) return { error: `No patient found matching "${args.patientQuery}".` };
        query.patientId = { $in: matches.map((m) => m._id) };
      }

      const now = new Date();
      const statusArg = String(args.status || 'PENDING').toUpperCase();
      if (statusArg === 'OVERDUE') {
        query.status = 'PENDING';
        query.reminderAt = { $lt: now };
      } else if (statusArg !== 'ALL') {
        query.status = statusArg;
      }

      if (args.date) {
        const { start, end } = getISTDayRange(args.date);
        query.reminderAt = { ...(query.reminderAt || {}), $gte: start, $lte: end };
      }

      const reminders = await FollowUpReminder.find(query)
        .populate('patientId', 'patientId fullName firstName lastName mobile')
        .populate('doctorId', 'name')
        .sort({ reminderAt: 1 })
        .limit(20)
        .lean();

      return {
        statusFilter: statusArg,
        count: reminders.length,
        overdueCount: reminders.filter((r) => r.status === 'PENDING' && new Date(r.reminderAt) < now).length,
        reminders: reminders.map((r) => ({
          title: r.title,
          note: r.note || '',
          patientName: r.patientId?.fullName || r.customPatientName || 'Patient',
          phone: r.patientId?.mobile || r.customPatientMobile || '',
          doctorName: r.doctorId?.name || '',
          reminderType: r.reminderType,
          priority: r.priority,
          status: r.status,
          reminderDate: toISTDateYMD(r.reminderAt),
          isOverdue: r.status === 'PENDING' && new Date(r.reminderAt) < now,
        })),
      };
    }

    case 'get_dental_and_lab_status': {
      const orgFilter = buildOrgFilter(organizationId);
      let patientFilterIds = null;
      if (args.patientQuery) {
        const matches = await findPatientInTenant(organizationId, args.patientQuery);
        if (!matches.length) return { error: `No patient found matching "${args.patientQuery}".` };
        patientFilterIds = matches.flatMap((m) => [m._id, m.patientId].filter(Boolean));
      }

      const treatQuery = { organizationId: orgFilter };
      const labQuery = { organizationId: orgFilter };
      if (patientFilterIds) {
        treatQuery.patientId = { $in: patientFilterIds };
        labQuery.patientId = { $in: patientFilterIds };
      }
      if (args.status) {
        const re = new RegExp(String(args.status).trim(), 'i');
        treatQuery.status = re;
        labQuery.status = re;
      }

      const [treatments, labCases, unpaidLabBills] = await Promise.all([
        DentalTreatment.find(treatQuery).sort({ date: -1 }).limit(15).lean(),
        DentalLabCase.find(labQuery).sort({ sendingDate: -1 }).limit(15).lean(),
        DentalLabExpense.find({ organizationId: orgFilter, paymentStatus: { $ne: 'Paid' } })
          .sort({ sentDate: -1 })
          .limit(10)
          .lean(),
      ]);

      return {
        treatmentsCount: treatments.length,
        treatments: treatments.map((t) => ({
          toothNumber: t.toothNumber,
          procedure: t.procedure,
          status: t.status,
          estimatedCost: t.estimatedCost,
          paidAmount: t.paidAmount,
          dueAmount: t.dueAmount,
          date: toISTDateYMD(t.date),
        })),
        labCasesCount: labCases.length,
        labCases: labCases.map((c) => ({
          caseId: c.caseId,
          patientName: c.patientName,
          laboratoryName: c.laboratoryName,
          toothType: c.toothType,
          toothNumbers: c.toothNumbers,
          status: c.status,
          sendingDate: toISTDateYMD(c.sendingDate),
          expectedReturnDate: toISTDateYMD(c.expectedReturnDate),
        })),
        unpaidLabExpensesCount: unpaidLabBills.length,
        unpaidLabExpensesTotal: unpaidLabBills.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0),
      };
    }

    case 'get_pharmacy_inventory_summary': {
      const orgFilter = buildOrgFilter(organizationId);
      const medQuery = {
        $or: [{ organizationId: orgFilter }, { organizationId: null }, { organizationId: { $exists: false } }],
      };
      if (args.query && String(args.query).trim()) {
        const re = new RegExp(String(args.query).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        medQuery.$and = [{ $or: [{ name: re }, { genericName: re }] }];
      }

      const [medicines, batches] = await Promise.all([
        Medicine.find(medQuery).select('_id name genericName category minimumStockAlert').lean(),
        MedicineBatch.find({ organizationId: orgFilter, status: 'Active' })
          .select('medicineId batchNo expiryDate purchasePrice sellingPrice stockQuantity')
          .lean(),
      ]);

      const now = new Date();
      const soon90 = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
      const medMap = new Map(medicines.map((m) => [m._id.toString(), m]));

      const stockByMed = {};
      let totalInventoryValue = 0;
      const expiringSoonList = [];
      const expiredList = [];

      for (const b of batches) {
        const medId = b.medicineId?.toString();
        const med = medMap.get(medId);
        const qty = Number(b.stockQuantity) || 0;
        const val = qty * (Number(b.purchasePrice) || 0);
        totalInventoryValue += val;
        stockByMed[medId] = (stockByMed[medId] || 0) + qty;

        if (b.expiryDate && qty > 0) {
          const exp = new Date(b.expiryDate);
          if (exp < now) {
            expiredList.push({
              medicineName: med?.name || 'Medicine',
              batchNo: b.batchNo,
              stockQuantity: qty,
              expiryDate: toISTDateYMD(exp),
            });
          } else if (exp <= soon90) {
            expiringSoonList.push({
              medicineName: med?.name || 'Medicine',
              batchNo: b.batchNo,
              stockQuantity: qty,
              expiryDate: toISTDateYMD(exp),
            });
          }
        }
      }

      const lowStockItems = [];
      let outOfStockCount = 0;
      for (const m of medicines) {
        const idStr = m._id.toString();
        if (!(idStr in stockByMed)) continue;
        const totalStock = stockByMed[idStr] || 0;
        const threshold = Number(m.minimumStockAlert) || 10;
        if (totalStock === 0) outOfStockCount += 1;
        if (totalStock <= threshold) {
          lowStockItems.push({ name: m.name, totalStock, threshold });
        }
      }

      return {
        totalActiveBatches: batches.length,
        totalInventoryValue: Math.round(totalInventoryValue),
        outOfStockCount,
        lowStockCount: lowStockItems.length,
        lowStockItems: lowStockItems.slice(0, 12),
        expiredCount: expiredList.length,
        expiredItems: expiredList.slice(0, 8),
        expiringSoonCount: expiringSoonList.length,
        expiringSoonItems: expiringSoonList.slice(0, 10),
      };
    }

    case 'cancel_pending_draft': {
      clearDraft();
      return { cancelled: true };
    }

    case 'navigate_app': {
      const normalizedTarget = normalizeNavigationTarget(args.target);
      let resolvedPatientMongoId = null;

      if (normalizedTarget === 'patient_profile') {
        const lookup = args.patientId || args.patientName;
        if (lookup) {
          const matches = await findPatientInTenant(organizationId, lookup);
          if (matches.length > 0) {
            sessionState.activePatient = matches[0];
            resolvedPatientMongoId = matches[0]._id?.toString();
          }
        }
        if (!resolvedPatientMongoId) {
          resolvedPatientMongoId = sessionState.activePatient?._id?.toString() || args.patientId || null;
        }
        if (!resolvedPatientMongoId) {
          return { error: 'Please specify which patient profile to open.' };
        }
      }

      emitToClient('oviaan:navigate', {
        target: normalizedTarget,
        patientId: resolvedPatientMongoId,
      });
      return { navigated: true, target: normalizedTarget, patientId: resolvedPatientMongoId };
    }

    case 'end_voice_session': {
      emitToClient('oviaan:session_end_requested', { reason: 'voice_command' });
      return { ending: true };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
};
