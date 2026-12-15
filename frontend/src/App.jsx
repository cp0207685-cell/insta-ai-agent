import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './services/api';
import { socket } from './services/socket';

const NAV = [
  ['overview', 'Dashboard Overview'],
  ['chats', 'Live Instagram Chats'],
  ['pending', 'Pending Message Requests'],
  ['ai-config', 'AI Configuration'],
  ['personality', 'AI Personality'],
  ['priority', 'Priority Users'],
  ['history', 'Conversation History'],
  ['manual', 'Manual Control'],
  ['analytics', 'Analytics'],
  ['webhooks', 'Webhook Events'],
  ['connections', 'API Connections'],
  ['logs', 'Activity Logs'],
  ['settings', 'Admin Settings'],
];

function Badge({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-slate-700/60 text-slate-200 border-slate-600/50',
    green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    yellow: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    red: 'bg-red-500/15 text-red-300 border-red-500/30',
    purple: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    blue: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs border ${tones[tone] || tones.slate}`}>{children}</span>;
}

function StatCard({ label, value, sub }) {
  return (
    <div className="bg-panel border border-white/5 rounded-2xl p-4 shadow-glow">
      <div className="text-slate-400 text-sm">{label}</div>
      <div className="text-2xl font-semibold mt-2">{value ?? '-'}</div>
      {sub && <div className="text-xs text-slate-500 mt-2">{sub}</div>}
    </div>
  );
}

function Section({ title, children, right }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </div>
  );
}

function formatTime(v) {
  if (!v) return '-';
  try { return new Date(v).toLocaleString(); } catch { return String(v); }
}

export default function App() {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('overview');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await api('/api/auth/me');
        setAdmin(res.admin);
        socket.connect();
      } catch {
        setAdmin(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  if (loading) return <div className="min-h-screen flex items-center justify-center text-slate-300">Loading dashboard...</div>;
  if (!admin) return <Login onLogin={(a) => { setAdmin(a); socket.connect(); }} />;

  return (
    <div className="min-h-screen bg-base text-slate-100 flex">
      <aside className="w-72 bg-[#0D1424] border-r border-white/5 p-4 hidden lg:flex flex-col">
        <div className="px-2 py-3 mb-4">
          <div className="text-xs uppercase tracking-[0.25em] text-violet-300/80">AIVA Control Center</div>
          <div className="text-lg font-semibold mt-2">Instagram AI Agent</div>
          <div className="text-xs text-slate-400 mt-1">Official Meta API • Autonomous + Manual</div>
        </div>
        <nav className="space-y-1 flex-1 overflow-auto pr-1">
          {NAV.map(([key, label]) => (
            <button key={key} onClick={() => setPage(key)}
              className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition ${page === key ? 'bg-violet-600/20 text-violet-200 border border-violet-500/30' : 'text-slate-300 hover:bg-white/5 border border-transparent'}`}>
              {label}
            </button>
          ))}
        </nav>
        <div className="mt-4 p-3 rounded-xl bg-white/5 border border-white/5">
          <div className="text-sm font-medium">{admin.name}</div>
          <div className="text-xs text-slate-400">{admin.email}</div>
          <button className="mt-3 text-xs text-red-300 hover:text-red-200" onClick={async () => { await api('/api/auth/logout', { method: 'POST' }); socket.disconnect(); setAdmin(null); }}>Logout</button>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <header className="sticky top-0 z-10 backdrop-blur bg-base/80 border-b border-white/5 px-4 md:px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <div className="lg:hidden text-sm text-violet-300 mb-1">AIVA Control Center</div>
            <h1 className="text-lg md:text-2xl font-semibold">{NAV.find((n) => n[0] === page)?.[1]}</h1>
          </div>
          <div className="flex items-center gap-2">
            <MobileNav page={page} setPage={setPage} />
            <span className="hidden md:inline text-xs text-slate-400">Signed in as {admin.email}</span>
          </div>
        </header>
        <div className="p-4 md:p-6 space-y-4">
          {error && <div className="bg-red-500/10 border border-red-500/30 text-red-200 px-4 py-3 rounded-xl">{error}</div>}
          {notice && <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 px-4 py-3 rounded-xl">{notice}</div>}
          {page === 'overview' && <Overview setNotice={setNotice} setError={setError} />}
          {page === 'chats' && <ChatsPage setNotice={setNotice} setError={setError} modeFilter="all" />}
          {page === 'pending' && <ChatsPage setNotice={setNotice} setError={setError} modeFilter="all" />}
          {page === 'ai-config' && <AIConfig setNotice={setNotice} setError={setError} />}
          {page === 'personality' && <PersonalityPage setNotice={setNotice} setError={setError} />}
          {page === 'priority' && <PriorityUsers setNotice={setNotice} setError={setError} />}
          {page === 'history' && <ChatsPage setNotice={setNotice} setError={setError} modeFilter="all" historyOnly />}
          {page === 'manual' && <ManualControlPage setNotice={setNotice} setError={setError} />}
          {page === 'analytics' && <AnalyticsPage />}
          {page === 'webhooks' && <WebhooksPage />}
          {page === 'connections' && <ConnectionsPage setNotice={setNotice} setError={setError} />}
          {page === 'logs' && <LogsPage />}
          {page === 'settings' && <AdminSettings admin={admin} />}
        </div>
      </main>
    </div>
  );
}

