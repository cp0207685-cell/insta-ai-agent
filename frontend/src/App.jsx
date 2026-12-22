import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './services/api';
import { socket } from './services/socket';
import SnowParticles from './components/SnowParticles';
import AIProvidersPage from './components/AIProvidersPage';
import { Badge, Section, StatCard, formatTime } from './components/ui';

const NAV = [
  ['overview', 'Dashboard Overview'],
  ['chats', 'Live Instagram Chats'],
  ['ai-providers', 'AI API Keys & Failover'],
  ['ai-config', 'AI Settings & Personality'],
  ['priority', 'Priority Users'],
  ['connections', 'Instagram & Meta Setup'],
  ['webhooks', 'Webhook Events'],
  ['logs', 'Activity Logs'],
  ['settings', 'Admin Settings'],
];

export default function App() {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('overview');
  const [chatFilter, setChatFilter] = useState('all');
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
    if (!admin) return undefined;
    const onAlert = (p) => {
      if (p?.message) setNotice(p.message);
    };
    const onSwitched = (p) => {
      if (p?.toLabel) {
        setNotice(`AI auto-switched from ${p.fromLabel} (${p.fromProvider}) to ${p.toLabel} (${p.toProvider})`);
      }
    };
    socket.on('dashboard:alert', onAlert);
    socket.on('ai:provider_switched', onSwitched);
    return () => {
      socket.off('dashboard:alert', onAlert);
      socket.off('ai:provider_switched', onSwitched);
    };
  }, [admin]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const navigate = (nextPage, opts = {}) => {
    setError('');
    if (opts.chatFilter) setChatFilter(opts.chatFilter);
    setPage(nextPage);
  };

  return (
    <div className="relative min-h-screen bg-black text-zinc-100">
      <SnowParticles />

      {loading ? (
        <div className="relative z-10 min-h-screen flex items-center justify-center text-zinc-400">
          Loading AIVA Control Center...
        </div>
      ) : !admin ? (
        <Login
          onLogin={(a) => {
            setAdmin(a);
            socket.connect();
          }}
        />
      ) : (
        <div className="relative z-10 min-h-screen flex">
          <aside className="w-72 bg-[#040406]/95 border-r border-white/10 p-4 hidden lg:flex flex-col">
            <div className="px-2 py-3 mb-4">
              <div className="text-[11px] uppercase tracking-[0.28em] text-violet-300/90">AIVA Control Center</div>
              <div className="text-lg font-semibold text-white mt-2">Instagram AI Agent</div>
              <div className="text-xs text-zinc-500 mt-1">Multi-Provider Failover • Meta API</div>
            </div>
            <nav className="space-y-1 flex-1 overflow-auto pr-1">
              {NAV.map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => navigate(key)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition ${
                    page === key
                      ? 'bg-white/10 text-white border border-white/20 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <div className="mt-4 p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <div className="text-sm font-medium text-white">{admin.name}</div>
              <div className="text-xs text-zinc-400 truncate">{admin.email}</div>
              <button
                className="mt-3 text-xs text-red-300 hover:text-red-200"
                onClick={async () => {
                  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
                  socket.disconnect();
                  setAdmin(null);
                }}
              >
                Logout
              </button>
            </div>
          </aside>

          <main className="flex-1 min-w-0">
            <header className="sticky top-0 z-20 bg-black/95 border-b border-white/10 px-4 md:px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="lg:hidden text-xs uppercase tracking-[0.2em] text-violet-300 mb-1">AIVA Control Center</div>
                <h1 className="text-lg md:text-2xl font-semibold text-white">{NAV.find((n) => n[0] === page)?.[1]}</h1>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <MobileNav page={page} setPage={navigate} />
                <button
                  onClick={() => navigate('ai-providers')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200"
                >
                  Manage AI Keys
                </button>
                <button
                  onClick={async () => {
                    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
                    socket.disconnect();
                    setAdmin(null);
                  }}
                  className="lg:hidden px-2.5 py-1.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300"
                >
                  Logout
                </button>
                <span className="hidden md:inline text-xs text-zinc-500">{admin.email}</span>
              </div>
            </header>

            <div className="p-4 md:p-6 space-y-4">
              {error && (
                <div className="bg-red-500/10 border border-red-500/30 text-red-200 px-4 py-3 rounded-xl flex items-center justify-between gap-4 text-sm">
                  <span>{error}</span>
                  <button onClick={() => setError('')} className="text-xs text-red-300 hover:text-white shrink-0">Dismiss</button>
                </div>
              )}
              {notice && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 px-4 py-3 rounded-xl flex items-center justify-between gap-4 text-sm">
                  <span>{notice}</span>
                  <button onClick={() => setNotice('')} className="text-xs text-emerald-300 hover:text-white shrink-0">Dismiss</button>
                </div>
              )}

              {page === 'overview' && <Overview setNotice={setNotice} setError={setError} navigate={navigate} />}
              {page === 'chats' && <ChatsPage setNotice={setNotice} setError={setError} initialFilter={chatFilter} />}
              {page === 'ai-providers' && <AIProvidersPage setNotice={setNotice} setError={setError} />}
              {page === 'ai-config' && <AIConfigPage setNotice={setNotice} setError={setError} />}
              {page === 'priority' && <PriorityUsers setNotice={setNotice} setError={setError} />}
              {page === 'connections' && <ConnectionsPage setNotice={setNotice} setError={setError} />}
              {page === 'webhooks' && <WebhooksPage setError={setError} />}
              {page === 'logs' && <LogsPage />}
              {page === 'settings' && <AdminSettings admin={admin} setNotice={setNotice} setError={setError} />}
            </div>
          </main>
        </div>
      )}
    </div>
  );
}

function MobileNav({ page, setPage }) {
  return (
    <select
      value={page}
      onChange={(e) => setPage(e.target.value)}
      className="lg:hidden bg-black border border-white/15 rounded-xl px-2.5 py-2 text-sm text-white"
    >
      {NAV.map(([key, label]) => (
        <option key={key} value={key}>{label}</option>
      ))}
    </select>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  return (
    <div className="relative z-10 min-h-screen flex items-center justify-center p-6 bg-[radial-gradient(circle_at_top,rgba(139,92,246,0.16),transparent_48%),#000000]">
      <div className="w-full max-w-md bg-[#09090d]/95 border border-white/15 rounded-3xl p-8 shadow-glow">
        <div className="text-[11px] uppercase tracking-[0.28em] text-violet-300">AIVA Control Center</div>
        <h1 className="text-2xl font-semibold text-white mt-3">Admin Sign In</h1>
        <p className="text-zinc-400 text-sm mt-2">
          Sign in to configure multi-provider AI keys, Instagram webhooks, and live conversations.
        </p>
        {err && (
          <div className="mt-4 bg-red-500/10 border border-red-500/30 text-red-200 px-3 py-2 rounded-xl text-sm">
            {err}
          </div>
        )}
        <form
          className="mt-6 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            setLoading(true);
            try {
              const res = await api('/api/auth/login', {
                method: 'POST',
                body: { email: email.trim(), password },
              });
              onLogin(res.admin);
            } catch (e2) {
              setErr(e2.message);
            } finally {
              setLoading(false);
            }
          }}
        >
          <div>
            <label className="text-xs text-zinc-400">Email</label>
            <input
              type="email"
              required
              placeholder="admin@local.test"
              className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-white/45"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400">Password</label>
            <input
              type="password"
              required
              placeholder="Enter admin password"
              className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-white/45"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button
            disabled={loading}
            className="w-full bg-white text-black hover:bg-zinc-200 disabled:opacity-60 rounded-xl px-4 py-2.5 text-sm font-semibold transition"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        <p className="text-xs text-zinc-500 mt-4">
          First-boot default admin email: <code>admin@local.test</code>
        </p>
      </div>
    </div>
  );
}

