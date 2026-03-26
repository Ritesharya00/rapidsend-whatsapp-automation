import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';
import socket from '../socket';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import { Send, MessageCircle, UserCheck, Wifi, TrendingUp, Activity } from 'lucide-react';

const RANGES = [
  { key: 'today',  label: 'Today' },
  { key: 'week',   label: '7D'    },
  { key: 'month',  label: '30D'   },
  { key: 'year',   label: '1Y'    },
  { key: 'custom', label: 'Custom' },
];

const PIE_COLORS = ['#25D366', '#3B82F6', '#EF4444', '#F59E0B', '#8B5CF6'];

function MetricCard({ label, value, icon: Icon, color = '#25D366', sub }) {
  return (
    <div className="card">
      <div className="flex items-start justify-between">
        <div>
          <div className="metric-label">{label}</div>
          <div className="metric-value">{value ?? 0}</div>
          {sub && <div className="metric-sub">{sub}</div>}
        </div>
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${color}15` }}>
          <Icon size={16} style={{ color }} />
        </div>
      </div>
    </div>
  );
}

function Skeleton({ className }) {
  return <div className={`skeleton ${className}`} />;
}

export default function Dashboard() {
  const [range, setRange] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd,   setCustomEnd]   = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ range });
      if (range === 'custom' && customStart && customEnd) {
        params.set('start', customStart);
        params.set('end', customEnd);
      }
      const res = await api.get('/dashboard', { params });
      setData(res.data);
    } catch (err) {
      setError('Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [range, customStart, customEnd]);

  useEffect(() => { 
    if (range !== 'custom') fetchData(); 
  }, [range]);

  useEffect(() => {
    const refresh = () => fetchData();
    socket.on('campaign:progress', refresh);
    socket.on('lead:new', refresh);
    socket.on('reply:received', refresh);
    socket.on('dashboard:update', refresh);
    return () => {
      socket.off('campaign:progress', refresh);
      socket.off('lead:new', refresh);
      socket.off('reply:received', refresh);
      socket.off('dashboard:update', refresh);
    };
  }, [fetchData]);

  const pieData = data?.leadBreakdown
    ? Object.entries(data.leadBreakdown).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value }))
    : [];

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <div className="pill-group">
          {RANGES.map(r => (
            <button key={r.key}
              className={range === r.key ? 'pill-active' : 'pill'}
              onClick={() => setRange(r.key)}
            >{r.label}</button>
          ))}
        </div>
        {range === 'custom' && (
          <div style={{
            display: 'flex', alignItems: 'center',
            gap: 8, marginTop: 8, flexWrap: 'wrap'
          }}>
            <input
              type="date"
              value={customStart}
              onChange={e => setCustomStart(e.target.value)}
              style={{
                background: '#0D1117',
                border: '1px solid rgba(48,54,61,0.8)',
                color: '#E6EDF3',
                borderRadius: 6,
                padding: '4px 8px',
                height: '24px',
                fontSize: 11,
                width: 110,
                outline: 'none',
                colorScheme: 'dark',
                accentColor: '#25D366'
              }}
            />
            <span style={{ color: '#484F58' }}>→</span>
            <input
              type="date"
              value={customEnd}
              onChange={e => setCustomEnd(e.target.value)}
              style={{
                background: '#0D1117',
                border: '1px solid rgba(48,54,61,0.8)',
                color: '#E6EDF3',
                borderRadius: 6,
                padding: '4px 8px',
                height: '24px',
                fontSize: 11,
                width: 110,
                outline: 'none',
                colorScheme: 'dark',
                accentColor: '#25D366'
              }}
            />
            <button
              onClick={() => {
                if (customStart && customEnd) {
                  fetchData();
                }
              }}
              style={{
                padding: '0 10px',
                height: '24px',
                background: '#25D366',
                color: '#000',
                border: 'none',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Apply
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="empty-state">
          <span className="text-2xl">⚠️</span>
          <span className="text-[#EF4444] text-sm">{error}</span>
          <button onClick={fetchData} className="btn-outline btn-sm mt-2">Retry</button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-4">
        {loading ? (
          Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-[88px] rounded-xl" />)
        ) : (
          <>
            <MetricCard label="Messages Sent" value={data?.messagesSent} icon={Send} color="#25D366" />
            <MetricCard label="Replies" value={data?.repliesReceived} icon={MessageCircle} color="#3B82F6" />
            <MetricCard label="Leads" value={data?.interestedLeads} icon={UserCheck} color="#F59E0B" />
            <MetricCard label="Active Numbers" value={data?.activeNumbers} icon={Wifi} color="#8B5CF6"
              sub={data?.activeCampaign ? `Campaign: ${data.activeCampaign}` : 'No active campaign'} />
          </>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid gap-3 grid-cols-1 lg:grid-cols-[2fr_1fr] mb-4">
        {/* Area Chart — Message Volume */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp size={14} className="text-[#8B949E]" />
            <span className="text-[12px] font-medium text-[#8B949E]">Message Volume</span>
          </div>
          {loading ? <Skeleton className="h-[200px]" /> : (
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={data?.trendData || []}>
                <defs>
                  <linearGradient id="greenGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#25D366" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#25D366" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(48,54,61,0.4)" />
                <XAxis dataKey="label" tick={{ fill: '#484F58', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#484F58', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ background: '#161B22', border: '1px solid rgba(48,54,61,0.8)', borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: '#E6EDF3' }}
                  itemStyle={{ color: '#25D366' }}
                />
                <Area type="monotone" dataKey="count" stroke="#25D366" fill="url(#greenGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Donut Chart — Lead Breakdown */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <UserCheck size={14} className="text-[#8B949E]" />
            <span className="text-[12px] font-medium text-[#8B949E]">Lead Breakdown</span>
          </div>
          {loading ? <Skeleton className="h-[200px]" /> : pieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={50} outerRadius={75} dataKey="value" paddingAngle={2} stroke="none">
                  {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#161B22', border: '1px solid rgba(48,54,61,0.8)', borderRadius: 8, fontSize: 12 }} />
                <Legend iconSize={8} wrapperStyle={{ fontSize: 11, color: '#8B949E' }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[200px] text-[#484F58] text-sm">No leads yet</div>
          )}
        </div>
      </div>

      {/* Bar Chart + Activity Feed */}
      <div className="grid gap-3 grid-cols-1 lg:grid-cols-[2fr_1fr] mb-4">
        {/* Bar Chart — Per Number Performance */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Send size={14} className="text-[#8B949E]" />
            <span className="text-[12px] font-medium text-[#8B949E]">Per Number Performance</span>
          </div>
          {loading ? <Skeleton className="h-[200px]" /> : (data?.numberPerformance?.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={data.numberPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(48,54,61,0.4)" />
                <XAxis dataKey="number" tick={{ fill: '#484F58', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#484F58', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: '#161B22', border: '1px solid rgba(48,54,61,0.8)', borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="sent" fill="#25D366" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[200px] text-[#484F58] text-sm">No data yet</div>
          ))}
        </div>

        {/* Activity Feed */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Activity size={14} className="text-[#8B949E]" />
            <span className="text-[12px] font-medium text-[#8B949E]">Recent Activity</span>
          </div>
          <div className="space-y-2 max-h-[200px] overflow-y-auto">
            {loading ? Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-8" />) :
              (data?.recentActivity?.length > 0 ? data.recentActivity.map((a, i) => (
                <div key={i} className="flex items-center gap-2 py-1.5 border-b border-[rgba(48,54,61,0.3)] last:border-0">
                  <span className="text-[12px]">
                    {a.type === 'lead' ? '🎯' : a.type === 'reply' ? '💬' : '✉️'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="text-[12px] text-[#E6EDF3] truncate block">
                      {a.type === 'lead' ? `New lead: ${a.name || a.phone}` :
                       a.type === 'reply' ? `Reply from ${a.phone}` :
                       `Sent to ${a.phone}`}
                    </span>
                  </div>
                  <span className="text-[10px] text-[#484F58] shrink-0">
                    {a.time ? new Date(a.time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''}
                  </span>
                </div>
              )) : (
                <div className="text-[#484F58] text-sm text-center py-6">No activity yet</div>
              ))
            }
          </div>
        </div>
      </div>

      {/* Recent Leads Table */}
      <div className="card">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[12px] font-medium text-[#8B949E]">Recent Leads</span>
          <a href="/leads" className="text-[11px] text-[#25D366] hover:underline">View all →</a>
        </div>
        {loading ? <Skeleton className="h-[120px]" /> : (data?.recentLeads?.length > 0 ? (
          <>
            {/* Desktop table */}
            <div className="hidden sm:block table-container">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th><th>Phone</th><th>City</th><th>Investment</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentLeads.map(l => (
                    <tr key={l.id}>
                      <td className="font-medium">{l.name || '—'}</td>
                      <td className="font-mono text-[12px]">{l.phone}</td>
                      <td>{l.city || '—'}</td>
                      <td>{l.investment || '—'}</td>
                      <td><span className={`badge-${l.status === 'interested' ? 'green' : l.status === 'qualified' ? 'blue' : l.status === 'not_interested' ? 'red' : 'gray'}`}>{l.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <div className="block sm:hidden space-y-2">
              {data.recentLeads.map(l => (
                <div key={l.id} className="bg-[#161B22] rounded-lg p-3 border border-[rgba(48,54,61,0.3)]">
                  <div className="flex justify-between items-start mb-1">
                    <span className="text-[13px] font-medium">{l.name || l.phone}</span>
                    <span className={`badge-${l.status === 'interested' ? 'green' : 'gray'}`}>{l.status}</span>
                  </div>
                  <div className="text-[11px] text-[#8B949E]">📱 {l.phone} {l.city ? `• 📍 ${l.city}` : ''}</div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="text-[#484F58] text-sm text-center py-8">No leads yet — start a campaign</div>
        ))}
      </div>
    </div>
  );
}
