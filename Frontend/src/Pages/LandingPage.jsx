import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Search, 
  MapPin, 
  ChevronRight, 
  ChevronLeft,
  Zap,
  Activity,
  Shield,
  Heart,
  ChevronDown,
  Navigation,
  Loader,
  User,
  FileText,
  List,
  QrCode,
  Barcode,
  TableProperties,
  PenTool,
  Check,
  Plus,
  Crown,
  Sparkles,
  Store,
  Calendar,
  BarChart3,
  LayoutDashboard,
  Play,
  Pause,
  Monitor,
  CheckCircle2,
  MessageSquare,
  Globe,
  Smartphone,
  Download,
  CalendarCheck,
  ShieldCheck
} from 'lucide-react';

import api from '../services/api';
import { Capacitor } from '@capacitor/core';
import PublicHeader from '../components/Shared/PublicHeader';
import PublicFooter from '../components/Shared/PublicFooter';

import TrialModal from '../Component/Shared/TrialModal';
import ChatBot from '../Component/Shared/ChatBot';
import Skeleton from '../components/Shared/Skeleton';
import PricingComparisonTables from '../components/common/PricingComparisonTables';
import { getLocalKeywordSuggestions, searchQueryToSlug } from '../utils/doctorSearchKeywords';

const SpecialtyCard = ({ image, name, onClick }) => (
  <motion.div 
    whileHover={{ y: -5 }}
    className="flex flex-col items-center cursor-pointer group"
    onClick={onClick}
  >
    <div className="w-24 h-24 rounded-full overflow-hidden bg-slate-100 mb-3 border-2 border-transparent group-hover:border-blue-400 transition-all p-2">
      <img src={image} alt={name} className="w-full h-full object-contain" />
    </div>
    <span className="text-slate-800 font-bold text-sm text-center line-clamp-2">{name}</span>
    <span className="text-blue-500 text-xs font-bold mt-1 opacity-0 group-hover:opacity-100 transition-all uppercase tracking-wider">Consult Now</span>
  </motion.div>
);

const StakeholderCard = ({ title, description, delay = 0, content }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true }}
    transition={{ delay }}
    className="bg-white rounded-[2rem] p-6 border border-slate-200 shadow-sm flex flex-col h-full group hover:shadow-xl hover:shadow-blue-500/5 transition-all duration-500"
  >
    <div className="mb-6">
       <h3 className="text-xl font-black text-slate-900 mb-2">{title}</h3>
       <p className="text-sm font-medium text-slate-500 leading-relaxed">{description}</p>
    </div>
    <div className="flex-1 bg-[#f8fafc] rounded-2xl p-4 border border-slate-100 overflow-hidden relative min-h-[300px]">
       {content}
    </div>
  </motion.div>
);


const ServiceCard = ({ image, title, description, color, link = "/login" }) => (
  <motion.div 
    whileHover={{ y: -5 }}
    className="bg-white rounded-3xl overflow-hidden shadow-lg border border-slate-100 group transition-all"
  >
    <div className={`h-40 ${color} flex items-center justify-center p-4 overflow-hidden`}>
      <img src={image} alt={title} className="w-full h-full object-contain group-hover:scale-110 transition-transform duration-500" />
    </div>
    <div className="p-6">
      <h3 className="text-xl font-black text-slate-800 mb-2">{title}</h3>
      <p className="text-slate-500 text-sm mb-4 leading-relaxed">{description}</p>
      <Link to={link} className="text-blue-600 font-bold flex items-center gap-1 group-hover:gap-2 transition-all">
        Book Now <ChevronRight size={16} />
      </Link>
    </div>
  </motion.div>
);

const PricingFeature = ({ text, isPlus = false }) => (
  <li className="flex items-start gap-2.5 group/item">
    <div className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${isPlus ? 'bg-blue-100 text-blue-600' : 'bg-slate-50 text-slate-400 border border-slate-200 group-hover/item:border-blue-200 group-hover/item:bg-blue-50 transition-colors'}`}>
      {isPlus ? <Plus size={10} className="font-black" /> : <Check size={12} className="stroke-[3]" />}
    </div>
    <span className={`text-sm font-medium ${isPlus ? 'text-slate-900 font-bold' : 'text-slate-600'}`}>{text}</span>
  </li>
);

const PANELS_SHOWCASE = [
  {
    id: 'admin',
    tag: 'ADMIN PANEL',
    title: 'Real-Time Financial & Expense Dashboard',
    subtitle: 'Track total revenue, expenses, net profit, and financial ratios instantly.',
    role: 'Admin & Operations',
    icon: LayoutDashboard,
    badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
    accentColor: '#6366f1',
    image: '/landing/panel_admin_expense.png',
    highlights: [
      { label: 'Total Revenue Tracking', val: '₹74,220' },
      { label: 'Expense Channel Analytics', val: 'Real-time' },
      { label: 'Profitability Metric', val: 'Net Profit' }
    ],
    features: [
      'Real-time financial reconciliation & gross patient invoice tracking',
      'Expense breakdowns for equipment, consumable products & lab cases',
      'Visual financial ratio charts (Revenue vs Expenses comparison)',
      'One-click data refresh & monthly profitability reporting'
    ]
  },
  {
    id: 'patient-profile',
    tag: 'PATIENT PROFILE PANEL',
    title: '360° Comprehensive Patient Directory & Profile',
    subtitle: 'Access complete medical records, vitals, visit history, and emergency notes.',
    role: 'Doctors & Staff',
    icon: User,
    badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    accentColor: '#10b981',
    image: '/landing/panel_patient_profile.png',
    highlights: [
      { label: 'Patient History', val: '100% Digital' },
      { label: 'Vitals & Metrics', val: 'Live BP/BMI' },
      { label: 'Visit Timelines', val: 'Auto Synced' }
    ],
    features: [
      'Interactive patient directory with search & queue list',
      'Past visit timeline with confirmed appointment badges',
      'Vitals recording (BMI, Weight, Height, Blood Pressure)',
      'Emergency contacts, conditions & allergy alert logs'
    ]
  },
  {
    id: 'appointment-booking',
    tag: 'BOOKING PANEL',
    title: 'Smart Patient Registration & Slot Selector',
    subtitle: 'Streamlined appointment booking with morning, afternoon & evening slots.',
    role: 'Receptionist & Patient Panel',
    icon: Calendar,
    badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    accentColor: '#3b82f6',
    image: '/landing/panel_appointment_booking.png',
    highlights: [
      { label: 'Slot Intervals', val: '15 Min Slots' },
      { label: 'WhatsApp Alerts', val: 'Instant Send' },
      { label: 'Payment Status', val: 'Paid/Pending' }
    ],
    features: [
      'Smart time-slot grid across Morning, Afternoon & Evening slots',
      'Instant patient registration & auto patient ID generation',
      'Direct WhatsApp confirmation message dispatch',
      'Flexible payment modes (Pending/Unpaid, Cash, Online) & free visit toggle'
    ]
  },
  {
    id: 'clinic-analysis',
    tag: 'ANALYTICS PANEL',
    title: 'Clinic Analytics & Patient Demographics Insights',
    subtitle: 'Visualize performance metrics, patient age groups, and gender ratios.',
    role: 'Clinic Management',
    icon: BarChart3,
    badgeColor: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
    accentColor: '#a855f7',
    image: '/landing/panel_clinic_analysis.png',
    highlights: [
      { label: 'Age Demographics', val: 'Structured' },
      { label: 'Gender Breakdown', val: 'Pie Analytics' },
      { label: 'Filterable Insights', val: 'Doctor-wise' }
    ],
    features: [
      'Interactive gender distribution pie charts',
      'Patient age group categorization (18-34, 35-49, 50+)',
      'Comprehensive tabs: Overview, Revenue, Appointments, Patients, Doctors & Pharmacy',
      'Customizable date ranges & export options for deep analytics'
    ]
  }
];

const SoftwareShowcaseSection = () => {
  const [activeTab, setActiveTab] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const currentPanel = PANELS_SHOWCASE[activeTab];
  const IconComponent = currentPanel.icon;

  useEffect(() => {
    if (!isPlaying || hovered) return;
    const interval = setInterval(() => {
      setActiveTab((prev) => (prev + 1) % PANELS_SHOWCASE.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [isPlaying, hovered]);

  const handleNext = () => {
    setActiveTab((prev) => (prev + 1) % PANELS_SHOWCASE.length);
  };

  const handlePrev = () => {
    setActiveTab((prev) => (prev - 1 + PANELS_SHOWCASE.length) % PANELS_SHOWCASE.length);
  };

  return (
    <section className="py-24 px-4 bg-[#0a0f1d] text-white overflow-hidden relative border-t border-b border-slate-800">
      {/* Dynamic Background Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-blue-600/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-96 h-96 bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />
      
      <div className="max-w-7xl mx-auto relative z-10">
        
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-500/20 to-indigo-500/20 border border-blue-500/30 rounded-full text-blue-400 font-bold text-xs uppercase tracking-widest mb-6"
          >
            <Sparkles size={14} className="text-blue-400" />
            <span>Interactive Software Showcase</span>
          </motion.div>

          <motion.h2 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-4xl md:text-5xl font-black tracking-tight mb-4 leading-tight text-slate-100"
          >
            Explore What’s Inside <span className="bg-gradient-to-r from-blue-400 via-indigo-300 to-purple-400 bg-clip-text text-transparent">Oviaan Software</span>
          </motion.h2>

          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-slate-400 text-base md:text-lg font-medium"
          >
            Take a tour through our actual clinic management panels — engineered for seamless clinical workflows and complete financial transparency.
          </motion.p>
        </div>

        {/* Panel Tabs Navigation Bar */}
        <div className="flex justify-center mb-12">
          <div className="flex flex-wrap justify-center items-center gap-2 bg-slate-900/80 p-2 rounded-2xl border border-slate-800 backdrop-blur-xl shadow-2xl">
            {PANELS_SHOWCASE.map((panel, idx) => {
              const TabIcon = panel.icon;
              const isActive = activeTab === idx;
              return (
                <button
                  key={panel.id}
                  onClick={() => setActiveTab(idx)}
                  className={`flex items-center gap-2.5 px-5 py-3 rounded-xl font-bold text-sm transition-all duration-300 relative ${
                    isActive 
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 scale-[1.02]' 
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <TabIcon size={18} className={isActive ? 'text-white' : 'text-slate-400'} />
                  <span>{panel.tag}</span>
                  {isActive && (
                    <motion.div 
                      layoutId="activeTabIndicator"
                      className="absolute inset-0 bg-blue-600 rounded-xl -z-10"
                      transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Panel Showcase Stage */}
        <div 
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          {/* Left Column: Panel Information & Key Features */}
          <div className="lg:col-span-5 space-y-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentPanel.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.3 }}
                className="space-y-6"
              >
                <div className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-black uppercase tracking-wider ${currentPanel.badgeColor}`}>
                  <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
                  <span>{currentPanel.role}</span>
                </div>

                <h3 className="text-2xl md:text-3xl font-black text-slate-100 leading-tight">
                  {currentPanel.title}
                </h3>

                <p className="text-slate-400 font-medium leading-relaxed">
                  {currentPanel.subtitle}
                </p>

                {/* Highlights Grid */}
                <div className="grid grid-cols-3 gap-3 pt-2">
                  {currentPanel.highlights.map((h, i) => (
                    <div key={i} className="bg-slate-900/90 border border-slate-800 p-3 rounded-xl">
                      <div className="text-xs font-black text-blue-400 uppercase tracking-wider">{h.val}</div>
                      <div className="text-[11px] font-bold text-slate-400 leading-tight mt-0.5">{h.label}</div>
                    </div>
                  ))}
                </div>

                {/* Feature Bullet Points */}
                <div className="space-y-3 pt-2">
                  {currentPanel.features.map((feat, i) => (
                    <div key={i} className="flex items-start gap-3 text-sm font-medium text-slate-300">
                      <div className="mt-0.5 w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 border border-blue-500/30">
                        <CheckCircle2 size={12} className="stroke-[3]" />
                      </div>
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Slider Controls Bar */}
            <div className="flex items-center justify-between pt-6 border-t border-slate-800">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="p-3 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl border border-slate-700 transition-colors"
                  title={isPlaying ? "Pause auto-slide" : "Play auto-slide"}
                >
                  {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                </button>
                
                {/* Progress Indicators */}
                <div className="flex items-center gap-2">
                  {PANELS_SHOWCASE.map((_, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveTab(idx)}
                      className={`h-2 rounded-full transition-all duration-300 ${
                        activeTab === idx ? 'w-8 bg-blue-500' : 'w-2 bg-slate-700 hover:bg-slate-600'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Prev / Next Arrows */}
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrev}
                  className="p-3 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl border border-slate-700 transition-colors hover:text-white"
                  aria-label="Previous slide"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  onClick={handleNext}
                  className="p-3 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl border border-slate-700 transition-colors hover:text-white"
                  aria-label="Next slide"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Mac OS Style Browser Display Frame */}
          <div className="lg:col-span-7">
            <div className="relative rounded-2xl bg-slate-950 border border-slate-800 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] overflow-hidden group">
              
              {/* Window Titlebar */}
              <div className="bg-slate-900/90 border-b border-slate-800 px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-red-500/80" />
                  <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
                  <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
                </div>
                
                <div className="flex-1 max-w-sm bg-slate-950 border border-slate-800/80 rounded-lg px-3 py-1 text-center text-xs text-slate-400 font-mono tracking-tight truncate flex items-center justify-center gap-2">
                  <Monitor size={12} className="text-slate-500 shrink-0" />
                  <span>oviaan-cms.app/dashboard/{currentPanel.id}</span>
                </div>

                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  <span className="hidden sm:inline">LIVE INTERFACE</span>
                </div>
              </div>

              {/* Window Main Image Container with AnimatePresence */}
              <div className="relative bg-slate-950 p-2 md:p-4 min-h-[360px] md:min-h-[440px] flex items-center justify-center overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentPanel.id}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.02 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    className="w-full relative"
                  >
                    <img 
                      src={currentPanel.image} 
                      alt={currentPanel.title}
                      className="w-full h-auto rounded-xl border border-slate-800/80 shadow-2xl object-cover"
                    />

                    {/* Floating Accent Badge on Screenshot */}
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.3 }}
                      className="absolute bottom-4 right-4 bg-slate-900/90 backdrop-blur-md border border-slate-700/80 p-3 rounded-xl shadow-2xl hidden sm:flex items-center gap-3"
                    >
                      <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center">
                        <IconComponent size={18} />
                      </div>
                      <div>
                        <div className="text-xs font-black text-slate-100">{currentPanel.tag}</div>
                        <div className="text-[10px] text-slate-400 font-bold">{currentPanel.role}</div>
                      </div>
                    </motion.div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Progress Line Bar at Bottom of Window */}
              {isPlaying && !hovered && (
                <motion.div 
                  key={activeTab}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 5, ease: "linear" }}
                  className="h-1 bg-gradient-to-r from-blue-500 to-indigo-500 origin-left w-full"
                />
              )}
            </div>
          </div>
        </div>

        {/* Integrated CTA Banner at Bottom of Section */}
        <motion.div 
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mt-20 bg-gradient-to-r from-slate-900 via-blue-950/60 to-slate-900 border border-blue-500/20 rounded-3xl p-8 md:p-12 text-center relative overflow-hidden shadow-2xl"
        >
          <div className="max-w-3xl mx-auto relative z-10 space-y-6">
            <h3 className="text-3xl md:text-4xl font-black text-white tracking-tight">
              Ready to Upgrade Your Clinic Operations?
            </h3>
            <p className="text-slate-300 text-base md:text-lg font-medium leading-relaxed">
              Empower your practice with complete digital records, automated scheduling, and real-time financial tracking.
            </p>
            <div className="flex flex-wrap justify-center items-center gap-4 pt-2">
              <Link 
                to="/register-organization" 
                className="px-8 py-4 bg-blue-600 text-white font-bold text-lg rounded-2xl hover:bg-blue-500 transition-all shadow-xl shadow-blue-600/30 flex items-center gap-2 group"
              >
                <span>Start 14 Days Free Trial</span>
                <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
              </Link>
              <Link 
                to="/register-organization" 
                className="px-8 py-4 bg-white/10 text-white font-bold text-lg rounded-2xl hover:bg-white/20 border border-white/20 transition-all flex items-center gap-2"
              >
                <span>Partner with Oviaan</span>
              </Link>
            </div>
          </div>
        </motion.div>

      </div>
    </section>
  );
};

