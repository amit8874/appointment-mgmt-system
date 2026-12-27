import mongoose from 'mongoose';

/**
 * Sanitizes a phone number to E.164 format for WhatsApp Cloud API.
 * Removes +, spaces, and non-numeric characters.
 * Ensures the number starts with a country code (defaults to 91 if 10 digits).
 * 
 * @param {string} phone - The raw phone number string.
 * @returns {string} - The sanitized phone number.
 */
export const sanitizePhone = (phone) => {
  if (!phone) return "";

  // Remove all non-numeric characters
  let cleanNumber = phone.replace(/\D/g, "");

  // If it's a 10-digit number, prepend 91 (India)
  if (cleanNumber.length === 10) {
    cleanNumber = "91" + cleanNumber;
  }

  return cleanNumber;
};

/**
 * Normalizes a phone/mobile string to its last 10 digits for comparison.
 */
export const normalizeMobileLast10 = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

/**
 * Checks whether a 10-digit mobile number belongs to any doctor or clinic owner/admin
 * within the given organization.
 */
export const hasDoctorOrOwnerPhoneInOrg = async ({ organizationId, mobileLast10, requesterUser = null }) => {
  if (!organizationId || !mobileLast10 || mobileLast10.length !== 10) {
    return false;
  }

  const phones = new Set();
  const addPhone = (val) => {
    const normalized = normalizeMobileLast10(val);
    if (normalized.length === 10) {
      phones.add(normalized);
    }
  };

  if (requesterUser && ['orgadmin', 'admin', 'superadmin', 'doctor'].includes(requesterUser.role)) {
    addPhone(requesterUser.mobile);
  }

  const OrganizationModel = mongoose.model('Organization');
  const DoctorModel = mongoose.model('Doctor');
  const UserModel = mongoose.model('User');

  const [org, doctors, privilegedUsers] = await Promise.all([
    OrganizationModel.findById(organizationId).populate('ownerId', 'mobile').select('phone ownerId').lean(),
    DoctorModel.find({ organizationId }).select('phone').lean(),
    UserModel.find({
      organizationId,
      role: { $in: ['orgadmin', 'admin', 'superadmin', 'doctor'] }
    }).select('mobile').lean()
  ]);

  if (org?.ownerId?.mobile) {
    addPhone(org.ownerId.mobile);
  } else if (org?.phone) {
    addPhone(org.phone);
  }

  doctors.forEach((doc) => addPhone(doc.phone));
  privilegedUsers.forEach((u) => addPhone(u.mobile));

  return phones.has(mobileLast10);
};
