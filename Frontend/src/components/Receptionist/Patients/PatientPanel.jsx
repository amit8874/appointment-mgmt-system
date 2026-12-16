import { DoctorScreenHeader, DoctorStatusBadge, DoctorEmptyState } from '../../doctor/OviaanDoctorUI';
import PatientForm from '../../../Component/Admin/Patient/PatientForm';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, User, Users, Trash2, X, AlertTriangle, PlusCircle, Eye, CheckCircle, XCircle, Clock, MoreVertical, FileText, CalendarPlus, Phone, MessageCircle, Download, MessageSquare, ChevronRight, Plus } from 'lucide-react';
import { exportPatientsToExcel } from '../../../utils/excelExport';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../../../services/api';
import { toast } from 'react-toastify';
import Pagination from '../../common/Pagination';
import PaymentModeModal from '../../common/PaymentModeModal';
import { TableSkeleton } from '../../Shared/DashboardSkeletons';
import DailyCaseRegisterModal from '../../Shared/DailyCaseRegisterModal';

import { usePatients } from '../../../hooks/usePatients';
import { useAuth } from '../../../context/AuthContext';
import DentalConsentFormModal from '../../../Component/Admin/Patient/DentalConsentFormModal';
import BulkMessageModal from '../../Patient/BulkMessageModal';

