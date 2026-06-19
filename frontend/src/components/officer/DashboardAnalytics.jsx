import { CheckCircle2, AlertCircle, Flame, Clock } from 'lucide-react';

const StatCard = ({ label, value, colorClass, subLabel, emoji }) => (
  <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow">
    <div className="flex items-start gap-4">
      <div className={`p-3 rounded-2xl ${colorClass}`}>
        <span className="text-xl leading-none">{emoji}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">{label}</p>
        <h3 className="text-3xl font-black text-slate-800 tracking-tight">{value ?? '—'}</h3>
        {subLabel && <p className="text-xs text-slate-400 mt-1">{subLabel}</p>}
      </div>
    </div>
  </div>
);

/** Exception-based operations dashboard — 4 core metrics */
const DashboardAnalytics = ({ stats = {} }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <StatCard
      emoji="🟢"
      label="Fully Cleared Students"
      value={stats.fullyCleared ?? 0}
      colorClass="bg-emerald-50 text-emerald-600"
      subLabel="No active holds"
    />
    <StatCard
      emoji="🔴"
      label="Students On Hold"
      value={stats.studentsOnHold ?? stats.activeHolds ?? 0}
      colorClass="bg-red-50 text-red-600"
      subLabel="Unresolved obligations"
    />
    <StatCard
      emoji="🔵"
      label="Resolved Waiting Approval"
      value={stats.resolvedWaiting ?? 0}
      colorClass="bg-blue-50 text-blue-600"
      subLabel="Pending officer confirmation"
    />
    <StatCard
      emoji="⚠"
      label="High Severity Holds"
      value={stats.highSeverityHolds ?? 0}
      colorClass="bg-orange-50 text-orange-600"
      subLabel="HIGH or CRITICAL"
    />
  </div>
);

export default DashboardAnalytics;
