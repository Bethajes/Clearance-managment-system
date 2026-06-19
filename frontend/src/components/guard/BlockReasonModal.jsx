import { useState } from 'react'
import { Ban } from 'lucide-react'

export default function BlockReasonModal({ laptop, onConfirm, onCancel }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!reason.trim()) {
      setError('Please provide a reason for blocking.')
      return
    }
    onConfirm(reason.trim())
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/45 grid place-items-center p-5" role="dialog" aria-modal="true">
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white rounded-xl p-5 shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-red-100 text-red-700 grid place-items-center">
            <Ban size={20} />
          </div>
          <div>
            <h2 className="font-bold text-slate-900">Block Laptop</h2>
            <p className="text-xs text-slate-500">
              {laptop?.brand} {laptop?.model} — {laptop?.serial_number}
            </p>
          </div>
        </div>
        <textarea
          className="w-full border border-slate-200 rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-red-200"
          placeholder="Reason for blocking..."
          value={reason}
          onChange={(e) => { setReason(e.target.value); setError('') }}
          rows={4}
          autoFocus
        />
        {error && <div className="mt-2 p-2 rounded-lg bg-red-50 text-red-800 text-sm font-bold">{error}</div>}
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg border border-slate-200 font-bold text-sm">
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 rounded-lg bg-red-600 text-white font-bold text-sm">
            Confirm Block
          </button>
        </div>
      </form>
    </div>
  )
}
