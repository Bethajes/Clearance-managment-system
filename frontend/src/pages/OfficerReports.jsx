import { useEffect, useState, useCallback } from 'react';
import API from '../api/axios';
import OfficerLayout from '../components/officer/OfficerLayout';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { BarChart3, TrendingUp, CheckCircle2, AlertCircle, Flame, CalendarClock } from 'lucide-react';

const DEPT_ICONS = {
  REGISTRAR: '🎓', LIBRARY: '📚', FINANCE: '💰',
  DORMITORY: '🏠', DEPARTMENT: '🏛️', LAPTOP_SECURITY: '💻',
};

const PIE_COLORS = ['#10b981', '#ef4444', '#f59e0b', '#3b82f6'];

export default function OfficerReports() {
  const [departments, setDepartments] = useState([]);
  const [selectedDept, setSelectedDept] = useState('');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    API.get('/clearance/departments').then(res => {
      const depts = res.data.departments || [];
      setDepartments(depts);
      if (depts.length > 0) setSelectedDept(depts[0].id);
    }).catch(() => {});
  }, []);

  const fetchStats = useCallback(async () => {
    if (!selectedDept) return;
    setLoading(true);
    try {
      const res = await API.get(`/holds/department/${selectedDept}`);
      setStats(res.data.stats || {});
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, [selectedDept]);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  const pieData = stats ? [
    { name: 'Fully Cleared', value: stats.fullyCleared || 0 },
    { name: 'Active Holds', value: stats.activeHolds || 0 },
    { name: 'High Severity', value: stats.highSeverityHolds || 0 },
    { name: 'Today', value: stats.holdsToday || 0 },
  ] : [];

  const barData = departments.map(d => ({ name: d.name?.split(' ')[0], dept: d.id }));

  return (
    <OfficerLayout officeName="REPORTS & ANALYTICS">
      <div className="space-y-8">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-3xl font-black text-slate-800 tracking-tight">Reports & Analytics</h1>
            <p className="text-slate-500 font-medium mt-1">Clearance performance metrics for your office.</p>
          </div>
          {departments.length > 1 && (
            <div className="bg-white p-1 rounded-2xl border border-slate-100 shadow-sm flex flex-wrap gap-1">
              {departments.map(dept => (
                <button key={dept.id} onClick={() => setSelectedDept(dept.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                    selectedDept === dept.id ? 'bg-[#0033A0] text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}>
                  {dept.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-sm font-bold border border-red-100">{error}</div>}

        {/* Stat Cards */}
        {stats && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { icon: CheckCircle2, label: 'Fully Cleared', value: stats.fullyCleared ?? 0, color: 'bg-emerald-50 text-emerald-600' },
              { icon: AlertCircle,  label: 'Active Holds',  value: stats.activeHolds ?? 0,  color: 'bg-red-50 text-red-600' },
              { icon: Flame,        label: 'High Severity', value: stats.highSeverityHolds ?? 0, color: 'bg-orange-50 text-orange-600' },
              { icon: CalendarClock, label: 'Holds Today',  value: stats.holdsToday ?? 0, color: 'bg-blue-50 text-blue-700' },
            ].map(({ icon: Icon, label, value, color }) => (
              <div key={label} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-start gap-4">
                <div className={`p-3 rounded-2xl ${color}`}><Icon className="w-6 h-6" /></div>
                <div>
                  <p className="text-slate-400 text-xs font-bold uppercase tracking-wider mb-1">{label}</p>
                  <h3 className="text-3xl font-black text-slate-800">{value}</h3>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Charts */}
        {stats && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8">
              <h3 className="text-base font-bold text-slate-800 mb-6">Status Distribution</h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={4} dataKey="value">
                      {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4">
                {pieData.map((item, i) => (
                  <div key={item.name} className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span className="text-xs text-slate-500">{item.name}: <strong>{item.value}</strong></span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8">
              <h3 className="text-base font-bold text-slate-800 mb-6">Department Comparison</h3>
              {departments.length > 0 ? (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={departments.map(d => ({ name: d.name?.split(' ')[0] || d.code, code: d.code }))} barSize={24}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Bar dataKey="code" fill="#0033A0" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-60 flex items-center justify-center text-slate-300">
                  <BarChart3 className="w-12 h-12" />
                </div>
              )}
            </div>
          </div>
        )}

        {loading && (
          <div className="text-center py-16 text-slate-400">Loading analytics…</div>
        )}
      </div>
    </OfficerLayout>
  );
}
