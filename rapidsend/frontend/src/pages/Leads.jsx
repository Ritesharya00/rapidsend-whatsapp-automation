import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';
import socket from '../socket';
import toast from 'react-hot-toast';
import { UserCheck, Search, Download, Filter, ChevronLeft, ChevronRight, Trash2, X, MapPin, MessageSquare, Save } from 'lucide-react';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'interested', label: 'Interested' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'called', label: 'Called' },
  { value: 'converted', label: 'Converted' },
  { value: 'not_interested', label: 'Not Interested' },
];

export default function Leads() {
  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState(null); // detail modal
  const [exporting, setExporting] = useState(false);
  const limit = 30;

  const fetchLeads = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/leads', {
        params: { search, status: statusFilter, page, limit }
      });
      setLeads(res.data.leads || []);
      setTotal(res.data.total || 0);
      setStats(res.data.stats || {});
    } catch (err) { /* interceptor */ }
    finally { setLoading(false); }
  }, [search, statusFilter, page]);

  useEffect(() => { fetchLeads(); }, [fetchLeads]);

  useEffect(() => {
    socket.on('lead:new', fetchLeads);
    return () => { socket.off('lead:new', fetchLeads); };
  }, [fetchLeads]);

  const updateStatus = async (id, status) => {
    try {
      await api.patch(`/leads/${id}/status`, { status });
      toast.success(`Status updated to ${status}`);
      fetchLeads();
      if (selected?.id === id) setSelected(s => ({ ...s, status }));
    } catch (err) { /* interceptor */ }
  };

  const deleteLead = async (id) => {
    if (!window.confirm('Delete this lead?')) return;
    try {
      await api.delete(`/leads/${id}`);
      toast.success('Lead deleted');
      fetchLeads();
      if (selected?.id === id) setSelected(null);
    } catch (err) { /* interceptor */ }
  };

  const exportLeads = async () => {
    setExporting(true);
    try {
      const res = await api.get('/leads/export', {
        params: { search, status: statusFilter },
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `RapidSend_Leads_${new Date().toISOString().split('T')[0]}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Exported successfully');
    } catch (err) { toast.error('Export failed'); }
    finally { setExporting(false); }
  };

  const totalPages = Math.ceil(total / limit);

  const statusBadge = (status) => {
    const map = {
      interested: 'green', qualified: 'blue', called: 'amber', converted: 'green', not_interested: 'red'
    };
    return `badge-${map[status] || 'gray'}`;
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Leads</h1>
        <button onClick={exportLeads} disabled={exporting} className="btn-secondary btn-sm">
          <Download size={14} /> {exporting ? 'Exporting...' : 'Export Excel'}
        </button>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-4">
        {STATUS_OPTIONS.filter(s => s.value !== 'all').map(s => (
          <div key={s.value}
            onClick={() => setStatusFilter(statusFilter === s.value ? 'all' : s.value)}
            className={`card cursor-pointer transition-all ${statusFilter === s.value ? 'border-[#25D366]' : ''}`}>
            <div className="text-[10px] uppercase text-[#8B949E]">{s.label}</div>
            <div className="text-[18px] font-bold font-mono">{stats[s.value] || 0}</div>
          </div>
        ))}
      </div>

      {/* Search + Filter */}
      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#484F58]" />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="input pl-8" placeholder="Search by name, phone, city, state..." />
        </div>
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }} className="select w-full sm:w-40">
          {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      {/* Leads Table */}
      {loading ? (
        <div className="space-y-2">{Array(5).fill(0).map((_, i) => <div key={i} className="skeleton h-12 rounded-lg" />)}</div>
      ) : leads.length > 0 ? (
        <>
          {/* Desktop Table */}
          <div className="hidden sm:block card mb-4">
            <div className="table-container">
              <table className="table">
                <thead>
                  <tr><th>Name</th><th>Phone</th><th>Location</th><th>Business</th><th>Investment</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {leads.map(l => (
                    <tr key={l.id} className="cursor-pointer" onClick={() => setSelected(l)}>
                      <td className="font-medium">{l.name || '—'}</td>
                      <td className="font-mono text-[12px]">{l.phone}</td>
                      <td className="text-[12px]">{[l.city, l.state].filter(Boolean).join(', ') || '—'}</td>
                      <td>{l.business_type || '—'}</td>
                      <td className="font-mono">{l.investment || '—'}</td>
                      <td>
                        <span className={statusBadge(l.status)}>
                          {STATUS_OPTIONS.find(s => s.value === l.status)?.label || l.status}
                        </span>
                      </td>
                      <td>
                        <button onClick={e => { e.stopPropagation(); deleteLead(l.id); }} className="btn-ghost btn-xs text-[#EF4444]">
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="block sm:hidden space-y-2 mb-4">
            {leads.map(l => (
              <div key={l.id} onClick={() => setSelected(l)}
                className="card-hover cursor-pointer">
                <div className="flex justify-between items-start mb-1.5">
                  <span className="text-[13px] font-medium">{l.name || l.phone}</span>
                  <span className={statusBadge(l.status)}>{l.status}</span>
                </div>
                <div className="space-y-0.5 text-[11px] text-[#8B949E]">
                  <div>📱 {l.phone}</div>
                  {(l.city || l.state) && <div>📍 {[l.city, l.state].filter(Boolean).join(', ')}</div>}
                  {l.investment && <div>💰 {l.investment}</div>}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[#8B949E]">{total} leads total</span>
              <div className="flex items-center gap-2">
                <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="btn-outline btn-xs">
                  <ChevronLeft size={14} />
                </button>
                <span className="text-[12px] text-[#8B949E]">{page}/{totalPages}</span>
                <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="btn-outline btn-xs">
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state">
          <UserCheck size={32} className="text-[#484F58]" />
          <span className="text-sm text-[#484F58]">
            {search || statusFilter !== 'all' ? 'No leads match your filters' : 'No leads yet — start a campaign'}
          </span>
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-[15px] font-semibold">{selected.name || selected.phone}</h3>
              <button onClick={() => setSelected(null)} className="text-[#8B949E] hover:text-[#E6EDF3]"><X size={18} /></button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Phone</label><div className="text-[13px] font-mono">{selected.phone}</div></div>
                <div><label className="label">Name</label><div className="text-[13px]">{selected.name || '—'}</div></div>
                <div><label className="label">State</label><div className="text-[13px]">{selected.state || '—'}</div></div>
                <div><label className="label">City</label><div className="text-[13px]">{selected.city || '—'}</div></div>
                <div><label className="label">Business Type</label><div className="text-[13px]">{selected.business_type || '—'}</div></div>
                <div><label className="label">Investment</label><div className="text-[13px]">{selected.investment || '—'}</div></div>
                <div><label className="label">Experience</label><div className="text-[13px]">{selected.experience || '—'}</div></div>
                <div><label className="label">Campaign</label><div className="text-[13px]">{selected.campaign_name || '—'}</div></div>
              </div>

              <div>
                <label className="label">Status</label>
                <select value={selected.status} onChange={e => updateStatus(selected.id, e.target.value)} className="select">
                  {STATUS_OPTIONS.filter(s => s.value !== 'all').map(s => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">Notes</label>
                <textarea value={selected.notes || ''} onChange={e => setSelected(s => ({ ...s, notes: e.target.value }))}
                  className="textarea h-20" placeholder="Add notes..." />
              </div>

              <div className="flex gap-2">
                <button onClick={async () => {
                  await api.patch(`/leads/${selected.id}/status`, { status: selected.status, notes: selected.notes });
                  toast.success('Lead updated');
                  fetchLeads();
                }} className="btn-primary flex-1"><Save size={14} /> Save</button>
                <button onClick={() => deleteLead(selected.id)} className="btn-danger"><Trash2 size={14} /></button>
              </div>

              <div className="text-[10px] text-[#484F58]">
                Created: {selected.lead_created_at ? new Date(selected.lead_created_at).toLocaleString('en-IN') : '—'} |
                Sender: {selected.sender_number || '—'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