const PatientPanel = () => {
  const { isDentistClinic } = useAuth();
  const {
    patients,
    patientsLoading: loading,
    patientsError: error,
    totalPatients,
    totalPages,
    currentPage,
    setCurrentPage,
    searchTerm,
    setSearchTerm,
    limit,
    isSeeAll,
    fetchPatients
  } = usePatients();

  const [localSearchTerm, setLocalSearchTerm] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [patientToDelete, setPatientToDelete] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [menuPos, setMenuPos] = useState({ top: 0, right: 0 });
  const [activeMenuPatient, setActiveMenuPatient] = useState(null);
  const [mobileActionPatient, setMobileActionPatient] = useState(null);

  const handleMenuClick = (e, p) => {
    e.stopPropagation();
    if (window.innerWidth < 768) {
      setMobileActionPatient(p);
      setOpenMenuId(null);
      setActiveMenuPatient(null);
      return;
    }
    if (openMenuId === p._id) {
      setOpenMenuId(null);
      setActiveMenuPatient(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuPos({
      top: rect.bottom + 6,
      right: window.innerWidth - rect.right,
    });
    setOpenMenuId(p._id);
    setActiveMenuPatient(p);
  };
  const [statusFilter, setStatusFilter] = useState("All");
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedPatientForPayment, setSelectedPatientForPayment] = useState(null);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [activeConsentPatient, setActiveConsentPatient] = useState(null);
  const itemsPerPage = limit || 15;
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClose = () => {
      setOpenMenuId(null);
      setActiveMenuPatient(null);
    };
    document.addEventListener('click', handleClose);
    window.addEventListener('scroll', handleClose, true);
    return () => {
      document.removeEventListener('click', handleClose);
      window.removeEventListener('scroll', handleClose, true);
    };
  }, []);
  const navigate = useNavigate();
  const [selectedPatientIds, setSelectedPatientIds] = useState([]);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);

  // Clear selection on page change or filter change
  useEffect(() => {
    setSelectedPatientIds([]);
  }, [currentPage, statusFilter]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearchTerm !== searchTerm) {
        setSearchTerm(localSearchTerm);
        setCurrentPage(1); // Reset to first page on search
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [localSearchTerm, searchTerm, setSearchTerm, setCurrentPage]);

  // Sync local search with global if changed externally
  useEffect(() => {
    setLocalSearchTerm(searchTerm || "");
  }, [searchTerm]);

  // Fetch patients on mount or when page/search changes
  useEffect(() => {
    fetchPatients(currentPage, itemsPerPage, searchTerm);
  }, [currentPage, searchTerm, fetchPatients]);

  // Filter patients by status (frontend-only for now, search is server-side)
  const filteredPatients = useMemo(() => {
    return (patients || []).filter((patient) => {
      // Status filter - check paymentStatus or status field
      const patientStatus = (patient.paymentStatus || patient.status || 'active').toLowerCase();
      let matchesStatus = true;
      if (statusFilter === 'Paid') {
        matchesStatus = patientStatus === 'paid';
      } else if (statusFilter === 'Pending') {
        matchesStatus = patientStatus === 'pending';
      } else if (statusFilter === 'Active') {
        matchesStatus = patientStatus !== 'dead';
      } else if (statusFilter === 'Dead') {
        matchesStatus = patientStatus === 'dead';
      }

      return matchesStatus;
    });
  }, [patients, statusFilter]);

  // Reset to first page when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, setCurrentPage]);

  // Use the patients directly from hook (server-paginated)
  const paginatedPatients = filteredPatients;

  // Calculate counts for each status (on current page)
  const statusCounts = useMemo(() => {
    const all = patients || [];
    return {
      All: totalPatients, // Total across all pages for 'All'
      Paid: all.filter(p => (p.paymentStatus || p.status || '').toLowerCase() === 'paid').length,
      Pending: all.filter(p => (p.paymentStatus || p.status || '').toLowerCase() === 'pending').length,
      Active: all.filter(p => {
        const s = (p.paymentStatus || p.status || '').toLowerCase();
        return s !== 'dead';
      }).length,
      Dead: all.filter(p => (p.paymentStatus || p.status || '').toLowerCase() === 'dead').length
    };
  }, [patients, totalPatients]);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle menu actions
  const handleViewProfile = (patient) => {
    setOpenMenuId(null);
    navigate(`/receptionist/patient/${patient._id}`);
  };

  const handleReappointment = (patient) => {
    setOpenMenuId(null);
    // Navigate to new appointment page with patient info
    navigate('/receptionist/new-appointment', {
      state: {
        rebookData: {
          patient: patient
        }
      }
    });
  };

  const handleMarkAsDead = async (patient) => {
    setOpenMenuId(null);
    try {
      const { patientApi } = await import('../../../services/api');
      await api.put(`/patients/${patient._id}`, {
        status: 'dead',
        isDead: true,
        deathDate: new Date().toISOString()
      });

      toast.success(`${patient.name} has been marked as dead`);
      fetchPatients();
    } catch (error) {
      console.error('Error marking patient as dead:', error);
      toast.error('Error updating patient status');
    }
  };

  const handleMarkAsUndead = async (patient) => {
    setOpenMenuId(null);
    try {
      await api.put(`/patients/${patient._id}`, {
        status: 'active',
        isDead: false,
        deathDate: null
      });

      toast.success(`${patient.name} has been marked as active`);
      fetchPatients();
    } catch (error) {
      console.error('Error marking patient as undead:', error);
      toast.error('Error updating patient status');
    }
  };

  const handleMarkAsPaid = async (patient) => {
    setOpenMenuId(null);
    setSelectedPatientForPayment(patient);
    setIsPaymentModalOpen(true);
  };

  const confirmMarkAsPaid = async (paymentMethod) => {
    if (!selectedPatientForPayment) return;
    const patient = selectedPatientForPayment;
    setIsPaymentModalOpen(false);

    try {
      const response = await api.get('/billing');
      const billsList = Array.isArray(response.data) ? response.data : (response.data?.bills || []);
      const pendingBills = billsList.filter(bill =>
        (bill.patientId === patient.patientId || bill.patientId === patient._id) &&
        ['Pending', 'Due', 'Partial', 'pending', 'due', 'partial'].includes(bill.status)
      );

      if (pendingBills.length === 0) {
        toast.info('No pending bills found for this patient');
        return;
      }

      for (const bill of pendingBills) {
        const total = Number(bill.grandTotal || bill.netAmount || bill.amount || 0);
        await api.put(`/billing/${bill._id}`, {
          status: 'Paid',
          paidAmount: total,
          dueAmount: 0,
          paymentMethod: paymentMethod
        });
      }
      toast.success(`Marked ${pendingBills.length} bill(s) as Paid via ${paymentMethod}`);
      fetchPatients();
    } catch (error) {
      console.error('Error marking as paid:', error);
      toast.error('Error updating billing status');
    } finally {
      setSelectedPatientForPayment(null);
    }
  };

  const handleGenerateReport = (patient) => {
    setOpenMenuId(null);
    const reportWindow = window.open('', '_blank');
    reportWindow.document.write(`
      <html>
        <head>
          <title>Patient Report - ${patient.name}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; }
            h1 { color: #333; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            td { padding: 10px; border-bottom: 1px solid #ddd; }
            td:first-child { font-weight: bold; width: 40%; }
            .header { background: #f5f5f5; padding: 20px; margin-bottom: 20px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>Patient Report</h1>
            <p>Generated: ${new Date().toLocaleString()}</p>
          </div>
          <table>
            <tr><td>Patient Name:</td><td>${patient.name}</td></tr>
            <tr><td>Patient ID:</td><td>${patient.patientId || patient.id || '-'}</td></tr>
            <tr><td>Phone:</td><td>${patient.mobile || patient.phone || patient.contactNumber || patient.contact || 'N/A'}</td></tr>
            <tr><td>Email:</td><td>${patient.email || 'N/A'}</td></tr>
            <tr><td>Payment Status:</td><td>${patient.paymentStatus || 'N/A'}</td></tr>
            <tr><td>Paid Amount:</td><td>₹${patient.paidAmount || 0}</td></tr>
            <tr><td>Pending Amount:</td><td>₹${patient.pendingAmount || 0}</td></tr>
          </table>
          <script>window.print()</script>
        </body>
      </html>
    `);
    reportWindow.document.close();
  };

  const confirmDeletePatient = async () => {
    if (!patientToDelete) return;
    setDeletingId(patientToDelete._id);
    try {
      await api.delete(`/patients/${patientToDelete._id}`);
      toast.success("Patient deleted successfully");
      setDeleteModalOpen(false);
      fetchPatients();
    } catch (error) {
      console.error('Delete error:', error);
      toast.error(error.response?.data?.message || 'Error deleting patient');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="p-6">
        <TableSkeleton rows={15} cols={8} />
      </div>
    );
  }

  return (
    <>
      <div className="md:hidden">
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="oviaan-doctor-surface min-h-screen pb-24 sm:pb-8 w-full max-w-full overflow-x-hidden"
    >
      <DoctorScreenHeader
        title="Patients"
        subtitle={`${totalPatients || statusCounts.All} registered patients`}
        onMenu={() => window.dispatchEvent(new CustomEvent('oviaan:toggle-sidebar'))}
        rightSlot={
          <button
            type="button"
            onClick={() => setShowRegisterModal(true)}
            className="w-9 h-9 rounded-full bg-[#5120C8] hover:bg-[#4318AD] text-white flex items-center justify-center shadow-sm active:scale-95 transition-all cursor-pointer"
            title="Register Patient"
            aria-label="Register Patient"
          >
            <Plus className="w-5 h-5" />
          </button>
        }
      />

      <div className="max-w-6xl mx-auto px-3.5 sm:px-6 pt-3.5 space-y-3.5">
        <div className="flex flex-col md:flex-row gap-2.5 md:items-center md:justify-between">
          <div className="relative flex-1 md:max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, ID or phone..."
              value={localSearchTerm}
              onChange={(e) => setLocalSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 border border-[#E9E3FF] rounded-2xl bg-white text-[#1E1B4B] placeholder-slate-400 focus:ring-2 focus:ring-[#5120C8]/25 focus:border-[#5120C8] outline-none text-sm shadow-2xs"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
            <button
              onClick={() => exportPatientsToExcel(patients)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E9E3FF] text-emerald-700 rounded-xl hover:bg-emerald-50 font-semibold text-xs whitespace-nowrap shadow-2xs cursor-pointer"
              title="Export to Excel"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>

            <button
              onClick={() => navigate('/receptionist/notes')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E9E3FF] text-amber-700 rounded-xl hover:bg-amber-50 font-semibold text-xs whitespace-nowrap shadow-2xs cursor-pointer"
              title="Doctor & Patient Notes"
            >
              <FileText className="w-3.5 h-3.5" />
              Notes
            </button>

            <button
              onClick={() => setIsRegisterModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EDE7FF] text-[#5120C8] rounded-xl hover:bg-[#E1D7FF] font-semibold text-xs whitespace-nowrap cursor-pointer"
              title="Form 25 Daily Case Register"
            >
              <FileText className="w-3.5 h-3.5" />
              Form 25
            </button>

            {selectedPatientIds.length > 0 && (
              <button
                onClick={() => setIsBulkModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 oviaan-btn-primary text-xs whitespace-nowrap cursor-pointer"
                title="Send Bulk WhatsApp Update"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Bulk ({selectedPatientIds.length})
              </button>
            )}
          </div>
        </div>

      {/* Patient Directory Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none max-w-full">
          {['All', 'Paid', 'Pending', 'Active', 'Dead'].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3.5 py-1.5 rounded-full font-semibold text-xs transition-all whitespace-nowrap cursor-pointer ${statusFilter === status
                  ? 'bg-[#5120C8] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-[#EDE7FF]/50 border border-[#E9E3FF]'
                }`}
            >
              {status} ({statusCounts[status]})
            </button>
          ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSeeAll ? (
              <button
                type="button"
                onClick={() => fetchPatients(1, 15, searchTerm)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-all shadow-xs cursor-pointer"
                title="Switch back to 15 patients per page"
              >
                <span>Viewing: <strong className="font-black text-indigo-900">All ({totalPatients || patients.length})</strong></span>
                <span className="text-[10px] bg-indigo-600 text-white px-2 py-0.5 rounded font-black">Show 15 / Page</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => fetchPatients(1, 'all', searchTerm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                title="See all patients on one page"
              >
                <Users className="w-3.5 h-3.5" />
                <span>See All ({totalPatients || statusCounts.All})</span>
              </button>
            )}

            {isSeeAll && paginatedPatients.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const allIds = paginatedPatients.map(p => p._id);
                  const isAllSelected = allIds.length > 0 && allIds.every(id => selectedPatientIds.includes(id));
                  if (isAllSelected) {
                    setSelectedPatientIds([]);
                  } else {
                    setSelectedPatientIds(allIds);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${paginatedPatients.length > 0 && paginatedPatients.every(p => selectedPatientIds.includes(p._id)) ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'}`}
                title="Select all patients for bulk messaging"
              >
                <Users className="w-3.5 h-3.5" />
                {paginatedPatients.length > 0 && paginatedPatients.every(p => selectedPatientIds.includes(p._id)) ? `✓ All ${paginatedPatients.length} Selected` : `Select All (${paginatedPatients.length})`}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Patient Cards */}
        <div className="md:hidden space-y-2.5">
          {paginatedPatients.length === 0 ? (
            <DoctorEmptyState
              icon={User}
              title="No patients found"
              description="Register a new patient or adjust your filters."
              actionLabel="Register Patient"
              onAction={() => setShowRegisterModal(true)}
            />
          ) : (
            paginatedPatients.map((p) => {
              const displayName = p.name || p.fullName || 'Patient';
              const initials = displayName.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase() || 'P';
              const payStatus =
                (p.paymentStatus || '').toLowerCase() === 'paid' ||
                (p.pendingAmount === 0 && (p.paidAmount > 0 || (p.totalAmount || 0) === 0))
                  ? 'Paid'
                  : 'Pending';

              return (
                <div
                  key={p._id}
                  onClick={() => handleViewProfile(p)}
                  className="oviaan-card px-3.5 py-3 flex items-center justify-between gap-3 cursor-pointer active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-full bg-[#EDE7FF] text-[#5120C8] font-bold text-sm flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#1E1B4B] truncate">{displayName}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        P. ID: {p.patientId || p.id || '-'} {p.mobile || p.phone || p.contactNumber ? `• ${p.mobile || p.phone || p.contactNumber}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <DoctorStatusBadge status={payStatus} />
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block oviaan-card overflow-hidden">
        <div className="overflow-x-auto w-full min-h-[360px] pb-32">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[#F7F5FF] text-[#1E1B4B] border-b border-[#ECE7FF]">
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider w-10">
                  <input
                    type="checkbox"
                    checked={paginatedPatients.length > 0 && paginatedPatients.every(p => selectedPatientIds.includes(p._id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        const newIds = [...new Set([...selectedPatientIds, ...paginatedPatients.map(p => p._id)])];
                        setSelectedPatientIds(newIds);
                      } else {
                        const paginatedIds = paginatedPatients.map(p => p._id);
                        setSelectedPatientIds(selectedPatientIds.filter(id => !paginatedIds.includes(id)));
                      }
                    }}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Patient ID</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Patient Name</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Age</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Phone</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Last Visit</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Amount (₹)</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Payment</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {paginatedPatients.length === 0 ? (
                <tr>
                  <td colSpan="9" className="px-6 py-12 text-center text-gray-500 italic">
                    No patients found matching your criteria
                  </td>
                </tr>
              ) : (
                paginatedPatients.map((p) => (
                  <tr key={p._id} className="hover:bg-gray-50/80 transition-colors group">
                    <td className="px-6 py-4 w-10">
                      <input
                        type="checkbox"
                        checked={selectedPatientIds.includes(p._id)}
                        onChange={() => {
                          if (selectedPatientIds.includes(p._id)) {
                            setSelectedPatientIds(selectedPatientIds.filter(id => id !== p._id));
                          } else {
                            setSelectedPatientIds([...selectedPatientIds, p._id]);
                          }
                        }}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                      />
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-blue-600">#{p.patientId || p.id || '-'}</td>
                    <td className="px-6 py-4 text-sm">
                      <button
                        onClick={() => handleViewProfile(p)}
                        className="font-bold text-blue-600 hover:text-blue-800 hover:underline transition-colors text-left"
                        title="View Patient Profile"
                      >
                        {p.name || '-'}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{p.age || '-'}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-gray-400" />
                        {p.mobile || p.phone || p.contactNumber || p.contact || '-'}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{p.lastVisit || p.date || '-'}</td>
                    <td className="px-6 py-4 text-sm font-bold text-gray-900 text-right">
                      ₹{(p.totalAmount !== undefined && p.totalAmount !== null ? p.totalAmount : ((p.paidAmount || 0) + (p.pendingAmount || 0))).toLocaleString('en-US')}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {(p.paymentStatus || p.status || '').toLowerCase() === 'paid' || (p.pendingAmount === 0 && (p.paidAmount > 0 || (p.totalAmount || 0) === 0)) ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-green-50 text-green-700 border border-green-100">
                          <CheckCircle className="w-3.5 h-3.5" /> Paid
                        </span>
                      ) : (p.paymentStatus || p.status || '').toLowerCase() === 'cancelled' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-100">
                          <XCircle className="w-3.5 h-3.5" /> Cancelled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-100">
                          <Clock className="w-3.5 h-3.5" /> Pending{p.pendingAmount > 0 ? ` ₹${p.pendingAmount.toLocaleString('en-US')}` : ''}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm relative">
                      <div className="flex items-center gap-2" ref={menuRef}>

                        <button
                          onClick={(e) => handleMenuClick(e, p)}
                          className={`p-2 rounded-xl transition-all cursor-pointer ${openMenuId === p._id ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        <AnimatePresence>
                          {openMenuId === p._id && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.95 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.95 }}
                              className={`absolute right-0 ${isDropUp ? 'bottom-full mb-1 origin-bottom-right' : 'top-full mt-1 origin-top-right'} w-52 bg-white rounded-2xl shadow-2xl border border-gray-100 py-2 z-50 overflow-hidden`}
                            >
                              {isDentistClinic && (
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setActiveConsentPatient(p);
                                  }}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-indigo-50 transition-colors font-bold"
                                >
                                  <FileText className="h-4 w-4 text-indigo-650" />
                                  Consent Form
                                </button>
                              )}
                              <button
                                onClick={() => handleViewProfile(p)}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 transition-colors"
                              >
                                <Eye className="h-4 w-4 text-blue-600" />
                                View Profile
                              </button>
                              <button
                                onClick={() => handleGenerateReport(p)}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-green-50 transition-colors"
                              >
                                <FileText className="h-4 w-4 text-green-600" />
                                Generate Report
                              </button>
                              <button
                                onClick={() => handleReappointment(p)}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 transition-colors"
                              >
                                <CalendarPlus className="h-4 w-4 text-orange-600" />
                                Re-Appointment
                              </button>
                              {(p.paymentStatus || p.status || '').toLowerCase() !== 'paid' && (
                                <button
                                  onClick={() => handleMarkAsPaid(p)}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-amber-50 transition-colors"
                                >
                                  <span className="h-4 w-4 text-amber-600 font-bold ml-1">₹</span>
                                  Mark as Paid
                                </button>
                              )}
                              {(p.paymentStatus || p.status || '').toLowerCase() === 'dead' ? (
                                <button
                                  onClick={() => handleMarkAsUndead(p)}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-green-600 hover:bg-green-50 transition-colors"
                                >
                                  <CheckCircle className="h-4 w-4" />
                                  Mark as Undead
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleMarkAsDead(p)}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors border-t border-gray-50 mt-1"
                                >
                                  <Trash2 className="h-4 w-4" />
                                  Mark as Dead
                                </button>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </td>
                  </tr>
                )
                ))}
            </tbody>
          </table>
        </div>
        </div>
        {isSeeAll ? (
          <div className="flex flex-col sm:flex-row justify-between items-center p-4 text-sm text-gray-500 gap-4 bg-white border-t border-gray-100">
            <span className="font-medium">
              Showing all <strong className="text-gray-900">{filteredPatients.length}</strong> patients
            </span>
            <button
              type="button"
              onClick={() => fetchPatients(1, 15, searchTerm)}
              className="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold hover:bg-blue-100 transition-all cursor-pointer"
            >
              Show 15 Per Page
            </button>
          </div>
        ) : (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={(page) => fetchPatients(page, itemsPerPage, searchTerm)}
            totalItems={totalPatients}
            itemsPerPage={itemsPerPage}
          />
        )}
      </div>

      </div>
      </motion.div>
      </div>
      <div className="hidden md:block">
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6 p-4 sm:p-6 pb-24 sm:pb-6 bg-gray-50 min-h-screen w-full max-w-full overflow-x-hidden"
    >
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2 md:pl-10 transition-all">
            <User className="w-5 h-5 text-blue-600" />
            Patient Directory
          </h1>
          <p className="text-gray-500 mt-1 md:pl-10 transition-all">Manage and track all patients in one place</p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search patient..."
            value={localSearchTerm}
            onChange={(e) => setLocalSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
          />
        </div>
        <div className="flex flex-row gap-2 w-full sm:w-auto">

          <button
            onClick={() => exportPatientsToExcel(patients)}
            className="flex-1 inline-flex items-center justify-center px-3 sm:px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-all shadow-md shadow-emerald-600/20 font-bold text-xs sm:text-sm whitespace-nowrap"
            title="Export to Excel"
          >
            <Download className="w-4 h-4 sm:w-5 sm:h-5 mr-1.5 sm:mr-2" />
            Export Excel
          </button>

          <button
            onClick={() => navigate('/receptionist/notes')}
            className="flex-1 inline-flex items-center justify-center px-3 sm:px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl transition-all shadow-md shadow-amber-500/20 font-bold text-xs sm:text-sm whitespace-nowrap"
            title="Doctor & Patient Notes"
          >
            <FileText className="w-4 h-4 sm:w-5 sm:h-5 mr-1.5 sm:mr-2" />
            Notes
          </button>

          <button
            onClick={() => setIsRegisterModalOpen(true)}
            className="flex-1 inline-flex items-center justify-center px-3 sm:px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all shadow-md shadow-indigo-600/20 font-bold text-xs sm:text-sm whitespace-nowrap"
            title="Form 25 Daily Case Register"
          >
            <FileText className="w-4 h-4 sm:w-5 sm:h-5 mr-1.5 sm:mr-2" />
            Form 25 Register
          </button>

          {selectedPatientIds.length > 0 && (
            <button
              onClick={() => setIsBulkModalOpen(true)}
              className="flex-1 inline-flex items-center justify-center px-3 sm:px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all shadow-md shadow-indigo-600/20 font-bold text-xs sm:text-sm whitespace-nowrap"
              title="Send Bulk WhatsApp Update"
            >
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5 mr-1.5 sm:mr-2" />
              Bulk Message ({selectedPatientIds.length})
            </button>
          )}
        </div>
      </div>

      {/* Stats and Table Section */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Status Filter Tabs */}
        {/* Status Filter Tabs & View Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-gray-100 bg-gray-50/50">
          <div className="flex flex-wrap gap-2">
          {['All', 'Paid', 'Pending', 'Active', 'Dead'].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-4 py-2 rounded-xl font-semibold text-sm transition-all duration-200 flex items-center gap-2 ${statusFilter === status
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-200'
                  : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
                }`}
            >
              {status}
              <span className={`px-2 py-0.5 rounded-lg text-xs ${statusFilter === status ? 'bg-white/20' : 'bg-gray-100 text-gray-500'
                }`}>
                {statusCounts[status]}
              </span>
            </button>
          ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSeeAll ? (
              <button
                type="button"
                onClick={() => fetchPatients(1, 15, searchTerm)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-all shadow-xs cursor-pointer"
                title="Switch back to 15 patients per page"
              >
                <span>Viewing: <strong className="font-black text-indigo-900">All ({totalPatients || patients.length})</strong></span>
                <span className="text-[10px] bg-indigo-600 text-white px-2 py-0.5 rounded font-black">Show 15 / Page</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => fetchPatients(1, 'all', searchTerm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                title="See all patients on one page"
              >
                <Users className="w-3.5 h-3.5" />
                <span>See All ({totalPatients || statusCounts.All})</span>
              </button>
            )}

            {isSeeAll && paginatedPatients.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const allIds = paginatedPatients.map(p => p._id);
                  const isAllSelected = allIds.length > 0 && allIds.every(id => selectedPatientIds.includes(id));
                  if (isAllSelected) {
                    setSelectedPatientIds([]);
                  } else {
                    setSelectedPatientIds(allIds);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${paginatedPatients.length > 0 && paginatedPatients.every(p => selectedPatientIds.includes(p._id)) ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'}`}
                title="Select all patients for bulk messaging"
              >
                <Users className="w-3.5 h-3.5" />
                {paginatedPatients.length > 0 && paginatedPatients.every(p => selectedPatientIds.includes(p._id)) ? `✓ All ${paginatedPatients.length} Selected` : `Select All (${paginatedPatients.length})`}
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto w-full min-h-[360px] pb-32">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-blue-50/50 text-blue-900 border-b border-gray-100">
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider w-10">
                  <input
                    type="checkbox"
                    checked={paginatedPatients.length > 0 && paginatedPatients.every(p => selectedPatientIds.includes(p._id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        const newIds = [...new Set([...selectedPatientIds, ...paginatedPatients.map(p => p._id)])];
                        setSelectedPatientIds(newIds);
                      } else {
                        const paginatedIds = paginatedPatients.map(p => p._id);
                        setSelectedPatientIds(selectedPatientIds.filter(id => !paginatedIds.includes(id)));
                      }
                    }}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                  />
                </th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Patient ID</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Patient Name</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Age</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Phone</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Last Visit</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Amount (₹)</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Payment</th>
                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {paginatedPatients.length === 0 ? (
                <tr>
                  <td colSpan="9" className="px-6 py-12 text-center text-gray-500 italic">
                    No patients found matching your criteria
                  </td>
                </tr>
              ) : (
                paginatedPatients.map((p) => (
                  <tr key={p._id} className="hover:bg-gray-50/80 transition-colors group">
                    <td className="px-6 py-4 w-10">
                      <input
                        type="checkbox"
                        checked={selectedPatientIds.includes(p._id)}
                        onChange={() => {
                          if (selectedPatientIds.includes(p._id)) {
                            setSelectedPatientIds(selectedPatientIds.filter(id => id !== p._id));
                          } else {
                            setSelectedPatientIds([...selectedPatientIds, p._id]);
                          }
                        }}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                      />
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-blue-600">#{p.patientId || p.id || '-'}</td>
                    <td className="px-6 py-4 text-sm">
                      <button
                        onClick={() => handleViewProfile(p)}
                        className="font-bold text-blue-600 hover:text-blue-800 hover:underline transition-colors text-left"
                        title="View Patient Profile"
                      >
                        {p.name || '-'}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{p.age || '-'}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-gray-400" />
                        {p.mobile || p.phone || p.contactNumber || p.contact || '-'}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{p.lastVisit || p.date || '-'}</td>
                    <td className="px-6 py-4 text-sm font-bold text-gray-900 text-right">
                      ₹{(p.totalAmount !== undefined && p.totalAmount !== null ? p.totalAmount : ((p.paidAmount || 0) + (p.pendingAmount || 0))).toLocaleString('en-US')}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {(p.paymentStatus || p.status || '').toLowerCase() === 'paid' || (p.pendingAmount === 0 && (p.paidAmount > 0 || (p.totalAmount || 0) === 0)) ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-green-50 text-green-700 border border-green-100">
                          <CheckCircle className="w-3.5 h-3.5" /> Paid
                        </span>
                      ) : (p.paymentStatus || p.status || '').toLowerCase() === 'cancelled' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-100">
                          <XCircle className="w-3.5 h-3.5" /> Cancelled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-100">
                          <Clock className="w-3.5 h-3.5" /> Pending{p.pendingAmount > 0 ? ` ₹${p.pendingAmount.toLocaleString('en-US')}` : ''}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm relative">
                      <div className="flex items-center gap-2" ref={menuRef}>

                        <button
                          onClick={(e) => handleMenuClick(e, p)}
                          className={`p-2 rounded-xl transition-all cursor-pointer ${openMenuId === p._id ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        <AnimatePresence>
                          {openMenuId === p._id && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.95 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.95 }}
                              className={`absolute right-0 ${isDropUp ? 'bottom-full mb-1 origin-bottom-right' : 'top-full mt-1 origin-top-right'} w-52 bg-white rounded-2xl shadow-2xl border border-gray-100 py-2 z-50 overflow-hidden`}
                            >
                              {isDentistClinic && (
                                <button
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setActiveConsentPatient(p);
                                  }}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-indigo-50 transition-colors font-bold"
                                >
                                  <FileText className="h-4 w-4 text-indigo-650" />
                                  Consent Form
                                </button>
                              )}
                              <button
                                onClick={() => handleViewProfile(p)}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 transition-colors"
                              >
                                <Eye className="h-4 w-4 text-blue-600" />
                                View Profile
                              </button>
                              <button
                                onClick={() => handleGenerateReport(p)}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-green-50 transition-colors"
                              >
                                <FileText className="h-4 w-4 text-green-600" />
                                Generate Report
                              </button>
                              <button
                                onClick={() => handleReappointment(p)}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 transition-colors"
                              >
                                <CalendarPlus className="h-4 w-4 text-orange-600" />
                                Re-Appointment
                              </button>
                              {(p.paymentStatus || p.status || '').toLowerCase() !== 'paid' && (
                                <button
                                  onClick={() => handleMarkAsPaid(p)}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-amber-50 transition-colors"
                                >
                                  <span className="h-4 w-4 text-amber-600 font-bold ml-1">₹</span>
                                  Mark as Paid
                                </button>
                              )}
                              {(p.paymentStatus || p.status || '').toLowerCase() === 'dead' ? (
                                <button
                                  onClick={() => handleMarkAsUndead(p)}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-green-600 hover:bg-green-50 transition-colors"
                                >
                                  <CheckCircle className="h-4 w-4" />
                                  Mark as Undead
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleMarkAsDead(p)}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors border-t border-gray-50 mt-1"
                                >
                                  <Trash2 className="h-4 w-4" />
                                  Mark as Dead
                                </button>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </td>
                  </tr>
                )
                ))}
            </tbody>
          </table>
        </div>
        {isSeeAll ? (
          <div className="flex flex-col sm:flex-row justify-between items-center p-4 text-sm text-gray-500 gap-4 bg-white border-t border-gray-100">
            <span className="font-medium">
              Showing all <strong className="text-gray-900">{filteredPatients.length}</strong> patients
            </span>
            <button
              type="button"
              onClick={() => fetchPatients(1, 15, searchTerm)}
              className="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold hover:bg-blue-100 transition-all cursor-pointer"
            >
              Show 15 Per Page
            </button>
          </div>
        ) : (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={(page) => fetchPatients(page, itemsPerPage, searchTerm)}
            totalItems={totalPatients}
            itemsPerPage={itemsPerPage}
          />
        )}
      </div>
      </motion.div>
      </div>
      {/* Patient Registration Modal */}
      <PatientForm
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onSuccess={() => {
          setShowRegisterModal(false);
          fetchPatients();
        }}
      />

      {/* Delete Modal Placeholder - can be expanded as needed */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setDeleteModalOpen(false)} />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl text-center"
          >
            <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <AlertTriangle className="w-10 h-10 text-red-600" />
            </div>
            <h3 className="text-2xl font-bold text-gray-900 mb-2">Delete Patient</h3>
            <p className="text-gray-600 mb-8">Are you sure you want to delete {patientToDelete?.name}? This action is irreversible.</p>
            <div className="flex gap-4">
              <button
                onClick={() => setDeleteModalOpen(false)}
                className="flex-1 py-3 bg-gray-100 text-gray-700 font-bold rounded-2xl hover:bg-gray-200 transition-all border border-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeletePatient}
                className="flex-1 py-3 bg-red-600 text-white font-bold rounded-2xl hover:bg-red-700 transition-all shadow-lg shadow-red-200"
              >
                Delete
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Payment Mode Selection Modal */}
      <PaymentModeModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        onConfirm={confirmMarkAsPaid}
        patientName={selectedPatientForPayment?.name}
      />

      {/* Daily Case Register Form 25 Modal */}
      <DailyCaseRegisterModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
      />

      {/* Dental Consent Form Modal */}
      <DentalConsentFormModal
        isOpen={!!activeConsentPatient}
        onClose={() => setActiveConsentPatient(null)}
        patientData={activeConsentPatient}
      />

      {/* Bulk WhatsApp Message Modal */}
      {isBulkModalOpen && (
        <BulkMessageModal
          isOpen={isBulkModalOpen}
          onClose={() => {
            setIsBulkModalOpen(false);
            setSelectedPatientIds([]);
          }}
          selectedPatients={patients.filter(p => selectedPatientIds.includes(p._id))}
        />
      )}


    </>
  );
};

export default PatientPanel;
