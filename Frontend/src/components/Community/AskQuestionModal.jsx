import React, { useState } from 'react';
import { X, Send, EyeOff, Image as ImageIcon, Loader2, ShieldAlert, MessageCircle } from 'lucide-react';
import { communityApi } from '../../services/api';
import { toast } from 'react-toastify';

const CATEGORIES = [
  'General Health',
  'Dentist',
  'Skin & Hair',
  'Child Care',
  "Women's Health",
  'Orthopedics',
  'Heart & BP',
  'ENT',
  'Eye Care',
  'Mental Health',
  'Stomach & Digestion',
  'Ayurveda',
  'Other'
];

const AskQuestionModal = ({ isOpen, onClose, communityUser, onOpenAuth, onQuestionCreated }) => {
  const [category, setCategory] = useState('General Health');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [patientAge, setPatientAge] = useState(communityUser?.age || '');
  const [patientGender, setPatientGender] = useState('');
  const [city, setCity] = useState(communityUser?.city || '');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentPreview, setAttachmentPreview] = useState('');
  const [attachmentDoctorsOnly, setAttachmentDoctorsOnly] = useState(true);
  const [postAsAnonymous, setPostAsAnonymous] = useState(!communityUser);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      const res = await communityApi.uploadImage(file);
      setAttachmentUrl(res.imageUrl);
      setAttachmentPreview(res.previewUrl || res.imageUrl);
      toast.success('Photo attached');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (title.trim().length < 6) {
      toast.error('Please write a clear question title (at least 6 characters)');
      return;
    }
    if (description.trim().length < 10) {
      toast.error('Please describe your concern in a bit more detail');
      return;
    }

    try {
      setSubmitting(true);
      const created = await communityApi.createQuestion({
        title: title.trim(),
        description: description.trim(),
        category,
        patientAge: patientAge ? Number(patientAge) : undefined,
        patientGender,
        city: city.trim(),
        attachmentUrl,
        attachmentDoctorsOnly,
        isAnonymous: communityUser ? postAsAnonymous : true
      });
      toast.success('Your question is live! Verified doctors will reply soon.');
      setTitle('');
      setDescription('');
      setAttachmentUrl('');
      setAttachmentPreview('');
      onQuestionCreated(created);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to post question');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[210] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-100 my-8 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-[#1a2563] to-indigo-700 text-white flex items-center justify-between">
          <div>
            <h3 className="font-black text-lg tracking-tight">Ask a Verified Doctor</h3>
            <p className="text-xs text-indigo-100 mt-0.5">
              Post publicly with your profile or ask anonymously — 100% free.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Identity Banner */}
          {communityUser ? (
            <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {communityUser.avatar ? (
                  <img src={communityUser.avatar} alt={communityUser.name} className="w-9 h-9 rounded-full object-cover" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-sm">
                    {(communityUser.name || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {postAsAnonymous ? 'Posting as Anonymous Patient' : `Posting as ${communityUser.name}`}
                  </p>
                  <p className="text-[11px] text-indigo-600 font-medium">
                    WhatsApp reply alerts enabled
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 bg-white px-3 py-1.5 rounded-xl border border-indigo-200">
                <input
                  type="checkbox"
                  checked={postAsAnonymous}
                  onChange={(e) => setPostAsAnonymous(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                <EyeOff size={13} className="text-slate-500" />
                Hide my name
              </label>
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <EyeOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-amber-950">Posting as Anonymous Patient</p>
                  <p className="text-[11px] text-amber-800">
                    Want WhatsApp notifications when a doctor replies? Login quickly with OTP.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="px-3.5 py-2 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <MessageCircle size={13} />
                WhatsApp Login
              </button>
            </div>
          )}

          {/* Category + City */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Health Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Your City (Optional)
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Lucknow"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Question Title */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Question Title *
            </label>
            <input
              type="text"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Severe tooth sensitivity when drinking cold water since 3 days"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Describe Your Symptoms / Problem *
            </label>
            <textarea
              rows={4}
              maxLength={2500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share how long you've had these symptoms, any pain level, or current medicines..."
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              required
            />
          </div>

          {/* Age, Gender, Photo */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Age (Optional)
              </label>
              <input
                type="number"
                min="0"
                max="120"
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
                placeholder="Years"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Gender (Optional)
              </label>
              <select
                value={patientGender}
                onChange={(e) => setPatientGender(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Prefer not to say</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1 flex items-end">
              <label className="w-full px-3 py-2 border border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-50 rounded-xl text-xs font-bold text-indigo-700 flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} />}
                {attachmentUrl ? 'Change Photo' : 'Attach Photo'}
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
            </div>
          </div>

          {attachmentPreview && (
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-2.5">
              <div className="flex items-center gap-3">
                <img src={attachmentPreview} alt="Attachment" className="w-12 h-12 rounded-lg object-cover border border-slate-200" />
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachmentDoctorsOnly}
                    onChange={(e) => setAttachmentDoctorsOnly(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  Visible to Verified Doctors only (hide from public)
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAttachmentUrl('');
                  setAttachmentPreview('');
                }}
                className="text-xs font-bold text-rose-600 hover:underline px-2"
              >
                Remove
              </button>
            </div>
          )}

          {/* Medical disclaimer */}
          <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-100">
            <ShieldAlert size={14} className="text-slate-400 shrink-0 mt-0.5" />
            <span>
              Do not share personal phone numbers or emergency situations here. For urgent emergencies, visit the nearest hospital immediately.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting || uploading}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl font-black text-sm shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-all"
          >
            {submitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={16} />}
            Post Question Publicly
          </button>
        </form>
      </div>
    </div>
  );
};

export default AskQuestionModal;