function MobileNav({ page, setPage }) {
  return (
    <select value={page} onChange={(e) => setPage(e.target.value)} className="lg:hidden bg-panel border border-white/10 rounded-lg px-2 py-2 text-sm">
      {NAV.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('admin@local.test');
  const [password, setPassword] = useState('Admin@123456');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[radial-gradient(circle_at_top,#1a1440,transparent_45%),#0A0F1C]">
      <div className="w-full max-w-md bg-panel border border-white/10 rounded-3xl p-8 shadow-glow">
        <div className="text-xs uppercase tracking-[0.25em] text-violet-300/80">AIVA Control Center</div>
        <h1 className="text-2xl font-semibold mt-3">Admin Login</h1>
        <p className="text-slate-400 text-sm mt-2">Sign in to manage Instagram AI conversations, manual takeover, and Meta integration.</p>
        {err && <div className="mt-4 bg-red-500/10 border border-red-500/30 text-red-200 px-3 py-2 rounded-lg text-sm">{err}</div>}
        <form className="mt-6 space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setErr(''); setLoading(true);
          try {
            const res = await api('/api/auth/login', { method: 'POST', body: { email, password } });
            onLogin(res.admin);
          } catch (e2) { setErr(e2.message); } finally { setLoading(false); }
        }}>
          <div>
            <label className="text-sm text-slate-300">Email</label>
            <input className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2.5 outline-none focus:border-violet-500" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="text-sm text-slate-300">Password</label>
            <input type="password" className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2.5 outline-none focus:border-violet-500" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button disabled={loading} className="w-full bg-violet-600 hover:bg-violet-500 disabled:opacity-60 rounded-xl px-4 py-2.5 font-medium">{loading ? 'Signing in...' : 'Sign in'}</button>
        </form>
        <p className="text-xs text-slate-500 mt-4">Default local seed: admin@local.test / Admin@123456 (change after login/setup).</p>
      </div>
    </div>
  );
}

function Overview({ setNotice, setError }) {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);
  const load = async () => {
    try {
      const [o, sres] = await Promise.all([api('/api/dashboard/overview'), api('/api/settings/ai')]);
      setData(o); setSettings(sres.settings);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const onUpd = () => load();
    socket.on('settings:updated', onUpd);
    socket.on('conversation:updated', onUpd);
    socket.on('message:new', onUpd);
    return () => { socket.off('settings:updated', onUpd); socket.off('conversation:updated', onUpd); socket.off('message:new', onUpd); };
  }, []);
  const g = async (action) => {
    try { await api('/api/settings/ai/global', { method: 'POST', body: { action } }); setNotice(`Action applied: ${action}`); load(); }
    catch (e) { setError(e.message); }
  };
  return (
    <Section title="Overview" right={<button onClick={load} className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm">Refresh</button>}>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Conversations" value={data?.conversations?.total} />
        <StatCard label="AI Active" value={data?.conversations?.ai_active} />
        <StatCard label="Manual Mode" value={data?.conversations?.manual} />
        <StatCard label="Pending Requests" value={data?.pendingRequests} />
        <StatCard label="Messages (24h)" value={data?.messages?.last_24h} />
        <StatCard label="Failed Messages" value={data?.messages?.failed} />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-panel border border-white/5 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Global AI Controls</h3>
            {settings && <Badge tone={settings.emergency_stop ? 'red' : settings.global_ai_enabled ? 'green' : 'yellow'}>
              {settings.emergency_stop ? 'EMERGENCY STOP' : settings.global_ai_enabled ? 'GLOBAL AI ON' : 'GLOBAL AI OFF'}
            </Badge>}
          </div>
          <p className="text-sm text-slate-400 mt-2">Emergency stop immediately prevents new automated sends. Pending jobs recheck settings before sending.</p>
          <div className="flex flex-wrap gap-2 mt-4">
            <button onClick={() => g('GLOBAL_AI_ON')} className="px-3 py-2 rounded-lg bg-emerald-600/20 border border-emerald-500/30 text-emerald-200 text-sm">GLOBAL AI ON</button>
            <button onClick={() => g('GLOBAL_AI_OFF')} className="px-3 py-2 rounded-lg bg-amber-600/20 border border-amber-500/30 text-amber-200 text-sm">GLOBAL AI OFF</button>
            <button onClick={() => g('EMERGENCY_STOP')} className="px-3 py-2 rounded-lg bg-red-600/20 border border-red-500/30 text-red-200 text-sm">EMERGENCY STOP</button>
            <button onClick={() => g('RESUME_ALL')} className="px-3 py-2 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-200 text-sm">RESUME ALL</button>
            <button onClick={() => g('PAUSE_ALL')} className="px-3 py-2 rounded-lg bg-slate-600/20 border border-slate-500/30 text-slate-200 text-sm">PAUSE ALL</button>
          </div>
        </div>
        <div className="bg-panel border border-white/5 rounded-2xl p-5">
          <h3 className="font-semibold">System Status</h3>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-400">Queue pending</span><span>{data?.jobs?.pending ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Queue processing</span><span>{data?.jobs?.processing ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Queue failed</span><span>{data?.jobs?.failed ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">AI model</span><span>{settings?.model ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Auto-resume</span><span>{settings?.auto_resume_minutes ?? '-'} min</span></div>
          </div>
        </div>
      </div>
      <div className="bg-panel border border-white/5 rounded-2xl p-5">
        <h3 className="font-semibold mb-3">Recent Activity</h3>
        <div className="space-y-2 max-h-80 overflow-auto">
          {(data?.recentActivity || []).map((a) => (
            <div key={a.id} className="flex items-start justify-between gap-4 text-sm border-b border-white/5 pb-2">
              <div>
                <div className="text-slate-200"><span className="text-violet-300">{a.actor_type}</span> · {a.action}</div>
                <div className="text-xs text-slate-500 mt-1">{a.entity_type || '-'} {a.entity_id || ''}</div>
              </div>
              <div className="text-xs text-slate-500 whitespace-nowrap">{formatTime(a.created_at)}</div>
            </div>
          ))}
          {!data?.recentActivity?.length && <div className="text-sm text-slate-500">No activity yet.</div>}
        </div>
      </div>
    </Section>
  );
}

const CONVERSATION_FILTER_KEY = 'aiva_interface_filter';

function ChatsPage({ setNotice, setError, modeFilter = 'all', historyOnly = false }) {
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [modeRow, setModeRow] = useState(null);
  const [draft, setDraft] = useState('');
  const [composeMode, setComposeMode] = useState('AI_GENERATION'); // default
  const [sending, setSending] = useState(false);
  const [composeStatus, setComposeStatus] = useState('');
  const [generatedPreview, setGeneratedPreview] = useState('');
  const [animatedPreview, setAnimatedPreview] = useState('');
  const [search, setSearch] = useState('');
  const [permTakeover, setPermTakeover] = useState(false);
  // Interface filter is permanently locked to "All" for comprehensive data inclusion.
  const [statusFilter] = useState(() => {
    try { localStorage.setItem(CONVERSATION_FILTER_KEY, 'all'); } catch {}
    return 'all';
  });
  const animRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem(CONVERSATION_FILTER_KEY, 'all'); } catch {}
  }, []);

  const loadConversations = async () => {
    try {
      // Always include all conversations (filter locked to "All").
      const q = statusFilter === 'all' ? '' : '';
      void q; void modeFilter;
      const res = await api('/api/conversations');
      const rows = res.conversations || [];
      const filtered = search ? rows.filter(r => (r.ig_username||'').toLowerCase().includes(search.toLowerCase()) || (r.ig_sender_id||'').includes(search) || (r.last_message_preview||'').toLowerCase().includes(search.toLowerCase())) : rows;
      setConversations(filtered);
      if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
    } catch (e) { setError(e.message); }
  };

  const loadConversation = async (id, { markRead = true } = {}) => {
    if (!id) return;
    try {
      const [c, m] = await Promise.all([api('/api/conversations/' + id), api('/api/conversations/' + id + '/messages')]);
      setConversation(c.conversation); setModeRow(c.mode); setMessages(m.messages || []);
      socket.emit('conversation:join', id);
      if (markRead) await api('/api/conversations/' + id + '/read', { method: 'POST' }).catch(() => {});
    } catch (e) { setError(e.message); }
  };

  useEffect(() => { loadConversations(); }, [modeFilter, search]);
  useEffect(() => { if (selectedId) loadConversation(selectedId); }, [selectedId]);

  useEffect(() => {
    const onNew = (p) => { if (p.conversationId === selectedId) { setMessages(prev => [...prev.filter(m=>m.id!==p.message?.id), p.message].filter(Boolean)); loadConversation(selectedId, { markRead: false }); } loadConversations(); };
    const onUpd = (p) => { if (p.conversationId === selectedId) loadConversation(selectedId, { markRead: false }); loadConversations(); };
    const onStatus = (p) => { if (p.conversationId === selectedId) { setComposeStatus(p.message || p.state || ''); if (p.state === 'error') { setSending(false); } if (p.state === 'sent') { setSending(false); setDraft(''); } } };
    const onGenerated = (p) => {
      if (p.conversationId !== selectedId) return;
      setGeneratedPreview(p.text || '');
      setComposeStatus('AI generated the message. Animating preview, then sending...');
      animateText(p.text || '');
    };
    socket.on('message:new', onNew);
    socket.on('conversation:updated', onUpd);
    socket.on('compose:status', onStatus);
    socket.on('compose:generated', onGenerated);
    return () => {
      socket.off('message:new', onNew);
      socket.off('conversation:updated', onUpd);
      socket.off('compose:status', onStatus);
      socket.off('compose:generated', onGenerated);
    };
  }, [selectedId]);

  const animateText = (text) => {
    if (animRef.current) clearInterval(animRef.current);
    setAnimatedPreview('');
    let i = 0;
    animRef.current = setInterval(() => {
      i += 2; // faster chunk animation
      setAnimatedPreview(text.slice(0, i));
      if (i >= text.length) { clearInterval(animRef.current); animRef.current = null; }
    }, 18);
  };
  useEffect(() => () => { if (animRef.current) clearInterval(animRef.current); }, []);

  const send = async () => {
    if (!draft.trim() || !selectedId) return;
    setSending(true); setError(''); setComposeStatus(composeMode === 'AI_GENERATION' ? 'AI is writing...' : 'Sending direct message...');
    setGeneratedPreview(''); setAnimatedPreview('');
    try {
      if (composeMode === 'AI_GENERATION') {
        const res = await api('/api/conversations/' + selectedId + '/compose', { method: 'POST', body: { draftText: draft, permanent: permTakeover } });
        // Final state (sent) handled by socket too, but ensure UI updates
        setGeneratedPreview(res.generatedText || '');
        setAnimatedPreview(res.generatedText || '');
        setComposeStatus('Message sent to Instagram.');
        setDraft('');
        await loadConversation(selectedId);
      } else {
        await api('/api/conversations/' + selectedId + '/manual-send', { method: 'POST', body: { text: draft, permanent: permTakeover } });
        setComposeStatus('Direct message sent to Instagram.');
        setDraft('');
        await loadConversation(selectedId);
      }
      loadConversations();
    } catch (e) {
      setError(e.message);
      setComposeStatus('Failed: ' + e.message);
    } finally {
      setSending(false);
    }
  };

  const setMode = async (mode) => {
    if (!selectedId) return;
    try {
      await api('/api/conversations/' + selectedId + '/mode', { method: 'POST', body: { mode, autoResumeEnabled: mode !== 'MANUAL_MODE' ? true : undefined, manualTakeoverPermanent: false } });
      setNotice('Conversation mode updated: ' + mode);
      loadConversation(selectedId); loadConversations();
    } catch (e) { setError(e.message); }
  };

  const resume = async () => {
    if (!selectedId) return;
    try { await api('/api/conversations/' + selectedId + '/resume-ai', { method: 'POST' }); setNotice('AI resumed for conversation'); loadConversation(selectedId); loadConversations(); }
    catch (e) { setError(e.message); }
  };

  const takeover = async () => {
    if (!selectedId) return;
    try { await api('/api/conversations/' + selectedId + '/takeover', { method: 'POST', body: { permanent: permTakeover } }); setNotice('Manual takeover active'); loadConversation(selectedId); loadConversations(); }
    catch (e) { setError(e.message); }
  };

  const modeTone = (m) => m === 'AI_ACTIVE' ? 'green' : m === 'MANUAL_MODE' ? 'yellow' : m === 'PAUSED' ? 'blue' : 'red';

  return (
    <Section title={modeFilter === 'pending' ? 'Pending Message Requests' : historyOnly ? 'Conversation History' : 'Live Instagram Chats'} right={<button onClick={() => { loadConversations(); if (selectedId) loadConversation(selectedId); }} className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm">Refresh</button>}>
      <div className="grid xl:grid-cols-[360px_1fr] gap-4 h-[calc(100vh-170px)] min-h-[520px]">
        <div className="bg-panel border border-white/5 rounded-2xl overflow-hidden flex flex-col min-h-0">
          <div className="p-3 border-b border-white/5 space-y-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations..." className="w-full bg-base border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-violet-500" />
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-slate-400 whitespace-nowrap">Filter</label>
              <select value={statusFilter} disabled className="w-full bg-base border border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-200 opacity-90 cursor-not-allowed" title="Filter is permanently set to All for comprehensive data inclusion">
                <option value="all">All</option>
              </select>
              <span className="text-[10px] text-emerald-300/80 whitespace-nowrap">Locked: All</span>
            </div>
          </div>
          <div className="overflow-y-auto flex-1 min-h-0">
            {conversations.map((c) => (
              <button key={c.id} onClick={() => setSelectedId(c.id)} className={`w-full text-left p-3 border-b border-white/5 hover:bg-white/5 ${selectedId===c.id ? 'bg-violet-600/10' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium text-sm truncate">{c.ig_username || c.ig_name || c.ig_sender_id || 'Instagram User'}</div>
                  {c.unread_count > 0 && <span className="text-[10px] bg-violet-600 text-white px-1.5 py-0.5 rounded-full">{c.unread_count}</span>}
                </div>
                <div className="text-xs text-slate-400 truncate mt-1">{c.last_message_preview || 'No messages yet'}</div>
                <div className="flex gap-1 mt-2 flex-wrap">
                  <Badge tone={modeTone(c.mode)}>{c.mode}</Badge>
                  {c.priority_level === 'VIP' && <Badge tone="purple">VIP</Badge>}
                  {c.status === 'pending' && <Badge tone="yellow">PENDING</Badge>}
                </div>
              </button>
            ))}
            {!conversations.length && <div className="p-4 text-sm text-slate-500">No conversations found.</div>}
          </div>
        </div>

        <div className="bg-panel border border-white/5 rounded-2xl overflow-hidden flex flex-col min-w-0 min-h-0">
          {!conversation ? (
            <div className="flex-1 flex items-center justify-center text-slate-500">Select a conversation</div>
          ) : (
            <>
              <div className="p-4 border-b border-white/5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold">{conversation.ig_username || conversation.ig_name || conversation.ig_sender_id}</h3>
                    <Badge tone={modeTone(conversation.mode)}>{conversation.mode}</Badge>
                    {conversation.priority_level === 'VIP' && <Badge tone="purple">VIP</Badge>}
                    {conversation.status === 'pending' && <Badge tone="yellow">PENDING</Badge>}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">IG ID: {conversation.ig_sender_id} · Last inbound: {formatTime(conversation.last_inbound_at)} · Last admin: {formatTime(conversation.last_admin_activity_at)}</div>
                  {conversation.last_error && <div className="text-xs text-amber-300 mt-2">Notice: {conversation.last_error}</div>}
                  {modeRow?.next_resume_at && conversation.mode === 'MANUAL_MODE' && !conversation.manual_takeover_permanent && <div className="text-xs text-blue-300 mt-1">Auto-resume scheduled: {formatTime(modeRow.next_resume_at)}</div>}
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button onClick={takeover} className="px-3 py-2 rounded-lg bg-amber-600/20 border border-amber-500/30 text-amber-200 text-sm">Manual Takeover</button>
                  <button onClick={resume} className="px-3 py-2 rounded-lg bg-emerald-600/20 border border-emerald-500/30 text-emerald-200 text-sm">Resume AI</button>
                  <button onClick={() => setMode('PAUSED')} className="px-3 py-2 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-200 text-sm">Pause</button>
                  <button onClick={() => setMode('DISABLED')} className="px-3 py-2 rounded-lg bg-red-600/20 border border-red-500/30 text-red-200 text-sm">Disable</button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-3 bg-[#0b1220]">
                {messages.map((m) => {
                  const isOut = m.direction === 'outbound';
                  const isInternal = m.direction === 'internal';
                  return (
                    <div key={m.id} className={`flex ${isOut ? 'justify-end' : isInternal ? 'justify-center' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 border ${isOut ? 'bg-violet-600/20 border-violet-500/20' : isInternal ? 'bg-amber-500/10 border-amber-500/20' : 'bg-white/5 border-white/10'}`}>
                        <div className="text-[11px] text-slate-400 mb-1 flex gap-2 flex-wrap">
                          <span>{isInternal ? 'ADMIN DRAFT (private)' : isOut ? (m.sender_type || 'outbound') : (m.sender_type || 'user')}</span>
                          <span>{m.generation_mode || ''}</span>
                          <span>{m.status}</span>
                        </div>
                        {isInternal ? (
                          <div className="text-sm text-amber-100 whitespace-pre-wrap">{m.ai_draft_input || m.content_text}</div>
                        ) : (
                          <div className="text-sm whitespace-pre-wrap">{m.content_text || '[No text content]'}</div>
                        )}
                        {m.meta_error && <div className="text-[11px] text-red-300 mt-2">Error: {m.meta_error}</div>}
                        <div className="text-[10px] text-slate-500 mt-2">{formatTime(m.created_at)}</div>
                      </div>
                    </div>
                  );
                })}
                {!messages.length && <div className="text-sm text-slate-500">No messages yet.</div>}
              </div>

              <div className="p-4 border-t border-white/5 space-y-3">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm text-slate-300">Mode:</span>
                    <button onClick={() => setComposeMode('AI_GENERATION')} className={`px-3 py-1.5 rounded-lg text-sm border ${composeMode==='AI_GENERATION' ? 'bg-violet-600/20 border-violet-500/40 text-violet-200' : 'bg-white/5 border-white/10 text-slate-300'}`}>AI Generation (default)</button>
                    <button onClick={() => setComposeMode('DIRECT')} className={`px-3 py-1.5 rounded-lg text-sm border ${composeMode==='DIRECT' ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-200' : 'bg-white/5 border-white/10 text-slate-300'}`}>Direct Message</button>
                    <label className="flex items-center gap-2 text-xs text-slate-400 ml-2"><input type="checkbox" checked={permTakeover} onChange={e=>setPermTakeover(e.target.checked)} /> Permanent manual takeover</label>
                  </div>
                  <div className="text-xs text-slate-400">
                    {composeMode === 'AI_GENERATION' ? 'Your text is a private instruction. AI rewrites and sends the final message.' : 'Your exact text will be sent to Instagram.'}
                  </div>
                </div>

                {(composeStatus || generatedPreview) && (
                  <div className="bg-base border border-white/10 rounded-xl p-3">
                    <div className="text-xs text-violet-300 mb-1">AI live status: {composeStatus || 'Idle'}</div>
                    {composeMode === 'AI_GENERATION' && (animatedPreview || generatedPreview) && (
                      <div>
                        <div className="text-xs text-slate-500 mb-1">AI-generated final message (preview / sent):</div>
                        <div className="text-sm whitespace-pre-wrap text-slate-100">{animatedPreview || generatedPreview}<span className="animate-pulse">{sending && composeStatus.includes('writing') ? '▋' : ''}</span></div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder={composeMode==='AI_GENERATION' ? "Type private instruction for AI (not sent to Instagram)..." : "Type exact message to send directly..."} className="flex-1 bg-base border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-violet-500 resize-y" />
                  <button disabled={sending || !draft.trim()} onClick={send} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-sm font-medium self-end">
                    {sending ? 'Working...' : (composeMode === 'AI_GENERATION' ? 'Generate & Send' : 'Send Direct')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </Section>
  );
}

function AIConfig({ setNotice, setError }) {
  const [settings, setSettings] = useState(null);
  const load = async () => { try { setSettings((await api('/api/settings/ai')).settings); } catch (e) { setError(e.message); } };
  useEffect(() => { load(); }, []);
  if (!settings) return <div className="text-slate-400">Loading...</div>;
  const save = async () => { try { const res = await api('/api/settings/ai', { method: 'PUT', body: { ...settings, temperature: Number(settings.temperature), max_tokens: Number(settings.max_tokens), auto_resume_minutes: Number(settings.auto_resume_minutes) } }); setSettings(res.settings); setNotice('AI settings saved'); } catch (e) { setError(e.message); } };
  return (
    <Section title="AI Configuration" right={<button onClick={save} className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm">Save Settings</button>}>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-panel border border-white/5 rounded-2xl p-5 space-y-4">
          <label className="flex items-center justify-between gap-4"><span>Global AI Enabled</span><input type="checkbox" checked={!!settings.global_ai_enabled} onChange={e=>setSettings({...settings, global_ai_enabled:e.target.checked})} /></label>
          <label className="flex items-center justify-between gap-4"><span>Emergency Stop</span><input type="checkbox" checked={!!settings.emergency_stop} onChange={e=>setSettings({...settings, emergency_stop:e.target.checked})} /></label>
          <label className="flex items-center justify-between gap-4"><span>Typing Indicator Enabled</span><input type="checkbox" checked={!!settings.typing_indicator_enabled} onChange={e=>setSettings({...settings, typing_indicator_enabled:e.target.checked})} /></label>
          <div>
            <label className="text-sm text-slate-300">Default Message Mode</label>
            <select value={settings.ai_generation_mode_default} onChange={e=>setSettings({...settings, ai_generation_mode_default:e.target.value})} className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2">
              <option value="AI_GENERATION">AI Generation (default)</option>
              <option value="DIRECT">Direct Message</option>
            </select>
          </div>
          <div>
            <label className="text-sm text-slate-300">Auto-resume minutes (15-20)</label>
            <input type="number" min="15" max="20" value={settings.auto_resume_minutes} onChange={e=>setSettings({...settings, auto_resume_minutes:e.target.value})} className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2" />
          </div>
        </div>
        <div className="bg-panel border border-white/5 rounded-2xl p-5 space-y-4">
          <div><label className="text-sm text-slate-300">OpenAI Model</label><input value={settings.model||''} onChange={e=>setSettings({...settings, model:e.target.value})} className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2" /></div>
          <div><label className="text-sm text-slate-300">Temperature</label><input type="number" step="0.1" min="0" max="2" value={settings.temperature} onChange={e=>setSettings({...settings, temperature:e.target.value})} className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2" /></div>
          <div><label className="text-sm text-slate-300">Max Tokens</label><input type="number" min="50" max="2000" value={settings.max_tokens} onChange={e=>setSettings({...settings, max_tokens:e.target.value})} className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2" /></div>
          <div><label className="text-sm text-slate-300">System Prompt Template (optional override note)</label><textarea value={settings.system_prompt_template||''} onChange={e=>setSettings({...settings, system_prompt_template:e.target.value})} rows={5} className="mt-1 w-full bg-base border border-white/10 rounded-xl px-3 py-2" /></div>
        </div>
      </div>
    </Section>
  );
}

function PersonalityPage({ setNotice, setError }) {
  const [settings, setSettings] = useState(null);
  const [text, setText] = useState('');
  const load = async () => { try { const s = (await api('/api/settings/ai')).settings; setSettings(s); setText(JSON.stringify(s.personality || {}, null, 2)); } catch (e) { setError(e.message); } };
  useEffect(() => { load(); }, []);
  const save = async () => {
    try {
      const personality = JSON.parse(text);
      const res = await api('/api/settings/ai', { method: 'PUT', body: { personality } });
      setSettings(res.settings); setText(JSON.stringify(res.settings.personality, null, 2)); setNotice('Personality saved');
    } catch (e) { setError(e.message); }
  };
  return (
    <Section title="AI Personality" right={<button onClick={save} className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm">Save Personality</button>}>
      <div className="bg-panel border border-white/5 rounded-2xl p-5">
        <p className="text-sm text-slate-400 mb-3">Edit the AI personality JSON. This controls tone, language behavior, and rules. Do not include secrets.</p>
        <textarea value={text} onChange={e=>setText(e.target.value)} rows={22} className="w-full bg-base border border-white/10 rounded-xl px-3 py-2 font-mono text-sm" />
      </div>
    </Section>
  );
}

function PriorityUsers({ setNotice, setError }) {
  const [users, setUsers] = useState([]);
  const [priorityUsers, setPriorityUsers] = useState([]);
  const [form, setForm] = useState({ ig_sender_id:'', username:'', vip_status:true, priority_level:'VIP', special_ai_instructions:'', internal_notes:'' });
  const load = async () => {
    try {
      const [u, p] = await Promise.all([api('/api/users'), api('/api/priority-users')]);
      setUsers(u.users || []); setPriorityUsers(p.priorityUsers || []);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);
  const save = async (e) => {
    e.preventDefault();
    try { await api('/api/priority-users', { method: 'POST', body: form }); setNotice('Priority user saved'); setForm({ ig_sender_id:'', username:'', vip_status:true, priority_level:'VIP', special_ai_instructions:'', internal_notes:'' }); load(); }
    catch (e2) { setError(e2.message); }
  };
  const remove = async (id) => { if (!confirm('Remove priority user?')) return; try { await api('/api/priority-users/' + id, { method: 'DELETE' }); setNotice('Priority user removed'); load(); } catch (e) { setError(e.message); } };
  return (
    <Section title="Priority / VIP Users">
      <div className="grid xl:grid-cols-[420px_1fr] gap-4">
        <form onSubmit={save} className="bg-panel border border-white/5 rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold">Add / Update Priority User</h3>
          <input placeholder="Instagram sender ID (PSID/IGSID)" value={form.ig_sender_id} onChange={e=>setForm({...form, ig_sender_id:e.target.value})} className="w-full bg-base border border-white/10 rounded-xl px-3 py-2 text-sm" />
          <input placeholder="Username (optional)" value={form.username} onChange={e=>setForm({...form, username:e.target.value})} className="w-full bg-base border border-white/10 rounded-xl px-3 py-2 text-sm" />
          <select value={form.priority_level} onChange={e=>setForm({...form, priority_level:e.target.value, vip_status:e.target.value==='VIP'})} className="w-full bg-base border border-white/10 rounded-xl px-3 py-2 text-sm">
            <option value="VIP">VIP</option><option value="HIGH">HIGH</option><option value="NORMAL">NORMAL</option>
          </select>
          <textarea placeholder="Special AI instructions (internal)" value={form.special_ai_instructions} onChange={e=>setForm({...form, special_ai_instructions:e.target.value})} rows={4} className="w-full bg-base border border-white/10 rounded-xl px-3 py-2 text-sm" />
          <textarea placeholder="Internal notes (never sent to user)" value={form.internal_notes} onChange={e=>setForm({...form, internal_notes:e.target.value})} rows={4} className="w-full bg-base border border-white/10 rounded-xl px-3 py-2 text-sm" />
          <button className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm">Save Priority User</button>
          <p className="text-xs text-slate-500">Priority is assigned by admin rules only. The system does not infer sensitive personal characteristics.</p>
        </form>
        <div className="bg-panel border border-white/5 rounded-2xl p-5 overflow-auto">
          <h3 className="font-semibold mb-3">Priority Users</h3>
          <div className="space-y-3">
            {priorityUsers.map(p => (
              <div key={p.id} className="border border-white/10 rounded-xl p-3 bg-white/[0.02]">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium">{p.username || p.name || p.ig_sender_id}</div>
                  <div className="flex gap-2 items-center"><Badge tone={p.priority_level==='VIP'?'purple':p.priority_level==='HIGH'?'yellow':'slate'}>{p.priority_level}</Badge><button onClick={()=>remove(p.id)} className="text-xs text-red-300">Remove</button></div>
                </div>
                <div className="text-xs text-slate-400 mt-1">IG ID: {p.ig_sender_id}</div>
                {p.special_ai_instructions && <div className="text-sm text-slate-300 mt-2"><span className="text-slate-500">AI instructions:</span> {p.special_ai_instructions}</div>}
                {p.internal_notes && <div className="text-sm text-slate-300 mt-1"><span className="text-slate-500">Notes:</span> {p.internal_notes}</div>}
              </div>
            ))}
            {!priorityUsers.length && <div className="text-sm text-slate-500">No priority users yet.</div>}
          </div>
          <h3 className="font-semibold mt-6 mb-3">Known Instagram Users</h3>
          <div className="space-y-2 max-h-72 overflow-auto">
            {users.map(u => (
              <div key={u.id} className="flex items-center justify-between gap-2 text-sm border-b border-white/5 pb-2">
                <div><div>{u.username || u.name || u.ig_sender_id}</div><div className="text-xs text-slate-500">{u.ig_sender_id}</div></div>
                <button className="text-xs text-violet-300" onClick={()=>setForm(f=>({...f, ig_sender_id:u.ig_sender_id, username:u.username||'', priority_level:u.priority_level||'VIP', vip_status:(u.priority_level||'VIP')==='VIP', special_ai_instructions:u.special_ai_instructions||'', internal_notes:u.internal_notes||''}))}>Use</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

function ManualControlPage({ setNotice, setError }) {
  const [settings, setSettings] = useState(null);
  const [conversations, setConversations] = useState([]);
  const load = async () => {
    try {
      const [sRes, cRes] = await Promise.all([api('/api/settings/ai'), api('/api/conversations')]);
      setSettings(sRes.settings); setConversations(cRes.conversations || []);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);
  const action = async (actionName) => { try { await api('/api/settings/ai/global', { method:'POST', body:{ action: actionName } }); setNotice('Applied: '+actionName); load(); } catch(e){ setError(e.message); } };
  return (
    <Section title="Manual Control & Global Controls">
      <div className="bg-panel border border-white/5 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h3 className="font-semibold">Global Controls</h3>
            <p className="text-sm text-slate-400 mt-1">Emergency Stop immediately prevents new automated message sends. Pending jobs recheck before sending.</p>
          </div>
          {settings && <Badge tone={settings.emergency_stop ? 'red' : settings.global_ai_enabled ? 'green' : 'yellow'}>{settings.emergency_stop ? 'EMERGENCY STOP' : settings.global_ai_enabled ? 'GLOBAL AI ON' : 'GLOBAL AI OFF'}</Badge>}
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          {['GLOBAL_AI_ON','GLOBAL_AI_OFF','EMERGENCY_STOP','RESUME_ALL','PAUSE_ALL'].map(a => (
            <button key={a} onClick={()=>action(a)} className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm hover:bg-white/10">{a}</button>
          ))}
        </div>
      </div>
      <div className="bg-panel border border-white/5 rounded-2xl p-5">
        <h3 className="font-semibold mb-3">Conversation Modes</h3>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-slate-400 text-left"><tr><th className="py-2 pr-3">User</th><th className="py-2 pr-3">Mode</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Last Admin</th><th className="py-2">Last Message</th></tr></thead>
            <tbody>
              {conversations.map(c => (
                <tr key={c.id} className="border-t border-white/5">
                  <td className="py-2 pr-3">{c.ig_username || c.ig_sender_id}</td>
                  <td className="py-2 pr-3"><Badge tone={c.mode==='AI_ACTIVE'?'green':c.mode==='MANUAL_MODE'?'yellow':'slate'}>{c.mode}</Badge></td>
                  <td className="py-2 pr-3">{c.status}</td>
                  <td className="py-2 pr-3 text-slate-400">{formatTime(c.last_admin_activity_at)}</td>
                  <td className="py-2 text-slate-400">{formatTime(c.last_message_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Section>
  );
}

function AnalyticsPage() {
  const [data, setData] = useState(null);
  useEffect(() => { api('/api/dashboard/overview').then(setData).catch(()=>{}); }, []);
  const m = data?.messages || {};
  const c = data?.conversations || {};
  return (
    <Section title="Analytics">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Inbound Messages" value={m.inbound} />
        <StatCard label="Outbound Messages" value={m.outbound} />
        <StatCard label="Failed Messages" value={m.failed} />
        <StatCard label="Messages (24h)" value={m.last_24h} />
        <StatCard label="Open Conversations" value={c.open} />
        <StatCard label="Pending Requests" value={c.pending} />
        <StatCard label="VIP Conversations" value={c.vip} />
        <StatCard label="Manual Conversations" value={c.manual} />
      </div>
      <div className="bg-panel border border-white/5 rounded-2xl p-5 text-sm text-slate-400">
        Analytics are based on stored conversation/message records. Extend this page with charts (e.g. Recharts) and time-series queries for production reporting.
      </div>
    </Section>
  );
}

function WebhooksPage() {
  const [events, setEvents] = useState([]);
  const load = async () => { try { setEvents((await api('/api/webhooks/events')).events || []); } catch {} };
  useEffect(() => { load(); }, []);
  return (
    <Section title="Webhook Events" right={<button onClick={load} className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm">Refresh</button>}>
      <div className="bg-panel border border-white/5 rounded-2xl p-5 overflow-auto">
        <table className="w-full text-sm">
          <thead className="text-slate-400 text-left"><tr><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Signature</th><th className="py-2 pr-3">Status</th><th className="py-2">Error / Key</th></tr></thead>
          <tbody>
            {events.map(e => (
              <tr key={e.id} className="border-t border-white/5 align-top">
                <td className="py-2 pr-3 whitespace-nowrap text-slate-400">{formatTime(e.received_at)}</td>
                <td className="py-2 pr-3">{e.event_type || e.source}</td>
                <td className="py-2 pr-3">{e.signature_valid ? <Badge tone="green">valid</Badge> : <Badge tone="red">invalid</Badge>}</td>
                <td className="py-2 pr-3"><Badge tone={e.processing_status==='processed'?'green':e.processing_status==='failed'?'red':'yellow'}>{e.processing_status}</Badge></td>
                <td className="py-2 text-xs text-slate-400">{e.error_message || e.external_event_key || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!events.length && <div className="text-sm text-slate-500 mt-3">No webhook events yet.</div>}
      </div>
    </Section>
  );
}

function ConnectionsPage({ setNotice, setError }) {
  const [status, setStatus] = useState(null);
  const load = async () => { try { setStatus(await api('/api/meta/status')); } catch (e) { setError(e.message); } };
  useEffect(() => { load(); }, []);
  const connect = async () => { try { const res = await api('/api/meta/oauth/start'); window.open(res.url, '_blank', 'width=900,height=700'); setNotice('Meta OAuth opened. Complete authorization, then refresh status.'); } catch (e) { setError(e.message); } };
  const disconnect = async () => { try { await api('/api/meta/disconnect', { method:'POST' }); setNotice('Disconnected'); load(); } catch (e) { setError(e.message); } };
  return (
    <Section title="API Connections" right={<button onClick={load} className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm">Refresh</button>}>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-panel border border-white/5 rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold">Meta / Instagram</h3>
          <div className="text-sm flex justify-between"><span className="text-slate-400">Configured</span><span>{status?.configured ? 'Yes' : 'No (set env vars)'}</span></div>
          <div className="text-sm flex justify-between"><span className="text-slate-400">Graph API</span><span>{status?.graphApiVersion || '-'}</span></div>
          <div className="text-sm flex justify-between"><span className="text-slate-400">Redirect URI</span><span className="text-xs text-slate-300">{status?.redirectUri || '-'}</span></div>
          <div className="text-sm"><span className="text-slate-400">Scopes:</span><div className="text-xs text-slate-300 mt-1 break-words">{(status?.scopes||[]).join(', ')}</div></div>
          <div className="flex gap-2 mt-2">
            <button onClick={connect} className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm">Connect Instagram Account</button>
            <button onClick={disconnect} className="px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-sm">Disconnect</button>
          </div>
          <p className="text-xs text-slate-500">OAuth requires Meta app config, valid redirect URI, and app permissions/review as needed.</p>
        </div>
        <div className="bg-panel border border-white/5 rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold">Connected Account</h3>
          {status?.connectedAccount ? (
            <>
              <div className="text-sm flex justify-between"><span className="text-slate-400">Username</span><span>{status.connectedAccount.username || '-'}</span></div>
              <div className="text-sm flex justify-between"><span className="text-slate-400">IG User ID</span><span>{status.connectedAccount.ig_user_id}</span></div>
              <div className="text-sm flex justify-between"><span className="text-slate-400">Active</span><span>{String(status.connectedAccount.is_active)}</span></div>
              <div className="text-sm flex justify-between"><span className="text-slate-400">Has token</span><span>{String(status.connectedAccount.has_token)}</span></div>
              <div className="text-sm flex justify-between"><span className="text-slate-400">Token expires</span><span>{formatTime(status.connectedAccount.token_expires_at)}</span></div>
            </>
          ) : <div className="text-sm text-slate-400">No Instagram account connected yet.</div>}
          <div className="pt-3 border-t border-white/5">
            <h4 className="font-medium">OpenAI</h4>
            <p className="text-sm text-slate-400 mt-1">Configured via backend env var <code>OPENAI_API_KEY</code>. The key is never exposed to the frontend.</p>
          </div>
        </div>
      </div>
    </Section>
  );
}

function LogsPage() {
  const [logs, setLogs] = useState([]);
  const load = async () => { try { setLogs((await api('/api/dashboard/activity-logs')).logs || []); } catch {} };
  useEffect(() => { load(); }, []);
  return (
    <Section title="Activity Logs" right={<button onClick={load} className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm">Refresh</button>}>
      <div className="bg-panel border border-white/5 rounded-2xl p-5 overflow-auto">
        <table className="w-full text-sm">
          <thead className="text-slate-400 text-left"><tr><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Actor</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Entity</th><th className="py-2">Details</th></tr></thead>
          <tbody>
            {logs.map(l => (
              <tr key={l.id} className="border-t border-white/5 align-top">
                <td className="py-2 pr-3 whitespace-nowrap text-slate-400">{formatTime(l.created_at)}</td>
                <td className="py-2 pr-3">{l.actor_type}</td>
                <td className="py-2 pr-3">{l.action}</td>
                <td className="py-2 pr-3 text-slate-400">{l.entity_type} {l.entity_id || ''}</td>
                <td className="py-2 text-xs text-slate-400 break-all">{JSON.stringify(l.details || {})}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!logs.length && <div className="text-sm text-slate-500 mt-3">No logs yet.</div>}
      </div>
    </Section>
  );
}

function AdminSettings({ admin }) {
  return (
    <Section title="Admin Settings">
      <div className="bg-panel border border-white/5 rounded-2xl p-5 space-y-3 max-w-2xl">
        <h3 className="font-semibold">Current Admin</h3>
        <div className="text-sm flex justify-between"><span className="text-slate-400">Name</span><span>{admin.name}</span></div>
        <div className="text-sm flex justify-between"><span className="text-slate-400">Email</span><span>{admin.email}</span></div>
        <div className="text-sm flex justify-between"><span className="text-slate-400">Role</span><span>{admin.role}</span></div>
        <div className="pt-3 border-t border-white/5 text-sm text-slate-400">
          <p>Security notes:</p>
          <ul className="list-disc pl-5 mt-2 space-y-1">
            <li>Change the default admin password and JWT/keys in <code>.env</code> before deployment.</li>
            <li>Use HTTPS in production so auth/CSRF cookies are secure.</li>
            <li>Meta and OpenAI credentials are backend-only environment variables.</li>
            <li>Webhook signature verification is enabled for Meta POST events.</li>
          </ul>
        </div>
      </div>
    </Section>
  );
}

