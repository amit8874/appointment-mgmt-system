import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Copy,
  Check,
  ExternalLink,
  UserPlus,
  HelpCircle,
  Mail,
  Phone,
  Send,
  Layers,
  Tag,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { contactApi, subscriptionApi } from '../../services/api';
import { getPaymentPrefillDetails, validatePaymentDetails } from '../../utils/paymentUtils';
import {
  YEARLY_DISCOUNT_PERCENT,
  YEARLY_ORIGINAL_PRICES,
  getYearlyOriginalPrice,
} from '../../constants/pricingPlans';

const SUPPORT_EMAIL = 'amitmaurya3276@gmail.com';
const SUPPORT_PHONE = '+91 8874614138';

const FALLBACK_PLANS = {
  basic: {
    name: 'Basic Plan',
    subtitle: 'Great for solo clinics getting started',
    price: { monthly: 599, yearly: 5299 },
    originalPrice: { monthly: 599, yearly: YEARLY_ORIGINAL_PRICES.basic },
    highlights: [
      '1 Doctor & 1 Receptionist',
      '500 Appointments / month',
      '1,000 Patients & Unlimited Storage',
      'Calendar, Prescriptions & Billing',
    ],
  },
  pro: {
    name: 'Standard Plan',
    subtitle: 'Optimize and grow your practice',
    popular: true,
    price: { monthly: 799, yearly: 7999 },
    originalPrice: { monthly: 799, yearly: YEARLY_ORIGINAL_PRICES.pro },
    highlights: [
      'Up to 3 Doctors & 3 Receptionists',
      '2,000 Appointments / month',
      'Direct Messaging & QR Booking',
      'Analytics Dashboard & Unlimited Storage',
    ],
  },
  enterprise: {
    name: 'Premium Plan',
    subtitle: 'Expand your clinic without limits',
    price: { monthly: 1099, yearly: 10999 },
    originalPrice: { monthly: 1099, yearly: YEARLY_ORIGINAL_PRICES.enterprise },
    highlights: [
      'Unlimited Doctors & Staff',
      'Unlimited Appointments, Patients & Storage',
      'Dental, Lab, Expenses & Pharmacy',
      'Custom Branding, API & Priority Support',
    ],
  },
};

