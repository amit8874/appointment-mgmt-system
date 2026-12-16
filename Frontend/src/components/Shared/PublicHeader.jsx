import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Link } from 'react-router-dom';
import { Menu, X, Tag, ShoppingBag, ChevronDown, Calendar, FileText, User, ShieldPlus, ClipboardList, Lock, MessageSquare, CreditCard, Video, PenTool, Layout, Sparkles, Check, AlertCircle, Heart, TrendingUp, Stethoscope, Smartphone, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const PublicHeader = () => {
  const isMobileApp = Capacitor.isNativePlatform();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [mobileProductOpen, setMobileProductOpen] = useState(false);

  const features = [
    { title: "Scheduling", icon: <Calendar size={18} className="text-indigo-500" />, desc: "Appointment management", to: "/features/scheduling" },
    { title: "Documentation", icon: <FileText size={18} className="text-blue-500" />, desc: "Clinical records", to: "/features/documentation" },
    { title: "Patient Portal", icon: <User size={18} className="text-purple-500" />, desc: "Client self-service", to: "/features/patient-portal" },
    { title: "Health Records", icon: <ShieldPlus size={18} className="text-emerald-500" />, desc: "Secure vitals tracking", to: "/features/health-records" },
    { title: "Billing", icon: <ClipboardList size={18} className="text-orange-500" />, desc: "Invoicing & revenue", to: "/features/billing" },
    { title: "Compliance", icon: <Lock size={18} className="text-slate-500" />, desc: "HIPAA & security", to: "/features/compliance" },
    { title: "TeleEmergency 24*7", icon: <AlertCircle size={18} className="text-red-500" />, desc: "Immediate online care", to: "/features/tele-emergency", isComingSoon: true },
    { title: "Communications", icon: <MessageSquare size={18} className="text-sky-500" />, desc: "Secure messaging", to: "/features/communications" },
    { title: "Payments", icon: <CreditCard size={18} className="text-violet-500" />, desc: "Online collection", to: "/features/payments" },
    { title: "Telehealth", icon: <Video size={18} className="text-rose-500" />, desc: "Remote consultations", to: "/features/telehealth" },
    { title: "Clinical Notes", icon: <PenTool size={18} className="text-amber-500" />, desc: "Smart note taking", to: "/features/clinical-notes" },
    { title: "Family & Pet Care", icon: <Heart size={18} className="text-rose-500" />, desc: "One platform for everyone", to: "/features/family-pet-care", isComingSoon: true },
    { title: "Partner Program", icon: <TrendingUp size={18} className="text-emerald-500" />, desc: "Earn by referring clinics", to: "/features/partner-program", isComingSoon: true }
  ];

  return (
    <>
      <div className="fixed top-6 left-0 right-0 z-[100] px-4">
        <header className="relative max-w-7xl mx-auto bg-white/90 backdrop-blur-md border-[1.5px] border-slate-900 rounded-full shadow-xl px-5 xl:px-8 h-[72px] lg:h-20 flex items-center justify-between gap-3">
          
          {/* Left Section: Logo + Navigation (desktop) */}
          <div className="flex items-center gap-4 xl:gap-8 min-w-0">
              <Link to="/" className="flex items-center gap-2 group shrink-0">
                 <img src="/logo.png" alt="Oviaan Logo" className="h-14 lg:h-16 w-auto group-hover:scale-105 transition-transform" />
              </Link>

              <nav className="hidden lg:flex items-center gap-3.5 xl:gap-6 text-[13px] xl:text-sm">
                <div 
                  className="group py-4"
                  onMouseEnter={() => setProductMenuOpen(true)}
                  onMouseLeave={() => setProductMenuOpen(false)}
                >
                  <button className="flex items-center gap-1 text-sm font-bold text-slate-700 hover:text-blue-600 transition-all whitespace-nowrap">
                    Product <ChevronDown size={14} className={`transition-transform duration-300 ${productMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence>
                    {productMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 15, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="absolute left-1/2 -translate-x-1/2 top-full pt-2 w-[850px] z-[110]"
                      >
                        <div className="bg-white rounded-[2rem] shadow-2xl border border-slate-100 overflow-hidden flex">
                          {/* Left Side: Features */}
                          <div className="flex-1 p-8">
                            <h3 className="text-sm font-black text-slate-900 mb-8 uppercase tracking-widest px-2">Features</h3>
                            <div className="grid grid-cols-3 gap-x-4 gap-y-2">
                              {features.map((f, i) => {
                                const Comp = f.isComingSoon ? 'div' : Link;
                                return (
                                  <Comp 
                                    key={i} 
                                    to={!f.isComingSoon ? f.to : undefined} 
                                    className={`group/item flex items-center gap-3 p-3 rounded-2xl transition-all relative ${f.isComingSoon ? 'cursor-not-allowed' : 'hover:bg-slate-50 active:scale-95'}`}
                                  >
                                    <div className={`w-10 h-10 rounded-xl bg-white shadow-sm border border-slate-100 flex items-center justify-center group-hover/item:shadow-md transition-all ${f.isComingSoon ? 'grayscale-[0.5]' : ''}`}>
                                      {f.icon}
                                    </div>
                                    <div>
                                      <div className="flex items-center gap-1.5">
                                        <p className={`text-sm font-bold transition-colors ${f.isComingSoon ? 'text-slate-500' : 'text-slate-800 group-hover/item:text-blue-600'}`}>{f.title}</p>
                                        {f.isComingSoon && (
                                          <span className="text-[7px] font-black bg-slate-100 text-slate-400 px-1.5 py-0.5 rounded-full uppercase tracking-tighter border border-slate-200/50">Soon</span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-slate-400 font-medium">{f.desc}</p>
                                    </div>

                                    {/* Coming Soon Overlay on Hover */}
                                    {f.isComingSoon && (
                                      <div className="absolute inset-x-0 -bottom-1 opacity-0 group-hover/item:opacity-100 transition-all translate-y-2 group-hover/item:translate-y-0 pointer-events-none z-20 flex justify-center">
                                         <div className="bg-slate-900 text-white text-[9px] font-bold px-3 py-1.5 rounded-lg shadow-xl flex items-center gap-2">
                                            <Sparkles size={10} className="text-blue-400" />
                                            Feature Coming Soon
                                         </div>
                                      </div>
                                    )}
                                  </Comp>
                                );
                              })}
                            </div>
                          </div>

                          {/* Right Side: Oviaan AI */}
                          <div className="w-[280px] bg-slate-50/50 border-l border-slate-100 p-8 flex flex-col relative overflow-hidden">
                            {/* Decorative Glow */}
                            <div className="absolute top-0 right-0 w-32 h-32 bg-blue-400/10 rounded-full blur-[40px] -mr-16 -mt-16" />
                            <div className="absolute bottom-0 right-0 w-24 h-24 bg-purple-400/10 rounded-full blur-[40px] -mr-12 -mb-12" />

                            <div className="relative z-10 flex flex-col h-full">
                              <div className="flex items-center gap-3 mb-6">
                                <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/20">
                                  <Sparkles size={20} className="text-white animate-pulse" />
                                </div>
                                <div className="leading-tight">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Powered by</p>
                                  <p className="text-lg font-black text-indigo-950">{import.meta.env.VITE_APP_NAME || 'Oviaan'} AI</p>

                                </div>
                              </div>

                              <ul className="space-y-4 mb-8">
                                {[
                                  "Get Instant Answers",
                                  "Generate perfect notes",
                                  "Draft responses"
                                ].map((point, i) => (
                                  <li key={i} className="flex items-center gap-2.5">
                                    <div className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                                      <Check size={10} className="text-emerald-600 stroke-[3]" />
                                    </div>
                                    <span className="text-xs font-bold text-slate-600">{point}</span>
                                  </li>
                                ))}
                              </ul>

                              <div className="mt-auto">
                                <Link 
                                  to="/oviaan-ai"
                                  onClick={() => setProductMenuOpen(false)}
                                  className="block w-full text-center py-3 bg-white border border-slate-200 rounded-xl text-xs font-black text-slate-700 shadow-sm hover:shadow-md hover:border-indigo-200 hover:text-indigo-600 transition-all active:scale-95"
                                >
                                  Ask Oviaan AI
                                </Link>
                              </div>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <Link 
                  to="/find-doctors" 
                  className="text-sm font-bold text-slate-700 hover:text-blue-600 transition-all flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Stethoscope size={15} className="text-blue-600 shrink-0" />
                  Find Doctors
                </Link>
                <Link 
                  to="/community" 
                  className="text-sm font-bold text-slate-700 hover:text-blue-600 transition-all flex items-center gap-1.5 whitespace-nowrap"
                >
                  <MessageSquare size={15} className="text-emerald-600 shrink-0" />
                  Community
                </Link>
                <a 
                  href="/#pricing" 
                  className="text-sm font-bold text-slate-700 hover:text-blue-600 transition-all whitespace-nowrap"
                >
                  Pricing
                </a>
                <a 
                  href="/#download-app" 
                  className="text-sm font-bold text-indigo-600 hover:text-indigo-700 transition-all flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Smartphone size={15} className="text-indigo-600 shrink-0" />
                  Doctor App
                </a>
                <div className="relative group/medicine">
                  <div 
                    className="px-4 py-2 text-sm font-extrabold text-orange-600 bg-orange-50 border border-orange-100 rounded-full cursor-not-allowed opacity-80 flex items-center gap-2 whitespace-nowrap"
                  >
                    Order Medicine
                    <Lock size={12} className="text-orange-400 shrink-0" />
                  </div>
                  
                  {/* Coming Soon Tooltip */}
                  <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 opacity-0 group-hover/medicine:opacity-100 transition-all translate-y-2 group-hover/medicine:translate-y-0 pointer-events-none z-[120]">
                    <div className="bg-slate-900 text-white text-[10px] font-black px-4 py-2 rounded-xl shadow-2xl flex items-center gap-2 whitespace-nowrap border border-slate-800">
                      <Sparkles size={12} className="text-orange-400 animate-pulse" />
                      COMING SOON
                    </div>
                  </div>
                </div>
              </nav>
          </div>

          {/* Right Section: Action Buttons + Mobile Hamburger */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Desktop Action Buttons */}
            <Link 
              to="/login" 
              className="hidden lg:inline-flex px-5 py-2.5 text-sm font-bold text-slate-700 hover:text-blue-600 transition-all border border-slate-200 rounded-full hover:border-blue-200 hover:bg-blue-50/50 whitespace-nowrap"
            >
              Log in
            </Link>
            <Link 
              to="/register-organization" 
              className="hidden lg:inline-flex px-6 py-2.5 bg-blue-600 text-white rounded-full font-bold hover:bg-blue-700 transition-all text-sm shadow-lg shadow-blue-500/20 active:scale-95 whitespace-nowrap"
            >
              Try for free
            </Link>

            {/* Mobile View SignIn Button — Only visible below lg */}
            <Link
              to="/login"
              className="lg:hidden inline-flex items-center justify-center px-3.5 py-1.5 bg-blue-600 text-white rounded-full font-bold text-xs shadow-md shadow-blue-500/25 hover:bg-blue-700 active:scale-95 transition-all whitespace-nowrap"
            >
              Sign In
            </Link>

            {/* Mobile Hamburger — visible below lg */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-slate-200 bg-white hover:bg-slate-50 transition-all shadow-sm active:scale-95"
              aria-label="Open menu"
            >
              <Menu size={18} className="text-slate-700" />
            </button>
          </div>

        </header>
      </div>

      {/* ── Mobile Right Sidebar ── */}
      {/* Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-[200] bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Drawer */}
      <div
        className={`fixed top-0 right-0 h-full w-72 bg-white z-[210] shadow-2xl flex flex-col transition-transform duration-300 ease-in-out lg:hidden ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
          <img src="/logo.png" alt="Logo" className="h-14 w-auto" />
          <button
            onClick={() => setSidebarOpen(false)}
            className="w-9 h-9 flex items-center justify-center rounded-full border border-slate-200 hover:bg-slate-50 transition-all active:scale-95"
          >
            <X size={18} className="text-slate-600" />
          </button>
        </div>

        {/* Drawer Nav Links */}
        <nav className="flex flex-col gap-3 px-5 py-6 overflow-y-auto max-h-[calc(100vh-250px)] scrollbar-hide">
          <Link
            to="/find-doctors"
            onClick={() => setSidebarOpen(false)}
            className="px-4 py-2.5 rounded-xl font-bold text-sm text-slate-800 hover:bg-slate-50 flex items-center gap-2 border border-slate-100"
          >
            <Stethoscope size={16} className="text-blue-600" />
            Find Doctors
          </Link>
          <Link
            to="/community"
            onClick={() => setSidebarOpen(false)}
            className="px-4 py-2.5 rounded-xl font-bold text-sm text-emerald-800 bg-emerald-50/70 hover:bg-emerald-50 flex items-center gap-2 border border-emerald-100"
          >
            <MessageSquare size={16} className="text-emerald-600" />
            Oviaan Community
          </Link>
          <Link
            to="/register-organization"
            onClick={() => setSidebarOpen(false)}
            className="px-4 py-2.5 rounded-xl font-bold text-sm text-indigo-700 bg-indigo-50 border border-indigo-100 flex items-center justify-between"
          >
            <span>For Doctors / List Clinic</span>
            <span className="text-[9px] font-bold bg-indigo-600 text-white px-2 py-0.5 rounded-full">Free Trial</span>
          </Link>
          {/* Product Menu Mobile */}
          <div className="flex flex-col gap-1">
            <button
              onClick={() => setMobileProductOpen(!mobileProductOpen)}
              className={`flex items-center justify-between w-full px-5 py-4 rounded-2xl transition-all active:scale-95 ${mobileProductOpen ? 'bg-indigo-50 border border-indigo-100 shadow-sm' : 'bg-slate-50 border border-slate-100'}`}
            >
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${mobileProductOpen ? 'bg-indigo-600 shadow-lg shadow-indigo-500/30' : 'bg-slate-200'}`}>
                  <Layout size={18} className={mobileProductOpen ? 'text-white' : 'text-slate-600'} />
                </div>
                <div className="text-left">
                  <p className="font-black text-slate-800 text-sm tracking-tight">Product</p>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">Browse Features</p>
                </div>
              </div>
              <ChevronDown size={18} className={`text-slate-400 transition-transform duration-300 ${mobileProductOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {mobileProductOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="overflow-hidden bg-slate-50/50 rounded-2xl border border-slate-100/50 mt-1"
                >
                  <div className="p-2 grid grid-cols-1 gap-1">
                    {features.map((f, i) => {
                      const Comp = f.isComingSoon ? 'div' : Link;
                      return (
                        <Comp
                          key={i}
                          to={!f.isComingSoon ? f.to : undefined}
                          onClick={() => {
                            if (!f.isComingSoon) {
                              setSidebarOpen(false);
                              setMobileProductOpen(false);
                            }
                          }}
                          className={`flex items-center justify-between p-3 rounded-xl transition-all ${f.isComingSoon ? 'opacity-60 cursor-not-allowed' : 'hover:bg-white active:scale-95'}`}
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-white shadow-sm border border-slate-100 flex items-center justify-center">
                              {f.icon}
                            </div>
                            <p className="text-xs font-bold text-slate-700">{f.title}</p>
                          </div>
                          {f.isComingSoon && (
                            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest bg-slate-100 px-2 py-0.5 rounded-full">Soon</span>
                          )}
                        </Comp>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <a
            href="/#download-app"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-4 px-5 py-4 bg-indigo-50 border border-indigo-100 rounded-2xl hover:bg-indigo-100 transition-all group active:scale-95"
          >
            <div className="w-10 h-10 bg-gradient-to-tr from-indigo-600 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Smartphone size={18} className="text-white" />
            </div>
            <div>
              <p className="font-black text-slate-800 text-sm tracking-tight flex items-center gap-1.5">
                Doctor App
                <span className="text-[9px] bg-indigo-600 text-white font-bold px-1.5 py-0.5 rounded-full">APK</span>
              </p>
              <p className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest mt-0.5">Download for Android</p>
            </div>
          </a>

          <a
            href="/#pricing"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-4 px-5 py-4 bg-blue-50 border border-blue-100 rounded-2xl hover:bg-blue-100 transition-all group active:scale-95"
          >
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/30">
              <Tag size={18} className="text-white" />
            </div>
            <div>
              <p className="font-black text-slate-800 text-sm tracking-tight">Pricing</p>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">View our plans</p>
            </div>
          </a>

          <div
            className="flex items-center justify-between px-5 py-4 bg-orange-50/50 border border-orange-100/50 rounded-2xl cursor-not-allowed group"
          >
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 bg-orange-200 rounded-xl flex items-center justify-center shadow-sm">
                <ShoppingBag size={18} className="text-orange-500" />
              </div>
              <div>
                <p className="font-black text-slate-400 text-sm tracking-tight">Order Medicine</p>
                <p className="text-[10px] font-bold text-orange-500 uppercase tracking-widest mt-0.5">Coming Soon</p>
              </div>
            </div>
            <Lock size={16} className="text-orange-200" />
          </div>
        </nav>

        {/* Auth Buttons at bottom */}
        <div className="mt-auto px-5 pb-8 space-y-3">
          <Link
            to="/login"
            onClick={() => setSidebarOpen(false)}
            className="w-full flex items-center justify-center py-3.5 border-2 border-slate-200 rounded-2xl font-black text-sm text-slate-700 hover:bg-slate-50 transition-all active:scale-95"
          >
            Log in
          </Link>
          <Link
            to="/register-organization"
            onClick={() => setSidebarOpen(false)}
            className="w-full flex items-center justify-center py-3.5 bg-blue-600 text-white rounded-2xl font-black text-sm hover:bg-blue-700 transition-all shadow-xl shadow-blue-500/20 active:scale-95"
          >
            Try for free
          </Link>
        </div>
      </div>
    </>
  );
};

export default PublicHeader;
