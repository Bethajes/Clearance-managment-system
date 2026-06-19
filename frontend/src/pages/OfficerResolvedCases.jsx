import { useEffect, useState, useCallback } from 'react';
import API from '../api/axios';
import { useSocket } from '../context/SocketContext';
import OfficerLayout from '../components/officer/OfficerLayout';
import { CheckCircle2, Building2, User, Filter } from 'lucide-react';

const HOLD_TYPE_LABELS = {
  UNRETURNED_BOOK: 'Unreturned Book',
  UNPAID_FEE: 'Unpaid Fee',
  MISSING_DOCUMENT: 'Missing Document',
  EQUIPMENT_NOT_RETURNED: 'Equipment Not Returned',
  PROPERTY_DAMAGE: 'Property Damage',
  ACADEMIC_ISSUE: 'Academic Issue',
  OTHER: 'Other',
};

export default function OfficerResolvedCases() {
  const { socket } = useSocket();
  const [holds, setHolds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ dateRange: 'week', severity: '', department: '' });

  const fetchResolved = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      // Show only resolved (inactive) holds — we reuse active endpoint but filter client-side
      // since the backend /holds/active only returns active ones.
      // We fetch from department queue which includes all holds.
      const deptRes = await API.get('/clearance/departments');
      const depts = deptRes.data.departments || [];

      if (depts.length === 0) { setHolds([]); return; }

      // Get the first (or all) department(s) for this officer
      const allHolds = [];
      for (const dept of depts) {
        try {
          const res = await API.get(`/holds/department/${dept.id}`);
          const rows = res.data.data || [];
          rows.forEach(student => {
            (student.holds || []).filter(h => !h.isActive).forEach(h => {
              allHolds.push({
                ...h,
                studentName: student.studentName,
                studentId: student.studentId,
                departmentName: dept.name,
                departmentCode: dept.code,
              });
            });
          });
        } catch { /* skip */ }
      }
      setHolds(allHolds);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load resolved cases.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { fetchResolved(); }, [fetchResolved]);

  useEffect(() => {
    if (!socket) return;
    socket.on('clearance-update', fetchResolved);
    return () => socket.off('clearance-update', fetchResolved);
  }, [socket, fetchResolved]);

  return (
    <OfficerLayout officeName="RESOLVED CASES">
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">Resolved Cases</h1>
          <p className="text-slate-500 font-medium mt-1">Holds that have been successfully resolved by your office.</p>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Filters</span>
          </div>
          <select value={filters.dateRange} onChange={e => setFilters({...filters, dateRange: e.target.value})}
            className="bg-slate-50 border-none rounded-xl px-4 py-2 text-xs font-bold text-slate-600 outline-none">
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="week">This Week</option>
          </select>
          <select value={filters.severity} onChange={e => setFilters({...filters, severity: e.target.value})}
            className="bg-slate-50 border-none rounded-xl px-4 py-2 text-xs font-bold text-slate-600 outline-none">
            <option value="">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        {error && <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-sm font-bold border border-red-100">{error}</div>}

        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-4">
            <h3 className="text-lg font-bold text-slate-800">Resolved Holds</h3>
            <span className="bg-emerald-50 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full border border-emerald-100">
              {holds.length} Cases
            </span>
          </div>
          {loading ? (
            <div className="p-16 text-center text-slate-400">Loading resolved cases…</div>
          ) : holds.length === 0 ? (
            <div className="p-20 text-center">
              <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-8 h-8 text-slate-300" />
              </div>
              <p className="text-slate-500 font-semibold">No resolved cases yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 border-b border-slate-100">
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Student</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Hold Type</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Office</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Original Reason</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Resolution Note</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">Resolved At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {holds.map((hold, i) => (
                    <tr key={hold.id || i} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-700 font-bold text-xs border border-emerald-100">
                            {hold.studentName?.charAt(0)}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-800 leading-none">{hold.studentName}</p>
                            <p className="text-[10px] text-slate-400 mt-1 font-mono">{hold.studentId}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-xs font-bold text-slate-600">
                          {HOLD_TYPE_LABELS[hold.holdType] || hold.holdType}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          <span className="text-xs font-medium text-slate-600">{hold.departmentName}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-xs text-slate-500 max-w-[200px] truncate" title={hold.reason}>{hold.reason}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-xs text-emerald-600 italic max-w-[200px] truncate" title={hold.resolutionNote}>
                          {hold.resolutionNote || '—'}
                        </p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className="text-xs text-slate-400 font-medium">
                          {hold.resolvedAt ? new Date(hold.resolvedAt).toLocaleDateString() : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </OfficerLayout>
  );
}
