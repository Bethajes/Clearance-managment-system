import { Settings as SettingsIcon, Bell, Lock, Shield, Eye, Globe } from 'lucide-react'

export default function SettingsView() {
  const sections = [
    {
      title: 'Notifications',
      icon: Bell,
      color: 'blue',
      items: [
        { label: 'Push Notifications', desc: 'Receive real-time alerts on your device', enabled: true },
        { label: 'Email Alerts', desc: 'Get clearance status updates via email', enabled: false },
      ]
    },
    {
      title: 'Privacy & Security',
      icon: Lock,
      color: 'indigo',
      items: [
        { label: 'Two-Factor Auth', desc: 'Add an extra layer of security', enabled: false },
        { label: 'Public Profile', desc: 'Make your academic status visible', enabled: true },
      ]
    }
  ]

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Settings</h1>
        <p className="text-sm text-gray-500">Customize your portal experience and security preferences</p>
      </div>

      <div className="space-y-6">
        {sections.map((section, idx) => (
          <div key={idx} className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-gray-50 flex items-center gap-3">
              <div className={`p-2 rounded-xl bg-${section.color}-50 text-${section.color}-600`}>
                <section.icon size={20} />
              </div>
              <h3 className="font-bold text-gray-800">{section.title}</h3>
            </div>
            <div className="divide-y divide-gray-50">
              {section.items.map((item, i) => (
                <div key={i} className="p-6 flex items-center justify-between hover:bg-gray-50/50 transition-all">
                  <div>
                    <p className="font-bold text-gray-700 text-sm">{item.label}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
                  </div>
                  <button className={`w-12 h-6 rounded-full transition-all relative ${item.enabled ? 'bg-aastu-blue' : 'bg-gray-200'}`}>
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${item.enabled ? 'left-7' : 'left-1'}`}></div>
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-rose-50 rounded-3xl border border-rose-100 p-8 flex items-center justify-between">
        <div>
          <h4 className="font-bold text-rose-800">Deactivate Account</h4>
          <p className="text-xs text-rose-600 mt-1">Temporarily disable your access to the student portal.</p>
        </div>
        <button className="px-6 py-2 bg-rose-600 text-white rounded-xl font-bold text-sm shadow-lg shadow-rose-600/20 hover:bg-rose-700 transition-all">
          Deactivate
        </button>
      </div>
    </div>
  )
}
