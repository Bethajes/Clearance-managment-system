import { useState } from 'react';
import OfficerLayout from '../components/officer/OfficerLayout';
import { useAuth } from '../context/AuthContext';
import { User, Mail, Shield, Building2, Calendar, Key } from 'lucide-react';

export default function OfficerProfile() {
  const { user } = useAuth();
  const [showChangePassword, setShowChangePassword] = useState(false);

  const roleLabels = {
    LIBRARY_OFFICER: 'Library Officer',
    FINANCE_OFFICER: 'Finance Officer',
    DORM_OFFICER: 'Dormitory Officer',
    REGISTRAR_OFFICER: 'Registrar Officer',
    DEPARTMENT_OFFICER: 'Department Officer',
    LAPTOP_SECURITY_OFFICER: 'Laptop Security Officer',
    ADMIN: 'System Administrator',
  };

  return (
    <OfficerLayout officeName="PROFILE">
      <div className="space-y-8 max-w-xl">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">My Profile</h1>
          <p className="text-slate-500 font-medium mt-1">Your account information and role details.</p>
        </div>

        {/* Avatar + Name */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8">
          <div className="flex items-center gap-6">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#0033A0] to-blue-600 flex items-center justify-center text-white text-3xl font-black shadow-lg">
              {user?.name?.charAt(0) || 'O'}
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-800">{user?.name || 'Officer'}</h2>
              <p className="text-sm text-slate-500 mt-1">{user?.email}</p>
              <span className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 bg-[#0033A0]/5 text-[#0033A0] rounded-full text-[10px] font-bold uppercase tracking-wider border border-[#0033A0]/10">
                <Shield className="w-3 h-3" />
                {roleLabels[user?.role] || user?.role}
              </span>
            </div>
          </div>
        </div>

        {/* Details */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8 space-y-5">
          <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest">Account Details</h3>
          {[
            { icon: User,     label: 'Full Name',   value: user?.name },
            { icon: Mail,     label: 'Email',       value: user?.email },
            { icon: Shield,   label: 'Role',        value: roleLabels[user?.role] || user?.role },
            { icon: Building2, label: 'Office',     value: roleLabels[user?.role]?.replace(' Officer','') || '—' },
            { icon: Calendar, label: 'Member Since', value: user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—' },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl">
              <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center border border-slate-200 shadow-sm">
                <Icon className="w-4 h-4 text-slate-500" />
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</p>
                <p className="text-sm font-semibold text-slate-700 mt-0.5">{value || '—'}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Change Password */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8">
          <button onClick={() => setShowChangePassword(v => !v)}
            className="flex items-center gap-3 text-sm font-bold text-[#0033A0] hover:opacity-80 transition-opacity">
            <Key className="w-4 h-4" />
            {showChangePassword ? 'Hide' : 'Change Password'}
          </button>
          {showChangePassword && (
            <div className="mt-6 space-y-4">
              {['Current Password', 'New Password', 'Confirm New Password'].map(label => (
                <div key={label}>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-1.5">{label}</label>
                  <input type="password"
                    className="w-full bg-slate-50 border-none rounded-2xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#0033A0]/10" />
                </div>
              ))}
              <button className="w-full py-3.5 bg-[#0033A0] text-white rounded-2xl text-sm font-bold hover:bg-blue-800 transition-all shadow-md mt-2">
                Update Password
              </button>
            </div>
          )}
        </div>
      </div>
    </OfficerLayout>
  );
}
