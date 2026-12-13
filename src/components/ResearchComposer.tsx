import { ArrowRight, Moon, RotateCcw, Square, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import type { ResearchDepth } from '../types/research';

export interface ResearchPreset {
  label: string;
  topic: string;
  market: string;
  focusNotes: string;
}

export const RESEARCH_PRESETS: ResearchPreset[] = [
  {
    label: 'EV Market · Pakistan',
    topic: 'Electric vehicle market in Pakistan',
    market: 'Pakistan',
    focusNotes: 'NEVP policy incentives, 2-wheeler vs 4-wheeler adoption, charging infrastructure, and local assembly players.',
  },
  {
    label: 'Solar Microgrids · Kenya',
    topic: 'Solar microgrid adoption and energy access in Kenya',
    market: 'Kenya',
    focusNotes: 'Off-grid tariff regulations, pay-as-you-go financing, and rural commercial demand.',
  },
  {
    label: 'Instant Payments · Indonesia',
    topic: 'QRIS digital payments and fintech lending in Indonesia',
    market: 'Indonesia',
    focusNotes: 'SME merchant adoption, central bank interoperability mandates, and competitive landscape.',
  },
];

interface ResearchComposerProps {
  topic: string;
  market: string;
  focusNotes: string;
  depth: ResearchDepth;
  isRunning: boolean;
  isDark: boolean;
  topicInputRef: React.RefObject<HTMLInputElement | null>;
  onTopicChange: (val: string) => void;
  onMarketChange: (val: string) => void;
  onFocusNotesChange: (val: string) => void;
  onDepthChange: (val: ResearchDepth) => void;
  onStartFullResearch: () => void;
  onRunPlannerOnly: () => void;
  onStopResearch: () => void;
  onResetComposer: () => void;
  onToggleTheme: () => void;
  onApplyPreset: (preset: ResearchPreset) => void;
}

export function ResearchComposer({
  topic,
  market,
  focusNotes,
  depth,
  isRunning,
  isDark,
  topicInputRef,
  onTopicChange,
  onMarketChange,
  onFocusNotesChange,
  onDepthChange,
  onStartFullResearch,
  onRunPlannerOnly,
  onStopResearch,
  onResetComposer,
  onToggleTheme,
  onApplyPreset,
}: ResearchComposerProps) {
  const canSubmit = topic.trim().length >= 3 && !isRunning;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (canSubmit) {
      onStartFullResearch();
    }
  };

  return (
    <motion.aside
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7"
    >
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Configure Research Brief
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Define your subject and target geography to run all six live intelligence stages.
          </p>
        </div>
        <motion.button
          type="button"
          onClick={onToggleTheme}
          whileTap={{ scale: 0.92 }}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <motion.span
            key={isDark ? 'sun' : 'moon'}
            initial={{ rotate: -45, opacity: 0, scale: 0.8 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            transition={{ duration: 0.2 }}
            className="block"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </motion.span>
        </motion.button>
      </div>

      {/* Quick Presets */}
      <div className="mb-6">
        <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
          Sample Research Templates
        </span>
        <div className="flex flex-wrap gap-2">
          {RESEARCH_PRESETS.map((preset) => {
            const active = topic.trim().toLowerCase() === preset.topic.toLowerCase();
            return (
              <motion.button
                key={preset.label}
                type="button"
                disabled={isRunning}
                whileHover={!isRunning ? { y: -1 } : undefined}
                whileTap={!isRunning ? { scale: 0.97 } : undefined}
                onClick={() => onApplyPreset(preset)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {preset.label}
              </motion.button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleFormSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="research-topic"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
          >
            Research Topic
          </label>
          <input
            ref={topicInputRef}
            id="research-topic"
            type="text"
            value={topic}
            onChange={(e) => onTopicChange(e.target.value)}
            disabled={isRunning}
            placeholder="e.g., Electric vehicle market in Pakistan"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-shadow disabled:opacity-60"
            required
          />
        </div>

        <div>
          <label
            htmlFor="research-market"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
          >
            Target Market / Geography
          </label>
          <input
            id="research-market"
            type="text"
            value={market}
            onChange={(e) => onMarketChange(e.target.value)}
            disabled={isRunning}
            placeholder="e.g., Pakistan, Southeast Asia, Global"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-shadow disabled:opacity-60"
          />
        </div>

        <div>
          <label
            htmlFor="research-focus"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
          >
            Analytical Focus (Optional)
          </label>
          <textarea
            id="research-focus"
            rows={3}
            value={focusNotes}
            onChange={(e) => onFocusNotesChange(e.target.value)}
            disabled={isRunning}
            placeholder="Specific policy frameworks, competitor segments, pricing dynamics, or timeline constraints..."
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-shadow resize-none disabled:opacity-60"
          />
        </div>

        {/* Depth Segmented Control */}
        <div>
          <span className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
            Pipeline Depth
          </span>
          <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/60">
            {(['standard', 'deep'] as const).map((option) => {
              const selected = depth === option;
              return (
                <button
                  key={option}
                  type="button"
                  disabled={isRunning}
                  onClick={() => onDepthChange(option)}
                  className={`relative py-2 px-3 text-xs font-semibold rounded-md transition-colors duration-150 cursor-pointer whitespace-nowrap disabled:cursor-not-allowed ${
                    selected
                      ? 'text-slate-900 dark:text-slate-50'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {selected && (
                    <motion.div
                      layoutId="depth-pill-bg"
                      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                      className="absolute inset-0 bg-white dark:bg-slate-900 rounded-md shadow-xs"
                    />
                  )}
                  <span className="relative z-10">
                    {option === 'standard' ? 'Standard · 4 Queries' : 'Deep · 6 Queries'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Row */}
        <div className="pt-2 flex flex-col gap-3">
          {!isRunning ? (
            <motion.button
              type="submit"
              disabled={!canSubmit}
              whileHover={canSubmit ? { y: -1 } : undefined}
              whileTap={canSubmit ? { scale: 0.985 } : undefined}
              className="group w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors duration-150 cursor-pointer shadow-xs"
            >
              <span>Start Research</span>
              <ArrowRight
                className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </motion.button>
          ) : (
            <button
              type="button"
              onClick={onStopResearch}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 hover:bg-red-100 dark:hover:bg-red-950 rounded-lg transition-colors duration-150 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Stop Pipeline</span>
            </button>
          )}

          <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800/80">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={onRunPlannerOnly}
              className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 cursor-pointer transition-colors"
            >
              Run Planner Stage Only
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={onResetComposer}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      </form>
    </motion.aside>
  );
}
