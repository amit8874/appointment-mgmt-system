import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Mail,
  Copy,
  Check,
  ChevronDown,
  X,
  Plus,
  MoreVertical,
  Eye,
  Pencil,
  Trash2,
  Crown,
  Lock,
  Shield,
  Stethoscope,
  Users,
  Phone,
  MapPin,
  FileText,
  Sparkles,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { organizationApi, centralDoctorApi, receptionistApi } from '../../services/api';
import {
  DEFAULT_TEAM_PERMISSIONS,
  TEAM_PERMISSION_MODULES,
  ACTION_LABEL_MAP,
  mergeTeamPermissions,
} from '../../utils/teamPermissions';

const getInitials = (name = 'U') => {
  const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const normalizePersonName = (val) =>
  String(val || '')
    .replace(/^(dr\.?\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const normalizePhone10 = (val) => {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

const isDoctorSameAsOwner = (doc, owner, authUser) => {
  if (!doc) return false;
  const ownerNames = [owner?.name, authUser?.name].map(normalizePersonName).filter(Boolean);
  const docName = normalizePersonName(doc?.name);
  if (docName && ownerNames.includes(docName)) return true;

  const ownerEmails = [owner?.email, authUser?.email]
    .map((e) => String(e || '').trim().toLowerCase())
    .filter(Boolean);
  const docEmail = String(doc?.email || '').trim().toLowerCase();
  if (docEmail && ownerEmails.includes(docEmail)) return true;

  const ownerPhones = [owner?.mobile, authUser?.mobile, authUser?.phone]
    .map(normalizePhone10)
    .filter((p) => p.length >= 10);
  const docPhone = normalizePhone10(doc?.phone);
  if (docPhone.length >= 10 && ownerPhones.includes(docPhone)) return true;

  return false;
};

const PermissionsMatrix = ({ value, onChange, compact = false }) => {
  const toggleAction = (modKey, actionKey) => {
    const next = mergeTeamPermissions(value);
    const currentVal = Boolean(next[modKey]?.[actionKey]);
    next[modKey][actionKey] = !currentVal;
    // If enabling create/edit/delete/restore on a module that has view, auto-enable view too
    if (!currentVal && actionKey !== 'view' && Object.prototype.hasOwnProperty.call(next[modKey], 'view')) {
      next[modKey].view = true;
    }
    // If disabling view, disable create/edit/delete/restore cleanly
    if (currentVal && actionKey === 'view') {
      Object.keys(next[modKey]).forEach((k) => {
        next[modKey][k] = false;
      });
    }
    onChange(next);
  };

  const applyRowPreset = (mod, preset) => {
    const next = mergeTeamPermissions(value);
    mod.actions.forEach((act) => {
      if (preset === 'all') next[mod.key][act] = true;
      else if (preset === 'view_only') next[mod.key][act] = act === 'view';
      else next[mod.key][act] = false;
    });
    onChange(next);
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900/40">
      <div className={`divide-y divide-slate-200 dark:divide-gray-700 ${compact ? 'max-h-[260px]' : 'max-h-[290px]'} overflow-y-auto`}>
        {TEAM_PERMISSION_MODULES.map((mod) => {
          const modState = value?.[mod.key] || {};
          return (
            <div
              key={mod.key}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 hover:bg-slate-50/70 dark:hover:bg-gray-800/40 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  {mod.label}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-gray-400">
                  {mod.description}
                </p>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                {mod.actions.map((act) => {
                  const enabled = Boolean(modState[act]);
                  const isDeleteDanger = act === 'delete' && enabled;
                  return (
                    <button
                      key={act}
                      type="button"
                      onClick={() => toggleAction(mod.key, act)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                        isDeleteDanger
                          ? 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-950/40 dark:border-rose-700 dark:text-rose-300'
                          : enabled
                          ? 'bg-[#ebe5fc] border-[#5B21B6]/50 text-[#5B21B6] dark:bg-indigo-950/60 dark:border-indigo-500 dark:text-indigo-300'
                          : 'bg-white dark:bg-gray-800 border-slate-200 dark:border-gray-600 text-slate-500 dark:text-gray-400 hover:border-slate-300'
                      }`}
                    >
                      {enabled && <Check className="w-3 h-3 stroke-[2.5]" />}
                      <span>{ACTION_LABEL_MAP[act] || act}</span>
                    </button>
                  );
                })}

                {mod.actions.length > 1 && (
                  <div className="flex items-center gap-1 pl-1 ml-0.5 border-l border-slate-200 dark:border-gray-700">
                    <button
                      type="button"
                      onClick={() => applyRowPreset(mod, 'all')}
                      className="text-[10px] font-semibold text-[#5B21B6] hover:underline px-1 cursor-pointer"
                      title="Grant all actions"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => applyRowPreset(mod, 'none')}
                      className="text-[10px] font-semibold text-slate-400 hover:text-rose-600 px-1 cursor-pointer"
                      title="Revoke all access"
                    >
                      None
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const ServicesMultiSelect = ({
  mode,
  selectedServices,
  availableServices = [],
  onChangeMode,
  onChangeServices,
}) => {
  const [open, setOpen] = useState(false);
  const [customServiceInput, setCustomServiceInput] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const serviceNames = useMemo(() => {
    const names = availableServices
      .map((s) => (typeof s === 'string' ? s : s?.name))
      .filter(Boolean);
    return [...new Set([...names, ...(selectedServices || [])])];
  }, [availableServices, selectedServices]);

  const serviceColorMap = useMemo(() => {
    const map = {};
    (availableServices || []).forEach((s) => {
      if (s && typeof s === 'object' && s.name && s.color) {
        map[s.name] = s.color;
      }
    });
    return map;
  }, [availableServices]);

  const handleToggleService = (name) => {
    if (mode === 'all') {
      onChangeMode('specific');
      onChangeServices([name]);
      return;
    }
    const exists = selectedServices.includes(name);
    if (exists) {
      onChangeServices(selectedServices.filter((s) => s !== name));
    } else {
      onChangeServices([...selectedServices, name]);
    }
  };

  const handleAddCustomService = () => {
    const trimmed = customServiceInput.trim();
    if (!trimmed) return;
    if (mode === 'all') {
      onChangeMode('specific');
      onChangeServices([trimmed]);
    } else if (!selectedServices.includes(trimmed)) {
      onChangeServices([...selectedServices, trimmed]);
    }
    setCustomServiceInput('');
  };

  return (
    <div className="relative" ref={wrapperRef}>
      <div
        onClick={() => setOpen((prev) => !prev)}
        className="min-h-[44px] w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 cursor-pointer hover:border-[#5B21B6]/60 transition-colors"
      >
        <div className="flex items-center gap-1.5 flex-wrap flex-1">
          {mode === 'all' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-gray-800 text-xs font-semibold text-slate-800 dark:text-gray-200">
              <span>All services</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeMode('specific');
                  onChangeServices([]);
                  setOpen(true);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Choose specific services"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ) : selectedServices.length === 0 ? (
            <span className="text-xs text-slate-400">Select specific services...</span>
          ) : (
            selectedServices.map((srv) => (
              <span
                key={srv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ebe5fc] text-[#5B21B6] dark:bg-indigo-950/60 dark:text-indigo-300 text-xs font-semibold"
              >
                {serviceColorMap[srv] && (
                  <span
                    className="w-2.5 h-2.5 rounded-[3px] shrink-0 border border-black/15"
                    style={{ backgroundColor: serviceColorMap[srv] }}
                  />
                )}
                <span>{srv}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeServices(selectedServices.filter((s) => s !== srv));
                  }}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(mode !== 'all' || selectedServices.length > 0) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeMode('all');
                onChangeServices([]);
              }}
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Reset to All services"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </div>

      {open && (
        <div className="mt-1.5 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl p-2 space-y-2 z-30">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customServiceInput}
              onChange={(e) => setCustomServiceInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomService();
                }
              }}
              placeholder="Add custom or search service name..."
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-gray-600 bg-slate-50 dark:bg-gray-900 text-xs outline-none focus:border-[#5B21B6]"
            />
            <button
              type="button"
              onClick={handleAddCustomService}
              className="px-2.5 py-1.5 rounded-lg bg-[#5B21B6] text-white text-xs font-semibold cursor-pointer"
            >
              Add
            </button>
          </div>

          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-gray-700/60">
            <button
              type="button"
              onClick={() => {
                onChangeMode('all');
                onChangeServices([]);
                setOpen(false);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-2 text-left text-xs font-semibold rounded-lg cursor-pointer ${
                mode === 'all'
                  ? 'bg-[#ebe5fc]/70 text-[#5B21B6]'
                  : 'text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/50'
              }`}
            >
              <span>All services (current &amp; future services)</span>
              {mode === 'all' && <Check className="w-3.5 h-3.5" />}
            </button>

            {serviceNames.length === 0 ? (
              <p className="px-2.5 py-2 text-[11px] text-slate-400">
                No clinic services saved yet. Type a service name above and click Add.
              </p>
            ) : (
              serviceNames.map((name) => {
                const isSelected = mode === 'specific' && selectedServices.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleToggleService(name)}
                    className="w-full flex items-center justify-between px-2.5 py-2 text-left text-xs text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {serviceColorMap[name] && (
                        <span
                          className="w-3 h-3 rounded-[3px] shrink-0 border border-black/15"
                          style={{ backgroundColor: serviceColorMap[name] }}
                        />
                      )}
                      <span className="truncate">{name}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#5B21B6]" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const TeamOnboardingSection = ({
  user,
  teamDoctors = [],
  teamReceptionists = [],
  servicesList = [],
  ownerProfile = null,
  teamSettings = {},
  teamPlan = {},
  saving = false,
  onSkipStep,
  onSaveAndContinue,
  onSnapshotUpdate,
  onRefreshTeamLists,
  onOpenUpgradeModal,
}) => {
  const [innerTab, setInnerTab] = useState('invite'); // 'invite' | 'permissions' | 'services' | 'list'
  const [localSaving, setLocalSaving] = useState(false);

  // Invite tab state
  const [inviteEmails, setInviteEmails] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Permissions tab draft state
  const [draftPermissions, setDraftPermissions] = useState(() =>
    mergeTeamPermissions(teamSettings?.defaultPermissions)
  );
  const [permissionsDirty, setPermissionsDirty] = useState(false);

  // Services tab draft state
  const [draftServiceMode, setDraftServiceMode] = useState(
    teamSettings?.serviceAccessMode === 'specific' ? 'specific' : 'all'
  );
  const [draftAllowedServices, setDraftAllowedServices] = useState(
    Array.isArray(teamSettings?.allowedServices) ? teamSettings.allowedServices : []
  );
  const [servicesDirty, setServicesDirty] = useState(false);

  // Add Team Member Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [memberRole, setMemberRole] = useState('doctor');
  const [memberName, setMemberName] = useState('');
  const [memberSpec, setMemberSpec] = useState('Dental Surgeon');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberEmail, setMemberEmail] = useState('');

  // Your Team Row 3-dot Menu + View Profile / Edit Member Modals
  const [openMenuKey, setOpenMenuKey] = useState(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const menuPortalRef = useRef(null);
  const [viewingMember, setViewingMember] = useState(null);
  const [editingMember, setEditingMember] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    role: '',
    phone: '',
    email: '',
    specialization: '',
    qualification: '',
    shift: 'Morning',
    address: '',
    notes: '',
    useCustomPermissions: false,
    permissions: mergeTeamPermissions(),
    serviceAccessMode: 'inherit',
    allowedServices: [],
  });

  useEffect(() => {
    setDraftPermissions(mergeTeamPermissions(teamSettings?.defaultPermissions));
    setPermissionsDirty(false);
  }, [teamSettings?.defaultPermissions]);

  useEffect(() => {
    setDraftServiceMode(teamSettings?.serviceAccessMode === 'specific' ? 'specific' : 'all');
    setDraftAllowedServices(Array.isArray(teamSettings?.allowedServices) ? teamSettings.allowedServices : []);
    setServicesDirty(false);
  }, [teamSettings?.serviceAccessMode, teamSettings?.allowedServices]);

  useEffect(() => {
    if (!openMenuKey) return undefined;
    const handleOutside = (e) => {
      if (menuPortalRef.current && menuPortalRef.current.contains(e.target)) return;
      if (e.target.closest?.('[data-team-menu-trigger="true"]')) return;
      setOpenMenuKey(null);
    };
    const closeMenu = () => setOpenMenuKey(null);
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [openMenuKey]);

  const orgSlug = user?.organization?.slug || user?.organizationId?.slug || user?.organizationId?._id || user?.organizationId || '';
  const loginInviteUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams();
    params.set('role', 'staff');
    if (orgSlug) params.set('org', String(orgSlug));
    if (teamSettings?.inviteToken) params.set('invite', teamSettings.inviteToken);
    return `${origin}/login?${params.toString()}`;
  }, [orgSlug, teamSettings?.inviteToken]);

  const matchingOwnerDoctor = useMemo(
    () => teamDoctors.find((doc) => isDoctorSameAsOwner(doc, ownerProfile, user)) || null,
    [teamDoctors, ownerProfile, user]
  );

  const staffDoctors = useMemo(
    () => teamDoctors.filter((doc) => !isDoctorSameAsOwner(doc, ownerProfile, user)),
    [teamDoctors, ownerProfile, user]
  );

  const staffDoctorsCount = staffDoctors.length;
  const receptionistsCount = teamReceptionists.length;
  const displayTeamCount = (ownerProfile ? 1 : 0) + staffDoctorsCount + receptionistsCount;

  const doctorLimit = teamPlan?.doctorLimit ?? (teamPlan?.hasPlan ? 1 : 0);
  const receptionistLimit = teamPlan?.receptionistLimit ?? (teamPlan?.hasPlan ? 1 : 0);
  const canAddDoctor = Boolean(
    teamPlan?.hasPlan && (doctorLimit === -1 || staffDoctorsCount < doctorLimit)
  );
  const canAddReceptionist = Boolean(
    teamPlan?.hasPlan && (receptionistLimit === -1 || receptionistsCount < receptionistLimit)
  );
  const isTeamAdditionAllowed = canAddDoctor || canAddReceptionist;

  const teamRows = useMemo(() => {
    const rows = [];
    if (ownerProfile) {
      rows.push({
        key: `owner_${ownerProfile._id}`,
        memberType: 'owner',
        _id: ownerProfile._id,
        name: matchingOwnerDoctor?.name || ownerProfile.name || user?.name || 'Owner',
        email: ownerProfile.email || matchingOwnerDoctor?.email || user?.email || '',
        phone: ownerProfile.mobile || matchingOwnerDoctor?.phone || '',
        roleLabel: 'Owner',
        isOwner: true,
        isOwnerDoctor: Boolean(matchingOwnerDoctor),
        specialization: matchingOwnerDoctor?.specialization || '',
        qualification: matchingOwnerDoctor?.qualification || '',
        photo: matchingOwnerDoctor?.photo || '',
        raw: ownerProfile,
      });
    }
    staffDoctors.forEach((doc) => {
      rows.push({
        key: `doctor_${doc._id || doc.id}`,
        memberType: 'doctor',
        _id: doc._id || doc.id,
        name: doc.name,
        email: doc.email || '',
        phone: doc.phone || '',
        roleLabel: doc.customRole || doc.designation || 'Doctor',
        specialization: doc.specialization || '',
        qualification: doc.qualification || '',
        address: doc.address || '',
        notes: doc.notes || '',
        permissions: doc.permissions || null,
        serviceAccessMode: doc.serviceAccessMode || 'inherit',
        allowedServices: Array.isArray(doc.allowedServices) ? doc.allowedServices : [],
        photo: doc.photo,
        raw: doc,
      });
    });
    teamReceptionists.forEach((rec) => {
      rows.push({
        key: `receptionist_${rec._id || rec.id}`,
        memberType: 'receptionist',
        _id: rec._id || rec.id,
        name: rec.name,
        email: rec.email || '',
        phone: rec.phone || '',
        roleLabel: rec.role || 'Receptionist',
        shift: rec.shift || 'Morning',
        address: rec.address || '',
        notes: rec.notes || '',
        permissions: rec.permissions || null,
        serviceAccessMode: rec.serviceAccessMode || 'inherit',
        allowedServices: Array.isArray(rec.allowedServices) ? rec.allowedServices : [],
        photo: rec.profilePhoto,
        raw: rec,
      });
    });
    return rows;
  }, [ownerProfile, user, teamDoctors, teamReceptionists]);

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(loginInviteUrl);
      setCopiedLink(true);
      toast.success('Login invite link copied!');
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleToggleInviteLinkActive = async () => {
    try {
      setLocalSaving(true);
      const nextVal = !(teamSettings?.inviteLinkActive !== false);
      const res = await organizationApi.updateTeamSettings({ inviteLinkActive: nextVal });
      if (onSnapshotUpdate) onSnapshotUpdate(res);
      toast.success(nextVal ? 'Invite link is now active' : 'Invite link paused');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update invite link status');
    } finally {
      setLocalSaving(false);
    }
  };

  const handleSendEmailInvites = async (e) => {
    e.preventDefault();
    if (!isTeamAdditionAllowed) {
      if (onOpenUpgradeModal) onOpenUpgradeModal();
      return;
    }
    if (!inviteEmails.trim()) {
      toast.error('Please enter at least one email address');
      return;
    }
    try {
      setLocalSaving(true);
      const res = await organizationApi.sendTeamInvites({
        emails: inviteEmails.trim(),
        loginUrl: loginInviteUrl,
      });
      if (onSnapshotUpdate) onSnapshotUpdate(res);
      setInviteEmails('');
      toast.success(res.message || 'Invite sent!');
    } catch (err) {
      if (err?.response?.status === 403 && (err?.response?.data?.limitReached || err?.response?.data?.noPlan)) {
        if (onOpenUpgradeModal) onOpenUpgradeModal();
      } else {
        toast.error(err?.response?.data?.message || 'Failed to send invite');
      }
    } finally {
      setLocalSaving(false);
    }
  };

  const handleSaveDefaultPermissions = async () => {
    try {
      setLocalSaving(true);
      const res = await organizationApi.updateTeamSettings({ defaultPermissions: draftPermissions });
      if (onSnapshotUpdate) onSnapshotUpdate(res);
      setPermissionsDirty(false);
      toast.success('Default team permissions saved!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save permissions');
    } finally {
      setLocalSaving(false);
    }
  };

  const handleResetDefaultPermissions = () => {
    setDraftPermissions(mergeTeamPermissions(DEFAULT_TEAM_PERMISSIONS));
    setPermissionsDirty(true);
  };

  const handleSaveDefaultServices = async () => {
    try {
      setLocalSaving(true);
      const res = await organizationApi.updateTeamSettings({
        serviceAccessMode: draftServiceMode,
        allowedServices: draftServiceMode === 'all' ? [] : draftAllowedServices,
      });
      if (onSnapshotUpdate) onSnapshotUpdate(res);
      setServicesDirty(false);
      toast.success('Default service access saved!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save service access');
    } finally {
      setLocalSaving(false);
    }
  };

  const handleOpenAddMember = () => {
    if (!isTeamAdditionAllowed) {
      if (onOpenUpgradeModal) onOpenUpgradeModal();
      return;
    }
    if (canAddReceptionist && !canAddDoctor) {
      setMemberRole('receptionist');
    } else if (canAddDoctor && !canAddReceptionist) {
      setMemberRole('doctor');
    }
    setShowAddModal(true);
  };

  const isSelectedRoleAllowed = memberRole === 'doctor' ? canAddDoctor : canAddReceptionist;

  const handleCreateMember = async (e) => {
    e.preventDefault();
    if (!isTeamAdditionAllowed) {
      setShowAddModal(false);
      if (onOpenUpgradeModal) onOpenUpgradeModal();
      return;
    }
    if (!isSelectedRoleAllowed) {
      setShowAddModal(false);
      if (onOpenUpgradeModal) onOpenUpgradeModal();
      return;
    }
    if (!memberName.trim()) {
      toast.error('Please enter team member name');
      return;
    }
    if (memberRole === 'doctor' && !memberSpec.trim()) {
      toast.error('Please enter doctor specialization');
      return;
    }

    try {
      setLocalSaving(true);
      if (memberRole === 'doctor') {
        await centralDoctorApi.create({
          name: memberName.trim(),
          specialization: memberSpec.trim(),
          email: memberEmail.trim(),
          phone: memberPhone.trim(),
        });
      } else {
        await receptionistApi.create({
          name: memberName.trim(),
          email: memberEmail.trim(),
          phone: memberPhone.trim(),
        });
      }
      await organizationApi.updateOnboardingStep('team', 'completed');
      if (onRefreshTeamLists) await onRefreshTeamLists();
      setMemberName('');
      setMemberPhone('');
      setMemberEmail('');
      setShowAddModal(false);
      setInnerTab('list');
      toast.success(`${memberRole === 'doctor' ? 'Doctor' : 'Receptionist'} added to your team!`);
    } catch (err) {
      if (err?.response?.status === 403 && (err?.response?.data?.limitReached || err?.response?.data?.noPlan)) {
        setShowAddModal(false);
        if (onOpenUpgradeModal) onOpenUpgradeModal();
      } else {
        toast.error(err?.response?.data?.message || 'Could not add team member');
      }
    } finally {
      setLocalSaving(false);
    }
  };

  const handleOpenMemberEdit = (row) => {
    setOpenMenuKey(null);
    setEditingMember(row);
    setEditForm({
      name: row.name || '',
      role: row.roleLabel || '',
      phone: row.phone || '',
      email: row.email || '',
      specialization: row.specialization || '',
      qualification: row.qualification || '',
      shift: row.shift || 'Morning',
      address: row.address || '',
      notes: row.notes || '',
      useCustomPermissions: Boolean(row.permissions),
      permissions: mergeTeamPermissions(teamSettings?.defaultPermissions, row.permissions),
      serviceAccessMode: row.serviceAccessMode || 'inherit',
      allowedServices: Array.isArray(row.allowedServices) ? row.allowedServices : [],
    });
  };

  const handleSaveMemberEdit = async (e) => {
    e.preventDefault();
    if (!editingMember) return;
    if (!editForm.name.trim()) {
      toast.error('Full name is required');
      return;
    }

    try {
      setLocalSaving(true);
      const payload = {
        name: editForm.name.trim(),
        role: editForm.role.trim(),
        customRole: editForm.role.trim(),
        phone: editForm.phone.trim(),
        mobile: editForm.phone.trim(),
        email: editForm.email.trim(),
        address: editForm.address.trim(),
        notes: editForm.notes.trim(),
      };
      if (editingMember.memberType === 'doctor') {
        payload.specialization = editForm.specialization.trim() || 'General';
        payload.qualification = editForm.qualification.trim();
      }
      if (editingMember.memberType === 'receptionist') {
        payload.shift = editForm.shift;
      }
      if (!editingMember.isOwner) {
        payload.permissions = editForm.useCustomPermissions ? editForm.permissions : null;
        payload.serviceAccessMode = editForm.serviceAccessMode;
        payload.allowedServices =
          editForm.serviceAccessMode === 'specific' ? editForm.allowedServices : [];
      }

      const res = await organizationApi.updateTeamMemberProfile(
        editingMember.memberType,
        editingMember._id,
        payload
      );
      if (onSnapshotUpdate) onSnapshotUpdate(res);
      if (onRefreshTeamLists) await onRefreshTeamLists();
      setEditingMember(null);
      toast.success('Team member profile updated!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update team member');
    } finally {
      setLocalSaving(false);
    }
  };

  const handleDeleteMember = async (row) => {
    setOpenMenuKey(null);
    try {
      setLocalSaving(true);
      const res = await organizationApi.deleteTeamMemberProfile(row.memberType, row._id);
      if (onSnapshotUpdate) onSnapshotUpdate(res);
      if (onRefreshTeamLists) await onRefreshTeamLists();
      toast.info(`${row.name} removed from team.`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not remove team member');
    } finally {
      setLocalSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            Who else works with you?
          </h3>
          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
            {teamPlan?.hasPlan ? (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  isTeamAdditionAllowed
                    ? 'bg-[#ebe5fc] text-[#5B21B6]'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                <Crown className="w-3 h-3" />
                {teamPlan.planLabel}:{' '}
                {doctorLimit === -1 && receptionistLimit === -1
                  ? 'Unlimited Doctors & Receptionists'
                  : `${staffDoctorsCount}/${doctorLimit === -1 ? '∞' : doctorLimit} ${
                      doctorLimit === 1 ? 'Doctor' : 'Doctors'
                    } • ${receptionistsCount}/${receptionistLimit === -1 ? '∞' : receptionistLimit} ${
                      receptionistLimit === 1 ? 'Receptionist' : 'Receptionists'
                    } used`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                <Lock className="w-3 h-3" />
                Plan inactive — Basic (1 Dr + 1 Rec), Standard (3 Dr + 3 Rec), Premium (Unlimited)
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onSkipStep}
          disabled={saving}
          className="text-xs font-semibold text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
        >
          Skip
        </button>
      </div>

      {/* 4 Tabs: Invite | Permissions | Services | Your team */}
      <div className="flex items-center gap-5 border-b border-slate-200 dark:border-gray-700 overflow-x-auto">
        {[
          { key: 'invite', label: 'Invite' },
          { key: 'permissions', label: 'Permissions' },
          { key: 'services', label: 'Services' },
          { key: 'list', label: 'Your team', count: displayTeamCount },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setInnerTab(tab.key)}
            className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              innerTab === tab.key
                ? 'border-[#5B21B6] text-[#5B21B6] dark:border-indigo-400 dark:text-indigo-300'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-gray-400'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-gray-700 text-slate-700 dark:text-gray-200 text-[11px] font-bold">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: INVITE */}
      {innerTab === 'invite' && (
        <div className="space-y-4 max-w-2xl">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-gray-300">
              Share your invite link
            </label>
            <div className="flex items-center gap-2 p-1.5 pl-3 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900">
              <input
                type="text"
                readOnly
                value={loginInviteUrl}
                className="flex-1 bg-transparent text-xs sm:text-sm text-slate-800 dark:text-gray-100 outline-none truncate"
              />
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleToggleInviteLinkActive}
                disabled={localSaving}
                className="inline-flex items-center gap-2.5 cursor-pointer"
              >
                <span
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                    teamSettings?.inviteLinkActive !== false
                      ? 'bg-[#5B21B6]'
                      : 'bg-slate-300 dark:bg-gray-600'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      teamSettings?.inviteLinkActive !== false ? 'translate-x-4' : 'translate-x-1'
                    }`}
                  />
                </span>
                <span
                  className={`text-xs font-semibold ${
                    teamSettings?.inviteLinkActive !== false
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500'
                  }`}
                >
                  {teamSettings?.inviteLinkActive !== false ? 'Link is active' : 'Link is paused'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setInnerTab('permissions')}
                className="text-xs font-semibold text-[#5B21B6] hover:underline dark:text-indigo-300 cursor-pointer"
              >
                Set permissions
              </button>
            </div>
          </div>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200 dark:border-gray-700" />
            <span className="shrink-0 px-3 text-[11px] font-semibold uppercase text-slate-400">OR</span>
            <div className="flex-grow border-t border-slate-200 dark:border-gray-700" />
          </div>

          <form onSubmit={handleSendEmailInvites} className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-gray-300">
              Invite by email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inviteEmails}
                onChange={(e) => setInviteEmails(e.target.value)}
                placeholder="Enter email addresses, e.g. doctor@clinic.com, staff@clinic.com"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc]"
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-gray-400">
              Adding a team member updates your subscription on paid plans (Basic: 1, Standard: 3, Premium: Unlimited).
            </p>
            <div className="pt-1 flex items-center gap-3 flex-wrap">
              <button
                type="submit"
                disabled={localSaving}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  inviteEmails.trim()
                    ? 'bg-[#5B21B6] hover:bg-[#4C1D95] text-white shadow-sm'
                    : 'bg-slate-200 dark:bg-gray-700 text-slate-500 dark:text-gray-400 hover:bg-[#5B21B6] hover:text-white'
                }`}
              >
                {localSaving ? 'Sending...' : 'Send invite'}
              </button>
              <button
                type="button"
                onClick={handleOpenAddMember}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#5B21B6]/30 text-[#5B21B6] dark:text-indigo-300 hover:bg-[#ebe5fc]/40 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add directly</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: PERMISSIONS */}
      {innerTab === 'permissions' && (
        <div className="space-y-3.5">
          <p className="text-xs text-slate-600 dark:text-gray-300">
            These are the default permissions applied to team members invited by email or invite link. By default, Receptionists have standard clinic access except <b>Delete Patient</b>, <b>Expenses</b>, <b>Analytics</b>, <b>Get Started</b>, <b>Lab Work</b>, and <b>Trash</b> — you can grant or take back any access here or individually in <b>Your team</b>.
          </p>

          <PermissionsMatrix
            value={draftPermissions}
            onChange={(next) => {
              setDraftPermissions(next);
              setPermissionsDirty(true);
            }}
          />

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleSaveDefaultPermissions}
              disabled={localSaving}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                permissionsDirty
                  ? 'bg-[#5B21B6] hover:bg-[#4C1D95] text-white shadow-sm'
                  : 'bg-[#5B21B6]/80 hover:bg-[#5B21B6] text-white'
              }`}
            >
              {localSaving ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={handleResetDefaultPermissions}
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-gray-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: SERVICES */}
      {innerTab === 'services' && (
        <div className="space-y-3.5 max-w-2xl">
          <p className="text-xs text-slate-600 dark:text-gray-300">
            These are the default services assigned to all team members. When <b>All services</b> is selected, team members also automatically get access to any new service you add later, or you can pick specific services below.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1.5">
              Services
            </label>
            <ServicesMultiSelect
              mode={draftServiceMode}
              selectedServices={draftAllowedServices}
              availableServices={servicesList}
              onChangeMode={(nextMode) => {
                setDraftServiceMode(nextMode);
                setServicesDirty(true);
              }}
              onChangeServices={(nextServices) => {
                setDraftAllowedServices(nextServices);
                setServicesDirty(true);
              }}
            />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleSaveDefaultServices}
              disabled={localSaving}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                servicesDirty
                  ? 'bg-[#5B21B6] hover:bg-[#4C1D95] text-white shadow-sm'
                  : 'bg-[#5B21B6]/80 hover:bg-[#5B21B6] text-white'
              }`}
            >
              {localSaving ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftServiceMode('all');
                setDraftAllowedServices([]);
                setServicesDirty(true);
              }}
              className="text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-gray-400 cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: YOUR TEAM */}
      {innerTab === 'list' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800/70 divide-y divide-slate-200 dark:divide-gray-700 max-h-[250px] overflow-y-auto">
            {teamRows.map((row) => (
              <div
                key={row.key}
                className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-gray-800 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {row.photo ? (
                    <img
                      src={row.photo}
                      alt={row.name}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        row.isOwner
                          ? 'bg-[#7c83db] text-white'
                          : row.memberType === 'doctor'
                          ? 'bg-[#ebe5fc] text-[#5B21B6]'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {getInitials(row.name)}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-[#5B21B6] dark:text-indigo-300 truncate">
                        {row.memberType === 'doctor' && !String(row.name).toLowerCase().startsWith('dr.')
                          ? `Dr. ${row.name}`
                          : row.name}
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          row.isOwner
                            ? 'bg-[#ebe5fc] text-[#5B21B6]'
                            : row.memberType === 'doctor'
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {row.roleLabel}
                      </span>
                      {row.isOwner && row.isOwnerDoctor && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                          Doctor
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-gray-400 truncate mt-0.5">
                      {[row.email, row.phone].filter(Boolean).join(' • ') ||
                        (row.specialization ? row.specialization : 'Clinic member')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => setViewingMember(row)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#5B21B6] hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                      title="View profile"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenMemberEdit(row)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#5B21B6] hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                      title="Edit member"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    data-team-menu-trigger="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (openMenuKey === row.key) {
                        setOpenMenuKey(null);
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      setMenuPos({
                        top: Math.min(window.innerHeight - 150, rect.bottom + 6),
                        left: Math.min(window.innerWidth - 175, Math.max(12, rect.right - 165)),
                      });
                      setOpenMenuKey(row.key);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                    title="Member options"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {openMenuKey &&
            createPortal(
              (() => {
                const target = teamRows.find((r) => r.key === openMenuKey);
                if (!target) return null;
                return (
                  <div
                    ref={menuPortalRef}
                    style={{ position: 'fixed', top: `${menuPos.top}px`, left: `${menuPos.left}px`, width: '165px' }}
                    className="bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-slate-200 dark:border-gray-700 py-1.5 z-[10000]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuKey(null);
                        setViewingMember(target);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/60 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#5B21B6]" />
                      <span>View profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenMemberEdit(target)}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/60 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-slate-500" />
                      <span>Edit</span>
                    </button>
                    {!target.isOwner && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMember(target)}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                );
              })(),
              document.body
            )}

          <div className="flex items-center gap-4 pt-1 flex-wrap">
            <button
              type="button"
              onClick={handleOpenAddMember}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              {isTeamAdditionAllowed ? <Plus className="w-4 h-4" /> : <Crown className="w-4 h-4" />}
              <span>Add team member</span>
            </button>

            <button
              type="button"
              onClick={onSaveAndContinue}
              disabled={saving}
              className="text-xs sm:text-sm font-semibold text-[#5B21B6] hover:text-[#4C1D95] dark:text-indigo-300 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save and continue'}
            </button>
          </div>
        </div>
      )}

      {/* ADD TEAM MEMBER MODAL */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#ebe5fc] text-[#5B21B6] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Add team member</h3>
                  <p className="text-[11px] text-slate-500">Add a Doctor or Receptionist to your practice</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateMember} className="p-5 space-y-3.5">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setMemberRole('doctor')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                    memberRole === 'doctor'
                      ? 'bg-[#ebe5fc] border-[#5B21B6] text-[#5B21B6]'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}
                >
                  <span>Doctor</span>
                  <span className="text-[10px] opacity-80">
                    ({doctorLimit === -1 ? 'Unlimited' : `${staffDoctorsCount}/${doctorLimit}`})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMemberRole('receptionist')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                    memberRole === 'receptionist'
                      ? 'bg-[#ebe5fc] border-[#5B21B6] text-[#5B21B6]'
                      : 'bg-white border-slate-300 text-slate-600'
                  }`}
                >
                  <span>Receptionist</span>
                  <span className="text-[10px] opacity-80">
                    ({receptionistLimit === -1 ? 'Unlimited' : `${receptionistsCount}/${receptionistLimit}`})
                  </span>
                </button>
              </div>

              {!isSelectedRoleAllowed && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    {memberRole === 'doctor'
                      ? `Doctor limit (${staffDoctorsCount}/${doctorLimit}) reached on ${teamPlan?.planLabel || 'your plan'}.`
                      : `Receptionist limit (${receptionistsCount}/${receptionistLimit}) reached on ${teamPlan?.planLabel || 'your plan'}.`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {memberRole === 'doctor' && canAddReceptionist && (
                      <button
                        type="button"
                        onClick={() => setMemberRole('receptionist')}
                        className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                      >
                        Add Receptionist instead
                      </button>
                    )}
                    {memberRole === 'receptionist' && canAddDoctor && (
                      <button
                        type="button"
                        onClick={() => setMemberRole('doctor')}
                        className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                      >
                        Add Doctor instead
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddModal(false);
                        if (onOpenUpgradeModal) onOpenUpgradeModal();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#5B21B6] text-white font-semibold hover:bg-[#4C1D95] cursor-pointer"
                    >
                      Upgrade Plan
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Full name *
                  </label>
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder={memberRole === 'doctor' ? 'e.g. Dr. Priya Sharma' : 'e.g. Anjali Verma'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                  />
                </div>
                {memberRole === 'doctor' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                      Specialization *
                    </label>
                    <input
                      type="text"
                      value={memberSpec}
                      onChange={(e) => setMemberSpec(e.target.value)}
                      placeholder="e.g. Dental Surgeon"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Mobile No.
                  </label>
                  <input
                    type="tel"
                    value={memberPhone}
                    onChange={(e) => setMemberPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="staff@clinic.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={localSaving}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {localSaving ? 'Adding...' : 'Save Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW MEMBER PROFILE MODAL */}
      {viewingMember && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setViewingMember(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700 bg-gradient-to-r from-[#ebe5fc]/60 to-white dark:from-indigo-950/40 dark:to-gray-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full bg-[#5B21B6] text-white flex items-center justify-center text-sm font-bold shrink-0">
                  {getInitials(viewingMember.name)}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {viewingMember.name}
                  </h3>
                  <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md bg-[#ebe5fc] text-[#5B21B6] text-[11px] font-semibold">
                    {viewingMember.roleLabel}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingMember(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200/70 dark:border-gray-700">
                  <p className="text-slate-400 font-medium">Email</p>
                  <p className="text-slate-800 dark:text-white font-semibold mt-0.5 truncate">
                    {viewingMember.email || 'Not provided'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200/70 dark:border-gray-700">
                  <p className="text-slate-400 font-medium">Mobile No.</p>
                  <p className="text-slate-800 dark:text-white font-semibold mt-0.5">
                    {viewingMember.phone || 'Not provided'}
                  </p>
                </div>
                {viewingMember.specialization && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200/70 dark:border-gray-700">
                    <p className="text-slate-400 font-medium">Specialization</p>
                    <p className="text-slate-800 dark:text-white font-semibold mt-0.5">
                      {viewingMember.specialization}
                    </p>
                  </div>
                )}
                {viewingMember.qualification && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200/70 dark:border-gray-700">
                    <p className="text-slate-400 font-medium">Qualification</p>
                    <p className="text-slate-800 dark:text-white font-semibold mt-0.5">
                      {viewingMember.qualification}
                    </p>
                  </div>
                )}
                {viewingMember.shift && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200/70 dark:border-gray-700">
                    <p className="text-slate-400 font-medium">Shift</p>
                    <p className="text-slate-800 dark:text-white font-semibold mt-0.5">
                      {viewingMember.shift}
                    </p>
                  </div>
                )}
                {viewingMember.address && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200/70 dark:border-gray-700">
                    <p className="text-slate-400 font-medium">Address</p>
                    <p className="text-slate-800 dark:text-white font-semibold mt-0.5">
                      {viewingMember.address}
                    </p>
                  </div>
                )}
              </div>

              {viewingMember.notes && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200/70 dark:border-gray-700 text-xs">
                  <p className="text-slate-400 font-medium mb-1">Additional Details / Notes</p>
                  <p className="text-slate-700 dark:text-gray-200 whitespace-pre-wrap">{viewingMember.notes}</p>
                </div>
              )}

              {!viewingMember.isOwner && (
                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-slate-700 dark:text-gray-200">Assigned Services</p>
                  <div className="flex flex-wrap gap-1.5">
                    {viewingMember.serviceAccessMode === 'specific' && viewingMember.allowedServices?.length > 0 ? (
                      viewingMember.allowedServices.map((srv) => (
                        <span key={srv} className="px-2.5 py-1 rounded-lg bg-[#ebe5fc] text-[#5B21B6] font-semibold">
                          {srv}
                        </span>
                      ))
                    ) : viewingMember.serviceAccessMode === 'inherit' &&
                      teamSettings?.serviceAccessMode === 'specific' &&
                      teamSettings?.allowedServices?.length > 0 ? (
                      teamSettings.allowedServices.map((srv) => (
                        <span key={srv} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                          {srv} (Clinic Default)
                        </span>
                      ))
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                        All services
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => setViewingMember(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingMember;
                    setViewingMember(null);
                    handleOpenMemberEdit(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MEMBER PROFILE MODAL */}
      {editingMember && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingMember(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#ebe5fc] text-[#5B21B6] flex items-center justify-center font-bold text-xs">
                  {getInitials(editForm.name || editingMember.name)}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Edit Team Member Profile
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Update details, notes, services &amp; individual permissions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMemberEdit} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Role / Designation
                  </label>
                  <input
                    type="text"
                    value={editForm.role}
                    onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
                    disabled={editingMember.isOwner}
                    placeholder="e.g. Senior Dentist, Receptionist, Coordinator"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6] disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Mobile No.
                  </label>
                  <input
                    type="tel"
                    value={editForm.phone}
                    onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="member@clinic.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                  />
                </div>

                {editingMember.memberType === 'doctor' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                        Specialization
                      </label>
                      <input
                        type="text"
                        value={editForm.specialization}
                        onChange={(e) => setEditForm((p) => ({ ...p, specialization: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                        Qualification
                      </label>
                      <input
                        type="text"
                        value={editForm.qualification}
                        onChange={(e) => setEditForm((p) => ({ ...p, qualification: e.target.value }))}
                        placeholder="e.g. BDS, MDS"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                      />
                    </div>
                  </>
                )}

                {editingMember.memberType === 'receptionist' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                      Shift
                    </label>
                    <select
                      value={editForm.shift}
                      onChange={(e) => setEditForm((p) => ({ ...p, shift: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                    >
                      <option value="Morning">Morning</option>
                      <option value="Afternoon">Afternoon</option>
                      <option value="Night">Night</option>
                      <option value="Rotating">Rotating</option>
                    </select>
                  </div>
                )}

                <div className={editingMember.memberType === 'doctor' ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Address
                  </label>
                  <input
                    type="text"
                    value={editForm.address}
                    onChange={(e) => setEditForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Street, city, pin..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                  Additional Details / Notes (anything else about this team member)
                </label>
                <textarea
                  rows={3}
                  value={editForm.notes}
                  onChange={(e) => setEditForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Write experience, responsibilities, emergency contact, joining remarks, or anything else..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6] resize-none"
                />
              </div>

              {!editingMember.isOwner && (
                <>
                  {/* Individual Services Override */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-gray-700">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="text-xs font-semibold text-slate-800 dark:text-white">
                        Services Access
                      </label>
                      <select
                        value={editForm.serviceAccessMode}
                        onChange={(e) => setEditForm((p) => ({ ...p, serviceAccessMode: e.target.value }))}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-gray-600 text-xs font-medium bg-white dark:bg-gray-900 outline-none focus:border-[#5B21B6]"
                      >
                        <option value="inherit">Use Clinic Default Services</option>
                        <option value="all">All Services</option>
                        <option value="specific">Specific Services Only</option>
                      </select>
                    </div>
                    {editForm.serviceAccessMode === 'specific' && (
                      <ServicesMultiSelect
                        mode="specific"
                        selectedServices={editForm.allowedServices}
                        availableServices={servicesList}
                        onChangeMode={(m) => setEditForm((p) => ({ ...p, serviceAccessMode: m }))}
                        onChangeServices={(srv) => setEditForm((p) => ({ ...p, allowedServices: srv }))}
                      />
                    )}
                  </div>

                  {/* Individual Permissions Override */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-gray-700">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-white">
                          Individual Permissions
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Override clinic defaults for this member (e.g. Delete Patient, Edit Bill, Expenses, Analytics, Get Started)
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#5B21B6] cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={editForm.useCustomPermissions}
                          onChange={(e) =>
                            setEditForm((p) => ({
                              ...p,
                              useCustomPermissions: e.target.checked,
                              permissions: mergeTeamPermissions(teamSettings?.defaultPermissions, p.permissions),
                            }))
                          }
                          className="accent-[#5B21B6] rounded"
                        />
                        <span>Customize</span>
                      </label>
                    </div>

                    {editForm.useCustomPermissions && (
                      <PermissionsMatrix
                        compact
                        value={editForm.permissions}
                        onChange={(next) => setEditForm((p) => ({ ...p, permissions: next }))}
                      />
                    )}
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={localSaving}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {localSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamOnboardingSection;