const DOCTORS_REVIEWS = [
  {
    name: "Dr. Aisha Fatma",
    specialty: "Dental Specialist",
    experience: "4 years overall",
    clinic: "Dentique Optimal Dental Care",
    address: "Chitrahar Building, Naval Kishore Road, Lucknow, UP",
    fee: "₹300",
    rating: "89%",
    quote: "Oviaan's digital dental chart and instant slot booking revolutionized our daily operations. Patient wait times dropped significantly!",
    avatarBg: "bg-emerald-500",
    accentColor: "emerald"
  },
  {
    name: "Dr. A.K. Upadhyay",
    specialty: "Senior Consultant Physician & Diabetologist",
    experience: "15 years overall",
    clinic: "Aarogyam Medical Center",
    address: "22, Brahmpuri, Near Jugauli Crossing, Indira Nagar, Lucknow, UP",
    fee: "₹600",
    rating: "89%",
    quote: "Managing chronic diabetes patients requires clear vitals tracking and automated alerts. Oviaan handles our entire clinical workflow effortlessly.",
    avatarBg: "bg-blue-600",
    accentColor: "blue"
  },
  {
    name: "Parimal Anand",
    specialty: "Dental & Implant Specialist",
    experience: "16 years overall",
    clinic: "Manomay Dental Care & Implant Centre",
    address: "4/275, Vineet Khand 4, Gomti Nagar, Lucknow, UP",
    fee: "₹300",
    rating: "89%",
    quote: "For a high-volume dental implant center, Oviaan's lab case tracking and digital billing streamlined our entire practice.",
    avatarBg: "bg-teal-600",
    accentColor: "teal"
  },
  {
    name: "Priyanka Rai",
    specialty: "Dental Surgeon",
    experience: "8 years overall",
    clinic: "Family Dental Clinic",
    address: "Yadav Market, Brahampuri, Indira Nagar, Lucknow, UP",
    fee: "₹300",
    rating: "89%",
    quote: "Super easy to generate digital e-prescriptions and send them directly to patients. Practice efficiency has improved remarkably!",
    avatarBg: "bg-indigo-600",
    accentColor: "indigo"
  },
  {
    name: "Saket Kashyap",
    specialty: "Dental, Implants & Invisalign Specialist",
    experience: "10 years overall",
    clinic: "Sanjay Usha Dental & Invisalign Centre",
    address: "3/207 Vijyant Khand, Gomti Nagar, Lucknow, UP",
    fee: "₹300",
    rating: "89%",
    quote: "The real-time financial dashboard and stock analytics give me complete visibility into clinic revenue every single day.",
    avatarBg: "bg-cyan-600",
    accentColor: "cyan"
  },
  {
    name: "V. Tyagi",
    specialty: "General Physician",
    experience: "10 years overall",
    clinic: "HP Clinic",
    address: "HP Clinic, Azamgarh, Uttar Pradesh",
    fee: "₹600",
    rating: "89%",
    quote: "Best OPD management software for doctors. Quick patient check-ins, instant prescription printing, and zero administrative clutter.",
    avatarBg: "bg-sky-600",
    accentColor: "sky"
  },
  {
    name: "Vandana Aditya Pant",
    specialty: "Senior Dental Specialist",
    experience: "23 years overall",
    clinic: "Vajradanti Dental Clinic",
    address: "Shop 254, Shopping Sq 2, Sushant Golf City, Lucknow, UP",
    fee: "₹600",
    rating: "89%",
    quote: "With 23 years in healthcare, adopting Oviaan was the single best digital upgrade for our clinic. Highly recommended to all practitioners!",
    avatarBg: "bg-rose-600",
    accentColor: "rose"
  },
  {
    name: "Vineet Shrivastav",
    specialty: "Dental Specialist",
    experience: "10 years overall",
    clinic: "Smile Clinic",
    address: "633/3 Panchavati Colony, Kamta, Lucknow, UP",
    fee: "₹600",
    rating: "89%",
    quote: "Oviaan's queue management system and financial reporting turned our busy clinic schedule into a perfectly organized operation.",
    avatarBg: "bg-amber-600",
    accentColor: "amber"
  },
  {
    name: "Dr. Anuj Bajpai",
    specialty: "Senior Dental Surgeon",
    experience: "22 years overall",
    clinic: "Sewa Dental Clinic",
    address: "Shanti Complex, Faizabad Road, Indira Nagar, Lucknow, UP",
    fee: "₹300",
    rating: "89%",
    quote: "Trusted software with outstanding reliability. Managing appointments, lab cases, and patient follow-ups has never been smoother.",
    avatarBg: "bg-emerald-600",
    accentColor: "emerald"
  }
];