export const InviteSoftwareModal = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const registrationUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/register-organization`
      : '/register-organization';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(registrationUrl);
      setCopied(true);
      toast.success('Registration link copied!');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Unable to copy link');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#5B21B6] flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Invite to Software</h3>
              <p className="text-xs text-slate-500">Share the registration page link with another clinic</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Software Registration Link
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={registrationUrl}
                onClick={(e) => e.target.select()}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm font-medium text-slate-800 select-all focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <a
              href={registrationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B21B6] hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open registration page</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const AdminHelpSupportModal = ({ isOpen, onClose, user }) => {
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.mobile || user?.phone || '');
  const [subject, setSubject] = useState('Admin Support / Help Request');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [showContactDetails, setShowContactDetails] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    if (isOpen) {
      setName(user?.name || '');
      setEmail(user?.email || '');
      setPhone(user?.mobile || user?.phone || '');
      setSubject('Admin Support / Help Request');
      setMessage('');
      setCopiedKey('');
    }
  }, [isOpen, user]);

  if (!isOpen) return null;

  const handleCopyText = async (key, text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`${label} copied!`);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      toast.error('Please enter your name, email, and message.');
      return;
    }
    setSending(true);
    try {
      const clinicName =
        user?.organization?.branding?.clinicName ||
        user?.organization?.name ||
        'Oviaan Clinic';
      await contactApi.submit({
        fullName: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        subject: subject.trim() || 'Admin Help Request',
        organization: clinicName,
        organizationId: user?.organizationId?._id || user?.organizationId || user?.organization?.id || undefined,
        submittedById: user?.id || user?._id || undefined,
        submittedByRole: user?.role || 'admin',
        requestType: 'team_chat',
        source: 'sidebar_help',
        message: message.trim(),
      });
      toast.success('Message sent to Super Admin team!');
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to send message to SuperAdmin.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#5B21B6] flex items-center justify-center shrink-0">
              <HelpCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Help & SuperAdmin Support</h3>
              <p className="text-xs text-slate-500">Send a direct message to SuperAdmin or view support details</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {/* Toggleable / Copyable Support Team Email & Phone */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowContactDetails((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-800">
                <Mail className="w-4 h-4 text-[#5B21B6]" />
                <span>View Support Team Email & Contact Number</span>
              </span>
              {showContactDetails ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showContactDetails && (
              <div className="px-4 pb-3.5 pt-1 border-t border-slate-200/70 space-y-2.5 bg-white">
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Mail className="w-4 h-4 text-[#5B21B6] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Support Email</p>
                      <a
                        href={`mailto:${SUPPORT_EMAIL}`}
                        className="text-xs sm:text-sm font-semibold text-slate-800 hover:text-[#5B21B6] truncate block"
                      >
                        {SUPPORT_EMAIL}
                      </a>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText('email', SUPPORT_EMAIL, 'Support email')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:border-[#5B21B6] hover:text-[#5B21B6] cursor-pointer shrink-0"
                  >
                    {copiedKey === 'email' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'email' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Phone className="w-4 h-4 text-[#5B21B6] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Support Contact</p>
                      <a
                        href={`tel:${SUPPORT_PHONE.replace(/\s+/g, '')}`}
                        className="text-xs sm:text-sm font-semibold text-slate-800 hover:text-[#5B21B6] block"
                      >
                        {SUPPORT_PHONE}
                      </a>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText('phone', SUPPORT_PHONE, 'Support number')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:border-[#5B21B6] hover:text-[#5B21B6] cursor-pointer shrink-0"
                  >
                    {copiedKey === 'phone' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'phone' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Your Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#5B21B6]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#5B21B6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#5B21B6]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#5B21B6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Message to SuperAdmin *
              </label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your question, issue, or request for SuperAdmin..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#5B21B6] resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{sending ? 'Sending...' : 'Send Message'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const SubscriptionPlansModal = ({ isOpen, onClose, user, onUpgraded }) => {
  const [billingCycle, setBillingCycle] = useState('yearly');
  const [plansMap, setPlansMap] = useState(FALLBACK_PLANS);
  const [processingPlan, setProcessingPlan] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setBillingCycle('yearly');
    subscriptionApi
      .getPlans()
      .then((data) => {
        if (data && typeof data === 'object') {
          setPlansMap((prev) => ({
            basic: {
              ...prev.basic,
              ...(data.basic || {}),
              price: data.basic?.price || prev.basic.price,
            },
            pro: {
              ...prev.pro,
              ...(data.pro || {}),
              price: data.pro?.price || prev.pro.price,
            },
            enterprise: {
              ...prev.enterprise,
              ...(data.enterprise || {}),
              price: data.enterprise?.price || prev.enterprise.price,
            },
          }));
        }
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const loadRazorpayScript = () =>
    new Promise((resolve) => {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const handleChoosePlan = async (planKey) => {
    setProcessingPlan(planKey);
    try {
      const prefillDetails = getPaymentPrefillDetails(user, user?.organization);
      const validationError = validatePaymentDetails(prefillDetails);
      if (validationError) {
        toast.error(validationError);
        setProcessingPlan('');
        return;
      }

      const response = await subscriptionApi.upgrade({
        plan: planKey,
        billingCycle,
      });

      if (!response?.success || !response?.order) {
        throw new Error(response?.message || 'Failed to initialize payment');
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast.error('Razorpay SDK failed to load. Please check your connection.');
        setProcessingPlan('');
        return;
      }

      const paymentObject = new window.Razorpay({
        key: response.order.key,
        amount: response.order.amount,
        currency: response.order.currency,
        name: 'Oviaan',
        description: `${response.planMeta?.name || planKey} - ${billingCycle} Subscription`,
        image: '/logo.png',
        order_id: response.order.id,
        handler: async (rzpResponse) => {
          try {
            const verifyRes = await subscriptionApi.verifyPayment({
              orderId: response.order.id,
              paymentId: rzpResponse.razorpay_payment_id,
              signature: rzpResponse.razorpay_signature,
              plan: planKey,
              billingCycle,
            });
            if (verifyRes?.success) {
              toast.success('Subscription upgraded successfully!');
              if (onUpgraded) onUpgraded();
              onClose();
            } else {
              toast.error(verifyRes?.message || 'Payment verification failed');
            }
          } catch {
            toast.error('Error verifying subscription payment');
          } finally {
            setProcessingPlan('');
          }
        },
        prefill: {
          name: prefillDetails.name,
          email: prefillDetails.email,
          contact: prefillDetails.contact,
        },
        theme: { color: '#5B21B6' },
        modal: {
          ondismiss: () => setProcessingPlan(''),
        },
      });
      paymentObject.open();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not start checkout');
      setProcessingPlan('');
    }
  };

  const orderedPlans = [
    { key: 'basic', ...plansMap.basic },
    { key: 'pro', ...plansMap.pro },
    { key: 'enterprise', ...plansMap.enterprise },
  ];

  const isYearly = billingCycle === 'yearly';

  return createPortal(
    <div
      className="fixed inset-0 z-[10060] flex items-center justify-center p-4 sm:p-6 bg-slate-900/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-[96vw] max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-slate-900">
              <Layers className="w-5 h-5 text-slate-600" />
              <h2 className="text-lg sm:text-xl font-bold">Subscription plans</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-100/80 text-emerald-800 text-xs font-semibold">
              <Tag className="w-3.5 h-3.5" />
              <span>Limited time: Get {YEARLY_DISCOUNT_PERCENT}% off on Yearly plans</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Subheader + Billing Toggle */}
        <div className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 border-b border-slate-100 shrink-0">
          <p className="text-xs sm:text-sm text-slate-600">
            Upgrade your plan to unlock additional benefits and keep your practice running smoothly.
          </p>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                !isYearly ? 'text-slate-900' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Pay monthly
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={isYearly}
              onClick={() => setBillingCycle((prev) => (prev === 'yearly' ? 'monthly' : 'yearly'))}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                isYearly ? 'bg-[#7C3AED]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  isYearly ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                isYearly ? 'text-[#5B21B6]' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Pay yearly ({YEARLY_DISCOUNT_PERCENT}% off)
            </button>

            <span className="ml-1 text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
              INR
            </span>
          </div>
        </div>

        {/* Plans Grid */}
        <div className="p-6 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {orderedPlans.map((plan) => {
              const realAmount = isYearly
                ? Number(plan.price?.yearly || 0)
                : Number(plan.price?.monthly || 0);
              const originalYearlyAmount = isYearly
                ? Number(plan.originalPrice?.yearly || getYearlyOriginalPrice(plan.key, realAmount))
                : 0;
              const isBusy = processingPlan === plan.key;

              return (
                <div
                  key={plan.key}
                  className={`rounded-2xl border bg-white overflow-hidden flex flex-col shadow-xs transition-all ${
                    plan.popular
                      ? 'border-[#5B21B6] shadow-md ring-1 ring-[#5B21B6]/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* Top colored strip matching screenshot */}
                  <div
                    className="h-2 w-full"
                    style={{
                      backgroundColor: plan.popular
                        ? '#5B21B6'
                        : plan.key === 'enterprise'
                        ? '#9333EA'
                        : '#E2E8F0',
                    }}
                  />

                  <div className="p-6 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3
                        className={`text-2xl font-bold ${
                          plan.popular
                            ? 'text-[#5B21B6]'
                            : plan.key === 'enterprise'
                            ? 'text-purple-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {plan.name?.replace(/\s*Plan$/i, '')}
                      </h3>
                      {plan.popular && (
                        <span className="px-2.5 py-0.5 rounded-md bg-[#5B21B6] text-white text-[11px] font-bold">
                          Most popular
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-500 mb-5">
                      {plan.subtitle || FALLBACK_PLANS[plan.key]?.subtitle}
                    </p>

                    {/* Pricing block: Yearly shows original cut price (~27% off); Monthly shows real monthly only */}
                    <div className="mb-5">
                      {isYearly ? (
                        <div className="space-y-0.5">
                          <div className="text-lg font-semibold text-slate-400 line-through">
                            ₹{originalYearlyAmount.toLocaleString('en-IN')}
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-3xl font-extrabold text-slate-900">
                              ₹{realAmount.toLocaleString('en-IN')}
                            </span>
                            <span className="text-xs font-medium text-slate-500">/year</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-extrabold text-slate-900">
                            ₹{realAmount.toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs font-medium text-slate-500">/month</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(processingPlan)}
                      onClick={() => handleChoosePlan(plan.key)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold text-white transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${
                        plan.key === 'enterprise'
                          ? 'bg-purple-700 hover:bg-purple-800'
                          : 'bg-[#5B21B6] hover:bg-[#4C1D95]'
                      }`}
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Processing...</span>
                        </>
                      ) : (
                        <span>Choose {plan.name?.replace(/\s*Plan$/i, '')}</span>
                      )}
                    </button>

                    <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
                      {(FALLBACK_PLANS[plan.key]?.highlights || []).map((feat) => (
                        <div key={feat} className="flex items-start gap-2 text-xs text-slate-700">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
