import { Fragment, useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, FileJson, Pause, Play, Printer, Square, TrendingUp, Volume2 } from 'lucide-react';
import { motion, useScroll, useSpring } from 'motion/react';
import type { ResearchSession } from '../types/research';
import { SynthesisExplorer } from './SynthesisExplorer';

interface ReportViewProps {
  session: ResearchSession | null;
  onBackToPipeline: () => void;
  onInspectSource: (sourceIndex: number) => void;
  onOpenTrends?: () => void;
}

function buildMarkdownReport(session: ResearchSession): string {
  const lines: string[] = [];
  const headline = session.drafting?.headline || session.topic;
  lines.push(`# ${headline}`);
  if (session.drafting?.subtitle) {
    lines.push(`*${session.drafting.subtitle}*`);
  }
  lines.push('');
  lines.push(`- **Market:** ${session.market || 'Global'}`);
  lines.push(`- **Generated:** ${new Date(session.createdAt).toLocaleString()}`);
  lines.push(`- **Sources:** ${session.webResearch?.sources.length ?? 0}`);
  lines.push('');

  if (session.briefing) {
    lines.push('## Executive Summary');
    lines.push(session.briefing.executiveSummary);
    lines.push('');

    if (session.briefing.headlineStats.length > 0) {
      lines.push('### Key Indicators');
      for (const stat of session.briefing.headlineStats) {
        lines.push(`- **${stat.label}:** ${stat.value} (${stat.deltaOrContext})`);
      }
      lines.push('');
    }
  }

  if (session.drafting) {
    for (const sec of session.drafting.sections) {
      lines.push(`## ${sec.number}. ${sec.title}`);
      lines.push(sec.content);
      lines.push('');
      lines.push(`> Key Takeaway: ${sec.keyTakeaway}`);
      lines.push('');
      if (sec.tableData && sec.tableData.headers.length > 0) {
        lines.push(`| ${sec.tableData.headers.join(' | ')} |`);
        lines.push(`| ${sec.tableData.headers.map(() => '---').join(' | ')} |`);
        for (const row of sec.tableData.rows) {
          lines.push(`| ${row.join(' | ')} |`);
        }
        lines.push('');
      }
    }
  }

  if (session.briefing?.strategicRecommendations.length) {
    lines.push('## Strategic Recommendations');
    for (const rec of session.briefing.strategicRecommendations) {
      lines.push(`- **[${rec.horizon}] ${rec.action}** — ${rec.rationale}`);
    }
    lines.push('');
  }

  if (session.webResearch?.sources.length) {
    lines.push('## Verified Sources');
    for (const src of session.webResearch.sources) {
      lines.push(`[${src.index}] ${src.title} (${src.domain}) — ${src.url}`);
    }
  }

  return lines.join('\n');
}

