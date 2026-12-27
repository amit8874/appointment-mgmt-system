import ProgressNoteMaster from '../models/ProgressNoteMaster.js';
import mongoose from 'mongoose';
import { moveToTrash } from '../utils/trashHelper.js';

export const saveNote = async (req, res) => {
  try {
    const { note, noteType, organizationId: bodyOrgId, doctorId } = req.body;
    const organizationId = req.user?.role === 'superadmin'
      ? (bodyOrgId || req.tenantId)
      : (req.tenantId || req.user?.organizationId?._id || req.user?.organizationId || bodyOrgId);

    if (!note || !organizationId) {
      return res.status(400).json({ success: false, message: 'Note and organizationId are required' });
    }

    // Check if note already exists
    const existing = await ProgressNoteMaster.findOne({ 
      note: note.trim(), 
      organizationId 
    });

    if (existing) {
      return res.status(200).json({ 
        success: true, 
        message: 'Note already exists', 
        note: existing 
      });
    }

    const newNote = new ProgressNoteMaster({
      note: note.trim(),
      noteType,
      organizationId,
      doctorId
    });

    await newNote.save();

    res.status(201).json({ 
      success: true, 
      message: 'Note saved successfully', 
      note: newNote 
    });
  } catch (error) {
    console.error('Save Progress Note Error:', error);
    res.status(500).json({ success: false, message: 'Error saving note', error: error.message });
  }
};

export const listNotes = async (req, res) => {
  try {
    const { organizationId: paramOrgId } = req.params;
    const { noteType } = req.query;
    const callerOrgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const organizationId = req.user?.role === 'superadmin'
      ? (paramOrgId || callerOrgId)
      : callerOrgId;

    if (!organizationId) {
      return res.status(400).json({ success: false, message: 'Organization context is required' });
    }

    const query = { organizationId, isActive: true };
    if (noteType) query.noteType = noteType;

    const notes = await ProgressNoteMaster.find(query).sort({ usageCount: -1, createdAt: -1 });

    res.status(200).json({ success: true, notes });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching notes', error: error.message });
  }
};

export const updateNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { note, noteType } = req.body;
    const organizationId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(req.user?.role !== 'superadmin' && organizationId ? { organizationId } : {})
    };

    const updatedNote = await ProgressNoteMaster.findOneAndUpdate(
      filter,
      { note: note.trim(), noteType },
      { new: true }
    );

    if (!updatedNote) {
      return res.status(404).json({ success: false, message: 'Note not found' });
    }

    res.status(200).json({ success: true, message: 'Note updated', note: updatedNote });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error updating note', error: error.message });
  }
};

export const deleteNote = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(req.user?.role !== 'superadmin' && organizationId ? { organizationId } : {})
    };
    const deleted = await ProgressNoteMaster.findOneAndDelete(filter);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Note not found' });
    }
    await moveToTrash({
      req,
      organizationId: deleted.organizationId || organizationId,
      category: 'Templates & Settings',
      itemType: 'Progress Note Template',
      title: deleted.note || 'Progress Note Template',
      subtitle: deleted.noteType || '',
      location: 'Progress Note Templates',
      modelName: 'ProgressNoteMaster',
      doc: deleted,
    });
    res.status(200).json({ success: true, message: 'Note deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting note', error: error.message });
  }
};

export const incrementUsage = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(req.user?.role !== 'superadmin' && organizationId ? { organizationId } : {})
    };
    await ProgressNoteMaster.findOneAndUpdate(filter, { $inc: { usageCount: 1 } });
    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false });
  }
};
