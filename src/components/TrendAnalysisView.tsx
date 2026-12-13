import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  Brush,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ResearchSession,
  TrendAnalysisOutput,
  TrendTimeframe,
} from '../types/research';
import { AnimatedNumber } from './AnimatedNumber';
import { RESEARCH_PRESETS } from './ResearchComposer';

interface TrendAnalysisViewProps {
  session: ResearchSession | null;
  trendData: TrendAnalysisOutput | null;
  isLoading: boolean;
  error: string | null;
  onGenerateTrends: (params: {
    topic: string;
    market: string;
    timeframe: TrendTimeframe;
    keywords?: string[];
  }) => void;
}

type ChartMode = 'volume' | 'momentum' | 'composite';

const SERIES_COLORS = ['#2563eb', '#16a34a', '#d97706', '#7c3aed'] as const;
const TIMEFRAMES: TrendTimeframe[] = ['6M', '12M', '24M'];

export function TrendAnalysisView({
  session,
  trendData,
  isLoading,
  error,
  onGenerateTrends,
}: TrendAnalysisViewProps) {
  const [topicInput, setTopicInput] = useState(session?.topic || '');
  const [marketInput, setMarketInput] = useState(session?.market || '');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [timeframe, setTimeframe] = useState<TrendTimeframe>(trendData?.timeframe ?? '12M');
  const [chartMode, setChartMode] = useState<ChartMode>('volume');
  const [showControls, setShowControls] = useState(false);
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (session?.topic) {
      setTopicInput(session.topic);
      setMarketInput(session.market || 'Global');
    }
  }, [session?.id, session?.topic, session?.market]);

  useEffect(() => {
    if (trendData?.timeframe) {
      setTimeframe(trendData.timeframe);
    }
    setHiddenKeys({});
  }, [trendData?.generatedAt, trendData?.timeframe]);

  const parsedCustomKeywords = () =>
    keywordsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);

  const handleRun = (targetTimeframe: TrendTimeframe = timeframe) => {
    const cleanTopic = (topicInput || session?.topic || '').trim();
    if (cleanTopic.length < 2) return;
    const cleanMarket = (marketInput || session?.market || 'Global').trim() || 'Global';
    const kws = parsedCustomKeywords();
    onGenerateTrends({
      topic: cleanTopic,
      market: cleanMarket,
      timeframe: targetTimeframe,
      keywords: kws.length > 0 ? kws : undefined,
    });
  };

  // Compute period-over-period % momentum per keyword for the Momentum Velocity chart mode
  const momentumSeries = useMemo(() => {
    if (!trendData) return [];
    return trendData.series.map((pt, idx) => {
      const prev = idx > 0 ? trendData.series[idx - 1] : null;
      const calcVel = (currVal: number | undefined, prevVal: number | undefined) => {
        if (currVal === undefined) return undefined;
        if (!prev || prevVal === undefined || prevVal === 0) return 0;
        return Math.round(((currVal - prevVal) / prevVal) * 1000) / 10;
      };
      return {
        period: pt.period,
        isoMonth: pt.isoMonth,
        momentumScore: pt.momentumScore,
        catalystNote: pt.catalystNote,
        kw1: calcVel(pt.kw1, prev?.kw1),
        kw2: calcVel(pt.kw2, prev?.kw2),
        kw3: calcVel(pt.kw3, prev?.kw3),
        kw4: calcVel(pt.kw4, prev?.kw4),
      };
    });
  }, [trendData]);

  const kpiStats = useMemo(() => {
    if (!trendData || trendData.series.length === 0) return null;
    const series = trendData.series;
    const firstComposite = Math.max(1, series[0].compositeVolumeIndex);
    const latestComposite = series[series.length - 1].compositeVolumeIndex;
    const compositeDeltaPct =
      Math.round(((latestComposite - firstComposite) / firstComposite) * 1000) / 10;

    const sortedByMomentum = [...trendData.keywords].sort(
      (a, b) => b.momentumDeltaPct - a.momentumDeltaPct
    );
    const topMover = sortedByMomentum[0];

    let peakPeriod = series[0].period;
    let peakVal = -1;
    let peakKeyword = '';
    for (const kw of trendData.keywords) {
      if (kw.peakIndex > peakVal) {
        peakVal = kw.peakIndex;
        peakPeriod = kw.peakPeriod;
        peakKeyword = kw.keyword;
      }
    }

    return {
      latestComposite,
      compositeDeltaPct,
      topMover,
      peakPeriod,
      peakVal,
      peakKeyword,
    };
  }, [trendData]);

  const visibleKeywords = useMemo(() => {
    if (!trendData) return [];
    return trendData.keywords.filter((k) => !hiddenKeys[k.key]);
  }, [trendData, hiddenKeys]);

  const toggleKeywordVisibility = (key: string) => {
    if (!trendData) return;
    const currentlyVisible = trendData.keywords.filter((k) => !hiddenKeys[k.key]);
    if (!hiddenKeys[key] && currentlyVisible.length <= 1) {
      // Keep at least one series visible
      return;
    }
    setHiddenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExportCsv = () => {
    if (!trendData) return;
    const headers = [
      'Period',
      'ISO Month',
      'Composite Volume Index',
      'Momentum Velocity (%)',
      ...trendData.keywords.map((k) => `${k.keyword} (Index)`),
      'Catalyst Note',
    ];
    const rows = trendData.series.map((pt) => [
      pt.period,
      pt.isoMonth,
      String(pt.compositeVolumeIndex),
      String(pt.momentumScore),
      ...trendData.keywords.map((k) => String(pt[k.key] ?? '')),
      pt.catalystNote ? `"${pt.catalystNote.replace(/"/g, '""')}"` : '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = trendData.topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42);
    a.href = url;
    a.download = `${slug || 'keyword'}-trends-${trendData.timeframe.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderChartTooltip = (active?: boolean, payload?: readonly { name?: string; value?: number | string; color?: string; payload?: Record<string, unknown> }[], label?: string, unitSuffix = '') => {
    if (!active || !payload || payload.length === 0) return null;
    const row = payload[0]?.payload as { catalystNote?: string } | undefined;
    return (
      <div className="max-w-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-lg text-xs space-y-1.5">
        <div className="font-display font-bold text-slate-900 dark:text-slate-100">
          {label}
        </div>
        <div className="space-y-1">
          {payload.map((entry, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || '#2563eb' }}
                />
                <span className="truncate">{entry.name}</span>
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                {entry.value}
                {entry.name === 'Momentum Velocity (%)' ? '%' : unitSuffix}
              </span>
            </div>
          ))}
        </div>
        {row?.catalystNote && (
          <div className="pt-1.5 mt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-blue-700 dark:text-blue-300 leading-snug">
            Catalyst: {row.catalystNote}
          </div>
        )}
      </div>
    );
  };

  // Loading Skeleton State
  if (isLoading) {
    return (
      <div className="space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-2">
              <div className="h-6 w-64 rounded-md bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-4 w-96 max-w-full rounded-md bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
            </div>
            <div className="h-9 w-44 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-2.5"
              >
                <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                <div className="h-7 w-20 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                <div className="h-3 w-36 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
              </div>
            ))}
          </div>

          <div className="h-[360px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col items-center justify-center gap-3 p-6">
            <RefreshCw className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin" aria-hidden="true" />
            <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Synthesizing time-series keyword momentum & search volume index...
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Grounding inflection milestones across live web search signals for {topicInput || session?.topic}
            </div>
          </div>
        </section>
      </div>
    );
  }

  // Empty State (no trend data yet)
  if (!trendData) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6"
      >
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 max-w-4xl mx-auto">
          <div className="pb-6 border-b border-slate-100 dark:border-slate-800">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              Time-Series Keyword Momentum & Search Volume Index
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Plot normalized 0–100 search interest trajectories, period-over-period momentum velocity, and dated market catalyst inflections grounded in live web signals.
            </p>
          </div>

          {error && (
            <div className="mt-5 p-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 flex items-start gap-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRun(timeframe);
            }}
            className="mt-6 space-y-5"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-7 space-y-1.5">
                <label
                  htmlFor="trend-topic-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Industry or Research Topic
                </label>
                <input
                  id="trend-topic-input"
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="e.g., Electric vehicle market in Pakistan"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="md:col-span-5 space-y-1.5">
                <label
                  htmlFor="trend-market-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Target Geography
                </label>
                <input
                  id="trend-market-input"
                  type="text"
                  value={marketInput}
                  onChange={(e) => setMarketInput(e.target.value)}
                  placeholder="e.g., Pakistan or Global"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-8 space-y-1.5">
                <label
                  htmlFor="trend-keywords-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Tracked Keywords (optional, comma-separated up to 4)
                </label>
                <input
                  id="trend-keywords-input"
                  type="text"
                  value={keywordsInput}
                  onChange={(e) => setKeywordsInput(e.target.value)}
                  placeholder="Leave blank to auto-detect top 4 keywords from live market signals"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="md:col-span-4 space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Time Horizon
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        timeframe === tf
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {!session && (
              <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Quick topics:</span>
                {RESEARCH_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTopicInput(preset.topic);
                      setMarketInput(preset.market);
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {session
                  ? `Connected to active dossier: ${session.topic}`
                  : 'Runs live web grounding to index monthly demand & keyword velocity.'}
              </p>
              <button
                type="submit"
                disabled={topicInput.trim().length < 2}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-45 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <TrendingUp className="w-4 h-4" aria-hidden="true" />
                <span>Generate Trend Analysis</span>
              </button>
            </div>
          </form>
        </section>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      {/* Error banner if refresh failed */}
      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 flex items-center justify-between gap-4 text-xs text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => handleRun(timeframe)}
            className="px-3 py-1.5 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Header & Controls Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              Time-Series Trend & Momentum Analysis
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {trendData.topic}
              </span>
              <span aria-hidden="true">·</span>
              <span>{trendData.market}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{trendData.timeframe} horizon</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {trendData.series.length} monthly intervals
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowControls((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                showControls
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Customize Keywords</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => handleRun(timeframe)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh Grounding</span>
            </button>
          </div>
        </div>

        {/* Collapsible Topic / Custom Keywords Panel */}
        {showControls && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRun(timeframe);
            }}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-4 space-y-1">
              <label
                htmlFor="edit-trend-topic"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
              >
                Topic
              </label>
              <input
                id="edit-trend-topic"
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label
                htmlFor="edit-trend-market"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
              >
                Market
              </label>
              <input
                id="edit-trend-market"
                type="text"
                value={marketInput}
                onChange={(e) => setMarketInput(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-4 space-y-1">
              <label
                htmlFor="edit-trend-keywords"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
              >
                Keywords (comma-separated, up to 4)
              </label>
              <input
                id="edit-trend-keywords"
                type="text"
                value={keywordsInput}
                onChange={(e) => setKeywordsInput(e.target.value)}
                placeholder={trendData.keywords.map((k) => k.keyword).join(', ')}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full py-1.5 px-3 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer"
              >
                Apply & Run
              </button>
            </div>
          </form>
        )}

        {/* 4-Column KPI Summary Strip */}
        {kpiStats && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Composite Volume Index
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                <AnimatedNumber value={kpiStats.latestComposite} suffix="/100" />
              </div>
              <div
                className={`mt-0.5 text-[11px] font-mono font-semibold tabular-nums ${
                  kpiStats.compositeDeltaPct >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {kpiStats.compositeDeltaPct >= 0 ? '+' : ''}
                {kpiStats.compositeDeltaPct}% vs {trendData.series[0]?.period}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Fastest Momentum Keyword
              </div>
              <div className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50 truncate">
                {kpiStats.topMover?.keyword || '—'}
              </div>
              <div
                className={`mt-1 text-[11px] font-mono font-semibold tabular-nums ${
                  (kpiStats.topMover?.momentumDeltaPct ?? 0) >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {(kpiStats.topMover?.momentumDeltaPct ?? 0) >= 0 ? '+' : ''}
                {kpiStats.topMover?.momentumDeltaPct ?? 0}% net velocity ·{' '}
                {kpiStats.topMover?.velocityLabel}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Peak Search Attention
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                <AnimatedNumber value={kpiStats.peakVal} suffix="/100" />
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {kpiStats.peakPeriod} · {kpiStats.peakKeyword}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Tracked Signals & Inflections
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                <AnimatedNumber value={trendData.keywords.length} /> terms
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {trendData.keyInflections.length} catalyst events · {trendData.sources.length} web refs
              </div>
            </div>
          </div>
        )}

        {/* Chart Toolbar: Mode Switcher + Timeframe Selector + Interactive Series Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'volume', label: 'Search Volume Index' },
                  { id: 'momentum', label: 'Momentum Velocity' },
                  { id: 'composite', label: 'Composite + Velocity' },
                ] as const
              ).map((tab) => {
                const active = chartMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChartMode(tab.id)}
                    className={`relative px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-slate-900 dark:text-slate-50'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="trend-mode-bg"
                        transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                        className="absolute inset-0 bg-white dark:bg-slate-900 rounded-md shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {TIMEFRAMES.map((tf) => {
                const active = trendData.timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => {
                      setTimeframe(tf);
                      handleRun(tf);
                    }}
                    className={`px-2.5 py-1.5 font-mono text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          </div>

          {chartMode !== 'composite' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {trendData.keywords.map((kw, idx) => {
                const color = SERIES_COLORS[idx % SERIES_COLORS.length];
                const isHidden = Boolean(hiddenKeys[kw.key]);
                return (
                  <button
                    key={kw.key}
                    type="button"
                    onClick={() => toggleKeywordVisibility(kw.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
                      isHidden
                        ? 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 opacity-60'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span>{kw.keyword}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Primary Recharts Visualization Canvas */}
        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {chartMode === 'volume'
                  ? 'Normalized Search Volume Index (0–100)'
                  : chartMode === 'momentum'
                    ? 'Month-over-Month Keyword Momentum Velocity (%)'
                    : 'Composite Search Volume Index vs. Net Momentum Velocity'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {chartMode === 'volume'
                  ? 'Relative search demand normalized to peak attention across the selected horizon. Highlighted dots indicate catalyst events.'
                  : chartMode === 'momentum'
                    ? 'Percentage change relative to the prior interval; values above 0% indicate accelerating demand.'
                    : 'Bars show aggregate category volume (0–100 left axis); line overlays rolling monthly velocity (% right axis).'}
              </p>
            </div>
          </div>

          <div className="h-[360px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'volume' ? (
                <AreaChart
                  data={trendData.series}
                  margin={{ top: 12, right: 12, left: -16, bottom: 4 }}
                >
                  <defs>
                    {trendData.keywords.map((kw, idx) => {
                      const color = SERIES_COLORS[idx % SERIES_COLORS.length];
                      return (
                        <linearGradient
                          key={kw.key}
                          id={`grad-${kw.key}`}
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop offset="5%" stopColor={color} stopOpacity={0.22} />
                          <stop offset="95%" stopColor={color} stopOpacity={0.01} />
                        </linearGradient>
                      );
                    })}
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.2)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={({ active, payload, label }) =>
                      renderChartTooltip(
                        active,
                        payload as readonly {
                          name?: string;
                          value?: number | string;
                          color?: string;
                          payload?: Record<string, unknown>;
                        }[],
                        String(label ?? ''),
                        '/100'
                      )
                    }
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                    iconType="circle"
                    iconSize={8}
                  />
                  {visibleKeywords.map((kw) => {
                    const colorIdx = trendData.keywords.findIndex((item) => item.key === kw.key);
                    const color = SERIES_COLORS[colorIdx % SERIES_COLORS.length];
                    return (
                      <Area
                        key={kw.key}
                        type="monotone"
                        dataKey={kw.key}
                        name={kw.keyword}
                        stroke={color}
                        strokeWidth={2.2}
                        fill={`url(#grad-${kw.key})`}
                        activeDot={{ r: 5, strokeWidth: 2 }}
                        animationDuration={650}
                      />
                    );
                  })}
                  {trendData.series
                    .filter((pt) => Boolean(pt.catalystNote) && visibleKeywords[0])
                    .map((pt) => {
                      const leadKey = visibleKeywords[0].key;
                      const val = pt[leadKey];
                      if (val === undefined) return null;
                      return (
                        <ReferenceDot
                          key={pt.isoMonth}
                          x={pt.period}
                          y={val}
                          r={4.5}
                          fill="#0f172a"
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                      );
                    })}
                  {trendData.series.length > 6 && (
                    <Brush
                      dataKey="period"
                      height={22}
                      stroke="#2563eb"
                      fill="rgba(148,163,184,0.08)"
                      travellerWidth={8}
                    />
                  )}
                </AreaChart>
              ) : chartMode === 'momentum' ? (
                <LineChart
                  data={momentumSeries}
                  margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.2)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={0} stroke="#64748b" strokeDasharray="4 4" />
                  <Tooltip
                    content={({ active, payload, label }) =>
                      renderChartTooltip(
                        active,
                        payload as readonly {
                          name?: string;
                          value?: number | string;
                          color?: string;
                          payload?: Record<string, unknown>;
                        }[],
                        String(label ?? ''),
                        '%'
                      )
                    }
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                    iconType="circle"
                    iconSize={8}
                  />
                  {visibleKeywords.map((kw) => {
                    const colorIdx = trendData.keywords.findIndex((item) => item.key === kw.key);
                    const color = SERIES_COLORS[colorIdx % SERIES_COLORS.length];
                    return (
                      <Line
                        key={kw.key}
                        type="monotone"
                        dataKey={kw.key}
                        name={kw.keyword}
                        stroke={color}
                        strokeWidth={2.2}
                        dot={{ r: 3 }}
                        activeDot={{ r: 5 }}
                        animationDuration={650}
                      />
                    );
                  })}
                  {momentumSeries.length > 6 && (
                    <Brush
                      dataKey="period"
                      height={22}
                      stroke="#2563eb"
                      fill="rgba(148,163,184,0.08)"
                      travellerWidth={8}
                    />
                  )}
                </LineChart>
              ) : (
                <ComposedChart
                  data={trendData.series}
                  margin={{ top: 12, right: 8, left: -16, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.2)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    yAxisId="left"
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine yAxisId="right" y={0} stroke="rgba(100,116,139,0.5)" strokeDasharray="3 3" />
                  <Tooltip
                    content={({ active, payload, label }) =>
                      renderChartTooltip(
                        active,
                        payload as readonly {
                          name?: string;
                          value?: number | string;
                          color?: string;
                          payload?: Record<string, unknown>;
                        }[],
                        String(label ?? ''),
                        '/100'
                      )
                    }
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                    iconType="circle"
                    iconSize={8}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="compositeVolumeIndex"
                    name="Composite Volume Index"
                    fill="#93c5fd"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={30}
                    animationDuration={600}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="momentumScore"
                    name="Momentum Velocity (%)"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#2563eb' }}
                    activeDot={{ r: 5.5 }}
                    animationDuration={750}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bottom 2-Column Split: Inflection Catalysts + Keyword Scorecard & Grounding Sources */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              Catalyst & Inflection Events
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Market announcements and seasonal shifts driving search interest spikes
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {trendData.keyInflections.map((inf, idx) => (
              <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {inf.keyword}
                  </span>
                  <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400 tabular-nums shrink-0">
                    {inf.period}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {inf.event}
                </p>
              </div>
            ))}
            {trendData.keyInflections.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No discrete inflection events highlighted for this window.
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Methodology: </span>
            {trendData.methodologyNote}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              Keyword Momentum Breakdown
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Latest index reading, peak attention window, and net trajectory across tracked terms
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-semibold">Keyword</th>
                  <th className="py-2.5 pr-4 font-semibold text-right">Current</th>
                  <th className="py-2.5 pr-4 font-semibold">Peak Window</th>
                  <th className="py-2.5 pr-4 font-semibold text-right">Net Delta</th>
                  <th className="py-2.5 font-semibold text-right">Trajectory</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {trendData.keywords.map((kw, idx) => {
                  const color = SERIES_COLORS[idx % SERIES_COLORS.length];
                  return (
                    <tr key={kw.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                            aria-hidden="true"
                          />
                          <span>{kw.keyword}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {kw.currentIndex}/100
                      </td>
                      <td className="py-3 pr-4 font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                        {kw.peakPeriod} ({kw.peakIndex})
                      </td>
                      <td
                        className={`py-3 pr-4 text-right font-mono font-semibold tabular-nums ${
                          kw.momentumDeltaPct >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {kw.momentumDeltaPct >= 0 ? '+' : ''}
                        {kw.momentumDeltaPct}%
                      </td>
                      <td
                        className={`py-3 text-right font-semibold ${
                          kw.velocityLabel === 'Accelerating'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : kw.velocityLabel === 'Cooling'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {kw.velocityLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {trendData.sources.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Grounded Signal References ({trendData.sources.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {trendData.sources.map((src, i) => (
                  <a
                    key={i}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-blue-300 dark:hover:border-blue-700 flex items-center justify-between gap-2 text-xs transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {src.title}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 truncate">
                        {src.domain}
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </motion.div>
  );
}
