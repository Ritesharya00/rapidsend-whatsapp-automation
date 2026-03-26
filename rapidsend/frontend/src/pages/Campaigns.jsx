import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';
import socket from '../socket';
import toast from 'react-hot-toast';
import { Megaphone, Play, Pause, Plus, X, Upload, Loader2, RotateCcw, Trash2 } from 'lucide-react';

export default function Campaigns() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [uploads, setUploads] = useState([]);
  const [numbers, setNumbers] = useState([]);
  const [pdfs, setPdfs] = useState([]);
  const [creating, setCreating] = useState(false);

  const [form, setForm] = useState({
    name: '', uploadId: '', templateText: '', pdfFilename: '', waNumbers: []
  });

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await api.get('/campaigns');
      setCampaigns(res.data);
    } catch (err) { /* interceptor */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchCampaigns(); }, [fetchCampaigns]);

  useEffect(() => {
    const onProgress = ({ campaignId, sent, total }) => {
      setCampaigns(prev => prev.map(c => c.id === campaignId ? { ...c, sent_count: sent } : c));
    };
    const onComplete = ({ campaignId }) => {
      setCampaigns(prev => prev.map(c => c.id === campaignId ? { ...c, status: 'completed' } : c));
      toast.success('Campaign completed');
    };
    socket.on('campaign:progress', onProgress);
    socket.on('campaign:complete', onComplete);
    return () => {
      socket.off('campaign:progress', onProgress);
      socket.off('campaign:complete', onComplete);
    };
  }, []);

  const openCreate = async () => {
    try {
      const [uploadsRes, numbersRes, pdfsRes, configRes] = await Promise.all([
        api.get('/contacts/uploads'),
        api.get('/whatsapp/numbers'),
        api.get('/campaigns/pdfs'),
        api.get('/messages/config')
      ]);
      setUploads(uploadsRes.data);
      setNumbers(numbersRes.data.filter(n => n.status === 'connected'));
      setPdfs(pdfsRes.data);
      // Pre-fill from Messages config
      const msgConfig = configRes.data || {};
      setForm(f => ({
        ...f,
        templateText: msgConfig.first_message_caption || '',
        pdfFilename: msgConfig.selected_pdf || ''
      }));
      setShowCreate(true);
    } catch (err) { /* interceptor */ }
  };

  const toggleNumber = (phone) => {
    setForm(f => ({
      ...f,
      waNumbers: f.waNumbers.includes(phone) ? f.waNumbers.filter(p => p !== phone) : [...f.waNumbers, phone]
    }));
  };

  const selectAllNumbers = () => {
    setForm(f => ({
      ...f,
      waNumbers: f.waNumbers.length === numbers.length ? [] : numbers.map(n => n.phone)
    }));
  };

  const createCampaign = async () => {
    if (!form.name.trim()) return toast.error('Campaign name required');
    if (!form.uploadId) return toast.error('Select a contact list');
    if (!form.pdfFilename && !form.templateText.trim()) return toast.error('Select a PDF or enter a message');
    if (form.waNumbers.length === 0) return toast.error('Select at least 1 WhatsApp number');

    setCreating(true);
    try {
      const res = await api.post('/campaigns/create', form);
      toast.success(`Campaign created: ${res.data.totalQueued} messages queued`);
      setShowCreate(false);
      setForm({ name: '', uploadId: '', templateText: '', pdfFilename: '', waNumbers: [] });
      fetchCampaigns();
    } catch (err) { /* interceptor */ }
    finally { setCreating(false); }
  };

  const pauseResume = async (id, status) => {
    try {
      if (status === 'running') {
        await api.post(`/campaigns/${id}/pause`);
      } else {
        await api.post(`/campaigns/${id}/resume`);
      }
      fetchCampaigns();
    } catch (err) { /* interceptor */ }
  };

  const retryCampaign = async (id) => {
    try {
      const res = await api.post(`/campaigns/${id}/retry`);
      if (res.data.retried) {
        toast.success(`Retrying ${res.data.retried} messages on ${res.data.numbersUsed} number(s)`);
      } else {
        toast.success(res.data.message || 'No messages to retry');
      }
      fetchCampaigns();
    } catch (err) { /* interceptor */ }
  };

  const deleteCampaign = async (id) => {
    if (!window.confirm('Are you sure you want to delete this campaign? This will cancel all pending messages.')) return;
    try {
      await api.delete(`/campaigns/${id}`);
      fetchCampaigns();
    } catch (err) { /* interceptor */ }
  };

  const getProgress = (c) => {
    if (!c.total_contacts || c.total_contacts === 0) return 0;
    return Math.round((c.sent_count / c.total_contacts) * 100);
  };

  const statusBadge = (status) => {
    const map = { running: 'green', paused: 'amber', completed: 'blue', pending: 'gray', failed: 'red' };
    return `badge-${map[status] || 'gray'}`;
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Campaigns</h1>
        <button onClick={openCreate} className="btn-primary btn-sm"><Plus size={14} /> New Campaign</button>
      </div>

      {/* Campaign List */}
      {loading ? (
        <div className="space-y-3">
          {Array(3).fill(0).map((_, i) => <div key={i} className="skeleton h-[80px] rounded-xl" />)}
        </div>
      ) : campaigns.length > 0 ? (
        <div className="space-y-3">
          {campaigns.map(c => (
            <div key={c.id} className="card-hover">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                <div>
                  <span className="text-[14px] font-medium text-[#E6EDF3]">{c.name}</span>
                  <span className={`${statusBadge(c.status)} ml-2`}>{c.status}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-[#8B949E]">{c.pdf_filename || 'Text only'}</span>
                  {(c.status === 'running' || c.status === 'paused') && (
                    <button onClick={() => pauseResume(c.id, c.status)}
                      className={c.status === 'running' ? 'btn-outline btn-xs' : 'btn-primary btn-xs'}>
                      {c.status === 'running' ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Resume</>}
                    </button>
                  )}
                  {(c.status === 'running' || c.status === 'failed') && c.sent_count < c.total_contacts && (
                    <button onClick={() => retryCampaign(c.id)}
                      className="btn-outline btn-xs" title="Re-enqueue unsent messages">
                      <RotateCcw size={12} /> Retry
                    </button>
                  )}
                  <button onClick={() => deleteCampaign(c.id)}
                    className="btn-outline btn-xs !text-[#EF4444] hover:!bg-[rgba(239,68,68,0.1)] hover:!border-[#EF4444]" title="Delete Campaign">
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              </div>
              {/* Progress bar */}
              <div className="flex items-center gap-3">
                <div className="flex-1 h-2 bg-[#161B22] rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-[#25D366] to-[#128C7E] rounded-full transition-all duration-500"
                    style={{ width: `${getProgress(c)}%` }} />
                </div>
                <span className="text-[12px] font-mono text-[#8B949E] min-w-[60px] text-right">
                  {c.sent_count}/{c.total_contacts}
                </span>
                <span className="text-[12px] font-mono text-[#25D366]">{getProgress(c)}%</span>
              </div>
              {c.created_at && (
                <div className="text-[10px] text-[#484F58] mt-1">
                  Created: {new Date(c.created_at).toLocaleString('en-IN')}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <Megaphone size={32} className="text-[#484F58]" />
          <span className="text-sm text-[#484F58]">No campaigns yet</span>
          <button onClick={openCreate} className="btn-outline btn-sm mt-2"><Plus size={14} /> Create your first campaign</button>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal-content max-w-lg sm:max-w-lg" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-[15px] font-semibold text-[#E6EDF3]">New Campaign</h3>
              <button onClick={() => setShowCreate(false)} className="text-[#8B949E] hover:text-[#E6EDF3]"><X size={18} /></button>
            </div>

            <div className="space-y-4">
              {/* Name */}
              <div>
                <label className="label">Campaign Name</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  className="input" placeholder="e.g., Q1 Pharma Outreach" />
              </div>

              {/* Contact List */}
              <div>
                <label className="label">Contact List</label>
                <select value={form.uploadId} onChange={e => setForm(f => ({ ...f, uploadId: e.target.value }))} className="select">
                  <option value="">Select contact list...</option>
                  {uploads.map(u => (
                    <option key={u.upload_id} value={u.upload_id}>
                      {u.source_file || u.upload_id.slice(0, 8) + '...'} ({u.valid || u.total} contacts)
                    </option>
                  ))}
                </select>
              </div>

              {/* Template */}
              <div>
                <label className="label">Message Caption (optional if PDF is selected)</label>
                <textarea value={form.templateText} onChange={e => setForm(f => ({ ...f, templateText: e.target.value }))}
                  className="textarea h-28" placeholder="Optional caption to send with the PDF..." />
                <div className="text-[10px] text-[#484F58] mt-1">Variables: {'{Name}'}, {'{Phone}'}, {'{City}'}, {'{Company}'}, {'{Date}'}, {'{Time}'}</div>
              </div>

              {/* PDF */}
              <div>
                <label className="label">PDF / No PDF</label>
                <select value={form.pdfFilename} onChange={e => setForm(f => ({ ...f, pdfFilename: e.target.value }))} className="select">
                  <option value="">No PDF attachment</option>
                  {pdfs.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>

              {/* WhatsApp Numbers */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="label mb-0">WhatsApp Numbers</label>
                  <button onClick={selectAllNumbers} className="text-[11px] text-[#25D366] hover:underline">
                    {form.waNumbers.length === numbers.length ? 'Deselect all' : 'Select all'}
                  </button>
                </div>
                {numbers.length > 0 ? (
                  <div className="space-y-1.5">
                    {numbers.map(n => (
                      <button key={n.phone} onClick={() => toggleNumber(n.phone)}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] border transition-all duration-150
                          ${form.waNumbers.includes(n.phone)
                            ? 'bg-[#0D2818] border-[rgba(37,211,102,0.3)] text-[#25D366]'
                            : 'bg-[#161B22] border-[rgba(48,54,61,0.8)] text-[#8B949E] hover:border-[rgba(48,54,61,1)]'}`}
                      >
                        <div className={`w-4 h-4 rounded border-2 flex items-center justify-center mr-1
                          ${form.waNumbers.includes(n.phone)
                            ? 'border-[#25D366] bg-[#25D366]'
                            : 'border-[#484F58]'}`}>
                          {form.waNumbers.includes(n.phone) && <span className="text-[10px] text-[#080B10] font-bold">✓</span>}
                        </div>
                        <span className="font-mono text-[12px]">{n.phone}</span>
                        <span className="badge-green ml-auto">{n.status}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-[13px] text-[#EF4444] bg-[rgba(239,68,68,0.05)] p-3 rounded-lg border border-[rgba(239,68,68,0.2)]">
                    No connected WhatsApp numbers. Please connect at least one number first.
                  </div>
                )}
              </div>

              {/* Summary */}
              {form.uploadId && form.waNumbers.length > 0 && (
                <div className="bg-[rgba(37,211,102,0.05)] p-3 rounded-lg border border-[rgba(37,211,102,0.15)]">
                  <span className="text-[11px] text-[#8B949E]">
                    📊 Round Robin: Each number will send ~<span className="font-mono text-[#25D366]">
                      {Math.ceil(((uploads.find(u => u.upload_id === form.uploadId)?.valid || uploads.find(u => u.upload_id === form.uploadId)?.total || 0) / form.waNumbers.length))}
                    </span> messages
                  </span>
                </div>
              )}

              <button onClick={createCampaign} disabled={creating} className="btn-primary w-full">
                {creating ? <><Loader2 size={14} className="animate-spin" /> Creating...</> : <><Megaphone size={14} /> Start Campaign</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
