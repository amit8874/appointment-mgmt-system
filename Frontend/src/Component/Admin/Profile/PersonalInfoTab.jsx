import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  Mail,
  Phone,
  ShieldCheck,
  PaintRoller,
  X,
  Check,
  Pipette,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../../context/AuthContext';
import { useAppTheme } from '../../../context/ThemeContext';
import {
  THEME_PRESETS,
  THEME_SWATCH_ROWS,
  hexToRgb,
  normalizeHex,
} from '../../../utils/themePresets';

const TwoToneSwatch = ({ hex = '#5B1DB1', size = 18 }) => {
  const clean = normalizeHex(hex);
  const { r, g, b } = hexToRgb(clean);
  const soft = `rgba(${r}, ${g}, ${b}, 0.22)`;
  return (
    <span
      className="inline-block rounded-full shrink-0 border border-black/10"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(90deg, ${clean} 0%, ${clean} 50%, ${soft} 50%, ${soft} 100%)`,
      }}
    />
  );
};

const MiniPreviewCard = ({ mode, selected, accent, onClick }) => {
  const isSystem = mode === 'system';
  const isDarkCard = mode === 'dark';

  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left group cursor-pointer focus:outline-none"
    >
      <div
        className={`oviaan-theme-static relative h-[74px] w-full rounded-xl overflow-hidden border-2 transition-all ${
          selected ? 'shadow-sm' : 'border-slate-200 hover:border-slate-300'
        }`}
        style={{
          borderColor: selected ? accent : undefined,
          backgroundColor: isDarkCard ? '#16161D' : '#F8FAFC',
        }}
      >
        {isSystem ? (
          <div className="flex h-full w-full">
            {/* Light left half */}
            <div className="w-1/2 h-full bg-[#F8FAFC] p-2 flex gap-1.5 overflow-hidden">
              <div className="w-3.5 h-full rounded bg-[#0E0A2E] flex flex-col items-center py-1.5 gap-1 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
              </div>
              <div className="flex-1 bg-white rounded border border-slate-200/80 p-1.5 flex flex-col justify-between">
                <div className="h-1.5 w-6 rounded-full" style={{ backgroundColor: accent }} />
                <div className="h-1.5 w-9 rounded-full bg-slate-200" />
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} />
                  <span className="h-1.5 flex-1 rounded-full bg-slate-200" />
                </div>
              </div>
            </div>
            {/* Dark right half */}
            <div className="w-1/2 h-full bg-[#11131A] p-2 flex gap-1.5 overflow-hidden">
              <div className="w-3.5 h-full rounded bg-[#090B14] flex flex-col items-center py-1.5 gap-1 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white/30" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/30" />
                <span className="w-1.5 h-1.5 rounded-full bg-white/30" />
              </div>
              <div className="flex-1 bg-[#1B1D26] rounded border border-white/10 p-1.5 flex flex-col justify-between">
                <div className="h-1.5 w-6 rounded-full" style={{ backgroundColor: accent }} />
                <div className="h-1.5 w-9 rounded-full bg-white/15" />
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} />
                  <span className="h-1.5 flex-1 rounded-full bg-white/15" />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-full w-full p-2 flex gap-2">
            <div
              className="w-4 h-full rounded flex flex-col items-center py-1.5 gap-1 shrink-0"
              style={{ backgroundColor: isDarkCard ? '#0D0E18' : '#110A3B' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-white/45" />
              <span className="w-1.5 h-1.5 rounded-full bg-white/45" />
              <span className="w-1.5 h-1.5 rounded-full bg-white/45" />
            </div>
            <div
              className="flex-1 rounded-md p-2 flex flex-col justify-between border"
              style={{
                backgroundColor: isDarkCard ? '#1E202B' : '#FFFFFF',
                borderColor: isDarkCard ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
              }}
            >
              <div className="h-1.5 w-8 rounded-full" style={{ backgroundColor: accent }} />
              <div
                className="h-2 w-16 rounded-full"
                style={{ backgroundColor: isDarkCard ? 'rgba(255,255,255,0.14)' : '#E2E8F0' }}
              />
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accent }} />
                <span
                  className="h-1.5 w-4 rounded-full"
                  style={{ backgroundColor: isDarkCard ? 'rgba(255,255,255,0.14)' : '#E2E8F0' }}
                />
                <span
                  className="h-1.5 flex-1 rounded-full"
                  style={{ backgroundColor: isDarkCard ? 'rgba(255,255,255,0.14)' : '#E2E8F0' }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="mt-1.5 text-xs font-medium text-slate-800 capitalize">{mode}</div>
    </button>
  );
};

const PersonalInfoTab = ({ profile, onUpdate, loading }) => {
  const [formData, setFormData] = useState({
    firstName: profile?.firstName || '',
    lastName: profile?.lastName || '',
    email: profile?.email || '',
    phone: profile?.phone || '',
    street: profile?.street || '',
    city: profile?.city || '',
    state: profile?.state || '',
    country: profile?.country || '',
    postalCode: profile?.postalCode || '',
  });

  useEffect(() => {
    setFormData({
      firstName: profile?.firstName || '',
      lastName: profile?.lastName || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      street: profile?.street || '',
      city: profile?.city || '',
      state: profile?.state || '',
      country: profile?.country || '',
      postalCode: profile?.postalCode || '',
    });
  }, [profile]);

  const { user } = useAuth();
  const isAdminThemeUser = ['admin', 'orgadmin', 'superadmin'].includes(
    String(user?.role || '').toLowerCase()
  );

  const {
    savedTheme,
    activeTheme,
    tokens,
    previewTheme,
    revertPreview,
    saveTheme,
  } = useAppTheme();

  const [themeEditorOpen, setThemeEditorOpen] = useState(false);
  const [swatchPickerOpen, setSwatchPickerOpen] = useState(false);
  const [customHexInput, setCustomHexInput] = useState(activeTheme?.accentColor || '#5B1DB1');
  const [savingTheme, setSavingTheme] = useState(false);
  const swatchPopoverRef = useRef(null);
  const colorInputRef = useRef(null);

  useEffect(() => {
    setCustomHexInput(activeTheme?.accentColor || '#5B1DB1');
  }, [activeTheme?.accentColor]);

  // Ensure unsaved preview reverts automatically if Admin switches tabs or navigates away
  useEffect(() => {
    return () => {
      revertPreview();
    };
  }, [revertPreview]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (swatchPopoverRef.current && !swatchPopoverRef.current.contains(e.target)) {
        setSwatchPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!isAdminThemeUser) return undefined;
    const handleOpenThemeDrawer = () => {
      setThemeEditorOpen(true);
      setSwatchPickerOpen(false);
    };
    window.addEventListener('oviaan:open-theme-editor', handleOpenThemeDrawer);
    return () => window.removeEventListener('oviaan:open-theme-editor', handleOpenThemeDrawer);
  }, [isAdminThemeUser]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onUpdate(formData);
  };

  const handleOpenThemeEditor = () => {
    setThemeEditorOpen(true);
    setSwatchPickerOpen(false);
  };

  const handleCancelThemeEditor = () => {
    revertPreview();
    setSwatchPickerOpen(false);
    setThemeEditorOpen(false);
  };

  const handleSaveTheme = async () => {
    try {
      setSavingTheme(true);
      await saveTheme(activeTheme);
      setSwatchPickerOpen(false);
      setThemeEditorOpen(false);
      toast.success('Theme preferences saved and applied');
    } catch (_) {
      toast.error('Saved locally, but could not sync theme to server');
      setThemeEditorOpen(false);
    } finally {
      setSavingTheme(false);
    }
  };

  const handleSelectPreset = (preset) => {
    previewTheme({
      presetId: preset.id,
      themeName: preset.name,
      accentColor: preset.accent,
      isCustom: false,
    });
  };

  const handleSelectSwatch = (hex) => {
    const normalized = normalizeHex(hex);
    const matchedPreset = THEME_PRESETS.find((p) => p.accent.toUpperCase() === normalized);
    previewTheme({
      presetId: matchedPreset ? matchedPreset.id : 'custom',
      themeName: matchedPreset ? matchedPreset.name : 'Custom',
      accentColor: normalized,
      isCustom: !matchedPreset,
    });
    setSwatchPickerOpen(false);
  };

  const handleCustomHexChange = (hex) => {
    setCustomHexInput(hex);
    const normalized = normalizeHex(hex);
    previewTheme({
      presetId: 'custom',
      themeName: 'Custom',
      accentColor: normalized,
      isCustom: true,
    });
  };

  const savedModeLabel =
    String(savedTheme?.colorMode || 'light').charAt(0).toUpperCase() +
    String(savedTheme?.colorMode || 'light').slice(1);

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Personal Information Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div
              className="p-2 rounded-lg shrink-0"
              style={{ backgroundColor: tokens.accentTint, color: tokens.accent }}
            >
              <User size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">Personal Information</h3>
              <p className="text-xs text-slate-500">Manage your account details and contact information.</p>
            </div>
          </div>
          <button
            onClick={handleSubmit}
            disabled={loading}
            style={{ backgroundColor: tokens.accent, color: tokens.onAccentText }}
            className="w-full sm:w-auto px-6 py-2 rounded-xl text-sm font-bold hover:opacity-90 transition-all disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Saving...' : 'Save Changes'}
          </button>
        </div>

        <div className="p-4 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">First Name</label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="text"
                name="firstName"
                value={formData.firstName}
                onChange={handleChange}
                className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-all font-medium text-slate-700"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Last Name</label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="text"
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-all font-medium text-slate-700"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-all font-medium text-slate-700"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Mobile Number</label>
            <div className="relative">
              <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 outline-none transition-all font-medium text-slate-700"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Theme Summary Card (Reference Image 1 - Admin Only) */}
      {isAdminThemeUser && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <PaintRoller className="w-5 h-5 text-slate-500 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-900">Theme</h3>
          </div>
          <button
            type="button"
            onClick={handleOpenThemeEditor}
            style={{ color: tokens.accent }}
            className="text-sm font-semibold hover:underline cursor-pointer"
          >
            Edit
          </button>
        </div>

        <p className="text-xs sm:text-sm text-slate-500 mt-2">
          Choose between light and dark mode, and customize your theme preferences
        </p>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-md">
          <div>
            <div className="text-xs font-medium text-slate-500">Color mode</div>
            <div className="text-sm font-semibold text-slate-900 mt-1">{savedModeLabel}</div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Theme</div>
            <div className="flex items-center gap-2 mt-1">
              <TwoToneSwatch hex={savedTheme?.accentColor || '#5B1DB1'} size={18} />
              <span className="text-sm font-semibold text-slate-900">
                {savedTheme?.themeName || 'Oviaan'} {savedTheme?.accentColor || '#5B1DB1'}
              </span>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Privacy Card */}
      <div
        className="rounded-2xl p-6 border flex items-start gap-4"
        style={{ backgroundColor: tokens.accentTint, borderColor: `${tokens.accent}25` }}
      >
        <ShieldCheck className="mt-1 shrink-0" style={{ color: tokens.accent }} size={24} />
        <div>
          <h4 className="font-bold text-slate-900">Privacy Information</h4>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">
            Your personal information is encrypted and follows HIPAA/GDPR compliance guidelines.
            We never share your personal data with third-party providers.
          </p>
        </div>
      </div>

      {/* Docked Right Theme Customizer Panel with Live App Preview (Reference Images 2, 3, 4) */}
      {isAdminThemeUser && themeEditorOpen && (
        <div className="fixed inset-y-0 right-0 z-[9998] w-full max-w-[490px] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] bg-white border-l border-slate-200 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
          {/* Drawer Header */}
          <div className="px-6 pt-6 pb-4 flex items-start justify-between border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2.5">
                <PaintRoller className="w-5 h-5 text-slate-500" />
                <h3 className="text-lg font-bold text-slate-900">Theme</h3>
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Choose between light and dark mode, and customize your theme preferences
              </p>
            </div>
            <button
              type="button"
              onClick={handleCancelThemeEditor}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close Theme Editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {/* Color Mode */}
            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-3">Color mode</h4>
              <div className="grid grid-cols-3 gap-3">
                {['light', 'dark', 'system'].map((mode) => (
                  <MiniPreviewCard
                    key={mode}
                    mode={mode}
                    selected={activeTheme?.colorMode === mode}
                    accent={tokens.accent}
                    onClick={() => previewTheme({ colorMode: mode })}
                  />
                ))}
              </div>
            </div>

            {/* Oviaan Preset Themes (4x2 Grid matching Image 2/3) */}
            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-3">Oviaan themes</h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {THEME_PRESETS.map((preset) => {
                  const selected =
                    !activeTheme?.isCustom &&
                    (activeTheme?.presetId === preset.id ||
                      normalizeHex(activeTheme?.accentColor) === preset.accent);

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                        selected ? 'shadow-xs' : 'border-slate-200 hover:border-slate-300'
                      }`}
                      style={{
                        borderColor: selected ? preset.accent : undefined,
                        backgroundColor: selected ? `${preset.accent}10` : undefined,
                      }}
                    >
                      <span
                        className="w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: preset.accent }}
                      >
                        {selected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                      </span>
                      <span className="text-xs font-medium text-slate-800 truncate">
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* More Themes + 76-Swatch Grid Popover (Reference Image 4) */}
            <div className="relative" ref={swatchPopoverRef}>
              <h4 className="text-xs font-semibold text-slate-500 mb-2.5">More themes</h4>

              {swatchPickerOpen && (
                <div className="oviaan-theme-static mb-3 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 w-full max-w-[380px]">
                  <div className="space-y-2">
                    {THEME_SWATCH_ROWS.map((row, rowIdx) => (
                      <div key={rowIdx} className="flex items-center gap-2 flex-wrap">
                        {row.map((hex, colIdx) => {
                          const norm = normalizeHex(hex);
                          const { r, g, b } = hexToRgb(norm);
                          const soft = `rgba(${r}, ${g}, ${b}, 0.22)`;
                          const active = normalizeHex(activeTheme?.accentColor) === norm;

                          return (
                            <button
                              key={`${rowIdx}-${colIdx}`}
                              type="button"
                              onClick={() => handleSelectSwatch(norm)}
                              title={norm}
                              className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                                active ? 'ring-2 ring-slate-800 ring-offset-1' : 'border border-black/10'
                              }`}
                              style={{
                                background: `linear-gradient(90deg, ${norm} 0%, ${norm} 50%, ${soft} 50%, ${soft} 100%)`,
                              }}
                            >
                              {active && (
                                <Check
                                  className="w-3.5 h-3.5 stroke-[3]"
                                  style={{ color: norm === '#F3F4F6' || norm === '#D1D5DB' ? '#111827' : '#FFFFFF' }}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => colorInputRef.current?.click()}
                      style={{ color: tokens.accent }}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline cursor-pointer"
                    >
                      <Pipette className="w-3.5 h-3.5" />
                      <span>Use custom</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <input
                        ref={colorInputRef}
                        type="color"
                        value={normalizeHex(customHexInput)}
                        onChange={(e) => handleCustomHexChange(e.target.value)}
                        className="w-7 h-7 rounded cursor-pointer border border-slate-200 p-0 bg-transparent"
                        aria-label="Pick custom accent color"
                      />
                      <span className="text-xs font-mono text-slate-600 uppercase">
                        {normalizeHex(activeTheme?.accentColor)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSwatchPickerOpen((v) => !v)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 hover:border-slate-300 bg-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <TwoToneSwatch hex={activeTheme?.accentColor || '#5B1DB1'} size={18} />
                <span style={{ color: tokens.accent }}>Choose theme</span>
              </button>
            </div>
          </div>

          {/* Drawer Footer (Cancel / Save) */}
          <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-white">
            <button
              type="button"
              disabled={savingTheme}
              onClick={handleCancelThemeEditor}
              style={{ color: tokens.accent }}
              className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingTheme}
              onClick={handleSaveTheme}
              style={{ backgroundColor: tokens.accent, color: tokens.onAccentText }}
              className="px-5 py-2 rounded-lg text-sm font-semibold shadow-sm hover:opacity-90 transition-all cursor-pointer disabled:opacity-60"
            >
              {savingTheme ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PersonalInfoTab;
