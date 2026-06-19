import { Activity, Ban, CheckCircle2, DoorClosed, DoorOpen, Laptop } from 'lucide-react'
import { buildPhotoUrl } from '../../utils/photoUrl'
import { formatTime, statusLabel } from './utils'

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-3 items-center border-b border-slate-100 pb-2.5 text-sm">
      <span className="text-slate-500 font-semibold">{label}</span>
      <strong className="text-slate-900 text-right">{value || 'N/A'}</strong>
    </div>
  )
}

function statusBadgeClass(status) {
  if (status === 'VERIFIED') return 'bg-emerald-100 text-emerald-800 border-emerald-200'
  if (status === 'BLOCKED') return 'bg-red-100 text-red-800 border-red-200'
  return 'bg-amber-100 text-amber-800 border-amber-200'
}

export default function LaptopVerificationCard({
  record,
  clearanceState,
  onVerify,
  onEntry,
  onExit,
  onBlock,
  actionLoading,
}) {
  const status = record?.verification_status
  const exitBlocked = !clearanceState?.isFullyCleared

  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg shadow-slate-900/5 h-full flex flex-col">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#0B2A8A] grid place-items-center">
          <Laptop size={20} />
        </div>
        <div>
          <h2 className="font-bold text-slate-900">Laptop Verification</h2>
          <p className="text-xs text-slate-500 font-semibold">Device ownership and movement</p>
        </div>
      </div>

      <div className="flex justify-center mb-4">
        <div className="relative">
          {record?.photo_url ? (
            <img
              src={buildPhotoUrl(record.photo_url)}
              alt="Laptop"
              className="w-52 h-36 object-cover rounded-xl border-4 border-white shadow-lg"
            />
          ) : (
            <div className="w-52 h-36 rounded-xl bg-slate-100 grid place-items-center text-slate-400">
              <Laptop size={56} />
            </div>
          )}
          {record && (
            <div className={`absolute -bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-extrabold shadow ${statusBadgeClass(status)}`}>
              {status === 'VERIFIED' ? <CheckCircle2 size={12} /> : status === 'BLOCKED' ? <Ban size={12} /> : <Activity size={12} />}
              {statusLabel(status)}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3 flex-1">
        <Row label="Brand" value={record?.brand} />
        <Row label="Model" value={record?.model} />
        <Row label="Serial Number" value={record?.serial_number} />
        <Row label="Registration Status" value={status ? statusLabel(status) : undefined} />
        <Row label="Last Entry Time" value={record?.last_entry_at ? formatTime(record.last_entry_at) : undefined} />
        <Row label="Last Exit Time" value={record?.last_exit_at ? formatTime(record.last_exit_at) : undefined} />
        <Row
          label="Current Campus Status"
          value={record ? (record.is_in_campus ? 'On Campus' : 'Off Campus') : undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-2 mt-5">
        {status === 'PENDING' && (
          <button
            type="button"
            onClick={onVerify}
            disabled={!!actionLoading}
            className="col-span-2 flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200 font-extrabold text-sm disabled:opacity-50"
          >
            <CheckCircle2 size={16} /> Verify
          </button>
        )}
        <button
          type="button"
          onClick={onEntry}
          disabled={!record || status !== 'VERIFIED' || !!actionLoading}
          className="flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-100 text-[#0B2A8A] border border-blue-200 font-extrabold text-sm disabled:opacity-50"
        >
          <DoorOpen size={16} /> Allow Entry
        </button>
        <button
          type="button"
          onClick={onExit}
          disabled={!record || status !== 'VERIFIED' || exitBlocked || !!actionLoading}
          title={exitBlocked ? 'Student has active clearance holds' : undefined}
          className="flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-100 text-amber-900 border border-amber-200 font-extrabold text-sm disabled:opacity-50"
        >
          <DoorClosed size={16} /> Allow Exit
        </button>
        <button
          type="button"
          onClick={onBlock}
          disabled={!record || status === 'BLOCKED' || !!actionLoading}
          className="col-span-2 flex items-center justify-center gap-2 py-3 rounded-xl bg-red-100 text-red-800 border border-red-200 font-extrabold text-sm disabled:opacity-50"
        >
          <Ban size={16} /> Block Laptop
        </button>
      </div>
    </div>
  )
}
