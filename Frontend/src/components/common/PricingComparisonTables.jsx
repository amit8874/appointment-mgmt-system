import React, { useEffect, useState } from 'react';
import { Check, X, Sparkles, Mic, Zap, Crown, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { subscriptionApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  AI_ADDON_PLANS,
  AI_COMPARISON_ROWS,
  AI_TOPUP_PACKS,
} from '../../constants/pricingPlans';

const renderCell = (val, isDark) => {
  if (val && typeof val === 'object') {
    if (val.ok === true) {
      return (
        <div className="inline-flex items-center gap-2 text-left leading-snug">
          <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-500 text-white shrink-0 shadow-sm">
            <Check size={13} strokeWidth={3} />
          </span>
          <span className={`text-xs sm:text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
            {val.text}{' '}
            {val.note && (
              <span className={`italic font-normal ${isDark ? 'text-slate-300' : 'text-slate-500'}`}>
                {val.note}
              </span>
            )}
          </span>
        </div>
      );
    }
    if (val.ok === false) {
      return (
        <div className="inline-flex items-center gap-2 text-left leading-snug">
          <span className="inline-flex items-center justify-center w-5 h-5 text-rose-500 shrink-0">
            <X size={16} strokeWidth={3} />
          </span>
          <span
            className={`text-xs sm:text-sm font-medium ${val.italic ? 'italic' : ''} ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {val.text}{' '}
            {val.note && (
              <span className={`italic font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {val.note}
              </span>
            )}
          </span>
        </div>
      );
    }
    if (val.badge) {
      return (
        <span className={`inline-block font-extrabold text-xs sm:text-sm ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}>
          {val.badge}
        </span>
      );
    }
    return (
      <span className={`text-xs sm:text-sm font-semibold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
        {val.text}
      </span>
    );
  }

  if (val === true) {
    return (
      <div className="inline-flex items-center gap-2">
        <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-500 text-white shrink-0 shadow-sm">
          <Check size={13} strokeWidth={3} />
        </span>
        <span className={`text-xs sm:text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
          Included
        </span>
      </div>
    );
  }
  if (val === false) {
    return (
      <div className="inline-flex items-center gap-2">
        <span className="inline-flex items-center justify-center w-5 h-5 text-rose-500 shrink-0">
          <X size={16} strokeWidth={3} />
        </span>
        <span className={`text-xs sm:text-sm font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          Not Included
        </span>
      </div>
    );
  }
  return <span className={`font-semibold text-xs sm:text-sm ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>{val}</span>;
};

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

export default function PricingComparisonTables({
  theme = 'light',
  billingCycle = 'monthly',
  onSelectAiAction = null,
  enableCheckout = false,
}) {
  const isDark = theme === 'dark';
  const { user, isAuthenticated } = useAuth();
  const [aiStatus, setAiStatus] = useState(null);
  const [buyingKey, setBuyingKey] = useState(null);

  useEffect(() => {
    if (!enableCheckout || !isAuthenticated) return;
    let mounted = true;
    subscriptionApi
      .getAiStatus()
      .then((res) => {
        if (mounted && res?.success) setAiStatus(res.data);
      })
      .catch(() => {});

    const onUpdated = (e) => {
      if (mounted && e?.detail) setAiStatus(e.detail);
    };
    window.addEventListener('oviaan:ai-status-updated', onUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('oviaan:ai-status-updated', onUpdated);
    };
  }, [enableCheckout, isAuthenticated]);

  const startAiCheckout = async ({ itemType, aiPlan, topupPackId, label }) => {
    try {
      setBuyingKey(aiPlan || topupPackId);
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        toast.error('Failed to load Razorpay payment gateway. Please try again.');
        setBuyingKey(null);
        return;
      }

      const orderRes = await subscriptionApi.createAiOrder({
        itemType,
        aiPlan,
        billingCycle,
        topupPackId,
      });

      const order = orderRes?.order;
      if (!order?.id) {
        toast.error('Could not initiate payment order.');
        setBuyingKey(null);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.key,
        amount: order.amount,
        currency: order.currency || 'INR',
        name: 'Oviaan Voice AI',
        description: label,
        order_id: order.id,
        prefill: {
          email: user?.email || '',
          name: user?.name || '',
        },
        theme: { color: '#0891b2' },
        handler: async (response) => {
          try {
            const verifyRes = await subscriptionApi.verifyAiPayment({
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
              itemType,
              aiPlan,
              billingCycle,
              topupPackId,
            });
            if (verifyRes?.aiStatus) {
              setAiStatus(verifyRes.aiStatus);
              window.dispatchEvent(
                new CustomEvent('oviaan:ai-status-updated', { detail: verifyRes.aiStatus })
              );
            }
            toast.success(verifyRes?.message || `${label} activated!`);
          } catch (err) {
            toast.error(err.response?.data?.message || 'Payment verification failed');
          } finally {
            setBuyingKey(null);
          }
        },
        modal: {
          ondismiss: () => setBuyingKey(null),
        },
      });
      rzp.open();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to start AI checkout');
      setBuyingKey(null);
    }
  };

  const cardSurface = isDark
    ? 'bg-gray-900/60 border-white/10 text-white'
    : 'bg-white border-slate-200 text-slate-900 shadow-lg shadow-slate-100/70';

  const tableShell = isDark
    ? 'bg-gray-900/50 border-white/10 text-slate-200'
    : 'bg-white border-slate-200 text-slate-800 shadow-xl shadow-slate-100/80';

  const headerRowCls = isDark
    ? 'bg-white/5 border-b border-white/10 text-white'
    : 'bg-slate-50 border-b border-slate-200 text-slate-900';

  const bodyRowCls = isDark
    ? 'border-b border-white/5 hover:bg-white/[0.03]'
    : 'border-b border-slate-100 hover:bg-slate-50/70';

  return (
    <div className="space-y-12 mt-14">
      {/* Option B: Oviaan Voice AI Agent Add-On Plans */}
      <div id="ai-agent-pricing">
        <div className="text-center mb-10">
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider mb-3 ${
              isDark
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/30'
                : 'bg-cyan-50 text-cyan-700 border border-cyan-200'
            }`}
          >
            <Mic size={13} /> Optional Add-On • Oviaan Voice AI
          </span>
          <h3 className={`text-2xl sm:text-3xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Oviaan AI Voice Agent Plans & Usage Limits
          </h3>
          <p className={`text-sm mt-2 max-w-2xl mx-auto ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Add Jarvis-style hands-free voice control to any clinic software plan (Basic, Standard, or Premium). Pay only for the AI tier you need.
          </p>

          {enableCheckout && aiStatus && (
            <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-xs font-bold">
              <span className={isDark ? 'text-cyan-200' : 'text-cyan-800'}>
                Active AI Plan: <strong className="uppercase">{aiStatus.planName || 'No AI Plan Active'}</strong>
              </span>
              {aiStatus.plan !== 'none' && aiStatus.status !== 'inactive' && (
                <>
                  <span className="opacity-40">•</span>
                  <span className={aiStatus.remainingMinutes > 5 ? 'text-emerald-600' : 'text-rose-600'}>
                    Remaining Balance: {aiStatus.remainingMinutes ?? 0} Voice Mins
                  </span>
                  {aiStatus.dailyCapMinutes > 0 && (
                    <>
                      <span className="opacity-40">•</span>
                      <span className={isDark ? 'text-slate-300' : 'text-slate-600'}>
                        Today: {Math.floor((aiStatus.usedTodaySeconds || 0) / 60)}/{aiStatus.dailyCapMinutes} mins
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* 3 AI Add-On Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
          {AI_ADDON_PLANS.map((aiPlan) => {
            const price = billingCycle === 'yearly' ? aiPlan.yearlyPrice : aiPlan.monthlyPrice;
            const suffix = billingCycle === 'yearly' ? '/yr' : '/mo';
            const isPopular = Boolean(aiPlan.badge);

            return (
              <div
                key={aiPlan.key}
                className={`relative rounded-3xl p-6 sm:p-7 border flex flex-col justify-between transition-all ${
                  isPopular
                    ? isDark
                      ? 'bg-cyan-950/30 border-cyan-400/50 shadow-xl shadow-cyan-500/10'
                      : 'bg-gradient-to-b from-cyan-50/60 to-white border-2 border-cyan-500 shadow-xl shadow-cyan-500/10'
                    : `${cardSurface} border`
                }`}
              >
                {aiPlan.badge && (
                  <span className="absolute -top-3.5 right-6 inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-cyan-600 text-white shadow-md">
                    <Sparkles size={11} /> {aiPlan.badge}
                  </span>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h4 className="text-lg sm:text-xl font-black">{aiPlan.name}</h4>
                    {aiPlan.key === 'ai_premium' && <Crown size={18} className="text-amber-500 shrink-0" />}
                  </div>
                  <p className={`text-xs font-medium mb-5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {aiPlan.tagline}
                  </p>

                  <div className="flex items-baseline gap-1.5 mb-3">
                    <span className="text-3xl sm:text-4xl font-black">₹{price.toLocaleString('en-IN')}</span>
                    <span className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {suffix} + GST
                    </span>
                  </div>

                  <div
                    className={`rounded-2xl p-3 mb-5 text-xs space-y-1 ${
                      isDark ? 'bg-white/5 border border-white/10' : 'bg-slate-50 border border-slate-200/80'
                    }`}
                  >
                    <div className="flex justify-between font-bold">
                      <span>Voice Limit:</span>
                      <span className="text-cyan-500">{aiPlan.voiceMinutes}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Daily Cap:</span>
                      <span className="font-semibold">{aiPlan.dailyCap}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Doctors:</span>
                      <span className="font-semibold">{aiPlan.doctorsIncluded}</span>
                    </div>
                  </div>

                  <ul className="space-y-2.5 mb-5">
                    {aiPlan.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-xs sm:text-sm">
                        <Check size={15} className="text-emerald-500 mt-0.5 shrink-0" />
                        <span className={isDark ? 'text-slate-200' : 'text-slate-700'}>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div
                    className={`text-[11px] font-bold px-3 py-2 rounded-xl text-center mb-3 ${
                      isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {aiPlan.comboExample}
                  </div>
                  {enableCheckout ? (
                    <button
                      type="button"
                      disabled={buyingKey === aiPlan.key || (aiStatus?.plan === aiPlan.key && aiStatus?.status === 'active')}
                      onClick={() =>
                        startAiCheckout({
                          itemType: 'addon',
                          aiPlan: aiPlan.key,
                          label: `${aiPlan.name} (${billingCycle})`,
                        })
                      }
                      className={`w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                        aiStatus?.plan === aiPlan.key && aiStatus?.status === 'active'
                          ? 'bg-emerald-600 text-white cursor-default'
                          : isPopular
                          ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
                          : isDark
                          ? 'bg-white/10 hover:bg-white/20 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {buyingKey === aiPlan.key ? (
                        <>
                          <Loader2 size={14} className="animate-spin" /> Processing...
                        </>
                      ) : aiStatus?.plan === aiPlan.key && aiStatus?.status === 'active' ? (
                        'Active AI Plan'
                      ) : (
                        `Activate ${aiPlan.name.replace('Oviaan ', '')}`
                      )}
                    </button>
                  ) : (
                    onSelectAiAction && (
                      <button
                        type="button"
                        onClick={() => onSelectAiAction(aiPlan)}
                        className={`w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition ${
                          isPopular
                            ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
                            : isDark
                            ? 'bg-white/10 hover:bg-white/20 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        Choose with Trial
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* AI Agent Feature & Access Table (matches exact Feature/Access matrix layout) */}
        <div className={`rounded-2xl border overflow-hidden mb-8 ${tableShell}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left border-collapse">
              <thead>
                <tr className={`${headerRowCls} divide-x ${isDark ? 'divide-white/10' : 'divide-slate-200'}`}>
                  <th className="py-4 px-5 text-xs sm:text-sm font-black tracking-wide w-[34%]">
                    Feature / Access
                  </th>
                  {AI_ADDON_PLANS.map((p) => {
                    const price = billingCycle === 'yearly' ? p.yearlyPrice : p.monthlyPrice;
                    const suffix = billingCycle === 'yearly' ? '/yr' : '/mo';
                    return (
                      <th key={p.key} className="py-4 px-4 text-left">
                        <div className="font-black text-sm sm:text-base">
                          {p.name.replace('Oviaan AI ', '')}
                        </div>
                        <div className="text-cyan-500 font-black text-sm">
                          ₹{price.toLocaleString('en-IN')}
                          <span className="text-xs font-semibold opacity-70">{suffix}</span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {AI_COMPARISON_ROWS.map((row) => (
                  <tr
                    key={row.feature}
                    className={`${bodyRowCls} divide-x ${isDark ? 'divide-white/10' : 'divide-slate-200/80'}`}
                  >
                    <td className={`py-3.5 px-5 text-xs sm:text-sm font-bold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                      {row.feature}
                    </td>
                    {row.values.map((val, idx) => (
                      <td key={idx} className="py-3.5 px-4 text-left align-middle">
                        {renderCell(val, isDark)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* AI Minute Top-Up Packs */}
        <div
          className={`rounded-3xl border p-6 sm:p-7 ${
            isDark ? 'bg-gray-900/50 border-white/10' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
            <div>
              <h4 className={`text-base sm:text-lg font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                <Zap size={18} className="text-amber-500" /> AI Voice Top-Up Packs (When Monthly Minutes Finish)
              </h4>
              <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Need more voice time during busy months? Recharge anytime without changing your base plan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {AI_TOPUP_PACKS.map((pack) => (
              <div
                key={pack.key || pack.label}
                className={`rounded-2xl p-4 border flex items-center justify-between gap-3 ${
                  isDark ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200'
                }`}
              >
                <div>
                  <div className="font-black text-sm">{pack.label}</div>
                  <div className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{pack.note}</div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <div className="text-lg font-black text-indigo-500">
                    ₹{pack.price.toLocaleString('en-IN')}
                  </div>
                  {enableCheckout && (
                    <button
                      type="button"
                      disabled={buyingKey === pack.key}
                      onClick={() =>
                        startAiCheckout({
                          itemType: 'topup',
                          topupPackId: pack.key,
                          label: `Oviaan AI ${pack.label}`,
                        })
                      }
                      className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase tracking-wider transition disabled:opacity-60"
                    >
                      {buyingKey === pack.key ? 'Wait...' : 'Buy Pack'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
