import { Activity, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'

const toneStyles = {
  approve: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  review: 'bg-amber-50 border-amber-200 text-amber-900',
  deny: 'bg-red-50 border-red-200 text-red-900',
}

export default function GuardDecisionBanner({ recommendation, loading }) {
  const { Icon } = recommendation
  const tone = recommendation.tone || 'review'

  return (
    <div className={`flex items-center gap-5 p-6 rounded-2xl border shadow-xl relative overflow-hidden ${toneStyles[tone]}`}>
      <div className="w-16 h-16 rounded-xl bg-white/90 grid place-items-center shadow-md shrink-0">
        {loading ? <Activity className="animate-pulse" size={28} /> : <Icon size={28} />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[11px] font-black tracking-widest opacity-80 mb-1">
          {loading ? 'ANALYZING...' : 'SYSTEM RECOMMENDATION'}
        </div>
        <strong className="block text-xl font-black leading-tight">
          {loading ? 'RECALCULATING STATUS' : recommendation.title}
        </strong>
        <p className="text-sm font-semibold opacity-90 mt-1">
          {loading ? 'Checking department holds and verification state...' : recommendation.detail}
        </p>
      </div>
      {!loading && (
        <div className="absolute -right-2 -bottom-2 opacity-20 hidden sm:block">
          <Icon size={48} />
        </div>
      )}
    </div>
  )
}
