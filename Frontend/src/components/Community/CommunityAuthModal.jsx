import React, { useState, useEffect } from 'react';
import { X, MessageCircle, ShieldCheck, Camera, Loader2, CheckCircle2, User } from 'lucide-react';
import { communityApi } from '../../services/api';
import { toast } from 'react-toastify';

const CommunityAuthModal = ({ isOpen, onClose, existingUser, onAuthSuccess }) => {
  const [step, setStep] = useState('phone'); // 'phone' | 'otp' | 'profile'
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [age, setAge] = useState('');
  const [avatar, setAvatar] = useState('');
  const [avatarPreview, setAvatarPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (existingUser && existingUser.userType === 'whatsapp') {
      setStep('profile');
      setName(existingUser.name || '');
      setCity(existingUser.city || '');
      setAge(existingUser.age || '');
      setAvatar(existingUser.avatar || '');
      setAvatarPreview(existingUser.avatar || '');
    } else {
      setStep('phone');
      setPhone('');
      setOtp('');
      setDevOtpHint('');
      setName('');
      setCity('');
      setAge('');
      setAvatar('');
      setAvatarPreview('');
    }
  }, [isOpen, existingUser]);

  if (!isOpen) return null;

  const handleSendOtp = async (e) => {
    e.preventDefault();
    const cleaned = phone.replace(/\D/g, '').slice(-10);
    if (!/^\d{10}$/.test(cleaned)) {
      toast.error('Please enter a valid 10-digit WhatsApp number');
      return;
    }
    try {
      setLoading(true);
      const res = await communityApi.sendOtp(cleaned);
      setPhone(cleaned);
      if (res.devMode && res.devOtp) {
        setDevOtpHint(res.devOtp);
      }
      toast.success(res.message || 'OTP sent to WhatsApp');
      setStep('otp');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!otp.trim()) {
      toast.error('Please enter the 6-digit OTP');
      return;
    }
    try {
      setLoading(true);
      const res = await communityApi.verifyOtp(phone, otp.trim());
      localStorage.setItem('community_token', res.token);
      if (res.isNewProfile) {
        setName(res.user?.name || '');
        setCity(res.user?.city || '');
        setAge(res.user?.age || '');
        setAvatar(res.user?.avatar || '');
        setAvatarPreview(res.user?.avatar || '');
        setStep('profile');
        toast.success('WhatsApp verified! Complete your quick profile.');
      } else {
        toast.success(`Welcome back, ${res.user.name}!`);
        onAuthSuccess(res.user);
        onClose();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid or expired OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingPhoto(true);
      const res = await communityApi.uploadImage(file);
      setAvatar(res.imageUrl);
      setAvatarPreview(res.previewUrl || res.imageUrl);
      toast.success('Photo uploaded!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Please enter your display name');
      return;
    }
    try {
      setLoading(true);
      const updated = await communityApi.updateProfile({
        name: name.trim(),
        avatar,
        city: city.trim(),
        age: age ? Number(age) : undefined
      });
      toast.success('Community profile saved!');
      onAuthSuccess(updated);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save profile');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[220] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="w-6 h-6" />
            <div>
              <h3 className="font-black text-base tracking-tight">
                {step === 'profile' ? 'Your Community Profile' : 'Login with WhatsApp OTP'}
              </h3>
              <p className="text-[11px] text-indigo-100 font-medium">
                Minimal info • Get doctor reply alerts on WhatsApp
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6">
          {step === 'phone' && (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  WhatsApp Mobile Number
                </label>
                <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500">
                  <span className="px-3.5 py-3 bg-slate-50 text-slate-600 text-sm font-bold border-r border-slate-200">
                    +91
                  </span>
                  <input
                    type="tel"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    placeholder="10-digit WhatsApp number"
                    className="w-full px-3.5 py-3 text-sm font-bold text-slate-800 outline-none"
                    required
                  />
                </div>
              </div>

              <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="text-[11px] text-emerald-800 font-medium leading-relaxed">
                  Your phone number is kept strictly private and is never shown publicly on questions.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-black text-sm shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <MessageCircle size={18} />}
                Send WhatsApp OTP
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <p className="text-xs font-medium text-slate-600">
                Enter the 6-digit OTP sent to <span className="font-bold text-slate-900">+91 {phone}</span>
              </p>

              {devOtpHint && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-800 font-bold">
                  Dev Mode OTP: <span className="font-mono tracking-widest">{devOtpHint}</span>
                </div>
              )}

              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter 6-digit OTP"
                className="w-full px-4 py-3 text-center tracking-[0.4em] text-lg font-black border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setStep('phone')}
                  className="text-slate-500 hover:text-slate-800 font-bold"
                >
                  Change number
                </button>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  className="text-indigo-600 hover:underline font-bold"
                >
                  Resend OTP
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl font-black text-sm shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle2 size={18} />}
                Verify & Continue
              </button>
            </form>
          )}

          {step === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Avatar Picker */}
              <div className="flex flex-col items-center">
                <div className="relative">
                  {avatarPreview ? (
                    <img
                      src={avatarPreview}
                      alt="Profile preview"
                      className="w-20 h-20 rounded-full object-cover border-2 border-indigo-200 shadow-md"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-indigo-50 border-2 border-dashed border-indigo-200 flex items-center justify-center text-indigo-400">
                      <User size={30} />
                    </div>
                  )}
                  <label className="absolute bottom-0 right-0 w-7 h-7 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full flex items-center justify-center cursor-pointer shadow-md">
                    {uploadingPhoto ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <span className="text-[11px] font-bold text-slate-400 mt-1.5">
                  Optional Profile Photo
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Display Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="How should doctors address you?"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    City (Optional)
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Lucknow"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Age (Optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="e.g. 28"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || uploadingPhoto}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-black text-sm shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all"
              >
                {loading && <Loader2 size={18} className="animate-spin" />}
                Save Profile
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default CommunityAuthModal;
