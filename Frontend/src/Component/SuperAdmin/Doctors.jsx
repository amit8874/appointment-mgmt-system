import React, { useState, useEffect } from 'react';
import { superAdminApi } from '../../services/api';
import { 
  Stethoscope, 
  Building2, 
  Search, 
  ChevronRight, 
  ArrowLeft, 
  User, 
  Mail, 
  Phone, 
  MapPin, 
  Award, 
  FileCheck, 
  Calendar,
  Clock,
  ArrowRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Eye,
  EyeOff,
  FileText,
  Fingerprint,
  IndianRupee,
  Briefcase,
  Plus,
  Copy,
  ExternalLink,
  Check,
  Loader2,
  Edit,
  Trash2,
  Globe,
  Image as ImageIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { StatCardSkeleton } from '../../components/Shared/DashboardSkeletons';
import { DoctorCardSkeleton } from '../../components/Shared/DoctorSkeletons';
import { getDoctorPhoto } from '../../utils/doctorUtils';

const Doctors = () => {
  const [activeTab, setActiveTab] = useState('platform'); // 'platform' or 'organizations'
  const [organizations, setOrganizations] = useState([]);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [doctors, setDoctors] = useState([]);
  const [platformDoctors, setPlatformDoctors] = useState([]);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [doctorsLoading, setDoctorsLoading] = useState(false);
  const [platformLoading, setPlatformLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [orgSearchTerm, setOrgSearchTerm] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  useEffect(() => {
    fetchOrganizations();
    fetchPlatformDoctors();
  }, []);

  const fetchOrganizations = async () => {
    try {
      setLoading(true);
      const data = await superAdminApi.getOrganizations({ limit: 100 });
      setOrganizations(data.organizations || []);
    } catch (err) {
      console.error('Failed to fetch organizations:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchPlatformDoctors = async () => {
    try {
      setPlatformLoading(true);
      const data = await superAdminApi.getPlatformDoctors();
      setPlatformDoctors(data || []);
    } catch (err) {
      console.error('Failed to fetch platform doctors:', err);
    } finally {
      setPlatformLoading(false);
    }
  };

  const handleSelectOrg = async (org) => {
    setSelectedOrg(org);
    setDoctorsLoading(true);
    try {
      const data = await superAdminApi.getOrganizationDoctors(org._id);
      setDoctors(data || []);
    } catch (err) {
      console.error('Failed to fetch doctors:', err);
    } finally {
      setDoctorsLoading(false);
    }
  };

  const handleVerifyDoctor = async (doctorId) => {
    if (!window.confirm('Are you sure you want to verify this doctor?')) return;
    try {
      await superAdminApi.verifyDoctorSuperAdmin(doctorId);
      if (selectedOrg) {
        const data = await superAdminApi.getOrganizationDoctors(selectedOrg._id);
        setDoctors(data || []);
      }
      fetchPlatformDoctors();
      if (selectedDoctor && selectedDoctor._id === doctorId) {
        setSelectedDoctor({ ...selectedDoctor, status: 'Verified' });
      }
    } catch (err) {
      alert('Verification failed: ' + err.message);
    }
  };

  const handleRejectDoctor = async (doctorId) => {
    if (!window.confirm('Are you sure you want to reject this doctor registration?')) return;
    try {
      await superAdminApi.rejectDoctorSuperAdmin(doctorId);
      if (selectedOrg) {
        const data = await superAdminApi.getOrganizationDoctors(selectedOrg._id);
        setDoctors(data || []);
      }
      fetchPlatformDoctors();
      if (selectedDoctor && selectedDoctor._id === doctorId) {
        setSelectedDoctor({ ...selectedDoctor, status: 'Rejected' });
      }
    } catch (err) {
      alert('Rejection failed: ' + err.message);
    }
  };

  const handleToggleBookingVisibility = async (doctorId, currentHideStatus) => {
    const targetStatus = !currentHideStatus;
    const actionText = targetStatus ? "HIDE" : "SHOW";
    if (!window.confirm(`Are you sure you want to ${actionText} the "Book Clinic Visit" button for this doctor?`)) return;
    try {
      const res = await superAdminApi.toggleDoctorBookingVisibility(doctorId, targetStatus);
      if (selectedOrg?._id) {
        const data = await superAdminApi.getOrganizationDoctors(selectedOrg._id);
        setDoctors(data || []);
      }
      fetchPlatformDoctors();
      if (selectedDoctor && selectedDoctor._id === doctorId) {
        setSelectedDoctor({ ...selectedDoctor, hideBookAppointment: targetStatus });
      }
      alert(res.message || `Updated booking button visibility.`);
    } catch (err) {
      alert('Failed to update booking visibility: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleDeleteDoctor = async (doctor) => {
    const confirmMsg = `Are you sure you want to permanently delete Dr. ${doctor.name}? This will remove their profile from the public "Find Doctors" page and cannot be undone.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      await superAdminApi.deleteDoctorSuperAdmin(doctor._id);
      alert(`Dr. ${doctor.name} has been deleted successfully.`);

      // Update local state
      setPlatformDoctors(prev => prev.filter(d => d._id !== doctor._id));
      setDoctors(prev => prev.filter(d => d._id !== doctor._id));

      if (selectedDoctor && selectedDoctor._id === doctor._id) {
        setSelectedDoctor(null);
      }
      if (editingDoctor && editingDoctor._id === doctor._id) {
        setEditingDoctor(null);
      }
    } catch (err) {
      console.error('Delete doctor error:', err);
      alert(err.response?.data?.message || err.message || 'Failed to delete doctor');
    }
  };

  const handleDoctorUpdated = (updatedDoc) => {
    setPlatformDoctors(prev => prev.map(d => d._id === updatedDoc._id ? updatedDoc : d));
    setDoctors(prev => prev.map(d => d._id === updatedDoc._id ? updatedDoc : d));
    if (selectedDoctor && selectedDoctor._id === updatedDoc._id) {
      setSelectedDoctor(updatedDoc);
    }
  };

  const filteredOrgs = organizations.filter(org => 
    org.name.toLowerCase().includes(orgSearchTerm.toLowerCase()) ||
    org.email.toLowerCase().includes(orgSearchTerm.toLowerCase())
  );

  const activeDoctorList = (activeTab === 'platform' && !selectedOrg) ? platformDoctors : doctors;

  const filteredDoctors = activeDoctorList.filter(doc => 
    doc.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    doc.specialization?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    doc.clinicName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    doc.doctorId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    doc.phone?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const StatusBadge = ({ status }) => {
    const getColors = () => {
      switch (status) {
        case 'Verified':
        case 'Active':
          return 'bg-emerald-100 text-emerald-800 border-emerald-200';
        case 'Pending':
          return 'bg-amber-100 text-amber-800 border-amber-200';
        case 'Rejected':
          return 'bg-rose-100 text-rose-800 border-rose-200';
        default:
          return 'bg-gray-100 text-gray-800 border-gray-200';
      }
    };

    return (
      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${getColors()}`}>
        {status || 'Pending'}
      </span>
    );
  };

  const DoctorDetailModal = ({ doctor, onClose }) => {
    if (!doctor) return null;

    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col"
        >
          {/* Modal Header */}
          <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600">
                <Stethoscope size={24} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">Comprehensive Doctor Profile</h2>
                <p className="text-xs text-gray-500 font-medium">Reviewing details for {doctor.name}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setEditingDoctor(doctor);
                  onClose();
                }}
                className="px-3 py-1.5 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors"
              >
                <Edit size={14} /> Edit Profile
              </button>
              <button
                onClick={() => {
                  handleDeleteDoctor(doctor);
                }}
                className="px-3 py-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors"
              >
                <Trash2 size={14} /> Delete Doctor
              </button>
              <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400 hover:text-gray-600">
                <XCircle size={24} />
              </button>
            </div>
          </div>

          {/* Modal Content */}
          <div className="flex-1 overflow-y-auto p-8 bg-white">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              
              {/* Left Column - Profile Summary */}
              <div className="lg:col-span-1 space-y-6">
                <div className="text-center p-6 bg-indigo-50/30 rounded-3xl border border-indigo-100/50">
                  <div className="w-32 h-32 mx-auto rounded-3xl overflow-hidden border-4 border-white shadow-xl mb-4 bg-gray-100">
                    <img src={getDoctorPhoto(doctor)} alt={doctor.name} className="w-full h-full object-cover" />
                  </div>
                  <h3 className="text-xl font-bold text-gray-900">{doctor.name}</h3>
                  <p className="text-sm font-semibold text-indigo-600 mb-2">{doctor.specialization}</p>
                  <StatusBadge status={doctor.status} />
                  
                  <div className="mt-6 pt-6 border-t border-indigo-100 grid grid-cols-2 gap-4">
                    <div className="text-center">
                      <p className="text-[10px] font-black uppercase text-gray-400">Experience</p>
                      <p className="text-sm font-bold text-gray-700">{doctor.experience || 0} Yrs</p>
                    </div>
                    <div className="text-center">
                      <p className="text-[10px] font-black uppercase text-gray-400">Fee</p>
                      <p className="text-sm font-bold text-gray-700">₹{doctor.consultationFee || doctor.fee}</p>
                    </div>
                  </div>
                </div>

                {/* Organization Affiliation */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">Organization Affiliation</span>
                  <p className="text-xs font-bold text-slate-800">
                    {doctor.organizationId?.name || (doctor.isSuperAdminCreated ? 'None (Independent Public Directory Doctor)' : 'Unassigned')}
                  </p>
                </div>

                {/* Verification Actions */}
                {doctor.status === 'Pending' && (
                  <div className="p-6 bg-slate-50 rounded-3xl border border-slate-200">
                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4 text-center">Administrative Actions</h4>
                    <div className="space-y-3">
                      <button 
                        onClick={() => handleVerifyDoctor(doctor._id)}
                        className="w-full py-3 bg-emerald-600 text-white rounded-2xl font-bold text-sm shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 transition-all flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 size={18} /> Verify & Activate
                      </button>
                      <button 
                        onClick={() => handleRejectDoctor(doctor._id)}
                        className="w-full py-3 bg-white text-rose-600 border border-rose-100 rounded-2xl font-bold text-sm hover:bg-rose-50 transition-all flex items-center justify-center gap-2"
                      >
                        <XCircle size={18} /> Reject Registration
                      </button>
                    </div>
                  </div>
                )}

                {/* Slot Booking Button Control Box */}
                <div className="p-6 bg-slate-50 rounded-3xl border border-slate-200">
                  <h4 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-2">Public Booking Button Control</h4>
                  <p className="text-xs text-slate-500 mb-4 font-medium leading-relaxed">
                    Control whether the <span className="font-bold text-slate-700">"Book Clinic Visit"</span> slot booking button is visible to public visitors for this doctor.
                  </p>
                  <button
                    onClick={() => handleToggleBookingVisibility(doctor._id, doctor.hideBookAppointment)}
                    className={`w-full py-3 rounded-2xl font-bold text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${
                      doctor.hideBookAppointment 
                        ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-md shadow-emerald-600/20" 
                        : "bg-amber-500 text-white hover:bg-amber-600 shadow-md shadow-amber-500/20"
                    }`}
                  >
                    {doctor.hideBookAppointment ? (
                      <>
                        <Eye size={16} /> Show "Book Clinic Visit" Button
                      </>
                    ) : (
                      <>
                        <EyeOff size={16} /> Hide "Book Clinic Visit" Button
                      </>
                    )}
                  </button>
                  {doctor.hideBookAppointment && (
                    <p className="text-[11px] font-bold text-amber-600 mt-3 text-center">
                      Currently Hidden: Users will see "Contact Clinic" but not "Book Clinic Visit".
                    </p>
                  )}
                </div>
              </div>

              {/* Right Columns - Detailed Data */}
              <div className="lg:col-span-2 space-y-8">
                
                {/* Personal & Contact Section */}
                <section>
                  <h4 className="text-sm font-black uppercase tracking-widest text-indigo-600 mb-4 flex items-center gap-2">
                    <User size={16} /> Personal & Contact Details
                  </h4>
                  <div className="grid grid-cols-2 gap-6 bg-gray-50 rounded-3xl p-6 border border-gray-100">
                    <DetailBlock label="Full Name" value={doctor.name} />
                    <DetailBlock label="Doctor ID" value={doctor.doctorId} />
                    <DetailBlock label="Email Address" value={doctor.email} icon={Mail} />
                    <DetailBlock label="Mobile Phone" value={doctor.phone} icon={Phone} />
                    <DetailBlock label="Gender" value={doctor.gender} />
                    <DetailBlock label="Date of Birth" value={doctor.dob ? new Date(doctor.dob).toLocaleDateString('en-GB') : 'N/A'} icon={Calendar} />
                    <div className="col-span-2">
                      <DetailBlock label="Clinic / Practice Name" value={doctor.clinicName || doctor.serviceLocation?.practiceName || doctor.organizationId?.name || 'N/A'} icon={Building2} />
                    </div>
                    <div className="col-span-2">
                      <DetailBlock label="Clinic Address / Location" value={doctor.address || 'N/A'} icon={MapPin} />
                    </div>
                  </div>
                </section>

                {/* Professional Section */}
                <section>
                  <h4 className="text-sm font-black uppercase tracking-widest text-sky-600 mb-4 flex items-center gap-2">
                    <Award size={16} /> Professional Background
                  </h4>
                  <div className="grid grid-cols-2 gap-6 bg-sky-50/50 rounded-3xl p-6 border border-sky-100/50">
                    <DetailBlock label="Specialization" value={doctor.specialization} />
                    <DetailBlock label="Qualification" value={doctor.qualification} />
                    <DetailBlock label="Department" value={doctor.department || 'General Medicine'} />
                    <DetailBlock label="Medical Council" value={doctor.medicalCouncil || doctor.registrationCouncil || 'N/A'} />
                    <DetailBlock label="License / Reg Number" value={doctor.licenseNumber || doctor.registrationNumber || 'N/A'} />
                    <DetailBlock label="Registration Year" value={doctor.registrationYear || 'N/A'} />
                  </div>
                </section>

                {/* About & Bio */}
                {(doctor.about || doctor.bio) && (
                  <section>
                    <h4 className="text-sm font-black uppercase tracking-widest text-slate-600 mb-2 flex items-center gap-2">
                      <FileText size={16} /> Biography / About
                    </h4>
                    <p className="text-xs text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100 leading-relaxed">
                      {doctor.about || doctor.bio}
                    </p>
                  </section>
                )}
                {/* Doctor & Clinic Gallery Photos */}
                {((doctor.images && doctor.images.length > 0) || (doctor.clinicImages && doctor.clinicImages.length > 0)) && (
                  <section>
                    <h4 className="text-sm font-black uppercase tracking-widest text-indigo-600 mb-3 flex items-center gap-2">
                      <ImageIcon size={16} /> Doctor & Clinic Photos ({(doctor.images || doctor.clinicImages).length})
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 bg-slate-50 p-4 rounded-3xl border border-slate-100">
                      {(doctor.images && doctor.images.length > 0 ? doctor.images : doctor.clinicImages).map((img, i) => (
                        <div key={i} className="aspect-video rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm relative group">
                          <img src={img} alt={`Gallery ${i + 1}`} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/60 text-white text-[9px] font-bold rounded">#{i + 1}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

              </div>
            </div>
          </div>
        </motion.div>
      </div>
    );
  };

  const DetailBlock = ({ label, value, icon: Icon }) => (
    <div className="flex flex-col">
      <span className="text-[10px] font-black uppercase text-gray-400 tracking-widest mb-1">{label}</span>
      <div className="flex items-center gap-2">
        {Icon && <Icon size={14} className="text-gray-400" />}
        <span className="text-sm font-bold text-gray-800">{value || 'N/A'}</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50/50 p-8">
      <div className="max-w-7xl mx-auto">
        
        {/* Breadcrumbs / Header */}
        <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {selectedOrg && (
              <button 
                onClick={() => setSelectedOrg(null)}
                className="p-2 bg-white rounded-xl shadow-sm border border-gray-100 hover:bg-gray-50 transition-colors"
                title="Back to Organizations"
              >
                <ArrowLeft size={20} className="text-gray-600" />
              </button>
            )}
            <div>
              <h1 className="text-3xl font-black text-slate-900 tracking-tight">
                {selectedOrg ? `Doctors in ${selectedOrg.name}` : 'Doctor Directory & Management'}
              </h1>
              <p className="text-slate-500 font-medium">
                {selectedOrg 
                  ? 'Review and manage practitioners affiliated with this clinic' 
                  : 'Manage public directory doctors and clinic-affiliated doctors'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
             <button
               onClick={() => setIsCreateModalOpen(true)}
               className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-indigo-700 transition-all flex items-center gap-2 shadow-md shadow-indigo-600/20 shrink-0"
             >
               <Plus size={16} /> Create Doctor Profile
             </button>
             <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input 
                  type="text" 
                  placeholder={
                    selectedOrg || activeTab === 'platform' 
                      ? "Search doctors..." 
                      : "Search organizations..."
                  }
                  className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none w-64 shadow-sm text-xs font-semibold"
                  value={selectedOrg || activeTab === 'platform' ? searchTerm : orgSearchTerm}
                  onChange={(e) => {
                    if (selectedOrg || activeTab === 'platform') {
                      setSearchTerm(e.target.value);
                    } else {
                      setOrgSearchTerm(e.target.value);
                    }
                  }}
                />
             </div>
          </div>
        </div>

        {/* Top View Selector Tabs (Visible when not drilling into a specific org) */}
        {!selectedOrg && (
          <div className="mb-6 flex items-center gap-2 bg-slate-200/70 p-1.5 rounded-2xl w-fit">
            <button
              onClick={() => { setActiveTab('platform'); setSelectedOrg(null); }}
              className={`px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center gap-2 ${
                activeTab === 'platform'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe size={16} /> Platform / Directory Doctors ({platformDoctors.length})
            </button>
            <button
              onClick={() => { setActiveTab('organizations'); setSelectedOrg(null); }}
              className={`px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center gap-2 ${
                activeTab === 'organizations'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 size={16} /> Clinic Organizations ({organizations.length})
            </button>
          </div>
        )}

        {/* View Content */}
        <AnimatePresence mode="wait">
          {!selectedOrg && activeTab === 'organizations' ? (
            <motion.div 
              key="org-list"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {loading ? (
                [1, 2, 3, 4, 5, 6].map(i => <StatCardSkeleton key={i} />)
              ) : filteredOrgs.map(org => (
                <div 
                  key={org._id}
                  onClick={() => handleSelectOrg(org)}
                  className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm hover:shadow-md hover:border-indigo-200 transition-all cursor-pointer group relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 p-4 opacity-0 group-hover:opacity-100 transition-opacity">
                    <ArrowRight className="text-indigo-600" size={24} />
                  </div>
                  <div className="flex items-center gap-4 mb-4">
                    <div className="w-14 h-14 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors animate-pulse-subtle">
                      <Building2 size={24} />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">{org.name}</h3>
                      <p className="text-xs text-slate-500 font-medium">{org.subdomain}.Oviaan.in</p>
                    </div>
                  </div>
                  <div className="space-y-3 pt-3 border-t border-slate-50">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-bold uppercase tracking-wider">Email</span>
                      <span className="text-slate-700 font-semibold">{org.email}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-bold uppercase tracking-wider">Status</span>
                      <span className={`px-2 py-0.5 rounded-full font-black uppercase text-[9px] ${
                        org.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {org.status}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              {filteredOrgs.length === 0 && !loading && (
                <div className="col-span-full py-20 text-center">
                   <div className="bg-slate-200/50 rounded-full w-20 h-20 flex items-center justify-center mx-auto mb-4 text-slate-400">
                      <Building2 size={40} />
                   </div>
                   <h3 className="text-xl font-bold text-slate-800">No organizations found</h3>
                   <p className="text-slate-500">Try adjusting your search query</p>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div 
              key="doctor-list"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              {(activeTab === 'platform' && !selectedOrg ? platformLoading : doctorsLoading) ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3, 4, 5, 6].map(i => <DoctorCardSkeleton key={i} />)}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredDoctors.map(doctor => (
                    <div 
                      key={doctor._id}
                      className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden group hover:shadow-lg transition-all flex flex-col justify-between"
                    >
                      <div className="p-6">
                        <div className="flex items-start gap-4">
                          <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-md border-2 border-white bg-slate-50 flex-shrink-0">
                            <img src={getDoctorPhoto(doctor)} alt={doctor.name} className="w-full h-full object-cover" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                              <StatusBadge status={doctor.status} />
                              <span className="text-[10px] font-black text-slate-400">{doctor.doctorId}</span>
                            </div>
                            <h3 className="text-lg font-bold text-slate-900 truncate">{doctor.name}</h3>
                            <p className="text-xs font-bold text-indigo-600 mb-1">{doctor.specialization}</p>
                            
                            <div className="text-[11px] font-semibold text-slate-500 truncate mb-3 flex items-center gap-1">
                              <Building2 size={12} className="text-slate-400 shrink-0" />
                              <span className="truncate">{doctor.clinicName || doctor.serviceLocation?.practiceName || doctor.organizationId?.name || 'Independent Doctor'}</span>
                            </div>

                            <div className="flex items-center gap-4 text-xs font-semibold text-slate-500">
                               <div className="flex items-center gap-1">
                                  <Briefcase size={12} />
                                  {doctor.experience || 0} Yrs
                               </div>
                               <div className="flex items-center gap-1 text-emerald-600">
                                  <IndianRupee size={12} />
                                  {doctor.consultationFee || doctor.fee || 500}
                                </div>
                            </div>
                          </div>
                        </div>

                        {/* Additional Quick Details */}
                        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="flex items-center gap-1 truncate">
                            <MapPin size={12} className="text-slate-400 shrink-0" />
                            <span className="truncate">{doctor.addressInfo?.city || doctor.city || 'India'}</span>
                          </span>
                          {doctor.phone && (
                            <span className="flex items-center gap-1 font-semibold text-slate-600">
                              <Phone size={12} className="text-slate-400" />
                              {doctor.phone}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Card Action Bar */}
                      <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button 
                            onClick={() => setSelectedDoctor(doctor)}
                            className="flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                            title="View Full Profile"
                          >
                            <Eye size={14} /> View
                          </button>
                          <span className="text-slate-300">|</span>
                          <button 
                            onClick={() => setEditingDoctor(doctor)}
                            className="flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-800 transition-colors"
                            title="Edit Doctor Details"
                          >
                            <Edit size={14} /> Edit
                          </button>
                          <span className="text-slate-300">|</span>
                          <button 
                            onClick={() => handleDeleteDoctor(doctor)}
                            className="flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-800 transition-colors"
                            title="Delete Doctor"
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleToggleBookingVisibility(doctor._id, doctor.hideBookAppointment)}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-all shadow-sm ${
                              doctor.hideBookAppointment 
                                ? "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100" 
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                            }`}
                            title={doctor.hideBookAppointment ? "Click to SHOW Book Slot button on public site" : "Click to HIDE Book Slot button on public site"}
                          >
                            {doctor.hideBookAppointment ? (
                              <>
                                <EyeOff size={12} /> Slots Hidden
                              </>
                            ) : (
                              <>
                                <Eye size={12} /> Slots Visible
                              </>
                            )}
                          </button>
                          {doctor.status === 'Pending' && (
                            <div className="flex gap-1.5">
                              <button 
                                onClick={() => handleVerifyDoctor(doctor._id)}
                                className="p-1 bg-emerald-100 text-emerald-700 rounded-lg hover:bg-emerald-600 hover:text-white transition-all shadow-sm"
                                title="Verify Immediately"
                              >
                                 <CheckCircle2 size={14} />
                              </button>
                              <button 
                                onClick={() => handleRejectDoctor(doctor._id)}
                                className="p-1 bg-rose-100 text-rose-700 rounded-lg hover:bg-rose-600 hover:text-white transition-all shadow-sm"
                                title="Reject Registration"
                              >
                                 <XCircle size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {filteredDoctors.length === 0 && (
                     <div className="col-span-full py-20 text-center bg-white rounded-3xl border border-slate-200">
                        <div className="bg-slate-100 rounded-full w-20 h-20 flex items-center justify-center mx-auto mb-4 text-slate-400">
                           <Stethoscope size={40} />
                        </div>
                        <h3 className="text-xl font-bold text-slate-800">No doctors found</h3>
                        <p className="text-slate-500 text-sm mt-1">
                          {activeTab === 'platform' && !selectedOrg
                            ? "No platform directory doctors found. Click 'Create Doctor Profile' to add one."
                            : "This organization has not added any practitioners yet."}
                        </p>
                     </div>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Detail Modal */}
        <AnimatePresence>
          {selectedDoctor && (
            <DoctorDetailModal 
              doctor={selectedDoctor} 
              onClose={() => setSelectedDoctor(null)} 
            />
          )}
        </AnimatePresence>

        {/* Edit Doctor Profile Modal */}
        <AnimatePresence>
          {editingDoctor && (
            <EditDoctorModal
              doctor={editingDoctor}
              isOpen={!!editingDoctor}
              onClose={() => setEditingDoctor(null)}
              organizations={organizations}
              onDoctorUpdated={handleDoctorUpdated}
            />
          )}
        </AnimatePresence>

        {/* Create Public Doctor Profile Modal */}
        <AnimatePresence>
          {isCreateModalOpen && (
            <CreateDoctorModal 
              isOpen={isCreateModalOpen} 
              onClose={() => setIsCreateModalOpen(false)} 
              organizations={organizations}
              onDoctorCreated={() => {
                fetchPlatformDoctors();
                if (selectedOrg) handleSelectOrg(selectedOrg);
              }}
            />
          )}
        </AnimatePresence>

      </div>
    </div>
  );
};

/* -------------------------------------------------------------
   EDIT DOCTOR MODAL COMPONENT
------------------------------------------------------------- */
const EditDoctorModal = ({ doctor, isOpen, onClose, organizations, onDoctorUpdated }) => {
  const [formData, setFormData] = useState({
    name: '',
    photo: '',
    gender: 'Male',
    specialization: 'General Physician',
    qualification: 'MBBS',
    experience: 5,
    clinicName: '',
    address: '',
    city: '',
    fee: 500,
    phone: '',
    email: '',
    about: '',
    organizationId: '',
    hideBookAppointment: false,
    status: 'Verified',
    images: ['', '', '', '', '']
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (doctor) {
      setFormData({
        name: doctor.name || '',
        photo: doctor.photo || '',
        gender: doctor.gender || 'Male',
        specialization: doctor.specialization || 'General Physician',
        qualification: doctor.qualification || 'MBBS',
        experience: doctor.experience || 0,
        clinicName: doctor.clinicName || doctor.serviceLocation?.practiceName || '',
        address: doctor.address || doctor.addressInfo?.address1 || doctor.serviceLocation?.address?.street || '',
        city: doctor.addressInfo?.city || doctor.serviceLocation?.address?.city || '',
        fee: doctor.fee || doctor.consultationFee || 500,
        phone: doctor.phone || '',
        email: doctor.email || '',
        about: doctor.about || doctor.bio || '',
        organizationId: doctor.organizationId?._id || doctor.organizationId || '',
        hideBookAppointment: !!doctor.hideBookAppointment,
        status: doctor.status || 'Verified',
        images: (() => {
          const ex = (doctor.images && doctor.images.length > 0) 
            ? doctor.images 
            : (doctor.clinicImages && doctor.clinicImages.length > 0 ? doctor.clinicImages : []);
          return [0, 1, 2, 3, 4].map(idx => ex[idx] || '');
        })()
      });
    }
  }, [doctor]);

  if (!isOpen || !doctor) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.specialization) {
      alert('Doctor Name and Specialization are required.');
      return;
    }
    try {
      setSubmitting(true);
      const cleanImgs = (formData.images || []).filter(u => typeof u === 'string' && u.trim().length > 0).map(u => u.trim());
      const payload = {
        ...formData,
        images: cleanImgs,
        clinicImages: cleanImgs
      };
      const res = await superAdminApi.updateDoctorSuperAdmin(doctor._id, payload);
      alert('Doctor profile updated successfully!');
      if (onDoctorUpdated) onDoctorUpdated(res.doctor);
      onClose();
    } catch (err) {
      console.error('Error updating doctor:', err);
      alert(err.response?.data?.message || err.message || 'Failed to update doctor profile');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col"
      >
        {/* Modal Header */}
        <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-amber-600 to-indigo-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 border border-white/30 rounded-xl flex items-center justify-center text-white">
              <Edit size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold">Edit Doctor Profile</h2>
              <p className="text-xs text-amber-100">Update details for Dr. {doctor.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors text-white">
            <XCircle size={24} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-8 bg-white">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Doctor Name *</label>
                <input 
                  type="text" 
                  required
                  value={formData.name}
                  onChange={e => setFormData({...formData, name: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                  <Stethoscope size={13} className="text-indigo-600" /> Specialization *
                </label>
                <input 
                  type="text" 
                  required
                  value={formData.specialization}
                  onChange={e => setFormData({...formData, specialization: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                  <Building2 size={13} className="text-indigo-600" /> Clinic / Hospital Name
                </label>
                <input 
                  type="text" 
                  value={formData.clinicName}
                  onChange={e => setFormData({...formData, clinicName: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Gender</label>
                <select
                  value={formData.gender}
                  onChange={e => setFormData({...formData, gender: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Male">Male Doctor</option>
                  <option value="Female">Female Doctor</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Qualification</label>
                <input 
                  type="text" 
                  value={formData.qualification}
                  onChange={e => setFormData({...formData, qualification: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Years of Experience</label>
                <input 
                  type="number" 
                  min="0"
                  value={formData.experience}
                  onChange={e => setFormData({...formData, experience: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Consultation Fee (₹)</label>
                <input 
                  type="number" 
                  value={formData.fee}
                  onChange={e => setFormData({...formData, fee: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">City / Location</label>
                <input 
                  type="text" 
                  value={formData.city}
                  onChange={e => setFormData({...formData, city: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Full Clinic Address</label>
                <input 
                  type="text" 
                  value={formData.address}
                  onChange={e => setFormData({...formData, address: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Direct Phone / Mobile</label>
                <input 
                  type="tel" 
                  value={formData.phone}
                  onChange={e => setFormData({...formData, phone: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Email Address</label>
                <input 
                  type="email" 
                  value={formData.email}
                  onChange={e => setFormData({...formData, email: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Profile Photo URL</label>
                <input 
                  type="url" 
                  value={formData.photo}
                  onChange={e => setFormData({...formData, photo: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              {/* 5-Slot Doctor & Clinic Gallery URLs */}
              <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                      <ImageIcon size={16} className="text-indigo-600" /> Doctor & Clinic Gallery (Up to 5 Photos)
                    </label>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Add 4-5 image URLs (doctor photos, clinic interior, treatment equipment) displayed exclusively on their public profile in Find Doctors.
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-full">
                    {(formData.images || []).filter(u => u && u.trim()).length} / 5 Added
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                  {[0, 1, 2, 3, 4].map(idx => {
                    const currentVal = (formData.images && formData.images[idx]) || '';
                    return (
                      <div key={idx} className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between shadow-xs space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-black text-slate-500 uppercase tracking-wider">
                          <span>Photo #{idx + 1}</span>
                          {currentVal && (
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...(formData.images || ['', '', '', '', ''])];
                                updated[idx] = '';
                                setFormData({ ...formData, images: updated });
                              }}
                              className="text-rose-500 hover:text-rose-700 text-[10px] font-bold"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        
                        <input
                          type="url"
                          placeholder="https://..."
                          value={currentVal}
                          onChange={e => {
                            const updated = [...(formData.images || ['', '', '', '', ''])];
                            updated[idx] = e.target.value;
                            setFormData({ ...formData, images: updated });
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:ring-1 focus:ring-indigo-500"
                        />

                        <div className="w-full h-20 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                          {currentVal ? (
                            <img
                              src={currentVal}
                              alt={`Slot ${idx + 1}`}
                              className="w-full h-full object-cover"
                              onError={e => { e.currentTarget.style.display = 'none'; }}
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-slate-300">
                              <ImageIcon size={18} />
                              <span className="text-[9px] font-semibold mt-0.5">Empty Slot</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">About Doctor / Biography</label>
                <textarea 
                  rows="3"
                  value={formData.about}
                  onChange={e => setFormData({...formData, about: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              {/* Organization Assignment Dropdown */}
              <div className="md:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Associate Organization (Optional)</label>
                <select
                  value={formData.organizationId}
                  onChange={e => setFormData({...formData, organizationId: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">None (Independent Platform Doctor - No Organization)</option>
                  {organizations.map(org => (
                    <option key={org._id} value={org._id}>{org.name}</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">Select "None" to detach this doctor from all organizations so they show as an independent directory doctor.</p>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Doctor Verification Status</label>
                <select
                  value={formData.status}
                  onChange={e => setFormData({...formData, status: e.target.value})}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Verified">Verified</option>
                  <option value="Active">Active</option>
                  <option value="Pending">Pending</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <div className="flex items-center gap-3 pt-6">
                <input
                  type="checkbox"
                  id="hideBookingCheck"
                  checked={formData.hideBookAppointment}
                  onChange={e => setFormData({...formData, hideBookAppointment: e.target.checked})}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                />
                <label htmlFor="hideBookingCheck" className="text-xs font-bold text-slate-700 cursor-pointer">
                  Hide "Book Clinic Visit" Slot Button on Public Site
                </label>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs hover:bg-slate-200 transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-8 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-indigo-700 transition-all disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-indigo-600/20"
              >
                {submitting && <Loader2 className="animate-spin" size={14} />}
                Save Changes
              </button>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
};

/* -------------------------------------------------------------
   CREATE DOCTOR MODAL COMPONENT
------------------------------------------------------------- */
const CreateDoctorModal = ({ isOpen, onClose, organizations, onDoctorCreated }) => {
  const [createFormData, setCreateFormData] = useState({
    name: '',
    photo: '',
    gender: 'Male',
    specialization: 'General Physician',
    qualification: 'MBBS',
    experience: 5,
    clinicName: '',
    address: '',
    city: 'Lucknow',
    fee: 500,
    phone: '',
    email: '',
    about: '',
    organizationId: ''
  });

  const [submitting, setSubmitting] = useState(false);
  const [successProfile, setSuccessProfile] = useState(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!createFormData.name || !createFormData.specialization || !createFormData.clinicName) {
      alert('Doctor Name, Specialization, and Clinic Name are required.');
      return;
    }
    try {
      setSubmitting(true);
      const cleanImgs = (createFormData.images || []).filter(u => typeof u === 'string' && u.trim().length > 0).map(u => u.trim());
      const payload = {
        ...createFormData,
        images: cleanImgs,
        clinicImages: cleanImgs
      };
      const res = await superAdminApi.createPublicDoctorProfile(payload);
      const fullUrl = `${window.location.origin}${res.publicUrl}`;
      setSuccessProfile({
        name: res.doctor.name,
        slug: res.slug,
        fullUrl: fullUrl,
        specialization: res.doctor.specialization,
        clinicName: res.doctor.clinicName,
        photo: res.doctor.photo
      });
      if (onDoctorCreated) onDoctorCreated();
    } catch (err) {
      console.error('Error creating public doctor profile:', err);
      alert(err.response?.data?.message || 'Failed to create doctor profile');
    } finally {
      setSubmitting(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col"
      >
        {/* Modal Header */}
        <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-indigo-900 to-slate-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-500/20 border border-indigo-400/30 rounded-xl flex items-center justify-center text-indigo-300">
              <Plus size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold">Create Public Doctor Profile</h2>
              <p className="text-xs text-indigo-200">Visible on Find Doctors page without needing an organization</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors text-slate-300">
            <XCircle size={24} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-8 bg-white">
          {successProfile ? (
            <div className="text-center py-8 space-y-6 animate-in fade-in duration-300">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 size={48} />
              </div>
              <div>
                <h3 className="text-2xl font-black text-slate-900">Doctor Profile Published!</h3>
                <p className="text-slate-500 text-sm mt-1">Profile for <span className="font-bold text-indigo-600">{successProfile.name}</span> is live and searchable.</p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl max-w-lg mx-auto space-y-3">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block text-left">Public Doctor Profile Link</span>
                <div className="flex items-center gap-2 bg-white p-2 border border-slate-200 rounded-xl">
                  <input 
                    type="text" 
                    readOnly 
                    value={successProfile.fullUrl} 
                    className="flex-1 text-xs font-bold text-slate-700 outline-none bg-transparent"
                  />
                  <button
                    onClick={() => copyToClipboard(successProfile.fullUrl)}
                    className="px-3 py-1.5 bg-indigo-50 text-indigo-600 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-indigo-100 transition-colors"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center gap-4 pt-4">
                <a 
                  href={successProfile.fullUrl} 
                  target="_blank" 
                  rel="noreferrer"
                  className="px-6 py-3 bg-indigo-600 text-white font-bold text-xs uppercase tracking-wider rounded-xl hover:bg-indigo-700 transition-all flex items-center gap-2 shadow-lg shadow-indigo-600/20"
                >
                  <ExternalLink size={16} /> View Public Profile Page
                </a>
                <button
                  onClick={() => {
                    setSuccessProfile(null);
                    onClose();
                  }}
                  className="px-6 py-3 border border-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider rounded-xl hover:bg-slate-50 transition-all"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Doctor Name *</label>
                  <input 
                    type="text" 
                    required
                    placeholder="e.g. Dr. Rajiv Sharma"
                    value={createFormData.name}
                    onChange={e => setCreateFormData({...createFormData, name: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                    <Stethoscope size={13} className="text-indigo-600" /> Specialization *
                  </label>
                  <input 
                    type="text" 
                    required
                    list="doctor-specialization-list"
                    placeholder="e.g. Dentist, General Physician, Cardiologist..."
                    value={createFormData.specialization}
                    onChange={e => setCreateFormData({...createFormData, specialization: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <datalist id="doctor-specialization-list">
                    <option value="General Physician" />
                    <option value="Dentist" />
                    <option value="Dental Surgeon" />
                    <option value="Orthodontist" />
                    <option value="Cardiologist" />
                    <option value="Dermatologist" />
                    <option value="Orthopedic Surgeon" />
                    <option value="Pediatrician" />
                    <option value="Gynecologist / Obstetrician" />
                    <option value="Neurologist" />
                    <option value="ENT Specialist" />
                    <option value="Psychiatrist" />
                    <option value="Ophthalmologist" />
                    <option value="Gastroenterologist" />
                    <option value="Pulmonologist" />
                    <option value="Physiotherapist" />
                    <option value="General Surgeon" />
                  </datalist>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                    <Building2 size={13} className="text-indigo-600" /> Clinic / Hospital Name *
                  </label>
                  <input 
                    type="text" 
                    required
                    placeholder="e.g. Aarogyam Medical Center"
                    value={createFormData.clinicName}
                    onChange={e => setCreateFormData({...createFormData, clinicName: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Gender *</label>
                  <select
                    value={createFormData.gender}
                    onChange={e => setCreateFormData({...createFormData, gender: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Male">Male Doctor</option>
                    <option value="Female">Female Doctor</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Qualification</label>
                  <input 
                    type="text" 
                    placeholder="e.g. MBBS, MD, BDS, MDS"
                    value={createFormData.qualification}
                    onChange={e => setCreateFormData({...createFormData, qualification: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Years of Experience</label>
                  <input 
                    type="number" 
                    min="0"
                    value={createFormData.experience}
                    onChange={e => setCreateFormData({...createFormData, experience: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">City / Location</label>
                  <input 
                    type="text" 
                    placeholder="e.g. Lucknow, Delhi, Mumbai"
                    value={createFormData.city}
                    onChange={e => setCreateFormData({...createFormData, city: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Full Clinic Address</label>
                  <input 
                    type="text" 
                    placeholder="e.g. 22 Brahmpuri, Near Jugauli Crossing, Indira Nagar, Lucknow"
                    value={createFormData.address}
                    onChange={e => setCreateFormData({...createFormData, address: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Consultation Fee (₹)</label>
                  <input 
                    type="number" 
                    placeholder="500"
                    value={createFormData.fee}
                    onChange={e => setCreateFormData({...createFormData, fee: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Direct Phone / Mobile</label>
                  <input 
                    type="tel" 
                    placeholder="e.g. 9876543210"
                    value={createFormData.phone}
                    onChange={e => setCreateFormData({...createFormData, phone: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Profile Photo URL</label>
                  <input 
                    type="url" 
                    placeholder="https://... (Leave blank for default avatar)"
                    value={createFormData.photo}
                    onChange={e => setCreateFormData({...createFormData, photo: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                {/* 5-Slot Doctor & Clinic Gallery URLs */}
                <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                        <ImageIcon size={16} className="text-indigo-600" /> Doctor & Clinic Gallery (Up to 5 Photos)
                      </label>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Add 4-5 image URLs (doctor photos, clinic interior, treatment rooms) displayed on their public profile in Find Doctors so patients can see real photos.
                      </p>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-full">
                      {(createFormData.images || []).filter(u => u && u.trim()).length} / 5 Added
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                    {[0, 1, 2, 3, 4].map(idx => {
                      const currentVal = (createFormData.images && createFormData.images[idx]) || '';
                      return (
                        <div key={idx} className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between shadow-xs space-y-2">
                          <div className="flex items-center justify-between text-[10px] font-black text-slate-500 uppercase tracking-wider">
                            <span>Photo #{idx + 1}</span>
                            {currentVal && (
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = [...(createFormData.images || ['', '', '', '', ''])];
                                  updated[idx] = '';
                                  setCreateFormData({ ...createFormData, images: updated });
                                }}
                                className="text-rose-500 hover:text-rose-700 text-[10px] font-bold"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                          
                          <input
                            type="url"
                            placeholder="https://..."
                            value={currentVal}
                            onChange={e => {
                              const updated = [...(createFormData.images || ['', '', '', '', ''])];
                              updated[idx] = e.target.value;
                              setCreateFormData({ ...createFormData, images: updated });
                            }}
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:ring-1 focus:ring-indigo-500"
                          />

                          <div className="w-full h-20 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                            {currentVal ? (
                              <img
                                src={currentVal}
                                alt={`Slot ${idx + 1}`}
                                className="w-full h-full object-cover"
                                onError={e => { e.currentTarget.style.display = 'none'; }}
                              />
                            ) : (
                              <div className="flex flex-col items-center justify-center text-slate-300">
                                <ImageIcon size={18} />
                                <span className="text-[9px] font-semibold mt-0.5">Empty Slot</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">About Doctor / Biography</label>
                  <textarea 
                    rows="3"
                    placeholder="Describe doctor background, achievements, treatment focus..."
                    value={createFormData.about}
                    onChange={e => setCreateFormData({...createFormData, about: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                  />
                </div>

                {/* Organization Selection (Default is None) */}
                <div className="md:col-span-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">Associate Organization (Optional)</label>
                  <select
                    value={createFormData.organizationId}
                    onChange={e => setCreateFormData({...createFormData, organizationId: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">None (Independent Platform Doctor - No Organization)</option>
                    {organizations.map(org => (
                      <option key={org._id} value={org._id}>{org.name}</option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">Leave as "None" so this doctor remains independent and shows on Find Doctors without belonging to any clinic.</p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2.5 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs hover:bg-slate-200 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-8 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-indigo-700 transition-all disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-indigo-600/20"
                >
                  {submitting && <Loader2 className="animate-spin" size={14} />}
                  Publish Doctor Profile
                </button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default Doctors;
