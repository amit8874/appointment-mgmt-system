import React, { useState, useEffect } from 'react';
import { superAdminApi } from '../../services/api';
import { useNavigate } from 'react-router-dom';
import { StatCardSkeleton, TableSkeleton } from '../../components/Shared/DashboardSkeletons';

const Organizations = () => {
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [stats, setStats] = useState({
    all: 0,
    expired: 0,
    deactivated: 0,
    activated: 0,
    new: 0,
    trialActive: 0,
    free: 0,
    upgraded: 0
  });
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({ status: '', search: '', includeBranches: 'false', page: 1 });
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, currentPage: 1 });
  const [processingId, setProcessingId] = useState(null);
  const [showTrialModal, setShowTrialModal] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [newTrialEndDate, setNewTrialEndDate] = useState('');
  const [isUpdatingTrial, setIsUpdatingTrial] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState('basic');
  const [selectedDuration, setSelectedDuration] = useState(1);
  const [startDateOption, setStartDateOption] = useState('today');
  const [customStartDate, setCustomStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedAiPlan, setSelectedAiPlan] = useState('keep');
  const [aiExtraMinutes, setAiExtraMinutes] = useState('');
  const [isUpdatingAiOnly, setIsUpdatingAiOnly] = useState(false);
  const [controlMode, setControlMode] = useState('simple_plan'); // simple_plan | plan_with_ai | ai_only | extra_minutes | revoke_ai

  // Delete Organization States
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [orgToDelete, setOrgToDelete] = useState(null);
  const [confirmDeleteInput, setConfirmDeleteInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchStats();
  }, []);

  useEffect(() => {
    fetchOrganizations();
  }, [filters]);

  const fetchStats = async () => {
    try {
      setStatsLoading(true);
      const data = await superAdminApi.getOrganizationStats();
      setStats(data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    } finally {
      setStatsLoading(false);
    }
  };

  const fetchOrganizations = async () => {
    try {
      setLoading(true);
      const data = await superAdminApi.getOrganizations(filters);
      setOrganizations(data.organizations || []);
      setPagination({
        total: data.total || 0,
        totalPages: data.totalPages || 1,
        currentPage: data.currentPage || 1,
      });
    } catch (err) {
      setError(err.message || 'Failed to load organizations');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (orgId, newStatus) => {
    try {
      setProcessingId(orgId);
      await superAdminApi.updateOrganizationStatus(orgId, newStatus);
      fetchOrganizations();
      fetchStats();
    } catch (err) {
      alert('Failed to update status: ' + err.message);
    } finally {
      setProcessingId(null);
    }
  };
  
  const handleUpdateTrial = async (e) => {
    e.preventDefault();
    if (!selectedOrg || !newTrialEndDate) return;
    
    try {
      setIsUpdatingTrial(true);
      await superAdminApi.updateTrialPeriod(selectedOrg._id, newTrialEndDate);
      setShowTrialModal(false);
      fetchOrganizations();
      fetchStats();
      alert('Trial period updated successfully');
    } catch (err) {
      alert('Failed to update trial period: ' + err.message);
    } finally {
      setIsUpdatingTrial(false);
    }
  };

  const handleUpdatePlan = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedOrg || !selectedPlan) return;

    const isWithAi = controlMode === 'plan_with_ai';
    if (isWithAi && !['ai_basic', 'ai_standard', 'ai_premium'].includes(selectedAiPlan)) {
      alert('Please select an Oviaan AI model (Basic, Standard, or Premium) for Plan + AI Upgrade.');
      return;
    }

    try {
      setIsUpdatingPlan(true);
      await superAdminApi.updateOrganizationPlan(selectedOrg._id, {
        plan: selectedPlan,
        durationYears: selectedDuration,
        startDateOption,
        customStartDate: startDateOption === 'custom' ? customStartDate : undefined,
        aiPlan: isWithAi ? selectedAiPlan : 'keep',
        aiExtraMinutes: isWithAi ? Number(aiExtraMinutes) || 0 : 0,
      });
      setShowPlanModal(false);
      fetchOrganizations();
      fetchStats();
      alert(
        isWithAi
          ? `Upgraded ${selectedOrg.name} to ${selectedPlan.toUpperCase()} + ${selectedAiPlan.replace('ai_', 'AI ').toUpperCase()}`
          : `Upgraded ${selectedOrg.name} to simple ${selectedPlan.toUpperCase()} Software Plan`
      );
    } catch (err) {
      alert('Failed to upgrade plan: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsUpdatingPlan(false);
    }
  };

  const handleUpdateAiOnly = async () => {
    if (!selectedOrg) return;

    let payload;
    if (controlMode === 'revoke_ai') {
      if (!window.confirm(`Take back & block Oviaan AI Agent for "${selectedOrg.name}"?\n\nTheir Software Plan will stay active, and AI access + remaining AI minutes will be blocked immediately.`)) {
        return;
      }
      payload = { aiPlan: 'none', aiExtraMinutes: 0 };
    } else if (controlMode === 'extra_minutes') {
      const extraMins = Math.max(0, Number(aiExtraMinutes) || 0);
      if (extraMins <= 0) {
        alert('Please enter extra AI minutes to grant (e.g., 60 or 200).');
        return;
      }
      payload = { aiPlan: 'keep', aiExtraMinutes: extraMins };
    } else {
      if (!['ai_basic', 'ai_standard', 'ai_premium'].includes(selectedAiPlan)) {
        alert('Please choose an AI tier (AI Basic, AI Standard, or AI Premium).');
        return;
      }
      payload = {
        aiPlan: selectedAiPlan,
        durationYears: selectedDuration,
        startDateOption,
        customStartDate: startDateOption === 'custom' ? customStartDate : undefined,
        aiExtraMinutes: Math.max(0, Number(aiExtraMinutes) || 0),
      };
    }

    try {
      setIsUpdatingAiOnly(true);
      const res = await superAdminApi.updateOrganizationAiAccess(selectedOrg._id, payload);
      setShowPlanModal(false);
      fetchOrganizations();
      fetchStats();
      alert(res?.message || 'Oviaan AI control applied successfully.');
    } catch (err) {
      alert('Failed to update AI access: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsUpdatingAiOnly(false);
    }
  };

  const handleQuickRevokeAi = async (e, org) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (
      !window.confirm(
        `Take back & block Oviaan AI access for "${org.name}"?\n\nTheir Software Plan remains unchanged, and Oviaan AI Agent will be blocked immediately.`
      )
    ) {
      return;
    }
    try {
      setProcessingId(org._id);
      const res = await superAdminApi.updateOrganizationAiAccess(org._id, { aiPlan: 'none', aiExtraMinutes: 0 });
      fetchOrganizations();
      fetchStats();
      alert(res?.message || `Oviaan AI blocked for ${org.name}.`);
    } catch (err) {
      alert('Failed to block AI access: ' + (err.response?.data?.message || err.message));
    } finally {
      setProcessingId(null);
    }
  };

  const handleToggleBillingAccess = async (e, org) => {
    if (e && e.stopPropagation) e.stopPropagation();
    const currentlyAllowed = Boolean(org.features?.allowCustomBillNumbers);
    const nextAllowed = !currentlyAllowed;
    const confirmMsg = nextAllowed
      ? `Grant permission to "${org.name}" to edit & save custom Bill No., Invoice No., and Receipt No.?\n\nUse this if the clinic needs to recreate a deleted bill with its old Bill/Receipt numbers.`
      : `Revoke custom Bill No., Invoice No., and Receipt No. editing access from "${org.name}"?\n\nAlready saved bills will stay intact, and staff will no longer be able to edit Bill/Invoice/Receipt numbers.`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    try {
      setProcessingId(org._id);
      const res = await superAdminApi.updateOrganizationBillingAccess(org._id, nextAllowed);
      setOrganizations(prev =>
        prev.map(item =>
          item._id === org._id
            ? { ...item, features: { ...(item.features || {}), allowCustomBillNumbers: nextAllowed } }
            : item
        )
      );
      alert(res?.message || (nextAllowed ? 'Bill ID editing enabled.' : 'Bill ID editing revoked.'));
    } catch (err) {
      alert('Failed to update bill editing access: ' + (err.response?.data?.message || err.message));
    } finally {
      setProcessingId(null);
    }
  };

  const getUpgradeSummary = () => {
    let start = new Date();
    if (startDateOption === 'current_end') {
      const currentEnd = selectedOrg?.subscriptionId?.endDate;
      if (currentEnd && new Date(currentEnd) > new Date()) {
        start = new Date(currentEnd);
      }
    } else if (startDateOption === 'custom' && customStartDate) {
      const customDate = new Date(customStartDate);
      if (!isNaN(customDate.getTime())) {
        start = customDate;
      }
    }

    const end = new Date(start);
    end.setFullYear(end.getFullYear() + Number(selectedDuration));

    const planName = selectedPlan === 'pro' ? 'Standard' : (selectedPlan === 'enterprise' ? 'Premium' : 'Basic');
    const aiLabelMap = {
      keep: selectedOrg?.aiStatus?.planName ? `Keep Current (${selectedOrg.aiStatus.planName})` : 'Keep Current',
      none: 'No AI (Disabled)',
      ai_basic: 'Oviaan AI Basic (45m/mo)',
      ai_standard: 'Oviaan AI Standard (150m/mo)',
      ai_premium: 'Oviaan AI Premium (450m/mo)',
    };

    return {
      startDateStr: start.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
      endDateStr: end.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
      planName,
      aiPlanLabel: aiLabelMap[selectedAiPlan] || 'Keep Current',
      extraMins: Math.max(0, Number(aiExtraMinutes) || 0),
    };
  };

  const summary = selectedOrg ? getUpgradeSummary() : null;

  const openTrialModal = (e, org) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setSelectedOrg(org);
    
    // Format date for input[type="date"] (YYYY-MM-DD)
    try {
      const dateStr = org.trialEndDate;
      let dateObj;
      
      if (dateStr && !isNaN(new Date(dateStr).getTime())) {
        dateObj = new Date(dateStr);
      } else {
        dateObj = new Date();
      }
      
      setNewTrialEndDate(dateObj.toISOString().split('T')[0]);
    } catch (err) {
      console.error('Date parsing error:', err);
      // Fallback to today if parsing fails
      setNewTrialEndDate(new Date().toISOString().split('T')[0]);
    }
    
    setShowTrialModal(true);
  };

  const openPlanModal = (e, org, initialMode = 'simple_plan') => {
    if (e && e.stopPropagation) e.stopPropagation();
    setSelectedOrg(org);
    const curPlan = org.subscriptionId?.plan;
    setSelectedPlan(['basic', 'pro', 'enterprise'].includes(curPlan) ? curPlan : 'basic');
    setSelectedDuration(1);
    setStartDateOption('today');
    setCustomStartDate(new Date().toISOString().split('T')[0]);
    const curAi = org.aiStatus?.plan;
    setSelectedAiPlan(['ai_basic', 'ai_standard', 'ai_premium'].includes(curAi) ? curAi : 'ai_basic');
    setAiExtraMinutes('');
    setControlMode(initialMode);
    setShowPlanModal(true);
  };

  const openDeleteModal = (e, org) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setOrgToDelete(org);
    setConfirmDeleteInput('');
    setShowDeleteModal(true);
  };

  const handleDeleteOrganization = async () => {
    if (!orgToDelete) return;
    if (confirmDeleteInput.trim().toLowerCase() !== orgToDelete.name.trim().toLowerCase()) {
      alert(`Please type "${orgToDelete.name}" accurately to confirm permanent deletion.`);
      return;
    }

    try {
      setIsDeleting(true);
      await superAdminApi.deleteOrganization(orgToDelete._id);
      alert(`Organization "${orgToDelete.name}" and all associated data have been permanently deleted.`);
      setShowDeleteModal(false);
      setOrgToDelete(null);
      fetchOrganizations();
      fetchStats();
    } catch (err) {
      alert('Failed to delete organization: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsDeleting(false);
    }
  };

  const getDisplayStatus = (org) => {
    // Check trial status first
    if (org.isTrialActive === false && org.status !== 'active') {
      return 'Trial Expired';
    }
    if (org.status === 'trial') {
      return 'Trial Active';
    }
    if (org.status === 'active') {
      return 'Upgraded';
    }
    if (org.status === 'inactive' || org.status === 'suspended') {
      return 'Deactivated';
    }
    return org.status || 'Unknown';
  };

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'Upgraded':
      case 'Active':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'Deactivated':
        return 'bg-red-100 text-red-800 border-red-200';
      case 'Trial Active':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'Trial Expired':
        return 'bg-orange-100 text-orange-800 border-orange-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  if (loading && organizations.length === 0) {
    return (
      <div className="min-h-screen bg-gray-50 p-8">
        <div className="max-w-7xl mx-auto space-y-8">
            <div className="flex justify-between items-center">
                <div className="space-y-2">
                    <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
                    <div className="h-4 w-48 bg-slate-100 rounded animate-pulse" />
                </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
                {[1, 2, 3, 4, 5, 6, 7, 8].map(i => <StatCardSkeleton key={i} />)}
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <TableSkeleton rows={10} cols={6} />
            </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Organizations Management</h1>
            <p className="text-gray-500 mt-1">Manage and control organization access</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => navigate('/superadmin/manage-organizations')}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition shadow-sm flex items-center gap-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path d="M10 12a2 2 0 100-4 2 2 0 000 4z" />
                <path fillRule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clipRule="evenodd" />
              </svg>
              View Credentials
            </button>
            <button
              onClick={() => navigate('/superadmin/dashboard')}
              className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition shadow-sm flex items-center gap-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clipRule="evenodd" />
              </svg>
              Back
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 mb-8">
          {[
            { id: '', label: 'All', count: stats.all, color: 'indigo', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            )},
            { id: 'expired', label: 'Expired', count: stats.expired, color: 'orange', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )},
            { id: 'inactive', label: 'Deactivated', count: stats.deactivated, color: 'red', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
              </svg>
            )},
            { id: 'active', label: 'Activated', count: stats.activated, color: 'green', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )},
            { id: 'new', label: 'New', count: stats.new, color: 'teal', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )},
            { id: 'trial', label: 'Trial Active', count: stats.trialActive, color: 'amber', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            )},
            { id: 'free', label: 'Free', count: stats.free, color: 'slate', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            )},
            { id: 'upgraded', label: 'Upgraded', count: stats.upgraded, color: 'purple', icon: (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-7.714 2.143L11 21l-2.286-6.857L1 12l7.714-2.143L11 3z" />
              </svg>
            )}
          ].map((stat) => {
            const colors = {
              indigo: { border: 'border-indigo-500', bg: 'bg-indigo-50', ring: 'ring-indigo-500/20', iconBg: 'bg-indigo-100', iconText: 'text-indigo-600', text: 'text-indigo-700', subBg: 'bg-indigo-500/5' },
              orange: { border: 'border-orange-500', bg: 'bg-orange-50', ring: 'ring-orange-500/20', iconBg: 'bg-orange-100', iconText: 'text-orange-600', text: 'text-orange-700', subBg: 'bg-orange-500/5' },
              red: { border: 'border-red-500', bg: 'bg-red-50', ring: 'ring-red-500/20', iconBg: 'bg-red-100', iconText: 'text-red-600', text: 'text-red-700', subBg: 'bg-red-500/5' },
              green: { border: 'border-green-500', bg: 'bg-green-50', ring: 'ring-green-500/20', iconBg: 'bg-green-100', iconText: 'text-green-600', text: 'text-green-700', subBg: 'bg-green-500/5' },
              teal: { border: 'border-teal-500', bg: 'bg-teal-50', ring: 'ring-teal-500/20', iconBg: 'bg-teal-100', iconText: 'text-teal-600', text: 'text-teal-700', subBg: 'bg-teal-500/5' },
              amber: { border: 'border-amber-500', bg: 'bg-amber-50', ring: 'ring-amber-500/20', iconBg: 'bg-amber-100', iconText: 'text-amber-600', text: 'text-amber-700', subBg: 'bg-amber-500/5' },
              slate: { border: 'border-slate-500', bg: 'bg-slate-50', ring: 'ring-slate-500/20', iconBg: 'bg-slate-100', iconText: 'text-slate-600', text: 'text-slate-700', subBg: 'bg-slate-500/5' },
              purple: { border: 'border-purple-500', bg: 'bg-purple-50', ring: 'ring-purple-500/20', iconBg: 'bg-purple-100', iconText: 'text-purple-600', text: 'text-purple-700', subBg: 'bg-purple-500/5' }
            };
            const c = colors[stat.color];
            const isActive = filters.status === stat.id;

            return (
              <button
                key={stat.id}
                onClick={() => setFilters({ ...filters, status: stat.id, page: 1 })}
                className={`relative overflow-hidden group p-4 rounded-2xl border transition-all duration-300 ${
                  isActive 
                    ? `${c.border} ${c.bg} shadow-md ring-2 ${c.ring}`
                    : 'border-white bg-white hover:border-gray-200 shadow-sm hover:shadow-md'
                }`}
              >
                <div className={`p-2 rounded-xl ${c.iconBg} ${c.iconText} inline-block mb-2 group-hover:scale-110 transition-transform duration-300`}>
                  {stat.icon}
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">{stat.label}</span>
                  <span className={`text-2xl font-black ${isActive ? c.text : 'text-gray-900'}`}>
                    {statsLoading ? '...' : (stat.count || 0)}
                  </span>
                </div>
                <div className={`absolute -right-2 -bottom-2 w-12 h-12 ${c.subBg} rounded-full group-hover:scale-150 transition-transform duration-500`}></div>
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="relative">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
              </svg>
              <input
                type="text"
                placeholder="Search organizations..."
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <select
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Deactivated</option>
              <option value="suspended">Suspended</option>
              <option value="trial">Trial Active</option>
              <option value="expired">Trial Expired</option>
              <option value="new">New</option>
              <option value="free">Free Plan</option>
              <option value="upgraded">Paid Plan</option>
            </select>
            <select
              value={filters.includeBranches}
              onChange={(e) => setFilters({ ...filters, includeBranches: e.target.value, page: 1 })}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-medium text-sm text-gray-700"
            >
              <option value="false">Parent Clinics Only (Default)</option>
              <option value="true">Include All Branches</option>
            </select>
            <div className="flex items-center justify-end">
              <span className="text-sm font-semibold text-gray-600">
                Total: {pagination.total} Organization{pagination.total !== 1 ? 's' : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Organizations Table */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Organization Name</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Email</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Plan & AI Access</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Start Date</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Expiry / End Date</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Activation Control</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {organizations.map((org) => {
                  const displayStatus = getDisplayStatus(org);
                  const isActive = displayStatus === 'Upgraded' || displayStatus === 'Active';
                  const isProcessing = processingId === org._id;
                  
                  return (
                    <tr key={org._id} className="hover:bg-gray-50 transition">
                      <td className="px-6 py-4">
                        <div className="flex items-center">
                          <div className="h-10 w-10 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold text-sm">
                            {org.name?.charAt(0).toUpperCase() || 'O'}
                          </div>
                          <div className="ml-4">
                            <div className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                              {org.name}
                              {(org.isBranch || org.parentOrganizationId) && (
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-100 text-blue-700 rounded-full border border-blue-200" title={`Branch of ${org.parentOrganizationId?.name || 'Main Clinic'}`}>
                                  Branch of {org.parentOrganizationId?.name || 'Main Clinic'}
                                </span>
                              )}
                            </div>
                            {org.branches && org.branches.length > 0 && (
                              <div className="text-[11px] text-indigo-600 font-semibold mt-0.5 flex items-center gap-1">
                                <span className="bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                                  🏢 {org.branches.length} Branch{org.branches.length > 1 ? 'es' : ''}: {org.branches.map(b => b.name).join(', ')}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm text-gray-500">{org.email}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex w-fit items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {org.subscriptionId?.plan === 'pro'
                              ? 'Standard Plan'
                              : org.subscriptionId?.plan === 'enterprise'
                                ? 'Premium Plan'
                                : org.subscriptionId?.plan === 'basic'
                                  ? 'Basic Plan'
                                  : 'Free Trial'}
                          </span>
                          {org.aiStatus && org.aiStatus.plan !== 'none' && org.aiStatus.status !== 'inactive' && !org.aiStatus.isBlockedByAdmin ? (
                            <span
                              className={`inline-flex w-fit items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                org.aiStatus.capabilityTier === 'ai_premium'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : org.aiStatus.capabilityTier === 'ai_standard'
                                    ? 'bg-cyan-50 text-cyan-700 border-cyan-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {org.aiStatus.planName} • {org.aiStatus.remainingMinutes ?? 0}m left
                            </span>
                          ) : org.aiStatus?.isBlockedByAdmin ? (
                            <span className="inline-flex w-fit items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              AI Blocked by Admin
                            </span>
                          ) : (
                            <span className="inline-flex w-fit items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-gray-100 text-gray-500 border border-gray-200">
                              No AI Active
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm text-gray-900">
                          {formatDate(org.status === 'trial' ? org.trialStartDate : (org.subscriptionId?.startDate || org.trialStartDate))}
                        </div>
                        <div className="text-[10px] uppercase font-bold text-gray-400">
                          {org.status === 'trial' ? 'Trial Start' : 'Upgrade Start'}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm font-bold text-indigo-600">
                          {formatDate(org.status === 'trial' ? org.trialEndDate : (org.subscriptionId?.endDate || org.subscriptionId?.nextBillingDate))}
                        </div>
                        <div className="text-[10px] uppercase font-bold text-gray-400">
                          {org.status === 'trial' ? 'Trial End Date' : 'Upgrade End Date'}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${getStatusBadgeClass(displayStatus)}`}>
                          {displayStatus}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          {isActive ? (
                            <button
                              onClick={() => handleStatusChange(org._id, 'inactive')}
                              disabled={isProcessing}
                              className="inline-flex items-center px-3 py-1.5 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition text-sm font-medium disabled:opacity-50"
                            >
                              {isProcessing ? (
                                <svg className="animate-spin h-4 w-4 mr-1" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                              ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1" viewBox="0 0 20 20" fill="currentColor">
                                  <path fillRule="evenodd" d="M13.477 14.89A6 6 0 019.08 14.89l8.363 3.78-3.78 8.363-8.364-3.78zM10 16a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
                                </svg>
                              )}
                              Deactivate
                            </button>
                          ) : (
                            <button
                              onClick={() => handleStatusChange(org._id, 'active')}
                              disabled={isProcessing}
                              className="inline-flex items-center px-3 py-1.5 bg-green-50 text-green-600 rounded-lg hover:bg-green-100 transition text-sm font-medium disabled:opacity-50"
                            >
                              {isProcessing ? (
                                <svg className="animate-spin h-4 w-4 mr-1" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                              ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1" viewBox="0 0 20 20" fill="currentColor">
                                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                </svg>
                              )}
                              Activate
                            </button>
                          )}
                          
                          <button
                            type="button"
                            onClick={(e) => openTrialModal(e, org)}
                            className="inline-flex items-center px-3 py-1.5 bg-indigo-50 text-indigo-600 rounded-lg hover:bg-indigo-100 transition text-sm font-medium"
                            title="Adjust Trial Period"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clipRule="evenodd" />
                            </svg>
                            Edit Trial
                          </button>
                          
                          <button
                            type="button"
                            onClick={(e) => openPlanModal(e, org, 'simple_plan')}
                            className="inline-flex items-center px-3 py-1.5 bg-amber-50 text-amber-700 rounded-lg hover:bg-amber-100 transition text-sm font-medium border border-amber-200"
                            title="Manage Software Plan, AI Model, Extra Minutes & Block AI"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                              <path fillRule="evenodd" d="M10 2a8 8 0 100 16 8 8 0 000-16zM5 10a5 5 0 1110 0 5 5 0 01-10 0z" clipRule="evenodd" />
                            </svg>
                            Plan & AI
                          </button>

                          {org.aiStatus && org.aiStatus.plan !== 'none' && org.aiStatus.status !== 'inactive' && !org.aiStatus.isBlockedByAdmin && (
                            <button
                              type="button"
                              onClick={(e) => handleQuickRevokeAi(e, org)}
                              disabled={isProcessing}
                              className="inline-flex items-center px-2.5 py-1.5 bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100 transition text-xs font-bold border border-rose-200 disabled:opacity-50"
                              title="Immediately Take Back & Block Oviaan AI Agent for this clinic"
                            >
                              Block AI
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => handleToggleBillingAccess(e, org)}
                            disabled={isProcessing}
                            className={`inline-flex items-center px-2.5 py-1.5 rounded-lg transition text-xs font-bold border disabled:opacity-50 ${
                              org.features?.allowCustomBillNumbers
                                ? 'bg-teal-50 text-teal-800 border-teal-300 hover:bg-teal-100'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                            title={
                              org.features?.allowCustomBillNumbers
                                ? 'Bill/Invoice/Receipt No. editing is ON for this clinic. Click to REVOKE access.'
                                : 'Grant this clinic permission to edit Bill No., Invoice No., and Receipt No.'
                            }
                          >
                            {org.features?.allowCustomBillNumbers ? 'Bill ID Edit: ON' : 'Allow Bill Edit'}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => openDeleteModal(e, org)}
                            disabled={isProcessing}
                            className="inline-flex items-center px-3 py-1.5 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition text-sm font-medium border border-red-200"
                            title="Permanently Delete Organization"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                            </svg>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          
          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="bg-white px-6 py-4 border-t border-gray-200 flex items-center justify-between">
              <div className="text-sm text-gray-500">
                Showing page {pagination.currentPage} of {pagination.totalPages}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                  disabled={filters.page === 1}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <button
                  onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                  disabled={filters.page >= pagination.totalPages}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Trial Update Modal */}
      {showTrialModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-x-hidden overflow-y-auto outline-none focus:outline-none">
          {/* Enhanced Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-md transition-opacity z-[10000]" 
            onClick={() => setShowTrialModal(false)}
          ></div>
          
          {/* Modal Content */}
          <div className="relative w-full max-w-lg mx-auto z-[10001] transform transition-all duration-300">
            <div className="bg-white rounded-3xl shadow-2xl border border-white/20 overflow-hidden">
              <div className="p-8">
                <div className="flex items-center gap-5 mb-8">
                  <div className="flex-shrink-0 flex items-center justify-center h-14 w-14 rounded-2xl bg-indigo-50 shadow-inner">
                    <svg className="h-7 w-7 text-indigo-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-2xl font-extrabold text-gray-900 tracking-tight" id="modal-title">
                      Adjust Trial Period
                    </h3>
                    <p className="text-gray-500 font-medium">
                      Managing trial for <span className="text-indigo-600 font-bold">{selectedOrg?.name}</span>
                    </p>
                  </div>
                </div>
                
                <div className="space-y-6">
                  <div className="group">
                    <label className="block text-sm font-bold text-gray-700 mb-2 transition-colors group-focus-within:text-indigo-600">
                      New Trial Expiration Date
                    </label>
                    <div className="relative">
                      <input
                        type="date"
                        value={newTrialEndDate}
                        onChange={(e) => setNewTrialEndDate(e.target.value)}
                        className="w-full px-5 py-4 bg-gray-50 border-2 border-gray-100 rounded-2xl focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none font-semibold text-gray-900"
                      />
                    </div>
                  </div>

                  <div className="p-4 bg-blue-50/80 rounded-2xl border border-blue-100 flex gap-3">
                    <div className="h-6 w-6 mt-0.5 flex-shrink-0 bg-blue-500 rounded-full flex items-center justify-center">
                      <svg className="h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <p className="text-sm text-blue-800 leading-relaxed font-medium">
                      Extending the date beyond today will <span className="font-bold underline">reactivate</span> the organization. Shortening it will expire the account immediately.
                    </p>
                  </div>
                </div>
              </div>
              
              <div className="bg-gray-50/80 px-8 py-5 flex flex-row-reverse gap-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={(e) => handleUpdateTrial(e)}
                  disabled={isUpdatingTrial}
                  className="inline-flex justify-center rounded-2xl px-8 py-3.5 bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-500/20 transition-all shadow-xl shadow-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed group"
                >
                  {isUpdatingTrial ? (
                    <span className="flex items-center gap-2">
                      <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4" />
                      </svg>
                      Updating...
                    </span>
                  ) : 'Confirm Schedule'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTrialModal(false)}
                  className="inline-flex justify-center rounded-2xl px-8 py-3.5 bg-white text-sm font-bold text-gray-700 border border-gray-200 hover:bg-gray-50 focus:outline-none transition-colors"
                >
                  Discard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Plan Upgrade Modal */}
      {showPlanModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-x-hidden overflow-y-auto outline-none focus:outline-none">
          <div 
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-md transition-opacity z-[10000]" 
            onClick={() => setShowPlanModal(false)}
          ></div>
          
          <div className="relative w-full max-w-xl mx-auto z-[10001] transform transition-all duration-300 my-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-white/20 overflow-hidden max-h-[92vh] flex flex-col">
              {/* Scrollable Content Container */}
              <div className="p-6 overflow-y-auto flex-1 space-y-4">
                <div className="flex items-center justify-between gap-4 mb-2">
                  <div className="flex items-center gap-3">
                    <div className="flex-shrink-0 flex items-center justify-center h-10 w-10 rounded-xl bg-amber-50 shadow-inner">
                      <svg className="h-5 w-5 text-amber-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-xl font-extrabold text-gray-900 tracking-tight">
                        SuperAdmin Plan & AI Control
                      </h3>
                      <p className="text-gray-500 font-medium text-xs">
                        Managing <span className="text-amber-600 font-bold">{selectedOrg?.name}</span>
                      </p>
                    </div>
                  </div>
                  {selectedOrg?.aiStatus && (
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                        selectedOrg.aiStatus.isBlockedByAdmin
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : selectedOrg.aiStatus.plan === 'none' || selectedOrg.aiStatus.status === 'inactive'
                            ? 'bg-gray-50 border-gray-200 text-gray-600'
                            : 'bg-cyan-50 border-cyan-200 text-cyan-800'
                      }`}
                    >
                      AI: {selectedOrg.aiStatus.planName || 'None'}
                      {selectedOrg.aiStatus.eligible ? ` (${selectedOrg.aiStatus.remainingMinutes ?? 0}m)` : ''}
                    </span>
                  )}
                </div>

                {/* 5 Explicit SuperAdmin Control Modes */}
                <div>
                  <label className="block text-[10px] font-extrabold text-gray-500 mb-1.5 uppercase tracking-wider">
                    Choose Action
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {[
                      { id: 'simple_plan', label: 'Simple Plan', sub: 'Software Only' },
                      { id: 'plan_with_ai', label: 'Plan + AI', sub: 'Both Together' },
                      { id: 'ai_only', label: 'Only AI', sub: 'AI Model Only' },
                      { id: 'extra_minutes', label: 'Extra Mins', sub: '+Voice Time' },
                      { id: 'revoke_ai', label: 'Take Back AI', sub: 'Block AI' },
                    ].map((mode) => {
                      const active = controlMode === mode.id;
                      const isDanger = mode.id === 'revoke_ai';
                      return (
                        <button
                          type="button"
                          key={mode.id}
                          onClick={() => setControlMode(mode.id)}
                          className={`py-2 px-2 rounded-xl border-2 text-center transition-all ${
                            active
                              ? isDanger
                                ? 'border-rose-600 bg-rose-50 text-rose-800 ring-2 ring-rose-500/20'
                                : 'border-indigo-600 bg-indigo-50 text-indigo-900 ring-2 ring-indigo-500/20'
                              : isDanger
                                ? 'border-rose-200 bg-white text-rose-600 hover:bg-rose-50/50'
                                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold leading-tight">{mode.label}</div>
                          <div className="text-[9px] opacity-75 mt-0.5">{mode.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                
                <div className="space-y-4">
                  {/* Software Plan Section (Simple Plan & Plan + AI modes) */}
                  {(controlMode === 'simple_plan' || controlMode === 'plan_with_ai') && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                        1. Select Software Plan
                      </label>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { id: 'basic', name: 'Basic', price: '₹599/mo', activeColor: 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50' },
                          { id: 'pro', name: 'Standard', price: '₹799/mo', activeColor: 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50' },
                          { id: 'enterprise', name: 'Premium', price: '₹1,099/mo', activeColor: 'border-purple-500 ring-2 ring-purple-500/20 bg-purple-50' }
                        ].map((plan) => {
                          const isActive = selectedPlan === plan.id;
                          return (
                            <button
                              type="button"
                              key={plan.id}
                              onClick={() => setSelectedPlan(plan.id)}
                              className={`flex flex-col items-center justify-center py-2.5 px-4 rounded-xl border-2 transition-all duration-200 text-center ${
                                isActive ? plan.activeColor : 'border-gray-100 bg-gray-50/50 hover:border-gray-200'
                              }`}
                            >
                              <span className="text-sm font-bold text-gray-900">{plan.name}</span>
                              <span className="text-[11px] text-gray-500 mt-0.5">{plan.price}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Duration & Start Date (Simple Plan, Plan + AI, and Only AI Upgrade) */}
                  {(controlMode === 'simple_plan' || controlMode === 'plan_with_ai' || controlMode === 'ai_only') && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                          {controlMode === 'ai_only' ? '1. AI Validity Duration' : '2. Select Duration'}
                        </label>
                        <div className="grid grid-cols-4 gap-2">
                          {[1, 2, 3, 5].map((years) => {
                            const isActive = selectedDuration === years;
                            return (
                              <button
                                type="button"
                                key={years}
                                onClick={() => setSelectedDuration(years)}
                                className={`py-2 px-3 rounded-lg font-bold transition-all text-center text-xs border-2 ${
                                  isActive 
                                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-100' 
                                    : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                                }`}
                              >
                                {years} {years === 1 ? 'Year' : 'Years'}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">
                          {controlMode === 'ai_only' ? '2. Start Date' : '3. Select Start Date'}
                        </label>
                        <div className="flex flex-col gap-2">
                          <div className="flex gap-2">
                            {[
                              { id: 'today', name: 'Today' },
                              { 
                                id: 'current_end', 
                                name: 'Current Expiry', 
                                disabled:
                                  controlMode === 'ai_only'
                                    ? !selectedOrg?.aiStatus?.expiresAt || new Date(selectedOrg.aiStatus.expiresAt) <= new Date()
                                    : !selectedOrg?.subscriptionId?.endDate || new Date(selectedOrg.subscriptionId.endDate) <= new Date()
                              },
                              { id: 'custom', name: 'Custom Date' }
                            ].map((opt) => {
                              const isActive = startDateOption === opt.id;
                              return (
                                <button
                                  type="button"
                                  key={opt.id}
                                  disabled={opt.disabled}
                                  onClick={() => setStartDateOption(opt.id)}
                                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all text-center border-2 ${
                                    opt.disabled 
                                      ? 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed opacity-55' 
                                      : isActive 
                                        ? 'bg-amber-500 border-amber-500 text-white shadow-sm' 
                                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                                  }`}
                                >
                                  {opt.name}
                                </button>
                              );
                            })}
                          </div>

                          {startDateOption === 'custom' && (
                            <input
                              type="date"
                              value={customStartDate}
                              onChange={(e) => setCustomStartDate(e.target.value)}
                              className="w-full px-3 py-2 bg-gray-50 border-2 border-gray-100 rounded-lg focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all outline-none font-semibold text-xs text-gray-900"
                            />
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  {/* AI Tier Section (Shown BELOW Software Plan in Plan + AI, or standalone in Only AI Upgrade) */}
                  {(controlMode === 'plan_with_ai' || controlMode === 'ai_only') && (
                    <div className="p-4 rounded-xl border-2 border-cyan-200 bg-cyan-50/40 space-y-3">
                      <div>
                        <label className="block text-xs font-extrabold text-cyan-900 uppercase tracking-wider">
                          {controlMode === 'plan_with_ai'
                            ? '4. Select Oviaan AI Agent Tier (Below Plan)'
                            : '3. Select Oviaan AI Agent Tier (Software Plan Untouched)'}
                        </label>
                        <p className="text-[11px] text-cyan-700 mt-0.5">
                          Choose which AI capabilities this clinic unlocks.
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        {[
                          { id: 'ai_basic', name: 'AI Basic', sub: '45m/mo • Intake Only' },
                          { id: 'ai_standard', name: 'AI Standard', sub: '150m/mo • OPD & Billing' },
                          { id: 'ai_premium', name: 'AI Premium', sub: '450m/mo • Full Clinic + BI' },
                        ].map((aiOpt) => {
                          const isActive = selectedAiPlan === aiOpt.id;
                          return (
                            <button
                              type="button"
                              key={aiOpt.id}
                              onClick={() => setSelectedAiPlan(aiOpt.id)}
                              className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-lg border-2 transition-all text-center ${
                                isActive
                                  ? 'border-cyan-600 bg-white text-cyan-900 ring-2 ring-cyan-500/20 shadow-sm'
                                  : 'border-gray-200 bg-white/70 text-gray-700 hover:border-cyan-300'
                              }`}
                            >
                              <span className="text-xs font-bold">{aiOpt.name}</span>
                              <span className="text-[10px] text-gray-500 mt-0.5">{aiOpt.sub}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Extra Minutes Section (Plan + AI, Only AI, or dedicated Extra Minutes mode) */}
                  {(controlMode === 'plan_with_ai' || controlMode === 'ai_only' || controlMode === 'extra_minutes') && (
                    <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2.5">
                      <label className="block text-xs font-extrabold text-emerald-900 uppercase tracking-wider">
                        {controlMode === 'extra_minutes'
                          ? 'Grant Extra AI Voice Minutes (Anytime — Active or Exhausted)'
                          : 'Optional Bonus Extra AI Minutes'}
                      </label>
                      <p className="text-[11px] text-emerald-700">
                        {controlMode === 'extra_minutes'
                          ? `Current AI: ${selectedOrg?.aiStatus?.planName || 'None'} (${selectedOrg?.aiStatus?.remainingMinutes ?? 0} mins left). Extra minutes are added directly so AI works immediately.`
                          : 'Extra minutes stack on top of monthly included minutes.'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="e.g. 60 or 200"
                          value={aiExtraMinutes}
                          onChange={(e) => setAiExtraMinutes(e.target.value)}
                          className="w-40 px-3 py-1.5 bg-white border-2 border-emerald-200 rounded-lg text-xs font-bold text-gray-900 focus:outline-none focus:border-emerald-500"
                        />
                        {[60, 120, 200, 500].map((mins) => (
                          <button
                            type="button"
                            key={mins}
                            onClick={() => setAiExtraMinutes(String((Number(aiExtraMinutes) || 0) + mins))}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 transition"
                          >
                            +{mins} min
                          </button>
                        ))}
                        {Number(aiExtraMinutes) > 0 && (
                          <button
                            type="button"
                            onClick={() => setAiExtraMinutes('')}
                            className="px-2 py-1 text-[11px] font-semibold text-gray-500 hover:text-rose-600"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Take Back / Block AI Mode */}
                  {controlMode === 'revoke_ai' && (
                    <div className="p-4 rounded-xl border-2 border-rose-200 bg-rose-50/70 space-y-2">
                      <h4 className="text-sm font-extrabold text-rose-900">
                        Take Back & Block Oviaan AI Agent
                      </h4>
                      <p className="text-xs text-rose-800 leading-relaxed">
                        If you accidentally gave AI access or want to disable AI for <strong>{selectedOrg?.name}</strong>, this action immediately:
                      </p>
                      <ul className="text-xs text-rose-800 list-disc pl-5 space-y-1">
                        <li>Reverts AI access to <strong>Blocked / Inactive</strong> and zeroes remaining AI minutes.</li>
                        <li>Disconnects any active live AI voice session for this clinic immediately.</li>
                        <li>Keeps their Software Plan (<strong>{selectedOrg?.subscriptionId?.planName || 'Trial'}</strong>) completely intact.</li>
                      </ul>
                    </div>
                  )}

                  {/* Summary Box */}
                  {summary && (controlMode === 'simple_plan' || controlMode === 'plan_with_ai' || controlMode === 'ai_only') && (
                    <div className="p-4 bg-indigo-50/50 rounded-xl border border-indigo-100/50 space-y-1">
                      <h4 className="text-[10px] font-black text-indigo-800 uppercase tracking-wider mb-0.5">Summary</h4>
                      <div className="grid grid-cols-2 gap-y-1 text-xs">
                        {controlMode !== 'ai_only' && (
                          <>
                            <span className="text-gray-500 font-medium">Software Plan:</span>
                            <span className="text-gray-900 font-bold">{summary.planName} Plan</span>
                          </>
                        )}
                        <span className="text-gray-500 font-medium">Oviaan AI Agent:</span>
                        <span className="text-cyan-700 font-bold">
                          {controlMode === 'simple_plan'
                            ? 'Untouched / Software Only'
                            : `${summary.aiPlanLabel}${summary.extraMins > 0 ? ` (+${summary.extraMins} extra mins)` : ''}`}
                        </span>
                        <span className="text-gray-500 font-medium">Duration:</span>
                        <span className="text-gray-900 font-bold">{selectedDuration} {selectedDuration === 1 ? 'Year' : 'Years'}</span>
                        <span className="text-gray-500 font-medium">Start Date:</span>
                        <span className="text-gray-900 font-bold">{summary.startDateStr}</span>
                        <span className="text-gray-500 font-medium">Expiration Date:</span>
                        <span className="text-indigo-600 font-black">{summary.endDateStr}</span>
                      </div>
                    </div>
                  )}

                  <div className="p-3 bg-amber-50/80 rounded-xl border border-amber-100 flex gap-2 text-[11px]">
                    <div className="h-4.5 w-4.5 mt-0.5 flex-shrink-0 bg-amber-500 rounded-full flex items-center justify-center text-white font-bold text-[10px]">
                      !
                    </div>
                    <p className="text-amber-800 leading-relaxed font-medium">
                      All SuperAdmin actions process with <span className="font-bold underline">₹0 charge</span> on the platform ledger and take effect immediately.
                    </p>
                  </div>
                </div>
              </div>
              
              {/* Fixed Footer */}
              <div className="bg-gray-50/80 px-6 py-4 flex flex-wrap flex-row-reverse gap-3 border-t border-gray-100">
                {(controlMode === 'simple_plan' || controlMode === 'plan_with_ai') ? (
                  <button
                    type="button"
                    onClick={(e) => handleUpdatePlan(e)}
                    disabled={isUpdatingPlan || isUpdatingAiOnly}
                    className="inline-flex justify-center rounded-xl px-5 py-2.5 bg-indigo-600 text-xs font-bold text-white hover:bg-indigo-700 shadow-lg shadow-indigo-100 transition-all disabled:opacity-50"
                  >
                    {isUpdatingPlan
                      ? 'Updating...'
                      : controlMode === 'plan_with_ai'
                        ? 'Confirm Plan + AI Upgrade'
                        : 'Apply Simple Plan Only'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleUpdateAiOnly}
                    disabled={isUpdatingPlan || isUpdatingAiOnly}
                    className={`inline-flex justify-center rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-lg transition-all disabled:opacity-50 ${
                      controlMode === 'revoke_ai'
                        ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-100'
                        : controlMode === 'extra_minutes'
                          ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-100'
                          : 'bg-cyan-600 hover:bg-cyan-700 shadow-cyan-100'
                    }`}
                  >
                    {isUpdatingAiOnly
                      ? 'Applying...'
                      : controlMode === 'revoke_ai'
                        ? 'Take Back & Block AI'
                        : controlMode === 'extra_minutes'
                          ? 'Add Extra AI Minutes'
                          : 'Grant AI Upgrade Only'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  className="inline-flex justify-center rounded-xl px-5 py-2.5 bg-white text-xs font-bold text-gray-700 border border-gray-200 hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Organization Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-x-hidden overflow-y-auto outline-none focus:outline-none">
          <div 
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-md transition-opacity z-[10000]" 
            onClick={() => !isDeleting && setShowDeleteModal(false)}
          ></div>
          
          <div className="relative w-full max-w-lg mx-auto z-[10001] transform transition-all duration-300">
            <div className="bg-white rounded-3xl shadow-2xl border border-red-100 overflow-hidden">
              <div className="p-8">
                <div className="flex items-center gap-4 mb-6">
                  <div className="flex-shrink-0 flex items-center justify-center h-14 w-14 rounded-2xl bg-red-100 text-red-600 shadow-inner">
                    <svg className="h-8 w-8" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-2xl font-extrabold text-gray-900 tracking-tight">
                      Delete Organization Permanently
                    </h3>
                    <p className="text-red-600 font-bold text-sm">
                      This action cannot be undone!
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="p-4 bg-red-50 rounded-2xl border border-red-200">
                    <p className="text-xs text-red-900 font-medium leading-relaxed">
                      You are about to permanently delete <strong className="font-bold underline">{orgToDelete?.name}</strong>. 
                      All associated users, doctors, staff, patients, appointments, medical records, billing invoices, prescriptions, and inventory will be <span className="font-bold uppercase tracking-wider text-red-700">permanently wiped out from the system</span>.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-2">
                      To confirm, type <span className="text-red-600 font-bold select-all">"{orgToDelete?.name}"</span> below:
                    </label>
                    <input
                      type="text"
                      value={confirmDeleteInput}
                      onChange={(e) => setConfirmDeleteInput(e.target.value)}
                      placeholder={orgToDelete?.name}
                      className="w-full px-4 py-3 bg-gray-50 border-2 border-gray-200 rounded-xl focus:ring-4 focus:ring-red-500/20 focus:border-red-500 transition-all outline-none font-medium text-gray-900 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 px-8 py-5 flex flex-row-reverse gap-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={handleDeleteOrganization}
                  disabled={isDeleting || confirmDeleteInput.trim().toLowerCase() !== orgToDelete?.name?.trim().toLowerCase()}
                  className="inline-flex justify-center items-center rounded-xl px-6 py-3 bg-red-600 text-sm font-bold text-white hover:bg-red-700 focus:outline-none transition-all shadow-lg shadow-red-200 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isDeleting ? (
                    <span className="flex items-center gap-2">
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4" />
                      </svg>
                      Deleting Everything...
                    </span>
                  ) : 'Permanently Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  disabled={isDeleting}
                  className="inline-flex justify-center rounded-xl px-6 py-3 bg-white text-sm font-bold text-gray-700 border border-gray-200 hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Organizations;
