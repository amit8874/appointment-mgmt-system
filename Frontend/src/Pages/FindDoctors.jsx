import React, { useState, useEffect } from "react";
import { useLocation, useNavigate, useParams, Link } from "react-router-dom";
import { 
  Search, MapPin, Star, Clock, Heart, 
  Filter, ChevronDown, ChevronRight, Stethoscope, 
  Award, Languages, Calendar, Phone,
  ThumbsUp, Smartphone, CheckCircle, Shield, X, Sparkles,
  Image as ImageIcon
} from "lucide-react";
import { motion } from "framer-motion";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import PublicHeader from "../components/Shared/PublicHeader";
import PublicFooter from "../components/Shared/PublicFooter";
import { ChevronLeft, Loader2 } from "lucide-react";
import { DoctorCardSkeleton, SlotSelectorSkeleton, ReviewSkeleton } from "../components/Shared/DoctorSkeletons";
import Skeleton from "../components/Shared/Skeleton";
import { getDoctorPhoto } from "../utils/doctorUtils";
import {
  getLocalKeywordSuggestions,
  isNearMeQuery,
  searchQueryToSlug,
  slugToSearchQuery,
  buildFindDoctorsSeo
} from "../utils/doctorSearchKeywords";

const SlotSelector = ({ doctorId, onSelect }) => {
  const [availabilitySummary, setAvailabilitySummary] = useState([]);
  const [categorizedSlots, setCategorizedSlots] = useState({ morning: [], afternoon: [], evening: [] });
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [activeDate, setActiveDate] = useState(null);
  const scrollContainerRef = React.useRef(null);

  useEffect(() => {
    fetchAvailabilitySummary();
  }, [doctorId]);

  const fetchAvailabilitySummary = async () => {
    try {
      const res = await api.get(`/doctors/${doctorId}/availability-summary`);
      setAvailabilitySummary(res.data);
      if (res.data.length > 0) {
        setActiveDate(res.data[0].date);
      }
    } catch (err) {
      console.error("Error fetching availability summary:", err);
    }
  };

  useEffect(() => {
    if (activeDate) {
      fetchSlots(activeDate);
    }
  }, [activeDate]);

  const fetchSlots = async (date) => {
    try {
      setLoadingSlots(true);
      const res = await api.get(`/doctors/${doctorId}/slots`, {
        params: { date }
      });
      setCategorizedSlots(res.data.categorizedSlots || { morning: [], afternoon: [], evening: [] });
    } catch (err) {
      console.error("Error fetching slots:", err);
    } finally {
      setLoadingSlots(false);
    }
  };

  const scroll = (direction) => {
    if (scrollContainerRef.current) {
      const { scrollLeft, clientWidth } = scrollContainerRef.current;
      const scrollAmount = clientWidth / 2;
      scrollContainerRef.current.scrollTo({
        left: direction === 'left' ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  if (availabilitySummary.length === 0) return (
    <SlotSelectorSkeleton />
  );

  return (
    <div className="border-t border-slate-100 pt-2 animate-in fade-in slide-in-from-top-4 duration-500">

      {/* Date Carousel */}
      <div className="flex items-center gap-4 mb-8">
        <button 
          onClick={() => scroll('left')}
          className="w-10 h-10 rounded-full border border-slate-200 flex items-center justify-center hover:bg-slate-50 transition-colors shrink-0"
        >
          <ChevronLeft size={20} className="text-slate-400" />
        </button>
        
        <div className="flex-1 flex overflow-hidden scroll-smooth" ref={scrollContainerRef}>
          <div className="flex">
            {availabilitySummary.map((item, idx) => (
              <button
                key={item.id || item._id || item.date || `date-${idx}`}
                onClick={() => {
                  setActiveDate(item.date);
                }}
                className={`flex flex-col items-center py-3 border-b-2 transition-all min-w-[120px] shrink-0 ${
                  activeDate === item.date 
                  ? "border-blue-500 text-blue-600 bg-blue-50/30" 
                  : "border-transparent text-slate-500 hover:bg-slate-50"
                }`}
              >
                <span className="text-sm font-bold">{item.day}</span>
                <span className={`text-[11px] font-bold ${item.slotsAvailable > 0 ? "text-green-600" : "text-slate-400"}`}>
                  {item.slotsAvailable > 0 ? `${item.slotsAvailable} Slots Available` : "No Slots Available"}
                </span>
              </button>
            ))}
          </div>
        </div>

        <button 
          onClick={() => scroll('right')}
          className="w-10 h-10 rounded-full border border-slate-200 flex items-center justify-center hover:bg-slate-50 transition-colors shrink-0"
        >
          <ChevronRight size={20} className="text-slate-400" />
        </button>
      </div>


      {/* Slots by Period */}
      <div className="space-y-8">
        {loadingSlots ? (
          <SlotSelectorSkeleton />
        ) : (
          <>
            {categorizedSlots.morning.length === 0 && categorizedSlots.afternoon.length === 0 && categorizedSlots.evening.length === 0 ? (
              <div className="py-12 text-center text-slate-400 font-medium bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                No slots available on this date. Please try another date.
              </div>
            ) : (
              <>
                <SlotGroup title="Morning" slots={categorizedSlots.morning} icon={<Clock size={16} />} onSelect={(slotTime) => onSelect(activeDate, slotTime)} />
                <SlotGroup title="Afternoon" slots={categorizedSlots.afternoon} icon={<Star size={16} />} onSelect={(slotTime) => onSelect(activeDate, slotTime)} />
                <SlotGroup title="Evening" slots={categorizedSlots.evening} icon={<Heart size={16} />} onSelect={(slotTime) => onSelect(activeDate, slotTime)} />

              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};


const SlotGroup = ({ title, slots, icon, onSelect }) => {
  if (slots.length === 0) return null;
  return (
    <div className="flex flex-col md:flex-row gap-6 items-start">
      <div className="w-32 flex items-center gap-2 text-slate-500 font-bold text-sm shrink-0 uppercase tracking-wider pt-2">
        {icon} {title}
      </div>
      <div className="flex-1 flex flex-wrap gap-3">
        {slots.map((slot, idx) => {
          const isBooked = typeof slot === 'object' ? slot.isBooked : false;
          const isPast = typeof slot === 'object' ? slot.isPast : false;
          const slotTime = typeof slot === 'object' ? slot.time : slot;
          
          return (
            <button
              key={`${slotTime}-${idx}`}
              disabled={isBooked}
              onClick={() => !isBooked && onSelect(slotTime)}
              className={`px-6 py-2 border font-bold rounded-lg transition-all text-sm active:scale-95 flex flex-col items-center justify-center ${
                isPast 
                ? "bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed opacity-40"
                : isBooked 
                ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60" 
                : "border-blue-400 text-blue-600 hover:bg-blue-600 hover:text-white"
              }`}
              title={isPast ? "Time slot expired" : isBooked ? "Already Booked" : "Click to select"}
            >
              <span>{slotTime}</span>
              {isPast && <span className="text-[8px] uppercase tracking-tighter">Expired</span>}
              {isBooked && !isPast && <span className="text-[8px] uppercase tracking-tighter">Locked</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
};


const ContactClinic = ({ phone, clinicName, address }) => {
  return (
    <div className="mt-1 border-t border-slate-100 pt-5 pb-3 animate-in fade-in slide-in-from-top-4 duration-500">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Clinic Contact Number</span>
          <a href={phone ? `tel:${phone}` : undefined} className="text-xl font-black text-[#14bef0] tracking-tight hover:underline flex items-center gap-2 mt-1">
            <Phone size={18} />
            {phone || "Direct phone not listed"}
          </a>
        </div>
        {(clinicName || address) && (
          <div>
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Clinic Location</span>
            <div className="text-xs font-bold text-slate-800 mt-1 flex items-start gap-1.5">
              <MapPin size={14} className="text-slate-400 shrink-0 mt-0.5" />
              <span>{clinicName ? `${clinicName} - ` : ''}{address || ''}</span>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-[12px] text-slate-500 leading-relaxed font-medium">
        Call directly for appointments, inquiries, and clinic timings.
      </p>
    </div>
  );
};

const PatientStoriesModal = ({ doctor, isOpen, onClose }) => {
  const { isAuthenticated, user, login: authLogin } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Review Form State
  const [comment, setComment] = useState("");
  const [rating, setRating] = useState(5);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [reviewOtp, setReviewOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    if (isOpen && doctor) {
      fetchReviews();
    }
    // Pre-fill name/mobile if user is already logged in
    if (user) {
      setName(user.name || "");
      setMobile(user.mobile || "");
      setOtpSent(false);
      setReviewOtp("");
    } else {
      setName("");
      setMobile("");
      setOtpSent(false);
      setReviewOtp("");
    }
  }, [isOpen, doctor, user]);

  const fetchReviews = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/doctors/${doctor._id}/reviews`);
      setReviews(res.data);
    } catch (err) {
      console.error("Error fetching reviews:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSendReviewOtp = async () => {
    const normalizedMobile = String(mobile || "").replace(/\D/g, "").slice(-10);
    if (normalizedMobile.length !== 10) {
      setLoginError("Please enter a valid 10-digit WhatsApp mobile number.");
      return;
    }
    setSendingOtp(true);
    setLoginError("");
    try {
      await api.post("/auth/send-otp", { phone: normalizedMobile, role: "patient" });
      setOtpSent(true);
    } catch (err) {
      setLoginError(err.response?.data?.message || "Failed to send WhatsApp OTP. Please try again.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!name || !name.trim()) {
      setLoginError("Please enter your full name to submit a review.");
      return;
    }
    if (!agreed) {
      setLoginError("Please agree to the Terms and Conditions to continue.");
      return;
    }
    setIsSubmitting(true);
    setLoginError("");

    try {
      let activeToken = sessionStorage.getItem('token') || localStorage.getItem('token');

      // 1. Verify WhatsApp OTP if not authenticated
      if (!isAuthenticated) {
        const normalizedMobile = String(mobile || "").replace(/\D/g, "").slice(-10);
        if (normalizedMobile.length !== 10) {
          setLoginError("Please provide your full name and 10-digit mobile number.");
          setIsSubmitting(false);
          return;
        }
        if (!otpSent) {
          await handleSendReviewOtp();
          setIsSubmitting(false);
          return;
        }
        if (!reviewOtp.trim()) {
          setLoginError("Please enter the WhatsApp OTP sent to your mobile number.");
          setIsSubmitting(false);
          return;
        }

        const verifyRes = await api.post("/auth/verify-otp", {
          phone: normalizedMobile,
          otp: reviewOtp.trim(),
          role: "patient",
          name: name.trim(),
        });
        activeToken = verifyRes.data?.token;
        if (verifyRes.data?.user && activeToken) {
          authLogin({ ...verifyRes.data.user, token: activeToken });
        }
      }

      // 2. Submit Review
      await api.post(
        `/doctors/${doctor._id}/reviews`,
        {
          name: name.trim(),
          rating,
          comment: comment.trim(),
        },
        activeToken
          ? { headers: { Authorization: `Bearer ${activeToken}` } }
          : undefined
      );

      // 3. Clear form and refresh list
      setComment("");
      setRating(5);
      setReviewOtp("");
      setOtpSent(false);
      fetchReviews();
      alert("Review submitted successfully!");
    } catch (err) {
      console.error("Submission failed:", err);
      setLoginError(err.response?.data?.message || "Failed to submit review. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl rounded-none border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-white sticky top-0 z-10">
          <div>
            <h2 className="text-2xl font-black text-slate-900 leading-none">Patient Stories</h2>
            <p className="text-sm text-slate-500 font-bold mt-2">Verified feedback for Dr. {doctor.name}</p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-slate-100 transition-colors text-slate-400 hover:text-slate-600 focus:outline-none"
          >
            <X size={28} />
          </button>
        </div>

        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Side: Reviews List */}
          <div className="flex-[1.5] overflow-y-auto p-8 border-r border-slate-100 bg-slate-50/30">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] mb-8">Existing Stories</h3>
            {loading ? (
              <div className="space-y-6">
                {[1, 2, 3].map(i => <ReviewSkeleton key={i} />)}
              </div>
            ) : reviews.length === 0 ? (
              <div className="py-20 text-center border-2 border-dashed border-slate-100 bg-white">
                <p className="text-slate-400 font-bold">Be the first to share your experience with Dr. {doctor.name}</p>
              </div>
            ) : (
              <div className="space-y-6">
                {reviews.map((review, idx) => (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    key={review._id || idx} 
                    className="bg-white p-6 border border-slate-100 shadow-sm"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 font-black text-xs border border-blue-100">
                          {review.patientName ? review.patientName[0].toUpperCase() : 'P'}
                        </div>
                        <span className="font-black text-slate-900 text-sm">{review.patientName}</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {[...Array(5)].map((_, i) => (
                          <Star 
                            key={i} 
                            size={14} 
                            className={i < review.rating ? "text-yellow-400 fill-yellow-400" : "text-slate-200"} 
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-slate-600 leading-relaxed text-sm font-medium italic">
                      "{review.comment}"
                    </p>
                    <div className="mt-4 flex items-center justify-between border-t border-slate-50 pt-3">
                       <span className="text-[10px] text-emerald-600 font-black uppercase tracking-widest flex items-center gap-1">
                         <CheckCircle size={10} /> Verified Patient
                       </span>
                       <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                        {new Date(review.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Right Side: Review Submission Form */}
          <div className="flex-1 overflow-y-auto p-8 bg-white border-t lg:border-t-0 border-slate-100">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] mb-8">Write a Review</h3>
            
            <form onSubmit={handleSubmitReview} className="space-y-6">
              {!isAuthenticated && (
                <div className="p-4 bg-blue-50 border border-blue-100 mb-6">
                   <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-1 flex items-center gap-2">
                     <Shield size={12} /> Verify Mobile via WhatsApp OTP
                   </p>
                   <p className="text-xs text-blue-500 font-bold">To keep patient reviews genuine, please verify your WhatsApp number before posting.</p>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 block">Full Name *</label>
                  <input 
                    type="text" 
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your Full Name (e.g. Amit Kumar)"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-none text-sm font-bold text-slate-800 outline-none focus:border-[#14bef0] transition-colors"
                    required
                  />
                </div>
                {!isAuthenticated && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 block">Mobile Number *</label>
                      <div className="flex gap-2">
                        <input 
                          type="tel" 
                          value={mobile}
                          onChange={(e) => {
                            setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                            setOtpSent(false);
                            setReviewOtp("");
                          }}
                          placeholder="10-digit mobile"
                          className="flex-1 px-4 py-3 bg-slate-50 border border-slate-100 rounded-none text-sm font-bold text-slate-800 outline-none focus:border-[#14bef0] transition-colors"
                          required
                        />
                        <button
                          type="button"
                          onClick={handleSendReviewOtp}
                          disabled={sendingOtp}
                          className="px-4 py-3 bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider hover:bg-slate-800 transition-colors disabled:opacity-50"
                        >
                          {sendingOtp ? "Sending..." : otpSent ? "Resend OTP" : "Send OTP"}
                        </button>
                      </div>
                    </div>
                    {otpSent && (
                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 block">WhatsApp OTP *</label>
                        <input
                          type="text"
                          value={reviewOtp}
                          onChange={(e) => setReviewOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Enter 6-digit OTP"
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-none text-sm font-bold text-slate-800 outline-none focus:border-[#14bef0] transition-colors"
                          required
                        />
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 block">Rating</label>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        type="button"
                        key={num}
                        onClick={() => setRating(num)}
                        className={`p-1 transition-all ${rating >= num ? "text-yellow-400" : "text-slate-200"}`}
                      >
                        <Star size={24} fill={rating >= num ? "currentColor" : "none"} />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 block">Your Story</label>
                  <textarea 
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Describe your experience with the doctor..."
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-none text-sm font-bold text-slate-800 outline-none focus:border-[#14bef0] transition-colors min-h-[150px] resize-none"
                    required
                  />
                </div>

                <div className="flex items-start gap-3 py-2">
                  <input 
                    type="checkbox" 
                    id="modal-terms" 
                    checked={agreed} 
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-1 w-4 h-4 text-[#14bef0] border-slate-300 rounded focus:ring-[#14bef0] cursor-pointer"
                  />
                  <label htmlFor="modal-terms" className="text-[10px] font-bold text-slate-500 leading-relaxed cursor-pointer select-none">
                    I agree to the <Link to="/terms-conditions" target="_blank" className="text-[#14bef0] hover:underline">Terms & Conditions</Link> and <Link to="/privacy-policy" target="_blank" className="text-[#14bef0] hover:underline">Privacy Policy</Link>
                  </label>
                </div>
              </div>

              {loginError && (
                <p className="text-[10px] font-black text-red-500 uppercase tracking-widest">{loginError}</p>
              )}

              <button 
                type="submit"
                disabled={isSubmitting}
                className="w-full py-4 bg-[#14bef0] text-white font-black text-xs uppercase tracking-[0.2em] hover:bg-[#12abcd] transition-all disabled:opacity-50 flex items-center justify-center gap-3"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    SUBMITTING...
                  </>
                ) : (
                  isAuthenticated ? "SUBMIT STORY" : otpSent ? "VERIFY OTP & SUBMIT STORY" : "SEND OTP TO CONTINUE"
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-slate-50 bg-slate-50/50 flex justify-between items-center bg-white">
          <div className="flex items-center gap-2">
            <CheckCircle size={16} className="text-emerald-500" />
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">100% Secure & Verified Feedback</span>
          </div>
          <button 
            onClick={onClose}
            className="px-8 py-2.5 border-2 border-slate-900 text-slate-900 font-black text-xs uppercase tracking-widest hover:bg-slate-900 hover:text-white transition-all rounded-none"
          >
            CLOSE
          </button>
        </div>
      </motion.div>
    </div>
  );
};


const FindDoctors = () => {

  const location = useLocation();
  const navigate = useNavigate();
  const { seoSlug } = useParams();
  const queryParams = new URLSearchParams(location.search);
  
  const initialQuery = queryParams.get("query") || (seoSlug ? slugToSearchQuery(seoSlug) : "");
  const initialSpeciality = queryParams.get("speciality") || "";
  const initialLocation = queryParams.get("location") || "";
  const effectiveUrlQuery = initialQuery || initialSpeciality;

  const [searchQuery, setSearchQuery] = useState(effectiveUrlQuery);
  const [city, setCity] = useState(initialLocation);

  const [doctors, setDoctors] = useState([]);
  const [filteredDoctors, setFilteredDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Filter States
  const [filters, setFilters] = useState({
    gender: "Any",
    stories: "Any",
    experience: "Any",
    sortBy: "Relevance"
  });

  const [activeDropdown, setActiveDropdown] = useState(null);
  const [expandedDoctorId, setExpandedDoctorId] = useState(null);
  const [expandedContactId, setExpandedContactId] = useState(null);

  // Keyword Search Autocomplete States
  const [keywordSuggestions, setKeywordSuggestions] = useState([]);
  const [showKeywordDropdown, setShowKeywordDropdown] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);

  // Location Autocomplete States
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [showLocationDropdown, setShowLocationDropdown] = useState(false);
  const [isFetchingLocations, setIsFetchingLocations] = useState(false);

  // Patient Stories State
  const [isStoriesModalOpen, setIsStoriesModalOpen] = useState(false);
  const [selectedDoctorForStories, setSelectedDoctorForStories] = useState(null);

  // Keep search input and city synced when URL params or SEO slug change
  useEffect(() => {
    setSearchQuery(effectiveUrlQuery);
    setCity(initialLocation);
  }, [effectiveUrlQuery, initialLocation]);

  useEffect(() => {
    const hasSearchQuery = Boolean(effectiveUrlQuery);
    const shouldDetectNearMe = isNearMeQuery(effectiveUrlQuery);

    if (!initialLocation && (hasSearchQuery || shouldDetectNearMe) && "geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const { latitude, longitude } = position.coords;
            const response = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`
            );
            const data = await response.json();
            const detectedCity = data.address.city || data.address.town || data.address.village || data.address.state || "";
            if (detectedCity) {
              setCity(detectedCity);
              const params = new URLSearchParams(location.search);
              params.set("location", detectedCity);
              navigate(`${location.pathname}?${params.toString()}`, { replace: true });
            }
          } catch (error) {
            console.error("Error fetching location:", error);
          }
        }
      );
    }
    fetchDoctors();
  }, [location.pathname, location.search]);

  // Keyword suggestions (1,500+ local keyword bank + live DB suggestions)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    const localMatches = getLocalKeywordSuggestions(trimmed, city, 10);
    setKeywordSuggestions(localMatches);
    setHighlightedIdx(-1);

    if (trimmed.length < 2) return;

    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/doctors/public/suggestions?q=${encodeURIComponent(trimmed)}`);
        const merged = Array.from(new Set([...localMatches, ...(res.data || [])])).slice(0, 12);
        setKeywordSuggestions(merged);
      } catch (err) {
        console.error("Error fetching keyword suggestions:", err);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, city]);

  // Dynamic SEO title, meta tags, canonical link & JSON-LD structured data
  useEffect(() => {
    const { title, description, keywords, canonicalUrl, schema } = buildFindDoctorsSeo(
      effectiveUrlQuery,
      initialLocation,
      filteredDoctors
    );

    document.title = title;

    const upsertMeta = (selector, attrName, attrValue, content) => {
      let tag = document.head.querySelector(selector);
      if (!tag) {
        tag = document.createElement("meta");
        tag.setAttribute(attrName, attrValue);
        document.head.appendChild(tag);
      }
      tag.setAttribute("content", content);
    };

    upsertMeta('meta[name="description"]', "name", "description", description);
    upsertMeta('meta[name="keywords"]', "name", "keywords", keywords);
    upsertMeta('meta[property="og:title"]', "property", "og:title", title);
    upsertMeta('meta[property="og:description"]', "property", "og:description", description);
    upsertMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);

    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", canonicalUrl);

    let jsonLd = document.getElementById("find-doctors-jsonld");
    if (!jsonLd) {
      jsonLd = document.createElement("script");
      jsonLd.id = "find-doctors-jsonld";
      jsonLd.type = "application/ld+json";
      document.head.appendChild(jsonLd);
    }
    jsonLd.textContent = JSON.stringify(schema);

    return () => {
      const scriptEl = document.getElementById("find-doctors-jsonld");
      if (scriptEl) scriptEl.remove();
    };
  }, [effectiveUrlQuery, initialLocation, filteredDoctors]);

  // Handle Location Autocomplete
  useEffect(() => {
    if (!city || city.length < 3) {
      setLocationSuggestions([]);
      setShowLocationDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsFetchingLocations(true);
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${city}&format=json&addressdetails=1&limit=5&countrycodes=in`
        );
        const data = await response.json();
        const suggestions = data.map(item => ({
          display: item.display_name,
          city: item.address.city || item.address.town || item.address.village || item.address.state || ""
        })).filter(s => s.city);
        
        setLocationSuggestions(suggestions);
        setShowLocationDropdown(true);
      } catch (error) {
        console.error("Error fetching location suggestions:", error);
      } finally {
        setIsFetchingLocations(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [city]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (activeDropdown && !e.target.closest('.filter-container')) {
        setActiveDropdown(null);
      }
      if (showLocationDropdown && !e.target.closest('.location-container')) {
        setShowLocationDropdown(false);
      }
      if (showKeywordDropdown && !e.target.closest('.keyword-search-container')) {
        setShowKeywordDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeDropdown, showLocationDropdown, showKeywordDropdown]);

  const fetchDoctors = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/doctors/public/search`, {
        params: {
          query: initialQuery || "",
          speciality: initialSpeciality || "Any",
          city: initialLocation || "Any"
        }
      });

      setDoctors(res.data);
      setFilteredDoctors(res.data);
    } catch (err) {
      console.error("Error fetching doctors:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let result = [...doctors];

    // Apply Gender Filter
    if (filters.gender !== "Any") {
      result = result.filter(d => d.gender === filters.gender);
    }

    // Apply Experience Filter
    if (filters.experience !== "Any") {
      const minExp = parseInt(filters.experience);
      result = result.filter(d => (d.experience || 0) >= minExp);
    }

    // Sort Result
    if (filters.sortBy === "Fee: Low to High") {
        result.sort((a, b) => (a.fee || 0) - (b.fee || 0));
    } else if (filters.sortBy === "Fee: High to Low") {
        result.sort((a, b) => (b.fee || 0) - (a.fee || 0));
    } else if (filters.sortBy === "Experience") {
        result.sort((a, b) => (b.experience || 0) - (a.experience || 0));
    }

    setFilteredDoctors(result);
  }, [filters, doctors]);

  const handleSearch = (overrideQuery) => {
    const chosen = (typeof overrideQuery === "string" ? overrideQuery : searchQuery).trim();
    if (typeof overrideQuery === "string") {
      setSearchQuery(overrideQuery);
    }
    setShowKeywordDropdown(false);

    const params = new URLSearchParams();
    if (city) params.append("location", city);

    const slug = chosen ? searchQueryToSlug(chosen) : "";
    const qs = params.toString();
    navigate(slug ? `/find-doctors/${slug}${qs ? `?${qs}` : ""}` : `/find-doctors${qs ? `?${qs}` : ""}`);
  };


  const FilterDropdown = ({ label, options, field }) => {
    const isOpen = activeDropdown === label;
    return (
        <div className="relative">
            <button 
                onClick={() => setActiveDropdown(isOpen ? null : label)}
                className={`flex items-center gap-2 px-4 py-1.5 border rounded text-xs font-bold transition-all shadow-sm ${
                    isOpen || filters[field] !== "Any" && filters[field] !== "Relevance" 
                    ? "bg-white text-[#28328c] border-white" 
                    : "border-white/20 text-white hover:bg-white/10"
                }`}
            >
                {filters[field] !== "Any" && filters[field] !== "Relevance" ? `${label}: ${filters[field]}` : label} 
                <ChevronDown size={14} className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            
            {isOpen && (
                <div className="absolute top-full left-0 mt-2 w-48 bg-white rounded-lg shadow-xl border border-slate-100 py-2 z-[100] animate-in fade-in slide-in-from-top-2 duration-200">
                    {options.map(opt => (
                        <button
                            key={opt}
                            onClick={() => {
                                setFilters(prev => ({ ...prev, [field]: opt }));
                                setActiveDropdown(null);
                            }}
                            className={`w-full text-left px-4 py-2.5 text-xs font-bold hover:bg-slate-50 transition-colors ${
                                filters[field] === opt ? "text-blue-600 bg-blue-50/50" : "text-slate-600"
                            }`}
                        >
                            {opt}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
  };

  return (
    <div className="min-h-screen bg-white font-sans text-[#414146] overflow-x-hidden">
      <PublicHeader />
      
      {/* 1. White Search Row */}
      <div className="bg-white border-b border-slate-200 pt-32 relative">
        {/* Subtle top separator border */}
        <div className="absolute top-24 left-0 right-0 h-px bg-slate-200/50"></div>
        
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col md:flex-row gap-0 items-center">
            <div className="flex-1 w-full flex items-center px-4 py-2 border-r border-slate-200 relative location-container">
                <MapPin size={16} className="text-slate-400 mr-2" />
                <input 
                    type="text" 
                    className="w-full bg-transparent outline-none text-slate-700 font-medium placeholder:text-slate-400"
                    placeholder="Location"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setShowLocationDropdown(true);
                    }}
                    onFocus={() => city && city.length >= 3 && setShowLocationDropdown(true)}
                />
                
                {/* Location Suggestions Dropdown */}
                {showLocationDropdown && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-lg shadow-xl border border-slate-100 py-2 z-[110] animate-in fade-in slide-in-from-top-2 duration-200 max-h-80 overflow-y-auto">
                    {/* Detect Location Option */}
                    <button
                      onClick={() => {
                        // Trigger the existing auto-detect logic
                        if ("geolocation" in navigator) {
                          navigator.geolocation.getCurrentPosition(async (position) => {
                            const { latitude, longitude } = position.coords;
                            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10`);
                            const data = await res.json();
                            const detected = data.address.city || data.address.town || data.address.village || data.address.state || "";
                            if (detected) {
                              setCity(detected);
                              const params = new URLSearchParams(location.search);
                              params.set("location", detected);
                              navigate(`${location.pathname}?${params.toString()}`);
                            }
                          });
                        }
                        setShowLocationDropdown(false);
                      }}
                      className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-slate-50 border-b border-slate-50 transition-colors group"
                    >
                      <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 group-hover:bg-blue-100 transition-colors">
                        <MapPin size={14} fill="currentColor" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-blue-600">Detect my location</span>
                        <span className="text-[10px] text-slate-400 font-medium">Using GPS</span>
                      </div>
                    </button>

                    {isFetchingLocations ? (
                      <>
                         <Skeleton className="w-16 h-3 rounded bg-slate-100" />
                         <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Searching...</span>
                      </>
                    ) : locationSuggestions.length > 0 ? (
                      locationSuggestions.map((suggestion, idx) => (
                        <button
                          key={idx}
                          onClick={() => {
                            setCity(suggestion.city);
                            setShowLocationDropdown(false);
                            const params = new URLSearchParams(location.search);
                            params.set("location", suggestion.city);
                            navigate(`${location.pathname}?${params.toString()}`);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex flex-col gap-0.5"
                        >
                          <span className="text-sm font-bold text-slate-700">{suggestion.city}</span>
                          <span className="text-[10px] text-slate-400 font-medium truncate">{suggestion.display}</span>
                        </button>
                      ))
                    ) : city && city.length >= 3 ? (
                      <div className="px-4 py-6 text-center">
                        <span className="text-xs font-bold text-slate-400">No matching locations found</span>
                      </div>
                    ) : null}
                  </div>
                )}
            </div>
            <div className="flex-[2] w-full flex items-center px-4 py-2 relative keyword-search-container">
                <Search size={16} className="text-slate-400 mr-2 shrink-0" />
                <input 
                    type="text" 
                    className="w-full bg-transparent outline-none text-slate-700 font-medium placeholder:text-slate-400"
                    placeholder="Search doctors, specialists (e.g. Best Dentist near me), clinics..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setShowKeywordDropdown(true);
                    }}
                    onFocus={() => setShowKeywordDropdown(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setShowKeywordDropdown(true);
                        setHighlightedIdx(prev => (prev + 1) % Math.max(keywordSuggestions.length, 1));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setHighlightedIdx(prev => (prev <= 0 ? keywordSuggestions.length - 1 : prev - 1));
                      } else if (e.key === 'Enter') {
                        if (showKeywordDropdown && highlightedIdx >= 0 && keywordSuggestions[highlightedIdx]) {
                          handleSearch(keywordSuggestions[highlightedIdx]);
                        } else {
                          handleSearch();
                        }
                      } else if (e.key === 'Escape') {
                        setShowKeywordDropdown(false);
                      }
                    }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setShowKeywordDropdown(true);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 transition-colors shrink-0 mr-1"
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSearch()}
                  className="ml-1 px-4 py-1.5 bg-[#14bef0] hover:bg-[#10a8d6] text-white text-xs font-bold rounded-lg transition-colors shrink-0"
                >
                  Search
                </button>

                {/* Keyword & Doctor Autocomplete Dropdown */}
                {showKeywordDropdown && keywordSuggestions.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl shadow-2xl border border-slate-100 py-2 z-[120] max-h-80 overflow-y-auto">
                    <div className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">
                      {searchQuery.trim() ? "Matching Searches & Specialists" : "Popular Searches"}
                    </div>
                    {keywordSuggestions.map((kw, idx) => (
                      <button
                        key={`${kw}-${idx}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSearch(kw);
                        }}
                        className={`w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-3 transition-colors border-b border-slate-50 last:border-0 ${
                          highlightedIdx === idx
                            ? "bg-blue-50 text-[#28328c]"
                            : "text-slate-700 hover:bg-slate-50 hover:text-[#28328c]"
                        }`}
                      >
                        <Search size={14} className="text-slate-400 shrink-0" />
                        <span>{kw}</span>
                      </button>
                    ))}
                  </div>
                )}
            </div>

        </div>
      </div>

      {/* 2. Dark Blue Filter Bar */}
      <div className="bg-[#28328c] py-2 relative filter-container">
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center gap-2">
            <FilterDropdown 
                label="Gender" 
                field="gender" 
                options={["Any", "Male", "Female"]} 
            />
            <FilterDropdown 
                label="Experience" 
                field="experience" 
                options={["Any", "5+ Years", "10+ Years", "15+ Years"]} 
            />
            <FilterDropdown 
                label="Patient Stories" 
                field="stories" 
                options={["Any", "1+ Story", "5+ Stories", "10+ Stories"]} 
            />
            
            <button className="flex items-center gap-2 px-4 py-1.5 border border-white/20 rounded text-xs font-bold text-white hover:bg-white/10 transition-all">
                All Filters <ChevronDown size={14} />
            </button>

            <div className="ml-auto flex items-center gap-3">
                <span className="text-white/60 text-xs font-bold uppercase tracking-wider">Sort By</span>
                <FilterDropdown 
                    label="Relevance" 
                    field="sortBy" 
                    options={["Relevance", "Experience", "Fee: Low to High", "Fee: High to Low"]} 
                />
            </div>
        </div>
      </div>

      {/* 3. Main Content Container */}
      <div className="max-w-7xl mx-auto px-4 py-6 flex flex-col lg:flex-row gap-6">
        
        {/* Left Side: Results */}
        <div className="flex-1 min-w-0">
          <div className="mb-8 border-b border-slate-100 pb-4">
            <h1 className="text-xl font-bold text-slate-900 mb-2">
              {loading
                ? "Searching..."
                : `${effectiveUrlQuery ? `${effectiveUrlQuery} — ` : ""}${filteredDoctors.length} doctors available in ${initialLocation || "your location"}`}
              {filters.gender !== "Any" && <span className="text-[#14bef0] ml-2">({filters.gender})</span>}
            </h1>
            <div className="flex items-center text-sm text-slate-500 font-medium">
              <CheckCircle size={16} className="text-slate-400 mr-2" />
              Book appointments with minimum wait-time & verified doctor details
            </div>
          </div>

          <div className="space-y-8">
            {loading ? (
              <div className="space-y-10">
                {[1, 2, 3].map(i => (
                  <DoctorCardSkeleton key={i} />
                ))}
              </div>
            ) : filteredDoctors.length === 0 ? (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-center py-24 bg-white rounded-[2rem] border border-slate-100 shadow-xl shadow-slate-200/20 px-10 relative overflow-hidden"
              >
                 {/* Decorative background element */}
                 <div className="absolute -top-12 -right-12 w-48 h-48 bg-blue-50/50 rounded-full blur-3xl"></div>
                 <div className="absolute -bottom-12 -left-12 w-48 h-48 bg-indigo-50/50 rounded-full blur-3xl"></div>

                 <div className="relative z-10 flex flex-col items-center">
                    <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mb-8 border border-slate-100 shadow-inner">
                       <Search size={32} className="text-slate-300" strokeWidth={1.5} />
                    </div>
                    
                    <h2 className="text-3xl font-black text-slate-900 tracking-tight mb-4">0 doctors available</h2>
                    
                    <div className="w-16 h-1 bg-blue-500 rounded-full mb-8"></div>

                    <p className="text-lg text-slate-500 max-w-lg mx-auto font-medium leading-relaxed mb-10">
                      Currently, we are expanding our network. Doctors will be available in your area soon. 
                      <span className="block mt-2 text-slate-400 text-base">Meanwhile, you can explore other locations or contact nearby clinics.</span>
                    </p>

                    <button 
                      onClick={() => setFilters({ gender: "Any", stories: "Any", experience: "Any", sortBy: "Relevance" })}
                      className="px-10 py-4 bg-[#28328c] text-white font-black text-sm uppercase tracking-[0.2em] rounded-xl hover:bg-[#1e266d] transition-all shadow-lg shadow-blue-900/20 active:scale-95 flex items-center gap-3"
                    >
                      <Filter size={16} />
                      Clear all filters
                    </button>
                 </div>
              </motion.div>
            ) : (
              filteredDoctors.map((doctor) => {
                const doctorSlug = doctor.name ? doctor.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '') : doctor._id;
                return (
                  <div key={doctor._id} className="group/card animate-in fade-in slide-in-from-bottom-4 duration-500">
                    <div className={`flex flex-col md:flex-row gap-4 border-b border-slate-100 last:border-0 ${
                      (expandedDoctorId === doctor._id || expandedContactId === doctor._id) ? "pb-4" : "pb-6"
                    }`}>


                    {/* Doctor Image & Badge */}
                    <Link to={`/doctor/${doctorSlug}`} className="relative shrink-0 flex flex-col items-center">
                      <div className="w-28 h-28 rounded-full overflow-hidden border-4 border-slate-50 shadow-sm relative group">
                        <img 
                          src={getDoctorPhoto(doctor)} 
                          alt={doctor.name} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-blue-500/10 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                      </div>
                    </Link>

                    {/* Doctor Info */}
                    <div className="flex-1">
                      <h2 className="text-[#14bef0] text-lg font-bold hover:underline cursor-pointer transition-all">
                        <Link to={`/doctor/${doctorSlug}`}>
                          {doctor.name}
                        </Link>
                      </h2>
                    <p className="text-slate-500 font-medium text-sm mt-0.5">{doctor.specialization}</p>
                    <p className="text-slate-400 text-xs mt-0.5">{doctor.experience || 10} years experience overall</p>
                    
                    <div className="mt-2 text-sm font-bold text-slate-800">
                      <div className="flex items-center gap-1.5 text-xs text-slate-600">
                        <MapPin size={13} className="text-slate-400 shrink-0" />
                        <span>{doctor.address || doctor.clinicName}</span>
                        {doctor.address && doctor.clinicName && <span className="text-slate-300 font-normal">•</span>}
                        {doctor.address && doctor.clinicName && <span className="font-semibold text-slate-700">{doctor.clinicName}</span>}
                      </div>
                      <div className="text-slate-500 font-medium mt-1 text-xs">₹{doctor.fee || 500} Consultation fee at clinic</div>
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                       <div className="flex items-center gap-1.5 px-2 py-1 bg-green-600 text-white rounded text-xs font-bold uppercase tracking-tighter">
                          <ThumbsUp size={12} fill="white" /> {doctor.likesPercentage || 89}%
                       </div>
                       <div 
                        onClick={() => {
                          setSelectedDoctorForStories(doctor);
                          setIsStoriesModalOpen(true);
                        }}
                        className="text-slate-600 text-sm font-bold border-b border-dotted border-slate-400 cursor-pointer hover:text-slate-900"
                       >
                          {doctor.totalStories || 0} Patient Stories
                       </div>
                    </div>
                    {/* Claim Profile Callout for Unclaimed Doctors */}
                    {(!doctor.organizationId || doctor.isSuperAdminCreated) && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <span className="text-slate-400 font-medium text-[11px]">Are you Dr. {doctor.name}?</span>
                        <Link
                          to={`/register-organization?claimedDoctorId=${doctor._id}&phone=${encodeURIComponent(doctor.phone || '')}&name=${encodeURIComponent(doctor.name || '')}&clinicName=${encodeURIComponent(doctor.clinicName || '')}&city=${encodeURIComponent(doctor.addressInfo?.city || doctor.city || '')}`}
                          className="text-indigo-600 hover:text-indigo-800 font-bold text-[11px] flex items-center gap-1 hover:underline"
                        >
                          <Shield size={12} className="text-indigo-600" /> Claim Profile & Start Free Trial
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Booking Area Right */}
                  <div className="md:w-44 shrink-0 flex flex-col items-end md:items-start justify-end gap-2 text-right md:text-left">
                     {(!doctor.hideBookAppointment && !doctor.isSuperAdminCreated) && (
                       <div className="flex items-center gap-2 text-green-600 text-xs font-bold mb-1">
                          <Calendar size={14} className="fill-green-600/10" />
                          Available Today
                       </div>
                     )}
                     {(!doctor.hideBookAppointment && !doctor.isSuperAdminCreated) ? (
                       <button 
                        onClick={() => {
                          setExpandedDoctorId(expandedDoctorId === doctor._id ? null : doctor._id);
                          setExpandedContactId(null);
                        }}
                        className={`w-full py-2.5 font-bold rounded text-sm transition-all shadow-md active:scale-95 ${
                          expandedDoctorId === doctor._id 
                          ? "bg-slate-100 text-slate-600 border border-slate-200" 
                          : "bg-[#14bef0] text-white hover:bg-[#079cc7]"
                        }`}
                       >
                          {expandedDoctorId === doctor._id ? "Close Slots" : "Book Clinic Visit"}
                          <div className="text-[10px] font-normal opacity-80 -mt-0.5">No Booking Fee</div>
                       </button>
                     ) : null}
                     <button 
                      onClick={() => {
                        setExpandedContactId(expandedContactId === doctor._id ? null : doctor._id);
                        setExpandedDoctorId(null);
                      }}
                      className={`w-full py-2.5 border font-bold rounded text-sm transition-all flex items-center justify-center gap-2 ${
                        (doctor.hideBookAppointment || doctor.isSuperAdminCreated)
                          ? "bg-[#14bef0] text-white hover:bg-[#079cc7] border-[#14bef0] shadow-md"
                          : expandedContactId === doctor._id
                            ? "bg-slate-100 text-slate-600 border-slate-200"
                            : "border-[#14bef0] text-[#14bef0] hover:bg-blue-50"
                      }`}
                     >
                        <Phone size={14} />
                        {expandedContactId === doctor._id ? "Close Contact" : "Contact Clinic"}
                     </button>
                  </div>
                </div>

                {/* Expanded Slot Selector */}
                {(!doctor.hideBookAppointment && !doctor.isSuperAdminCreated) && (
                  <motion.div
                    initial={false}
                    animate={{ height: expandedDoctorId === doctor._id ? "auto" : 0, opacity: expandedDoctorId === doctor._id ? 1 : 0 }}
                    className="overflow-hidden"
                  >
                    <SlotSelector 
                      doctorId={doctor._id} 
                      onSelect={(date, slot) => {
                        navigate(`/booking/checkout/${doctor._id}?date=${date}&slot=${slot}`);
                      }} 
                    />
                  </motion.div>
                )}

                {/* Expanded Contact Clinic */}
                <motion.div
                  initial={false}
                  animate={{ height: expandedContactId === doctor._id ? "auto" : 0, opacity: expandedContactId === doctor._id ? 1 : 0 }}
                  className="overflow-hidden"
                >
                  <ContactClinic phone={doctor.phone} clinicName={doctor.clinicName} address={doctor.address} />
                </motion.div>
              </div>
            );
          })
        )}
        </div>
      </div>

        {/* Right Side: Sidebar */}
        <aside className="w-full lg:w-64 shrink-0 space-y-6">
            {/* 1. Safety Section */}
            <div>
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Safety of your data</h3>
                <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-100">
                    <Shield className="text-blue-600 shrink-0" size={24} />
                    <p className="text-xs font-medium text-slate-600 leading-tight">Your data privacy is our top priority. All our clinics are COVID-19 safe.</p>
                </div>
            </div>



            {/* 4. Stats Card */}
            <div className="relative bg-white p-6 rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="absolute top-0 right-0 w-20 h-20 bg-blue-50 rounded-bl-[100px] -mr-8 -mt-8"></div>
                <div className="flex items-center gap-3 mb-6 relative">
                    <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                        <Star size={16} className="text-blue-600 fill-blue-600" />
                    </div>
                    <div>
                        <h4 className="font-black text-slate-900 text-sm">Oviaan</h4>
                        <p className="text-[10px] font-bold text-slate-500">India's #1 healthcare platform</p>
                    </div>
                </div>
                <ul className="space-y-3 relative">
                    {[
                        { label: '2 lakh+ Doctors', val: '' },
                        { label: '50 lakh+ Users', val: '' },
                        { label: '30 lakh+ Appointments monthly', val: '' }
                    ].map(item => (
                        <li key={item.label} className="text-xs font-bold text-slate-600 flex items-center">
                           <div className="w-1 h-1 bg-slate-300 rounded-full mr-2"></div>
                           {item.label}
                        </li>
                    ))}
                </ul>
            </div>
        </aside>

      </div>

      {/* SEO & Ranking Section */}
      <section className="bg-slate-50/50 border-t border-slate-100 py-20 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-16">
          
          {/* Real Content Section */}
          <div className="lg:col-span-2 space-y-10">
            <div>
              <h2 className="text-3xl font-black text-slate-900 mb-6 tracking-tight">Book Appointments with Verified Doctors</h2>
              <div className="space-y-4 text-slate-600 font-medium leading-relaxed">
                <p>
                  Oviaan helps you find and book appointments with trusted doctors and clinics near you. 
                  Search by location, specialization, experience and availability.
                </p>
                <p>
                  Whether you need a general physician, dentist, or specialist, 
                  you can easily find the right doctor and schedule your visit online.
                </p>
              </div>
            </div>

            {/* Keywords Section */}
            <div>
              <h2 className="text-xl font-black text-slate-900 mb-6 tracking-tight">Popular Specialities</h2>
              <ul className="flex flex-wrap gap-3">
                {[
                  "General Physician", "Dentist", "Cardiologist", 
                  "Dermatologist", "Gynecologist", "Pediatrician", 
                  "Orthopedist", "Neurologist", "Ophthalmologist"
                ].map((spec) => (
                  <li key={spec}>
                    <Link 
                      to={`/find-doctors?speciality=${spec}`}
                      className="px-4 py-2 bg-white border border-slate-200 rounded-full text-sm font-bold text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-all shadow-sm"
                    >
                      {spec}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Internal Links for Ranking */}
            <div className="pt-6 border-t border-slate-200">
               <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4">Quick Navigation</h3>
               <div className="flex flex-wrap gap-6">
                  <Link to="/" className="text-sm font-bold text-blue-600 hover:underline">Home</Link>
                  <Link to="/features/scheduling" className="text-sm font-bold text-blue-600 hover:underline">Appointment Scheduling</Link>
                  <Link to="/features/billing" className="text-sm font-bold text-blue-600 hover:underline">Billing System</Link>
                  <Link to="/privacy-policy" className="text-sm font-bold text-blue-600 hover:underline">Privacy Policy</Link>
               </div>
            </div>
          </div>

          {/* FAQ Section */}
          <div className="bg-white p-8 border border-slate-200 shadow-sm rounded-2xl h-fit">
            <h2 className="text-xl font-black text-slate-900 mb-8 tracking-tight flex items-center gap-2">
              <Sparkles className="text-blue-500" size={20} />
              Frequently Asked Questions
            </h2>
            <div className="space-y-8">
              <div>
                <h3 className="text-sm font-black text-slate-800 mb-2">How to find doctors near me?</h3>
                <p className="text-sm text-slate-500 font-medium leading-relaxed">You can search by location and specialization on Oviaan to find the best healthcare providers in your vicinity.</p>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-800 mb-2">Can I book appointments online?</h3>
                <p className="text-sm text-slate-500 font-medium leading-relaxed">Yes, Oviaan allows you to instantly book and manage appointments with clinics and doctors directly through our platform.</p>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-800 mb-2">Are the doctor details verified?</h3>
                <p className="text-sm text-slate-500 font-medium leading-relaxed">Absolutely. Every doctor and clinic profile on Oviaan undergoes a verification process to ensure transparency and trust.</p>
              </div>
            </div>
          </div>

        </div>
      </section>

      <PublicFooter />

      {/* Patient Stories Modal */}
      <PatientStoriesModal 
        doctor={selectedDoctorForStories}
        isOpen={isStoriesModalOpen}
        onClose={() => {
          setIsStoriesModalOpen(false);
          setSelectedDoctorForStories(null);
        }}
      />
    </div>
  );
};

const VerifiedIcon = ({ size, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

export default FindDoctors;
