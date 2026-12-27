import React, { useState, useEffect } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import api from "../services/api";
import {
  Mail,
  Phone,
  Lock,
  Shield,
  ChevronRight,
  ArrowLeft,
  Eye,
  EyeOff,
  CheckCircle,
  Stethoscope,
  Headset,
  MessageSquare,
} from "lucide-react";
import "./Login.css";
import heroImage from "../assets/img/login-hero.png";

const ROLES = [
  { id: "admin", label: "Doctor", icon: <Stethoscope size={22} /> },
  { id: "staff", label: "Receptionist", icon: <Headset size={22} /> },
];

const ForgotPassword = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const params = new URLSearchParams(location.search);
  const urlRole = params.get("role");
  const initialRole = urlRole === "staff" || urlRole === "admin" ? urlRole : "admin";

  const [role, setRole] = useState(initialRole);
  const [step, setStep] = useState("request"); // 'request' | 'verify' | 'reset' | 'done'
  const [identifier, setIdentifier] = useState(() => localStorage.getItem("rememberedIdentifier") || "");
  const [channel, setChannel] = useState("auto"); // 'auto' | 'whatsapp' | 'email'
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (resendTimer <= 0) return undefined;
    const timerId = setTimeout(() => setResendTimer((prev) => prev - 1), 1000);
    return () => clearTimeout(timerId);
  }, [resendTimer]);

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed) {
      setErrorMessage("Please enter your registered Email ID or 10-digit Mobile number.");
      return;
    }

    setErrorMessage("");
    setStatusMessage("");
    setIsLoading(true);
    try {
      const response = await api.post("/auth/forgot-password/send-otp", {
        identifier: trimmed,
        role,
        channel,
      });
      setStatusMessage(
        response.data?.message || "If an account exists, a password reset OTP has been sent."
      );
      setStep("verify");
      setResendTimer(30);
    } catch (error) {
      setErrorMessage(
        error.response?.data?.message || "Failed to send OTP. Please check your details and try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const cleanedOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setErrorMessage("Please enter the 6-digit OTP.");
      return;
    }

    setErrorMessage("");
    setIsLoading(true);
    try {
      const response = await api.post("/auth/forgot-password/verify-otp", {
        identifier: identifier.trim(),
        otp: cleanedOtp,
        role,
      });
      if (response.data?.resetToken) {
        setResetToken(response.data.resetToken);
        setStatusMessage("OTP verified! Please enter your new password below.");
        setStep("reset");
      } else {
        setErrorMessage("Unable to verify OTP. Please try again.");
      }
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "Invalid or expired OTP.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    const trimmedPass = newPassword.trim();
    if (trimmedPass.length < 6) {
      setErrorMessage("Password must be at least 6 characters long.");
      return;
    }
    if (trimmedPass !== confirmPassword.trim()) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    setErrorMessage("");
    setIsLoading(true);
    try {
      const response = await api.post("/auth/forgot-password/reset-password", {
        resetToken,
        newPassword: trimmedPass,
      });
      setStatusMessage(response.data?.message || "Password reset successfully!");
      setStep("done");
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "Failed to reset password. Please retry.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-page-container">
      <Link to="/" className="signup-brand">
        <img src="/logo.png" alt="Oviaan" className="brand-logo" />
        <span className="brand-name">Oviaan</span>
      </Link>

      <section className="login-hero hidden lg:flex">
        <div className="hero-image-wrapper">
          <img src={heroImage} alt="Modern Healthcare" className="hero-image" />
        </div>
        <div className="hero-content">
          <h1 className="hero-title">Recover Account Access Securely</h1>
          <p className="hero-subtitle">
            Verify your identity with a quick 6-digit OTP via WhatsApp or your registered Email
            address to set a fresh password and protect all active clinic sessions.
          </p>
          <div className="hero-stats">
            <div className="stat-card">
              <div className="mb-2">
                <MessageSquare className="text-emerald-300" />
              </div>
              <span className="stat-value">WhatsApp</span>
              <span className="stat-label">Instant 6-Digit OTP</span>
            </div>
            <div className="stat-card">
              <div className="mb-2">
                <Mail className="text-blue-300" />
              </div>
              <span className="stat-value">Email</span>
              <span className="stat-label">Automatic Fallback</span>
            </div>
          </div>
        </div>
      </section>

      <section className="login-form-section">
        <div className="login-card">
          <div className="mb-4">
            <Link
              to={`/login?role=${encodeURIComponent(role)}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700"
            >
              <ArrowLeft size={16} /> Back to Sign In
            </Link>
          </div>

          <div className="form-header">
            <h2 className="form-title">
              {step === "request" && "Forgot Password"}
              {step === "verify" && "Verify OTP"}
              {step === "reset" && "Create New Password"}
              {step === "done" && "Password Updated"}
            </h2>
            <p className="form-subtitle">
              {step === "request" && "Enter your registered email or mobile number to receive a reset OTP."}
              {step === "verify" && "Enter the 6-digit code sent to your WhatsApp or registered Email."}
              {step === "reset" && "Choose a strong password (minimum 6 characters)."}
              {step === "done" && "Your password has been updated and old sessions have been signed out."}
            </p>
          </div>

          {step === "request" && (
            <>
              <div className="role-selector">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setRole(r.id);
                      setErrorMessage("");
                    }}
                    className={`role-btn ${role === r.id ? "active" : ""}`}
                  >
                    <span className="role-icon">{r.icon}</span>
                    <span className="role-label">{r.label}</span>
                  </button>
                ))}
              </div>

              <form onSubmit={handleSendOtp}>
                <div className="input-group">
                  <label htmlFor="forgot-identifier" className="input-label">
                    Email or Mobile Number
                  </label>
                  <div className="input-wrapper">
                    <div className="input-icon">
                      {identifier.includes("@") ? <Mail size={20} /> : <Phone size={20} />}
                    </div>
                    <input
                      id="forgot-identifier"
                      name="username"
                      type="text"
                      autoComplete="username"
                      placeholder="Registered email or 10-digit mobile"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="login-input"
                      required
                    />
                  </div>
                </div>

                <div className="mb-5">
                  <label className="input-label">Preferred OTP Delivery</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "auto", label: "Auto" },
                      { id: "whatsapp", label: "WhatsApp" },
                      { id: "email", label: "Email" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setChannel(opt.id)}
                        className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                          channel === opt.id
                            ? "bg-blue-50 text-blue-700 border-blue-500"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {errorMessage && <div className="error-message">{errorMessage}</div>}

                <button type="submit" disabled={isLoading} className="login-submit-btn group">
                  {isLoading ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      Send Reset OTP
                      <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
                    </>
                  )}
                </button>
              </form>
            </>
          )}

          {step === "verify" && (
            <form onSubmit={handleVerifyOtp}>
              {statusMessage && (
                <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                  {statusMessage}
                </div>
              )}

              <div className="input-group">
                <div className="flex justify-between items-center mb-2">
                  <label htmlFor="forgot-otp" className="input-label m-0">
                    6-Digit OTP
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setStep("request");
                      setOtp("");
                      setErrorMessage("");
                    }}
                    className="forgot-password text-xs"
                  >
                    Change Email / Mobile
                  </button>
                </div>
                <div className="input-wrapper">
                  <div className="input-icon">
                    <Shield size={20} />
                  </div>
                  <input
                    id="forgot-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Enter 6-digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    className="login-input text-center tracking-[0.4em] font-bold"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end mb-4">
                <button
                  type="button"
                  disabled={resendTimer > 0 || isLoading}
                  onClick={() => handleSendOtp()}
                  className="text-xs font-semibold text-blue-600 hover:underline disabled:text-slate-400 disabled:no-underline"
                >
                  {resendTimer > 0 ? `Resend OTP in ${resendTimer}s` : "Resend OTP"}
                </button>
              </div>

              {errorMessage && <div className="error-message">{errorMessage}</div>}

              <button type="submit" disabled={isLoading} className="login-submit-btn group">
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    Verify OTP
                    <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </button>
            </form>
          )}

          {step === "reset" && (
            <form onSubmit={handleResetPassword}>
              {statusMessage && (
                <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                  {statusMessage}
                </div>
              )}

              <div className="input-group">
                <label htmlFor="reset-new-password" className="input-label">
                  New Password
                </label>
                <div className="input-wrapper">
                  <div className="input-icon">
                    <Lock size={20} />
                  </div>
                  <input
                    id="reset-new-password"
                    name="newPassword"
                    type={showNewPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Minimum 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="login-input"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    className="password-toggle"
                  >
                    {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="input-group">
                <label htmlFor="reset-confirm-password" className="input-label">
                  Confirm New Password
                </label>
                <div className="input-wrapper">
                  <div className="input-icon">
                    <Lock size={20} />
                  </div>
                  <input
                    id="reset-confirm-password"
                    name="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="login-input"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="password-toggle"
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {errorMessage && <div className="error-message">{errorMessage}</div>}

              <button type="submit" disabled={isLoading} className="login-submit-btn group">
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    Save New Password
                    <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </button>
            </form>
          )}

          {step === "done" && (
            <div className="text-center py-4 space-y-4">
              <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <CheckCircle size={30} />
              </div>
              <p className="text-sm text-slate-700 font-medium">{statusMessage}</p>
              <button
                type="button"
                onClick={() => navigate(`/login?role=${encodeURIComponent(role)}`)}
                className="login-submit-btn"
              >
                Go to Sign In
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default ForgotPassword;