export function ReportView({
  session,
  onBackToPipeline,
  onInspectSource,
  onOpenTrends,
}: ReportViewProps) {
  const [copied, setCopied] = useState(false);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [speechState, setSpeechState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [speechRate, setSpeechRate] = useState<1 | 1.25 | 1.5>(1);
  const { scrollYProgress } = useScroll();
  const smoothScrollProgress = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 30,
    restDelta: 0.001,
  });

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [session?.id]);

  if (!session || !session.drafting) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
          Report Not Drafted Yet
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Complete the research pipeline to generate the structured market brief, comparative tables, and executive recommendations.
        </p>
        <button
          type="button"
          onClick={onBackToPipeline}
          className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Return to Pipeline</span>
        </button>
      </div>
    );
  }

  const handleCopyMarkdown = async () => {
    const md = buildMarkdownReport(session);
    await navigator.clipboard.writeText(md);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    const md = buildMarkdownReport(session);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = session.topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    a.href = url;
    a.download = `${slug || 'research-brief'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(session, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = session.topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    a.href = url;
    a.download = `${slug || 'research-dossier'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const startSpeech = (rate: 1 | 1.25 | 1.5 = speechRate) => {
    if (!canSpeak) return;
    window.speechSynthesis.cancel();
    const script = [
      session.drafting?.headline || session.topic,
      session.briefing?.executiveSummary || '',
      ...(session.drafting?.sections.map((s) => `${s.title}. ${s.keyTakeaway}`) ?? []),
    ]
      .filter(Boolean)
      .join('. ');

    const utterance = new SpeechSynthesisUtterance(script);
    utterance.rate = rate;
    utterance.onend = () => setSpeechState('idle');
    utterance.onerror = () => setSpeechState('idle');
    setSpeechState('playing');
    window.speechSynthesis.speak(utterance);
  };

  const handleToggleSpeech = () => {
    if (!canSpeak) return;
    if (speechState === 'idle') {
      startSpeech();
    } else if (speechState === 'playing') {
      window.speechSynthesis.pause();
      setSpeechState('paused');
    } else {
      window.speechSynthesis.resume();
      setSpeechState('playing');
    }
  };

  const handleStopSpeech = () => {
    if (!canSpeak) return;
    window.speechSynthesis.cancel();
    setSpeechState('idle');
  };

  const renderContentWithCitations = (text: string) => {
    const parts = text.split(/(\[\d+\])/g);
    return parts.map((part, idx) => {
      const match = part.match(/^\[(\d+)\]$/);
      if (match) {
        const num = Number(match[1]);
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onInspectSource(num)}
            className="inline-block font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline mx-0.5 cursor-pointer align-baseline"
            title={`Inspect Source [${num}]`}
          >
            [{num}]
          </button>
        );
      }
      return <Fragment key={idx}>{part}</Fragment>;
    });
  };

  const chartPoints = session.briefing?.chartData ?? [];
  const maxChartVal = Math.max(1, ...chartPoints.map((p) => p.value));

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="relative space-y-8"
    >
      {/* Scroll-linked Reading Progress Bar */}
      <motion.div
        style={{ scaleX: smoothScrollProgress, transformOrigin: 'left' }}
        className="no-print fixed top-16 left-0 right-0 h-[2px] bg-blue-600 dark:bg-blue-400 z-40 pointer-events-none"
      />
      {/* Editorial Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b border-slate-100 dark:border-slate-800">
          <div className="max-w-3xl">
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-2">
              <span>{session.market || 'Global'}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>{new Date(session.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{session.drafting.wordCount} words</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{session.webResearch?.sources.length ?? 0} verified sources</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              {session.drafting.headline}
            </h1>
            <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {session.drafting.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            {onOpenTrends && (
              <button
                type="button"
                onClick={onOpenTrends}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Keyword Trends</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Markdown'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .md</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Export .json</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Audio Briefing Bar */}
        {canSpeak && (
          <div className="no-print mt-5 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleSpeech}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {speechState === 'playing' ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>
                  {speechState === 'playing'
                    ? 'Pause Briefing'
                    : speechState === 'paused'
                      ? 'Resume Briefing'
                      : 'Listen to Briefing'}
                </span>
              </button>

              {speechState !== 'idle' && (
                <button
                  type="button"
                  onClick={handleStopSpeech}
                  aria-label="Stop audio briefing"
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              )}

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Executive Summary & Key Takeaways</span>
                {speechState === 'playing' && (
                  <div className="flex items-end gap-0.5 h-3.5 ml-1" aria-hidden="true">
                    {[0.6, 1, 0.45, 0.85].map((h, i) => (
                      <motion.span
                        key={i}
                        animate={{ scaleY: [0.35, h, 0.35] }}
                        transition={{
                          repeat: Infinity,
                          duration: 0.65,
                          delay: i * 0.12,
                          ease: 'easeInOut',
                        }}
                        style={{ transformOrigin: 'bottom' }}
                        className="w-0.5 h-3.5 bg-blue-600 dark:bg-blue-400 rounded-full"
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800">
              {([1, 1.25, 1.5] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    setSpeechRate(rate);
                    if (speechState !== 'idle') {
                      startSpeech(rate);
                    }
                  }}
                  className={`px-2 py-1 font-mono text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    speechRate === rate
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Executive Summary & 4-column Indicators */}
        {session.briefing && (
          <div className="mt-6 space-y-6">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">
                Executive Summary
              </h2>
              <p className="text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed max-w-[75ch]">
                {session.briefing.executiveSummary}
              </p>
            </div>

            {session.briefing.headlineStats.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                {session.briefing.headlineStats.map((stat, idx) => (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.25, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 transition-shadow hover:shadow-xs"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</div>
                    <div className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                      {stat.value}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {stat.deltaOrContext}
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Visual Comparative Chart + Strategic Recommendations */}
      {session.briefing && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {chartPoints.length > 0 && (
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                Research Coverage & Benchmarks
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 mb-5">
                Measured distribution across verified market dimensions ({chartPoints[0]?.unit || 'Units'}).
              </p>
              <div className="space-y-4">
                {chartPoints.map((pt, idx) => {
                  const ratio = Math.max(0.04, pt.value / maxChartVal);
                  const isHovered = hoveredBarIdx === idx;
                  return (
                    <div
                      key={idx}
                      onMouseEnter={() => setHoveredBarIdx(idx)}
                      onMouseLeave={() => setHoveredBarIdx(null)}
                      className="space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                          {pt.label}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                          {pt.value} {pt.unit}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: ratio }}
                          transition={{
                            duration: 0.55,
                            delay: 0.08 * idx,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          style={{ transformOrigin: 'left' }}
                          className={`h-full w-full rounded-full transition-colors duration-150 ${
                            isHovered ? 'bg-blue-700 dark:bg-blue-400' : 'bg-blue-600 dark:bg-blue-500'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div
            className={`${
              chartPoints.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6`}
          >
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 mb-4">
              Strategic Recommendations
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {session.briefing.strategicRecommendations.map((rec, idx) => (
                <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rec.action}
                    </h3>
                    <span className="text-xs font-medium text-blue-700 dark:text-blue-400 shrink-0">
                      {rec.horizon}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {rec.rationale}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Interactive Market Synthesis & Competitive Matrix */}
      {session.synthesis && (
        <SynthesisExplorer
          topic={session.topic}
          synthesis={session.synthesis}
          verification={session.verification}
          webResearch={session.webResearch}
          onInspectSource={onInspectSource}
        />
      )}

      {/* Structured Report Sections */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {session.drafting.sections.map((section) => (
          <div key={section.id} className="p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              <span className="font-mono text-base text-slate-400 dark:text-slate-500 mr-2.5 tabular-nums">
                {section.number}.
              </span>
              {section.title}
            </h2>

            <div className="space-y-3 text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed max-w-[75ch]">
              {section.content.split(/\n+/).filter(Boolean).map((para, pIdx) => (
                <p key={pIdx}>{renderContentWithCitations(para)}</p>
              ))}
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs text-slate-700 dark:text-slate-300 max-w-[75ch]">
              <span className="font-semibold text-slate-900 dark:text-slate-100 mr-1.5">
                Key Takeaway:
              </span>
              {renderContentWithCitations(section.keyTakeaway)}
            </div>

            {section.tableData && section.tableData.headers.length > 0 && (
              <div className="pt-2 overflow-x-auto">
                <table className="w-full text-left border-collapse border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                      {section.tableData.headers.map((header, hIdx) => (
                        <th
                          key={hIdx}
                          className="py-2.5 px-3.5 font-semibold text-slate-700 dark:text-slate-200"
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {section.tableData.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="py-2.5 px-3.5 text-slate-700 dark:text-slate-300 tabular-nums"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </section>
    </motion.article>
  );
}
