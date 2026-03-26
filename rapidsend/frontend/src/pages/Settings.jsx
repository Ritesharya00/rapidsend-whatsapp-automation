import React, { useState, useEffect } from 'react';
import api from '../api';
import toast from 'react-hot-toast';
import { Clock, Package, BarChart3, Moon, Bot, Zap, Save } from 'lucide-react';

export default function SettingsPage() {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/settings').then(res => {
      setSettings(res.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const update = (key, value) => setSettings(s => ({ ...s, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/settings', settings);
      toast.success('Settings saved');
    } catch (err) { 
      toast.error(err.response?.data?.error || 'Validation Failed: Please fill in all fields correctly.');
    }
    finally { setSaving(false); }
  };

  const applyPreset = async (preset) => {
    try {
      await api.put('/settings', { _preset: preset });
      const res = await api.get('/settings');
      setSettings(res.data);
      toast.success(`Preset "${preset}" applied`);
    } catch (err) {
      toast.error('Failed to apply preset');
    }
  };

  const msgsPerHour = () => {
    const min = parseInt(settings.min_delay) || 15;
    const max = parseInt(settings.max_delay) || 45;
    const avg = (min + max) / 2;
    return Math.round(3600 / avg);
  };

  const dailyTotal = () => {
    const limit = parseInt(settings.daily_limit) || 800;
    const nums = settings._connectedNumbers || 0;
    return `${nums} × ${limit} = ${(nums * limit).toLocaleString()} msgs/day`;
  };

  if (loading) return (
    <div className="page-container">
      <h1 className="page-title mb-4">Settings</h1>
      {Array(4).fill(0).map((_, i) => <div key={i} className="skeleton h-[120px] rounded-xl mb-3" />)}
    </div>
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <button onClick={save} disabled={saving} className="btn-primary btn-sm">
          <Save size={14} /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      <div className="space-y-3 max-w-3xl">
        {/* Message Delay */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Clock size={16} className="text-[#3B82F6]" />
            <span className="text-[13px] font-semibold text-[#E6EDF3]">Message Delay Settings</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">Min Delay (seconds)</label>
              <input type="range" min="5" max="120" value={settings.min_delay ?? 15}
                onChange={e => update('min_delay', e.target.value)}
                className="w-full accent-[#25D366]" />
              <span className="text-[13px] font-mono text-[#25D366]">{settings.min_delay ?? 15}s</span>
            </div>
            <div>
              <label className="label">Max Delay (seconds)</label>
              <input type="range" min="10" max="300" value={settings.max_delay ?? 45}
                onChange={e => update('max_delay', e.target.value)}
                className="w-full accent-[#25D366]" />
              <span className="text-[13px] font-mono text-[#25D366]">{settings.max_delay ?? 45}s</span>
            </div>
          </div>
          <div className="mt-2 text-[12px] text-[#8B949E]">
            ≈ <span className="font-mono text-[#E6EDF3]">{msgsPerHour()}</span> msgs/hr per number
          </div>
        </div>

        {/* Batch Break */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Package size={16} className="text-[#F59E0B]" />
            <span className="text-[13px] font-semibold text-[#E6EDF3]">Batch Break Settings</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">Batch Size (messages)</label>
              <input type="number" value={settings.batch_size ?? ''} onChange={e => update('batch_size', e.target.value)}
                className="input" min="5" max="500" />
            </div>
            <div>
              <label className="label">Break Duration (seconds)</label>
              <input type="number" value={settings.batch_break ?? ''} onChange={e => update('batch_break', e.target.value)}
                className="input" min="30" max="1800" />
            </div>
          </div>
        </div>

        {/* Daily Limits */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 size={16} className="text-[#8B5CF6]" />
            <span className="text-[13px] font-semibold text-[#E6EDF3]">Daily Limits</span>
          </div>
          <div>
            <label className="label">Daily Limit (per number)</label>
            <input type="number" value={settings.daily_limit ?? ''} onChange={e => update('daily_limit', e.target.value)}
              className="input max-w-xs" min="10" max="5000" />
          </div>
          <div className="mt-2 text-[12px] text-[#8B949E]">
            {dailyTotal()}
          </div>
        </div>

        {/* Night Mode */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Moon size={16} className="text-[#6366F1]" />
            <span className="text-[13px] font-semibold text-[#E6EDF3]">Night Mode</span>
          </div>
          <div className="flex items-center gap-3 mb-3">
            <button
              onClick={() => update('night_mode', settings.night_mode === 'true' ? 'false' : 'true')}
              className={`toggle ${settings.night_mode === 'true' ? 'toggle-on' : 'toggle-off'}`}
            >
              <div className={`toggle-knob ${settings.night_mode === 'true' ? 'toggle-knob-on' : 'toggle-knob-off'}`} />
            </button>
            <span className="text-[13px] text-[#E6EDF3]">
              {settings.night_mode === 'true' ? '✅ Active' : '⚠️ Inactive'}
            </span>
          </div>
          {settings.night_mode === 'true' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label">No messages after</label>
                <select value={settings.night_start ?? 22} onChange={e => update('night_start', e.target.value)} className="select">
                  {Array.from({ length: 24 }, (_, i) => (
                    <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Resume at</label>
                <select value={settings.night_end ?? 9} onChange={e => update('night_end', e.target.value)} className="select">
                  {Array.from({ length: 24 }, (_, i) => (
                    <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* AI Brain */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Bot size={16} className="text-[#25D366]" />
            <span className="text-[13px] font-semibold text-[#E6EDF3]">AI Brain</span>
          </div>
          <div className="space-y-3">
            <div>
              <label className="label">Anthropic API Key</label>
              <input type="password" value={settings.anthropic_api_key || ''} onChange={e => update('anthropic_api_key', e.target.value)}
                placeholder="sk-ant-..." className="input font-mono text-[12px]" />
            </div>
            <div className="text-[12px]">
              Status: {settings._aiActive ? (
                <span className="text-[#25D366]">✅ Active</span>
              ) : (
                <span className="text-[#F59E0B]">⚠️ Inactive — using rule-based fallback</span>
              )}
            </div>
            <div>
              <label className="label">Company Name</label>
              <input type="text" value={settings.company_name || ''} onChange={e => update('company_name', e.target.value)}
                className="input" placeholder="Your Company Name" />
            </div>
            <div>
              <label className="label">Business Description</label>
              <textarea value={settings.business_description || ''} onChange={e => update('business_description', e.target.value)}
                className="textarea h-20" placeholder="Brief description of your business..." />
            </div>
          </div>
        </div>

        {/* Quick Presets */}
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Zap size={16} className="text-[#F59E0B]" />
            <span className="text-[13px] font-semibold text-[#E6EDF3]">Quick Presets</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => applyPreset('safe')} className="btn-outline btn-sm">🐢 Very Safe</button>
            <button onClick={() => applyPreset('balanced')} className="btn-outline btn-sm">⚖️ Balanced</button>
            <button onClick={() => applyPreset('fast')} className="btn-outline btn-sm">⚡ Fast</button>
          </div>
        </div>

        {/* Bottom save button */}
        <button onClick={save} disabled={saving} className="btn-primary w-full">
          <Save size={14} /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}
