import { 
  Users, 
  UserX, 
  CheckCircle2, 
  Clock, 
  TrendingUp, 
  AlertCircle 
} from 'lucide-react';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';

const DashboardAnalytics = ({ stats = {} }) => {
  // Default/Mock data for visualization if stats are missing
  const chartData = [
    { name: 'Mon', count: 45 },
    { name: 'Tue', count: 52 },
    { name: 'Wed', count: 38 },
    { name: 'Thu', count: 65 },
    { name: 'Fri', count: 48 },
    { name: 'Sat', count: 24 },
    { name: 'Sun', count: 12 },
  ];

  const statusData = [
    { name: 'Approved', value: stats.approvedCount || 850, color: '#10B981' },
    { name: 'On Hold', value: stats.holdCount || 120, color: '#F59E0B' },
    { name: 'Pending', value: stats.pendingCount || 30, color: '#6366F1' },
  ];

  const StatCard = ({ icon: Icon, label, value, trend, trendType = 'up', colorClass }) => (
    <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-4">
        <div className={`p-3 rounded-2xl ${colorClass}`}>
          <Icon className="w-6 h-6" />
        </div>
        {trend && (
          <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold ${
            trendType === 'up' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
          }`}>
            <TrendingUp className={`w-3 h-3 ${trendType === 'down' ? 'rotate-180' : ''}`} />
            {trend}
          </div>
        )}
      </div>
      <div>
        <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-1">{label}</p>
        <h3 className="text-2xl font-black text-slate-800 tracking-tight">{value}</h3>
      </div>
    </div>
  );

  return (
    <div className="space-y-8">
      {/* Analytics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <StatCard 
          icon={Users} 
          label="Total Processed" 
          value={stats.totalProcessed || '1,248'} 
          trend="+12%" 
          colorClass="bg-blue-50 text-[#0033A0]" 
        />
        <StatCard 
          icon={UserX} 
          label="Active HOLD" 
          value={stats.activeHold || '42'} 
          trend="+5" 
          trendType="down"
          colorClass="bg-amber-50 text-amber-600" 
        />
        <StatCard 
          icon={CheckCircle2} 
          label="Resolved Cases" 
          value={stats.resolvedCount || '156'} 
          trend="+28%" 
          colorClass="bg-emerald-50 text-emerald-600" 
        />
        <StatCard 
          icon={TrendingUp} 
          label="Completion Rate" 
          value={(stats.completionRate || '94.2') + '%'} 
          trend="+1.2%" 
          colorClass="bg-indigo-50 text-indigo-600" 
        />
        <StatCard 
          icon={Clock} 
          label="Avg. Resolution" 
          value={(stats.avgResolutionTime || '2.4') + 'd'} 
          trend="-15%" 
          colorClass="bg-slate-50 text-slate-600" 
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Weekly Trend Chart */}
        <div className="lg:col-span-2 bg-white p-8 rounded-3xl border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h3 className="text-lg font-bold text-slate-800">Clearance Activity</h3>
              <p className="text-sm text-slate-500">Weekly volume of student requests processed</p>
            </div>
            <select className="bg-slate-50 border-none text-xs font-bold text-slate-600 px-3 py-2 rounded-xl outline-none ring-1 ring-slate-200">
              <option>Last 7 Days</option>
              <option>Last 30 Days</option>
            </select>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0033A0" stopOpacity={0.1}/>
                    <stop offset="95%" stopColor="#0033A0" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{fill: '#94A3B8', fontSize: 12}}
                  dy={10}
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{fill: '#94A3B8', fontSize: 12}}
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#fff', 
                    borderRadius: '16px', 
                    border: 'none', 
                    boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' 
                  }}
                />
                <Area 
                  type="monotone" 
                  dataKey="count" 
                  stroke="#0033A0" 
                  strokeWidth={3}
                  fillOpacity={1} 
                  fill="url(#colorCount)" 
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Status Distribution */}
        <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-sm">
          <h3 className="text-lg font-bold text-slate-800 mb-2">Status Distribution</h3>
          <p className="text-sm text-slate-500 mb-8">Current state of all requests</p>
          
          <div className="h-[240px] w-full relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={8}
                  dataKey="value"
                >
                  {statusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-black text-slate-800">
                {statusData.reduce((acc, curr) => acc + curr.value, 0)}
              </span>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total</span>
            </div>
          </div>

          <div className="mt-8 space-y-3">
            {statusData.map((item) => (
              <div key={item.name} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-sm font-medium text-slate-600">{item.name}</span>
                </div>
                <span className="text-sm font-bold text-slate-800">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardAnalytics;
