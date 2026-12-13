import { PipelineError } from './errors.ts';
import {
  generateStructuredJson,
  generateText,
  streamChatCompletion,
} from './llm.ts';
import { searchTavily } from './tavily.ts';
import type {
  BriefingOutput,
  ChatMessage,
  ChatPersona,
  CredibilityBucket,
  DomainRules,
  DraftingOutput,
  PlannerOutput,
  RawQueryFinding,
  ResearchDepth,
  SourceAudit,
  SynthesisOutput,
  TrendAnalysisOutput,
  TrendDataPoint,
  TrendKeywordSeries,
  TrendSourceRef,
  TrendTimeframe,
  VerificationOutput,
  WebResearchOutput,
  WebSource,
} from '../src/types/research.ts';

export { PipelineError };

export async function runPlannerStage(params: {
  topic: string;
  market: string;
  focusNotes?: string;
  depth: ResearchDepth;
}): Promise<PlannerOutput> {
  const subQuestionCount = params.depth === 'deep' ? 6 : 5;
  const queryCount = params.depth === 'deep' ? 8 : 6;
  const marketLabel = params.market || 'Global';

  const prompt = `Design a focused market & strategic research plan.
Topic: "${params.topic}"
Target Market / Geography: "${marketLabel}"
Additional Focus Notes: "${params.focusNotes || 'None specified'}"
Research Depth: ${params.depth}

Produce a JSON object with this exact shape:
{
  "objective": "1-2 sentence strategic research objective",
  "scopeSummary": "1 sentence defining market boundaries and timeframe",
  "subQuestions": [
    {
      "id": "sq-1",
      "dimension": "One of: Market Sizing | Policy & Regulation | Competitive Landscape | Infrastructure & Supply Chain | Economics & Adoption | Risks & Outlook",
      "question": "Specific analytical question tailored to ${marketLabel}",
      "priority": "High" | "Medium"
    }
  ],
  "searchQueries": [
    {
      "id": "q-1",
      "query": "Concrete search-engine-ready web query tailored to ${marketLabel} (2024-2026)",
      "targetDimension": "Matching analytical dimension",
      "rationale": "Short rationale for why this query matters"
    }
  ]
}

Requirements:
- subQuestions must contain EXACTLY ${subQuestionCount} items spanning the analytical dimensions above.
- searchQueries must contain EXACTLY ${queryCount} concrete web search queries tailored specifically to "${marketLabel}" and recent 2024-2026 developments.`;

  const parsed = await generateStructuredJson<PlannerOutput>({
    systemInstruction:
      'You are a senior market intelligence strategist. Output crisp, non-generic research plans tailored to the exact geography and industry.',
    prompt,
    fallbackMsg: 'Planner returned an unreadable structure.',
  });

  return {
    objective: parsed.objective || `Analyze ${params.topic} in ${marketLabel}.`,
    scopeSummary: parsed.scopeSummary || `Focused market study for ${marketLabel}.`,
    subQuestions: (parsed.subQuestions ?? []).slice(0, subQuestionCount).map((q, idx) => ({
      id: q.id || `sq-${idx + 1}`,
      dimension: q.dimension || 'Market Sizing',
      question: q.question,
      priority: q.priority === 'High' ? 'High' : 'Medium',
    })),
    searchQueries: (parsed.searchQueries ?? []).slice(0, queryCount).map((q, idx) => ({
      id: q.id || `q-${idx + 1}`,
      query: q.query,
      targetDimension: q.targetDimension || 'Market Sizing',
      rationale: q.rationale || '',
    })),
  };
}

export function classifySourceReliability(domainOrTitle: string): WebSource['reliability'] {
  const lower = domainOrTitle.toLowerCase();
  if (
    lower.includes('.gov') ||
    lower.includes('ministry') ||
    lower.includes('worldbank') ||
    lower.includes('iea.org') ||
    lower.includes('imf.org') ||
    lower.includes('adb.org') ||
    lower.includes('un.org') ||
    lower.includes('sbp.org') ||
    lower.includes('secp') ||
    lower.includes('pbs.gov') ||
    lower.includes('official')
  ) {
    return 'Institutional';
  }
  if (
    lower.includes('reuters') ||
    lower.includes('bloomberg') ||
    lower.includes('dawn.com') ||
    lower.includes('tribune') ||
    lower.includes('brecorder') ||
    lower.includes('profit') ||
    lower.includes('ft.com') ||
    lower.includes('nikkei') ||
    lower.includes('bbc')
  ) {
    return 'News';
  }
  if (
    lower.includes('mckinsey') ||
    lower.includes('statista') ||
    lower.includes('deloitte') ||
    lower.includes('pwc') ||
    lower.includes('bcg') ||
    lower.includes('iea') ||
    lower.includes('research') ||
    lower.includes('report') ||
    lower.includes('.edu') ||
    lower.includes('arxiv')
  ) {
    return 'Primary';
  }
  return 'Industry';
}

