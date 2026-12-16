import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import HorizontalAppointmentForm from './HorizontalAppointmentForm';
import DashboardPanel from './DashboardPanel.jsx';
import ClinicAnalytics from './Analytics/ClinicAnalytics.jsx';
import DoctorPanel from './Doctor/DoctorPanel.jsx';
import ReceptionistPanel from './Receptionist/ReceptionistPanel.jsx';
import AppointmentManagement from './AppointmentMgmt/AppointmentManagment.jsx';
import TrackAppointmentView from './AppointmentMgmt/TrackAppointmentView.jsx';
import AppointmentTable from './AppointmentMgmt/AppointmentTable.jsx';
import BillingDashboard from './Billing/BillingDashboard.jsx';
import UserManagementPanel from './UserManagementPanel.jsx';
import PatientProfileModal from './PatientProfileModal.jsx';
import DoctorProfileModal from './DoctorProfileModal.jsx';
import AdminDoctorSchedule from './Doctor/AdminDoctorSchedule.jsx';
import PatientPanel from './Patient/PatientPanel.jsx';
import NotesPage from './Notes/NotesPage.jsx';
import MessagesView from './Messaging/MessagesView.jsx';
import IntelligenceHub from './IntelligenceHub.jsx';
import WhatsAppCredits from '../../Pages/WhatsAppCredits.jsx';
import PharmacyDashboard from './Pharmacy/PharmacyDashboard.jsx';
import Inventory from './Pharmacy/Inventory.jsx';
import AddMedicine from './Pharmacy/AddMedicine.jsx';
import BulkUpload from './Pharmacy/BulkUpload.jsx';
import OpeningStock from './Pharmacy/OpeningStock.jsx';
import PurchaseStock from './Pharmacy/PurchaseStock.jsx';
import PharmacyBilling from './Pharmacy/PharmacyBilling.jsx';
import ExpiryLowStock from './Pharmacy/ExpiryLowStock.jsx';
import Suppliers from './Pharmacy/Suppliers.jsx';
import Reports from './Pharmacy/Reports.jsx';
import DentalEquipment from './Expenses/DentalEquipment.jsx';
import DentalConsumerProducts from './Expenses/DentalConsumerProducts.jsx';
import DentalLabExpenses from './Expenses/DentalLabExpenses.jsx';
import MoreExpenses from './Expenses/MoreExpenses.jsx';
import ExpenseDashboard from './Expenses/ExpenseDashboard.jsx';
import ExpenseReports from './Expenses/ExpenseReports.jsx';
import ExpenseAnalytics from './Expenses/ExpenseAnalytics.jsx';
import ConsultationVisits from './Expenses/ConsultationVisits.jsx';
import FollowUpReminderPanel from './FollowUpReminderPanel.jsx';
import DentistDashboard from './DentistDashboard.jsx';
import LabWorkDashboard from './LabWork/LabWorkDashboard.jsx';
import DoctorHomeDashboard from '../../components/doctor/DoctorHomeDashboard.jsx';
import TeleEmergencyPanel from '../../components/doctor/TeleEmergencyPanel.jsx';
import DoctorCommunityPanel from '../../components/Community/DoctorCommunityPanel.jsx';