function Overview({ setNotice, setError, navigate }) {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);

  const load = async () => {
    try {
      const [o, sres] = await Promise.all([api('/api/dashboard/overview'), api('/api/settings/ai')]);
      setData(o);
      setSettings(sres.settings);
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    load();
    const onUpd = () => load();
    socket.on('settings:updated', onUpd);
    socket.on('conversation:updated', onUpd);
    socket.on('message:new', onUpd);
    socket.on('ai:providers_updated', onUpd);
    return () => {
      socket.off('settings:updated', onUpd);
      socket.off('conversation:updated', onUpd);
      socket.off('message:new', onUpd);
      socket.off('ai:providers_updated', onUpd);
    };
  }, []);

  const g = async (action) => {
    try {
      await api('/api/settings/ai/global', { method: 'POST', body: { action } });
      setNotice(`Global action applied: ${action}`);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const c = data?.conversations || {};
  const m = data?.messages || {};
  const p = data?.aiProviders || {};
  const deliveryRate = m.outbound > 0 ? Math.max(0, Math.round(((m.outbound - (m.failed || 0)) / m.outbound) * 100)) : 100;

  return (
    <Section
      title="Overview & Live Analytics"
      subtitle="Real-time Instagram bot telemetry, AI failover readiness, and global overrides."
      right={<button onClick={load} className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm">Refresh</button>}
    >
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Chats" value={c.total} sub={`${c.open ?? 0} open · ${c.vip ?? 0} VIP`} onClick={() => navigate('chats', { chatFilter: 'all' })} />
        <StatCard label="AI Active" value={c.ai_active} sub="Auto-replying" onClick={() => navigate('chats', { chatFilter: 'AI_ACTIVE' })} />
        <StatCard label="Manual Mode" value={c.manual} sub="Admin takeover" onClick={() => navigate('chats', { chatFilter: 'MANUAL_MODE' })} />
        <StatCard label="Pending Requests" value={data?.pendingRequests} sub="Needs review" onClick={() => navigate('chats', { chatFilter: 'pending' })} />
        <StatCard label="Messages (24h)" value={m.last_24h} sub={`${m.inbound ?? 0} in / ${m.outbound ?? 0} out`} />
        <StatCard label="Delivery Health" value={`${deliveryRate}%`} sub={`${m.failed ?? 0} failed sends`} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-white">Global AI Controls</h3>
            {settings && (
              <Badge tone={settings.emergency_stop ? 'red' : settings.global_ai_enabled ? 'green' : 'yellow'}>
                {settings.emergency_stop ? 'EMERGENCY STOP' : settings.global_ai_enabled ? 'GLOBAL AI ON' : 'GLOBAL AI OFF'}
              </Badge>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-2">Emergency Stop immediately blocks automated sends across all conversations.</p>
          <div className="flex flex-wrap gap-2 mt-4">
            <button onClick={() => g('GLOBAL_AI_ON')} className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs font-medium">GLOBAL AI ON</button>
            <button onClick={() => g('GLOBAL_AI_OFF')} className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-medium">GLOBAL AI OFF</button>
            <button onClick={() => g('EMERGENCY_STOP')} className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-200 text-xs font-medium">EMERGENCY STOP</button>
            <button onClick={() => g('RESUME_ALL')} className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-200 text-xs font-medium">RESUME ALL</button>
            <button onClick={() => g('PAUSE_ALL')} className="px-3 py-1.5 rounded-lg bg-zinc-700/40 border border-white/15 text-zinc-200 text-xs font-medium">PAUSE ALL</button>
          </div>
        </div>

        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-white">AI Provider Failover</h3>
              <Badge tone={(p.healthy > 0 || p.envFallbackConfigured) ? 'green' : 'red'}>
                {(p.healthy > 0 || p.envFallbackConfigured) ? 'READY' : 'NO API KEY'}
              </Badge>
            </div>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-zinc-400">Saved Vault Keys</span><span>{p.total ?? 0} ({p.healthy ?? 0} healthy)</span></div>
              <div className="flex justify-between"><span className="text-zinc-400">Cooling Down</span><span>{p.cooldown ?? 0}</span></div>
              <div className="flex justify-between"><span className="text-zinc-400">Primary Provider</span><span className="truncate max-w-[170px]">{p.activePrimary ? `${p.activePrimary.label} (${p.activePrimary.provider_name})` : (p.envFallbackConfigured ? 'Env Fallback' : 'Not set')}</span></div>
            </div>
          </div>
          <button
            onClick={() => navigate('ai-providers')}
            className="mt-4 w-full py-2 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-semibold transition"
          >
            Add / Manage AI API Keys
          </button>
        </div>

        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5">
          <h3 className="font-semibold text-white">Queue & Engine</h3>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-zinc-400">Queue pending</span><span>{data?.jobs?.pending ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-400">Queue processing</span><span>{data?.jobs?.processing ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-400">Queue failed</span><span>{data?.jobs?.failed ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-400">Default mode</span><span>{settings?.ai_generation_mode_default ?? '-'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-400">Auto-resume</span><span>{settings?.auto_resume_minutes ?? '-'} min</span></div>
          </div>
        </div>
      </div>

      <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5">
        <h3 className="font-semibold text-white mb-3">Recent Activity</h3>
        <div className="space-y-2 max-h-80 overflow-auto">
          {(data?.recentActivity || []).map((a) => (
            <div key={a.id} className="flex items-start justify-between gap-4 text-sm border-b border-white/5 pb-2">
              <div>
                <div className="text-zinc-200"><span className="text-violet-300">{a.actor_type}</span> · {a.action}</div>
                <div className="text-xs text-zinc-500 mt-0.5">{a.entity_type || '-'} {a.entity_id || ''}</div>
              </div>
              <div className="text-xs text-zinc-500 whitespace-nowrap">{formatTime(a.created_at)}</div>
            </div>
          ))}
          {!data?.recentActivity?.length && <div className="text-sm text-zinc-500">No activity yet.</div>}
        </div>
      </div>
    </Section>
  );
}

const CHAT_FILTERS = [
  ['all', 'All'],
  ['pending', 'Pending'],
  ['AI_ACTIVE', 'AI Active'],
  ['MANUAL_MODE', 'Manual'],
  ['PAUSED', 'Paused'],
];

function ChatsPage({ setNotice, setError, initialFilter = 'all' }) {
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [modeRow, setModeRow] = useState(null);
  const [draft, setDraft] = useState('');
  const [composeMode, setComposeMode] = useState('AI_GENERATION');
  const [sending, setSending] = useState(false);
  const [composeStatus, setComposeStatus] = useState('');
  const [generatedPreview, setGeneratedPreview] = useState('');
  const [animatedPreview, setAnimatedPreview] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(initialFilter);
  const [permTakeover, setPermTakeover] = useState(false);
  const animRef = useRef(null);
  const prevRoomRef = useRef(null);
  const refreshTimerRef = useRef(null);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const loadConversations = async () => {
    try {
      const res = await api('/api/conversations?limit=150');
      setConversations(res.conversations || []);
    } catch (e) {
      setError(e.message);
    }
  };

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (filter === 'pending' && c.status !== 'pending') return false;
      if (['AI_ACTIVE', 'MANUAL_MODE', 'PAUSED'].includes(filter) && c.mode !== filter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (c.ig_username || '').toLowerCase().includes(q) ||
        (c.ig_name || '').toLowerCase().includes(q) ||
        (c.ig_sender_id || '').includes(search) ||
        (c.last_message_preview || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, filter, search]);

  useEffect(() => {
    if (!selectedId && filteredConversations[0]) {
      setSelectedId(filteredConversations[0].id);
    }
  }, [filteredConversations, selectedId]);

  const loadConversation = async (id, { markRead = true } = {}) => {
    if (!id) return;
    try {
      const [c, m] = await Promise.all([
        api(`/api/conversations/${id}`),
        api(`/api/conversations/${id}/messages`),
      ]);
      setConversation(c.conversation);
      setModeRow(c.mode);
      setMessages(m.messages || []);
      if (markRead) await api(`/api/conversations/${id}/read`, { method: 'POST' }).catch(() => {});
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    if (prevRoomRef.current && prevRoomRef.current !== selectedId) {
      socket.emit('conversation:leave', prevRoomRef.current);
    }
    if (selectedId) {
      socket.emit('conversation:join', selectedId);
      prevRoomRef.current = selectedId;
      loadConversation(selectedId);
    }
  }, [selectedId]);

  const animateText = (text) => {
    if (animRef.current) clearInterval(animRef.current);
    setAnimatedPreview('');
    let i = 0;
    animRef.current = setInterval(() => {
      i += 2;
      setAnimatedPreview(text.slice(0, i));
      if (i >= text.length) {
        clearInterval(animRef.current);
        animRef.current = null;
      }
    }, 18);
  };

  useEffect(() => () => {
    if (animRef.current) clearInterval(animRef.current);
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    if (prevRoomRef.current) socket.emit('conversation:leave', prevRoomRef.current);
  }, []);

  useEffect(() => {
    const scheduleRefresh = (convId) => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        loadConversations();
        if (convId && convId === selectedId) loadConversation(selectedId, { markRead: false });
      }, 200);
    };
    const onNew = (p) => {
      if (p.conversationId === selectedId && p.message) {
        setMessages((prev) => [...prev.filter((m) => m.id !== p.message.id), p.message]);
      }
      scheduleRefresh(p.conversationId);
    };
    const onUpd = (p) => scheduleRefresh(p.conversationId);
    const onStatus = (p) => {
      if (p.conversationId !== selectedId) return;
      setComposeStatus(p.message || p.state || '');
      if (p.state === 'error') setSending(false);
      if (p.state === 'sent') {
        setSending(false);
        setDraft('');
      }
    };
    const onGenerated = (p) => {
      if (p.conversationId !== selectedId) return;
      setGeneratedPreview(p.text || '');
      setComposeStatus(p.message || 'AI generated message. Sending...');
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

  const send = async () => {
    if (!draft.trim() || !selectedId) return;
    setSending(true);
    setError('');
    setComposeStatus(composeMode === 'AI_GENERATION' ? 'AI is writing...' : 'Sending direct message...');
    setGeneratedPreview('');
    setAnimatedPreview('');
    try {
      if (composeMode === 'AI_GENERATION') {
        const res = await api(`/api/conversations/${selectedId}/compose`, {
          method: 'POST',
          body: { draftText: draft, permanent: permTakeover },
        });
        setGeneratedPreview(res.generatedText || '');
        setAnimatedPreview(res.generatedText || '');
        setComposeStatus(`Sent via ${res.provider || 'AI'} (${res.model || ''})`);
      } else {
        await api(`/api/conversations/${selectedId}/manual-send`, {
          method: 'POST',
          body: { text: draft, permanent: permTakeover },
        });
        setComposeStatus('Direct message sent to Instagram.');
      }
      setDraft('');
      await Promise.all([loadConversation(selectedId), loadConversations()]);
    } catch (e) {
      setError(e.message);
      setComposeStatus(`Failed: ${e.message}`);
    } finally {
      setSending(false);
    }
  };

  const setMode = async (mode) => {
    if (!selectedId) return;
    try {
      await api(`/api/conversations/${selectedId}/mode`, {
        method: 'POST',
        body: { mode, autoResumeEnabled: mode !== 'MANUAL_MODE' ? true : undefined, manualTakeoverPermanent: false },
      });
      setNotice(`Conversation mode updated: ${mode}`);
      loadConversation(selectedId);
      loadConversations();
    } catch (e) {
      setError(e.message);
    }
  };

  const resume = async () => {
    if (!selectedId) return;
    try {
      await api(`/api/conversations/${selectedId}/resume-ai`, { method: 'POST' });
      setNotice('AI resumed for conversation');
      loadConversation(selectedId);
      loadConversations();
    } catch (e) {
      setError(e.message);
    }
  };

  const takeover = async () => {
    if (!selectedId) return;
    try {
      await api(`/api/conversations/${selectedId}/takeover`, { method: 'POST', body: { permanent: permTakeover } });
      setNotice('Manual takeover active');
      loadConversation(selectedId);
      loadConversations();
    } catch (e) {
      setError(e.message);
    }
  };

  const syncInboxNow = async () => {
    setError('');
    try {
      const res = await api('/api/meta/sync-inbox', { method: 'POST' });
      setNotice(`Synced ${res.threadsChecked ?? 0} thread(s), ${res.newInbound ?? 0} new DM(s), ${res.enqueued ?? 0} AI reply queued`);
      loadConversations();
      if (selectedId) loadConversation(selectedId, { markRead: false });
    } catch (e) {
      setError(`Instagram sync failed: ${e.message}`);
    }
  };

  const modeTone = (m) => (m === 'AI_ACTIVE' ? 'green' : m === 'MANUAL_MODE' ? 'yellow' : m === 'PAUSED' ? 'blue' : 'red');

  return (
    <Section
      title="Live Instagram Chats"
      subtitle="Monitor live DM threads, switch between AI auto-replies and manual takeover, or draft instructions for AI."
      right={
        <div className="flex items-center gap-2">
          <button
            onClick={syncInboxNow}
            className="px-3 py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-violet-200 text-sm"
          >
            Sync IG DMs Now
          </button>
          <button
            onClick={() => {
              loadConversations();
              if (selectedId) loadConversation(selectedId);
            }}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm"
          >
            Refresh
          </button>
        </div>
      }
    >
      <div className="grid xl:grid-cols-[360px_1fr] gap-4 h-[calc(100vh-195px)] min-h-[540px]">
        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl overflow-hidden flex flex-col min-h-0">
          <div className="p-3 border-b border-white/10 space-y-2.5">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search username, ID, message..."
              className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-white/40"
            />
            <div className="flex flex-wrap gap-1">
              {CHAT_FILTERS.map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition ${
                    filter === key
                      ? 'bg-white text-black border-white font-medium'
                      : 'bg-black/70 text-zinc-400 border-white/10 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-y-auto flex-1 min-h-0">
            {filteredConversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`w-full text-left p-3 border-b border-white/5 hover:bg-white/[0.04] transition ${
                  selectedId === c.id ? 'bg-white/[0.08]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium text-sm text-white truncate">
                    {c.ig_username || c.ig_name || c.ig_sender_id || 'Instagram User'}
                  </div>
                  {c.unread_count > 0 && (
                    <span className="text-[10px] bg-violet-600 text-white px-1.5 py-0.5 rounded-full">{c.unread_count}</span>
                  )}
                </div>
                <div className="text-xs text-zinc-400 truncate mt-1">{c.last_message_preview || 'No messages yet'}</div>
                <div className="flex gap-1 mt-2 flex-wrap">
                  <Badge tone={modeTone(c.mode)}>{c.mode}</Badge>
                  {c.priority_level === 'VIP' && <Badge tone="purple">VIP</Badge>}
                  {c.status === 'pending' && <Badge tone="yellow">PENDING</Badge>}
                </div>
              </button>
            ))}
            {!filteredConversations.length && (
              <div className="p-6 text-sm text-zinc-500 text-center">No conversations match this filter.</div>
            )}
          </div>
        </div>

        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl overflow-hidden flex flex-col min-w-0 min-h-0">
          {!conversation ? (
            <div className="flex-1 flex items-center justify-center text-zinc-500 text-sm">
              Select a conversation from the left panel
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-white/10 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-white">{conversation.ig_username || conversation.ig_name || conversation.ig_sender_id}</h3>
                    <Badge tone={modeTone(conversation.mode)}>{conversation.mode}</Badge>
                    {conversation.priority_level === 'VIP' && <Badge tone="purple">VIP</Badge>}
                    {conversation.status === 'pending' && <Badge tone="yellow">PENDING</Badge>}
                  </div>
                  <div className="text-xs text-zinc-400 mt-1">
                    IG ID: {conversation.ig_sender_id} · Last inbound: {formatTime(conversation.last_inbound_at)}
                  </div>
                  {conversation.last_error && <div className="text-xs text-amber-300 mt-1.5">Notice: {conversation.last_error}</div>}
                  {modeRow?.next_resume_at && conversation.mode === 'MANUAL_MODE' && !conversation.manual_takeover_permanent && (
                    <div className="text-xs text-sky-300 mt-1">Auto-resume scheduled: {formatTime(modeRow.next_resume_at)}</div>
                  )}
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button onClick={takeover} className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-medium">Manual Takeover</button>
                  <button onClick={resume} className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs font-medium">Resume AI</button>
                  <button onClick={() => setMode('PAUSED')} className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-200 text-xs font-medium">Pause</button>
                  <button onClick={() => setMode('DISABLED')} className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-200 text-xs font-medium">Disable</button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-3 bg-black/75">
                {messages.map((m) => {
                  const isOut = m.direction === 'outbound';
                  const isInternal = m.direction === 'internal';
                  return (
                    <div key={m.id} className={`flex ${isOut ? 'justify-end' : isInternal ? 'justify-center' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 border ${
                          isOut
                            ? 'bg-violet-600/20 border-violet-500/30'
                            : isInternal
                              ? 'bg-amber-500/10 border-amber-500/25'
                              : 'bg-zinc-900/90 border-white/10'
                        }`}
                      >
                        <div className="text-[11px] text-zinc-400 mb-1 flex gap-2 flex-wrap">
                          <span>{isInternal ? 'ADMIN DRAFT (private)' : isOut ? (m.sender_type || 'outbound') : (m.sender_type || 'user')}</span>
                          {m.generation_mode && <span>· {m.generation_mode}</span>}
                          <span>· {m.status}</span>
                        </div>
                        {isInternal ? (
                          <div className="text-sm text-amber-100 whitespace-pre-wrap">{m.ai_draft_input || m.content_text}</div>
                        ) : (
                          <div className="text-sm text-zinc-100 whitespace-pre-wrap">{m.content_text || '[No text content]'}</div>
                        )}
                        {m.meta_error && <div className="text-[11px] text-red-300 mt-2">Error: {m.meta_error}</div>}
                        <div className="text-[10px] text-zinc-500 mt-2">{formatTime(m.created_at)}</div>
                      </div>
                    </div>
                  );
                })}
                {!messages.length && <div className="text-sm text-zinc-500">No messages yet.</div>}
              </div>

              <div className="p-4 border-t border-white/10 space-y-3 bg-[#07070a]">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-zinc-400">Mode:</span>
                    <button
                      onClick={() => setComposeMode('AI_GENERATION')}
                      className={`px-3 py-1.5 rounded-lg text-xs border ${
                        composeMode === 'AI_GENERATION'
                          ? 'bg-violet-600/25 border-violet-400/50 text-violet-200'
                          : 'bg-black border-white/10 text-zinc-400'
                      }`}
                    >
                      AI Generation
                    </button>
                    <button
                      onClick={() => setComposeMode('DIRECT')}
                      className={`px-3 py-1.5 rounded-lg text-xs border ${
                        composeMode === 'DIRECT'
                          ? 'bg-emerald-600/25 border-emerald-400/50 text-emerald-200'
                          : 'bg-black border-white/10 text-zinc-400'
                      }`}
                    >
                      Direct Message
                    </button>
                    <label className="flex items-center gap-2 text-xs text-zinc-400 ml-2">
                      <input type="checkbox" checked={permTakeover} onChange={(e) => setPermTakeover(e.target.checked)} />
                      Permanent takeover
                    </label>
                  </div>
                  <div className="text-xs text-zinc-500">
                    {composeMode === 'AI_GENERATION'
                      ? 'Private instruction → AI writes & sends final message.'
                      : 'Sends your exact message text to Instagram.'}
                  </div>
                </div>

                {(composeStatus || generatedPreview) && (
                  <div className="bg-black border border-white/10 rounded-xl p-3">
                    <div className="text-xs text-violet-300">Status: {composeStatus || 'Idle'}</div>
                    {composeMode === 'AI_GENERATION' && (animatedPreview || generatedPreview) && (
                      <div className="mt-2">
                        <div className="text-[11px] text-zinc-500 mb-1">Generated message:</div>
                        <div className="text-sm whitespace-pre-wrap text-zinc-100">
                          {animatedPreview || generatedPreview}
                          <span className="animate-pulse">{sending && composeStatus.includes('writing') ? '▋' : ''}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={3}
                    placeholder={
                      composeMode === 'AI_GENERATION'
                        ? 'Type private instruction for AI (never sent directly)...'
                        : 'Type exact message to send directly...'
                    }
                    className="flex-1 bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-white/40 resize-y"
                  />
                  <button
                    disabled={sending || !draft.trim()}
                    onClick={send}
                    className="px-4 py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 text-sm font-semibold self-end"
                  >
                    {sending ? 'Working...' : composeMode === 'AI_GENERATION' ? 'Generate & Send' : 'Send Direct'}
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

function AIConfigPage({ setNotice, setError }) {
  const [settings, setSettings] = useState(null);
  const [rawJsonMode, setRawJsonMode] = useState(false);
  const [personalityJson, setPersonalityJson] = useState('');

  const load = async () => {
    try {
      const s = (await api('/api/settings/ai')).settings;
      setSettings(s);
      setPersonalityJson(JSON.stringify(s.personality || {}, null, 2));
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => { load(); }, []);

  if (!settings) return <div className="text-zinc-400">Loading AI configuration...</div>;

  const p = settings.personality || {};
  const rulesText = Array.isArray(p.rules) ? p.rules.join('\n') : '';

  const updatePersonalityField = (key, value) => {
    const nextP = { ...p, [key]: value };
    setSettings({ ...settings, personality: nextP });
    setPersonalityJson(JSON.stringify(nextP, null, 2));
  };

  const save = async () => {
    try {
      const nextPersonality = rawJsonMode ? JSON.parse(personalityJson) : settings.personality;
      const res = await api('/api/settings/ai', {
        method: 'PUT',
        body: {
          ...settings,
          personality: nextPersonality,
          temperature: Number(settings.temperature),
          max_tokens: Number(settings.max_tokens),
          auto_resume_minutes: Number(settings.auto_resume_minutes),
        },
      });
      setSettings(res.settings);
      setPersonalityJson(JSON.stringify(res.settings.personality || {}, null, 2));
      setNotice('AI settings and personality saved');
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Section
      title="AI Settings & Personality"
      subtitle="Configure reply behavior, temperature, auto-resume timer, and AIVA assistant persona."
      right={
        <button onClick={save} className="px-4 py-2 rounded-xl bg-white text-black hover:bg-zinc-200 text-sm font-semibold">
          Save All Settings
        </button>
      }
    >
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-4">
          <h3 className="font-semibold text-white">Behavior & Controls</h3>
          <label className="flex items-center justify-between gap-4 text-sm"><span>Global AI Enabled</span><input type="checkbox" checked={!!settings.global_ai_enabled} onChange={(e) => setSettings({ ...settings, global_ai_enabled: e.target.checked })} /></label>
          <label className="flex items-center justify-between gap-4 text-sm"><span>Emergency Stop</span><input type="checkbox" checked={!!settings.emergency_stop} onChange={(e) => setSettings({ ...settings, emergency_stop: e.target.checked })} /></label>
          <label className="flex items-center justify-between gap-4 text-sm"><span>Typing Indicator Enabled</span><input type="checkbox" checked={!!settings.typing_indicator_enabled} onChange={(e) => setSettings({ ...settings, typing_indicator_enabled: e.target.checked })} /></label>
          <div>
            <label className="text-xs text-zinc-400">Default Compose Mode</label>
            <select value={settings.ai_generation_mode_default} onChange={(e) => setSettings({ ...settings, ai_generation_mode_default: e.target.value })} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white">
              <option value="AI_GENERATION">AI Generation (default)</option>
              <option value="DIRECT">Direct Message</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-zinc-400">Auto-resume (15-20m)</label>
              <input type="number" min="15" max="20" value={settings.auto_resume_minutes} onChange={(e) => setSettings({ ...settings, auto_resume_minutes: e.target.value })} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Temperature</label>
              <input type="number" step="0.1" min="0" max="2" value={settings.temperature} onChange={(e) => setSettings({ ...settings, temperature: e.target.value })} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Max Tokens</label>
              <input type="number" min="50" max="2000" value={settings.max_tokens} onChange={(e) => setSettings({ ...settings, max_tokens: e.target.value })} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
            </div>
          </div>
          <div>
            <label className="text-xs text-zinc-400">Fallback Model Name (used for server env key; vault keys use their own model)</label>
            <input value={settings.model || ''} onChange={(e) => setSettings({ ...settings, model: e.target.value })} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
          </div>
          <div>
            <label className="text-xs text-zinc-400">Custom System Instructions (optional)</label>
            <textarea value={settings.system_prompt_template || ''} onChange={(e) => setSettings({ ...settings, system_prompt_template: e.target.value })} rows={4} placeholder="Add business info, pricing, FAQ, or custom instructions..." className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600" />
          </div>
        </div>

        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-white">AI Personality</h3>
            <button
              type="button"
              onClick={() => setRawJsonMode((m) => !m)}
              className="text-xs px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-zinc-300 hover:text-white"
            >
              {rawJsonMode ? 'Visual Editor' : 'JSON Editor'}
            </button>
          </div>

          {rawJsonMode ? (
            <textarea
              value={personalityJson}
              onChange={(e) => setPersonalityJson(e.target.value)}
              rows={19}
              className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 font-mono text-xs text-white"
            />
          ) : (
            <div className="space-y-3">
              <div>
                <label className="text-xs text-zinc-400">Assistant Name</label>
                <input value={p.name || ''} onChange={(e) => updatePersonalityField('name', e.target.value)} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Tone</label>
                <input value={p.tone || ''} onChange={(e) => updatePersonalityField('tone', e.target.value)} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Style</label>
                <input value={p.style || ''} onChange={(e) => updatePersonalityField('style', e.target.value)} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Language Rule</label>
                <input value={p.language || ''} onChange={(e) => updatePersonalityField('language', e.target.value)} className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Behavior Rules (one per line)</label>
                <textarea
                  value={rulesText}
                  onChange={(e) => updatePersonalityField('rules', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))}
                  rows={7}
                  className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}

function PriorityUsers({ setNotice, setError }) {
  const [users, setUsers] = useState([]);
  const [priorityUsers, setPriorityUsers] = useState([]);
  const [form, setForm] = useState({ ig_sender_id: '', username: '', vip_status: true, priority_level: 'VIP', special_ai_instructions: '', internal_notes: '' });

  const load = async () => {
    try {
      const [u, p] = await Promise.all([api('/api/users'), api('/api/priority-users')]);
      setUsers(u.users || []);
      setPriorityUsers(p.priorityUsers || []);
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    try {
      await api('/api/priority-users', { method: 'POST', body: form });
      setNotice('Priority user saved');
      setForm({ ig_sender_id: '', username: '', vip_status: true, priority_level: 'VIP', special_ai_instructions: '', internal_notes: '' });
      load();
    } catch (e2) {
      setError(e2.message);
    }
  };

  const remove = async (id) => {
    if (!confirm('Remove priority user?')) return;
    try {
      await api(`/api/priority-users/${id}`, { method: 'DELETE' });
      setNotice('Priority user removed');
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Section title="Priority / VIP Users">
      <div className="grid xl:grid-cols-[420px_1fr] gap-4">
        <form onSubmit={save} className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold text-white">Add / Update Priority User</h3>
          <input placeholder="Instagram sender ID (PSID/IGSID)" value={form.ig_sender_id} onChange={(e) => setForm({ ...form, ig_sender_id: e.target.value })} className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600" />
          <input placeholder="Username (optional)" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600" />
          <select value={form.priority_level} onChange={(e) => setForm({ ...form, priority_level: e.target.value, vip_status: e.target.value === 'VIP' })} className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white">
            <option value="VIP">VIP</option>
            <option value="HIGH">HIGH</option>
            <option value="NORMAL">NORMAL</option>
          </select>
          <textarea placeholder="Special AI instructions (internal)" value={form.special_ai_instructions} onChange={(e) => setForm({ ...form, special_ai_instructions: e.target.value })} rows={4} className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600" />
          <textarea placeholder="Internal notes (never sent to user)" value={form.internal_notes} onChange={(e) => setForm({ ...form, internal_notes: e.target.value })} rows={4} className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600" />
          <button className="px-4 py-2 rounded-xl bg-white text-black hover:bg-zinc-200 text-sm font-semibold">Save Priority User</button>
        </form>

        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 overflow-auto">
          <h3 className="font-semibold text-white mb-3">Priority Users</h3>
          <div className="space-y-3">
            {priorityUsers.map((p) => (
              <div key={p.id} className="border border-white/10 rounded-xl p-3 bg-black/50">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium text-white">{p.username || p.name || p.ig_sender_id}</div>
                  <div className="flex gap-2 items-center">
                    <Badge tone={p.priority_level === 'VIP' ? 'purple' : p.priority_level === 'HIGH' ? 'yellow' : 'slate'}>{p.priority_level}</Badge>
                    <button onClick={() => remove(p.id)} className="text-xs text-red-300">Remove</button>
                  </div>
                </div>
                <div className="text-xs text-zinc-400 mt-1">IG ID: {p.ig_sender_id}</div>
                {p.special_ai_instructions && <div className="text-sm text-zinc-300 mt-2"><span className="text-zinc-500">AI instructions:</span> {p.special_ai_instructions}</div>}
                {p.internal_notes && <div className="text-sm text-zinc-300 mt-1"><span className="text-zinc-500">Notes:</span> {p.internal_notes}</div>}
              </div>
            ))}
            {!priorityUsers.length && <div className="text-sm text-zinc-500">No priority users yet.</div>}
          </div>

          <h3 className="font-semibold text-white mt-6 mb-3">Known Instagram Users</h3>
          <div className="space-y-2 max-h-72 overflow-auto">
            {users.map((u) => (
              <div key={u.id} className="flex items-center justify-between gap-2 text-sm border-b border-white/5 pb-2">
                <div>
                  <div className="text-zinc-200">{u.username || u.name || u.ig_sender_id}</div>
                  <div className="text-xs text-zinc-500">{u.ig_sender_id}</div>
                </div>
                <button
                  className="text-xs text-violet-300 hover:text-violet-200"
                  onClick={() => setForm((f) => ({
                    ...f,
                    ig_sender_id: u.ig_sender_id,
                    username: u.username || '',
                    priority_level: u.priority_level || 'VIP',
                    vip_status: (u.priority_level || 'VIP') === 'VIP',
                    special_ai_instructions: u.special_ai_instructions || '',
                    internal_notes: u.internal_notes || '',
                  }))}
                >
                  Use
                </button>
              </div>
            ))}
            {!users.length && <div className="text-sm text-zinc-500">No Instagram users seen yet.</div>}
          </div>
        </div>
      </div>
    </Section>
  );
}

function ConnectionsPage({ setNotice, setError }) {
  const [status, setStatus] = useState(null);
  const [manualToken, setManualToken] = useState('');
  const [manualIgId, setManualIgId] = useState('');
  const [connectingManual, setConnectingManual] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);

  const load = async () => {
    try {
      setStatus(await api('/api/meta/status'));
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const connectOAuth = async () => {
    try {
      const res = await api('/api/meta/oauth/start');
      window.open(res.url, '_blank', 'width=900,height=700');
      setNotice('Meta OAuth opened. Complete authorization, then refresh status.');
    } catch (e) {
      setError(e.message);
    }
  };

  const connectManual = async (e) => {
    e.preventDefault();
    if (!manualToken.trim()) {
      setError('Paste your Meta Page or Instagram access token');
      return;
    }
    setConnectingManual(true);
    setError('');
    try {
      const res = await api('/api/meta/manual-connect', {
        method: 'POST',
        body: {
          accessToken: manualToken.trim(),
          ...(manualIgId.trim() ? { igUserId: manualIgId.trim() } : {}),
        },
      });
      setManualToken('');
      setManualIgId('');
      setNotice(`Connected @${res.account?.username || res.account?.ig_user_id} via ${res.account?.api_host}`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setConnectingManual(false);
    }
  };

  const disconnect = async () => {
    try {
      await api('/api/meta/disconnect', { method: 'POST' });
      setVerifyResult(null);
      setNotice('Disconnected Instagram account');
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const verifyConnection = async () => {
    setVerifying(true);
    setError('');
    try {
      const res = await api('/api/meta/verify-connection', { method: 'POST' });
      setVerifyResult(res);
      if (res.tokenValid) {
        setNotice(res.subscribedNow
          ? 'Token verified & Page webhook subscription activated!'
          : 'Instagram token verified & live!');
      } else {
        setError(`Meta token error: ${res.tokenError || 'Token invalid or expired'}`);
      }
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setVerifying(false);
    }
  };

  const copyText = (val, label) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).then(() => setNotice(`${label} copied`)).catch(() => {});
  };

  return (
    <Section
      title="Instagram & Meta Setup"
      subtitle="Connect via Meta OAuth or paste a Page/System-User/Instagram access token directly into encrypted backend storage."
      right={<button onClick={load} className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm">Refresh</button>}
    >
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold text-white">Meta OAuth & Webhook Readiness</h3>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">Meta Env Configured</span><Badge tone={status?.configured ? 'green' : 'yellow'}>{status?.configured ? 'Ready' : 'Partial / Missing Env'}</Badge></div>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">META_APP_ID</span><span>{status?.hasAppId ? status.appId : 'Missing'}</span></div>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">META_APP_SECRET</span><span>{status?.hasAppSecret ? 'Set' : 'Missing'}</span></div>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">META_VERIFY_TOKEN</span><span>{status?.hasVerifyToken ? 'Set' : 'Default / Unsafe'}</span></div>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">Graph API</span><span>{status?.graphApiVersion || '-'}</span></div>

          <div className="pt-2 space-y-2 border-t border-white/10">
            <div>
              <div className="text-xs text-zinc-400">Webhook Callback URL</div>
              <div className="flex items-center gap-2 mt-1">
                <code className="flex-1 text-xs bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 truncate">{status?.webhookUrl || `${window.location.origin}/api/meta/webhook`}</code>
                <button onClick={() => copyText(status?.webhookUrl || `${window.location.origin}/api/meta/webhook`, 'Webhook URL')} className="px-2.5 py-1.5 rounded-lg bg-white/10 text-xs">Copy</button>
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">OAuth Redirect URI</div>
              <div className="flex items-center gap-2 mt-1">
                <code className="flex-1 text-xs bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-200 truncate">{status?.redirectUri || '-'}</code>
                <button onClick={() => copyText(status?.redirectUri, 'Redirect URI')} className="px-2.5 py-1.5 rounded-lg bg-white/10 text-xs">Copy</button>
              </div>
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button onClick={connectOAuth} className="px-4 py-2 rounded-xl bg-white text-black hover:bg-zinc-200 text-sm font-semibold">Connect via OAuth</button>
            <button onClick={disconnect} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm">Disconnect</button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-white">Connected Instagram Account</h3>
              {status?.connectedAccount && (
                <button
                  onClick={verifyConnection}
                  disabled={verifying}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white disabled:opacity-50"
                >
                  {verifying ? 'Checking...' : 'Verify Token & Webhook'}
                </button>
              )}
            </div>
            {status?.connectedAccount ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-zinc-400">Username</span><span className="text-white">{status.connectedAccount.username ? `@${status.connectedAccount.username}` : '-'}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">IG User ID</span><span><code>{status.connectedAccount.ig_user_id}</code></span></div>
                <div className="flex justify-between"><span className="text-zinc-400">API Host</span><span><code>{status.connectedAccount.api_host}</code></span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Active / Token</span><Badge tone={status.connectedAccount.has_token ? 'green' : 'red'}>{status.connectedAccount.has_token ? 'Connected & Encrypted' : 'Missing Token'}</Badge></div>
                <div className="flex justify-between"><span className="text-zinc-400">Token Expires</span><span>{formatTime(status.connectedAccount.token_expires_at)}</span></div>
                {verifyResult && (
                  <div className={`mt-2 p-3 rounded-xl border text-xs space-y-1 ${verifyResult.tokenValid ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200' : 'bg-red-500/10 border-red-500/30 text-red-200'}`}>
                    <div>Token Check: {verifyResult.tokenValid ? `Valid (@${verifyResult.igProfile?.username || status.connectedAccount.ig_user_id})` : `Invalid — ${verifyResult.tokenError}`}</div>
                    {verifyResult.tokenInfo && (
                      <div>Token App: {verifyResult.tokenInfo.app_id || '-'} · Type: {verifyResult.tokenInfo.type || '-'} · Scopes: {(verifyResult.tokenInfo.scopes || []).join(', ') || '-'}</div>
                    )}
                    <div>IG Webhook Sub: {verifyResult.igSubError ? `Error — ${verifyResult.igSubError}` : `${(verifyResult.igSubscribedApps || []).length} app(s) subscribed${verifyResult.igSubscribedNow ? ' (activated now)' : ''}`}</div>
                    {verifyResult.pageId && (
                      <div>Page ({verifyResult.pageId}) Sub: {verifyResult.subscriptionError ? `Error — ${verifyResult.subscriptionError}` : `${(verifyResult.subscribedApps || []).length} app(s) subscribed${verifyResult.subscribedNow ? ' (activated now)' : ''}`}</div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-zinc-400">No Instagram account connected yet. Use OAuth or paste a token below.</div>
            )}
          </div>

          <form onSubmit={connectManual} className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-white">Manual Token Connect (Saved in Backend)</h3>
            <p className="text-xs text-zinc-400">Supports Meta Page / System User tokens and Instagram Login tokens (<code>IGAA...</code>).</p>
            <input
              type="password"
              autoComplete="off"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste Instagram / Page access token..."
              className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono placeholder:text-zinc-600"
            />
            <input
              value={manualIgId}
              onChange={(e) => setManualIgId(e.target.value)}
              placeholder="Instagram User ID (optional, auto-detected if blank)"
              className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600"
            />
            <button disabled={connectingManual} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-sm font-medium text-white">
              {connectingManual ? 'Connecting...' : 'Save & Connect Token'}
            </button>
          </form>
        </div>
      </div>
    </Section>
  );
}

function WebhooksPage({ setError }) {
  const [events, setEvents] = useState([]);
  const [selected, setSelected] = useState(null);

  const load = async () => {
    try {
      setEvents((await api('/api/webhooks/events')).events || []);
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const inspect = async (id) => {
    try {
      const res = await api(`/api/webhooks/events/${id}`);
      setSelected(res.event);
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Section title="Webhook Events" subtitle="Inspect incoming Meta Instagram webhook payloads, signature checks, and processing errors." right={<button onClick={load} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-sm">Refresh</button>}>
      <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 overflow-auto">
        <table className="w-full text-sm">
          <thead className="text-zinc-400 text-left">
            <tr><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Signature</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Error / Key</th><th className="py-2">Inspect</th></tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-t border-white/5 align-top">
                <td className="py-2 pr-3 whitespace-nowrap text-zinc-400">{formatTime(e.received_at)}</td>
                <td className="py-2 pr-3">{e.event_type || e.source}</td>
                <td className="py-2 pr-3">{e.signature_valid ? <Badge tone="green">valid</Badge> : <Badge tone="red">invalid</Badge>}</td>
                <td className="py-2 pr-3"><Badge tone={e.processing_status === 'processed' ? 'green' : e.processing_status === 'failed' ? 'red' : 'yellow'}>{e.processing_status}</Badge></td>
                <td className="py-2 pr-3 text-xs text-zinc-400">{e.error_message || e.external_event_key || '-'}</td>
                <td className="py-2"><button onClick={() => inspect(e.id)} className="text-xs text-violet-300 hover:text-white">View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!events.length && <div className="text-sm text-zinc-500 mt-3">No webhook events yet.</div>}
      </div>

      {selected && (
        <div className="bg-[#09090d]/95 border border-white/15 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-white text-sm">Event Payload ({selected.id})</h3>
            <button onClick={() => setSelected(null)} className="text-xs text-zinc-400 hover:text-white">Close</button>
          </div>
          {selected.error_message && <div className="text-xs text-red-300">Error: {selected.error_message}</div>}
          <pre className="text-xs bg-black border border-white/10 rounded-xl p-3 overflow-auto max-h-80 text-zinc-300">
            {JSON.stringify(selected.payload, null, 2)}
          </pre>
        </div>
      )}
    </Section>
  );
}

function LogsPage() {
  const [logs, setLogs] = useState([]);
  const load = async () => { try { setLogs((await api('/api/dashboard/activity-logs')).logs || []); } catch {} };
  useEffect(() => { load(); }, []);
  return (
    <Section title="Activity Logs" right={<button onClick={load} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-sm">Refresh</button>}>
      <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 overflow-auto">
        <table className="w-full text-sm">
          <thead className="text-zinc-400 text-left"><tr><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Actor</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Entity</th><th className="py-2">Details</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className="border-t border-white/5 align-top">
                <td className="py-2 pr-3 whitespace-nowrap text-zinc-400">{formatTime(l.created_at)}</td>
                <td className="py-2 pr-3">{l.actor_type}</td>
                <td className="py-2 pr-3 text-white">{l.action}</td>
                <td className="py-2 pr-3 text-zinc-400">{l.entity_type} {l.entity_id || ''}</td>
                <td className="py-2 text-xs text-zinc-400 break-all">{JSON.stringify(l.details || {})}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!logs.length && <div className="text-sm text-zinc-500 mt-3">No logs yet.</div>}
      </div>
    </Section>
  );
}

function AdminSettings({ admin, setNotice, setError }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const changePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Admin password updated successfully');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Admin Settings">
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold text-white">Account Profile</h3>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">Name</span><span>{admin.name}</span></div>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">Email</span><span>{admin.email}</span></div>
          <div className="text-sm flex justify-between"><span className="text-zinc-400">Role</span><span>{admin.role}</span></div>
          <div className="pt-3 border-t border-white/10 text-sm text-zinc-400">
            <p className="font-medium text-zinc-200">Security Architecture</p>
            <ul className="list-disc pl-5 mt-2 space-y-1 text-xs">
              <li>All AI provider API keys and Meta tokens are encrypted (AES-256-GCM) and stored exclusively in backend PostgreSQL.</li>
              <li>Raw keys are never returned to or cached in the browser.</li>
              <li>HTTP-only JWT auth + CSRF protection + Meta HMAC signature verification are active.</li>
            </ul>
          </div>
        </div>

        <form onSubmit={changePassword} className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
          <h3 className="font-semibold text-white">Change Admin Password</h3>
          <input
            type="password"
            required
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600"
          />
          <input
            type="password"
            required
            placeholder="New password (min 8 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600"
          />
          <input
            type="password"
            required
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600"
          />
          <button disabled={saving} className="px-4 py-2 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 text-sm font-semibold">
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>
    </Section>
  );
}
