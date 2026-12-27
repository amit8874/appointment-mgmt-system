import React, { useState, useEffect } from 'react';
import {
  Users,
  MessageCircle,
  UserX,
  Search,
  Shield,
  Phone,
  MapPin,
  Clock,
  HelpCircle,
  Ban,
  CheckCircle2,
  Download,
  RefreshCw
} from 'lucide-react';
import { superAdminApi } from '../../services/api';
import { toast } from 'react-toastify';
import { getLocalTodayYMD } from '../../utils/dateUtils';

const CommunityUsers = () => {
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({
    totalUsers: 0,
    whatsappUsers: 0,
    anonymousUsers: 0,
    totalQuestionsAsked: 0
  });
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');

  const fetchCommunityUsers = async () => {
    try {
      setLoading(true);
      const data = await superAdminApi.getCommunityUsers({ type: typeFilter, search });
      setUsers(data.users || []);
      setStats(data.stats || {
        totalUsers: 0,
        whatsappUsers: 0,
        anonymousUsers: 0,
        totalQuestionsAsked: 0
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load community users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(fetchCommunityUsers, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter, search]);

  const handleToggleBlock = async (userId) => {
    try {
      const res = await superAdminApi.toggleBlockCommunityUser(userId);
      setUsers(prev => prev.map(u => (u._id === userId ? { ...u, isBlocked: res.isBlocked } : u)));
      toast.success(res.isBlocked ? 'User restricted from posting' : 'User restriction lifted');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  const handleExportCsv = () => {
    const headers = ['Name', 'Account Type', 'Phone', 'City', 'Age', 'Questions Count', 'Joined', 'Last Active', 'Status'];
    const rows = users.map(u => [
      `"${(u.name || '').replace(/"/g, '""')}"`,
      u.userType === 'whatsapp' ? 'WhatsApp OTP' : 'Anonymous',
      `"${u.phone || '—'}"`,
      `"${u.city || '—'}"`,
      u.age ?? '',
      u.questionsCount || 0,
      u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-GB') : '',
      u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleDateString('en-GB') : '',
      u.isBlocked ? 'Blocked' : 'Active'
    ].join(','));

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oviaan-community-users-${getLocalTodayYMD()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight">Oviaan Community Users</h1>
          <p className="text-sm text-gray-500 mt-1">
            Directory of community participants (WhatsApp OTP & Anonymous guests).
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchCommunityUsers}
            className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 flex items-center gap-1.5 shadow-sm"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            onClick={handleExportCsv}
            disabled={users.length === 0}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
        <Shield className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-black text-emerald-900 uppercase tracking-wider">Patient Privacy Mode Enabled</p>
          <p className="text-xs text-emerald-700 mt-0.5">
            Only user profile metadata and question counts are displayed here. Individual medical questions and health concerns are strictly hidden from this panel.
          </p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Total Users</span>
            <Users className="w-5 h-5 text-indigo-500" />
          </div>
          <p className="text-3xl font-black text-gray-900 mt-2">{stats.totalUsers}</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">WhatsApp OTP Users</span>
            <MessageCircle className="w-5 h-5 text-emerald-500" />
          </div>
          <p className="text-3xl font-black text-emerald-600 mt-2">{stats.whatsappUsers}</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Anonymous Guests</span>
            <UserX className="w-5 h-5 text-amber-500" />
          </div>
          <p className="text-3xl font-black text-amber-600 mt-2">{stats.anonymousUsers}</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Questions Asked</span>
            <HelpCircle className="w-5 h-5 text-blue-500" />
          </div>
          <p className="text-3xl font-black text-blue-600 mt-2">{stats.totalQuestionsAsked}</p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { id: 'all', label: 'All Users' },
            { id: 'whatsapp', label: 'WhatsApp OTP' },
            { id: 'anonymous', label: 'Anonymous Guests' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setTypeFilter(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                typeFilter === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, city..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-gray-200 text-xs font-medium outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-100 text-[11px] font-black text-gray-500 uppercase tracking-wider">
                <th className="py-3.5 px-5">User</th>
                <th className="py-3.5 px-4">Login Type</th>
                <th className="py-3.5 px-4">WhatsApp / Phone</th>
                <th className="py-3.5 px-4">City & Age</th>
                <th className="py-3.5 px-4 text-center">Questions Count</th>
                <th className="py-3.5 px-4">Last Active</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-gray-400 text-xs font-bold">
                    Loading community users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-gray-400 text-xs font-bold">
                    No community users found yet.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u._id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        {u.avatar ? (
                          <img
                            src={u.avatar}
                            alt={u.name}
                            className="w-9 h-9 rounded-full object-cover border border-gray-200 shrink-0"
                          />
                        ) : (
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                            u.userType === 'whatsapp'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-gray-100 text-gray-500'
                          }`}>
                            {(u.name || 'A').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-gray-900 text-sm">{u.name}</p>
                          <p className="text-[11px] text-gray-400">
                            Joined {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-GB') : '—'}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {u.userType === 'whatsapp' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                          <CheckCircle2 size={12} />
                          WhatsApp OTP
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                          <UserX size={12} />
                          Anonymous
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-xs font-semibold text-gray-700">
                      <span className="inline-flex items-center gap-1.5">
                        <Phone size={12} className="text-gray-400" />
                        {u.phone || '—'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-xs text-gray-600">
                      <div className="flex flex-col">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <MapPin size={12} className="text-gray-400" />
                          {u.city || '—'}
                        </span>
                        {u.age !== null && u.age !== undefined && (
                          <span className="text-[11px] text-gray-400">Age: {u.age}</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[28px] px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-black text-xs">
                        {u.questionsCount || 0}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-xs text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} className="text-gray-400" />
                        {u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleDateString('en-GB') : '—'}
                      </span>
                    </td>

                    <td className="py-3.5 px-5 text-right">
                      <button
                        onClick={() => handleToggleBlock(u._id)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          u.isBlocked
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        <Ban size={12} />
                        {u.isBlocked ? 'Unblock' : 'Block'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default CommunityUsers;