const MainContent = ({
  activeTab,
  setActiveTab,
  selectedPatient,
  setSelectedPatient,
  rebookData,
  setRebookData,
  patients,
  patientsLoading,
  patientsError,
  handleViewPatient,
  openPatientForm,
  doctors,
  doctorsLoading,
  doctorsError,
  handleViewDoctor,
  handleEditDoctor,
  handleDeleteDoctor,
  openDoctorForm,
  onVerifyDoctor,
  onRejectDoctor,
  receptionists,
  receptionistsLoading,
  receptionistsError,
  openReceptionistForm,
  handleDeleteReceptionist,
  stats,
  timeRange,
  setTimeRange,
  selectedDoctorFilter,
  setSelectedDoctorFilter,
  openModal,
  appointmentTrendsData,
  revenueByDoctorData,
  monthlyIncomeExpenseData,
  selectedDoctor,
  setSelectedDoctor,
  handleEditDoctorFromProfile,
  handleDeleteDoctorFromProfile,
  refreshDoctors,
  // Pagination Props
  patientsCurrentPage,
  patientsTotalPages,
  onPatientsPageChange,
  onPatientsRefresh,
  patientsTotalItems,
  patientsLimit,
  patientsIsSeeAll,
  searchTerm,
  onPatientsSearch,
  doctorsCurrentPage,
  doctorsTotalPages,
  onDoctorsPageChange,
  doctorsTotalItems,
  limits,
  onAddMedicine,
  onEditMedicine,
  onAddStock,
  preSelectedMedicine,
  recentAppointments = [],
  todayRevenue = 0,
  totalAppointments = 0,
  unreadNotificationsCount = 0,
  onOpenNotifications,
  notifications,
  notificationsLoading = false,
  onNotificationClick,
  onMarkAllNotificationsRead
}) => {
  const { isDentistClinic } = useAuth();
  const content = useMemo(() => {
    if (selectedPatient) {
      return (
        <PatientProfileModal
          selectedPatient={selectedPatient}
          setSelectedPatient={setSelectedPatient}
        />
      );
    }

    switch (activeTab) {
      case 'Followup and Reminder':
        return <FollowUpReminderPanel />;
      case 'Dashboard':
        return (
          <div className="oviaan-doctor-surface md:bg-transparent min-h-full">
            <div className="md:hidden">
              <DoctorHomeDashboard
                onNavigateTab={(tab) => setActiveTab(tab)}
                onOpenPatientForm={openPatientForm}
                onOpenDoctorForm={openDoctorForm}
                patients={patients}
                totalPatients={patientsTotalItems}
                todayRevenue={todayRevenue}
                totalAppointments={totalAppointments}
                doctors={doctors}
                unreadNotificationsCount={unreadNotificationsCount}
                onOpenNotifications={onOpenNotifications}
                notifications={notifications}
                notificationsLoading={notificationsLoading}
                onNotificationClick={onNotificationClick}
                onMarkAllNotificationsRead={onMarkAllNotificationsRead}
              />
            </div>
            <div className="hidden md:block">
              <DashboardPanel
                stats={stats}
                timeRange={timeRange}
                setTimeRange={setTimeRange}
                selectedDoctorFilter={selectedDoctorFilter}
                setSelectedDoctorFilter={setSelectedDoctorFilter}
                doctors={doctors}
                openModal={openModal}
                openPatientForm={openPatientForm}
                openDoctorForm={openDoctorForm}
                appointmentTrendsData={appointmentTrendsData}
                revenueByDoctorData={revenueByDoctorData}
                monthlyIncomeExpenseData={monthlyIncomeExpenseData}
              />
            </div>
          </div>
        );
      case 'TeleEmergency':
        return <TeleEmergencyPanel onBack={() => setActiveTab('Dashboard')} />;
      case 'Community Q&A':
        return <DoctorCommunityPanel />;
      case 'Analysis':
        return <ClinicAnalytics />;
      case 'Patients':
        return (
          <PatientPanel
            patients={patients}
            patientsLoading={patientsLoading}
            patientsError={patientsError}
            onViewPatient={handleViewPatient}
            onAddPatient={openPatientForm}
            setActiveTab={setActiveTab}
            setRebookData={setRebookData}
            currentPage={patientsCurrentPage}
            totalPages={patientsTotalPages}
            totalItems={patientsTotalItems}
            itemsPerPage={patientsLimit || 15}
            isSeeAll={patientsIsSeeAll}
            onPageChange={onPatientsPageChange}
            onRefresh={onPatientsRefresh}
            searchTerm={searchTerm}
            onSearchChange={onPatientsSearch}
          />
        );
      case 'Notes':
      case 'Patient Notes':
        return <NotesPage onBack={() => setActiveTab('Patients')} />;
      case 'Doctor':
        return (
          <DoctorPanel
            doctors={doctors}
            doctorsLoading={doctorsLoading}
            doctorsError={doctorsError}
            onViewDoctor={handleViewDoctor}
            onEditDoctor={handleEditDoctor}
            onDeleteDoctor={handleDeleteDoctor}
            onAddDoctor={openDoctorForm}
            onVerifyDoctor={onVerifyDoctor}
            onRejectDoctor={onRejectDoctor}
            refreshDoctors={refreshDoctors}
            currentPage={doctorsCurrentPage}
            totalPages={doctorsTotalPages}
            totalItems={doctorsTotalItems}
            itemsPerPage={15}
            onPageChange={onDoctorsPageChange}
            limits={limits}
          />
        );
      case 'Doctor Schedule':
        return (
          <AdminDoctorSchedule
            doctors={doctors}
            doctorsLoading={doctorsLoading}
            doctorsError={doctorsError}
          />
        );
      case 'Receptionist':
        return (
          <ReceptionistPanel
            receptionists={receptionists}
            receptionistsLoading={receptionistsLoading}
            receptionistsError={receptionistsError}
            openReceptionistForm={openReceptionistForm}
            onViewReceptionist={(receptionist) => { }}
            onEditReceptionist={openReceptionistForm}
            onDeleteReceptionist={handleDeleteReceptionist}
            refreshReceptionists={() => { }}
            limits={limits}
          />
        );
      case 'Appointment Mgmt':
      case 'Calendar View':
        return (
          <AppointmentTable
            rebookData={rebookData}
            activeTab={activeTab}
          />
        );
      case 'New Appointment':
        return (
          <div className="p-0 md:p-6">
            <HorizontalAppointmentForm
              doctors={doctors}
              onSuccess={() => {
                setActiveTab('Appointment Mgmt');
                if (onPatientsRefresh) onPatientsRefresh();
              }}
              openDoctorForm={openDoctorForm}
              initialData={rebookData}
              limits={limits}
              totalDoctors={doctorsTotalItems}
            />
          </div>
        );
      case 'Today Appointment':
        return <TrackAppointmentView />;
      case 'Pharmacy Dashboard':
      case 'pharmacy-dashboard':
        return <PharmacyDashboard />;
      case 'Inventory':
      case 'pharmacy-inventory':
        return (
          <Inventory
            onAddMedicine={onAddMedicine}
            onEditMedicine={onEditMedicine}
            onAddStock={onAddStock}
          />
        );
      case 'Bulk Upload':
      case 'pharmacy-bulk-upload':
        return <BulkUpload />;
      case 'Opening Stock':
      case 'pharmacy-opening-stock':
        return <OpeningStock onAddMedicine={onAddMedicine} medicine={preSelectedMedicine} />;
      case 'Purchase Stock':
      case 'pharmacy-purchase-stock':
        return <PurchaseStock onAddMedicine={onAddMedicine} />;
      case 'Pharmacy Billing':
      case 'pharmacy-billing':
        return <PharmacyBilling />;
      case 'Expiry & Low Stock':
      case 'pharmacy-expiry-low-stock':
        return <ExpiryLowStock />;
      case 'Suppliers':
      case 'pharmacy-suppliers':
        return <Suppliers />;
      case 'Reports':
      case 'pharmacy-reports':
        return <Reports />;
      case 'Billing & Payments':
        return <BillingDashboard />;
      case 'Oviaan Intelligence':
        return <IntelligenceHub />;
      case 'User Management':
        return <UserManagementPanel limits={limits} />;
      case 'Messages':
        return (
          <div className="p-4 sm:p-6 h-full">
            <MessagesView />
          </div>
        );
      case 'WhatsApp Credits':
        return <WhatsAppCredits />;
      case 'Expense Dashboard':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <ExpenseDashboard setActiveTab={setActiveTab} />;
      case 'Expense Reports':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <ExpenseReports />;
      case 'Expense Analytics':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <ExpenseAnalytics />;
      case 'Dental Equipment':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <DentalEquipment />;
      case 'Dental Consumable Products':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <DentalConsumerProducts />;
      case 'Dental Lab Expenses':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <DentalLabExpenses />;
      case 'Consultation Visit':
        return <ConsultationVisits />;
      case 'More Expenses':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <MoreExpenses />;
      case 'Dentist Dashboard':
        return <DentistDashboard setActiveTab={setActiveTab} />;
      case 'Lab Work':
        if (!isDentistClinic) return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
        return <LabWorkDashboard />;
      default:
        return <div className="p-8 text-center text-gray-500 dark:text-gray-400">Select a section from the sidebar.</div>;
    }
  }, [
    activeTab,
    setActiveTab,
    selectedPatient,
    setSelectedPatient,
    patients,
    patientsLoading,
    patientsError,
    handleViewPatient,
    openPatientForm,
    doctors,
    doctorsLoading,
    doctorsError,
    handleViewDoctor,
    handleEditDoctor,
    handleDeleteDoctor,
    openDoctorForm,
    receptionists,
    receptionistsLoading,
    receptionistsError,
    openReceptionistForm,
    handleDeleteReceptionist,
    stats,
    timeRange,
    setTimeRange,
    selectedDoctorFilter,
    setSelectedDoctorFilter,
    openModal,
    appointmentTrendsData,
    revenueByDoctorData,
    monthlyIncomeExpenseData,
    recentAppointments,
    rebookData,
    preSelectedMedicine,
    isDentistClinic,
    todayRevenue,
    totalAppointments,
    unreadNotificationsCount,
    onOpenNotifications,
    notifications,
    notificationsLoading,
    onNotificationClick,
    onMarkAllNotificationsRead,
  ]);

  return (
    <>
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3 }}
          className="w-full h-full"
        >
          {content}
        </motion.div>
      </AnimatePresence>
      <DoctorProfileModal
        selectedDoctor={selectedDoctor}
        setSelectedDoctor={setSelectedDoctor}
        handleEditDoctorFromProfile={handleEditDoctorFromProfile}
        handleDeleteDoctorFromProfile={handleDeleteDoctorFromProfile}
      />
    </>
  );
};

export default MainContent;
