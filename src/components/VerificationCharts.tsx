import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CredibilityBucket,
  SourceAudit,
  VerificationOutput,
  WebResearchOutput,
  WebSource,
} from '../types/research';
import { AnimatedNumber } from './AnimatedNumber';

interface VerificationChartsProps {
  verification: VerificationOutput;
  webResearch?: WebResearchOutput;
  compact?: boolean;
}

const FALLBACK_BY_RELIABILITY: Record<WebSource['reliability'], { cred: number; da: number }> = {
  Institutional: { cred: 90, da: 84 },
  Primary: { cred: 85, da: 78 },
  News: { cred: 75, da: 76 },
  Industry: { cred: 69, da: 62 },
};

const TIER_COLORS: Record<string, string> = {
  High: '#16a34a',
  Moderate: '#2563eb',
  Limited: '#d97706',
};

interface DomainRow {
  domain: string;
  shortDomain: string;
  domainAuthority: number;
  credibilityScore: number;
  reliability: string;
  claimSupportCount: number;
  urlsCount: number;
}

export function VerificationCharts({
  verification,
  webResearch,
  compact = false,
}: VerificationChartsProps) {
  const { audits, distribution, domainStats, meanCredibility, meanDa, highTierPct } = useMemo(() => {
    const baseAudits: SourceAudit[] =
      verification.sourceAudits && verification.sourceAudits.length > 0
        ? verification.sourceAudits
        : (webResearch?.sources ?? []).map((src) => {
            const fb = FALLBACK_BY_RELIABILITY[src.reliability];
            const supportCount =
              verification.verifiedClaims.filter((c) => c.sourceIndices.includes(src.index)).length +
              verification.metrics.filter((m) => m.sourceIndex === src.index).length;
            return {
              sourceIndex: src.index,
              domain: src.domain,
              reliability: src.reliability,
              credibilityScore: fb.cred,
              domainAuthority: fb.da,
              claimSupportCount: supportCount,
            };
          });

    const computedDistribution: CredibilityBucket[] =
      verification.credibilityDistribution && verification.credibilityDistribution.length > 0
        ? verification.credibilityDistribution
        : [
            { tier: 'High', range: '80–100', filter: (s: number) => s >= 80 },
            { tier: 'Moderate', range: '60–79', filter: (s: number) => s >= 60 && s < 80 },
            { tier: 'Limited', range: '<60', filter: (s: number) => s < 60 },
          ].map((b) => {
            const matched = baseAudits.filter((a) => b.filter(a.credibilityScore));
            return {
              tier: b.tier,
              range: b.range,
              count: matched.length,
              avgScore:
                matched.length > 0
                  ? Math.round(matched.reduce((s, a) => s + a.credibilityScore, 0) / matched.length)
                  : 0,
            };
          });

    // Aggregate per domain for clean DA chart
    const domainMap = new Map<
      string,
      {
        credSum: number;
        daSum: number;
        supportSum: number;
        count: number;
        reliability: string;
      }
    >();

    for (const a of baseAudits) {
      const curr = domainMap.get(a.domain) ?? {
        credSum: 0,
        daSum: 0,
        supportSum: 0,
        count: 0,
        reliability: a.reliability,
      };
      curr.credSum += a.credibilityScore;
      curr.daSum += a.domainAuthority;
      curr.supportSum += a.claimSupportCount;
      curr.count += 1;
      domainMap.set(a.domain, curr);
    }

    const aggregatedDomains: DomainRow[] = Array.from(domainMap.entries())
      .map(([domain, val]) => ({
        domain,
        shortDomain: domain.length > 18 ? `${domain.slice(0, 16)}…` : domain,
        domainAuthority: Math.round(val.daSum / val.count),
        credibilityScore: Math.round(val.credSum / val.count),
        reliability: val.reliability,
        claimSupportCount: val.supportSum,
        urlsCount: val.count,
      }))
      .sort((a, b) => b.domainAuthority - a.domainAuthority)
      .slice(0, compact ? 5 : 7);

    const total = baseAudits.length;
    const avgCred =
      total > 0 ? Math.round(baseAudits.reduce((s, a) => s + a.credibilityScore, 0) / total) : 0;
    const avgDa =
      total > 0 ? Math.round(baseAudits.reduce((s, a) => s + a.domainAuthority, 0) / total) : 0;
    const highCount = baseAudits.filter((a) => a.credibilityScore >= 80).length;
    const highPct = total > 0 ? Math.round((highCount / total) * 100) : 0;

    return {
      audits: baseAudits,
      distribution: computedDistribution.map((d) => ({
        ...d,
        label: `${d.tier} (${d.range})`,
      })),
      domainStats: aggregatedDomains,
      meanCredibility: avgCred,
      meanDa: avgDa,
      highTierPct: highPct,
    };
  }, [verification, webResearch, compact]);

  if (audits.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* 3-Column Grounded Audit Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Mean Credibility Score
          </div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            <AnimatedNumber value={meanCredibility} suffix="/100" />
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
            Across {audits.length} audited sources
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Mean Domain Authority
          </div>
          <div className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            <AnimatedNumber value={meanDa} suffix="/100" />
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
            Across {domainStats.length} distinct domains
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            High-Credibility Share
          </div>
          <div className="mt-1 font-display text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            <AnimatedNumber value={highTierPct} suffix="%" />
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
            Sources scoring 80+ credibility
          </div>
        </div>
      </div>

      {/* Dual Recharts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Chart 1: Source Credibility Distribution */}
        <div className="lg:col-span-5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40">
          <div className="mb-3">
            <h3 className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
              Credibility Score Distribution
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Source count grouped by reliability tier
            </p>
          </div>
          <div className={compact ? 'h-48 w-full' : 'h-60 w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distribution} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.1)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as CredibilityBucket & { label: string };
                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-md text-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.label}
                        </div>
                        <div className="mt-1 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                          {item.count} source{item.count === 1 ? '' : 's'}
                          {item.avgScore > 0 ? ` · Avg ${item.avgScore}/100` : ''}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48} animationDuration={650}>
                  {distribution.map((entry) => (
                    <Cell
                      key={entry.tier}
                      fill={TIER_COLORS[entry.tier] ?? '#2563eb'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Domain Authority vs Credibility Score */}
        <div className="lg:col-span-7 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40">
          <div className="mb-3">
            <h3 className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
              Domain Authority & Credibility by Publisher
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Top cited domains ranked by domain authority (0–100)
            </p>
          </div>
          <div className={compact ? 'h-48 w-full' : 'h-60 w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={domainStats}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="shortDomain"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.1)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as DomainRow;
                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-md text-xs space-y-1">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.domain}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.reliability} · {row.urlsCount} URL{row.urlsCount === 1 ? '' : 's'} ·{' '}
                          {row.claimSupportCount} cited fact{row.claimSupportCount === 1 ? '' : 's'}
                        </div>
                        <div className="pt-1 flex items-center gap-3 font-mono tabular-nums">
                          <span className="text-blue-600 dark:text-blue-400">
                            DA: {row.domainAuthority}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Credibility: {row.credibilityScore}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }}
                  iconType="circle"
                  iconSize={8}
                />
                <Bar
                  dataKey="domainAuthority"
                  name="Domain Authority"
                  fill="#2563eb"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  animationDuration={650}
                />
                <Bar
                  dataKey="credibilityScore"
                  name="Credibility Score"
                  fill="#16a34a"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  animationDuration={750}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
