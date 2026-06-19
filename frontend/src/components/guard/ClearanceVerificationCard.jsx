import { CheckCircle2, FileCheck2, XCircle } from 'lucide-react'
import { COLORS, DEPARTMENTS } from './constants'
import { findHoldForDepartment, formatHoldType } from './utils'

export default function ClearanceVerificationCard({ clearanceState }) {
  const holds = clearanceState.holds || []

  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg shadow-slate-900/5 h-full flex flex-col">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#0B2A8A] grid place-items-center">
          <FileCheck2 size={20} />
        </div>
        <div>
          <h2 className="font-bold text-slate-900">Clearance Verification</h2>
          <p className="text-xs text-slate-500 font-semibold">
            {clearanceState.source === 'live' ? 'Exception-based · Real-time' : 'Awaiting scan'}
          </p>
        </div>
      </div>

      <div
        className={`flex flex-col items-center text-center gap-2 p-6 rounded-2xl border mb-4 ${
          clearanceState.isFullyCleared
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-red-50 border-red-200 text-red-900'
        }`}
      >
        {clearanceState.isFullyCleared ? <CheckCircle2 size={36} /> : <XCircle size={36} />}
        <strong className="text-base font-black">
          {clearanceState.isFullyCleared ? '🟢 FULLY CLEARED' : '🔴 ACTIVE HOLDS DETECTED'}
        </strong>
        <p className="text-sm font-semibold opacity-90">{clearanceState.message}</p>
      </div>

      <div className="space-y-3 flex-1">
        {DEPARTMENTS.map((dept) => {
          const hold = findHoldForDepartment(holds, dept.code)
          const isHold = !!hold
          return (
            <div
              key={dept.code}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
              style={{ borderLeft: `4px solid ${isHold ? COLORS.danger : COLORS.success}` }}
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">{dept.emoji}</span>
                <div className="flex-1 flex justify-between items-center gap-2">
                  <strong className="text-sm text-slate-900">{dept.name}</strong>
                  <span
                    className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${
                      isHold
                        ? 'bg-red-100 text-red-700 border-red-200'
                        : 'bg-emerald-100 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {isHold ? 'HOLD' : 'CLEARED'}
                  </span>
                </div>
              </div>
              {isHold && (
                <p className="mt-2 text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-2 border-l-2 border-red-500">
                  <strong>{hold.holdType ? `${formatHoldType(hold.holdType)} · ` : ''}</strong>
                  Reason: {hold.reason}
                </p>
              )}
            </div>
          )
        })}
      </div>

      <div
        className={`mt-4 rounded-xl px-4 py-3 text-center text-xs font-black tracking-wide border ${
          clearanceState.isFullyCleared
            ? 'bg-emerald-800 text-white border-emerald-900'
            : 'bg-red-800 text-white border-red-900'
        }`}
      >
        {clearanceState.isFullyCleared
          ? '✅ AUTHORIZE EXIT — NO PENDING OBLIGATIONS'
          : '🚫 DO NOT AUTHORIZE EXIT — RESOLVE HOLDS FIRST'}
      </div>
    </div>
  )
}