export function normalizeDomainPattern(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('?')[0]
    .trim();
}

export function matchesDomainRule(domain: string, ruleList: string[]): boolean {
  const cleanDomain = normalizeDomainPattern(domain);
  return ruleList.some((rule) => {
    const cleanRule = normalizeDomainPattern(rule);
    if (!cleanRule) return false;
    return cleanDomain === cleanRule || cleanDomain.endsWith(`.${cleanRule}`);
  });
}

export async function runWebResearchStage(params: {
  topic: string;
  market: string;
  depth: ResearchDepth;
  planner: PlannerOutput;
  domainRules?: DomainRules;
}): Promise<WebResearchOutput> {
  const maxQueries = params.depth === 'deep' ? 6 : 4;
  const queriesToRun = params.planner.searchQueries.slice(0, maxQueries);
  const marketLabel = params.market || 'Global';

  const whitelist = (params.domainRules?.whitelist ?? [])
    .map(normalizeDomainPattern)
    .filter(Boolean);
  const blacklist = (params.domainRules?.blacklist ?? [])
    .map(normalizeDomainPattern)
    .filter(Boolean);

  const sourcesMap = new Map<string, WebSource>();
  const rawFindings: RawQueryFinding[] = [];
  let filteredOutCount = 0;

  const executeQuery = async (planItem: { query: string; targetDimension: string }) => {
    const tavilyResults = await searchTavily({
      query: planItem.query,
      maxResults: params.depth === 'deep' ? 6 : 5,
      searchDepth: params.depth === 'deep' ? 'advanced' : 'basic',
      includeDomains: whitelist.length > 0 ? whitelist : undefined,
      excludeDomains: blacklist.length > 0 ? blacklist : undefined,
    });

    const matchedSourcesForQuery: WebSource[] = [];
    const matchedIndices: number[] = [];

    for (const item of tavilyResults) {
      if (blacklist.length > 0 && matchesDomainRule(item.domain, blacklist)) {
        filteredOutCount += 1;
        continue;
      }
      if (whitelist.length > 0 && !matchesDomainRule(item.domain, whitelist)) {
        filteredOutCount += 1;
        continue;
      }

      const key = item.url.trim();
      let existing = sourcesMap.get(key);
      if (!existing) {
        const nextIndex = sourcesMap.size + 1;
        existing = {
          id: `src-${nextIndex}`,
          index: nextIndex,
          title: item.title || `${item.domain} — ${planItem.targetDimension}`,
          url: key,
          domain: item.domain,
          queryMatched: planItem.query,
          snippet: item.content.slice(0, 260) + (item.content.length > 260 ? '...' : ''),
          reliability: classifySourceReliability(`${item.domain} ${item.title}`),
          score: item.score,
          publishedDate: item.publishedDate,
        };
        sourcesMap.set(key, existing);
      }

      if (!matchedIndices.includes(existing.index)) {
        matchedIndices.push(existing.index);
        matchedSourcesForQuery.push(existing);
      }
    }

    if (matchedSourcesForQuery.length === 0) {
      rawFindings.push({
        query: planItem.query,
        dimension: planItem.targetDimension,
        summary: 'No sources matched this query after applying active domain rules.',
        sourceIndices: [],
      });
      return;
    }

    const evidenceBlock = matchedSourcesForQuery
      .map((src, i) => {
        const original = tavilyResults.find((r) => r.url.trim() === src.url);
        const dateNote = src.publishedDate ? ` | Published: ${src.publishedDate}` : '';
        const scoreNote = src.score !== undefined ? ` | Relevance: ${src.score}` : '';
        return `[${src.index}] ${src.title} (${src.domain}${dateNote}${scoreNote})\nExcerpt ${i + 1}: ${original?.content || src.snippet}`;
      })
      .join('\n\n');

    const summary = await generateText({
      systemInstruction:
        'You are a factual market research analyst. Summarize ONLY the evidence present in the provided Tavily search excerpts. Never invent numbers, dates, or claims not stated in the excerpts. Cite sources inline as [1], [2], etc.',
      prompt: `Topic: "${params.topic}" (${marketLabel})
Analytical Dimension: ${planItem.targetDimension}
Search Query: ${planItem.query}

Retrieved Tavily Search Results:
${evidenceBlock}

Write a concise, fact-dense factual summary (120-180 words) capturing concrete figures, dates, companies, policies, and findings directly from the retrieved excerpts above, citing the matching [index] tags.`,
      temperature: 0.15,
      maxTokens: 600,
    });

    rawFindings.push({
      query: planItem.query,
      dimension: planItem.targetDimension,
      summary,
      sourceIndices: matchedIndices,
    });
  };

  // Run in controlled batches of 2 to respect Tavily & Groq concurrency cleanly
  for (let i = 0; i < queriesToRun.length; i += 2) {
    const batch = queriesToRun.slice(i, i + 2);
    await Promise.all(batch.map((item) => executeQuery(item)));
  }

  const collectedSources = Array.from(sourcesMap.values());
  if (collectedSources.length === 0) {
    throw new PipelineError(
      'Tavily search returned no usable sources matching your queries and domain rules. Try relaxing domain filters or broadening the query.',
      404,
      'NO_SEARCH_RESULTS'
    );
  }

  return {
    provider: 'Tavily Web Search',
    queriesExecuted: queriesToRun.length,
    sources: collectedSources,
    rawFindings,
    filteredOutCount,
    appliedDomainRules:
      whitelist.length > 0 || blacklist.length > 0
        ? { whitelist, blacklist }
        : undefined,
  };
}

