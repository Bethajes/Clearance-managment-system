import { Bell, Search, User, ChevronDown, Menu } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { buildPhotoUrl } from '../../utils/photoUrl'

export default function Navbar({ onMenuClick }) {
  const { user } = useAuth()

  return (
    <div className="h-16 bg-white border-b border-gray-200 px-4 md:px-8 flex items-center justify-between sticky top-0 z-40">
      {/* Mobile Menu Toggle */}
      <button 
        onClick={onMenuClick}
        className="lg:hidden p-2 text-gray-500 hover:bg-gray-50 rounded-lg mr-2"
      >
        <Menu size={24} />
      </button>

      {/* Search Bar - Hidden on small mobile */}
      <div className="flex-1 max-w-md hidden sm:block">
        <div className="relative group">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-aastu-blue transition-colors" size={18} />
          <input 
            type="text" 
            placeholder="Search for clearance, laptops, or services..." 
            className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-transparent rounded-xl text-sm focus:outline-none focus:bg-white focus:border-aastu-blue/20 transition-all"
          />
        </div>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2 md:gap-6">
        {/* Notifications */}
        <button className="relative p-2 text-gray-400 hover:text-aastu-blue hover:bg-gray-50 rounded-lg transition-all">
          <Bell size={20} />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full border-2 border-white"></span>
        </button>

        {/* Profile Dropdown */}
        <div className="flex items-center gap-3 md:pl-6 md:border-l border-gray-100 group cursor-pointer">
          <div className="hidden md:flex flex-col items-end">
            <span className="text-sm font-semibold text-gray-700 leading-tight">{user?.name}</span>
            <span className="text-[11px] font-medium text-gray-400 uppercase tracking-wider">{user?.studentId}</span>
          </div>
          <div className="relative">
            {user?.photo ? (
              <img 
                src={buildPhotoUrl(user.photo)} 
                alt={user.name} 
                className="w-9 h-9 rounded-xl object-cover ring-2 ring-gray-50 group-hover:ring-aastu-blue/10 transition-all" 
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-aastu-blue/10 flex items-center justify-center text-aastu-blue font-bold ring-2 ring-gray-50 group-hover:ring-aastu-blue/10 transition-all">
                {user?.name?.charAt(0)}
              </div>
            )}
            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-green-500 rounded-full border-2 border-white"></div>
          </div>
          <ChevronDown size={16} className="text-gray-400 group-hover:text-aastu-blue transition-all" />
        </div>
      </div>
    </div>
  )
}
