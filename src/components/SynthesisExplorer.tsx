import { useMemo, useState } from 'react';
import { Columns2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  SynthesisOutput,
  VerificationOutput,
  WebResearchOutput,
} from '../types/research';
import { CompetitorComparisonModal } from './CompetitorComparisonModal';

interface SynthesisExplorerProps {
  topic: string;
  synthesis: SynthesisOutput;
  verification?: VerificationOutput;
  webResearch?: WebResearchOutput;
  onInspectSource: (sourceIndex: number) => void;
}

type SynthesisTab = 'drivers' | 'barriers' | 'players';

export function SynthesisExplorer({
  topic,
  synthesis,
  verification,
  webResearch,
  onInspectSource,
}: SynthesisExplorerProps) {
  const [activeTab, setActiveTab] = useState<SynthesisTab>('drivers');
  const [playerCategory, setPlayerCategory] = useState<string>('All');
  const [isMatrixOpen, setIsMatrixOpen] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of synthesis.competitiveLandscape) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set)];
  }, [synthesis.competitiveLandscape]);

  const filteredPlayers = useMemo(() => {
    if (playerCategory === 'All') return synthesis.competitiveLandscape;
    return synthesis.competitiveLandscape.filter((p) => p.category === playerCategory);
  }, [synthesis.competitiveLandscape, playerCategory]);

  const tabs: { id: SynthesisTab; label: string; count: number }[] = [
    { id: 'drivers', label: 'Growth Drivers', count: synthesis.marketDrivers.length },
    { id: 'barriers', label: 'Barriers & Risks', count: synthesis.barriersAndRisks.length },
    {
      id: 'players',
      label: 'Competitive Landscape',
      count: synthesis.competitiveLandscape.length,
    },
  ];

  const canCompare = synthesis.competitiveLandscape.length >= 2;

  return (
    <>
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              Market Synthesis & Competitive Matrix
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {synthesis.policyEnvironment}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {canCompare && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => setIsMatrixOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Compare Matrix</span>
              </motion.button>
            )}

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-slate-900 dark:text-slate-50'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="synthesis-tab-bg"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute inset-0 bg-white dark:bg-slate-900 rounded-md shadow-xs"
                      />
                    )}
                    <span className="relative z-10">
                      {tab.label} ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {activeTab === 'drivers' && (
            <motion.div
              key="tab-drivers"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {synthesis.marketDrivers.map((driver, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.22, delay: idx * 0.04 }}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-2"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {driver.title}
                    </h3>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        driver.impact === 'High'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      {driver.impact} Impact
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {driver.description}
                  </p>
                  {driver.sourceIndices.length > 0 && (
                    <div className="pt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>Sources:</span>
                      {driver.sourceIndices.map((sIdx) => (
                        <button
                          key={sIdx}
                          type="button"
                          onClick={() => onInspectSource(sIdx)}
                          className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          [{sIdx}]
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              ))}
            </motion.div>
          )}

          {activeTab === 'barriers' && (
            <motion.div
              key="tab-barriers"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {synthesis.barriersAndRisks.map((barrier, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.22, delay: idx * 0.04 }}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-2"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {barrier.title}
                    </h3>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        barrier.severity === 'High'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {barrier.severity} Severity
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {barrier.description}
                  </p>
                  {barrier.sourceIndices.length > 0 && (
                    <div className="pt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>Sources:</span>
                      {barrier.sourceIndices.map((sIdx) => (
                        <button
                          key={sIdx}
                          type="button"
                          onClick={() => onInspectSource(sIdx)}
                          className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          [{sIdx}]
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              ))}
            </motion.div>
          )}

          {activeTab === 'players' && (
            <motion.div
              key="tab-players"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                {categories.length > 2 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {categories.map((cat) => {
                      const active = playerCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPlayerCategory(cat)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-500'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div />
                )}

                {canCompare && (
                  <button
                    type="button"
                    onClick={() => setIsMatrixOpen(true)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Open Side-by-Side Matrix →
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-4 font-semibold">Participant</th>
                      <th className="py-2.5 pr-4 font-semibold w-36">Segment</th>
                      <th className="py-2.5 pr-4 font-semibold">Market Positioning</th>
                      <th className="py-2.5 pr-4 font-semibold">Recent Strategic Move</th>
                      <th className="py-2.5 font-semibold w-24">Refs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredPlayers.map((player, idx) => (
                      <motion.tr
                        key={player.name}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, delay: idx * 0.03 }}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100 align-top">
                          {player.name}
                        </td>
                        <td className="py-3 pr-4 text-slate-600 dark:text-slate-300 align-top">
                          {player.category}
                        </td>
                        <td className="py-3 pr-4 text-slate-600 dark:text-slate-300 align-top leading-relaxed">
                          {player.positioning}
                        </td>
                        <td className="py-3 pr-4 text-slate-700 dark:text-slate-200 align-top leading-relaxed">
                          {player.keyMove}
                        </td>
                        <td className="py-3 align-top">
                          <div className="flex flex-wrap gap-1">
                            {player.sourceIndices.map((sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={() => onInspectSource(sIdx)}
                                className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                [{sIdx}]
                              </button>
                            ))}
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <CompetitorComparisonModal
        isOpen={isMatrixOpen}
        onClose={() => setIsMatrixOpen(false)}
        topic={topic}
        synthesis={synthesis}
        verification={verification}
        webResearch={webResearch}
        onInspectSource={onInspectSource}
      />
    </>
  );
}