export async function runVerificationStage(params: {
  topic: string;
  market: string;
  webResearch: WebResearchOutput;
}): Promise<VerificationOutput> {
  const sourceCatalog = params.webResearch.sources
    .map((s) => {
      const extras = [
        s.reliability,
        s.publishedDate ? `Date: ${s.publishedDate}` : '',
        s.score !== undefined ? `Tavily score: ${s.score}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      return `[${s.index}] ${s.title} (${s.domain}) — ${extras}`;
    })
    .join('\n');

  const findingsText = params.webResearch.rawFindings
    .map(
      (f) =>
        `### Query (${f.dimension}): ${f.query}\nSources cited: [${f.sourceIndices.join(', ')}]\n${f.summary}`
    )
    .join('\n\n');

  const prompt = `Audit and extract verified quantitative facts, verifiable claims, and source credibility/domain authority evaluations strictly from the following Tavily web research findings on "${params.topic}" (${params.market || 'Global'}).

Available Sources:
${sourceCatalog || 'No external URLs returned; inspect findings carefully.'}

Findings:
${findingsText}

Return a JSON object with this exact structure:
{
  "metrics": [
    {
      "label": "Metric name",
      "value": "Exact reported figure",
      "unitOrContext": "Units and brief scope",
      "timeframe": "Reported year or period",
      "sourceIndex": 1,
      "confidence": "Verified" | "Corroborated" | "Single Source"
    }
  ],
  "verifiedClaims": [
    {
      "claim": "Specific factual claim found in the sources",
      "status": "Verified" | "Partial" | "Uncorroborated",
      "sourceIndices": [1],
      "note": "Short audit note distinguishing source-backed evidence vs inferred context"
    }
  ],
  "dataGaps": [
    "Explicit missing data or conflicting figure observed across sources"
  ],
  "sourceAudits": [
    {
      "sourceIndex": 1,
      "credibilityScore": 85,
      "domainAuthority": 80
    }
  ]
}

Rules:
- Extract 6 to 8 quantitative metrics strictly observed in the findings above. NEVER invent numbers.
- Extract 5 to 6 key factual claims with honest verification status and sourceIndices.
- Identify 2 to 3 honest dataGaps where public data is limited, outdated, or missing.
- Provide sourceAudits for EVERY source index in Available Sources (credibilityScore 0-100 and domainAuthority 0-100).`;

  const parsed = await generateStructuredJson<{
    metrics: VerificationOutput['metrics'];
    verifiedClaims: VerificationOutput['verifiedClaims'];
    dataGaps: string[];
    sourceAudits?: { sourceIndex: number; credibilityScore: number; domainAuthority: number }[];
  }>({
    systemInstruction:
      'You are an institutional fact-checker and financial data auditor. Analyze ONLY the Tavily sources and findings supplied. Clearly distinguish source-verified facts from inferred analysis and missing data. Never invent figures.',
    prompt,
    fallbackMsg: 'Verification stage failed to produce structured output.',
  });

  const verifiedClaims = (parsed.verifiedClaims ?? []).map((c) => ({
    ...c,
    sourceIndices: Array.isArray(c.sourceIndices) ? c.sourceIndices : [],
    status:
      c.status === 'Verified' || c.status === 'Partial' ? c.status : ('Uncorroborated' as const),
  }));

  const metrics = (parsed.metrics ?? []).map((m) => ({
    ...m,
    sourceIndex: typeof m.sourceIndex === 'number' ? m.sourceIndex : 1,
    confidence:
      m.confidence === 'Verified' || m.confidence === 'Corroborated'
        ? m.confidence
        : ('Single Source' as const),
  }));

  const defaultScoresByReliability: Record<WebSource['reliability'], { cred: number; da: number }> = {
    Institutional: { cred: 90, da: 84 },
    Primary: { cred: 85, da: 78 },
    News: { cred: 75, da: 76 },
    Industry: { cred: 69, da: 62 },
  };

  const rawAuditMap = new Map<number, { credibilityScore: number; domainAuthority: number }>();
  for (const item of parsed.sourceAudits ?? []) {
    if (typeof item.sourceIndex === 'number') {
      rawAuditMap.set(item.sourceIndex, {
        credibilityScore: Math.min(100, Math.max(20, Math.round(item.credibilityScore))),
        domainAuthority: Math.min(100, Math.max(15, Math.round(item.domainAuthority))),
      });
    }
  }

  const sourceAudits: SourceAudit[] = params.webResearch.sources.map((src) => {
    const scored = rawAuditMap.get(src.index);
    const fallback = defaultScoresByReliability[src.reliability];
    const supportCount =
      verifiedClaims.filter((c) => c.sourceIndices.includes(src.index)).length +
      metrics.filter((m) => m.sourceIndex === src.index).length;
    return {
      sourceIndex: src.index,
      domain: src.domain,
      reliability: src.reliability,
      credibilityScore: scored?.credibilityScore ?? fallback.cred,
      domainAuthority: scored?.domainAuthority ?? fallback.da,
      claimSupportCount: supportCount,
    };
  });

  const buckets: { tier: string; range: string; filter: (s: number) => boolean }[] = [
    { tier: 'High', range: '80–100', filter: (s) => s >= 80 },
    { tier: 'Moderate', range: '60–79', filter: (s) => s >= 60 && s < 80 },
    { tier: 'Limited', range: '<60', filter: (s) => s < 60 },
  ];

  const credibilityDistribution: CredibilityBucket[] = buckets.map((b) => {
    const matched = sourceAudits.filter((a) => b.filter(a.credibilityScore));
    const avgScore =
      matched.length > 0
        ? Math.round(matched.reduce((sum, a) => sum + a.credibilityScore, 0) / matched.length)
        : 0;
    return {
      tier: b.tier,
      range: b.range,
      count: matched.length,
      avgScore,
    };
  });

  return {
    metrics,
    verifiedClaims,
    dataGaps: parsed.dataGaps ?? [],
    sourceAudits,
    credibilityDistribution,
  };
}

export async function runSynthesisStage(params: {
  topic: string;
  market: string;
  webResearch: WebResearchOutput;
  verification: VerificationOutput;
}): Promise<SynthesisOutput> {
  const prompt = `Synthesize the verified market intelligence for "${params.topic}" in "${params.market || 'Global'}" using ONLY the provided verification and Tavily research context.

Verified Metrics:
${JSON.stringify(params.verification.metrics)}

Verified Claims:
${JSON.stringify(params.verification.verifiedClaims)}

Raw Research Context:
${params.webResearch.rawFindings.map((f) => `[${f.dimension}] ${f.summary}`).join('\n\n')}

Return a JSON object with this exact shape:
{
  "marketDrivers": [
    {
      "title": "Driver title (highlight market opportunities & catalysts)",
      "impact": "High" | "Medium",
      "description": "Concise 2-sentence explanation grounded in the evidence",
      "sourceIndices": [1, 2]
    }
  ],
  "barriersAndRisks": [
    {
      "title": "Barrier or risk title",
      "severity": "High" | "Medium",
      "description": "Concise 2-sentence explanation grounded in the evidence",
      "sourceIndices": [1]
    }
  ],
  "competitiveLandscape": [
    {
      "name": "Company or entity name",
      "category": "Segment / category",
      "positioning": "Market positioning summary",
      "keyMove": "Notable recent strategic move grounded in sources",
      "sourceIndices": [1]
    }
  ],
  "policyEnvironment": "Concise 3-4 sentence summary covering regulatory policy environment and strategic implications."
}

Requirements:
- Exactly 4 marketDrivers (capturing key growth drivers and market opportunities).
- Exactly 4 barriersAndRisks.
- 4 to 6 competitiveLandscape participants.
- All sourceIndices must reference real source indices from the research context.`;

  const parsed = await generateStructuredJson<SynthesisOutput>({
    systemInstruction:
      'You are a principal industry analyst synthesizing competitive dynamics, policy frameworks, market opportunities, and strategic implications strictly from supplied research.',
    prompt,
    fallbackMsg: 'Synthesis stage failed to structure findings.',
  });

  return {
    marketDrivers: (parsed.marketDrivers ?? []).map((d) => ({
      ...d,
      impact: d.impact === 'High' ? 'High' : 'Medium',
      sourceIndices: Array.isArray(d.sourceIndices) ? d.sourceIndices : [],
    })),
    barriersAndRisks: (parsed.barriersAndRisks ?? []).map((b) => ({
      ...b,
      severity: b.severity === 'High' ? 'High' : 'Medium',
      sourceIndices: Array.isArray(b.sourceIndices) ? b.sourceIndices : [],
    })),
    competitiveLandscape: (parsed.competitiveLandscape ?? []).map((p) => ({
      ...p,
      sourceIndices: Array.isArray(p.sourceIndices) ? p.sourceIndices : [],
    })),
    policyEnvironment: parsed.policyEnvironment ?? '',
  };
}

export async function runDraftingStage(params: {
  topic: string;
  market: string;
  planner: PlannerOutput;
  webResearch: WebResearchOutput;
  verification: VerificationOutput;
  synthesis: SynthesisOutput;
}): Promise<DraftingOutput> {
  const maxSourceIdx = Math.max(1, params.webResearch.sources.length);

  const prompt = `Draft a structured, publication-grade market intelligence report on "${params.topic}" (${params.market || 'Global'}) based strictly on the verified research below.

Objective: ${params.planner.objective}
Verified Metrics: ${JSON.stringify(params.verification.metrics)}
Policy Environment: ${params.synthesis.policyEnvironment}
Drivers: ${JSON.stringify(params.synthesis.marketDrivers)}
Barriers: ${JSON.stringify(params.synthesis.barriersAndRisks)}
Competitive Landscape: ${JSON.stringify(params.synthesis.competitiveLandscape)}
Data Gaps: ${JSON.stringify(params.verification.dataGaps)}

Return a JSON object with this exact shape:
{
  "headline": "Authoritative publication headline",
  "subtitle": "Crisp 1-sentence subtitle",
  "sections": [
    {
      "id": "sec-1",
      "number": "01",
      "title": "Market Overview & Trajectory",
      "content": "Two crisp analytical paragraphs separated by \\n\\n with inline citations like [1], [2].",
      "keyTakeaway": "1-sentence key takeaway.",
      "tableData": {
        "headers": ["Indicator", "Value", "Context"],
        "rows": [["...", "...", "..."]]
      }
    }
  ]
}

Rules:
- Write 5 distinct sections numbered "01" through "05":
  01: Market Overview & Trajectory
  02: Regulatory & Policy Framework
  03: Competitive Landscape & Key Players
  04: Adoption Economics & Infrastructure
  05: Structural Risks & Outlook
- Use inline numeric citations like [1], [2] referencing source indices between 1 and ${maxSourceIdx}.
- Include a structured tableData (headers + 3-5 rows) on Section 03 (Competitive Matrix) and Section 01 or 02 (Key Market Indicators / Policy Milestones). Omit tableData on other sections.
- Each section must have 2 well-written analytical paragraphs and a 1-sentence keyTakeaway.`;

  const parsed = await generateStructuredJson<Omit<DraftingOutput, 'wordCount'>>({
    systemInstruction:
      'You are a lead editor at an institutional market research firm. Write crisp, analytical, citation-backed prose with zero fluff.',
    prompt,
    fallbackMsg: 'Report drafting returned an invalid response.',
    maxTokens: 6000,
  });

  const sections = (parsed.sections ?? []).map((sec, idx) => ({
    ...sec,
    id: sec.id || `sec-${idx + 1}`,
    number: sec.number || String(idx + 1).padStart(2, '0'),
    tableData:
      sec.tableData && sec.tableData.headers?.length > 0 && sec.tableData.rows?.length > 0
        ? sec.tableData
        : undefined,
  }));

  const wordCount = sections.reduce(
    (acc, s) => acc + `${s.title} ${s.content} ${s.keyTakeaway}`.split(/\s+/).filter(Boolean).length,
    0
  );

  return {
    headline: parsed.headline || params.topic,
    subtitle: parsed.subtitle || params.planner.scopeSummary,
    sections,
    wordCount,
  };
}

export async function runBriefingStage(params: {
  topic: string;
  market: string;
  webResearch: WebResearchOutput;
  verification: VerificationOutput;
  synthesis: SynthesisOutput;
  drafting: DraftingOutput;
}): Promise<BriefingOutput> {
  const prompt = `Create the final executive briefing for "${params.topic}" (${params.market || 'Global'}).

Headline: ${params.drafting.headline}
Verified Metrics: ${JSON.stringify(params.verification.metrics)}
Drivers: ${JSON.stringify(params.synthesis.marketDrivers)}
Barriers: ${JSON.stringify(params.synthesis.barriersAndRisks)}
Sources Collected: ${params.webResearch.sources.length}

Return a JSON object with this exact shape:
{
  "executiveSummary": "3-4 crisp sentences summarizing the single most important strategic conclusion.",
  "headlineStats": [
    {
      "label": "Indicator label",
      "value": "Exact figure from verified metrics or source count",
      "deltaOrContext": "Timeframe or context"
    }
  ],
  "strategicRecommendations": [
    {
      "horizon": "Immediate" | "Near-Term" | "Long-Term",
      "action": "Concrete strategic action",
      "rationale": "Research-backed rationale"
    }
  ],
  "chartData": [
    {
      "label": "Dimension or category label",
      "value": 4,
      "unit": "Sources"
    }
  ]
}

Rules:
- headlineStats: exactly 4 grounded indicators using strictly real figures from Verified Metrics or verified counts (never invent statistics).
- strategicRecommendations: exactly 3 recommendations spanning 'Immediate', 'Near-Term', and 'Long-Term'.
- chartData: 4 to 6 numeric data points suitable for a horizontal comparison chart derived strictly from verified research coverage or comparable metrics sharing the same unit.`;

  const parsed = await generateStructuredJson<BriefingOutput>({
    systemInstruction:
      'You are an executive strategy advisor distilling multi-source research into crisp decision-ready guidance without inventing statistics.',
    prompt,
    fallbackMsg: 'Executive briefing stage failed to parse.',
  });

  return {
    executiveSummary: parsed.executiveSummary ?? '',
    headlineStats: (parsed.headlineStats ?? []).slice(0, 4),
    strategicRecommendations: (parsed.strategicRecommendations ?? []).map((r) => ({
      ...r,
      horizon:
        r.horizon === 'Immediate' || r.horizon === 'Near-Term' || r.horizon === 'Long-Term'
          ? r.horizon
          : 'Near-Term',
    })),
    chartData: (parsed.chartData ?? []).map((pt) => ({
      label: pt.label,
      value: typeof pt.value === 'number' && !Number.isNaN(pt.value) ? pt.value : 0,
      unit: pt.unit || 'Units',
    })),
  };
}

export interface ChatResearchContext {
  topic: string;
  market: string;
  executiveSummary?: string;
  metricsSummary?: string;
  sourcesSummary?: string;
  synthesisSummary?: string;
}

const PERSONA_INSTRUCTIONS: Record<ChatPersona, { rolePrompt: string; temperature: number }> = {
  strategist: {
    temperature: 0.25,
    rolePrompt:
      'You are the Meridian Senior Market Strategist. Focus on competitive positioning, market sizing, unit economics, entry strategy, and growth catalysts. Cite sources using [1], [2] notation when present in context.',
  },
  auditor: {
    temperature: 0.15,
    rolePrompt:
      'You are the Meridian Policy & Risk Auditor. Scrutinize regulatory dependencies, source credibility, conflicting figures, public data gaps, and execution risks. Always flag uncorroborated assumptions clearly.',
  },
  briefer: {
    temperature: 0.2,
    rolePrompt:
      'You are the Meridian Executive Briefer. Deliver crisp, fast, board-ready answers with scannable bullet points, key figures upfront, and direct recommendations. Keep responses tight and actionable.',
  },
};

export async function streamResearchChat(params: {
  persona: ChatPersona;
  history: ChatMessage[];
  message: string;
  researchContext?: ChatResearchContext;
  onChunk: (text: string) => void;
}): Promise<void> {
  const cfg = PERSONA_INSTRUCTIONS[params.persona] ?? PERSONA_INSTRUCTIONS.strategist;

  const contextBlock = params.researchContext
    ? `\n\nActive Research Dossier:
- Topic: ${params.researchContext.topic}
- Market: ${params.researchContext.market}
${params.researchContext.executiveSummary ? `- Executive Summary: ${params.researchContext.executiveSummary}` : ''}
${params.researchContext.metricsSummary ? `- Key Metrics:\n${params.researchContext.metricsSummary}` : ''}
${params.researchContext.synthesisSummary ? `- Synthesis:\n${params.researchContext.synthesisSummary}` : ''}
${params.researchContext.sourcesSummary ? `- Grounded Sources:\n${params.researchContext.sourcesSummary}` : ''}`
    : '\n\nNo active research dossier is loaded yet. Answer general market intelligence and research methodology questions helpfully and suggest running the 6-stage pipeline when live web data is needed.';

  const systemInstruction = `${cfg.rolePrompt}${contextBlock}\n\nKeep answers factual, well-structured, and free of filler.`;

  const validHistory = params.history
    .filter((m) => m.text && m.text.trim().length > 0)
    .slice(-16)
    .map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
      content: m.text,
    }));

  await streamChatCompletion({
    systemInstruction,
    history: validHistory,
    message: params.message,
    temperature: cfg.temperature,
    onChunk: params.onChunk,
  });
}

