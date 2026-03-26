import React, { useState, useEffect, useRef } from 'react';
import api from '../api';
import socket from '../socket';
import toast from 'react-hot-toast';
import { FileText, Upload, MessageCircle, Save, Send, User, Check, CheckCheck } from 'lucide-react';


export default function Messages() {
  const [tab, setTab] = useState('first');
  const [config, setConfig] = useState({});
  const [pdfs, setPdfs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingAutoReply, setUploadingAutoReply] = useState(false);


  // Chat State
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (tab === 'chat') {
      fetchConversations();
    }
  }, [tab]);

  const fetchConversations = async () => {
    try {
      const res = await api.get('/chat/conversations');
      setConversations(res.data);
    } catch (err) {
      toast.error('Failed to load conversations');
    }
  };

  const loadChat = async (phone) => {
    setSelectedConversation(phone);
    try {
      const res = await api.get(`/chat/${phone}`);
      setChatMessages(res.data.messages || []);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err) {
      toast.error('Failed to load chat history');
    }
  };

  const sendChatMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedConversation) return;

    setSendingMsg(true);
    try {
      const res = await api.post(`/chat/${selectedConversation}/send`, { text: newMessage });
      setChatMessages(prev => [...prev, { role: 'assistant', content: res.data.content, message_id: res.data.message_id, status: res.data.status, created_at: new Date().toISOString() }]);
      setNewMessage('');
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to send message');
    } finally {
      setSendingMsg(false);
    }
  };

  useEffect(() => {
    if (!socket) return;
    
    // Listen for read receipts to dynamically update the chat bubble
    const handleReceipt = ({ messageId, status, phone }) => {
      // Force string comparison to avoid hidden type mismatch bugs
      if (String(selectedConversation).trim() === String(phone).trim()) {
        setChatMessages(prev => prev.map(msg => 
          String(msg.message_id).trim() === String(messageId).trim() ? { ...msg, status } : msg
        ));
      }
    };
    
    // Listen for incoming customer replies
    const handleIncoming = ({ phone }) => {
      fetchConversations();
      if (selectedConversation === phone) {
        loadChat(phone);
      }
    };
    
    // Listen for active internal bot autonomous replies
    const handleBotReply = ({ from }) => {
      fetchConversations();
      if (selectedConversation === from) {
        loadChat(from);
      }
    };
    
    socket.on('chat:receipt', handleReceipt);
    socket.on('chat:incoming', handleIncoming);
    socket.on('reply:received', handleBotReply);
    
    return () => {
      socket.off('chat:receipt', handleReceipt);
      socket.off('chat:incoming', handleIncoming);
      socket.off('reply:received', handleBotReply);
    };
  }, [selectedConversation]);

  useEffect(() => {
    Promise.all([
      api.get('/messages/config'),
      api.get('/messages/pdfs')
    ]).then(([configRes, pdfsRes]) => {
      setConfig(configRes.data);
      setPdfs(pdfsRes.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const updateConfig = (key, value) => {
    setConfig(c => ({ ...c, [key]: value }));
  };

  const saveAll = async () => {
    setSaving(true);
    try {
      await api.put('/messages/config', config);
      toast.success('Message templates saved');
    } catch (err) { /* interceptor */ }
    finally { setSaving(false); }
  };

  const uploadPdf = async (e, configKey = 'selected_pdf') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isAutoReply = configKey === 'auto_reply_pdf';
    if (isAutoReply) setUploadingAutoReply(true); else setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/messages/upload-pdf', fd);
      toast.success(`File uploaded: ${res.data.filename}`);
      updateConfig(configKey, res.data.filename);
      const pdfsRes = await api.get('/messages/pdfs');
      setPdfs(pdfsRes.data);
    } catch (err) { /* interceptor */ }
    finally {
      if (isAutoReply) setUploadingAutoReply(false); else setUploading(false);
      e.target.value = '';
    }
  };

  if (loading) return (
    <div className="page-container">
      <h1 className="page-title mb-4">Messages</h1>
      <div className="skeleton h-[400px] rounded-xl" />
    </div>
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Messages</h1>
        <button onClick={saveAll} disabled={saving} className="btn-primary btn-sm">
          <Save size={14} /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* Tabs */}
      <div className="tab-group mb-4">
        <button className={tab === 'first' ? 'tab-active' : 'tab'} onClick={() => setTab('first')}>
          <FileText size={14} className="inline mr-1.5" />First Message
        </button>
        <button className={tab === 'replies' ? 'tab-active' : 'tab'} onClick={() => setTab('replies')}>
          <MessageCircle size={14} className="inline mr-1.5" />Auto Replies
        </button>
        <button className={tab === 'chat' ? 'tab-active' : 'tab'} onClick={() => setTab('chat')}>
          <MessageCircle size={14} className="inline mr-1.5" />Chat
        </button>
      </div>

      {/* Tab 1: First Message — PDF Only */}
      {tab === 'first' && (
        <div className="space-y-4 max-w-2xl">
          <div className="card">
            <label className="label">PDF / FILE</label>
            <div className="flex gap-2 items-center">
              <select value={config.selected_pdf || ''} onChange={e => updateConfig('selected_pdf', e.target.value)} className="select flex-1">
                <option value="">No PDF attachment</option>
                {pdfs.map(p => <option key={p.filename || p} value={p.filename || p}>{p.filename || p}</option>)}
              </select>
              <label className={`btn-secondary btn-sm cursor-pointer ${uploading ? 'opacity-50' : ''}`}>
                <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload'}
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={e => uploadPdf(e, 'selected_pdf')} className="hidden" disabled={uploading} />
              </label>
            </div>
          </div>

          <div className="card">
            <label className="label">Caption (optional)</label>
            <textarea
              value={config.first_message_caption || ''}
              onChange={e => updateConfig('first_message_caption', e.target.value)}
              className="textarea h-20"
              placeholder="Optional caption to send with the PDF..."
            />
          </div>
        </div>
      )}

      {/* Tab 2: Auto Replies */}
      {tab === 'replies' && (
        <div className="space-y-4 max-w-2xl">
          {/* Auto-Reply PDF Upload */}
          <div className="card">
            <label className="label">Auto-Reply PDF / FILE</label>
            <p className="text-[11px] text-[#8B949E] mb-2">This PDF will be sent when the customer shows interest (e.g. "Yes, send the product catalog")</p>
            <div className="flex gap-2 items-center">
              <select value={config.auto_reply_pdf || ''} onChange={e => updateConfig('auto_reply_pdf', e.target.value)} className="select flex-1">
                <option value="">No PDF attachment</option>
                {pdfs.map(p => <option key={p.filename || p} value={p.filename || p}>{p.filename || p}</option>)}
              </select>
              <label className={`btn-secondary btn-sm cursor-pointer ${uploadingAutoReply ? 'opacity-50' : ''}`}>
                <Upload size={14} /> {uploadingAutoReply ? 'Uploading...' : 'Upload'}
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={e => uploadPdf(e, 'auto_reply_pdf')} className="hidden" disabled={uploadingAutoReply} />
              </label>
            </div>
          </div>

          {/* Auto-Reply Message */}
          <div className="card">
            <label className="label">Reply Message — Sent with the PDF</label>
            <p className="text-[11px] text-[#8B949E] mb-2">Message sent alongside the PDF when customer shows interest</p>
            <textarea
              value={config.auto_reply_message || ''}
              onChange={e => updateConfig('auto_reply_message', e.target.value)}
              className="textarea h-24"
              placeholder="Here is the product catalog you requested..."
            />
          </div>

          {/* Thank You Message */}
          <div className="card">
            <label className="label">Thank You Message</label>
            <p className="text-[11px] text-[#8B949E] mb-2">Sent after the PDF as a follow-up</p>
            <textarea
              value={config.thankyou_message || ''}
              onChange={e => updateConfig('thankyou_message', e.target.value)}
              className="textarea h-24"
              placeholder="Thank you for your interest! Our team will contact you soon. 🙏"
            />
          </div>

          {/* Not Interested Message */}
          <div className="card">
            <label className="label">Not Interested — Customer says "No"</label>
            <textarea
              value={config.not_interested_message || ''}
              onChange={e => updateConfig('not_interested_message', e.target.value)}
              className="textarea h-20"
              placeholder="No worries! Feel free to reach out anytime. 🙏"
            />
          </div>

          {/* Unclear Reply */}
          <div className="card">
            <label className="label">Unknown Reply — Any other response</label>
            <textarea
              value={config.unknown_reply_message || ''}
              onChange={e => updateConfig('unknown_reply_message', e.target.value)}
              className="textarea h-20"
              placeholder="Please reply with Yes or No"
            />
          </div>

          {/* Flow Preview */}
          <div className="card">
            <span className="label">Automation Flow</span>
            <div className="space-y-2 mt-2">
              {[
                '📄 PDF sent to customer (First Message)',
                '💬 Customer replies with interest',
                '📄 Auto-reply PDF + message sent',
                '🙏 Thank You message sent',
                '✅ Conversation complete'
              ].map((step, i) => (
                <div key={i} className="flex items-center gap-2 text-[12px] text-[#8B949E]">
                  <span className="w-5 h-5 shrink-0 rounded-full bg-[#0D2818] flex items-center justify-center text-[10px] font-bold text-[#25D366]">{i + 1}</span>
                  {step}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Chat Interface */}
      {tab === 'chat' && (
        <div className="grid grid-cols-1 md:grid-cols-[300px_1fr] h-[600px] border border-[#30363D] rounded-xl overflow-hidden bg-[#0D1117]">
          {/* Sidebar */}
          <div className="border-r border-[#30363D] flex flex-col bg-[#161B22] min-h-0">
            <div className="p-3 border-b border-[#30363D] font-medium text-[14px] shrink-0">
              Recent Conversations
            </div>
            <div className="flex-1 overflow-y-auto w-full min-h-0">
              {conversations.length === 0 ? (
                <div className="p-4 text-center text-[12px] text-[#8B949E]">No conversations found</div>
              ) : (
                conversations.map(c => (
                  <button
                    key={c.phone}
                    onClick={() => loadChat(c.phone)}
                    className={`w-full text-left p-3 border-b border-[#21262D] hover:bg-[#21262D] transition-colors flex items-center gap-3 ${selectedConversation === c.phone ? 'bg-[#21262D]' : ''}`}
                  >
                    <div className="w-10 h-10 rounded-full bg-[#30363D] flex items-center justify-center shrink-0 text-[#8B949E]">
                      <User size={18} />
                    </div>
                    <div className="overflow-hidden">
                      <div className="text-[14px] text-[#E6EDF3] font-medium truncate">{c.name || c.phone}</div>
                      <div className="text-[12px] text-[#8B949E] truncate">{c.phone}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Chat Area */}
          <div className="flex flex-col bg-[#0D1117] relative min-h-0" style={{ backgroundImage: 'linear-gradient(rgba(13, 17, 23, 0.95), rgba(13, 17, 23, 0.95)), url("https://static.whatsapp.net/rsrc.php/v3/yl/r/rE_uQOepUAR.png")', backgroundSize: 'cover' }}>
            {selectedConversation ? (
              <>
                {/* Header */}
                <div className="h-16 px-4 bg-[#161B22] flex items-center justify-between border-b border-[#30363D] shrink-0">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#30363D] flex items-center justify-center text-[#8B949E]">
                      <User size={18} />
                    </div>
                    <div>
                      <div className="font-medium text-[#E6EDF3]">{selectedConversation}</div>
                      <div className="text-[12px] text-[#8B949E]">Customer</div>
                    </div>
                  </div>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 relative w-full min-h-0">
                  {chatMessages.map(msg => {
                    const isUser = msg.role === 'user';
                    return (
                      <div key={msg.id || msg.created_at} className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                        <div className={`max-w-[90%] md:max-w-[75%] lg:max-w-[65%] p-2 px-3 rounded-lg text-[13px] leading-[1.4] shadow-sm relative ${isUser ? 'bg-[#202C33] text-[#E9EDEF] rounded-tl-none' : 'bg-[#005C4B] text-[#E9EDEF] rounded-tr-none'}`}>
                          {msg.attachment && (
                            <div className="mb-2">
                              {msg.attachment.match(/\.(jpeg|jpg|gif|png|webp)$/i) ? (
                                <img src={`http://localhost:3001/pdfs/${msg.attachment}`} alt="attachment" className="max-w-full h-auto max-h-32 rounded-md object-contain" />
                              ) : (
                                <a href={`http://localhost:3001/pdfs/${msg.attachment}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-[13px] bg-black/20 p-2 rounded-md hover:bg-black/30 transition-colors w-max">
                                  <FileText size={16} /> <span className="truncate max-w-[200px]">{msg.attachment}</span>
                                </a>
                              )}
                            </div>
                          )}
                          <div className="whitespace-pre-wrap">{msg.content}</div>
                          <div className="text-[10px] text-[rgba(233,237,239,0.6)] flex items-center justify-end gap-1 mt-1 w-full text-right">
                            <span>{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            {!isUser && (
                              <span className="ml-1 inline-flex items-center">
                                {msg.status === 'read' ? (
                                  <CheckCheck size={14} className="text-[#53bdeb]" />
                                ) : msg.status === 'delivered' ? (
                                  <CheckCheck size={14} />
                                ) : (
                                  <Check size={14} />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>

                {/* Input Area */}
                <div className="px-3 py-2 bg-[#202C33] shrink-0">
                  <form onSubmit={sendChatMessage} className="flex gap-2 items-center bg-[#2A3942] rounded-lg px-2">
                    <textarea
                      value={newMessage}
                      onChange={e => setNewMessage(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          sendChatMessage(e);
                        }
                      }}
                      placeholder="Type a message"
                      className="flex-1 bg-transparent border-none focus:ring-0 focus:outline-none text-[#E9EDEF] py-2 px-1 text-[14px] resize-none max-h-32 no-scrollbar"
                      rows={1}
                      style={{ height: 'auto' }}
                    />
                    <button
                      type="submit"
                      disabled={!newMessage.trim() || sendingMsg}
                      className="p-2 rounded-md text-[#8696A0] hover:text-[#00A884] disabled:opacity-50 transition-colors"
                    >
                      <Send size={18} className={sendingMsg ? 'opacity-50' : ''} />
                    </button>
                  </form>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-[#8B949E]">
                <MessageCircle size={64} className="mb-4 opacity-20" />
                <p className="text-[14px]">Select a conversation to start messaging</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


