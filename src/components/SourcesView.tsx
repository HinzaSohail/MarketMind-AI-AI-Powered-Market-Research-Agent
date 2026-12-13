import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  ExternalLink,
  Filter,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { DomainRules, ResearchSession, WebSource } from '../types/research';
import { VerificationCharts } from './VerificationCharts';

interface SourcesViewProps {
  session: ResearchSession | null;
  highlightedSourceIndex: number | null;
  domainRules: DomainRules;
  isPipelineRunning: boolean;
  onUpdateDomainRules: (next: DomainRules) => void;
  onRerunWithDomainRules: () => void;
  onBackToPipeline: () => void;
}

type ReliabilityFilter = 'All' | WebSource['reliability'];
const FILTERS: ReliabilityFilter[] = ['All', 'Institutional', 'Primary', 'Industry', 'News'];

const SUGGESTED_WHITELIST = ['iea.org', 'reuters.com', 'worldbank.org', 'dawn.com'];
const SUGGESTED_BLACKLIST = ['reddit.com', 'quora.com', 'pinterest.com'];

export function normalizeDomainInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('?')[0]
    .trim();
}

export function domainMatchesList(domain: string, list: string[]): boolean {
  const cleanDomain = normalizeDomainInput(domain);
  return list.some((rule) => {
    const cleanRule = normalizeDomainInput(rule);
    if (!cleanRule) return false;
    return cleanDomain === cleanRule || cleanDomain.endsWith(`.${cleanRule}`);
  });
}