function buildMonthSlots(timeframe: TrendTimeframe): { period: string; isoMonth: string }[] {
  const count = timeframe === '6M' ? 6 : timeframe === '24M' ? 24 : 12;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date();
  const endYear = now.getUTCFullYear();
  const endMonthIndex = now.getUTCMonth();
  const slots: { period: string; isoMonth: string }[] = [];

  for (let offset = count - 1; offset >= 0; offset--) {
    const totalMonths = endYear * 12 + endMonthIndex - offset;
    const yr = Math.floor(totalMonths / 12);
    const mo = totalMonths % 12;
    slots.push({
      period: `${monthNames[mo]} ${yr}`,
      isoMonth: `${yr}-${String(mo + 1).padStart(2, '0')}`,
    });
  }
  return slots;
}

export async function runTrendAnalysis(params: {
  topic: string;
  market: string;
  timeframe: TrendTimeframe;
  customKeywords?: string[];
  planner?: PlannerOutput;
  webResearch?: WebResearchOutput;
  verification?: VerificationOutput;
  synthesis?: SynthesisOutput;
}): Promise<TrendAnalysisOutput> {
  const marketLabel = params.market || 'Global';
  const slots = buildMonthSlots(params.timeframe);
  const cleanedCustom = (params.customKeywords ?? [])
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 4);

  const sessionContextParts: string[] = [];
  if (params.planner?.searchQueries?.length) {
    sessionContextParts.push(
      `Planned Queries: ${params.planner.searchQueries.slice(0, 5).map((q) => q.query).join(' | ')}`
    );
  }
  if (params.synthesis?.competitiveLandscape?.length) {
    sessionContextParts.push(
      `Key Players: ${params.synthesis.competitiveLandscape.slice(0, 4).map((p) => p.name).join(', ')}`
    );
  }
  if (params.verification?.metrics?.length) {
    sessionContextParts.push(
      `Verified Figures: ${params.verification.metrics.slice(0, 5).map((m) => `${m.label}: ${m.value} (${m.timeframe})`).join('; ')}`
    );
  }
  if (params.webResearch?.rawFindings?.length) {
    sessionContextParts.push(
      `Research Summary: ${params.webResearch.rawFindings.slice(0, 3).map((f) => f.summary.slice(0, 260)).join('\n')}`
    );
  }

  // Step 1: Real web search via Tavily for demand momentum, search trends, and dated inflection milestones
  const keywordHint = cleanedCustom.length > 0 ? cleanedCustom.join(' ') : '';
  const trendQueries = [
    `${params.topic} ${marketLabel} market growth trends demand 2025 2026 ${keywordHint}`.trim(),
    `${params.topic} ${marketLabel} policy announcements launches milestones ${keywordHint}`.trim(),
  ];

  const tavilyBatches = await Promise.all(
    trendQueries.map((q) =>
      searchTavily({
        query: q,
        maxResults: 5,
        searchDepth: 'basic',
      })
    )
  );

  const flatResults = tavilyBatches.flat();
  const sourceMap = new Map<string, TrendSourceRef>();
  for (const item of flatResults) {
    if (!sourceMap.has(item.domain)) {
      sourceMap.set(item.domain, {
        title: item.title || `${item.domain} — Trend Reference`,
        url: item.url,
        domain: item.domain,
      });
    }
  }
  const sources = Array.from(sourceMap.values()).slice(0, 8);

  const tavilySignals = flatResults
    .slice(0, 10)
    .map(
      (r, idx) =>
        `[${idx + 1}] ${r.title} (${r.domain}${r.publishedDate ? `, ${r.publishedDate}` : ''}): ${r.content.slice(0, 320)}`
    )
    .join('\n\n');

  // Step 2: Structured time-series construction via Groq
  const structuringPrompt = `Construct a structured time-series keyword momentum & search volume index JSON dataset for "${params.topic}" in "${marketLabel}" across the exact ${slots.length} monthly periods listed below.

Exact Periods (chronological order — preserve exact period and isoMonth strings):
${slots.map((s) => `${s.isoMonth} (${s.period})`).join(', ')}

${cleanedCustom.length > 0 ? `Tracked Keywords (use these exact keywords in order as kw1..kw${cleanedCustom.length}): ${cleanedCustom.join(', ')}` : 'Select 4 distinct, concrete, high-signal market keywords relevant to this topic and geography for kw1..kw4.'}

Tavily Web Search Signals:
${tavilySignals || 'Use dossier signals below.'}
${sessionContextParts.length > 0 ? `\nDossier Signals:\n${sessionContextParts.join('\n')}` : ''}

Return a JSON object with this exact shape:
{
  "methodologyNote": "1-2 transparent sentences explaining the 0-100 normalized search volume index derived from Tavily web signals and milestone timelines.",
  "keywordLabels": ["Keyword 1", "Keyword 2", "Keyword 3", "Keyword 4"],
  "points": [
    {
      "period": "${slots[0].period}",
      "isoMonth": "${slots[0].isoMonth}",
      "kw1": 45,
      "kw2": 38,
      "kw3": 52,
      "kw4": 30,
      "catalystNote": "Optional brief event note ONLY on 2-4 inflection months"
    }
  ],
  "keyInflections": [
    {
      "period": "Month YYYY",
      "keyword": "Matching keyword",
      "event": "Concise description of catalyst observed in Tavily sources"
    }
  ]
}

Rules:
- points must contain ALL ${slots.length} exact periods listed above.
- Each keyword index (kw1..kw4) is an integer 0 to 100 (100 = peak relative attention in the window).
- Include catalystNote ONLY on 2-4 months with notable announcements, launches, or policy events found in the sources.`;

  const structured = await generateStructuredJson<{
    methodologyNote: string;
    keywordLabels: string[];
    points: {
      period: string;
      isoMonth: string;
      kw1: number;
      kw2: number;
      kw3: number;
      kw4: number;
      catalystNote?: string;
    }[];
    keyInflections: { period: string; keyword: string; event: string }[];
  }>({
    systemInstruction:
      'You are a quantitative market intelligence analyst specializing in temporal search demand indexing and keyword momentum grounded in Tavily web search results.',
    prompt: structuringPrompt,
    fallbackMsg: 'Trend analysis returned an unreadable structure.',
  });

  const activeKeywordNames =
    cleanedCustom.length > 0
      ? cleanedCustom
      : (structured.keywordLabels ?? []).map((k) => k.trim()).filter(Boolean).slice(0, 4);
  if (activeKeywordNames.length === 0) {
    activeKeywordNames.push(params.topic);
  }

  const clampIdx = (val: number | undefined, fallback = 45) =>
    Math.min(100, Math.max(5, Math.round(typeof val === 'number' && !Number.isNaN(val) ? val : fallback)));

  const kwKeys: ('kw1' | 'kw2' | 'kw3' | 'kw4')[] = ['kw1', 'kw2', 'kw3', 'kw4'];

  const rawPoints = structured.points ?? [];
  const series: TrendDataPoint[] = slots.map((slot, i) => {
    const matched = rawPoints.find((p) => p.isoMonth === slot.isoMonth) ?? rawPoints[i];
    const row: TrendDataPoint = {
      period: slot.period,
      isoMonth: slot.isoMonth,
      compositeVolumeIndex: 0,
      momentumScore: 0,
      catalystNote: matched?.catalystNote?.trim() || undefined,
    };

    const vals: number[] = [];
    activeKeywordNames.forEach((_name, kIdx) => {
      const key = kwKeys[kIdx];
      const v = clampIdx(matched?.[key], 40 + (i % 5) * 6);
      row[key] = v;
      vals.push(v);
    });

    row.compositeVolumeIndex = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
    return row;
  });

  for (let i = 0; i < series.length; i++) {
    if (i === 0) {
      series[i].momentumScore = 0;
    } else {
      const prev = Math.max(1, series[i - 1].compositeVolumeIndex);
      const curr = series[i].compositeVolumeIndex;
      series[i].momentumScore = Math.round(((curr - prev) / prev) * 1000) / 10;
    }
  }

  const keywords: TrendKeywordSeries[] = activeKeywordNames.map((keyword, kIdx) => {
    const key = kwKeys[kIdx];
    const values = series.map((pt) => pt[key] ?? 0);
    const firstVal = Math.max(1, values[0] ?? 1);
    const currentIndex = values[values.length - 1] ?? 0;
    const momentumDeltaPct = Math.round(((currentIndex - firstVal) / firstVal) * 1000) / 10;

    let peakIndex = -1;
    let peakPeriod = series[0]?.period ?? '';
    series.forEach((pt, idx) => {
      const v = values[idx];
      if (v > peakIndex) {
        peakIndex = v;
        peakPeriod = pt.period;
      }
    });

    const recentSlice = values.slice(-3);
    const recentChange =
      recentSlice.length >= 2
        ? recentSlice[recentSlice.length - 1] - recentSlice[0]
        : currentIndex - firstVal;

    const velocityLabel: TrendKeywordSeries['velocityLabel'] =
      momentumDeltaPct >= 12 || recentChange >= 6
        ? 'Accelerating'
        : momentumDeltaPct <= -8 || recentChange <= -6
          ? 'Cooling'
          : 'Steady';

    return {
      key,
      keyword,
      currentIndex,
      momentumDeltaPct,
      peakPeriod,
      peakIndex,
      velocityLabel,
    };
  });

  return {
    topic: params.topic,
    market: marketLabel,
    timeframe: params.timeframe,
    generatedAt: new Date().toISOString(),
    methodologyNote:
      structured.methodologyNote ||
      'Normalized 0–100 relative search volume index synthesized from Tavily web search signals and milestone timelines.',
    keywords,
    series,
    keyInflections: (structured.keyInflections ?? []).slice(0, 6),
    sources,
  };
}
