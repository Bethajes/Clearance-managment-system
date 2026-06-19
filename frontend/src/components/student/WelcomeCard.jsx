import { buildPhotoUrl } from '../../utils/photoUrl'
import { BadgeCheck, GraduationCap, Calendar, User as UserIcon } from 'lucide-react'

export default function WelcomeCard({ user, clearance, onNavigate }) {
  const photo = user?.photo || clearance?.photo

  const getClearanceStatusColor = (status) => {
    switch (status) {
      case 'CLEARED': return 'bg-emerald-100 text-emerald-700 border-emerald-200'
      case 'PARTIALLY_CLEARED': return 'bg-blue-100 text-blue-700 border-blue-200'
      case 'REJECTED': return 'bg-rose-100 text-rose-700 border-rose-200'
      default: return 'bg-amber-100 text-amber-700 border-amber-200'
    }
  }

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden relative">
      {/* Decorative background */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-aastu-blue/5 rounded-full -mr-20 -mt-20 blur-3xl"></div>
      <div className="absolute bottom-0 left-0 w-32 h-32 bg-aastu-gold/5 rounded-full -ml-10 -mb-10 blur-2xl"></div>

      <div className="p-8 flex flex-col md:flex-row items-center gap-8 relative z-10">
        {/* Profile Image */}
        <div className="relative">
          {photo ? (
            <img 
              src={buildPhotoUrl(photo)} 
              alt={user.name} 
              className="w-32 h-32 rounded-3xl object-cover shadow-xl ring-4 ring-white" 
            />
          ) : (
            <div className="w-32 h-32 rounded-3xl bg-gradient-to-br from-aastu-blue to-blue-700 flex items-center justify-center text-white text-4xl font-bold shadow-xl ring-4 ring-white">
              {user?.name?.charAt(0)}
            </div>
          )}
          <div className="absolute -bottom-2 -right-2 bg-white p-2 rounded-xl shadow-lg border border-gray-50">
            <BadgeCheck className="text-aastu-blue" size={24} />
          </div>
        </div>

        {/* Info Section */}
        <div className="flex-1 text-center md:text-left">
          <div className="flex flex-col md:flex-row md:items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-gray-800">Welcome back, {user?.name?.split(' ')[0]}!</h1>
            <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${getClearanceStatusColor(clearance?.status)}`}>
              {clearance?.status?.replace('_', ' ') || 'NO ACTIVE REQUEST'}
            </span>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
            <div className="flex items-center gap-3 text-gray-500">
              <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center">
                <UserIcon size={16} />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Student ID</span>
                <span className="text-sm font-semibold text-gray-700">{user?.studentId}</span>
              </div>
            </div>
            
            <div className="flex items-center gap-3 text-gray-500">
              <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center">
                <GraduationCap size={16} />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Department</span>
                <span className="text-sm font-semibold text-gray-700">{user?.department || 'Information Technology'}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 text-gray-500">
              <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center">
                <Calendar size={16} />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Academic Year</span>
                <span className="text-sm font-semibold text-gray-700">{clearance?.academicYear || '2025/2026'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Action Button (Optional) */}
        <div className="md:border-l border-gray-100 md:pl-8 flex flex-col items-center justify-center">
          <div className="text-center mb-4">
            <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400 block mb-1">Overall Progress</span>
            <div className="text-3xl font-black text-aastu-blue">{clearance?.progressPercentage || 0}%</div>
          </div>
          <button 
            onClick={onNavigate}
            className="px-6 py-2.5 bg-aastu-blue text-white rounded-xl font-semibold text-sm hover:bg-blue-700 transition-all shadow-lg shadow-aastu-blue/20"
          >
            View Details
          </button>
        </div>
      </div>
    </div>
  )
}
