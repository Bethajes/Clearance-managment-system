import { Search } from 'lucide-react'
import { SEARCH_TYPES } from './constants'
import GuardQRScanner from './GuardQRScanner'

export default function QuickTools({
  searchType,
  setSearchType,
  showScanner,
  setShowScanner,
  onDetected,
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="inline-flex p-1 rounded-lg bg-blue-50 border border-slate-200">
        {SEARCH_TYPES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSearchType(id)}
            className={`px-3 py-2 rounded-md text-xs font-extrabold transition-all ${
              searchType === id ? 'bg-white text-[#0B2A8A] shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {searchType !== 'guestName' && (
        <button
          type="button"
          onClick={() => setShowScanner((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-[#0B2A8A] font-extrabold text-sm"
        >
          <Search size={16} />
          {showScanner ? 'Close Scanner' : 'Scan QR'}
        </button>
      )}
      {showScanner && <GuardQRScanner onDetected={onDetected} onClose={() => setShowScanner(false)} />}
    </div>
  )
}
