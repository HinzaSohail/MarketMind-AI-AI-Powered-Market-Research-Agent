import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Columns2,
  ExternalLink,
  FileText,
  Globe,
  Play,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  PIPELINE_STAGES,
  type ResearchSession,
  type StageId,
} from '../types/research';
import { AnimatedNumber } from './AnimatedNumber';
import { CompetitorComparisonModal } from './CompetitorComparisonModal';
import { VerificationCharts } from './VerificationCharts';

interface PipelineBoardProps {
  session: ResearchSession | null;
  onRetryFromStage: (stageId: StageId) => void;
  onRunRemainingFromWeb: () => void;
  onOpenSources: () => void;
  onOpenReport: () => void;
  onLaunchSample: () => void;
  onInspectSource: (sourceIndex: number) => void;
}

const STAGE_OUTPUT_PREVIEWS: Record<StageId, string> = {
  planner: 'Generates 5–6 analytical sub-questions and 6–8 targeted search queries tailored to the market.',
  web_research: 'Runs live Tavily web search queries to gather verifiable URLs, filings, and market data.',
  verification: 'Extracts quantitative figures with units and timeframes, and audits factual claim reliability.',
  synthesis: 'Maps demand drivers, structural barriers, policy catalysts, and leading market participants.',
  drafting: 'Composes 5 structured report sections with comparative tables and inline source citations.',
  briefing: 'Produces board-ready executive summary, KPI indicators, comparative chart, and action roadmap.',
};

function formatDuration(ms?: number): string {
  if (!ms || ms < 0) return '';
  return `${(ms / 1000).toFixed(1)}s`;
}

