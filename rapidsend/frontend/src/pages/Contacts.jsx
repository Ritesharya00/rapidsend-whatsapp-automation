import React, { useState, useEffect, useRef } from 'react';
import api from '../api';
import toast from 'react-hot-toast';
import { Upload, FileSpreadsheet, CheckCircle, AlertTriangle, Users, Trash2 } from 'lucide-react';

export default function Contacts() {
  const [uploads, setUploads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    api.get('/contacts/uploads')
      .then(res => { setUploads(res.data); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const handleUpload = async (file) => {
    if (!file) return;

    const validExts = ['.xlsx', '.xls', '.csv'];
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!validExts.includes(ext)) {
      toast.error('Please upload .xlsx, .xls, or .csv files');
      return;
    }

    setUploading(true);
    setResult(null);
    const fd = new FormData();
    fd.append('file', file);

    try {
      const res = await api.post('/contacts/upload', fd);
      setResult(res.data);
      toast.success(`Uploaded ${res.data.valid} valid contacts`);
      const uploadsRes = await api.get('/contacts/uploads');
      setUploads(uploadsRes.data);
    } catch (err) { /* interceptor */ }
    finally { setUploading(false); }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    handleUpload(file);
  };

  const handleDeleteUpload = async (uploadId) => {
    try {
      await api.delete(`/contacts/uploads/${uploadId}`);
      setUploads(uploads.filter(u => u.upload_id !== uploadId));
      toast.success('Upload history deleted successfully');
    } catch (err) {
      toast.error('Failed to delete upload history');
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Contacts</h1>
        <span className="text-[12px] text-[#8B949E]">{uploads.length} upload{uploads.length !== 1 ? 's' : ''}</span>
      </div>

      {/* Upload Zone */}
      <div
        onClick={() => !uploading && fileRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={dragActive ? 'upload-zone-active mb-4' : 'upload-zone mb-4'}
      >
        {uploading ? (
          <>
            <div className="w-10 h-10 border-3 border-[#25D366] border-t-transparent rounded-full animate-spin" />
            <span className="text-[13px] text-[#8B949E]">Processing contacts...</span>
          </>
        ) : (
          <>
            <FileSpreadsheet size={32} className="text-[#484F58]" />
            <span className="text-[14px] text-[#E6EDF3] font-medium">Drop Excel or CSV file here</span>
            <span className="text-[12px] text-[#484F58]">or click to browse • .xlsx, .xls, .csv • Max 10MB</span>
          </>
        )}
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={e => handleUpload(e.target.files?.[0])} className="hidden" />
      </div>

      {/* Upload Result */}
      {result && (
        <div className="card mb-4 animate-fade-in">
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle size={16} className="text-[#25D366]" />
            <span className="text-[13px] font-semibold text-[#E6EDF3]">Upload Complete</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div className="bg-[#161B22] rounded-lg p-3 text-center">
              <div className="text-[18px] font-bold font-mono text-[#E6EDF3]">{result.total}</div>
              <div className="text-[10px] text-[#8B949E] uppercase">Total Rows</div>
            </div>
            <div className="bg-[#161B22] rounded-lg p-3 text-center">
              <div className="text-[18px] font-bold font-mono text-[#25D366]">{result.valid}</div>
              <div className="text-[10px] text-[#8B949E] uppercase">Valid</div>
            </div>
            <div className="bg-[#161B22] rounded-lg p-3 text-center">
              <div className="text-[18px] font-bold font-mono text-[#EF4444]">{result.invalid}</div>
              <div className="text-[10px] text-[#8B949E] uppercase">Invalid</div>
            </div>
            <div className="bg-[#161B22] rounded-lg p-3 text-center">
              <div className="text-[18px] font-bold font-mono text-[#F59E0B]">{result.duplicatesRemoved}</div>
              <div className="text-[10px] text-[#8B949E] uppercase">Duplicates</div>
            </div>
          </div>

          {/* Warnings */}
          {result.warnings?.length > 0 && result.warnings.map((w, i) => (
            <div key={i} className="flex items-center gap-2 text-[12px] text-[#F59E0B] mb-1">
              <AlertTriangle size={12} /> {w}
            </div>
          ))}

          {/* Preview */}
          {result.preview?.length > 0 && (
            <div>
              <span className="label">Preview (first {result.preview.length})</span>
              <div className="table-container">
                <table className="table">
                  <thead><tr><th>Name</th><th>Phone</th><th>City</th></tr></thead>
                  <tbody>
                    {result.preview.map((c, i) => (
                      <tr key={i}>
                        <td>{c.name || '—'}</td>
                        <td className="font-mono text-[12px]">{c.phone}</td>
                        <td>{c.city || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="mt-3 p-2 rounded-lg bg-[rgba(37,211,102,0.05)] border border-[rgba(37,211,102,0.15)]">
            <span className="text-[11px] text-[#8B949E]">File: </span>
            <span className="text-[11px] font-mono text-[#25D366]">{result.originalName || result.uploadId}</span>
          </div>
        </div>
      )}

      {/* Upload History */}
      <div className="card">
        <span className="text-[12px] font-medium text-[#8B949E] mb-3 block">Upload History</span>
        {loading ? <div className="skeleton h-[120px]" /> : uploads.length > 0 ? (
          <>
            {/* Desktop */}
            <div className="hidden sm:block table-container">
              <table className="table">
                <thead><tr><th>File Name</th><th>Total</th><th>Valid</th><th>Invalid</th><th>Date</th><th></th></tr></thead>
                <tbody>
                  {uploads.map(u => (
                    <tr key={u.upload_id}>
                      <td className="text-[12px]">{u.source_file || u.upload_id.slice(0, 8) + '...'}</td>
                      <td className="font-mono">{u.total}</td>
                      <td className="font-mono text-[#25D366]">{u.valid || 0}</td>
                      <td className="font-mono text-[#EF4444]">{u.invalid || 0}</td>
                      <td className="text-[12px] text-[#8B949E]">
                        {u.uploaded_at ? new Date(u.uploaded_at).toLocaleDateString('en-IN') : '—'}
                      </td>
                      <td className="text-right">
                        <button
                          onClick={() => handleDeleteUpload(u.upload_id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[rgba(239,68,68,0.3)] text-[#EF4444] hover:bg-[rgba(239,68,68,0.1)] transition-colors text-[12px] font-medium"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile */}
            <div className="block sm:hidden space-y-2">
              {uploads.map(u => (
                <div key={u.upload_id} className="bg-[#161B22] rounded-lg p-3 border border-[rgba(48,54,61,0.3)] flex flex-col gap-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-[12px] text-[#E6EDF3] mb-1 font-medium">{u.source_file || u.upload_id.slice(0, 8) + '...'}</div>
                      <div className="flex gap-3 text-[12px]">
                        <span>{u.total} total</span>
                        <span className="text-[#25D366]">{u.valid || 0} valid</span>
                        <span className="text-[#EF4444]">{u.invalid || 0} invalid</span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteUpload(u.upload_id)}
                      className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[rgba(239,68,68,0.3)] text-[#EF4444] hover:bg-[rgba(239,68,68,0.1)] transition-colors text-[12px] font-medium"
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="empty-state">
            <Users size={32} className="text-[#484F58]" />
            <span className="text-sm text-[#484F58]">No contacts uploaded yet</span>
          </div>
        )}
      </div>
    </div>
  );
}
