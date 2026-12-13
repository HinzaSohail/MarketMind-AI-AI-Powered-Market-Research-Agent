import { useMemo, useState } from 'react';
import { ArrowUpRight, Columns2, Plus, Search, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ResearchSession } from '../types/research';

interface HistoryViewProps {
  history: ResearchSession[];
  activeSessionId?: string;
  onSelectSession: (session: ResearchSession) => void;
  onDeleteSession: (id: string) => void;
  onNewResearch: () => void;
}

export function HistoryView({
  history,
  activeSessionId,
  onSelectSession,
  onDeleteSession,
  onNewResearch,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [showComparePanel, setShowComparePanel] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.topic.toLowerCase().includes(q) ||
        item.market.toLowerCase().includes(q)
    );
  }, [history, search]);

  const compareSessions = useMemo(
    () =>
      selectedForCompare
        .map((id) => history.find((item) => item.id === id))
        .filter((item): item is ResearchSession => Boolean(item)),
    [selectedForCompare, history]
  );

  const toggleCompare = (id: string) => {
    setSelectedForCompare((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((item) => item !== id);
        if (next.length < 2) setShowComparePanel(false);
        return next;
      }
      if (prev.length >= 2) {
        return [prev[1], id];
      }
      return [...prev, id];
    });
  };

  if (history.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
          No Saved Research Briefs
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Completed and paused research runs are automatically saved locally so you can revisit citations and reports anytime.
        </p>
        <button
          type="button"
          onClick={onNewResearch}
          className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Start First Research</span>
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      {/* Side-by-Side Comparison View */}
      <AnimatePresence>
        {showComparePanel && compareSessions.length === 2 && (
          <motion.section
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-6 shadow-xs"
          >
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                  Side-by-Side Brief Comparison
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Comparing metrics, source coverage, and strategic conclusions
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowComparePanel(false)}
                aria-label="Close comparison"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
              {compareSessions.map((brief) => {
                const audits = brief.verification?.sourceAudits ?? [];
                const avgCred =
                  audits.length > 0
                    ? Math.round(audits.reduce((s, a) => s + a.credibilityScore, 0) / audits.length)
                    : null;
                return (
                  <div
                    key={brief.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-4"
                  >
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {brief.market || 'Global'} · {brief.webResearch?.sources.length ?? 0} sources
                        {avgCred !== null ? ` · ${avgCred}/100 credibility` : ''}
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-slate-50">
                        {brief.topic}
                      </h3>
                    </div>

                    {brief.briefing?.executiveSummary ? (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {brief.briefing.executiveSummary}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400 italic">
                        Executive briefing not yet completed for this run.
                      </p>
                    )}

                    {brief.briefing?.headlineStats && brief.briefing.headlineStats.length > 0 && (
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        {brief.briefing.headlineStats.slice(0, 4).map((stat, i) => (
                          <div
                            key={i}
                            className="p-2.5 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900"
                          >
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {stat.label}
                            </div>
                            <div className="mt-0.5 font-display text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {stat.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectSession(brief)}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Open full dossier →
                    </button>
                  </div>
                );
              })}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Main Archive List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
              Research Archive
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {history.length} saved research brief{history.length === 1 ? '' : 's'}
              {history.length >= 2 ? ' · Select any 2 to compare side-by-side' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {selectedForCompare.length === 2 && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => setShowComparePanel((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showComparePanel ? 'Hide Comparison' : 'Compare Selected (2)'}</span>
              </motion.button>
            )}

            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved topics..."
                className="pl-9 pr-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 w-60"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((item, idx) => {
            const isCurrent = item.id === activeSessionId;
            const isChecked = selectedForCompare.includes(item.id);
            const sourcesCount = item.webResearch?.sources.length ?? 0;

            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03 }}
                className="py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {history.length >= 2 && (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleCompare(item.id)}
                      aria-label={`Select ${item.topic} for comparison`}
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600 cursor-pointer shrink-0"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectSession(item)}
                        className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left cursor-pointer truncate"
                      >
                        {item.topic}
                      </button>
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span>{item.market || 'Global'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(item.createdAt).toLocaleString()}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{sourcesCount} sources</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          item.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : item.status === 'failed'
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {item.status === 'completed'
                          ? 'Completed'
                          : item.status === 'failed'
                            ? 'Incomplete'
                            : 'Draft'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectSession(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedForCompare((prev) => prev.filter((id) => id !== item.id));
                      onDeleteSession(item.id);
                    }}
                    aria-label={`Delete ${item.topic}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>
    </motion.div>
  );
}
