import React, { useState, useEffect } from 'react';
import { CreditCard, Calendar, CheckCircle2, AlertCircle, ArrowUpCircle, History, Sparkles, Mic } from 'lucide-react';
import { subscriptionApi } from '../../../services/api';
import PricingComparisonTables from '../../../components/common/PricingComparisonTables';

const BillingSubscriptionTab = ({ subscription, onUpgrade }) => {
  const [billingCycleView, setBillingCycleView] = useState('monthly');
  const [aiStatus, setAiStatus] = useState(subscription?.oviaanAi || null);

  useEffect(() => {
    if (subscription?.oviaanAi) {
      setAiStatus(subscription.oviaanAi);
    }
  }, [subscription?.oviaanAi]);

  useEffect(() => {
    let mounted = true;
    subscriptionApi
      .getAiStatus()
      .then((res) => {
        if (mounted && res?.success && res.data) setAiStatus(res.data);
      })
      .catch(() => {});

    const onUpdated = (e) => {
      if (e?.detail) setAiStatus(e.detail);
    };
    window.addEventListener('oviaan:ai-status-updated', onUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('oviaan:ai-status-updated', onUpdated);
    };
  }, []);

  const plan = subscription?.plan || 'free';
  const planName = subscription?.planName || 'Free Trial';
  const isManual = subscription?.isManualOverride;
  
  const status = subscription?.status || 'active';
  const amount = subscription?.amount || 0;
  
  // Calculate correct expiry date
  const expiryDate = status === 'trial'
    ? (subscription?.trialEndDate || subscription?.endDate)
    : (subscription?.endDate || subscription?.nextBillingDate || subscription?.trialEndDate);

  const formattedExpiry = expiryDate 
    ? new Date(expiryDate).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      })
    : 'N/A';
  
  const features = {
    free: ['1 Doctor', '100 Appointments/mo', '500 Patients', '1 GB Cloud Storage'],
    basic: ['1 Doctor', '500 Appointments/mo', '1,000 Patients', 'Unlimited Cloud Storage'],
    pro: ['Up to 3 Doctors', '2,000 Appointments/mo', 'Direct Messaging & QR', 'Unlimited Cloud Storage'],
    enterprise: ['Unlimited Doctors', 'Unlimited Appointments', 'Unlimited Cloud Storage', 'Priority Support']
  };

  const curFeatures = features[plan] || features.free;
  const hasActiveAi = Boolean(
    aiStatus &&
      aiStatus.plan &&
      aiStatus.plan !== 'none' &&
      aiStatus.status !== 'inactive' &&
      aiStatus.status !== 'expired'
  );
  const aiDisplayName = hasActiveAi ? aiStatus.planName : null;
  const aiExpiryFormatted = aiStatus?.expiresAt
    ? new Date(aiStatus.expiresAt).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : null;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          {/* Current Plan Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden text-left">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 text-blue-600 rounded-lg">
                  <CreditCard size={20} />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Subscription Plan</h3>
              </div>
              <div className="flex gap-2">
                {isManual && (
                  <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-indigo-50 text-indigo-600 border border-indigo-200">
                    Admin Provisioned
                  </span>
                )}
                <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${
                  status === 'active' ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-amber-50 text-amber-600 border-amber-200'
                }`}>
                  {status}
                </span>
              </div>
            </div>

            <div className="p-8">
              {isManual && (
                <div className="p-4 bg-indigo-50/50 border border-indigo-100/50 rounded-2xl flex gap-3 text-xs text-indigo-800 mb-6">
                  <span className="font-bold">ℹ️</span>
                  <div>
                    <p className="font-bold">Manual Provisioning Active</p>
                    <p className="mt-0.5 opacity-80 text-[11px]">This clinic is running on a special plan upgraded by the platform administrator.</p>
                    {subscription.overrideNote && (
                      <p className="mt-2 font-medium text-[10px] bg-white/70 p-2 rounded-xl border border-indigo-100">
                        {subscription.overrideNote}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h4 className="text-3xl font-black text-slate-900">{planName}</h4>
                    {hasActiveAi ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-cyan-50 text-cyan-700 border border-cyan-200">
                        <Sparkles size={13} />
                        with {aiDisplayName} Taken
                      </span>
                    ) : aiStatus?.isBlockedByAdmin ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        AI Blocked by Admin
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        No AI Plan Active
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500 mt-1.5 text-sm font-medium">
                    {hasActiveAi
                      ? `${planName} with ${aiDisplayName} (${aiStatus.remainingMinutes ?? 0} voice mins remaining)`
                      : `${planName} • Oviaan AI Agent is optional and not active yet`}
                  </p>
                  {(isManual || status === 'trial') && (
                    <div className="mt-2.5 flex items-center gap-2 text-xs font-bold text-indigo-600 bg-indigo-50 px-3 py-1.5 rounded-xl w-fit border border-indigo-100">
                      <Calendar size={14} className="text-indigo-500" />
                      <span>Expires on: {formattedExpiry}</span>
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <h4 className="text-3xl font-black text-slate-900">₹{amount}</h4>
                  <p className="text-slate-500 mt-1">
                    {status === 'trial' ? 'for trial' : isManual ? 'total cost (sponsored)' : 'per month'}
                  </p>
                </div>
              </div>

              {/* Independent Oviaan AI Plan Status Box */}
              <div
                className={`mb-6 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  hasActiveAi
                    ? 'bg-gradient-to-r from-cyan-50 to-indigo-50/60 border-cyan-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      hasActiveAi ? 'bg-cyan-600 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    <Mic size={18} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-900">
                        Oviaan Voice AI Add-On: {hasActiveAi ? aiDisplayName : aiStatus?.status === 'expired' ? `${aiStatus.planName} (Expired)` : 'Not Active'}
                      </span>
                      {aiStatus?.provisionedByAdmin && hasActiveAi && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 text-indigo-700 border border-indigo-200">
                          SuperAdmin Enabled
                        </span>
                      )}
                    </div>
                    {hasActiveAi ? (
                      <p className="text-xs text-slate-600 mt-1 font-medium">
                        Balance: <strong className="text-slate-900">{aiStatus.remainingMinutes ?? 0} mins</strong> remaining
                        {aiStatus.dailyCapMinutes ? ` • Daily cap: ${aiStatus.dailyCapMinutes} mins/day` : ''}
                        {aiStatus.purchasedTopupMinutes > 0 ? ` • Extra/Top-Up: +${aiStatus.purchasedTopupMinutes} mins` : ''}
                        {aiExpiryFormatted ? ` • Valid till ${aiExpiryFormatted}` : ''}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 mt-1">
                        Oviaan AI plans work independently with any Software Plan (Basic, Standard, or Premium). Activate any AI tier below or request SuperAdmin access.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {curFeatures.map((feature, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <CheckCircle2 size={16} className="text-emerald-500" />
                    <span className="text-sm font-semibold text-slate-700">{feature}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 bg-slate-50/50 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Calendar size={16} />
                  <span>
                    {status === 'trial' ? 'Trial Expiration Date: ' : isManual ? 'Plan Expiration Date: ' : 'Next Billing: '}
                    <span className="font-black text-slate-900">{formattedExpiry}</span>
                  </span>
                </div>
              </div>
              <div className="flex gap-3">
                <button 
                  onClick={onUpgrade}
                  className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all flex items-center gap-2 shadow-lg shadow-indigo-100"
                >
                  <ArrowUpCircle size={18} />
                  Upgrade Plan
                </button>
              </div>
            </div>
          </div>

          {/* Payment History Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-slate-100 text-slate-600 rounded-lg">
                  <History size={20} />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Payment History</h3>
              </div>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50/50 text-slate-500 text-[10px] font-black uppercase tracking-widest border-b border-slate-100">
                  <tr>
                    <th className="px-8 py-4">Date</th>
                    <th className="px-8 py-4">Amount</th>
                    <th className="px-8 py-4">Status</th>
                    <th className="px-8 py-4 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(subscription?.paymentHistory || []).length > 0 ? (
                    subscription.paymentHistory.map((payment, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-8 py-4 text-sm font-bold text-slate-700">{new Date(payment.date).toLocaleDateString('en-GB')}</td>
                        <td className="px-8 py-4 text-sm font-black text-slate-900">₹{payment.amount}</td>
                        <td className="px-8 py-4">
                          <span className="px-2 py-1 bg-emerald-50 text-emerald-600 text-[8px] font-black uppercase rounded-lg border border-emerald-100">
                            {payment.status}
                          </span>
                        </td>
                        <td className="px-8 py-4 text-right">
                          <button className="text-xs font-bold text-indigo-600 hover:underline">Download</button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="4" className="px-8 py-12 text-center text-slate-400 font-medium">
                        No payment records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-8">
          {/* Billing Contact Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-8">
            <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-6">Support & Billing</h4>
            <div className="space-y-6">
              <div className="flex items-start gap-4 p-4 bg-orange-50 rounded-2xl border border-orange-100">
                <div className="mt-1">
                  <AlertCircle size={20} className="text-orange-500" />
                </div>
                <div>
                  <h5 className="text-sm font-bold text-slate-900">Have questions?</h5>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    If you have issues with your subscription or billing, contact our support team.
                  </p>
                  <button 
                    onClick={() => alert("Support Details:\n\nPhone: 8874614138\nEmail: amitmaurya3276@gmail.com")}
                    className="text-xs font-bold text-orange-600 mt-3 hover:underline"
                  >
                    Contact Support
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full Software & Oviaan AI Agent Pricing Comparison Tables */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div>
            <h3 className="text-xl font-black text-slate-900">Oviaan AI Agent Pricing & Feature Matrix</h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Compare Oviaan Voice AI Add-On plans, usage limits, and top-up packs.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 w-fit">
            <button
              type="button"
              onClick={() => setBillingCycleView('monthly')}
              className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition ${
                billingCycleView === 'monthly' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycleView('yearly')}
              className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition ${
                billingCycleView === 'yearly' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'
              }`}
            >
              Yearly
            </button>
          </div>
        </div>

        <PricingComparisonTables theme="light" billingCycle={billingCycleView} enableCheckout />
      </div>
    </div>
  );
};

export default BillingSubscriptionTab;
