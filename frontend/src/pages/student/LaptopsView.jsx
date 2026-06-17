import { useState, useEffect, useCallback, useMemo } from 'react'
import { Plus, Laptop, Search, Filter, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import API from '../../api/axios'
import LaptopCard from '../../components/student/LaptopCard'

export default function LaptopsView() {
  const navigate = useNavigate()
  const [laptops, setLaptops] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [regenerating, setRegenerating] = useState(false)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  const fetchLaptops = useCallback(async () => {
    try {
      setLoading(true)
      const res = await API.get('/laptops/my')
      setLaptops(res.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLaptops()
  }, [fetchLaptops])

  const filteredLaptops = useMemo(() => {
    const q = searchQuery.toLowerCase()
    return laptops.filter(l => 
      l.brand.toLowerCase().includes(q) || 
      l.model.toLowerCase().includes(q) || 
      l.serial_number.toLowerCase().includes(q) ||
      l.qr_code.toLowerCase().includes(q)
    )
  }, [laptops, searchQuery])

  const handleRegenerate = async (id) => {
    if (!window.confirm('Are you sure you want to regenerate the QR code? The old one will become invalid.')) return
    try {
      setRegenerating(true)
      setError('')
      await API.post(`/laptops/${id}/regenerate-code`)
      setSuccess('QR code regenerated successfully!')
      fetchLaptops()
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to regenerate QR code.')
    } finally {
      setRegenerating(false)
    }
  }

  if (loading) {
    return <div className="animate-pulse space-y-4">
      {[1, 2, 3].map(i => <div key={i} className="h-48 bg-gray-100 rounded-2xl"></div>)}
    </div>
  }

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">My Laptops</h1>
          <p className="text-sm text-gray-500">Manage your registered devices and security status</p>
        </div>
        <button 
          onClick={() => navigate('/student/register')}
          className="flex items-center justify-center gap-2 px-6 py-3 bg-aastu-blue text-white rounded-xl font-bold shadow-lg shadow-aastu-blue/20 hover:bg-blue-700 transition-all"
        >
          <Plus size={20} /> Register New Laptop
        </button>
      </div>

      {success && (
        <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-2xl text-emerald-600 text-sm font-medium">
          {success}
        </div>
      )}

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-100 rounded-2xl text-rose-600 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input 
            type="text" 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by brand, model, or serial..." 
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-aastu-blue/10 focus:border-aastu-blue/20"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button className="flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-100 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-all">
          <Filter size={18} /> Filters
        </button>
      </div>

      {/* Laptops Grid */}
      <div className="grid grid-cols-1 gap-6">
        {filteredLaptops.length > 0 ? (
          filteredLaptops.map(laptop => (
            <LaptopCard 
              key={laptop.id} 
              laptop={laptop} 
              onEdit={(l) => navigate(`/student/register`, { state: { edit: l } })}
              onRegenerate={handleRegenerate}
            />
          ))
        ) : (
          <div className="bg-white p-20 rounded-3xl border border-dashed border-gray-200 text-center">
            <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Laptop className="text-gray-200" size={40} />
            </div>
            <h3 className="text-xl font-bold text-gray-800 mb-2">
              {searchQuery ? 'No Results Found' : 'No Laptops Found'}
            </h3>
            <p className="text-gray-500 text-sm max-w-xs mx-auto mb-8">
              {searchQuery 
                ? `We couldn't find any laptops matching "${searchQuery}".`
                : "You haven't registered any laptops yet. Register your device to ensure campus security."}
            </p>
            {!searchQuery && (
              <button 
                onClick={() => navigate('/student/register')}
                className="px-8 py-3 bg-aastu-blue text-white rounded-xl font-bold shadow-lg shadow-aastu-blue/20"
              >
                Register First Laptop
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
