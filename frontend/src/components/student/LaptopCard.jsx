import { Laptop, QrCode, ShieldCheck, MapPin, Edit3, Trash2, ExternalLink, AlertTriangle } from 'lucide-react'
import { buildPhotoUrl } from '../../utils/photoUrl'

export default function LaptopCard({ laptop, onEdit, onRegenerate }) {
  const isVerified = laptop.verification_status === 'VERIFIED'
  const isOnCampus = laptop.is_in_campus

  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm hover:shadow-md transition-all group">
      <div className="flex flex-col sm:flex-row h-full">
        {/* Laptop Photo Section */}
        <div className="w-full sm:w-48 h-48 sm:h-auto relative overflow-hidden bg-gray-50">
          {laptop.photo_url ? (
            <img 
              src={buildPhotoUrl(laptop.photo_url)} 
              alt={laptop.brand} 
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Laptop size={48} className="text-gray-200" />
            </div>
          )}
          
          {/* Status Badges on Image */}
          <div className="absolute top-3 left-3 flex flex-col gap-2">
            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm ${
              isVerified ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'
            }`}>
              {isVerified ? <ShieldCheck size={12} /> : <Clock size={12} />}
              {isVerified ? 'Verified' : 'Pending'}
            </span>
            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm ${
              isOnCampus ? 'bg-blue-600 text-white' : 'bg-gray-600 text-white'
            }`}>
              <MapPin size={12} />
              {isOnCampus ? 'On Campus' : 'Off Campus'}
            </span>
          </div>
        </div>

        {/* Info Section */}
        <div className="flex-1 p-6 flex flex-col">
          <div className="flex items-start justify-between mb-2">
            <div>
              <h3 className="text-lg font-bold text-gray-800">{laptop.brand} {laptop.model}</h3>
              <p className="text-xs font-medium text-gray-400 uppercase tracking-widest mt-0.5">SERIAL: {laptop.serial_number}</p>
            </div>
            <div className="p-2 bg-gray-50 rounded-xl">
              <QrCode size={20} className="text-aastu-blue" />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-4 items-center">
            <div className="flex flex-col">
              <span className="text-[10px] text-gray-400 font-bold uppercase">Unique Code</span>
              <span className="text-sm font-mono font-bold text-aastu-blue tracking-wider">{laptop.qr_code}</span>
            </div>
            <div className="h-8 w-px bg-gray-100"></div>
            <div className="flex flex-col">
              <span className="text-[10px] text-gray-400 font-bold uppercase">Security Status</span>
              <span className={`text-sm font-bold ${isVerified ? 'text-emerald-600' : 'text-amber-600'}`}>
                {isVerified ? 'Secure' : 'Awaiting Review'}
              </span>
            </div>
          </div>

          <div className="mt-auto pt-6 flex flex-wrap items-center gap-3">
            <button 
              onClick={() => onEdit(laptop)}
              className="flex-1 min-w-[120px] flex items-center justify-center gap-2 px-4 py-2.5 bg-gray-50 text-gray-700 rounded-xl font-bold text-xs hover:bg-gray-100 transition-all"
            >
              <Edit3 size={14} /> Edit Details
            </button>
            <button 
              onClick={() => onRegenerate(laptop.id)}
              className="flex-1 min-w-[120px] flex items-center justify-center gap-2 px-4 py-2.5 bg-aastu-blue/5 text-aastu-blue rounded-xl font-bold text-xs hover:bg-aastu-blue/10 transition-all"
            >
              <QrCode size={14} /> New QR Code
            </button>
            <button className="p-2.5 text-rose-500 hover:bg-rose-50 rounded-xl transition-all" title="Report Lost/Stolen">
              <AlertTriangle size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Clock({ size, className }) {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      width={size} 
      height={size} 
      viewBox="0 0 24 24" 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      className={className}
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  )
}
