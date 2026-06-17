import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  ClipboardList, 
  UserX, 
  CheckCircle2, 
  Search, 
  BarChart3, 
  Bell, 
  Settings, 
  User, 
  LogOut, 
  Menu, 
  X,
  ChevronLeft,
  ChevronRight,
  ShieldCheck
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const OfficerLayout = ({ children, officeName = "OFFICE OF THE REGISTRAR", divisionName = "Academic Records & Compliance" }) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const menuItems = [
    { icon: LayoutDashboard, label: 'Dashboard', path: '/officer/dashboard' },
    { icon: ClipboardList, label: 'Clearance Queue', path: '/officer/queue' },
    { icon: UserX, label: 'Students On Hold', path: '/officer/holds' },
    { icon: CheckCircle2, label: 'Resolved Cases', path: '/officer/resolved' },
    { icon: Search, label: 'Search Students', path: '/officer/search' },
    { icon: BarChart3, label: 'Reports & Analytics', path: '/officer/reports' },
    { icon: Bell, label: 'Notifications', path: '/officer/notifications' },
    { icon: Settings, label: 'Office Settings', path: '/officer/settings' },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex font-sans text-slate-900">
      {/* Sidebar */}
      <aside 
        className={`${
          isSidebarOpen ? 'w-64' : 'w-20'
        } bg-[#0033A0] text-white fixed h-full transition-all duration-300 ease-in-out z-30 shadow-xl flex flex-col`}
      >
        {/* Sidebar Header / Branding */}
        <div className="p-6 flex items-center justify-between border-b border-white/10">
          <div className={`flex items-center gap-3 ${!isSidebarOpen && 'justify-center w-full'}`}>
            <div className="bg-[#F4B400] p-2 rounded-lg shrink-0">
              <ShieldCheck className="w-6 h-6 text-[#0033A0]" />
            </div>
            {isSidebarOpen && (
              <div className="overflow-hidden whitespace-nowrap">
                <h1 className="font-bold text-lg leading-tight tracking-tight">AASTU</h1>
                <p className="text-[10px] text-blue-100/70 font-medium uppercase tracking-wider">Clearance Gate</p>
              </div>
            )}
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 py-6 overflow-y-auto overflow-x-hidden custom-scrollbar">
          <ul className="space-y-1 px-3">
            {menuItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group ${
                      isActive 
                        ? 'bg-white/15 text-white shadow-sm' 
                        : 'text-blue-100/70 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <item.icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-[#F4B400]' : 'group-hover:text-white'}`} />
                    {isSidebarOpen && (
                      <span className="font-medium text-sm tracking-wide truncate">{item.label}</span>
                    )}
                    {isActive && isSidebarOpen && (
                      <div className="ml-auto w-1.5 h-1.5 rounded-full bg-[#F4B400]" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Sidebar Footer / User Profile */}
        <div className="p-4 border-t border-white/10">
          <div className={`flex flex-col gap-2 ${!isSidebarOpen && 'items-center'}`}>
            {isSidebarOpen && (
              <div className="px-2 mb-2">
                <p className="text-[10px] font-bold text-blue-100/40 uppercase tracking-widest">Account</p>
              </div>
            )}
            <Link
              to="/officer/profile"
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 text-blue-100/70 hover:bg-white/5 hover:text-white ${
                location.pathname === '/officer/profile' ? 'bg-white/15 text-white' : ''
              }`}
            >
              <User className="w-5 h-5 shrink-0" />
              {isSidebarOpen && <span className="font-medium text-sm tracking-wide">Profile</span>}
            </Link>
            <button
              onClick={handleLogout}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 text-blue-100/70 hover:bg-rose-500/20 hover:text-rose-200 w-full text-left`}
            >
              <LogOut className="w-5 h-5 shrink-0" />
              {isSidebarOpen && <span className="font-medium text-sm tracking-wide">Logout</span>}
            </button>
          </div>
        </div>

        {/* Sidebar Toggle Button */}
        <button 
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="absolute -right-3 top-20 bg-white text-[#0033A0] rounded-full p-1 shadow-md border border-slate-100 hover:bg-slate-50 transition-colors z-40"
        >
          {isSidebarOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
      </aside>

      {/* Main Content Area */}
      <main className={`flex-1 transition-all duration-300 ease-in-out ${isSidebarOpen ? 'ml-64' : 'ml-20'}`}>
        {/* Top Navbar */}
        <header className="sticky top-0 bg-white/80 backdrop-blur-md border-b border-slate-200 z-20 px-8 h-20 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <div className="hidden lg:flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-[#0033A0]/5 flex items-center justify-center border border-[#0033A0]/10">
                <ShieldCheck className="w-5 h-5 text-[#0033A0]" />
              </div>
              <div>
                <h2 className="font-bold text-slate-800 text-sm leading-tight uppercase tracking-tight">{officeName}</h2>
                <p className="text-slate-500 text-[10px] font-medium uppercase tracking-wider">{divisionName}</p>
              </div>
            </div>

            {/* Global Search */}
            <div className="relative group max-w-md w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#0033A0] transition-colors" />
              <input 
                type="text" 
                placeholder="Search students, IDs, or cases..."
                className="bg-slate-100 border-none rounded-2xl pl-10 pr-4 py-2.5 text-sm w-64 md:w-80 focus:ring-2 focus:ring-[#0033A0]/10 focus:bg-white transition-all outline-none text-slate-700"
              />
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Office Badge */}
            <div className="hidden sm:flex items-center gap-2 bg-emerald-50 text-emerald-700 px-3 py-1.5 rounded-full border border-emerald-100">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[10px] font-bold uppercase tracking-wider">Active Terminal</span>
            </div>

            {/* Notifications */}
            <button className="p-2.5 text-slate-500 hover:bg-slate-100 rounded-xl transition-colors relative">
              <Bell className="w-5 h-5" />
              <span className="absolute top-2 right-2 w-2 h-2 bg-rose-500 rounded-full border-2 border-white" />
            </button>

            {/* User Dropdown */}
            <div className="relative">
              <button 
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                className="flex items-center gap-3 p-1.5 pl-3 hover:bg-slate-100 rounded-2xl transition-all border border-transparent hover:border-slate-200"
              >
                <div className="text-right hidden md:block">
                  <p className="text-xs font-bold text-slate-800 leading-none">{user?.name || 'Officer Name'}</p>
                  <p className="text-[10px] text-slate-500 mt-1 uppercase font-semibold">{user?.role || 'OFFICER'}</p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0033A0] to-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-md">
                  {user?.name?.charAt(0) || 'O'}
                </div>
              </button>

              {isProfileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="px-4 py-2 border-b border-slate-50 mb-1">
                    <p className="text-xs font-bold text-slate-800">{user?.name}</p>
                    <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
                  </div>
                  <Link to="/officer/profile" className="flex items-center gap-2 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors">
                    <User className="w-4 h-4" /> Profile Settings
                  </Link>
                  <Link to="/officer/settings" className="flex items-center gap-2 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors">
                    <Settings className="w-4 h-4" /> Office Config
                  </Link>
                  <div className="h-px bg-slate-50 my-1" />
                  <button 
                    onClick={handleLogout}
                    className="flex items-center gap-2 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 w-full text-left transition-colors"
                  >
                    <LogOut className="w-4 h-4" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-8">
          {children}
        </div>
      </main>
    </div>
  );
};

export default OfficerLayout;