const DoctorReviewsSection = () => {
  const [isPaused, setIsPaused] = useState(false);

  return (
    <section className="py-20 bg-gradient-to-b from-[#f8fafc] via-emerald-50/20 to-[#f8fafc] overflow-hidden relative border-t border-b border-slate-200/60">
      
      {/* Healthcare & Botanical Floating Decorative SVGs */}
      <div className="absolute top-6 left-10 opacity-20 pointer-events-none text-emerald-600">
        <svg width="120" height="120" viewBox="0 0 100 100" fill="currentColor">
          <path d="M50 10 C30 30 10 50 50 90 C90 50 70 30 50 10 Z M50 25 C60 40 70 50 50 75 C30 50 40 40 50 25 Z" />
        </svg>
      </div>
      <div className="absolute bottom-6 right-10 opacity-20 pointer-events-none text-blue-600">
        <svg width="140" height="140" viewBox="0 0 100 100" fill="currentColor">
          <path d="M10 50 Q 25 20, 50 50 T 90 50" stroke="currentColor" strokeWidth="6" fill="none" />
        </svg>
      </div>

      <div className="max-w-7xl mx-auto px-4 mb-12 text-center relative z-10">
        <div className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-100/80 border border-emerald-200 rounded-full text-emerald-800 font-extrabold text-xs uppercase tracking-widest mb-4 shadow-sm">
          <span className="text-emerald-600">🌿</span>
          <span>DOCTOR TESTIMONIALS & REVIEWS</span>
        </div>
        
        <h2 className="text-3xl md:text-5xl font-black text-slate-900 tracking-tight mb-4">
          Trusted by Leading Healthcare Professionals
        </h2>
        <p className="text-slate-600 text-base md:text-lg font-medium max-w-2xl mx-auto">
          See what doctors across top clinics and hospitals say about managing their practice with Oviaan CMS.
        </p>
      </div>

      {/* Auto-looping Marquee Track with Framer Motion */}
      <div 
        className="relative overflow-hidden py-4"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {/* Faded edge gradients for smooth marquee appearance */}
        <div className="absolute left-0 top-0 bottom-0 w-24 bg-gradient-to-r from-[#f8fafc] to-transparent z-20 pointer-events-none" />
        <div className="absolute right-0 top-0 bottom-0 w-24 bg-gradient-to-l from-[#f8fafc] to-transparent z-20 pointer-events-none" />

        <motion.div
          className="flex gap-6 whitespace-nowrap"
          animate={{ x: isPaused ? undefined : ["0%", "-50%"] }}
          transition={{
            duration: 40,
            repeat: Infinity,
            ease: "linear"
          }}
        >
          {/* Double array iteration to make infinite loop seamless */}
          {[...DOCTORS_REVIEWS, ...DOCTORS_REVIEWS].map((doc, idx) => (
            <div
              key={idx}
              className="w-[360px] md:w-[420px] shrink-0 bg-white rounded-3xl p-6 border-2 border-emerald-500/20 hover:border-emerald-500/60 shadow-lg hover:shadow-2xl hover:shadow-emerald-500/10 transition-all duration-300 relative group flex flex-col justify-between whitespace-normal"
            >
              {/* Botanical Floral Corner SVG Badges */}
              <div className="absolute top-0 right-0 p-3 pointer-events-none opacity-40 group-hover:opacity-100 transition-opacity">
                <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                  <circle cx="20" cy="20" r="18" stroke="#10b981" strokeWidth="1.5" strokeDasharray="3 3" />
                  <path d="M12 20 Q 20 8, 28 20 T 12 20" stroke="#059669" strokeWidth="1.5" fill="none" />
                </svg>
              </div>
              <div className="absolute bottom-0 left-0 p-3 pointer-events-none opacity-30 group-hover:opacity-80 transition-opacity">
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                  <path d="M6 16 C 6 8, 24 8, 24 16 C 24 24, 6 24, 6 16 Z" stroke="#3b82f6" strokeWidth="1.2" fill="none" />
                </svg>
              </div>

              <div>
                {/* Doctor Profile Header */}
                <div className="flex items-center gap-3.5 mb-4">
                  <div className={`w-12 h-12 rounded-2xl ${doc.avatarBg} text-white font-black text-lg flex items-center justify-center shadow-md shrink-0 border-2 border-white ring-2 ring-emerald-100`}>
                    {doc.name.replace('Dr. ', '').charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="font-black text-slate-900 text-base truncate">{doc.name}</h4>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] shrink-0">
                        ✓ Verified
                      </span>
                    </div>
                    <p className="text-xs font-bold text-blue-600 truncate">{doc.specialty}</p>
                    <p className="text-[11px] font-medium text-slate-400">{doc.experience}</p>
                  </div>
                </div>

                {/* Testimonial Quote */}
                <p className="text-sm font-medium text-slate-700 italic leading-relaxed mb-5 relative pl-3 border-l-2 border-emerald-400">
                  "{doc.quote}"
                </p>
              </div>

              {/* Clinic & Location Details */}
              <div className="pt-4 border-t border-slate-100 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-black text-slate-800 truncate">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="truncate">{doc.clinic}</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-500 font-medium text-[11px] truncate">
                  <MapPin size={12} className="text-slate-400 shrink-0" />
                  <span className="truncate">{doc.address}</span>
                </div>
              </div>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
};

const LandingPage = () => {
  const [locationName, setLocationName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showTrialModal, setShowTrialModal] = useState(false);
  const [pricingCycle, setPricingCycle] = useState('monthly');
  // City autocomplete state
  const [cityInput, setCityInput] = useState("");
  const [citySuggestions, setCitySuggestions] = useState([]);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [isGpsDetected, setIsGpsDetected] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const navigate = useNavigate();


  useEffect(() => {
    // Never show trial modal in mobile app
    if (Capacitor.isNativePlatform()) return;

    // Show trial modal after a delay on every page refresh/load
    // Use sessionStorage to track if modal was shown in this browser session
    // Clear the flag on page load to allow showing on every refresh
    sessionStorage.removeItem('trialModalShown');
    
    const timer = setTimeout(() => {
      setShowTrialModal(true);
      sessionStorage.setItem('trialModalShown', 'true');
    }, 1000);
    
    return () => clearTimeout(timer);
  }, []);

  // Geolocation and Reverse Geocoding
  const detectLocation = async () => {
    if (!('geolocation' in navigator)) {
      setLocationName('Select Location');
      setCityInput('Select Location');
      return;
    }
    setIsDetecting(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`
          );
          const data = await response.json();
          const city = data.address.city || data.address.town || data.address.village || data.address.state || 'Your Location';
          setLocationName(city);
          setCityInput(city);
          setIsGpsDetected(true);
        } catch (error) {
          console.error('Error fetching location name:', error);
          setLocationName('Select Location');
          setCityInput('');
          setIsGpsDetected(false);
        } finally {
          setIsDetecting(false);
        }
      },
      (error) => {
        console.error('Geolocation error:', error);
        setLocationName('Select Location');
        setCityInput('');
        setIsGpsDetected(false);
        setIsDetecting(false);
      },
      { timeout: 7000, enableHighAccuracy: false }
    );
  };

  useEffect(() => {
    detectLocation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const localMatches = getLocalKeywordSuggestions(trimmed, cityInput, 8);
    setSuggestions(localMatches);

    const fetchSuggestions = async () => {
      try {
        const res = await api.get(`/doctors/public/suggestions?q=${encodeURIComponent(trimmed)}`);
        const merged = Array.from(new Set([...localMatches, ...(res.data || [])])).slice(0, 10);
        setSuggestions(merged);
      } catch (err) {
        console.error("Error fetching suggestions:", err);
      }
    };

    const debounceTimer = setTimeout(fetchSuggestions, 250);
    return () => clearTimeout(debounceTimer);
  }, [searchQuery, cityInput]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.search-container')) {
        setShowSuggestions(false);
      }
      if (!e.target.closest('.location-container')) {
        setShowCitySuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced city search via Nominatim
  useEffect(() => {
    if (cityInput.trim().length < 2) {
      setCitySuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cityInput)}&countrycodes=in&addressdetails=1&limit=7&format=json`
        );
        const data = await res.json();
        // Extract unique city names
        const cities = [];
        const seen = new Set();
        data.forEach(item => {
          const city =
            item.address?.city ||
            item.address?.town ||
            item.address?.village ||
            item.address?.county ||
            item.address?.state_district;
          if (city && !seen.has(city.toLowerCase())) {
            seen.add(city.toLowerCase());
            cities.push(city);
          }
        });
        setCitySuggestions(cities.slice(0, 6));
      } catch (err) {
        console.error('City search error:', err);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [cityInput]);



  // Sync: only run once on mount – geolocation now drives cityInput directly
  // cityInput is the single source of truth for location in searches

  const handleSpecialityClick = (name) => {
    const params = new URLSearchParams();
    params.append("speciality", name);
    const loc = cityInput || locationName;
    if (loc && loc !== "Fetching location..." && loc !== "Select Location") {
      params.append("location", loc);
    }
    navigate(`/find-doctors?${params.toString()}`);
  };

  const handleSearch = () => {
    const params = new URLSearchParams();
    const loc = cityInput || locationName;
    if (loc && loc !== "Fetching location..." && loc !== "Select Location") {
      params.append("location", loc);
    }
    const slug = searchQuery ? searchQueryToSlug(searchQuery) : '';
    const qs = params.toString();
    navigate(slug ? `/find-doctors/${slug}${qs ? `?${qs}` : ''}` : `/find-doctors${qs ? `?${qs}` : ''}`);
  };

  const handleSuggestionClick = (suggestion) => {
    setSearchQuery(suggestion);
    setShowSuggestions(false);
    const params = new URLSearchParams();
    const loc = cityInput || locationName;
    if (loc && loc !== "Fetching location..." && loc !== "Select Location") {
      params.append("location", loc);
    }
    const slug = searchQueryToSlug(suggestion);
    const qs = params.toString();
    navigate(slug ? `/find-doctors/${slug}${qs ? `?${qs}` : ''}` : `/find-doctors${qs ? `?${qs}` : ''}`);
  };

  const handleCitySelect = (city) => {
    setCityInput(city);
    setLocationName(city);
    setCitySuggestions([]);
    setShowCitySuggestions(false);
  };


  return (
    <div className="min-h-screen bg-white font-sans text-slate-900 overflow-x-hidden">
      <PublicHeader />

      {/* Appointment Hero */}
      <section className="relative z-[60]">
        <div className="relative pt-32 md:pt-48 lg:pt-60 pb-16 px-4 text-center"
          style={{ background: 'linear-gradient(180deg, #c5ceff 0%, #dce3ff 60%, #ffffff 100%)' }}>
          
          {/* Curved bottom dipping down - Moved before content for better stacking */}
          <div className="absolute bottom-0 left-0 w-full overflow-hidden leading-none z-10">
            <svg viewBox="0 0 1440 60" preserveAspectRatio="none" className="w-full h-24" xmlns="http://www.w3.org/2000/svg">
              <path d="M0,0 C360,60 1080,60 1440,0 L1440,60 L0,60 Z" fill="white"/>
            </svg>
          </div>

          <div className="max-w-6xl mx-auto px-4 relative z-20 search-container">
            <h1 className="text-4xl md:text-5xl font-bold text-[#1a2563] mb-8 md:mb-12 tracking-tight text-center">Book an Appointment</h1>
            <div className="bg-white p-4 md:p-7 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.1)] border border-slate-100 flex flex-col lg:flex-row items-stretch gap-4">

            <div className="flex-1 relative group">
              <div className="flex items-center px-5 py-4 border border-slate-400 rounded-lg focus-within:ring-2 focus-within:ring-blue-500 transition-all bg-white">
                <Search size={22} className="text-[#00386a] mr-3 shrink-0" />
                <input 
                  type="text" 
                  placeholder="Search for Doctor or Speciality"
                  className="w-full bg-transparent text-slate-800 font-bold outline-none placeholder:text-slate-500"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                />
              </div>

              {/* Suggestions Dropdown */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-slate-100 overflow-hidden z-[100] animate-in fade-in slide-in-from-top-2 duration-200">
                  {suggestions.map((suggestion, index) => (
                    <button
                      key={index}
                      onClick={() => handleSuggestionClick(suggestion)}
                      className="w-full text-left px-5 py-3.5 text-sm font-bold text-slate-700 hover:bg-blue-50 hover:text-[#00386a] flex items-center gap-3 transition-colors border-b border-slate-50 last:border-0"
                    >
                      <Search size={14} className="text-slate-300" />
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* City Autocomplete */}
            <div className="flex-1 relative location-container">
              <div className="flex items-center px-5 py-4 border border-slate-400 rounded-lg focus-within:ring-2 focus-within:ring-blue-500 transition-all bg-white">
                <MapPin size={22} className={`mr-3 shrink-0 ${isGpsDetected ? 'text-emerald-500' : 'text-[#00386a]'}`} />
                <div className="flex-1 min-w-0">
                  {isDetecting || !cityInput ? (
                    <Skeleton className="w-32 h-6 rounded" />
                  ) : (
                    <input
                      type="text"
                      placeholder="Search city or area..."
                      className="w-full bg-transparent text-slate-800 font-bold outline-none placeholder:text-slate-400 text-sm"
                      value={cityInput}
                      onChange={(e) => {
                        setCityInput(e.target.value);
                        setShowCitySuggestions(true);
                        setIsGpsDetected(false); // user is manually overriding
                      }}
                      onFocus={() => setShowCitySuggestions(true)}
                      onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                    />
                  )}
                </div>
                {/* Re-detect GPS button */}
                <button
                  type="button"
                  onClick={detectLocation}
                  title="Detect my location"
                  className={`ml-2 shrink-0 transition-colors ${
                    isDetecting ? 'text-blue-400 animate-pulse cursor-wait' : 'text-slate-400 hover:text-emerald-500'
                  }`}
                >
                  {isDetecting ? <Loader size={18} className="animate-spin" /> : <Navigation size={18} />}
                </button>
              </div>

              {/* City Suggestions Dropdown */}
              {showCitySuggestions && citySuggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-slate-100 overflow-hidden z-[100]">
                  {citySuggestions.map((city, idx) => (
                    <button
                      key={idx}
                      onMouseDown={() => handleCitySelect(city)}
                      className="w-full text-left px-5 py-3 text-sm font-bold text-slate-700 hover:bg-blue-50 hover:text-[#00386a] flex items-center gap-3 transition-colors border-b border-slate-50 last:border-0"
                    >
                      <MapPin size={14} className="text-slate-300 shrink-0" />
                      {city}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button 
              onClick={handleSearch}
              className="lg:w-auto px-10 py-4 bg-[#00386a] text-white font-bold text-lg rounded-lg hover:bg-[#002b52] transition-colors shrink-0 shadow-lg shadow-blue-900/20"
            >
              Book an Appointment
            </button>
          </div>
            {/* Quick Popular Searches */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-600">
              <span className="font-bold text-slate-500">Popular Searches:</span>
              {[
                { label: "Dentist", spec: "Dentist" },
                { label: "General Physician", spec: "General Physician" },
                { label: "Dermatologist (Skin)", spec: "Dermatologist" },
                { label: "Gynecologist", spec: "Gynecologist" },
                { label: "Pediatrician (Child)", spec: "Pediatrician" },
                { label: "Orthopedic (Bone & Joint)", spec: "Orthopedic" }
              ].map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSpecialityClick(item.spec)}
                  className="px-3.5 py-1 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 font-bold rounded-full border border-slate-200/90 shadow-xs hover:border-indigo-300 transition-all cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Direct Oviaan AI & Community Bar */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/oviaan-ai"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold text-sm rounded-full shadow-md shadow-indigo-500/20 transition-all"
              >
                <Sparkles size={16} />
                Ask Oviaan AI (Free Health Guidance)
              </Link>
              <Link
                to="/community"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm rounded-full border border-slate-200 shadow-xs transition-all"
              >
                <MessageSquare size={15} className="text-emerald-600" />
                Oviaan Community Q&amp;A
              </Link>
            </div>
          
          </div>
        </div>

        {/* Faint Decorative Icons Background */}
        <div className="absolute left-0 right-0 h-40 bottom-0 opacity-5 pointer-events-none -z-10 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] overflow-hidden flex justify-around items-center px-10">
           {/* This simulates the background icons in the screenshot */}
        </div>
      </section>

      {/* AI-Powered Section */}
      <section className="py-0 px-4 relative overflow-hidden bg-white">

        <div className="max-w-4xl mx-auto text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="inline-flex items-center gap-3 px-6 py-3 bg-white/80 backdrop-blur-md border border-slate-200 rounded-full mb-10 shadow-sm"
          >
            <img src="/logo.png" alt="Oviaan Logo" className="h-20 w-auto" />
            <span className="text-sm font-bold text-slate-700 tracking-tight">AI-Powered Management Software</span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-4xl md:text-5xl font-extrabold text-slate-900 mb-6 leading-[1.2]"
          >
            All-in-One Smart Oviaan Management Software
          </motion.h2>


          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 }}
            className="text-lg md:text-xl font-normal text-slate-500 mb-10"
          >
            Trusted by Leading Healthcare Professionals.
          </motion.p>


          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.3 }}
            className="flex flex-wrap items-center justify-center gap-4"
          >
            <Link 
              to="/register-organization"
              className="inline-flex items-center gap-2 px-8 py-4 bg-blue-600 text-white font-semibold text-lg rounded-2xl hover:bg-blue-700 transition-all shadow-xl shadow-blue-600/20 group tracking-tight"
            >
              Start 14 Days Free Trial Now!
              <ChevronRight size={18} className="group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link 
              to="/oviaan-ai"
              className="inline-flex items-center gap-2 px-7 py-4 bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold text-lg rounded-2xl hover:bg-indigo-100 transition-all tracking-tight"
            >
              <Sparkles size={18} />
              Try Oviaan AI
            </Link>
          </motion.div>
        </div>

        {/* Decorative elements to match the requested style */}
        <div className="absolute top-1/2 left-0 -translate-y-1/2 -translate-x-1/2 w-64 h-64 bg-blue-400/5 rounded-full blur-[80px]" />
        <div className="absolute top-1/2 right-0 -translate-y-1/2 translate-x-1/2 w-64 h-64 bg-indigo-400/5 rounded-full blur-[80px]" />
      </section>

      {/* Stakeholders Section */}
      <section className="pt-16 pb-8 px-4 bg-[#f8fafc]">

        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-4xl md:text-5xl font-black text-slate-900 tracking-tight">One Platform for Every Stakeholder</h2>
          </div>

                    <div className="flex md:grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6 overflow-x-auto md:overflow-x-visible scrollbar-hide snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0 pb-8 md:pb-0">
            <div className="min-w-[85vw] sm:min-w-[60vw] md:min-w-0 snap-center">
              <StakeholderCard 
                title="Organization Login"
                description="Referral doctors can view reports and receive alerts for critical values."
                delay={0.1}
                content={
                  <div className="space-y-4">
                    <motion.div 
                      animate={{ x: [0, 5, 0] }}
                      transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                      className="flex items-center gap-2 p-2 bg-white rounded-lg shadow-sm border border-slate-50"
                    >
                      <div className="w-8 h-8 rounded bg-slate-100 flex items-center justify-center text-slate-400 font-bold">V</div>
                      <div>
                        <div className="text-[10px] font-black text-slate-800">Dr Vaidya Acharya</div>
                        <div className="text-[8px] text-slate-400 font-medium">@ All Medical Lab</div>
                      </div>
                    </motion.div>
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black text-slate-400 uppercase">This Month Analytics</span>
                        <motion.div
                          animate={{ opacity: [0.3, 1, 0.3] }}
                          transition={{ duration: 2, repeat: Infinity }}
                        >
                          <Search size={10} className="text-slate-300" />
                        </motion.div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-3 bg-white rounded-xl border border-slate-100 relative overflow-hidden">
                            <motion.div 
                              initial={{ x: "-100%" }}
                              animate={{ x: "100%" }}
                              transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                              className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50/50 to-transparent w-1/2 skew-x-12"
                            />
                            <div className="text-[14px] font-black text-slate-900">₹12,450</div>
                            <div className="text-[8px] text-slate-400 font-bold uppercase">Total Amount</div>
                        </div>
                        <motion.div 
                          whileHover={{ scale: 1.02 }}
                          animate={{ backgroundColor: ["#2563eb", "#1d4ed8", "#2563eb"] }}
                          transition={{ duration: 3, repeat: Infinity }}
                          className="p-3 bg-blue-600 rounded-xl text-white flex flex-col justify-center items-center cursor-pointer"
                        >
                            <div className="text-[8px] font-bold">Export Excel</div>
                        </motion.div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-3 bg-yellow-50 rounded-xl border border-yellow-100">
                            <motion.div
                              animate={{ opacity: [1, 0.7, 1] }}
                              transition={{ duration: 1.5, repeat: Infinity }}
                              className="text-[12px] font-black text-slate-900"
                            >₹7,320</motion.div>
                            <div className="text-[8px] text-slate-500 font-bold uppercase">Amount Paid</div>
                        </div>
                        <div className="p-3 bg-red-50 rounded-xl border border-red-100">
                            <motion.div
                              animate={{ opacity: [1, 0.5, 1] }}
                              transition={{ duration: 2, repeat: Infinity }}
                              className="text-[12px] font-black text-slate-900"
                            >₹1,630</motion.div>
                            <div className="text-[8px] text-slate-500 font-bold uppercase">Amount Due</div>
                        </div>
                      </div>
                    </div>
                  </div>
                }
              />
            </div>

            <div className="min-w-[85vw] sm:min-w-[60vw] md:min-w-0 snap-center">
              <StakeholderCard 
                title="Receptionist Login"
                description="Each patient gets a personal profile with 24/7 access to their reports."
                delay={0.2}
                content={
                  <div className="space-y-4">
                    <div className="p-3 bg-white rounded-xl border border-slate-100 shadow-sm">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <div className="text-xs font-black text-slate-800">Adarsh Sharma</div>
                          <div className="text-[8px] text-slate-400 font-medium">Male | 22 yrs</div>
                        </div>
                        <motion.div 
                          animate={{ scale: [1, 1.2, 1] }} 
                          transition={{ duration: 2, repeat: Infinity }}
                          className="w-2 h-2 rounded-full bg-green-500" 
                        />
                      </div>
                      <div className="space-y-4 relative max-h-[180px] overflow-hidden">
                        <motion.div 
                          animate={{ y: [0, -40, 0] }}
                          transition={{ duration: 8, repeat: Infinity, ease: "linear" }}
                          className="space-y-4"
                        >
                          {[
                            { status: 'Booking', time: '18 Dec 2023 07:24 PM', color: 'bg-green-500' },
                            { status: 'Process Done', time: '18 Dec 2023 08:15 PM', color: 'bg-green-500' },
                            { status: 'Result Added', time: '19 Dec 2023 10:30 AM', color: 'bg-green-500' },
                            { status: 'Result Check', time: '19 Dec 2023 11:00 AM', color: 'bg-green-500' },
                            { status: 'Delivered', time: '19 Dec 2023 12:45 PM', color: 'bg-blue-500' }
                          ].map((item, i) => (
                            <div key={i} className="flex gap-3 relative">
                              <div className={`w-3.5 h-3.5 rounded-full ${item.color} flex items-center justify-center shrink-0 mt-0.5 shadow-sm`}>
                                <div className="w-1 h-1 bg-white rounded-full"/>
                              </div>
                              <div>
                                <div className="text-[10px] font-black text-slate-800">{item.status}</div>
                                <div className="text-[8px] text-slate-400 font-medium">{item.time}</div>
                              </div>
                            </div>
                          ))}
                        </motion.div>
                      </div>
                    </div>
                  </div>
                }
              />
            </div>

            <div className="min-w-[85vw] sm:min-w-[60vw] md:min-w-0 snap-center">
              <StakeholderCard 
                title="Doctor Login"
                description="Corporate clients can track and download reports transparently."
                delay={0.3}
                content={
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 p-2 bg-white rounded-lg shadow-sm border border-slate-50">
                      <Shield size={12} className="text-slate-400" />
                      <div className="text-[10px] font-black text-slate-800">Google Employee List</div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-100 overflow-hidden shadow-sm">
                        <table className="w-full">
                          <thead className="bg-slate-50 border-b border-slate-100">
                              <tr>
                                <th className="text-[8px] font-black text-slate-400 text-left p-2 uppercase">Employee</th>
                                <th className="text-[8px] font-black text-slate-400 text-left p-2 uppercase">Status</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                              {[
                                { name: 'Ajay Singh', status: 'Pending', color: 'text-blue-500 bg-blue-50', delay: 0 },
                                { name: 'Bheem Jain', status: 'Partial', color: 'text-purple-500 bg-purple-50', delay: 1 },
                                { name: 'Clea Joy', status: 'Completed', color: 'text-green-500 bg-green-50', delay: 2 },
                                { name: 'Divya Kohli', status: 'Delivered', color: 'text-teal-500 bg-teal-50', delay: 3 }
                              ].map((emp, i) => (
                                <motion.tr 
                                  key={i}
                                  animate={{ backgroundColor: ["#ffffff", "#f0f9ff", "#ffffff"] }}
                                  transition={{ duration: 4, repeat: Infinity, delay: emp.delay }}
                                >
                                  <td className="p-2 text-[9px] font-black text-slate-700">{emp.name}</td>
                                  <td className="p-2">
                                    <span className={`px-2 py-0.5 rounded-full text-[7px] font-black ${emp.color}`}>{emp.status}</span>
                                  </td>
                                </motion.tr>
                              ))}
                          </tbody>
                        </table>
                    </div>
                    <motion.div 
                      initial={{ width: "30%" }}
                      animate={{ width: ["30%", "100%", "30%"] }}
                      transition={{ duration: 10, repeat: Infinity }}
                      className="h-1 bg-blue-500 rounded-full" 
                    />
                  </div>
                }
              />
            </div>

            <div className="min-w-[85vw] sm:min-w-[60vw] md:min-w-0 snap-center">
              <StakeholderCard 
                title="Patient Login"
                description="Manages doctors, B2B partners, and all your business."
                delay={0.4}
                content={
                  <div className="space-y-4">
                    <div className="p-3 bg-white rounded-xl border border-slate-100 shadow-sm">
                      <div className="flex justify-between items-center mb-4">
                          <span className="text-[10px] font-black text-slate-800">Stats</span>
                          <div className="flex items-center gap-1">
                            <span className="text-[8px] font-bold text-slate-400">Daily</span>
                            <ChevronDown size={10} className="text-slate-300" />
                          </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 mb-4">
                          <div className="p-2 bg-slate-50 rounded-lg">
                            <motion.div 
                              animate={{ opacity: [1, 0.5, 1] }}
                              transition={{ duration: 1, repeat: Infinity }}
                              className="text-xs font-black text-slate-900"
                            >120</motion.div>
                            <div className="text-[7px] text-slate-400 font-bold uppercase tracking-wider">Registration</div>
                          </div>
                          <div className="p-2 bg-slate-50 rounded-lg">
                            <motion.div 
                              animate={{ opacity: [1, 0.5, 1] }}
                              transition={{ duration: 1.2, repeat: Infinity }}
                              className="text-xs font-black text-slate-900"
                            >108</motion.div>
                            <div className="text-[7px] text-slate-400 font-bold uppercase tracking-wider">Tests</div>
                          </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                          <div className="p-2 bg-slate-50 rounded-lg border-l-2 border-blue-500">
                            <div className="text-xs font-black text-slate-900">₹7,320</div>
                            <div className="text-[7px] text-slate-400 font-bold uppercase tracking-wider">Billing</div>
                          </div>
                          <div className="p-2 bg-slate-50 rounded-lg border-l-2 border-green-500">
                            <div className="text-xs font-black text-slate-900">₹1,320</div>
                            <div className="text-[7px] text-slate-400 font-bold uppercase tracking-wider">Paid</div>
                          </div>
                      </div>
                    </div>
                    <div className="flex items-end justify-between h-12 gap-1 px-2">
                      {[30, 60, 45, 90, 65, 80, 40].map((h, i) => (
                        <motion.div 
                          key={i} 
                          initial={{ height: 0 }}
                          animate={{ height: [`${h}%`, `${h+10}%`, `${h}%`] }}
                          transition={{ duration: 2, repeat: Infinity, delay: i * 0.1 }}
                          className="flex-1 bg-blue-500 rounded-t-sm" 
                        />
                      ))}
                    </div>
                  </div>
                }
              />
            </div>

            <div className="min-w-[85vw] sm:min-w-[60vw] md:min-w-0 snap-center">
              <StakeholderCard 
                title="Pharmacy Login"
                description="Inventory control, digital prescription management, and settlement tracking."
                delay={0.5}
                content={
                  <div className="space-y-4">
                    <div className="p-3 bg-white rounded-xl border border-slate-100 shadow-sm relative overflow-hidden">
                      <div className="absolute top-0 right-0 p-2">
                          <Store size={12} className="text-orange-200" />
                      </div>
                      <div className="text-[10px] font-black text-slate-800 mb-3 uppercase tracking-tighter">Live Orders</div>
                      <div className="space-y-2">
                          {[
                            { id: '#OR-52', amount: '₹450', status: 'Preparing' },
                            { id: '#OR-51', amount: '₹1,200', status: 'Ready' }
                          ].map((order, i) => (
                            <div key={i} className="flex justify-between items-center p-2 bg-orange-50/50 rounded-lg border border-orange-100/50">
                              <span className="text-[9px] font-black text-slate-700">{order.id}</span>
                              <span className="text-[9px] font-black text-orange-600">{order.amount}</span>
                              <motion.span 
                                animate={{ opacity: [1, 0.6, 1] }}
                                transition={{ duration: 1.5, repeat: Infinity }}
                                className="text-[7px] font-black uppercase text-orange-500"
                              >{order.status}</motion.span>
                            </div>
                          ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <div className="p-3 bg-white rounded-xl border border-slate-100">
                          <div className="text-[14px] font-black text-slate-900">₹45,200</div>
                          <div className="text-[8px] text-slate-400 font-bold uppercase">Settlements</div>
                        </div>
                        <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                          <div className="text-[14px] font-black text-emerald-600">32</div>
                          <div className="text-[8px] text-emerald-500 font-bold uppercase">New Presc.</div>
                        </div>
                    </div>
                    <motion.div 
                      animate={{ scaleX: [0.4, 1, 0.4] }}
                      transition={{ duration: 5, repeat: Infinity }}
                      className="h-1 bg-orange-500 rounded-full origin-left" 
                    />
                  </div>
                }
              />
            </div>
          </div>
        </div>
      </section>

      {/* Doctor Reviews & Testimonials Carousel */}
      <DoctorReviewsSection />

      {/* Pharmacy Partner Section */}
      <section className="pt-8 pb-24 px-4 bg-white relative overflow-hidden">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col lg:flex-row items-center gap-16">
            <motion.div 
              initial={{ opacity: 0, x: -50 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="lg:w-1/2 space-y-8"
            >
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-orange-50 border border-orange-100 rounded-full">
                <Store size={16} className="text-orange-600" />
                <span className="text-sm font-bold text-orange-700 uppercase tracking-wider">Pharmacy Partnership</span>
              </div>
              <h2 className="text-4xl md:text-5xl font-black text-slate-900 leading-[1.1]">
                Streamline Your Operations with <span className="text-orange-600">Oviaan Management</span>
              </h2>
              <div className="space-y-4">
                {[
                  "Manage digital prescriptions and internal inventory",
                  "Digital stock control and tracking for your store",
                  "Secure audit logs for doctor-led prescriptions",
                  "Automated SaaS billing and administrative reporting",
                  "Real-time analytics for operational efficiency"
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-3">
                    <div className="w-6 h-6 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center shrink-0">
                      <Check size={14} className="stroke-[3]" />
                    </div>
                    <span className="text-slate-600 font-medium">{item}</span>
                  </div>
                ))}
              </div>
              <Link 
                to="/register-pharmacy"
                className="inline-flex items-center gap-2 px-10 py-5 bg-orange-600 text-white font-black text-xl rounded-2xl hover:bg-orange-700 transition-all shadow-xl shadow-orange-600/20 group"
              >
                Register Your Pharmacy
                <ChevronRight size={22} className="group-hover:translate-x-1 transition-transform" />
              </Link>
            </motion.div>
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              className="lg:w-1/2 relative"
            >
              <div className="relative z-10 bg-[#f8fafc] rounded-[3rem] p-8 border border-slate-200 shadow-2xl">
                <img 
                  src="https://images.unsplash.com/photo-1576086213369-97a306d36557?auto=format&fit=crop&q=80&w=800" 
                  alt="Pharmacy Partner" 
                  className="rounded-[2rem] shadow-lg mb-8"
                />
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white p-6 rounded-3xl border border-slate-100">
                    <p className="text-3xl font-black text-slate-900">100+</p>
                    <p className="text-sm font-bold text-slate-500 uppercase">Pharmacy Partners</p>
                  </div>
                  <div className="bg-white p-6 rounded-3xl border border-slate-100">
                    <p className="text-3xl font-black text-slate-900">25k+</p>
                    <p className="text-sm font-bold text-slate-500 uppercase">Monthly Orders</p>
                  </div>
                </div>
              </div>
              {/* Abstract decorations */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[120%] h-[120%] bg-orange-100/50 rounded-full blur-[120px] -z-10" />
            </motion.div>
          </div>
        </div>
      </section>


      {/* Specialties */}
      <section className="py-14 px-4 bg-white">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-end mb-8">

            <div>
              <h2 className="text-3xl font-black text-slate-800 mb-2">Consult top doctors online for any health concern</h2>
              <p className="text-slate-500 font-medium">Private online consultations with verified doctors in all specialties</p>
            </div>
            <button 
              onClick={() => navigate("/find-doctors")}
              className="px-6 py-2.5 border border-blue-500 text-blue-500 font-bold rounded hover:bg-blue-50 transition-all hidden sm:block"
            >
              View All Specialties
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-8">
            <SpecialtyCard onClick={() => handleSpecialityClick("Gynecologist")} image="/landing/pregnancy.png" name="Period doubts or Pregnancy" />
            <SpecialtyCard onClick={() => handleSpecialityClick("Dermatologist")} image="/landing/skin.png" name="Acne, pimple or skin issues" />
            <SpecialtyCard onClick={() => handleSpecialityClick("Pediatrician")} image="/landing/child.png" name="Child not feeling well" />
            <SpecialtyCard onClick={() => handleSpecialityClick("General Physician")} image="/landing/fever.png" name="Cold, cough or fever" />
            <SpecialtyCard onClick={() => handleSpecialityClick("Psychiatrist")} image="/landing/mental_health.png" name="Depression or anxiety" />
            <SpecialtyCard onClick={() => handleSpecialityClick("Dentist")} image="/landing/find_doctors.png" name="Toothache & Dental care" />
          </div>
        </div>
      </section>

      {/* NEW: Customizable Lab Report Section */}
      <section className="py-24 px-4 bg-[#f8fafc] overflow-hidden">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-black text-slate-900 mb-6 tracking-tight">
              Easily Customise 100+ Medical Report Features
            </h2>
            <p className="text-slate-500 font-medium max-w-2xl mx-auto text-lg">
              Empower your clinic with professional reports that reflect your brand. Fully customisable headers, patient summaries, test results, and security features.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-8 items-start lg:px-4">
            
            {/* Left Column - 3 Features (Spread out to match image) */}
            <div className="lg:col-span-3 flex flex-col justify-between h-[750px] py-12">
              <motion.div 
                initial={{ opacity: 0, x: -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 relative group"
              >
                <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center mb-4 text-slate-400 group-hover:text-blue-600 transition-colors">
                  <User size={20} />
                </div>
                <h3 className="text-lg font-black text-slate-800 mb-2">Patients Details</h3>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  Customise the patient details according to your clinic's specific needs.
                </p>
                {/* Points to Top Info Header */}
                <div className="hidden lg:block absolute top-[60%] -right-12 w-12 h-[1px] bg-slate-200"></div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, x: -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.1 }}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 relative group"
              >
                <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center mb-4 text-slate-400 group-hover:text-blue-600 transition-colors">
                   <FileText size={20} />
                </div>
                <h3 className="text-lg font-black text-slate-800 mb-2">Test Results</h3>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  Personalize test parameters with custom fonts and styling.
                </p>
                {/* Points to Table Middle */}
                <div className="hidden lg:block absolute top-1/2 -right-12 w-12 h-[1px] bg-slate-200"></div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, x: -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.2 }}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 relative group"
              >
                <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center mb-4 text-slate-400 group-hover:text-blue-600 transition-colors">
                  <List size={20} />
                </div>
                <h3 className="text-lg font-black text-slate-800 mb-2">Note/Comment</h3>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                   Add notes or comments to any report instantly.
                </p>
                {/* Points to Bottom Remarks */}
                <div className="hidden lg:block absolute top-[40%] -right-12 w-12 h-[1px] bg-slate-200"></div>
              </motion.div>
            </div>

            {/* Center - Featured Image (Anchor for height) */}
            <div className="lg:col-span-6 flex justify-center h-[750px] items-center">
              <motion.div
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="relative bg-white p-2 rounded-2xl shadow-2xl border border-slate-200"
              >
                <img 
                  src="/landing/medicore_report.png" 
                  alt="Professional Lab Report Mockup" 
                  className="w-full max-w-xl h-auto rounded-xl"
                />
              </motion.div>
            </div>

            {/* Right Column - 4 Features (Spread out to match image) */}
            <div className="lg:col-span-3 flex flex-col justify-between h-[750px] py-12">
              <motion.div 
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 relative group"
              >
                <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center mb-4 text-slate-400 group-hover:text-blue-600 transition-colors">
                  <QrCode size={20} />
                </div>
                <h3 className="text-lg font-black text-slate-800 mb-1">Dynamic QR Code</h3>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  QR-coded reports for instant soft copy download.
                </p>
                {/* Points to Top Right Barcode area */}
                <div className="hidden lg:block absolute top-[60%] -left-12 w-12 h-[1px] bg-slate-200"></div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.1 }}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 relative group"
              >
                <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center mb-4 text-slate-400 group-hover:text-blue-600 transition-colors">
                  <Barcode size={20} />
                </div>
                <h3 className="text-lg font-black text-slate-800 mb-1">Bar Code</h3>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  Add barcodes to reports for instant tracking.
                </p>
                {/* Points to Middle Table area */}
                <div className="hidden lg:block absolute top-1/2 -left-12 w-12 h-[1px] bg-slate-200"></div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.2 }}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 relative group"
              >
                <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center mb-4 text-slate-400 group-hover:text-blue-600 transition-colors">
                  <TableProperties size={20} />
                </div>
                <h3 className="text-lg font-black text-slate-800 mb-1">Interpretations</h3>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  Personalise report interpretations to match your clinical standards.
                </p>
                {/* Points to Table Right */}
                <div className="hidden lg:block absolute top-[40%] -left-12 w-12 h-[1px] bg-slate-200"></div>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.3 }}
                className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 relative group"
              >
                <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center mb-4 text-slate-400 group-hover:text-blue-600 transition-colors">
                   <PenTool size={20} />
                </div>
                <h3 className="text-lg font-black text-slate-800 mb-1">Signature</h3>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  Add multiple doctors digital signatures roles wise.
                </p>
                {/* Points to Bottom Right QR / Signatures */}
                <div className="hidden lg:block absolute top-[30%] -left-12 w-12 h-[1px] bg-slate-200"></div>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Software Panel Showcase Section */}
      <SoftwareShowcaseSection />

      {/* Logo Slider / Ticker Section */}
      <section className="py-12 bg-white border-b border-slate-100 overflow-hidden">

        <div className="max-w-7xl mx-auto px-4 mb-12 text-center">
          <h3 className="text-sm font-black text-slate-900 uppercase tracking-[0.3em]">Trusted by 2000+ Healthcare Providers</h3>
        </div>

        
        <div className="relative flex">
          {/* Faded edges for better premium look */}
          <div className="absolute left-0 top-0 bottom-0 w-32 bg-gradient-to-r from-white to-transparent z-10" />
          <div className="absolute right-0 top-0 bottom-0 w-32 bg-gradient-to-l from-white to-transparent z-10" />
          
          <motion.div 
            className="flex whitespace-nowrap"
            animate={{ x: ["0%", "-50%"] }}
            transition={{ 
              duration: 30, 
              repeat: Infinity, 
              ease: "linear" 
            }}
          >
            {[
              { name: "MediCare Labs", icon: <Activity className="text-blue-500" /> },
              { name: "City Diagnostics", icon: <Shield className="text-teal-500" /> },
              { name: "Wellness Point", icon: <Heart className="text-red-500" /> },
              { name: "SmartClinix", icon: <Zap className="text-yellow-500" /> },
              { name: "BioGenix", icon: <Activity className="text-indigo-500" /> },
              { name: "PrimeHealth", icon: <Shield className="text-blue-600" /> },
              { name: "CureHub", icon: <Heart className="text-pink-500" /> },
              { name: "Elite Labs", icon: <Zap className="text-amber-500" /> },
              { name: "MediCare Labs", icon: <Activity className="text-blue-500" /> },
              { name: "City Diagnostics", icon: <Shield className="text-teal-500" /> },
              { name: "Wellness Point", icon: <Heart className="text-red-500" /> },
              { name: "SmartClinix", icon: <Zap className="text-yellow-500" /> },
              { name: "BioGenix", icon: <Activity className="text-indigo-500" /> },
              { name: "PrimeHealth", icon: <Shield className="text-blue-600" /> },
              { name: "CureHub", icon: <Heart className="text-pink-500" /> },
              { name: "Elite Labs", icon: <Zap className="text-amber-500" /> },
            ].map((logo, idx) => (
              <div key={idx} className="flex items-center gap-3 mx-16 grayscale opacity-40 hover:grayscale-0 hover:opacity-100 transition-all duration-300 cursor-default">
                 <div className="w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center shadow-sm">
                   {logo.icon}
                 </div>
                 <span className="text-2xl font-black tracking-tighter text-slate-700 italic">{logo.name}</span>
              </div>
            ))}
          </motion.div>
        </div>
      </section>


      {/* Pricing Plans Section */}
            {/* Doctor Growth & WhatsApp Automation Showcase Section */}
      <section className="py-20 px-4 bg-gradient-to-b from-indigo-950 via-slate-900 to-indigo-950 text-white relative overflow-hidden">
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="max-w-7xl mx-auto relative z-10">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 bg-indigo-500/20 border border-indigo-400/30 rounded-full text-indigo-300 text-xs font-black uppercase tracking-wider mb-4">
              <Sparkles size={14} className="text-amber-400" /> For Doctors & Clinic Owners
            </span>
            <h2 className="text-3xl md:text-5xl font-black tracking-tight text-white mb-4">
              Grow Your Clinic Practice with Smart Automation
            </h2>
            <p className="text-slate-300 text-base md:text-lg leading-relaxed">
              Join hundreds of verified practitioners who use our software to automate appointments, send WhatsApp prescription updates, and get discovered by new patients.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
            {/* Feature 1 */}
            <div className="bg-white/5 border border-white/10 rounded-3xl p-8 backdrop-blur-sm hover:border-indigo-400/50 transition-all group">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 mb-6 group-hover:scale-110 transition-transform">
                <MessageSquare size={26} />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Automated WhatsApp Reminders</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-4">
                Patients receive automated WhatsApp confirmation and reminders 2 hours before appointments. Reduces clinic no-shows by up to 70%.
              </p>
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                <Check size={14} /> Zero manual calling needed
              </span>
            </div>

            {/* Feature 2 */}
            <div className="bg-white/5 border border-white/10 rounded-3xl p-8 backdrop-blur-sm hover:border-indigo-400/50 transition-all group">
              <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-400 mb-6 group-hover:scale-110 transition-transform">
                <PenTool size={26} />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">30-Second Digital Prescriptions</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-4">
                Generate branded, clean digital prescriptions and bills in seconds with built-in medicine databases and custom symptom templates.
              </p>
              <span className="text-xs font-bold text-indigo-400 flex items-center gap-1">
                <Check size={14} /> Print or WhatsApp PDF directly
              </span>
            </div>

            {/* Feature 3 */}
            <div className="bg-white/5 border border-white/10 rounded-3xl p-8 backdrop-blur-sm hover:border-indigo-400/50 transition-all group">
              <div className="w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-400 mb-6 group-hover:scale-110 transition-transform">
                <Globe size={26} />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Get New Patients Online</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-4">
                Your clinic gets a verified profile on our high-ranking "Find Doctors" directory. Thousands of nearby patients discover and book visits directly.
              </p>
              <span className="text-xs font-bold text-sky-400 flex items-center gap-1">
                <Check size={14} /> Pre-created profiles ready to claim
              </span>
            </div>
          </div>

          {/* CTA Banner */}
          <div className="bg-gradient-to-r from-indigo-600 to-blue-600 rounded-3xl p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl">
            <div>
              <h3 className="text-2xl font-black text-white mb-1">Already on our Doctor Directory?</h3>
              <p className="text-indigo-100 text-sm font-medium">Claim your pre-created clinic profile or register your practice in 2 minutes.</p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                to="/register-organization"
                className="px-7 py-3.5 bg-white text-indigo-900 rounded-2xl font-black text-sm uppercase tracking-wider hover:bg-indigo-50 shadow-lg active:scale-95 transition-all"
              >
                Start 14-Day Free Trial
              </Link>
              <Link
                to="/find-doctors"
                className="px-6 py-3.5 bg-indigo-900/60 hover:bg-indigo-900 text-white rounded-2xl font-bold text-sm border border-indigo-400/30 transition-all"
              >
                Search & Claim Your Profile →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Download Doctor Mobile App Section */}
      <section id="download-app" className="py-20 px-4 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white relative overflow-hidden border-t border-b border-indigo-900/40">
        {/* Glow Effects */}
        <div className="absolute top-1/2 -left-20 w-80 h-80 bg-blue-500/15 rounded-full blur-[100px] pointer-events-none" />
        <div className="absolute bottom-0 right-10 w-96 h-96 bg-indigo-500/15 rounded-full blur-[120px] pointer-events-none" />

        <div className="max-w-7xl mx-auto relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            
            {/* Left Content Column (7 cols) */}
            <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-blue-500/20 border border-blue-400/30 rounded-full text-blue-300 text-xs font-bold uppercase tracking-wider">
                <Smartphone size={15} className="text-blue-400" />
                <span>Official Mobile Application</span>
              </div>

              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
                Manage Your Clinic On The Go with <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-indigo-300 to-cyan-300">Oviaan Doctor App</span>
              </h2>

              <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-2xl mx-auto lg:mx-0">
                Never miss an OPD update. Prescribe medicines, review patient visit history, manage interactive dental charts, and monitor clinic revenue in real time directly from your Android phone.
              </p>

              {/* Key Features Badges */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 max-w-xl mx-auto lg:mx-0 text-left">
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
                  <div className="w-9 h-9 rounded-xl bg-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
                    <CalendarCheck size={18} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Live OPD Queue</h4>
                    <p className="text-[11px] text-slate-400">Track and manage patient queue</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                    <FileText size={18} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Digital Prescriptions</h4>
                    <p className="text-[11px] text-slate-400">Write & WhatsApp PDF in 30s</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
                  <div className="w-9 h-9 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
                    <ShieldCheck size={18} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Cloud Synced</h4>
                    <p className="text-[11px] text-slate-400">Bank-grade real-time security</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
                    <Smartphone size={18} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Native Mobile App</h4>
                    <p className="text-[11px] text-slate-400">Fast, compact & zero lag</p>
                  </div>
                </div>
              </div>

              {/* Download Action Buttons */}
              <div className="pt-4 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
                {import.meta.env.VITE_ANDROID_APK_URL ? (
                  <a
                    href={import.meta.env.VITE_ANDROID_APK_URL}
                    download="Oviaan-Doctor-App.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-7 py-3.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded-2xl shadow-xl shadow-blue-500/30 transition-all transform active:scale-95 group border border-blue-400/30 cursor-pointer"
                  >
                    <Download className="w-5 h-5 group-hover:-translate-y-0.5 transition-transform" />
                    <div className="text-left">
                      <div className="text-[10px] text-blue-200 uppercase tracking-widest leading-none font-semibold">Direct Download</div>
                      <div className="text-sm font-extrabold leading-tight mt-0.5">Download Android APK</div>
                    </div>
                    <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full ml-1">v1.0</span>
                  </a>
                ) : (
                  <Link
                    to="/contact"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-7 py-3.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded-2xl shadow-xl shadow-blue-500/30 transition-all transform active:scale-95 group border border-blue-400/30 cursor-pointer"
                  >
                    <Download className="w-5 h-5 group-hover:-translate-y-0.5 transition-transform" />
                    <div className="text-left">
                      <div className="text-[10px] text-blue-200 uppercase tracking-widest leading-none font-semibold">Android App</div>
                      <div className="text-sm font-extrabold leading-tight mt-0.5">Request Doctor App</div>
                    </div>
                  </Link>
                )}

                <div className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3.5 bg-white/5 hover:bg-white/10 border border-white/15 text-white font-bold rounded-2xl transition-all opacity-85">
                  <svg className="w-5 h-5 fill-current text-emerald-400" viewBox="0 0 24 24">
                    <path d="M3.609 1.814L13.792 12 3.61 22.186a1.996 1.996 0 0 1-.219-.948V2.762c0-.348.078-.674.218-.948zm11.234 11.234l2.585 2.585-11.75 6.697 9.165-9.282zm0-2.096L5.678 1.67l11.75 6.697-2.585 2.585zm1.536 1.048l3.432 1.956c.866.494.866 1.298 0 1.792l-3.432 1.956-2.222-2.222 2.222-2.082z"/>
                  </svg>
                  <div className="text-left">
                    <div className="text-[10px] text-slate-400 uppercase tracking-widest leading-none font-semibold">Google Play</div>
                    <div className="text-sm font-extrabold leading-tight mt-0.5">Coming Soon</div>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-400 pt-1">
                Supports Android 8.0 & above · Instant APK direct download · Auto-connects to clinic server
              </p>
            </div>

            {/* Right Phone Mockup Column (5 cols) */}
            <div className="lg:col-span-5 flex justify-center">
              <div className="relative w-[280px] sm:w-[310px] bg-slate-950 rounded-[44px] p-3.5 shadow-2xl border-4 border-slate-700/80 ring-1 ring-white/20">
                {/* Speaker pill */}
                <div className="absolute top-6 left-1/2 -translate-x-1/2 w-20 h-4 bg-slate-900 rounded-full z-20 flex items-center justify-center">
                  <div className="w-8 h-1 bg-slate-700 rounded-full" />
                </div>

                {/* Inner Screen Mockup */}
                <div className="bg-slate-900 rounded-[34px] overflow-hidden border border-slate-800 pt-8 pb-3 px-3 relative">
                  {/* Mock App Header */}
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-blue-600 flex items-center justify-center text-white text-[10px] font-bold">O</div>
                      <span className="text-xs font-black text-white tracking-widest">OVIAAN</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[9px] font-bold">Live OPD</span>
                  </div>

                  {/* Mock Appointment Item */}
                  <div className="mt-3 p-2.5 rounded-xl bg-slate-800/80 border border-slate-700/60">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-400">10:30 AM</span>
                      <span className="text-[9px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 font-bold">Confirmed</span>
                    </div>
                    <h5 className="text-xs font-bold text-white mt-1">Rahul Sharma</h5>
                    <p className="text-[10px] text-slate-400">Routine Dental Checkup</p>
                  </div>

                  {/* Mock Metrics Grid */}
                  <div className="grid grid-cols-2 gap-2 mt-2.5">
                    <div className="p-2 rounded-xl bg-slate-800/50 border border-slate-700/40">
                      <span className="text-[9px] text-slate-400 block">Today's Visits</span>
                      <span className="text-sm font-bold text-blue-400">24 Patients</span>
                    </div>
                    <div className="p-2 rounded-xl bg-slate-800/50 border border-slate-700/40">
                      <span className="text-[9px] text-slate-400 block">Prescriptions</span>
                      <span className="text-sm font-bold text-emerald-400">18 Issued</span>
                    </div>
                  </div>

                  {/* Mock Dental / Prescriptions CTA */}
                  <div className="mt-2.5 p-2 rounded-xl bg-gradient-to-r from-indigo-900/60 to-blue-900/60 border border-indigo-700/40 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-white block">Digital Prescription</span>
                      <span className="text-[8px] text-indigo-300">Fast 30-sec write</span>
                    </div>
                    <span className="text-[9px] px-2 py-1 rounded-lg bg-blue-600 text-white font-bold">+ New</span>
                  </div>

                  {/* Mock Bottom App Bar */}
                  <div className="mt-4 pt-2 border-t border-slate-800 flex items-center justify-around text-slate-400 text-[8px]">
                    <span className="text-blue-400 font-bold">📅 Calendar</span>
                    <span>⚡ Today Appt</span>
                    <span>👥 Patients</span>
                  </div>
                </div>

                {/* Floating Highlights Badge */}
                <div className="absolute -bottom-4 -left-4 bg-slate-900/95 backdrop-blur-md border border-white/20 p-2.5 rounded-2xl shadow-xl flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">✓</div>
                  <div>
                    <p className="text-[10px] font-bold text-white">Real-Time Sync</p>
                    <p className="text-[8px] text-slate-400">Direct Clinic Server Connection</p>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-24 bg-white relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 relative z-10">
          <div className="text-center mb-12">
            <h2 className="text-5xl font-black text-slate-900 mb-4 tracking-tight">Pricing Plans</h2>
            <p className="text-xl text-slate-500 font-medium mb-8">
              Simple, transparent Clinic Software & Optional Oviaan AI Agent plans
            </p>

            {/* Monthly / Yearly Toggle */}
            <div className="inline-flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => setPricingCycle('monthly')}
                className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                  pricingCycle === 'monthly'
                    ? 'bg-white shadow-md text-indigo-600'
                    : 'text-slate-500 hover:text-indigo-600'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setPricingCycle('yearly')}
                className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                  pricingCycle === 'yearly'
                    ? 'bg-white shadow-md text-indigo-600'
                    : 'text-slate-500 hover:text-indigo-600'
                }`}
              >
                Yearly <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-md">Save ~17%</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Basic Plan */}
            <motion.div 
               initial={{ opacity: 0, y: 20 }}
               whileInView={{ opacity: 1, y: 0 }}
               viewport={{ once: true }}
               className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-500 group flex flex-col"
            >
              <div className="mb-8">
                <span className="text-emerald-500 font-black text-sm uppercase tracking-widest block mb-1">Basic</span>
                <span className="text-slate-900 font-bold text-lg">Solo Doctor / Small Clinic</span>
              </div>
              
              <div className="border-t border-dashed border-slate-200 pt-8 mb-8">
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-black text-slate-900">
                    {pricingCycle === 'yearly' ? '₹5,299' : '₹599'}
                  </span>
                  <span className="text-slate-400 font-medium font-sm">
                    {pricingCycle === 'yearly' ? 'per year + GST' : 'per month + GST'}
                  </span>
                </div>
              </div>

              <button onClick={() => navigate('/register-organization')} className="w-full py-3 px-6 rounded-full border-2 border-slate-100 text-slate-700 font-bold hover:bg-slate-50 transition-colors mb-8 text-sm uppercase tracking-widest">
                 Start 14-Day Free Trial
              </button>

              <ul className="space-y-4 flex-1">
                <PricingFeature text="1 Doctor & 1 Staff Login" />
                <PricingFeature text="500 Monthly Appointments" />
                <PricingFeature text="1,000 Patient Records" />
                <PricingFeature text="Digital Prescriptions" />
                <PricingFeature text="Basic Billing" />
                <PricingFeature text="Unlimited Cloud Storage" />
                <PricingFeature text="Optional Oviaan AI Add-on (+₹199/mo)" isPlus />
                <PricingFeature text="Email Support" />
              </ul>
            </motion.div>

            {/* Standard Plan (Most Popular) */}
            <motion.div 
               initial={{ opacity: 0, y: 20 }}
               whileInView={{ opacity: 1, y: 0 }}
               viewport={{ once: true }}
               transition={{ delay: 0.1 }}
               className="bg-white rounded-3xl p-8 border-2 border-blue-500 shadow-2xl shadow-blue-500/10 relative flex flex-col scale-[1.02] transform"
            >
              <div className="absolute -top-4 right-8 bg-blue-100/80 backdrop-blur-sm text-blue-600 px-4 py-1.5 rounded-full text-xs font-black shadow-lg border border-blue-200 flex items-center gap-1.5">
                <Sparkles size={12} className="fill-blue-500" /> Most Popular
              </div>

              <div className="mb-8">
                <span className="text-blue-600 font-black text-sm uppercase tracking-widest block mb-1">Standard</span>
                <span className="text-slate-900 font-bold text-lg">3 Doctors / 3 Staff</span>
              </div>
              
              <div className="border-t border-dashed border-blue-200 pt-8 mb-8">
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-black text-slate-900">
                    {pricingCycle === 'yearly' ? '₹7,999' : '₹799'}
                  </span>
                  <span className="text-slate-400 font-medium font-sm">
                    {pricingCycle === 'yearly' ? 'per year + GST' : 'per month + GST'}
                  </span>
                </div>
              </div>

              <button onClick={() => navigate('/register-organization')} className="w-full py-3 px-6 rounded-full bg-blue-600 text-white font-bold hover:bg-blue-700 transition-colors shadow-lg shadow-blue-500/20 mb-8 text-sm uppercase tracking-widest">
                 Start 14-Day Free Trial
              </button>

              <ul className="space-y-4 flex-1">
                <PricingFeature text="Everything in Basic" isPlus />
                <PricingFeature text="Direct Patient Messaging" isPlus />
                <PricingFeature text="Up to 3 Doctor Logins" />
                <PricingFeature text="3 Staff Logins" />
                <PricingFeature text="5,000 Patient Records" />
                <PricingFeature text="2,000 Appointments/mo" />
                <PricingFeature text="Advanced Analytics" />
                <PricingFeature text="Dynamic QR Codes" />
                <PricingFeature text="Unlimited Cloud Storage" />
                <PricingFeature text="Optional Oviaan AI Add-on (from ₹199/mo)" isPlus />
              </ul>
            </motion.div>

            {/* Premium Plan (Best Value) */}
            <motion.div 
               initial={{ opacity: 0, y: 20 }}
               whileInView={{ opacity: 1, y: 0 }}
               viewport={{ once: true }}
               transition={{ delay: 0.2 }}
               className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-500 flex flex-col relative"
            >
               <div className="absolute -top-4 right-8 bg-orange-100/80 backdrop-blur-sm text-orange-600 px-4 py-1.5 rounded-full text-xs font-black shadow-lg border border-orange-200 flex items-center gap-1.5">
                <Crown size={12} className="fill-orange-500" /> Best Value
              </div>

              <div className="mb-8">
                <span className="text-orange-500 font-black text-sm uppercase tracking-widest block mb-1">Premium</span>
                <span className="text-slate-900 font-bold text-lg">Unlimited Practice</span>
              </div>
              
              <div className="border-t border-dashed border-slate-200 pt-8 mb-8">
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-black text-slate-900">
                    {pricingCycle === 'yearly' ? '₹10,999' : '₹1,099'}
                  </span>
                  <span className="text-slate-400 font-medium font-sm">
                    {pricingCycle === 'yearly' ? 'per year + GST' : 'per month + GST'}
                  </span>
                </div>
              </div>

              <button onClick={() => navigate('/register-organization')} className="w-full py-3 px-6 rounded-full border-2 border-slate-100 text-slate-700 font-bold hover:bg-slate-50 transition-colors mb-8 text-sm uppercase tracking-widest">
                 Start 14-Day Free Trial
              </button>

              <ul className="space-y-4 flex-1">
                <PricingFeature text="Everything in Standard" isPlus />
                <PricingFeature text="Unlimited Doctors, Staff & Patients" />
                <PricingFeature text="Multi-Clinic & Dental/Lab/Expenses" isPlus />
                <PricingFeature text="Custom Branding (White Label)" />
                <PricingFeature text="Priority 24/7 Support" />
                <PricingFeature text="Unlimited Cloud Storage" />
                <PricingFeature text="Full API Access" />
                <PricingFeature text="Optional Full Oviaan AI Add-on Eligible" isPlus />
              </ul>
            </motion.div>

            {/* Enterprise Plan */}
            <motion.div 
               initial={{ opacity: 0, y: 20 }}
               whileInView={{ opacity: 1, y: 0 }}
               viewport={{ once: true }}
               transition={{ delay: 0.3 }}
               className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-500 flex flex-col"
            >
              <div className="mb-8">
                <span className="text-slate-900 font-black text-sm uppercase tracking-widest block mb-1">Enterprise</span>
                <span className="text-slate-900 font-bold text-lg">Hospital Chains</span>
              </div>
              
              <div className="border-t border-dashed border-slate-200 pt-8 mb-8">
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-black text-slate-900">Custom</span>
                </div>
              </div>

              <button className="w-full py-3 px-6 rounded-full border-2 border-slate-100 text-slate-700 font-bold hover:bg-slate-50 transition-colors mb-8 text-sm uppercase tracking-widest">
                 Contact Sales
              </button>

              <ul className="space-y-4 flex-1">
                <PricingFeature text="Everything in Premium" isPlus />
                <PricingFeature text="Custom Pooled AI Voice Minutes" isPlus />
                <PricingFeature text="On-Premise Deployment" />
                <PricingFeature text="Dedicated Account Manager" />
                <PricingFeature text="SLA Guaranteed Uptime" />
                <PricingFeature text="Advanced Security Training" />
                <PricingFeature text="And Many More..." />
              </ul>
            </motion.div>
          </div>

          <PricingComparisonTables
            theme="light"
            billingCycle={pricingCycle}
            onSelectAiAction={() => navigate('/register-organization')}
          />
        </div>
      </section>

      <PublicFooter />

      {!Capacitor.isNativePlatform() && (
        <TrialModal 
          isOpen={showTrialModal} 
          onClose={() => setShowTrialModal(false)} 
        />
      )}

      <ChatBot />
    </div>
  );
};

export default LandingPage;
