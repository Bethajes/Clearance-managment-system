import { User, Mail, GraduationCap, MapPin, Calendar } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { buildPhotoUrl } from '../../utils/photoUrl'

export default function ProfileView() {
  const { user } = useAuth()
  const photo = user?.photo

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">My Profile</h1>
        <p className="text-sm text-gray-500">Manage your personal information and student records</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Profile Card */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden text-center p-8">
            <div className="relative inline-block mb-6">
              {photo ? (
                <img
                  src={buildPhotoUrl(photo)}
                  alt={user?.name || 'Student'}
                  className="w-32 h-32 rounded-full object-cover shadow-lg ring-4 ring-white"
                />
              ) : (
                <div className="w-32 h-32 bg-gradient-to-br from-aastu-blue to-blue-700 rounded-full flex items-center justify-center text-white text-4xl font-bold shadow-lg ring-4 ring-white">
                  {user?.name?.charAt(0) || <User size={64} />}
                </div>
              )}
            </div>
            <h2 className="text-xl font-bold text-gray-800">{user?.name || 'Student Name'}</h2>
            <p className="text-sm text-gray-500 font-medium mt-1">{user?.studentId || 'Student ID'}</p>
            <div className="mt-6 pt-6 border-t border-gray-50 flex flex-col gap-3">
               <span className="px-4 py-2 bg-emerald-50 text-emerald-600 rounded-xl text-xs font-bold uppercase tracking-wider">
                 Active Student
               </span>
            </div>
          </div>
        </div>

        {/* Details Section */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-gray-50">
              <h3 className="font-bold text-gray-800">Academic Information</h3>
            </div>
            <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
                  <GraduationCap size={12} /> Department
                </label>
                <p className="font-bold text-gray-700">{user?.department || 'Not Assigned'}</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
                  <Calendar size={12} /> Enrollment Year
                </label>
                <p className="font-bold text-gray-700">2023/24</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
                  <Mail size={12} /> University Email
                </label>
                <p className="font-bold text-gray-700">{user?.email || 'email@aastu.edu.et'}</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
                  <MapPin size={12} /> Campus
                </label>
                <p className="font-bold text-gray-700">Main Campus (Kilinto)</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden p-8 text-center border-dashed">
            <p className="text-gray-400 text-sm">More profile features coming soon.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
