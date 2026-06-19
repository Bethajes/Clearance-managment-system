import { useState, useEffect } from 'react';
import API from '../api/axios';
import OfficerLayout from '../components/officer/OfficerLayout';
import { Settings, Bell, Shield, Save, CheckCircle2 } from 'lucide-react';

export default function OfficerSettings() {
  const [prefs, setPrefs] = useState({ IN_APP: true, EMAIL: false, SMS: false });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    API.get('/clearance/notifications/preferences').then(res => {
      const p = {};
      (res.data.preferences || []).forEach(pref => { p[pref.channel] = pref.enabled; });
      if (Object.keys(p).length > 0) setPrefs(prev => ({ ...prev, ...p }));
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await Promise.all(
        Object.entries(prefs).map(([channel, enabled]) =>
          API.put('/clearance/notifications/preferences', { channel, enabled })
        )
      );
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <OfficerLayout officeName="OFFICE SETTINGS">
      <div className="space-y-8 max-w-xl">
        <div>
          <h1 className="text-3xl font-black text-slate-800 tracking-tight">Office Settings</h1>
          <p className="text-slate-500 font-medium mt-1">Configure notification preferences and office options.</p>
        </div>

        {error && <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-sm font-bold border border-red-100">{error}</div>}
        {saved && (
          <div className="bg-emerald-50 text-emerald-700 p-4 rounded-2xl text-sm font-bold border border-emerald-100 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> Settings saved successfully.
          </div>
        )}

        {/* Notification Preferences */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8 space-y-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 rounded-2xl bg-blue-50"><Bell className="w-5 h-5 text-[#0033A0]" /></div>
            <h3 className="text-base font-bold text-slate-800">Notification Channels</h3>
          </div>
          {[
            { key: 'IN_APP', label: 'In-App Notifications', desc: 'Show alerts inside the dashboard.' },
            { key: 'EMAIL', label: 'Email Notifications', desc: 'Receive hold events via email.' },
            { key: 'SMS', label: 'SMS Notifications', desc: 'Receive critical holds via SMS.' },
          ].map(({ key, label, desc }) => (
            <div key={key} className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
              <div>
                <p className="text-sm font-semibold text-slate-800">{label}</p>
                <p className="text-xs text-slate-400 mt-0.5">{desc}</p>
              </div>
              <button onClick={() => setPrefs(prev => ({ ...prev, [key]: !prev[key] }))}
                className={`relative w-12 h-6 rounded-full transition-all duration-200 ${prefs[key] ? 'bg-[#0033A0]' : 'bg-slate-200'}`}>
                <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all duration-200 ${prefs[key] ? 'left-7' : 'left-1'}`} />
              </button>
            </div>
          ))}
        </div>

        {/* System Info */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-8 space-y-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 rounded-2xl bg-slate-50"><Shield className="w-5 h-5 text-slate-500" /></div>
            <h3 className="text-base font-bold text-slate-800">Clearance Model</h3>
          </div>
          <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100">
            <p className="text-sm font-bold text-emerald-800">🟢 Exception-Based Model Active</p>
            <p className="text-xs text-emerald-600 mt-1">
              Students are cleared by default. Your office only acts when a real issue exists by placing a hold.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs text-slate-500">
            <div className="p-3 bg-slate-50 rounded-xl"><span className="font-bold block text-slate-700">Place Hold</span>Flag a student when an issue is found</div>
            <div className="p-3 bg-slate-50 rounded-xl"><span className="font-bold block text-slate-700">Remove Hold</span>Resolve and clear the student</div>
          </div>
        </div>

        <button onClick={handleSave} disabled={saving}
          className="flex items-center gap-2 px-8 py-4 bg-[#0033A0] text-white rounded-2xl text-sm font-bold hover:bg-blue-800 transition-all shadow-md disabled:opacity-60">
          <Save className="w-4 h-4" />
          {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </div>
    </OfficerLayout>
  );
}
