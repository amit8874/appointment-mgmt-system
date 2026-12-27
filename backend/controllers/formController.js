import FormData from '../models/PaitentEditProfile.js';
import { pickAllowedFields } from '../utils/securityHelpers.js';

const ALLOWED_FORM_FIELDS = [
    'patientId',
    'designation',
    'firstName',
    'lastName',
    'fullName',
    'middleName',
    'preferredName',
    'sex',
    'preferredLanguage',
    'dateFirstSeen',
    'relationshipStatus',
    'employmentStatus',
    'ethnicity',
    'patientNotes',
    'alternateEmail',
    'customPersonalFields',
    'age',
    'ageType',
    'gender',
    'bloodGroup',
    'religion',
    'mobile',
    'alternateMobile',
    'email',
    'address',
    'city',
    'state',
    'zip',
    'emergencyContact',
    'emergencyPhone',
    'pastMedicalHistory',
    'allergies',
    'currentMedications',
    'assignedDoctor',
    'assignedDoctorId',
    'vitals',
];

// Save form data (strictly tenant-scoped and allowlisted)
export const saveFormData = async (req, res) => {
    try {
        const safeFields = pickAllowedFields(req.body, ALLOWED_FORM_FIELDS);
        const payload = { ...safeFields, organizationId: req.tenantId };
        const newForm = new FormData(payload);
        await newForm.save();
        res.status(201).json({ message: "Form data saved successfully" });
    } catch (error) {
        console.error("Error saving form data:", error);
        res.status(500).json({ error: "Failed to save form data" });
    }
};

// Fetch form submissions strictly within current tenant
export const getAllFormData = async (req, res) => {
    try {
        const filter = req.user?.role === 'superadmin' && !req.tenantId
            ? {}
            : { organizationId: req.tenantId };
        const form = await FormData.find(filter).limit(500);
        res.json(form);
    } catch (error) {
        res.status(500).json({ error: "Failed to fetch form data" });
    }
};
