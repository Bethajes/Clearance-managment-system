import { useEffect, useState, useCallback } from 'react';
import API from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import OfficerLayout from '../components/officer/OfficerLayout';
import { Search, Filter, Calendar, AlertCircle, Building2, User, CheckCircle2 } from 'lucide-react';

const SEVERITY_COLORS = {
  LOW:      'bg-blue-50 text-blue-600 border-blue-100',
  MEDIUM:   'bg-amber-50 text-amber-600 border-amber-100',
  HIGH:     'bg-orange-50 text-orange-600 border-orange-100',
  CRITICAL: 'bg-rose-50 text-rose-600 border-rose-100',
};

export default function OfficerActiveHolds() {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [holds, setHolds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    severity: '',
    department: '',
    dateRange: 'all', // all, today, week
  });

  const fetchHolds = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.severity) params.append('severity', filters.severity);
      if (filters.department) params.append('department', filters.department);
      
      if (filters.dateRange === 'today') {
        params.append('dateFrom', new Date().toISOString().split('T')[0]);
      } else if (filters.dateRange === 'week') {
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        params.append('dateFrom', weekAgo.toISOString().split('T')[0]);
      }

      const res = await API.get(`/holds/active?${params.toString()}`);
      setHolds(res.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load active holds.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { fetchHolds(); }, [fetchHolds]);

  useEffect(() => {
    if (!socket) return;
    const handleUpdate = () => fetchHolds();
    socket.on('clearance-update', handleUpdate);
    return () => socket.off('clearance-update', handleUpdate);
  }, [socket, fetchHolds]);

  return (
    <OfficerLayout officeName="ACTIVE HOLDS TRACKER">
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">Active Clearance Holds</h1>
          <p className="text-slate-500 font-medium mt-1">
            Global view of all unresolved student obligations across campus.
          </p>
        </div>

        {/* Filters */}
        <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Filters</span>
          </div>

          <select 
            value={filters.dateRange}
            onChange={e => setFilters({...filters, dateRange: e.target.value})}
            className="bg-slate-50 border-none rounded-xl px-4 py-2 text-xs font-bold text-slate-600 outline-none focus:ring-2 focus:ring-[#0033A0]/10"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="week">This Week</option>
          </select>

          <select 
            value={filters.severity}
            onChange={e => setFilters({...filters, severity: e.target.value})}
            className="bg-slate-50 border-none rounded-xl px-4 py-2 text-xs font-bold text-slate-600 outline-none focus:ring-2 focus:ring-[#0033A0]/10"
          >
            <option value="">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <select 
            value={filters.department}
            onChange={e => setFilters({...filters, department: e.target.value})}
            className="bg-slate-50 border-none rounded-xl px-4 py-2 text-xs font-bold text-slate-600 outline-none focus:ring-2 focus:ring-[#0033A0]/10"
          >
            <option value="">All Departments</option>
            <option value="LIBRARY">Library</option>
            <option value="FINANCE">Finance</option>
            <option value="REGISTRAR">Registrar</option>
            <option value="DORMITORY">Dormitory</option>
          </select>
        </div>

        {error && <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-sm font-bold">{error}</div>}

        {/* Holds Table */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Student</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Hold Type</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Office</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Severity</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Reason</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Created</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Status</th>
                  <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">Officer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {holds.length > 0 ? holds.map(hold => (
                  <tr key={hold.holdId} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-[#0033A0]/5 flex items-center justify-center text-[#0033A0] font-bold text-xs border border-[#0033A0]/10">
                          {hold.studentName?.charAt(0)}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-800 leading-none">{hold.studentName}</p>
                          <p className="text-[10px] text-slate-400 mt-1 font-mono">{hold.studentId}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-tighter">
                        {hold.holdType?.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs font-medium text-slate-600">{hold.officeName}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-black border ${SEVERITY_COLORS[hold.severity]}`}>
                        {hold.severity}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-xs text-slate-500 max-w-xs truncate" title={hold.reason}>{hold.reason}</p>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-xs font-medium text-slate-600">{new Date(hold.createdAt).toLocaleDateString()}</p>
                      <p className="text-[10px] text-slate-400">{new Date(hold.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className="inline-flex px-2.5 py-1 rounded-full text-[10px] font-black bg-red-50 text-red-700 border border-red-100">
                        Active
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs font-bold text-slate-600">{hold.officerName}</span>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="8" className="px-6 py-20 text-center">
                      <div className="flex flex-col items-center justify-center">
                        <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mb-4">
                          <CheckCircle2 className="w-8 h-8 text-emerald-600" />
                        </div>
                        <p className="text-slate-600 font-semibold text-lg">No active holds found.</p>
                        <p className="text-slate-400 text-sm mt-1">All students are currently healthy.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </OfficerLayout>
  );
}
