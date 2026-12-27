import mongoose from 'mongoose';
import Receptionist from '../models/Receptionist.js';
import Counter from '../models/Counter.js';
import Subscription from '../models/Subscription.js';
import { uploadToS3 } from '../utils/uploadToS3.js';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';
import { normalizeMobileLast10, hasDoctorOrOwnerPhoneInOrg } from '../utils/phoneUtils.js';
import { moveToTrash } from '../utils/trashHelper.js';
import { getTeamPlanAllowance } from '../utils/teamPlanHelper.js';

// GET /api/receptionists - Get all receptionists
export const getAllReceptionists = async (req, res) => {
  try {
    const receptionists = await Receptionist.find({ organizationId: req.tenantId }).sort({ createdAt: -1 });
    const formattedReceptionists = await Promise.all(receptionists.map(async receptionist => ({
      id: receptionist.receptionistId,
      _id: receptionist._id,
      name: receptionist.name,
      gender: receptionist.gender,
      dob: receptionist.dob,
      email: receptionist.email,
      phone: receptionist.phone,
      address: receptionist.address,
      joinDate: receptionist.joinDate,
      shift: receptionist.shift,
      status: receptionist.status,
      profilePhoto: await resolveS3UrlIfNeeded(receptionist.profilePhoto),
      emergencyContact: receptionist.emergencyContact,
      emergencyPhone: receptionist.emergencyPhone,
      role: receptionist.role,
      salary: receptionist.salary,
      workingHours: receptionist.workingHours,
      availability: receptionist.availability,
      notes: receptionist.notes || '',
      extraDetails: receptionist.extraDetails || {},
      permissions: receptionist.permissions || null,
      serviceAccessMode: receptionist.serviceAccessMode || 'inherit',
      allowedServices: Array.isArray(receptionist.allowedServices) ? receptionist.allowedServices : [],
    })));
    res.json(formattedReceptionists);
  } catch (error) {
    console.error('Error fetching receptionists:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/receptionists/count - Get receptionist count
export const getReceptionistCount = async (req, res) => {
  try {
    const count = await Receptionist.countDocuments({ organizationId: req.tenantId, status: 'Active' });
    res.json({ count });
  } catch (error) {
    console.error('Error fetching receptionist count:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/receptionists - Add a new receptionist
export const addReceptionist = async (req, res) => {
  try {
    // Check subscription plan & role-specific receptionist limit (Basic/Trial: 1, Standard: 3, Premium: Unlimited)
    const teamPlan = await getTeamPlanAllowance(req.tenantId);
    if (!teamPlan.canAddReceptionist) {
      return res.status(403).json({
        message: teamPlan.receptionistUpgradeMessage || teamPlan.upgradeMessage,
        limitReached: true,
        roleLimitReached: 'receptionist',
        noPlan: !teamPlan.hasPlan,
        limit: teamPlan.receptionistLimit,
        used: teamPlan.receptionistsCount,
        planLabel: teamPlan.planLabel,
      });
    }

    const {
      name,
      gender,
      dob,
      email,
      phone,
      address,
      joinDate,
      shift,
      status,
      profilePhoto,
      emergencyContact,
      emergencyPhone,
      role,
      salary,
      workingHours,
      availability
    } = req.body;

    // Validate required fields
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Name is required' });
    }

    // Prevent receptionist from sharing a phone number with any doctor or clinic owner/admin
    const normalizedPhone = normalizeMobileLast10(phone);
    if (normalizedPhone.length === 10) {
      const hasDoctorConflict = await hasDoctorOrOwnerPhoneInOrg({
        organizationId: req.tenantId,
        mobileLast10: normalizedPhone,
        requesterUser: req.user
      });
      if (hasDoctorConflict) {
        return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
      }
    }

    // Generate receptionist ID using counter
    const counter = await Counter.findOneAndUpdate(
      { name: 'receptionistId' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const receptionistId = `REC${String(counter.value).padStart(3, '0')}`;

    // Handle profile photo upload
    let profilePhotoPath = profilePhoto;
    if (req.file) {
      try {
        const s3Result = await uploadToS3({
          file: req.file,
          folderType: 'doctors', // Reuse doctors folder for clinic staff
          organizationId: req.tenantId
        });
        profilePhotoPath = s3Result.signedUrl || s3Result.fileUrl;
      } catch (err) {
        console.error('Failed to upload receptionist photo to S3:', err);
      }
    }

    // Parse JSON fields
    let parsedWorkingHours = { start: '09:00', end: '17:00' };
    let parsedAvailability = {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: false,
      sunday: false
    };

    if (workingHours) {
      if (typeof workingHours === 'string') {
        try {
          parsedWorkingHours = JSON.parse(workingHours);
        } catch (error) {
          console.error('Error parsing workingHours:', error);
          return res.status(400).json({ message: 'Invalid workingHours format' });
        }
      } else if (typeof workingHours === 'object') {
        parsedWorkingHours = workingHours;
      }
    }

    if (availability) {
      if (typeof availability === 'string') {
        try {
          parsedAvailability = JSON.parse(availability);
        } catch (error) {
          console.error('Error parsing availability:', error);
          return res.status(400).json({ message: 'Invalid availability format' });
        }
      } else if (typeof availability === 'object') {
        parsedAvailability = availability;
      }
    }

    // Create new receptionist
    const newReceptionist = new Receptionist({
      receptionistId,
      name: name.trim(),
      gender: gender || 'Female',
      dob,
      email: email ? email.trim().toLowerCase() : undefined,
      phone: phone ? phone.trim() : undefined,
      address: address ? address.trim() : undefined,
      joinDate: joinDate ? new Date(joinDate) : new Date(),
      shift: shift || 'Morning',
      status: status || 'Active',
      profilePhoto: profilePhotoPath,
      emergencyContact: emergencyContact ? emergencyContact.trim() : undefined,
      emergencyPhone: emergencyPhone ? emergencyPhone.trim() : undefined,
      role: role || 'Receptionist',
      salary: salary ? parseFloat(salary) : 0,
      workingHours: parsedWorkingHours,
      availability: parsedAvailability,
    });

    const savedReceptionist = await newReceptionist.save();

    const formattedReceptionist = {
      id: savedReceptionist.receptionistId,
      _id: savedReceptionist._id,
      name: savedReceptionist.name,
      gender: savedReceptionist.gender,
      dob: savedReceptionist.dob,
      email: savedReceptionist.email,
      phone: savedReceptionist.phone,
      address: savedReceptionist.address,
      joinDate: savedReceptionist.joinDate,
      shift: savedReceptionist.shift,
      status: savedReceptionist.status,
      profilePhoto: await resolveS3UrlIfNeeded(savedReceptionist.profilePhoto),
      emergencyContact: savedReceptionist.emergencyContact,
      emergencyPhone: savedReceptionist.emergencyPhone,
      role: savedReceptionist.role,
      salary: savedReceptionist.salary,
      workingHours: savedReceptionist.workingHours,
      availability: savedReceptionist.availability,
    };

    res.status(201).json(formattedReceptionist);
  } catch (error) {
    console.error('Error adding receptionist:', error);
    if (error.code === 11000) {
      res.status(400).json({ message: 'Receptionist ID already exists' });
    } else {
      res.status(500).json({ message: 'Server error' });
    }
  }
};

// PUT /api/receptionists/:id - Update a receptionist
export const updateReceptionist = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Prevent receptionist from sharing a phone number with any doctor or clinic owner/admin
    if (updates.phone) {
      const normalizedPhone = normalizeMobileLast10(updates.phone);
      if (normalizedPhone.length === 10) {
        const hasDoctorConflict = await hasDoctorOrOwnerPhoneInOrg({
          organizationId: req.tenantId,
          mobileLast10: normalizedPhone,
          requesterUser: req.user
        });
        if (hasDoctorConflict) {
          return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
        }
      }
    }

    // Handle profile photo upload for updates
    if (req.file) {
      try {
        const s3Result = await uploadToS3({
          file: req.file,
          folderType: 'doctors', // Reuse doctors folder for clinic staff
          organizationId: req.tenantId
        });
        updates.profilePhoto = s3Result.signedUrl || s3Result.fileUrl;
      } catch (err) {
        console.error('Failed to upload receptionist photo to S3:', err);
      }
    }

    // Parse JSON fields if they exist
    if (updates.workingHours) {
      if (typeof updates.workingHours === 'string') {
        try {
          updates.workingHours = JSON.parse(updates.workingHours);
        } catch (error) {
          console.error('Error parsing workingHours:', error);
          return res.status(400).json({ message: 'Invalid workingHours format' });
        }
      }
      // If it's already an object, keep it as is
    }

    if (updates.availability) {
      if (typeof updates.availability === 'string') {
        try {
          updates.availability = JSON.parse(updates.availability);
        } catch (error) {
          console.error('Error parsing availability:', error);
          return res.status(400).json({ message: 'Invalid availability format' });
        }
      }
      // If it's already an object, keep it as is
    }

    const receptionist = await Receptionist.findOneAndUpdate(
      { receptionistId: id, organizationId: req.tenantId },
      { ...updates, updatedAt: new Date() },
      { new: true }
    );

    if (!receptionist) {
      return res.status(404).json({ message: 'Receptionist not found' });
    }

    const formattedReceptionist = {
      id: receptionist.receptionistId,
      _id: receptionist._id,
      name: receptionist.name,
      gender: receptionist.gender,
      dob: receptionist.dob,
      email: receptionist.email,
      phone: receptionist.phone,
      address: receptionist.address,
      joinDate: receptionist.joinDate,
      shift: receptionist.shift,
      status: receptionist.status,
      profilePhoto: await resolveS3UrlIfNeeded(receptionist.profilePhoto),
      emergencyContact: receptionist.emergencyContact,
      emergencyPhone: receptionist.emergencyPhone,
      role: receptionist.role,
      salary: receptionist.salary,
      workingHours: receptionist.workingHours,
      availability: receptionist.availability,
    };

    res.json(formattedReceptionist);
  } catch (error) {
    console.error('Error updating receptionist:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE /api/receptionists/:id - Delete a receptionist
export const deleteReceptionist = async (req, res) => {
  try {
    const { id } = req.params;
    const receptionist = await Receptionist.findOneAndDelete({ receptionistId: id, organizationId: req.tenantId });

    if (!receptionist) {
      return res.status(404).json({ message: 'Receptionist not found' });
    }

    // Delete corresponding staff User login account if exists
    const companions = [];
    try {
      const UserModel = mongoose.model('User');
      if (receptionist.phone) {
        const deletedUser = await UserModel.findOneAndDelete({
          mobile: receptionist.phone,
          organizationId: receptionist.organizationId,
          role: 'receptionist'
        });
        if (deletedUser) {
          companions.push({ modelName: 'User', doc: deletedUser });
        }
        console.log(`[DeleteReceptionist] Deleted login user for mobile: ${receptionist.phone}`);
      }
    } catch (userDeleteError) {
      console.error('[DeleteReceptionist] Failed to delete user login record:', userDeleteError.message);
    }

    await moveToTrash({
      req,
      organizationId: receptionist.organizationId || req.tenantId,
      category: 'Doctors & Staff',
      itemType: 'Receptionist',
      title: receptionist.name || receptionist.receptionistId || 'Receptionist',
      subtitle: [receptionist.shift, receptionist.phone].filter(Boolean).join(' • '),
      location: 'Manage Receptionists',
      modelName: 'Receptionist',
      doc: receptionist,
      companions,
    });

    res.json({ message: 'Receptionist deleted successfully' });
  } catch (error) {
    console.error('Error deleting receptionist:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
