import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';
import socket from '../socket';
import toast from 'react-hot-toast';
import { Smartphone, Wifi, WifiOff, Clock, Plus, RefreshCw, Trash2, X, Loader2 } from 'lucide-react';

const RANGES = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: '7D' },
  { key: 'month', label: '30D' },
  { key: 'year', label: '1Y' },
  { key: 'custom', label: 'Custom' },
];

export default function WhatsAppPage() {
  const [numbers, setNumbers] = useState([]);
  const [stats, setStats] = useState({ msgsSent: 0, leadsGenerated: 0, performance: [] });
  const [range, setRange] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [loading, setLoading] = useState(true);
  const [qrModal, setQrModal] = useState(false);
  const [qrImage, setQrImage] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectedPhone, setConnectedPhone] = useState('');

  const fetchData = useCallback(async () => {
    try {
      const params = new URLSearchParams({ range });
      if (range === 'custom' && customStart && customEnd) {
        params.set('start', customStart);
        params.set('end', customEnd);
      }
      const [numRes, statsRes] = await Promise.all([
        api.get('/whatsapp/numbers'),
        api.get('/whatsapp/stats', { params })
      ]);
      setNumbers(numRes.data);
      setStats(statsRes.data);
    } catch (err) { /* interceptor */ }
    finally { setLoading(false); }
  }, [range, customStart, customEnd]);

  useEffect(() => {
    if (range !== 'custom') fetchData();
  }, [range]);

  useEffect(() => {
    const onQR = ({ qr }) => {
      setQrImage(qr);
      setQrModal(true);
      setConnecting(false);
    };
    const onConnected = ({ phone }) => {
      setConnectedPhone(phone);
      toast.success(`WhatsApp connected: ${phone}`);
      setTimeout(() => { setQrModal(false); setQrImage(''); setConnectedPhone(''); fetchData(); }, 2000);
    };
    const onDisconnected = ({ phone }) => {
      toast.error(`WhatsApp disconnected: ${phone}`);
      fetchData();
    };
    const onReconnecting = ({ phone }) => { toast.loading(`Reconnecting ${phone}...`, { duration: 3000 }); };

    socket.on('wa:qr', onQR);
    socket.on('wa:connected', onConnected);
    socket.on('wa:disconnected', onDisconnected);
    socket.on('wa:reconnecting', onReconnecting);
    return () => {
      socket.off('wa:qr', onQR);
      socket.off('wa:connected', onConnected);
      socket.off('wa:disconnected', onDisconnected);
      socket.off('wa:reconnecting', onReconnecting);
    };
  }, [fetchData]);

  const handleConnect = async () => {
    setQrModal(true);
    setQrImage('');
    setConnectedPhone('');
    setConnecting(true);
    try {
      await api.post('/whatsapp/connect');
    } catch (err) {
      setConnecting(false);
    }
  };

  const handleReconnect = async (phone) => {
    try {
      await api.post(`/whatsapp/${phone}/reconnect`);
      toast.success('Reconnecting...');
    } catch (err) { /* interceptor */ }
  };

  const handleDisconnect = async (phone) => {
    if (!window.confirm(`Disconnect ${phone}? This will remove the session.`)) return;
    try {
      await api.delete(`/whatsapp/${phone}`);
      toast.success('Number disconnected');
      fetchData();
    } catch (err) { /* interceptor */ }
  };

  const connected = numbers.filter(n => n.status === 'connected').length;
  const idle = numbers.filter(n => n.status === 'idle').length;
  const disconnected = numbers.filter(n => n.status === 'disconnected').length;

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">WhatsApp</h1>
        <div className="pill-group">
          {RANGES.map(r => (
            <button key={r.key} className={range === r.key ? 'pill-active' : 'pill'} onClick={() => setRange(r.key)}>{r.label}</button>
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

      {/* Status Cards — Row 1 (no date filter) */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-3">
        <div className="card"><div className="metric-label">Connected</div><div className="metric-value text-[#25D366]">{connected}</div></div>
        <div className="card"><div className="metric-label">Idle</div><div className="metric-value text-[#F59E0B]">{idle}</div></div>
        <div className="card"><div className="metric-label">Disconnected</div><div className="metric-value text-[#EF4444]">{disconnected}</div></div>
        <div className="card"><div className="metric-label">Total Numbers</div><div className="metric-value">{numbers.length}</div></div>
      </div>

      {/* Stats — Row 2 (date filtered) */}
      <div className="grid gap-3 grid-cols-2 mb-4">
        <div className="card"><div className="metric-label">Msgs Sent</div><div className="metric-value">{stats.msgsSent}</div></div>
        <div className="card"><div className="metric-label">Leads Generated</div><div className="metric-value">{stats.leadsGenerated}</div></div>
      </div>

      {/* Number Table */}
      <div className="card mb-4">
        <span className="text-[12px] font-medium text-[#8B949E] mb-3 block">Number Performance</span>
        {loading ? <div className="skeleton h-[120px]" /> : numbers.length > 0 ? (
          <>
            {/* Desktop */}
            <div className="hidden sm:block table-container">
              <table className="table">
                <thead><tr><th>Number</th><th>Status</th><th>Messages</th><th>Leads</th><th>Health</th><th>Actions</th></tr></thead>
                <tbody>
                  {numbers.map(n => {
                    const perf = stats.performance?.find(p => p.number === n.phone);
                    return (
                      <tr key={n.id}>
                        <td className="font-mono text-[12px]">{n.phone}</td>
                        <td>
                          <span className={`badge-${n.status === 'connected' ? 'green' : n.status === 'idle' ? 'amber' : 'red'}`}>
                            {n.status}
                          </span>
                        </td>
                        <td className="font-mono">{perf?.sent || 0}</td>
                        <td className="font-mono">{perf?.leads || 0}</td>
                        <td>
                          <div className="w-20 h-2 bg-[#161B22] rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${n.status === 'connected' ? 'bg-[#25D366]' : n.status === 'idle' ? 'bg-[#F59E0B]' : 'bg-[#EF4444]'}`}
                              style={{ width: n.status === 'connected' ? '100%' : n.status === 'idle' ? '30%' : '0%' }} />
                          </div>
                        </td>
                        <td>
                          <div className="flex gap-1.5">
                            {n.status !== 'connected' && (
                              <button onClick={() => handleReconnect(n.phone)} className="btn-outline btn-xs">
                                <RefreshCw size={12} /> Reconnect
                              </button>
                            )}
                            <button onClick={() => handleDisconnect(n.phone)} className="btn-danger btn-xs">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="block sm:hidden space-y-2">
              {numbers.map(n => (
                <div key={n.id} className="bg-[#161B22] rounded-lg p-3 border border-[rgba(48,54,61,0.3)]">
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-mono text-[13px]">{n.phone}</span>
                    <span className={`badge-${n.status === 'connected' ? 'green' : n.status === 'idle' ? 'amber' : 'red'}`}>
                      {n.status}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {n.status !== 'connected' && (
                      <button onClick={() => handleReconnect(n.phone)} className="btn-outline btn-xs flex-1">
                        <RefreshCw size={12} /> Reconnect
                      </button>
                    )}
                    <button onClick={() => handleDisconnect(n.phone)} className="btn-danger btn-xs">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="empty-state">
            <Smartphone size={32} className="text-[#484F58]" />
            <span className="text-sm text-[#484F58]">No numbers connected</span>
            <span className="text-xs text-[#30363D]">Click + Connect WhatsApp below</span>
          </div>
        )}
      </div>

      {/* Connect Button */}
      <div className="flex justify-center">
        <button onClick={handleConnect} className="btn-primary">
          <Plus size={16} /> Connect WhatsApp
        </button>
      </div>

      {/* QR Modal */}
      {qrModal && (
        <div className="modal-backdrop" onClick={() => { setQrModal(false); setQrImage(''); }}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-[15px] font-semibold text-[#E6EDF3]">Connect WhatsApp</h3>
              <button onClick={() => { setQrModal(false); setQrImage(''); }} className="text-[#8B949E] hover:text-[#E6EDF3]">
                <X size={18} />
              </button>
            </div>

            {connectedPhone ? (
              <div className="text-center py-8">
                <div className="text-4xl mb-3">✅</div>
                <div className="text-[15px] font-semibold text-[#25D366]">Connected!</div>
                <div className="text-[13px] text-[#8B949E] mt-1 font-mono">{connectedPhone}</div>
              </div>
            ) : qrImage ? (
              <div className="text-center">
                <img src={qrImage} alt="QR Code" className="mx-auto w-[220px] h-[220px] rounded-lg" />
                <div className="mt-3 text-[12px] text-[#8B949E]">
                  Open WhatsApp → Linked Devices → Scan this QR
                </div>
              </div>
            ) : (
              <div className="text-center py-12">
                <Loader2 size={32} className="animate-spin text-[#25D366] mx-auto mb-3" />
                <div className="text-[13px] text-[#8B949E]">Generating QR code...</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
