export function Badge({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-zinc-800/80 text-zinc-200 border-zinc-700/70',
    green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    yellow: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    red: 'bg-red-500/15 text-red-300 border-red-500/30',
    purple: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    blue: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${tones[tone] || tones.slate}`}>
      {children}
    </span>
  );
}

export function StatCard({ label, value, sub, onClick }) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full bg-[#09090d]/85 backdrop-blur-sm border border-white/10 rounded-2xl p-4 shadow-glow transition ${onClick ? 'hover:border-white/25 cursor-pointer' : ''}`}
    >
      <div className="text-zinc-400 text-xs uppercase tracking-wider">{label}</div>
      <div className="text-2xl font-semibold text-white mt-2">{value ?? '-'}</div>
      {sub && <div className="text-xs text-zinc-500 mt-1.5">{sub}</div>}
    </Comp>
  );
}

export function Section({ title, subtitle, children, right }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">{title}</h2>
          {subtitle && <p className="text-xs text-zinc-400 mt-1">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function formatTime(v) {
  if (!v) return '-';
  try {
    return new Date(v).toLocaleString();
  } catch {
    return String(v);
  }
}
