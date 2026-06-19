import { useState } from 'react'
import { User, UserPlus } from 'lucide-react'
import { registerGuest, guestEntry, guestExit } from '../../api/gate'
import { GUEST_FIELDS } from './constants'

export function GuestRegistrationForm({ onSuccess }) {
  const [form, setForm] = useState({
    guestName: '', phone: '', purpose: '', deviceBrand: '', deviceModel: '', serialNumber: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setResult(null)
    setLoading(true)
    try {
      const res = await registerGuest(form)
      setResult(res.data.guestPass)
      setForm({ guestName: '', phone: '', purpose: '', deviceBrand: '', deviceModel: '', serialNumber: '' })
      onSuccess?.()
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg">
      <div className="flex items-center gap-3 mb-4">
        <UserPlus size={20} className="text-[#0B2A8A]" />
        <div>
          <h2 className="font-bold text-slate-900">Guest Registration</h2>
          <p className="text-xs text-slate-500 font-semibold">Create a guest pass and device record.</p>
        </div>
      </div>
      {error && <div className="mb-3 p-3 rounded-lg bg-red-50 text-red-800 text-sm font-bold">{error}</div>}
      {result && (
        <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-center">
          <span className="block text-sm font-semibold text-amber-900">Guest registered</span>
          <strong className="text-2xl text-amber-950">{result.guestCode}</strong>
          <small className="block text-xs text-amber-800 mt-1">Use this 8-digit code for entry and exit scans.</small>
        </div>
      )}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {GUEST_FIELDS.map(({ key, label, placeholder }) => (
          <label key={key} className="flex flex-col gap-1.5 text-sm font-bold text-slate-800">
            <span>{label}</span>
            <input
              className="border border-slate-200 rounded-lg px-3 py-2.5 font-medium outline-none focus:ring-2 focus:ring-blue-100"
              placeholder={placeholder}
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              required
            />
          </label>
        ))}
        <button
          type="submit"
          disabled={loading}
          className="md:col-span-2 py-3 rounded-lg bg-[#0B2A8A] text-white font-extrabold disabled:opacity-50"
        >
          {loading ? 'Registering...' : 'Register Guest'}
        </button>
      </form>
    </div>
  )
}

export function GuestCard({ guest, onRefresh }) {
  const [actionLoading, setActionLoading] = useState(null)
  const [actionMsg, setActionMsg] = useState('')
  const [actionError, setActionError] = useState('')

  const doAction = async (type, apiFn) => {
    setActionLoading(type)
    setActionMsg('')
    setActionError('')
    try {
      await apiFn(guest.id)
      setActionMsg(`${type} successful`)
      onRefresh?.()
    } catch (err) {
      setActionError(err.response?.data?.message || `${type} failed`)
    } finally {
      setActionLoading(null)
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg">
      <div className="flex items-center gap-3 mb-4">
        <User size={20} className="text-[#0B2A8A]" />
        <div>
          <h2 className="font-bold text-slate-900">Guest Verification</h2>
          <p className="text-xs text-slate-500 font-semibold">Validate visitor identity and device.</p>
        </div>
      </div>
      {actionMsg && <div className="mb-3 p-3 rounded-lg bg-emerald-50 text-emerald-800 text-sm font-bold">{actionMsg}</div>}
      {actionError && <div className="mb-3 p-3 rounded-lg bg-red-50 text-red-800 text-sm font-bold">{actionError}</div>}
      <div className="grid grid-cols-[120px_1fr] gap-4">
        <div className="w-28 h-28 rounded-xl bg-slate-100 grid place-items-center text-slate-400">
          <User size={48} />
        </div>
        <div className="space-y-2 text-sm">
          <h3 className="font-black text-lg">{guest.guest_name}</h3>
          <p><span className="text-slate-500 font-semibold">Phone:</span> {guest.phone}</p>
          <p><span className="text-slate-500 font-semibold">Purpose:</span> {guest.purpose}</p>
          <p><span className="text-slate-500 font-semibold">Device:</span> {guest.device_brand} {guest.device_model}</p>
          <p><span className="text-slate-500 font-semibold">Serial:</span> {guest.serial_number}</p>
          <p><span className="text-slate-500 font-semibold">Campus:</span> {guest.is_in_campus ? 'On Campus' : 'Off Campus'}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-4">
        <button
          type="button"
          onClick={() => doAction('entry', guestEntry)}
          disabled={!!actionLoading}
          className="py-3 rounded-xl bg-blue-100 text-[#0B2A8A] font-extrabold text-sm disabled:opacity-50"
        >
          Allow Entry
        </button>
        <button
          type="button"
          onClick={() => doAction('exit', guestExit)}
          disabled={!!actionLoading}
          className="py-3 rounded-xl bg-amber-100 text-amber-900 font-extrabold text-sm disabled:opacity-50"
        >
          Allow Exit
        </button>
      </div>
    </div>
  )
}

export function GuestResults({ guests, onSelect }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg">
      <h2 className="font-bold text-slate-900 mb-3">
        Guest Matches ({guests.length})
      </h2>
      <div className="space-y-2">
        {guests.map((guest) => (
          <button
            key={guest.id}
            type="button"
            onClick={() => onSelect(guest)}
            className="w-full flex justify-between items-center p-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-left"
          >
            <span>
              <strong className="block text-slate-900">{guest.guest_name}</strong>
              <small className="text-slate-500">{guest.device_brand} — {guest.guest_code}</small>
            </span>
            <em className="text-xs font-bold not-italic text-slate-600">
              {guest.is_in_campus ? 'On Campus' : 'Off Campus'}
            </em>
          </button>
        ))}
      </div>
    </div>
  )
}