export function SourcesView({
  session,
  highlightedSourceIndex,
  domainRules,
  isPipelineRunning,
  onUpdateDomainRules,
  onRerunWithDomainRules,
  onBackToPipeline,
}: SourcesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [reliabilityFilter, setReliabilityFilter] = useState<ReliabilityFilter>('All');
  const [showRulesPanel, setShowRulesPanel] = useState(
    domainRules.whitelist.length > 0 || domainRules.blacklist.length > 0
  );
  const [showExcluded, setShowExcluded] = useState(false);
  const [whitelistInput, setWhitelistInput] = useState('');
  const [blacklistInput, setBlacklistInput] = useState('');

  const totalRulesCount = domainRules.whitelist.length + domainRules.blacklist.length;

  const addWhitelistDomain = (raw: string) => {
    const clean = normalizeDomainInput(raw);
    if (!clean) return;
    onUpdateDomainRules({
      whitelist: domainRules.whitelist.includes(clean)
        ? domainRules.whitelist
        : [...domainRules.whitelist, clean],
      blacklist: domainRules.blacklist.filter((d) => d !== clean),
    });
  };

  const addBlacklistDomain = (raw: string) => {
    const clean = normalizeDomainInput(raw);
    if (!clean) return;
    onUpdateDomainRules({
      whitelist: domainRules.whitelist.filter((d) => d !== clean),
      blacklist: domainRules.blacklist.includes(clean)
        ? domainRules.blacklist
        : [...domainRules.blacklist, clean],
    });
  };

  const removeWhitelistDomain = (domain: string) => {
    onUpdateDomainRules({
      ...domainRules,
      whitelist: domainRules.whitelist.filter((d) => d !== domain),
    });
  };

  const removeBlacklistDomain = (domain: string) => {
    onUpdateDomainRules({
      ...domainRules,
      blacklist: domainRules.blacklist.filter((d) => d !== domain),
    });
  };

  const sources = session?.webResearch?.sources ?? [];

  const { visibleSources, excludedByRulesCount } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let hiddenCount = 0;

    const list = sources.filter((src) => {
      const isBlacklisted =
        domainRules.blacklist.length > 0 && domainMatchesList(src.domain, domainRules.blacklist);
      const isNotWhitelisted =
        domainRules.whitelist.length > 0 && !domainMatchesList(src.domain, domainRules.whitelist);

      const ruleExcluded = isBlacklisted || isNotWhitelisted;
      if (ruleExcluded) {
        hiddenCount += 1;
        if (!showExcluded) return false;
      }

      const matchesType = reliabilityFilter === 'All' || src.reliability === reliabilityFilter;
      const matchesQuery =
        !q ||
        src.title.toLowerCase().includes(q) ||
        src.domain.toLowerCase().includes(q) ||
        src.queryMatched.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });

    return { visibleSources: list, excludedByRulesCount: hiddenCount };
  }, [sources, searchQuery, reliabilityFilter, domainRules, showExcluded]);

  const rulesPanel = (
    <AnimatePresence initial={false}>
      {showRulesPanel && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Real-Time Search Grounding Domain Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Whitelist prioritizes and restricts search grounding to trusted domains; blacklist excludes unwanted domains across live runs and this table.
              </p>
            </div>
            {totalRulesCount > 0 && (
              <button
                type="button"
                onClick={() => onUpdateDomainRules({ whitelist: [], blacklist: [] })}
                className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 transition-colors cursor-pointer"
              >
                Clear All Rules
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Whitelist Column */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="whitelist-domain-input"
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Domain Whitelist ({domainRules.whitelist.length})</span>
                </label>
                <span className="text-[11px] text-slate-400">Include only if set</span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addWhitelistDomain(whitelistInput);
                  setWhitelistInput('');
                }}
                className="flex gap-2"
              >
                <input
                  id="whitelist-domain-input"
                  type="text"
                  value={whitelistInput}
                  onChange={(e) => setWhitelistInput(e.target.value)}
                  placeholder="e.g., iea.org, reuters.com"
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={!whitelistInput.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Allow</span>
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {domainRules.whitelist.map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => removeWhitelistDomain(domain)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono font-medium rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                  >
                    <span>{domain}</span>
                    <X className="w-3 h-3 opacity-70" aria-hidden="true" />
                  </button>
                ))}
                {domainRules.whitelist.length === 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <span>Suggestions:</span>
                    {SUGGESTED_WHITELIST.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => addWhitelistDomain(d)}
                        className="font-mono hover:text-emerald-700 dark:hover:text-emerald-400 underline decoration-dotted cursor-pointer"
                      >
                        +{d}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Blacklist Column */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="blacklist-domain-input"
                  className="text-xs font-semibold text-red-700 dark:text-red-400 flex items-center gap-1.5"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Domain Blacklist ({domainRules.blacklist.length})</span>
                </label>
                <span className="text-[11px] text-slate-400">Always excluded</span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addBlacklistDomain(blacklistInput);
                  setBlacklistInput('');
                }}
                className="flex gap-2"
              >
                <input
                  id="blacklist-domain-input"
                  type="text"
                  value={blacklistInput}
                  onChange={(e) => setBlacklistInput(e.target.value)}
                  placeholder="e.g., reddit.com, quora.com"
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                />
                <button
                  type="submit"
                  disabled={!blacklistInput.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Block</span>
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {domainRules.blacklist.map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => removeBlacklistDomain(domain)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono font-medium rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors cursor-pointer"
                  >
                    <span>{domain}</span>
                    <X className="w-3 h-3 opacity-70" aria-hidden="true" />
                  </button>
                ))}
                {domainRules.blacklist.length === 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <span>Suggestions:</span>
                    {SUGGESTED_BLACKLIST.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => addBlacklistDomain(d)}
                        className="font-mono hover:text-red-700 dark:hover:text-red-400 underline decoration-dotted cursor-pointer"
                      >
                        -{d}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (!session || !session.webResearch) {
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10">
          <div className="text-center max-w-lg mx-auto">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
              No Web Sources Collected Yet
            </h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Pre-configure your domain whitelist or blacklist below before running the pipeline, or return to start research.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onBackToPipeline}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Return to Pipeline</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRulesPanel((p) => !p)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <Filter className="w-4 h-4" aria-hidden="true" />
                <span>Domain Rules ({totalRulesCount})</span>
              </button>
            </div>
          </div>
          {rulesPanel}
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-8"
    >
      {/* Header & Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Source Intelligence & Verification
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {session.topic} · {session.webResearch.sources.length} sources collected via{' '}
              {session.webResearch.provider}
              {session.webResearch.filteredOutCount
                ? ` · ${session.webResearch.filteredOutCount} blocked during search`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowRulesPanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                showRulesPanel || totalRulesCount > 0
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Filter className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Domain Rules{totalRulesCount > 0 ? ` (${totalRulesCount})` : ''}</span>
            </button>

            {session.planner && (
              <button
                type="button"
                disabled={isPipelineRunning}
                onClick={onRerunWithDomainRules}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Re-run Search with Rules</span>
              </button>
            )}
          </div>
        </div>

        {rulesPanel}

        {/* Search & Reliability Filter Row */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter sources or domains..."
                className="pl-9 pr-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 w-56"
              />
            </div>

            {excludedByRulesCount > 0 && (
              <button
                type="button"
                onClick={() => setShowExcluded((prev) => !prev)}
                className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
              >
                {showExcluded
                  ? `Hide ${excludedByRulesCount} rule-excluded`
                  : `${excludedByRulesCount} hidden by domain rules · Show`}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {FILTERS.map((filter) => {
              const active = reliabilityFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setReliabilityFilter(filter)}
                  className={`relative px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-slate-900 dark:text-slate-50'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="sources-filter-bg"
                      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                      className="absolute inset-0 bg-white dark:bg-slate-900 rounded-md shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{filter}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* High-Density Sources Table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 pr-4 w-14">Ref</th>
                <th className="py-3 pr-4">Source Title & URL</th>
                <th className="py-3 pr-4 w-44">Domain</th>
                <th className="py-3 pr-4 w-28">Classification</th>
                <th className="py-3 pr-4">Query Matched</th>
                <th className="py-3 w-24 text-right">Rules</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {visibleSources.map((src, idx) => {
                const isHighlighted = highlightedSourceIndex === src.index;
                const isWhitelisted = domainMatchesList(src.domain, domainRules.whitelist);
                const isBlacklisted = domainMatchesList(src.domain, domainRules.blacklist);

                return (
                  <motion.tr
                    key={src.id}
                    id={`source-row-${src.index}`}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.2,
                      delay: Math.min(idx * 0.025, 0.35),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`transition-colors duration-150 ${
                      isBlacklisted
                        ? 'opacity-50 bg-red-50/40 dark:bg-red-950/20'
                        : isHighlighted
                          ? 'bg-blue-50/80 dark:bg-blue-950/45'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3 pr-4 font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums align-top">
                      [{src.index}]
                    </td>
                    <td className="py-3 pr-4 align-top">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1.5"
                      >
                        <span>{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 opacity-60" aria-hidden="true" />
                      </a>
                      {(src.publishedDate || src.score !== undefined) && (
                        <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                          {[
                            src.publishedDate || '',
                            src.score !== undefined ? `Relevance ${Math.round(src.score * 100)}%` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-600 dark:text-slate-300 align-top">
                      {src.domain}
                    </td>
                    <td className="py-3 pr-4 text-slate-700 dark:text-slate-300 font-medium align-top">
                      {src.reliability}
                    </td>
                    <td className="py-3 pr-4 text-slate-500 dark:text-slate-400 align-top max-w-xs truncate">
                      {src.queryMatched}
                    </td>
                    <td className="py-3 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            isWhitelisted
                              ? removeWhitelistDomain(src.domain)
                              : addWhitelistDomain(src.domain)
                          }
                          title={isWhitelisted ? `Remove ${src.domain} from whitelist` : `Whitelist ${src.domain}`}
                          aria-label={isWhitelisted ? `Remove ${src.domain} from whitelist` : `Whitelist ${src.domain}`}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isWhitelisted
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            isBlacklisted
                              ? removeBlacklistDomain(src.domain)
                              : addBlacklistDomain(src.domain)
                          }
                          title={isBlacklisted ? `Unblock ${src.domain}` : `Blacklist ${src.domain}`}
                          aria-label={isBlacklisted ? `Unblock ${src.domain}` : `Blacklist ${src.domain}`}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isBlacklisted
                              ? 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400'
                              : 'text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                          }`}
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
              {visibleSources.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No sources match your current search or domain rules.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recharts Credibility & Domain Authority Breakdown */}
      {session.verification && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7">
          <div className="mb-5">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              Source Credibility & Domain Authority Breakdown
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Visual audit of source reliability tiers and domain authority across gathered citations
            </p>
          </div>
          <VerificationCharts
            verification={session.verification}
            webResearch={session.webResearch}
          />
        </section>
      )}

      {/* Extracted Metrics & Verification Audit */}
      {session.verification && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50 mb-4">
              Extracted Quantitative Metrics
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {session.verification.metrics.map((metric, idx) => (
                <div
                  key={idx}
                  className="py-3 first:pt-0 last:pb-0 flex items-baseline justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {metric.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {metric.unitOrContext} · {metric.timeframe} · [{metric.sourceIndex}]
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                      {metric.value}
                    </div>
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      {metric.confidence}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50 mb-4">
              Claim Verification Audit
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {session.verification.verifiedClaims.map((item, idx) => (
                <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-4">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                      {item.claim}
                    </p>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        item.status === 'Verified'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.status === 'Partial'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {item.note} · Sources: {item.sourceIndices.map((i) => `[${i}]`).join(' ')}
                  </p>
                </div>
              ))}
            </div>

            {session.verification.dataGaps.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                  Identified Public Data Gaps
                </h3>
                <ul className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {session.verification.dataGaps.map((gap, i) => (
                    <li key={i}>• {gap}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}
    </motion.div>
  );
}
