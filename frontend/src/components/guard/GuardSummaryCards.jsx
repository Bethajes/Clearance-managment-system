import { AlertTriangle, CheckCircle2, Laptop, XCircle } from 'lucide-react'

function SummaryCard({ icon: Icon, label, value, trend, tone }) {
  const iconStyles = {
    success: 'bg-emerald-100 text-emerald-600',
    danger: 'bg-red-100 text-red-600',
    warning: 'bg-amber-100 text-amber-600',
    primary: 'bg-blue-100 text-[#0B2A8A]',
  }
  const trendColors = {
    success: 'text-emerald-600',
    danger: 'text-red-600',
    warning: 'text-amber-600',
    primary: 'text-slate-500',
  }

  return (
    <div className="flex items-center gap-4 p-5 rounded-2xl border border-white/50 bg-white/70 backdrop-blur-md shadow-lg shadow-slate-900/5">
      <div className={`w-14 h-14 rounded-xl grid place-items-center shrink-0 ${iconStyles[tone]}`}>
        <Icon size={24} />
      </div>
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
        <div className="flex items-baseline gap-2">
          <strong className="text-3xl font-black text-slate-900">{value}</strong>
          <span className={`text-[11px] font-bold ${trendColors[tone]}`}>{trend}</span>
        </div>
      </div>
    </div>
  )
}

export default function GuardSummaryCards({ stats, loading }) {
  const s = stats || {}
  const cleared = loading ? '—' : (s.clearedStudentsToday ?? 0)
  const holds = loading ? '—' : (s.activeClearanceHolds ?? 0)
  const laptops = loading ? '—' : (s.laptopsVerifiedToday ?? 0)
  const alerts = loading ? '—' : (s.securityAlerts ?? 0)

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <SummaryCard
        icon={CheckCircle2}
        label="Cleared Students Today"
        value={cleared}
        trend="Exits with clearance"
        tone="success"
      />
      <SummaryCard
        icon={XCircle}
        label="Active Clearance Holds"
        value={holds}
        trend="Live department feed"
        tone="danger"
      />
      <SummaryCard
        icon={Laptop}
        label="Laptops Verified Today"
        value={laptops}
        trend={`${s.scansToday ?? 0} scans today`}
        tone="primary"
      />
      <SummaryCard
        icon={AlertTriangle}
        label="Security Alerts"
        value={alerts}
        trend="Requires attention"
        tone="warning"
      />
    </div>
  )
}
