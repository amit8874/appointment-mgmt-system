import ServiceRequest from '../models/ServiceRequest.js';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';

// Get service requests for a specific patient
export const getPatientRequests = async (req, res) => {
  try {
    const { patientId } = req.params;
    const orgId = req.tenantId || req.user?.organizationId;
    if (req.user?.role === 'patient' && req.user._id?.toString() !== patientId) {
      return res.status(403).json({ message: 'Not authorized to view these service requests' });
    }
    const query = {
      patientId,
      ...(orgId && req.user?.role !== 'patient' ? { organizationId: orgId } : {})
    };
    const requests = await ServiceRequest.find(query).sort({ createdAt: -1 });
    res.status(200).json(requests);
  } catch (error) {
    console.error('Error fetching service requests:', error);
    res.status(500).json({ message: 'Error fetching service requests', error: error.message });
  }
};

// Create a new service request
export const createRequest = async (req, res) => {
  try {
    const { patientId, organizationId, requestType, details, address, notes, totalAmount } = req.body;
    const role = String(req.user?.role || '').toLowerCase();

    if (!patientId || !requestType) {
      return res.status(400).json({ message: 'patientId and requestType are required' });
    }

    if (role === 'patient' && String(req.user?._id) !== String(patientId)) {
      return res.status(403).json({ message: 'Not authorized to create service requests for another patient' });
    }

    const resolvedOrgId =
      role === 'superadmin'
        ? (organizationId || req.tenantId)
        : (req.tenantId || req.user?.organizationId || null);

    if (!resolvedOrgId) {
      return res.status(400).json({ message: 'Organization context is required' });
    }

    const newRequest = new ServiceRequest({
      patientId: role === 'patient' ? req.user._id : patientId,
      organizationId: resolvedOrgId,
      requestType,
      details: details || {},
      address,
      notes,
      totalAmount: Number(totalAmount) > 0 ? Number(totalAmount) : 0,
    });

    const savedRequest = await newRequest.save();
    res.status(201).json(savedRequest);
  } catch (error) {
    console.error('Error creating service request:', error);
    res.status(500).json({ message: 'Error creating service request', error: error.message });
  }
};

// Update a service request status (staff can set any valid status; patients can only cancel their own)
export const updateRequestStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const role = String(req.user?.role || '').toLowerCase();
    const orgId = req.tenantId || req.user?.organizationId;

    if (role === 'patient' && status !== 'Cancelled') {
      return res.status(403).json({ message: 'Patients can only cancel their service request' });
    }

    const filter = {
      _id: id,
      ...(role === 'patient'
        ? { patientId: req.user._id }
        : (orgId && role !== 'superadmin' ? { organizationId: orgId } : {}))
    };

    const updatedRequest = await ServiceRequest.findOneAndUpdate(
      filter, 
      { status }, 
      { new: true, runValidators: true }
    );
    
    if (!updatedRequest) {
      return res.status(404).json({ message: 'Request not found' });
    }

    res.status(200).json(updatedRequest);
  } catch (error) {
    console.error('Error updating service request:', error);
    res.status(500).json({ message: 'Error updating service request', error: error.message });
  }
};

// Delete a service request
export const deleteRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const orgId = req.tenantId || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(req.user?.role === 'patient'
        ? { patientId: req.user._id }
        : (orgId && req.user?.role !== 'superadmin' ? { organizationId: orgId } : {}))
    };
    const deletedRequest = await ServiceRequest.findOneAndDelete(filter);

    if (!deletedRequest) {
      return res.status(404).json({ message: 'Request not found' });
    }

    await moveToTrash({
      req,
      organizationId: deletedRequest.organizationId || orgId,
      category: 'Patients',
      itemType: 'Service Request',
      title: deletedRequest.serviceName || deletedRequest.type || 'Service Request',
      subtitle: formatShortDate(deletedRequest.createdAt),
      patientId: deletedRequest.patientId || null,
      location: 'Service Requests',
      modelName: 'ServiceRequest',
      doc: deletedRequest,
    });

    res.status(200).json({ message: 'Request deleted successfully' });
  } catch (error) {
    console.error('Error deleting service request:', error);
    res.status(500).json({ message: 'Error deleting service request', error: error.message });
  }
};
