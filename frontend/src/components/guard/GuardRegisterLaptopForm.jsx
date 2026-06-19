import { useState } from 'react'
import { Laptop } from 'lucide-react'
import API from '../../api/axios'

export default function GuardRegisterLaptopForm() {
  const [form, setForm] = useState({ studentId: '', serialNumber: '', brand: '', model: '' })
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [success, setSuccess] = useState(null)

  const fields = [
    { name: 'studentId', label: 'Student ID', placeholder: 'e.g. ETS0123/14' },
    { name: 'serialNumber', label: 'Serial Number', placeholder: 'e.g. SN123456' },
    { name: 'brand', label: 'Brand', placeholder: 'e.g. Dell' },
    { name: 'model', label: 'Model', placeholder: 'e.g. XPS 15' },
  ]

  const handleSubmit = async (e) => {
    e.preventDefault()
    setApiError('')
    setSuccess(null)
    const nextErrors = {}
    Object.entries(form).forEach(([key, value]) => {
      if (!value.trim()) nextErrors[key] = 'Required'
    })
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors)
      return
    }
    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('studentId', form.studentId.trim())
      fd.append('serialNumber', form.serialNumber.trim())
      fd.append('brand', form.brand.trim())
      fd.append('model', form.model.trim())
      const res = await API.post('/laptops/guard-register', fd)
      setSuccess(res.data)
      setForm({ studentId: '', serialNumber: '', brand: '', model: '' })
      setErrors({})
    } catch (err) {
      setApiError(err.response?.data?.message || 'Registration failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-5 shadow-lg">
      <div className="flex items-center gap-3 mb-4">
        <Laptop size={20} className="text-[#0B2A8A]" />
        <div>
          <h2 className="font-bold text-slate-900">Register Laptop</h2>
          <p className="text-xs text-slate-500 font-semibold">Register and prepare a device for guard verification.</p>
        </div>
      </div>
      {apiError && <div className="mb-3 p-3 rounded-lg bg-red-50 text-red-800 text-sm font-bold">{apiError}</div>}
      {success && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 text-emerald-800 text-sm font-bold">
          {success.laptop.brand} {success.laptop.model} registered. QR code: <strong>{success.qrCodeNumber}</strong>
        </div>
      )}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fields.map(({ name, label, placeholder }) => (
          <label key={name} className="flex flex-col gap-1.5 text-sm font-bold text-slate-800">
            <span>{label}</span>
            <input
              name={name}
              value={form[name]}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, [name]: e.target.value }))
                setErrors((prev) => ({ ...prev, [name]: undefined }))
              }}
              placeholder={placeholder}
              className={`border rounded-lg px-3 py-2.5 font-medium outline-none focus:ring-2 focus:ring-blue-100 ${
                errors[name] ? 'border-red-400' : 'border-slate-200'
              }`}
            />
            {errors[name] && <small className="text-red-600">{errors[name]}</small>}
          </label>
        ))}
        <button
          type="submit"
          disabled={submitting}
          className="md:col-span-2 py-3 rounded-lg bg-[#0B2A8A] text-white font-extrabold disabled:opacity-50"
        >
          {submitting ? 'Registering...' : 'Register Laptop'}
        </button>
      </form>
    </div>
  )
}
