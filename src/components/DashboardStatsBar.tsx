import { motion } from 'motion/react';
import { PIPELINE_STAGES, type ResearchSession } from '../types/research';
import { AnimatedNumber } from './AnimatedNumber';

interface DashboardStatsBarProps {
  session: ResearchSession | null;
  history: ResearchSession[];
  onJumpToHistory: () => void;
  onJumpToSources: () => void;
  onJumpToReport: () => void;
}

export function DashboardStatsBar({
  session,
  history,
  onJumpToHistory,
  onJumpToSources,
  onJumpToReport,
}: DashboardStatsBarProps) {
  const totalSaved = history.length;
  const activeSourcesCount = session?.webResearch?.sources.length ?? 0;
  const totalArchiveSources = history.reduce(
    (sum, item) => sum + (item.webResearch?.sources.length ?? 0),
    0
  );

  const audits = session?.verification?.sourceAudits ?? [];
  const meanCredibility =
    audits.length > 0
      ? Math.round(audits.reduce((sum, a) => sum + a.credibilityScore, 0) / audits.length)
      : 0;

  const completedStages = session
    ? PIPELINE_STAGES.filter((s) => session.stages[s.id].status === 'completed').length
    : 0;
  const stageRatio = completedStages / PIPELINE_STAGES.length;

  return (
    <section
      aria-label="Workspace overview"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6"
    >
      {/* Card 1: Pipeline Stage Progress with Radial Ring */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        transition={{ duration: 0.28, delay: 0, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4 shadow-xs"
      >
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pipeline Progress
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            <AnimatedNumber value={completedStages} />/{PIPELINE_STAGES.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {session
              ? session.status === 'running'
                ? 'Active pipeline executing'
                : session.status === 'completed'
                  ? 'All stages complete'
                  : session.status === 'failed'
                    ? 'Paused on error'
                    : 'Ready to continue'
              : 'No active run'}
          </div>
        </div>

        <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 44 44" className="w-12 h-12 -rotate-90" aria-hidden="true">
            <circle
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              className="text-slate-100 dark:text-slate-800"
            />
            <motion.circle
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: stageRatio }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className={
                session?.status === 'completed'
                  ? 'text-emerald-600'
                  : session?.status === 'failed'
                    ? 'text-red-500'
                    : 'text-blue-600'
              }
            />
          </svg>
          <span className="absolute font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
            {Math.round(stageRatio * 100)}%
          </span>
        </div>
      </motion.div>

      {/* Card 2: Verified Web Sources */}
      <motion.button
        type="button"
        onClick={onJumpToSources}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.99 }}
        transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
        className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 rounded-xl p-4 shadow-xs transition-colors cursor-pointer"
      >
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Grounded Sources
        </div>
        <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
          <AnimatedNumber value={session ? activeSourcesCount : totalArchiveSources} />
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          {session ? 'In current dossier' : 'Across saved archive'}
        </div>
        <div className="mt-2.5 h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{
              scaleX: Math.min(1, (session ? activeSourcesCount : totalArchiveSources) / 15),
            }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'left' }}
            className="h-full w-full bg-blue-600 rounded-full"
          />
        </div>
      </motion.button>

      {/* Card 3: Source Credibility Rating */}
      <motion.button
        type="button"
        onClick={onJumpToSources}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.99 }}
        transition={{ duration: 0.28, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 rounded-xl p-4 shadow-xs transition-colors cursor-pointer"
      >
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Mean Credibility
        </div>
        <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
          {audits.length > 0 ? <AnimatedNumber value={meanCredibility} suffix="/100" /> : '—'}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          {audits.length > 0 ? `${audits.length} audited citations` : 'Pending Stage 03 audit'}
        </div>
        <div className="mt-2.5 h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: audits.length > 0 ? meanCredibility / 100 : 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'left' }}
            className="h-full w-full bg-emerald-600 rounded-full"
          />
        </div>
      </motion.button>

      {/* Card 4: Saved Research Briefs */}
      <motion.button
        type="button"
        onClick={session?.drafting ? onJumpToReport : onJumpToHistory}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.99 }}
        transition={{ duration: 0.28, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 shadow-xs transition-colors cursor-pointer"
      >
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {session?.drafting ? 'Active Report Volume' : 'Saved Briefs'}
        </div>
        <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
          {session?.drafting ? (
            <AnimatedNumber value={session.drafting.wordCount} suffix="w" />
          ) : (
            <AnimatedNumber value={totalSaved} />
          )}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          {session?.drafting
            ? `${session.drafting.sections.length} drafted sections · Open brief`
            : `${totalSaved} archived research run${totalSaved === 1 ? '' : 's'}`}
        </div>
        <div className="mt-2.5 h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{
              scaleX: session?.drafting ? 1 : Math.min(1, totalSaved / 8),
            }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'left' }}
            className="h-full w-full bg-slate-700 dark:bg-slate-300 rounded-full"
          />
        </div>
      </motion.button>
    </section>
  );
}
