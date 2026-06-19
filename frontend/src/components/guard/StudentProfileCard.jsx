import { Shield, User } from 'lucide-react'
import { buildPhotoUrl } from '../../utils/photoUrl'
import { getStudentId } from './utils'

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-3 items-center border-b border-slate-100 pb-2.5 text-sm">
      <span className="text-slate-500 font-semibold">{label}</span>
      <strong className="text-slate-900 text-right">{value || 'N/A'}</strong>
    </div>
  )
}

export default function StudentProfileCard({ record }) {
  const email = record?.student_email || record?.owner_email

  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg shadow-slate-900/5 h-full">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#0B2A8A] grid place-items-center">
          <User size={20} />
        </div>
        <div>
          <h2 className="font-bold text-slate-900">Student Profile</h2>
          <p className="text-xs text-slate-500 font-semibold">Identity confirmation</p>
        </div>
      </div>

      <div className="flex flex-col items-center gap-4 mb-5">
        <div className="relative">
          {record?.student_photo_url ? (
            <img
              src={buildPhotoUrl(record.student_photo_url)}
              alt="Student"
              className="w-36 h-36 object-cover rounded-2xl border-4 border-white shadow-lg"
            />
          ) : (
            <div className="w-36 h-36 rounded-2xl bg-slate-100 grid place-items-center text-slate-400">
              <User size={56} />
            </div>
          )}
          {record && (
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold shadow">
              <Shield size={12} /> Verified ID
            </div>
          )}
        </div>
        <div className="text-center">
          <div className="text-lg font-black text-slate-900">
            {record?.student_full_name || record?.owner_name || 'No student selected'}
          </div>
          <div className="text-sm font-bold text-[#0B2A8A] mt-0.5">
            {getStudentId(record) || 'Search to load profile'}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <Row label="Department" value={record?.department} />
        <Row label="Program" value={record?.program} />
        <Row label="Year" value={record?.year} />
        <Row label="Phone" value={record?.phone} />
        <Row label="Email" value={email} />
      </div>
    </div>
  )
}
