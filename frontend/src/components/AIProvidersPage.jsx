import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { socket } from '../services/socket';
import { Badge, Section, formatTime } from './ui';

const QUICK_PROVIDERS = ['gemini', 'vertex_express', 'openai', 'groq', 'anthropic', 'openrouter', 'deepseek', 'mistral'];

function statusTone(status) {
  if (status === 'active') return 'green';
  if (status === 'ready') return 'blue';
  if (status === 'cooldown') return 'yellow';
  if (status === 'invalid') return 'red';
  return 'slate';
}

export default function AIProvidersPage({ setNotice, setError }) {
  const [catalog, setCatalog] = useState([]);
  const [providers, setProviders] = useState([]);
  const [envFallback, setEnvFallback] = useState({ configured: false });
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    provider: 'gemini',
    label: '',
    apiKey: '',
    model: 'gemini-3.5-flash-lite',
    baseUrl: '',
    priority: 10,
    autoTest: true,
  });
  const [showKey, setShowKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ label: '', model: '', base_url: '', apiKey: '', priority: 100 });
  const [testingId, setTestingId] = useState(null);
  const [testResults, setTestResults] = useState({});

  const [pgPrompt, setPgPrompt] = useState('Hi! Kya aapke plans aur pricing ki details mil sakti hain?');
  const [pgRunning, setPgRunning] = useState(false);
  const [pgResult, setPgResult] = useState(null);

  const catalogMap = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const selectedMeta = catalogMap.get(form.provider) || catalog[0] || null;

  const load = async () => {
    try {
      const [catRes, listRes] = await Promise.all([
        api('/api/ai-providers/catalog'),
        api('/api/ai-providers'),
      ]);
      setCatalog(catRes.catalog || []);
      setProviders(listRes.providers || []);
      setEnvFallback(listRes.envFallback || { configured: false });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const onUpd = () => load();
    socket.on('ai:providers_updated', onUpd);
    socket.on('ai:provider_switched', onUpd);
    return () => {
      socket.off('ai:providers_updated', onUpd);
      socket.off('ai:provider_switched', onUpd);
    };
  }, []);

  const selectProviderType = (providerId) => {
    const meta = catalogMap.get(providerId);
    setForm((prev) => ({
      ...prev,
      provider: providerId,
      model: meta?.defaultModel || '',
      baseUrl: meta?.requiresBaseUrl ? prev.baseUrl : '',
    }));
    if (meta?.requiresBaseUrl) setShowAdvanced(true);
  };

  const handleAddKey = async (e) => {
    e.preventDefault();
    if (!form.apiKey.trim()) {
      setError('Please enter an API key');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const nextPriority = Number(form.priority) || ((providers.length + 1) * 10);
      const res = await api('/api/ai-providers', {
        method: 'POST',
        body: {
          provider: form.provider,
          label: form.label.trim() || `${selectedMeta?.name || form.provider} #${providers.length + 1}`,
          apiKey: form.apiKey.trim(),
          model: form.model.trim() || selectedMeta?.defaultModel,
          baseUrl: form.baseUrl.trim() || null,
          priority: nextPriority,
          isEnabled: true,
          autoTest: form.autoTest,
        },
      });
      // Immediately clear raw key from frontend memory
      setForm((prev) => ({
        ...prev,
        label: '',
        apiKey: '',
        priority: nextPriority + 10,
      }));
      setShowKey(false);
      if (res.testResult) {
        setTestResults((prev) => ({ ...prev, [res.provider.id]: res.testResult }));
        if (res.testResult.ok) {
          setNotice(`Saved in backend & verified (${res.testResult.latencyMs}ms).`);
        } else {
          setNotice('Key saved in backend vault, but live test returned an error — check key/model details.');
        }
      } else {
        setNotice('API key encrypted and saved in backend database.');
      }
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const testKey = async (id) => {
    setTestingId(id);
    setError('');
    try {
      const res = await api(`/api/ai-providers/${id}/test`, { method: 'POST' });
      setTestResults((prev) => ({ ...prev, [id]: res }));
      if (res.ok) setNotice(`Provider verified: "${res.reply}" (${res.latencyMs}ms)`);
      else setError(`Key test failed: ${res.error}`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setTestingId(null);
    }
  };

  const toggleEnabled = async (p) => {
    try {
      await api(`/api/ai-providers/${p.id}`, {
        method: 'PUT',
        body: { is_enabled: !p.is_enabled },
      });
      setNotice(`${p.label} ${!p.is_enabled ? 'enabled' : 'disabled'}`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const resetStatus = async (p) => {
    try {
      await api(`/api/ai-providers/${p.id}/reset`, { method: 'POST' });
      setNotice(`${p.label} reset to ready`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteKey = async (p) => {
    if (!confirm(`Delete "${p.label}" from backend vault?`)) return;
    try {
      await api(`/api/ai-providers/${p.id}`, { method: 'DELETE' });
      setNotice(`Removed ${p.label}`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const movePriority = async (index, dir) => {
    const nextIndex = index + dir;
    if (nextIndex < 0 || nextIndex >= providers.length) return;
    const copy = [...providers];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, moved);
    setProviders(copy);
    try {
      await api('/api/ai-providers/reorder', {
        method: 'POST',
        body: { ids: copy.map((x) => x.id) },
      });
      await load();
    } catch (err) {
      setError(err.message);
      await load();
    }
  };

  const startEdit = (p) => {
    setEditingId(p.id);
    setEditForm({
      label: p.label,
      model: p.model || '',
      base_url: p.base_url || '',
      apiKey: '',
      priority: p.priority,
    });
  };

  const saveEdit = async (id) => {
    try {
      await api(`/api/ai-providers/${id}`, {
        method: 'PUT',
        body: {
          label: editForm.label,
          model: editForm.model,
          base_url: editForm.base_url,
          priority: Number(editForm.priority),
          ...(editForm.apiKey.trim() ? { apiKey: editForm.apiKey.trim() } : {}),
        },
      });
      setEditingId(null);
      setEditForm({ label: '', model: '', base_url: '', apiKey: '', priority: 100 });
      setNotice('Provider updated in backend vault');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const runPlayground = async (e) => {
    e.preventDefault();
    if (!pgPrompt.trim()) return;
    setPgRunning(true);
    setPgResult(null);
    setError('');
    try {
      const res = await api('/api/ai-providers/playground', {
        method: 'POST',
        body: { prompt: pgPrompt },
      });
      setPgResult(res);
      await load();
    } catch (err) {
      setPgResult({ ok: false, error: err.message });
    } finally {
      setPgRunning(false);
    }
  };

  const enabledCount = providers.filter((p) => p.is_enabled).length;
  const healthyCount = providers.filter((p) => p.is_enabled && (p.status === 'active' || p.status === 'ready')).length;
  const cooldownCount = providers.filter((p) => p.is_enabled && p.status === 'cooldown').length;

  return (
    <Section
      title="AI API Keys & Auto-Failover"
      subtitle="Keys are AES-256 encrypted and stored strictly in backend PostgreSQL — never in browser storage. Automatic switching triggers on rate limits or errors."
      right={
        <button onClick={load} className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm text-zinc-200">
          Refresh Vault
        </button>
      }
    >
      {/* Status Banner */}
      <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-4 grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-zinc-400">Saved Vault Keys</div>
          <div className="text-xl font-semibold text-white mt-1">{providers.length}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-400">Enabled / Healthy</div>
          <div className="text-xl font-semibold text-emerald-300 mt-1">{healthyCount} / {enabledCount}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-400">In Cooldown (Auto-Switched)</div>
          <div className="text-xl font-semibold text-amber-300 mt-1">{cooldownCount}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-400">Storage Security</div>
          <div className="text-sm font-medium text-violet-300 mt-2">Backend Encrypted DB Only</div>
        </div>
      </div>

      <div className="grid xl:grid-cols-[440px_1fr] gap-4 items-start">
        {/* Add Provider Key Form */}
        <form onSubmit={handleAddKey} className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-white">Add AI Provider Key</h3>
            <Badge tone="purple">Backend Vault</Badge>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-2">Quick Select Provider</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_PROVIDERS.map((pid) => {
                const m = catalogMap.get(pid);
                if (!m) return null;
                const active = form.provider === pid;
                return (
                  <button
                    type="button"
                    key={pid}
                    onClick={() => selectProviderType(pid)}
                    className={`px-2.5 py-1 rounded-lg text-xs border transition ${active ? 'bg-violet-600/25 border-violet-400/50 text-violet-200' : 'bg-black/60 border-white/10 text-zinc-300 hover:border-white/25'}`}
                  >
                    {m.name.replace('Google ', '').replace('Anthropic ', '')}
                  </button>
                );
              })}
            </div>
            <select
              value={form.provider}
              onChange={(e) => selectProviderType(e.target.value)}
              className="w-full bg-black border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400"
            >
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs text-zinc-400">Key Label / Name</label>
            <input
              name="ai-provider-label"
              autoComplete="off"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder={`e.g. ${selectedMeta?.name || 'Primary'} Account 1`}
              className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-violet-400"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs text-zinc-400">API Key (saved only in backend DB)</label>
              <button type="button" onClick={() => setShowKey((s) => !s)} className="text-xs text-zinc-400 hover:text-white">
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <input
              type={showKey ? 'text' : 'password'}
              name="ai-provider-secret"
              autoComplete="new-password"
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder={selectedMeta?.keyPlaceholder || 'Paste API key...'}
              className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-violet-400 font-mono"
            />
          </div>

          <div>
            <label className="text-xs text-zinc-400">Model</label>
            <input
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              placeholder={selectedMeta?.defaultModel || 'Model name'}
              className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400"
            />
            {selectedMeta?.suggestedModels?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {selectedMeta.suggestedModels.map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setForm({ ...form, model: m })}
                    className={`px-2 py-0.5 rounded-md text-[11px] border ${form.model === m ? 'bg-white/15 border-white/30 text-white' : 'bg-black/60 border-white/10 text-zinc-400 hover:text-zinc-200'}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-zinc-400">Priority (1 = first)</label>
              <input
                type="number"
                min="1"
                max="10000"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-violet-400"
              />
            </div>
            <div className="flex items-end pb-1">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="text-xs text-zinc-400 hover:text-white underline"
              >
                {showAdvanced || selectedMeta?.requiresBaseUrl ? 'Hide Custom Endpoint' : 'Custom Base URL (optional)'}
              </button>
            </div>
          </div>

          {(showAdvanced || selectedMeta?.requiresBaseUrl) && (
            <div>
              <label className="text-xs text-zinc-400">Base URL {selectedMeta?.requiresBaseUrl ? '(Required)' : '(Optional override)'}</label>
              <input
                value={form.baseUrl}
                onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                placeholder={selectedMeta?.defaultBaseUrl || 'https://api.example.com/v1'}
                className="mt-1 w-full bg-black border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-violet-400 font-mono"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={form.autoTest}
              onChange={(e) => setForm({ ...form, autoTest: e.target.checked })}
            />
            Test connection automatically after saving
          </label>

          <button
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 font-medium text-sm transition"
          >
            {saving ? 'Saving to Backend Vault...' : 'Save Key to Backend'}
          </button>
        </form>

        {/* Right Column: Failover List + Live Test Playground */}
        <div className="space-y-4">
          <div className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="font-semibold text-white">Failover Queue Order</h3>
                <p className="text-xs text-zinc-400 mt-0.5">Top key handles requests first. On 429 rate-limit, quota exhaustion, or error, AIVA immediately switches down the list.</p>
              </div>
              {providers.length > 0 && <Badge tone="green">Auto-Switch Ready</Badge>}
            </div>

            {loading ? (
              <div className="text-sm text-zinc-400 py-4">Loading backend key vault...</div>
            ) : !providers.length ? (
              <div className="border border-dashed border-white/15 rounded-xl p-6 text-center text-sm text-zinc-400">
                No API keys saved in vault yet. Add Gemini, Groq, OpenAI, OpenRouter, or any provider key on the left!
              </div>
            ) : (
              <div className="space-y-3">
                {providers.map((p, idx) => {
                  const tr = testResults[p.id];
                  const isEditing = editingId === p.id;
                  return (
                    <div key={p.id} className={`border rounded-xl p-4 transition ${p.is_enabled ? 'border-white/10 bg-black/60' : 'border-white/5 bg-black/30 opacity-65'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/10 text-zinc-200">#{idx + 1}</span>
                            <span className="font-medium text-white">{p.label}</span>
                            <Badge tone="purple">{p.provider_name}</Badge>
                            <Badge tone={statusTone(p.status)}>{p.status.toUpperCase()}</Badge>
                          </div>
                          <div className="text-xs text-zinc-400 flex flex-wrap gap-x-4 gap-y-1 pt-1">
                            <span>Key: <code className="text-zinc-200">{p.key_preview}</code></span>
                            <span>Model: <code className="text-zinc-200">{p.model}</code></span>
                            <span>Priority: {p.priority}</span>
                            <span>OK: {p.success_count} · Err: {p.failure_count}</span>
                          </div>
                          {p.last_used_at && (
                            <div className="text-[11px] text-zinc-500">Last used: {formatTime(p.last_used_at)}</div>
                          )}
                          {p.cooldown_until && p.status === 'cooldown' && (
                            <div className="text-xs text-amber-300">Cooling down until {formatTime(p.cooldown_until)} (automatically bypassed)</div>
                          )}
                          {p.last_error && (
                            <div className="text-xs text-red-300/90 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5 mt-2 break-words">
                              Last error: {p.last_error}
                            </div>
                          )}
                          {tr && (
                            <div className={`text-xs rounded-lg px-2.5 py-1.5 mt-2 border ${tr.ok ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300' : 'bg-red-500/10 border-red-500/25 text-red-300'}`}>
                              {tr.ok ? `Live test passed (${tr.latencyMs}ms): ${tr.reply}` : `Live test failed: ${tr.error}`}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 items-center">
                          <button
                            onClick={() => testKey(p.id)}
                            disabled={testingId === p.id}
                            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white disabled:opacity-50"
                          >
                            {testingId === p.id ? 'Testing...' : 'Test'}
                          </button>
                          <button
                            onClick={() => movePriority(idx, -1)}
                            disabled={idx === 0}
                            className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs text-zinc-300 disabled:opacity-30"
                            title="Move higher priority"
                          >
                            ↑
                          </button>
                          <button
                            onClick={() => movePriority(idx, 1)}
                            disabled={idx === providers.length - 1}
                            className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs text-zinc-300 disabled:opacity-30"
                            title="Move lower priority"
                          >
                            ↓
                          </button>
                          <button
                            onClick={() => toggleEnabled(p)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs text-zinc-200"
                          >
                            {p.is_enabled ? 'Disable' : 'Enable'}
                          </button>
                          {(p.status === 'cooldown' || p.status === 'invalid') && (
                            <button
                              onClick={() => resetStatus(p)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200"
                            >
                              Reset
                            </button>
                          )}
                          <button
                            onClick={() => (isEditing ? setEditingId(null) : startEdit(p))}
                            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs text-zinc-300"
                          >
                            {isEditing ? 'Cancel' : 'Edit'}
                          </button>
                          <button
                            onClick={() => deleteKey(p)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-xs text-red-300"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="mt-3 pt-3 border-t border-white/10 grid md:grid-cols-2 gap-3">
                          <input
                            value={editForm.label}
                            onChange={(e) => setEditForm({ ...editForm, label: e.target.value })}
                            placeholder="Label"
                            className="bg-black border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white"
                          />
                          <input
                            value={editForm.model}
                            onChange={(e) => setEditForm({ ...editForm, model: e.target.value })}
                            placeholder="Model"
                            className="bg-black border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white"
                          />
                          <input
                            type="password"
                            autoComplete="off"
                            value={editForm.apiKey}
                            onChange={(e) => setEditForm({ ...editForm, apiKey: e.target.value })}
                            placeholder="New API key (leave blank to keep existing)"
                            className="bg-black border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                          />
                          <input
                            value={editForm.base_url}
                            onChange={(e) => setEditForm({ ...editForm, base_url: e.target.value })}
                            placeholder="Base URL"
                            className="bg-black border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                          />
                          <div className="md:col-span-2 flex justify-end">
                            <button onClick={() => saveEdit(p.id)} className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-medium">
                              Save Changes
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {envFallback?.configured && (
              <div className="border border-white/10 rounded-xl p-3.5 bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-zinc-200 flex items-center gap-2">
                    <span>Render / Server Env Fallback</span>
                    <Badge tone="slate">{envFallback.provider_name}</Badge>
                    <Badge tone={statusTone(envFallback.status)}>{String(envFallback.status || 'ready').toUpperCase()}</Badge>
                  </div>
                  <div className="text-xs text-zinc-400 mt-1">
                    Key: <code>{envFallback.key_preview}</code> · Model: <code>{envFallback.model}</code> · Used automatically last if all vault keys fail.
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live AI & Auto-Failover Playground */}
          <form onSubmit={runPlayground} className="bg-[#09090d]/95 border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-white">Live AI & Failover Test</h3>
                <p className="text-xs text-zinc-400 mt-0.5">Test your Instagram AI bot right here and verify automatic switching across your saved backend keys.</p>
              </div>
              <Badge tone="blue">Live Backend Call</Badge>
            </div>
            <div className="flex gap-2">
              <input
                value={pgPrompt}
                onChange={(e) => setPgPrompt(e.target.value)}
                placeholder="Type a test Instagram user message..."
                className="flex-1 bg-black border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400"
              />
              <button
                disabled={pgRunning || !pgPrompt.trim()}
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-sm font-medium text-white whitespace-nowrap"
              >
                {pgRunning ? 'Running...' : 'Test AI Reply'}
              </button>
            </div>

            {pgResult && (
              <div className={`rounded-xl p-4 border text-sm space-y-2 ${pgResult.ok ? 'bg-black/80 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30 text-red-200'}`}>
                {pgResult.ok ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <Badge tone="green">Answered by {pgResult.providerLabel}</Badge>
                      <span>{pgResult.providerName} · {pgResult.model} · {pgResult.latencyMs}ms</span>
                    </div>
                    <div className="text-white whitespace-pre-wrap pt-1">{pgResult.text}</div>
                    {pgResult.attempts?.length > 1 && (
                      <div className="pt-2 border-t border-white/10 text-xs space-y-1">
                        <div className="text-amber-300 font-medium">Failover Trace:</div>
                        {pgResult.attempts.map((a, i) => (
                          <div key={i} className={a.ok ? 'text-emerald-300' : 'text-amber-300/90'}>
                            {i + 1}. {a.label} ({a.provider_name}): {a.ok ? `Succeeded (${a.latencyMs}ms)` : `Switched after error — ${a.error}`}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div>{pgResult.error}</div>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </Section>
  );
}