export function PipelineBoard({
  session,
  onRetryFromStage,
  onRunRemainingFromWeb,
  onOpenSources,
  onOpenReport,
  onLaunchSample,
  onInspectSource,
}: PipelineBoardProps) {
  const [expandedStage, setExpandedStage] = useState<StageId | null>('planner');
  const [previewStage, setPreviewStage] = useState<StageId>('planner');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isMatrixOpen, setIsMatrixOpen] = useState(false);

  useEffect(() => {
    if (!session || session.status !== 'running') return;
    const startMs = new Date(session.createdAt).getTime();
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  useEffect(() => {
    if (!session) return;
    if (session.failedStage) {
      setExpandedStage(session.failedStage);
    } else if (session.activeStage) {
      setExpandedStage(session.activeStage);
    } else if (session.status === 'completed') {
      setExpandedStage('briefing');
    }
  }, [session?.activeStage, session?.failedStage, session?.status]);

  if (!session) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between min-h-[560px] shadow-xs"
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Six-Stage Intelligence Pipeline
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Select any stage below to inspect its deliverable, or launch a live run.
              </p>
            </div>
            <motion.button
              type="button"
              onClick={onLaunchSample}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              className="group inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Run Pakistan EV Example</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
            </motion.button>
          </div>

          <div className="relative mt-6 space-y-2.5">
            {/* Subtle Architectural Vertical Spine */}
            <div
              aria-hidden="true"
              className="hidden sm:block absolute left-[29px] top-6 bottom-6 w-px bg-slate-200 dark:bg-slate-800 pointer-events-none"
            />

            {PIPELINE_STAGES.map((stage, idx) => {
              const selected = previewStage === stage.id;
              return (
                <motion.button
                  key={stage.id}
                  type="button"
                  onClick={() => setPreviewStage(stage.id)}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: 0.32,
                    delay: 0.05 * idx,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  whileHover={{ x: 3 }}
                  className={`relative w-full text-left flex items-start gap-4 p-3.5 rounded-xl border transition-colors duration-150 cursor-pointer ${
                    selected
                      ? 'border-blue-300 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-950/25'
                      : 'border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-200 dark:hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`relative z-10 font-mono text-xs font-semibold w-7 h-7 rounded-full border flex items-center justify-center shrink-0 tabular-nums transition-colors duration-150 ${
                      selected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {stage.stepNumber}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {stage.title}
                      </h3>
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        {selected ? 'Selected' : stage.shortTitle}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {stage.description}
                    </p>
                    <AnimatePresence initial={false}>
                      {selected && (
                        <motion.p
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16 }}
                          className="mt-2 pt-2 border-t border-blue-200/60 dark:border-blue-900/50 text-xs text-blue-800 dark:text-blue-300 font-medium"
                        >
                          Deliverable: {STAGE_OUTPUT_PREVIEWS[stage.id]}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>

        <p className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-400 dark:text-slate-500">
          Ready · Configure your topic on the left or run the Pakistan EV sample to execute all six stages live.
        </p>
      </motion.section>
    );
  }

  const completedCount = PIPELINE_STAGES.filter(
    (s) => session.stages[s.id].status === 'completed'
  ).length;
  const progressRatio = completedCount / PIPELINE_STAGES.length;
  const plannerDoneOnly =
    session.stages.planner.status === 'completed' &&
    session.stages.web_research.status === 'pending' &&
    session.status !== 'running';

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 shadow-xs"
    >
      {/* Pipeline Header */}
      <div className="pb-5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              {session.topic}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{session.market || 'Global'}</span>
              <span aria-hidden="true">·</span>
              <span>{session.depth === 'deep' ? 'Deep Research' : 'Standard Research'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                <AnimatedNumber value={completedCount} />/{PIPELINE_STAGES.length} stages
              </span>
              {session.status === 'running' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-medium">
                    {elapsedSec}s elapsed
                  </span>
                </>
              )}
              {session.status === 'completed' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    Complete
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {plannerDoneOnly && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={onRunRemainingFromWeb}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Continue Web Research</span>
              </motion.button>
            )}
            {session.webResearch && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={onOpenSources}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Sources (<AnimatedNumber value={session.webResearch.sources.length} />)
                </span>
              </motion.button>
            )}
            {session.drafting && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={onOpenReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>View Report</span>
              </motion.button>
            )}
          </div>
        </div>

        {/* GPU-composited Progress Bar with Active Shimmer */}
        <div className="relative mt-4 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: Math.max(progressRatio, session.status === 'running' ? 0.08 : 0) }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'left' }}
            className={`relative h-full w-full overflow-hidden ${
              session.status === 'failed'
                ? 'bg-red-500'
                : session.status === 'completed'
                  ? 'bg-emerald-600'
                  : 'bg-blue-600'
            }`}
          >
            {session.status === 'running' && (
              <div className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-shimmer-sweep" />
            )}
          </motion.div>
        </div>
      </div>

      {/* Error Alert Banner with Retry */}
      <AnimatePresence>
        {session.status === 'failed' && session.errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="mt-5 p-4 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-red-900 dark:text-red-200">
                  Stage interrupted
                </p>
                <p className="mt-0.5 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                  {session.errorMessage}
                </p>
              </div>
            </div>
            {session.failedStage && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onRetryFromStage(session.failedStage!)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry Stage</span>
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Six-Stage Animated Timeline */}
      <div className="relative mt-5 space-y-3">
        {/* Vertical Spine Track & Live Fill */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute left-[31px] top-7 bottom-7 w-[2px] bg-slate-100 dark:bg-slate-800 pointer-events-none rounded-full overflow-hidden"
        >
          <motion.div
            initial={{ scaleY: 0 }}
            animate={{ scaleY: progressRatio }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'top' }}
            className={`w-full h-full ${
              session.status === 'failed'
                ? 'bg-red-400'
                : session.status === 'completed'
                  ? 'bg-emerald-500'
                  : 'bg-blue-500'
            }`}
          />
        </div>

        {PIPELINE_STAGES.map((stage, index) => {
          const st = session.stages[stage.id];
          const isExpanded = expandedStage === stage.id;
          const canExpand = st.status === 'completed' || st.status === 'failed';

          return (
            <motion.div
              key={stage.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.045, ease: [0.16, 1, 0.3, 1] }}
              whileHover={canExpand ? { y: -1 } : undefined}
              className={`relative overflow-hidden rounded-xl border transition-colors duration-200 ${
                st.status === 'running'
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50/45 dark:bg-blue-950/25 shadow-xs'
                  : st.status === 'completed'
                    ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    : st.status === 'failed'
                      ? 'border-red-200 dark:border-red-900 bg-red-50/30 dark:bg-red-950/20'
                      : 'border-slate-100 dark:border-slate-800/70 bg-slate-50/50 dark:bg-slate-950/40'
              }`}
            >
              {/* Active Stage Background Shimmer Sweep */}
              {st.status === 'running' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-blue-400/10 dark:via-blue-400/15 to-transparent animate-shimmer-sweep"
                />
              )}

              <button
                type="button"
                disabled={!canExpand}
                onClick={() => setExpandedStage(isExpanded ? null : stage.id)}
                className={`relative z-10 w-full px-4 py-3.5 flex items-center justify-between gap-4 text-left ${
                  canExpand ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {/* Status Indicator Node */}
                  <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
                    {st.status === 'running' && (
                      <>
                        <motion.span
                          animate={{ scale: [1, 1.42], opacity: [0.45, 0] }}
                          transition={{ repeat: Infinity, duration: 1.4, ease: 'easeOut' }}
                          className="absolute inset-0.5 rounded-full border border-blue-500 dark:border-blue-400"
                        />
                        <motion.span
                          animate={{ rotate: 360 }}
                          transition={{ repeat: Infinity, duration: 0.9, ease: 'linear' }}
                          className="relative z-10 w-7 h-7 rounded-full border-2 border-blue-200 dark:border-blue-900 border-t-blue-600 dark:border-t-blue-400 bg-white dark:bg-slate-900 block"
                        />
                      </>
                    )}
                    {st.status === 'completed' && (
                      <motion.span
                        initial={{ scale: 0.55, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        className="relative z-10 w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-3.5 h-3.5"
                          aria-hidden="true"
                        >
                          <motion.path
                            d="M5 13l4 4L19 7"
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 0.28, delay: 0.08, ease: 'easeOut' }}
                          />
                        </svg>
                      </motion.span>
                    )}
                    {st.status === 'failed' && (
                      <motion.span
                        initial={{ scale: 0.7, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="relative z-10 w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center"
                      >
                        <AlertCircle className="w-4 h-4" aria-hidden="true" />
                      </motion.span>
                    )}
                    {st.status === 'pending' && (
                      <span className="relative z-10 w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 font-mono text-xs font-medium flex items-center justify-center tabular-nums">
                        {stage.stepNumber}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-semibold truncate ${
                          st.status === 'pending'
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {stage.title}
                      </span>
                      {st.durationMs !== undefined && st.status === 'completed' && (
                        <motion.span
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0"
                        >
                          {formatDuration(st.durationMs)}
                        </motion.span>
                      )}
                    </div>
                    <p
                      className={`text-xs truncate mt-0.5 ${
                        st.status === 'completed'
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : st.status === 'running'
                            ? 'text-blue-700 dark:text-blue-300 font-medium'
                            : st.status === 'failed'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {st.status === 'running'
                        ? 'Processing stage with live search & Groq analysis...'
                        : st.summary || stage.description}
                    </p>
                  </div>
                </div>

                {canExpand && (
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              {/* Expandable Stage Output Drawer */}
              <AnimatePresence initial={false}>
                {isExpanded && st.status === 'completed' && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="relative z-10 px-4 pb-4 pt-2.5 border-t border-slate-100 dark:border-slate-800/80"
                  >
                    <StageDetails
                      stageId={stage.id}
                      session={session}
                      onOpenReport={onOpenReport}
                      onOpenSources={onOpenSources}
                      onOpenCompetitorMatrix={() => setIsMatrixOpen(true)}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>

      {/* Completion Action Footer */}
      <AnimatePresence>
        {session.status === 'completed' && session.drafting && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Research brief complete.
              </span>{' '}
              <span className="font-mono tabular-nums">
                {session.drafting.wordCount} words
              </span>{' '}
              across{' '}
              <span className="font-mono tabular-nums">
                {session.webResearch?.sources.length ?? 0} verified sources
              </span>
              .
            </div>
            <div className="flex items-center gap-2.5">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={onOpenSources}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Inspect Sources
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={onOpenReport}
                className="group inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer shadow-xs"
              >
                <span>Open Full Briefing</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {session.synthesis && (
        <CompetitorComparisonModal
          isOpen={isMatrixOpen}
          onClose={() => setIsMatrixOpen(false)}
          topic={session.topic}
          synthesis={session.synthesis}
          verification={session.verification}
          webResearch={session.webResearch}
          onInspectSource={onInspectSource}
        />
      )}
    </motion.section>
  );
}

function StageDetails({
  stageId,
  session,
  onOpenReport,
  onOpenSources,
  onOpenCompetitorMatrix,
}: {
  stageId: StageId;
  session: ResearchSession;
  onOpenReport: () => void;
  onOpenSources: () => void;
  onOpenCompetitorMatrix: () => void;
}) {
  if (stageId === 'planner' && session.planner) {
    return (
      <div className="space-y-4 text-xs">
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
          {session.planner.objective}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
              Sub-Questions ({session.planner.subQuestions.length})
            </h4>
            <ul className="space-y-2">
              {session.planner.subQuestions.map((sq, i) => (
                <motion.li
                  key={sq.id}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, delay: i * 0.03 }}
                  className="text-slate-600 dark:text-slate-300 leading-relaxed"
                >
                  <span className="font-mono text-slate-400 mr-1.5">{String(i + 1).padStart(2, '0')}.</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{sq.dimension}:</span>{' '}
                  {sq.question}
                </motion.li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
              Search Queries ({session.planner.searchQueries.length})
            </h4>
            <ul className="space-y-1.5">
              {session.planner.searchQueries.map((q, i) => (
                <motion.li
                  key={q.id}
                  initial={{ opacity: 0, x: 4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, delay: i * 0.03 }}
                  className="font-mono text-[11px] px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {q.query}
                </motion.li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  if (stageId === 'web_research' && session.webResearch) {
    return (
      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
          <span>
            Engine: <strong className="font-medium text-slate-800 dark:text-slate-200">{session.webResearch.provider}</strong>
          </span>
          <button
            type="button"
            onClick={onOpenSources}
            className="text-blue-600 dark:text-blue-400 font-medium hover:underline cursor-pointer"
          >
            Inspect all {session.webResearch.sources.length} sources →
          </button>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/70 dark:border-slate-800 rounded-lg overflow-hidden">
          {session.webResearch.sources.slice(0, 5).map((src, i) => (
            <motion.div
              key={src.id}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: i * 0.04 }}
              className="px-3 py-2 flex items-center justify-between gap-3 bg-slate-50/40 dark:bg-slate-950/30 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="min-w-0">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 truncate block"
                >
                  [{src.index}] {src.title}
                </a>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {src.domain} · {src.reliability}
                </span>
              </div>
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${src.title}`}
                className="text-slate-400 hover:text-blue-600 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </motion.div>
          ))}
        </div>
      </div>
    );
  }

  if (stageId === 'verification' && session.verification) {
    return (
      <div className="space-y-4 text-xs">
        <VerificationCharts
          verification={session.verification}
          webResearch={session.webResearch}
          compact
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {session.verification.metrics.slice(0, 4).map((m, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, delay: idx * 0.04 }}
              className="p-3 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40"
            >
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.label}</div>
              <div className="mt-1 font-display text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {m.value}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                {m.timeframe} · Source [{m.sourceIndex}] · {m.confidence}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    );
  }

  if (stageId === 'synthesis' && session.synthesis) {
    return (
      <div className="space-y-3 text-xs">
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
          {session.synthesis.policyEnvironment}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Key Drivers</h4>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300">
              {session.synthesis.marketDrivers.slice(0, 3).map((d, i) => (
                <li key={i}>• {d.title}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Mapped Players</h4>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300">
              {session.synthesis.competitiveLandscape.slice(0, 4).map((p, i) => (
                <li key={i}>• {p.name} ({p.category})</li>
              ))}
            </ul>
          </div>
        </div>
        {session.synthesis.competitiveLandscape.length >= 2 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenCompetitorMatrix}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Compare Players Side-by-Side</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (stageId === 'drafting' && session.drafting) {
    return (
      <div className="space-y-3 text-xs">
        <div className="font-semibold text-slate-900 dark:text-slate-100">
          {session.drafting.headline}
        </div>
        <ul className="space-y-1 text-slate-600 dark:text-slate-300">
          {session.drafting.sections.map((sec) => (
            <li key={sec.id}>
              <span className="font-mono text-slate-400 mr-1.5">{sec.number}.</span>
              {sec.title}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onOpenReport}
          className="text-blue-600 dark:text-blue-400 font-medium hover:underline cursor-pointer"
        >
          Read full report →
        </button>
      </div>
    );
  }

  if (stageId === 'briefing' && session.briefing) {
    return (
      <div className="space-y-3 text-xs">
        <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
          {session.briefing.executiveSummary}
        </p>
        <button
          type="button"
          onClick={onOpenReport}
          className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
        >
          <span>Open Executive Briefing & Charts</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    );
  }

  return null;
}
