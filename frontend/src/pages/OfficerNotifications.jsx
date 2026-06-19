import { useState, useEffect } from 'react';
import { useSocket } from '../context/SocketContext';
import OfficerLayout from '../components/officer/OfficerLayout';
import { Bell, CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

function NotifIcon({ type }) {
  if (type === 'CLEARANCE_HOLD') return <div className="w-9 h-9 rounded-xl bg-red-50 flex items-center justify-center"><AlertCircle className="w-5 h-5 text-red-500" /></div>;
  if (type === 'CLEARANCE_HOLD_REMOVED') return <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center"><CheckCircle2 className="w-5 h-5 text-emerald-500" /></div>;
  return <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center"><Info className="w-5 h-5 text-blue-500" /></div>;
}

export default function OfficerNotifications() {
  const { socket } = useSocket();
  const [notifications, setNotifications] = useState([
    { id: 'demo-1', type: 'CLEARANCE_HOLD', title: 'Hold Placed', body: 'A hold was placed on student ETS0221/15 by Library.', time: new Date().toISOString(), read: false },
    { id: 'demo-2', type: 'CLEARANCE_HOLD_REMOVED', title: 'Hold Removed', body: 'Hold on ETS0312/15 has been resolved. Student is now fully cleared.', time: new Date(Date.now() - 3600000).toISOString(), read: true },
    { id: 'demo-3', type: 'INFO', title: 'System Notice', body: 'Exception-based clearance model is now active. Students are cleared by default.', time: new Date(Date.now() - 7200000).toISOString(), read: true },
  ]);

  useEffect(() => {
    if (!socket) return;
    const handleUpdate = (data) => {
      setNotifications(prev => [{
        id: `live-${Date.now()}`,
        type: data.isFullyCleared ? 'CLEARANCE_HOLD_REMOVED' : 'CLEARANCE_HOLD',
        title: data.isFullyCleared ? 'Student Fully Cleared' : 'Active Hold Detected',
        body: `${data.studentId} — ${data.message || ''}`,
        time: new Date().toISOString(),
        read: false,
      }, ...prev].slice(0, 50));
    };
    socket.on('clearance-update', handleUpdate);
    return () => socket.off('clearance-update', handleUpdate);
  }, [socket]);

  const markAllRead = () => setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  const dismiss = (id) => setNotifications(prev => prev.filter(n => n.id !== id));
  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <OfficerLayout officeName="NOTIFICATIONS">
      <div className="space-y-8 max-w-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-black text-slate-800 tracking-tight">Notifications</h1>
            <p className="text-slate-500 font-medium mt-1">Real-time clearance events for your office.</p>
          </div>
          {unreadCount > 0 && (
            <button onClick={markAllRead}
              className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-200 transition-all">
              Mark all read ({unreadCount})
            </button>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          {notifications.length === 0 ? (
            <div className="p-20 text-center">
              <Bell className="w-12 h-12 text-slate-200 mx-auto mb-4" />
              <p className="text-slate-400 font-medium">No notifications yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {notifications.map(notif => (
                <div key={notif.id} className={`flex items-start gap-4 px-6 py-5 transition-colors ${notif.read ? '' : 'bg-blue-50/30'}`}>
                  <NotifIcon type={notif.type} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-sm font-bold ${notif.read ? 'text-slate-600' : 'text-slate-800'}`}>{notif.title}</p>
                      {!notif.read && <span className="w-2 h-2 rounded-full bg-[#0033A0] shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{notif.body}</p>
                    <p className="text-[10px] text-slate-400 mt-1.5 font-medium">
                      {new Date(notif.time).toLocaleString()}
                    </p>
                  </div>
                  <button onClick={() => dismiss(notif.id)}
                    className="p-1.5 text-slate-300 hover:text-slate-500 hover:bg-slate-100 rounded-lg transition-all shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </OfficerLayout>
  );
}
