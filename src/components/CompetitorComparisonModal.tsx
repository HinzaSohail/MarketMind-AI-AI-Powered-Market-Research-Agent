import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  MarketPlayer,
  SynthesisOutput,
  VerificationOutput,
  WebResearchOutput,
} from '../types/research';

interface CompetitorComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  topic: string;
  synthesis: SynthesisOutput;
  verification?: VerificationOutput;
  webResearch?: WebResearchOutput;
  initialSelectedNames?: string[];
  onInspectSource: (sourceIndex: number) => void;
}

interface ComputedPlayerIntel {
  player: MarketPlayer;
  meanCredibility: number | null;
  meanDomainAuthority: number | null;
  verifiedClaimsCount: number;
  linkedClaims: { claim: string; status: string }[];
  linkedMetrics: { label: string; value: string; timeframe: string }[];
  linkedDrivers: string[];
  linkedDomains: { index: number; domain: string }[];
}

export function CompetitorComparisonModal({
  isOpen,
  onClose,
  topic,
  synthesis,
  verification,
  webResearch,
  initialSelectedNames,
  onInspectSource,
}: CompetitorComparisonModalProps) {
  const players = synthesis.competitiveLandscape;
  const [selectedNames, setSelectedNames] = useState<string[]>(() =>
    initialSelectedNames && initialSelectedNames.length >= 2
      ? initialSelectedNames.slice(0, 4)
      : players.slice(0, Math.min(3, players.length)).map((p) => p.name)
  );
  const [copied, setCopied] = useState(false);

  // Sync defaults when modal opens or dataset changes
  useEffect(() => {
    if (!isOpen) return;
    if (initialSelectedNames && initialSelectedNames.length >= 2) {
      setSelectedNames(initialSelectedNames.slice(0, 4));
    } else {
      setSelectedNames(players.slice(0, Math.min(3, players.length)).map((p) => p.name));
    }
  }, [isOpen, players, initialSelectedNames]);

  // Escape key to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const togglePlayer = (name: string) => {
    setSelectedNames((prev) => {
      if (prev.includes(name)) {
        if (prev.length <= 2) return prev; // keep at least 2 for side-by-side comparison
        return prev.filter((n) => n !== name);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), name];
      }
      return [...prev, name];
    });
  };

  const comparedIntel = useMemo<ComputedPlayerIntel[]>(() => {
    const selectedPlayers = players.filter((p) => selectedNames.includes(p.name));
    const audits = verification?.sourceAudits ?? [];
    const claims = verification?.verifiedClaims ?? [];
    const metrics = verification?.metrics ?? [];
    const sources = webResearch?.sources ?? [];

    return selectedPlayers.map((player) => {
      const idxSet = new Set(player.sourceIndices);
      const nameLower = player.name.toLowerCase();

      const matchedAudits = audits.filter((a) => idxSet.has(a.sourceIndex));
      const meanCredibility =
        matchedAudits.length > 0
          ? Math.round(
              matchedAudits.reduce((s, a) => s + a.credibilityScore, 0) / matchedAudits.length
            )
          : null;
      const meanDomainAuthority =
        matchedAudits.length > 0
          ? Math.round(
              matchedAudits.reduce((s, a) => s + a.domainAuthority, 0) / matchedAudits.length
            )
          : null;

      const linkedClaims = claims
        .filter(
          (c) =>
            c.claim.toLowerCase().includes(nameLower) ||
            c.sourceIndices.some((i) => idxSet.has(i))
        )
        .slice(0, 3)
        .map((c) => ({ claim: c.claim, status: c.status }));

      const verifiedClaimsCount = linkedClaims.filter((c) => c.status === 'Verified').length;

      const linkedMetrics = metrics
        .filter(
          (m) =>
            m.label.toLowerCase().includes(nameLower) ||
            m.unitOrContext.toLowerCase().includes(nameLower) ||
            idxSet.has(m.sourceIndex)
        )
        .slice(0, 3)
        .map((m) => ({ label: m.label, value: m.value, timeframe: m.timeframe }));

      const linkedDrivers = synthesis.marketDrivers
        .filter((d) => d.sourceIndices.some((i) => idxSet.has(i)))
        .slice(0, 2)
        .map((d) => d.title);

      const linkedDomains = player.sourceIndices.map((idx) => {
        const src = sources.find((s) => s.index === idx);
        return { index: idx, domain: src?.domain || `Source ${idx}` };
      });

      return {
        player,
        meanCredibility,
        meanDomainAuthority,
        verifiedClaimsCount,
        linkedClaims,
        linkedMetrics,
        linkedDrivers,
        linkedDomains,
      };
    });
  }, [players, selectedNames, verification, webResearch, synthesis.marketDrivers]);

  const handleCopyMatrix = async () => {
    if (comparedIntel.length === 0) return;
    const headers = ['Dimension', ...comparedIntel.map((c) => c.player.name)];
    const rows = [
      ['Segment', ...comparedIntel.map((c) => c.player.category)],
      ['Positioning', ...comparedIntel.map((c) => c.player.positioning)],
      ['Key Move', ...comparedIntel.map((c) => c.player.keyMove)],
      [
        'Mean Credibility',
        ...comparedIntel.map((c) =>
          c.meanCredibility !== null ? `${c.meanCredibility}/100` : 'N/A'
        ),
      ],
      [
        'Mean Domain Authority',
        ...comparedIntel.map((c) =>
          c.meanDomainAuthority !== null ? `${c.meanDomainAuthority}/100` : 'N/A'
        ),
      ],
      [
        'Sources',
        ...comparedIntel.map((c) => c.player.sourceIndices.map((i) => `[${i}]`).join(' ')),
      ],
    ];
    const md = [
      `## Competitor Comparison Matrix — ${topic}`,
      '',
      `| ${headers.join(' | ')} |`,
      `| ${headers.map(() => '---').join(' | ')} |`,
      ...rows.map((r) => `| ${r.join(' | ')} |`),
    ].join('\n');

    await navigator.clipboard.writeText(md);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="competitor-matrix-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Modal Surface */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-6xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id="competitor-matrix-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-slate-50"
                >
                  Competitor Comparison Matrix
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {topic} · Cross-referenced with synthesis positioning and source verification audits
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyMatrix}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy Matrix'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close comparison matrix"
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Interactive Competitor Selector Bar */}
            <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                Compare (2–4 players):
              </span>
              {players.map((p) => {
                const isSelected = selectedNames.includes(p.name);
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => togglePlayer(p.name)}
                    className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-500'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>

            {/* Comparison Matrix Table */}
            <div className="flex-1 overflow-auto p-6">
              {comparedIntel.length < 2 ? (
                <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  At least 2 competitors are required for a side-by-side comparison.
                </div>
              ) : (
                <table className="w-full text-left border-collapse border border-slate-200 dark:border-slate-800 text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-3.5 px-4 font-semibold text-slate-500 dark:text-slate-400 w-44 align-top">
                        Comparison Dimension
                      </th>
                      {comparedIntel.map((item) => (
                        <th
                          key={item.player.name}
                          className="py-3.5 px-4 align-top border-l border-slate-200 dark:border-slate-800 min-w-[220px]"
                        >
                          <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
                            {item.player.name}
                          </div>
                          <div className="mt-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400">
                            {item.player.category}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {/* Row 1: Market Positioning */}
                    <tr>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300 align-top bg-slate-50/40 dark:bg-slate-950/30">
                        Market Positioning
                      </td>
                      {comparedIntel.map((item) => (
                        <td
                          key={item.player.name}
                          className="py-3.5 px-4 text-slate-700 dark:text-slate-300 leading-relaxed align-top border-l border-slate-200 dark:border-slate-800"
                        >
                          {item.player.positioning}
                        </td>
                      ))}
                    </tr>

                    {/* Row 2: Key Strategic Move */}
                    <tr>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300 align-top bg-slate-50/40 dark:bg-slate-950/30">
                        Key Strategic Move
                      </td>
                      {comparedIntel.map((item) => (
                        <td
                          key={item.player.name}
                          className="py-3.5 px-4 text-slate-800 dark:text-slate-200 leading-relaxed align-top border-l border-slate-200 dark:border-slate-800"
                        >
                          {item.player.keyMove}
                        </td>
                      ))}
                    </tr>

                    {/* Row 3: Source Credibility & Domain Authority */}
                    <tr>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300 align-top bg-slate-50/40 dark:bg-slate-950/30">
                        Evidence Credibility & DA
                      </td>
                      {comparedIntel.map((item) => (
                        <td
                          key={item.player.name}
                          className="py-3.5 px-4 align-top border-l border-slate-200 dark:border-slate-800 space-y-2.5"
                        >
                          {item.meanCredibility !== null ? (
                            <>
                              <div>
                                <div className="flex justify-between text-[11px] mb-1">
                                  <span className="text-slate-500 dark:text-slate-400">
                                    Mean Credibility
                                  </span>
                                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                    {item.meanCredibility}/100
                                  </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <motion.div
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: item.meanCredibility / 100 }}
                                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                    style={{ transformOrigin: 'left' }}
                                    className="h-full w-full bg-emerald-600 rounded-full"
                                  />
                                </div>
                              </div>

                              <div>
                                <div className="flex justify-between text-[11px] mb-1">
                                  <span className="text-slate-500 dark:text-slate-400">
                                    Domain Authority
                                  </span>
                                  <span className="font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                                    {item.meanDomainAuthority}/100
                                  </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <motion.div
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: (item.meanDomainAuthority ?? 0) / 100 }}
                                    transition={{ duration: 0.45, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                                    style={{ transformOrigin: 'left' }}
                                    className="h-full w-full bg-blue-600 rounded-full"
                                  />
                                </div>
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-400 italic">
                              Verification audit unavailable
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>

                    {/* Row 4: Corroborated Claims */}
                    <tr>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300 align-top bg-slate-50/40 dark:bg-slate-950/30">
                        Verified Evidence Claims
                      </td>
                      {comparedIntel.map((item) => (
                        <td
                          key={item.player.name}
                          className="py-3.5 px-4 align-top border-l border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          {item.linkedClaims.length > 0 ? (
                            item.linkedClaims.map((c, idx) => (
                              <div key={idx} className="leading-relaxed">
                                <span
                                  className={`font-semibold mr-1.5 ${
                                    c.status === 'Verified'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {c.status}:
                                </span>
                                <span className="text-slate-600 dark:text-slate-300">{c.claim}</span>
                              </div>
                            ))
                          ) : (
                            <span className="text-slate-400">No direct claim overlap</span>
                          )}
                        </td>
                      ))}
                    </tr>

                    {/* Row 5: Linked Quantitative Metrics */}
                    <tr>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300 align-top bg-slate-50/40 dark:bg-slate-950/30">
                        Linked Metrics
                      </td>
                      {comparedIntel.map((item) => (
                        <td
                          key={item.player.name}
                          className="py-3.5 px-4 align-top border-l border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          {item.linkedMetrics.length > 0 ? (
                            item.linkedMetrics.map((m, idx) => (
                              <div key={idx}>
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                                  {m.value}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {m.label} · {m.timeframe}
                                </div>
                              </div>
                            ))
                          ) : (
                            <span className="text-slate-400">No direct metric attributed</span>
                          )}
                        </td>
                      ))}
                    </tr>

                    {/* Row 6: Aligned Growth Catalysts */}
                    <tr>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300 align-top bg-slate-50/40 dark:bg-slate-950/30">
                        Aligned Catalysts
                      </td>
                      {comparedIntel.map((item) => (
                        <td
                          key={item.player.name}
                          className="py-3.5 px-4 align-top border-l border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          {item.linkedDrivers.length > 0 ? (
                            <ul className="space-y-1">
                              {item.linkedDrivers.map((d, i) => (
                                <li key={i}>• {d}</li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-slate-400">General market exposure</span>
                          )}
                        </td>
                      ))}
                    </tr>

                    {/* Row 7: Grounded Sources */}
                    <tr>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300 align-top bg-slate-50/40 dark:bg-slate-950/30">
                        Attributed Sources
                      </td>
                      {comparedIntel.map((item) => (
                        <td
                          key={item.player.name}
                          className="py-3.5 px-4 align-top border-l border-slate-200 dark:border-slate-800"
                        >
                          <div className="flex flex-wrap gap-x-3 gap-y-1">
                            {item.linkedDomains.map((src) => (
                              <button
                                key={src.index}
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectSource(src.index);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                <span className="font-mono font-semibold">[{src.index}]</span>
                                <span>{src.domain}</span>
                              </button>
                            ))}
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
