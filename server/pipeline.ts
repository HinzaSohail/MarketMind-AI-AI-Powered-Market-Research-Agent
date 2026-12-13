import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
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

export class PipelineError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'PIPELINE_ERROR') {
    super(message);
    this.name = 'PipelineError';
    this.status = status;
    this.code = code;
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    throw new PipelineError(
      'No LLM API key is configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      401,
      'MISSING_API_KEY'
    );
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiError(err: unknown): PipelineError {
  if (err instanceof PipelineError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('invalid api key')
  ) {
    return new PipelineError(
      'The AI provider rejected the configured API key. Verify GEMINI_API_KEY in Settings > Secrets.',
      401,
      'INVALID_API_KEY'
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new PipelineError(
      'Rate limit or quota reached while executing this stage. Please wait a moment and retry.',
      429,
      'RATE_LIMIT'
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new PipelineError(
      'Model endpoint not found. Verify server model configuration.',
      404,
      'MODEL_NOT_FOUND'
    );
  }
  return new PipelineError(msg || 'An unexpected error occurred during research execution.', 500, 'UPSTREAM_ERROR');
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const mapped = mapGeminiError(err);
      const retryable = mapped.status === 429 || mapped.status >= 500;
      if (!retryable || attempt === maxRetries) {
        throw mapped;
      }
      const delayMs = 900 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw mapGeminiError(lastErr);
}

function parseJsonSafe<T>(raw: string | undefined, fallbackMsg: string): T {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '');
  if (!cleaned) {
    throw new PipelineError(fallbackMsg, 502, 'EMPTY_MODEL_RESPONSE');
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new PipelineError(fallbackMsg, 502, 'INVALID_JSON_RESPONSE');
  }
}

export async function runPlannerStage(params: {
  topic: string;
  market: string;
  focusNotes?: string;
  depth: ResearchDepth;
}): Promise<PlannerOutput> {
  const ai = getAiClient();
  const subQuestionCount = params.depth === 'deep' ? 6 : 5;
  const queryCount = params.depth === 'deep' ? 8 : 6;

  const prompt = `Design a focused market & strategic research plan.
Topic: "${params.topic}"
Target Market / Geography: "${params.market || 'Global'}"
Additional Focus Notes: "${params.focusNotes || 'None specified'}"
Research Depth: ${params.depth}

Produce:
1. A concise 1-2 sentence objective and 1-sentence scopeSummary.
2. Exactly ${subQuestionCount} high-value sub-questions spanning distinct analytical dimensions (Market Sizing, Policy & Regulation, Competitive Landscape, Infrastructure & Supply Chain, Economics & Adoption, Risks & Outlook).
3. Exactly ${queryCount} concrete, search-engine-ready web search queries specifically tailored to the target market "${params.market || 'Global'}" and recent 2024-2026 developments.`;

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a senior market intelligence strategist. Output crisp, non-generic research plans tailored to the exact geography and industry.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            objective: { type: Type.STRING },
            scopeSummary: { type: Type.STRING },
            subQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  dimension: { type: Type.STRING },
                  question: { type: Type.STRING },
                  priority: { type: Type.STRING },
                },
                required: ['id', 'dimension', 'question', 'priority'],
              },
            },
            searchQueries: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  query: { type: Type.STRING },
                  targetDimension: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                },
                required: ['id', 'query', 'targetDimension', 'rationale'],
              },
            },
          },
          required: ['objective', 'scopeSummary', 'subQuestions', 'searchQueries'],
        },
      },
    });

    const parsed = parseJsonSafe<PlannerOutput>(
      response.text,
      'Planner returned an unreadable structure.'
    );
    return {
      ...parsed,
      subQuestions: (parsed.subQuestions ?? []).map((q, idx) => ({
        ...q,
        id: q.id || `sq-${idx + 1}`,
        priority: q.priority === 'High' ? 'High' : 'Medium',
      })),
      searchQueries: (parsed.searchQueries ?? []).map((q, idx) => ({
        ...q,
        id: q.id || `q-${idx + 1}`,
      })),
    };
  });
}

function classifySourceReliability(domainOrTitle: string): WebSource['reliability'] {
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

function extractDomain(url: string, title: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host.includes('vertexaisearch.cloud.google.com') && title.includes('.')) {
      return title.replace(/^www\./, '').split('/')[0];
    }
    return host;
  } catch {
    return title || 'web-source';
  }
}

function normalizeDomainPattern(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('?')[0]
    .trim();
}

function matchesDomainRule(domain: string, ruleList: string[]): boolean {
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
  const ai = getAiClient();
  const maxQueries = params.depth === 'deep' ? 6 : 4;
  const queriesToRun = params.planner.searchQueries.slice(0, maxQueries);

  const whitelist = (params.domainRules?.whitelist ?? [])
    .map(normalizeDomainPattern)
    .filter(Boolean);
  const blacklist = (params.domainRules?.blacklist ?? [])
    .map(normalizeDomainPattern)
    .filter(Boolean);

  const sourcesMap = new Map<string, WebSource>();
  const rawFindings: RawQueryFinding[] = [];
  let filteredOutCount = 0;

  const siteFilterHint =
    whitelist.length > 0 && whitelist.length <= 4
      ? ` (${whitelist.map((d) => `site:${d}`).join(' OR ')})`
      : '';
  const excludeHint =
    blacklist.length > 0 && blacklist.length <= 5
      ? ` ${blacklist.map((d) => `-site:${d}`).join(' ')}`
      : '';

  const domainDirective = [
    whitelist.length > 0
      ? `Prioritize and restrict evidence to these preferred domains: ${whitelist.join(', ')}.`
      : '',
    blacklist.length > 0
      ? `Strictly exclude and ignore information from: ${blacklist.join(', ')}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const executeQuery = async (planItem: { query: string; targetDimension: string }) => {
    const effectiveQuery = `${planItem.query}${siteFilterHint}${excludeHint}`.trim();

    return withRetry(async () => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Perform live web research on the following query for a market intelligence brief on "${params.topic}" in "${params.market || 'Global'}".
Search Query: ${effectiveQuery}
Analytical Dimension: ${planItem.targetDimension}
${domainDirective ? `Source Constraints: ${domainDirective}\n` : ''}
Provide a concise, fact-dense factual summary (120-180 words) citing concrete statistics, dates, companies, policies, and market figures directly observed from web search results. Avoid vague generalities.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const matchedIndices: number[] = [];

      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title || 'Web Source';
        if (!uri) continue;

        const key = uri.trim();
        const domain = extractDomain(key, title);

        if (blacklist.length > 0 && matchesDomainRule(domain, blacklist)) {
          filteredOutCount += 1;
          continue;
        }
        if (whitelist.length > 0 && !matchesDomainRule(domain, whitelist)) {
          filteredOutCount += 1;
          continue;
        }

        let existing = sourcesMap.get(key);
        if (!existing) {
          const nextIndex = sourcesMap.size + 1;
          existing = {
            id: `src-${nextIndex}`,
            index: nextIndex,
            title: title === domain ? `${domain} — ${planItem.targetDimension}` : title,
            url: key,
            domain,
            queryMatched: planItem.query,
            snippet: (response.text ?? '').slice(0, 220).replace(/\s+/g, ' ').trim() + '...',
            reliability: classifySourceReliability(`${domain} ${title}`),
          };
          sourcesMap.set(key, existing);
        }
        if (!matchedIndices.includes(existing.index)) {
          matchedIndices.push(existing.index);
        }
      }

      rawFindings.push({
        query: planItem.query,
        dimension: planItem.targetDimension,
        summary: (response.text ?? '').trim(),
        sourceIndices: matchedIndices,
      });
    });
  };

  // Run in parallel batches of 3 to stay fast and respect rate limits
  for (let i = 0; i < queriesToRun.length; i += 3) {
    const batch = queriesToRun.slice(i, i + 3);
    await Promise.all(batch.map((item) => executeQuery(item)));
  }

  return {
    provider: 'Live Web Search Grounding',
    queriesExecuted: queriesToRun.length,
    sources: Array.from(sourcesMap.values()),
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
  const ai = getAiClient();
  const sourceCatalog = params.webResearch.sources
    .map((s) => `[${s.index}] ${s.title} (${s.domain})`)
    .join('\n');
  const findingsText = params.webResearch.rawFindings
    .map(
      (f) =>
        `### Query (${f.dimension}): ${f.query}\nSources cited: [${f.sourceIndices.join(', ')}]\n${f.summary}`
    )
    .join('\n\n');

  const prompt = `Audit and extract verified quantitative facts, verifiable claims, and source credibility/domain authority evaluations from the following web research findings on "${params.topic}" (${params.market || 'Global'}).

Available Sources:
${sourceCatalog || 'No external URLs returned; inspect findings carefully.'}

Findings:
${findingsText}

Extract:
1. 6 to 8 concrete quantitative metrics (market size, growth rates, unit sales, tariffs, subsidies, investment sums, targets) with exact value, unitOrContext, timeframe, sourceIndex (1-based index from Available Sources, or 1 if general), and confidence ('Verified' | 'Corroborated' | 'Single Source').
2. 5 to 6 key factual claims with verification status ('Verified' | 'Partial' | 'Uncorroborated'), sourceIndices, and a short audit note.
3. 2 to 3 honest dataGaps where public data is limited, outdated, or conflicting.
4. sourceAudits: For each source in Available Sources (by sourceIndex), assign an honest credibilityScore (0-100 based on primary/institutional rigor, citations, and objectivity) and domainAuthority (0-100 estimated web domain authority for that publication/institution).`;

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an institutional fact-checker and financial data analyst. Never invent numbers not present in the findings.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            metrics: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.STRING },
                  unitOrContext: { type: Type.STRING },
                  timeframe: { type: Type.STRING },
                  sourceIndex: { type: Type.INTEGER },
                  confidence: { type: Type.STRING },
                },
                required: ['label', 'value', 'unitOrContext', 'timeframe', 'sourceIndex', 'confidence'],
              },
            },
            verifiedClaims: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  claim: { type: Type.STRING },
                  status: { type: Type.STRING },
                  sourceIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                  note: { type: Type.STRING },
                },
                required: ['claim', 'status', 'sourceIndices', 'note'],
              },
            },
            dataGaps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            sourceAudits: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sourceIndex: { type: Type.INTEGER },
                  credibilityScore: { type: Type.INTEGER },
                  domainAuthority: { type: Type.INTEGER },
                },
                required: ['sourceIndex', 'credibilityScore', 'domainAuthority'],
              },
            },
          },
          required: ['metrics', 'verifiedClaims', 'dataGaps', 'sourceAudits'],
        },
      },
    });

    const parsed = parseJsonSafe<{
      metrics: VerificationOutput['metrics'];
      verifiedClaims: VerificationOutput['verifiedClaims'];
      dataGaps: string[];
      sourceAudits?: { sourceIndex: number; credibilityScore: number; domainAuthority: number }[];
    }>(response.text, 'Verification stage failed to produce structured output.');

    const verifiedClaims = (parsed.verifiedClaims ?? []).map((c) => ({
      ...c,
      status:
        c.status === 'Verified' || c.status === 'Partial' ? c.status : ('Uncorroborated' as const),
    }));

    const metrics = (parsed.metrics ?? []).map((m) => ({
      ...m,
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
      rawAuditMap.set(item.sourceIndex, {
        credibilityScore: Math.min(100, Math.max(20, Math.round(item.credibilityScore))),
        domainAuthority: Math.min(100, Math.max(15, Math.round(item.domainAuthority))),
      });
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
  });
}

export async function runSynthesisStage(params: {
  topic: string;
  market: string;
  webResearch: WebResearchOutput;
  verification: VerificationOutput;
}): Promise<SynthesisOutput> {
  const ai = getAiClient();
  const prompt = `Synthesize the verified market intelligence for "${params.topic}" in "${params.market || 'Global'}".

Verified Metrics:
${JSON.stringify(params.verification.metrics)}

Verified Claims:
${JSON.stringify(params.verification.verifiedClaims)}

Raw Research Context:
${params.webResearch.rawFindings.map((f) => `[${f.dimension}] ${f.summary}`).join('\n\n')}

Produce:
1. 4 key marketDrivers (title, impact: 'High'|'Medium', concise 2-sentence description, sourceIndices).
2. 4 barriersAndRisks (title, severity: 'High'|'Medium', concise 2-sentence description, sourceIndices).
3. 4 to 6 competitiveLandscape participants (name, category, positioning, keyMove, sourceIndices).
4. A concise 3-4 sentence policyEnvironment summary.`;

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a principal industry analyst synthesizing competitive dynamics, policy frameworks, and adoption catalysts.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            marketDrivers: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  impact: { type: Type.STRING },
                  description: { type: Type.STRING },
                  sourceIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                },
                required: ['title', 'impact', 'description', 'sourceIndices'],
              },
            },
            barriersAndRisks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  severity: { type: Type.STRING },
                  description: { type: Type.STRING },
                  sourceIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                },
                required: ['title', 'severity', 'description', 'sourceIndices'],
              },
            },
            competitiveLandscape: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  category: { type: Type.STRING },
                  positioning: { type: Type.STRING },
                  keyMove: { type: Type.STRING },
                  sourceIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                },
                required: ['name', 'category', 'positioning', 'keyMove', 'sourceIndices'],
              },
            },
            policyEnvironment: { type: Type.STRING },
          },
          required: ['marketDrivers', 'barriersAndRisks', 'competitiveLandscape', 'policyEnvironment'],
        },
      },
    });

    const parsed = parseJsonSafe<SynthesisOutput>(
      response.text,
      'Synthesis stage failed to structure findings.'
    );
    return {
      marketDrivers: (parsed.marketDrivers ?? []).map((d) => ({
        ...d,
        impact: d.impact === 'High' ? 'High' : 'Medium',
      })),
      barriersAndRisks: (parsed.barriersAndRisks ?? []).map((b) => ({
        ...b,
        severity: b.severity === 'High' ? 'High' : 'Medium',
      })),
      competitiveLandscape: parsed.competitiveLandscape ?? [],
      policyEnvironment: parsed.policyEnvironment ?? '',
    };
  });
}

export async function runDraftingStage(params: {
  topic: string;
  market: string;
  planner: PlannerOutput;
  webResearch: WebResearchOutput;
  verification: VerificationOutput;
  synthesis: SynthesisOutput;
}): Promise<DraftingOutput> {
  const ai = getAiClient();
  const maxSourceIdx = Math.max(1, params.webResearch.sources.length);

  const prompt = `Draft a structured, publication-grade market intelligence report on "${params.topic}" (${params.market || 'Global'}).

Objective: ${params.planner.objective}
Verified Metrics: ${JSON.stringify(params.verification.metrics)}
Policy Environment: ${params.synthesis.policyEnvironment}
Drivers: ${JSON.stringify(params.synthesis.marketDrivers)}
Barriers: ${JSON.stringify(params.synthesis.barriersAndRisks)}
Competitive Landscape: ${JSON.stringify(params.synthesis.competitiveLandscape)}
Data Gaps: ${JSON.stringify(params.verification.dataGaps)}

Rules:
- Generate an authoritative headline and 1-sentence subtitle.
- Write 5 distinct sections numbered "01" through "05":
  01: Market Overview & Trajectory
  02: Regulatory & Policy Framework
  03: Competitive Landscape & Key Players
  04: Adoption Economics & Infrastructure
  05: Structural Risks & Outlook
- Use inline numeric citations like [1], [2] referencing source indices between 1 and ${maxSourceIdx}.
- Include a structured tableData (headers + 3-5 rows) on Section 03 (Competitive Matrix) and Section 01 or 02 (Key Market Indicators / Policy Milestones). For sections without tables, omit tableData or leave headers empty.
- Each section should have 2 crisp, well-written analytical paragraphs and a 1-sentence keyTakeaway.`;

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a lead editor at an institutional market research firm. Write crisp, analytical, citation-backed prose with zero fluff.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  number: { type: Type.STRING },
                  title: { type: Type.STRING },
                  content: { type: Type.STRING },
                  keyTakeaway: { type: Type.STRING },
                  tableData: {
                    type: Type.OBJECT,
                    properties: {
                      headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                      rows: {
                        type: Type.ARRAY,
                        items: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                    },
                  },
                },
                required: ['id', 'number', 'title', 'content', 'keyTakeaway'],
              },
            },
          },
          required: ['headline', 'subtitle', 'sections'],
        },
      },
    });

    const parsed = parseJsonSafe<Omit<DraftingOutput, 'wordCount'>>(
      response.text,
      'Report drafting returned an invalid response.'
    );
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
      headline: parsed.headline,
      subtitle: parsed.subtitle,
      sections,
      wordCount,
    };
  });
}

export async function runBriefingStage(params: {
  topic: string;
  market: string;
  webResearch: WebResearchOutput;
  verification: VerificationOutput;
  synthesis: SynthesisOutput;
  drafting: DraftingOutput;
}): Promise<BriefingOutput> {
  const ai = getAiClient();
  const prompt = `Create the final executive briefing for "${params.topic}" (${params.market || 'Global'}).

Headline: ${params.drafting.headline}
Verified Metrics: ${JSON.stringify(params.verification.metrics)}
Drivers: ${JSON.stringify(params.synthesis.marketDrivers)}
Barriers: ${JSON.stringify(params.synthesis.barriersAndRisks)}
Sources Collected: ${params.webResearch.sources.length}

Produce:
1. executiveSummary: 3-4 crisp sentences summarizing the single most important strategic conclusion.
2. headlineStats: 4 grounded key indicators (label, short crisp value, deltaOrContext). Use strictly real figures from Verified Metrics or verified counts (never invent scores).
3. strategicRecommendations: 3 concrete recommendations spanning 'Immediate', 'Near-Term', and 'Long-Term' horizons (action + rationale).
4. chartData: 4 to 6 numeric data points suitable for a horizontal comparison bar chart derived strictly from the research coverage across analytical dimensions (e.g., number of verified claims/sources or comparable numeric benchmarks found in the research—ensure all items share the same unit like "Sources" or "%" or "Units").`;

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an executive strategy advisor distilling multi-source research into crisp decision-ready guidance.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: { type: Type.STRING },
            headlineStats: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.STRING },
                  deltaOrContext: { type: Type.STRING },
                },
                required: ['label', 'value', 'deltaOrContext'],
              },
            },
            strategicRecommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  horizon: { type: Type.STRING },
                  action: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                },
                required: ['horizon', 'action', 'rationale'],
              },
            },
            chartData: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                },
                required: ['label', 'value', 'unit'],
              },
            },
          },
          required: ['executiveSummary', 'headlineStats', 'strategicRecommendations', 'chartData'],
        },
      },
    });

    const parsed = parseJsonSafe<BriefingOutput>(
      response.text,
      'Executive briefing stage failed to parse.'
    );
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
      chartData: parsed.chartData ?? [],
    };
  });
}

export interface ChatResearchContext {
  topic: string;
  market: string;
  executiveSummary?: string;
  metricsSummary?: string;
  sourcesSummary?: string;
  synthesisSummary?: string;
}

const PERSONA_INSTRUCTIONS: Record<ChatPersona, { model: string; rolePrompt: string }> = {
  strategist: {
    model: 'gemini-4-hydrogen',
    rolePrompt:
      'You are the Meridian Senior Market Strategist. Focus on competitive positioning, market sizing, unit economics, entry strategy, and growth catalysts. Cite sources using [1], [2] notation when present in context.',
  },
  auditor: {
    model: 'gemini-4-hydrogen',
    rolePrompt:
      'You are the Meridian Policy & Risk Auditor. Scrutinize regulatory dependencies, source credibility, conflicting figures, public data gaps, and execution risks. Always flag uncorroborated assumptions clearly.',
  },
  briefer: {
    model: 'gemini-3.5-flash-lite',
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
  const ai = getAiClient();
  const cfg = PERSONA_INSTRUCTIONS[params.persona] ?? PERSONA_INSTRUCTIONS.strategist;

  const contextBlock = params.researchContext
    ? `\n\nActive Research Dossier:
- Topic: ${params.researchContext.topic}
- Market: ${params.researchContext.market}
${params.researchContext.executiveSummary ? `- Executive Summary: ${params.researchContext.executiveSummary}` : ''}
${params.researchContext.metricsSummary ? `- Key Metrics:\n${params.researchContext.metricsSummary}` : ''}
${params.researchContext.synthesisSummary ? `- Synthesis:\n${params.researchContext.synthesisSummary}` : ''}
${params.researchContext.sourcesSummary ? `- Grounded Sources:\n${params.researchContext.sourcesSummary}` : ''}`
    : '\n\nNo active research dossier is loaded yet. Answer general market intelligence and research methodology questions helpfully and suggest running the 6-stage pipeline when live data is needed.';

  const systemInstruction = `${cfg.rolePrompt}${contextBlock}\n\nKeep answers factual, well-structured, and free of filler.`;

  const validHistory = params.history
    .filter((m) => m.text && m.text.trim().length > 0)
    .slice(-16)
    .map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('model' as const),
      parts: [{ text: m.text }],
    }));

  const chat = ai.chats.create({
    model: cfg.model,
    history: validHistory,
    config: {
      systemInstruction,
      ...(cfg.model === 'gemini-4-hydrogen'
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
    },
  });

  try {
    const stream = await chat.sendMessageStream({ message: params.message });
    for await (const chunk of stream) {
      if (chunk.text) {
        params.onChunk(chunk.text);
      }
    }
  } catch (err) {
    throw mapGeminiError(err);
  }
}

function buildMonthSlots(timeframe: TrendTimeframe): { period: string; isoMonth: string }[] {
  const count = timeframe === '6M' ? 6 : timeframe === '24M' ? 24 : 12;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Anchor ending at Dec 2026 to align with current environment date (2026-12)
  const endYear = 2026;
  const endMonthIndex = 11; // Dec (0-based)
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
  const ai = getAiClient();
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

  // Step 1: Grounded search for search interest, adoption milestones, and temporal catalysts
  const searchResponse = await withRetry(async () => {
    return ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze recent search interest, industry demand cycles, news volume surges, and product/policy inflection timelines for "${params.topic}" in "${marketLabel}" over the ${slots[0].period} to ${slots[slots.length - 1].period} window (${params.timeframe}).
${cleanedCustom.length > 0 ? `Focus specifically on these tracked keywords: ${cleanedCustom.join(', ')}.` : 'Identify the 4 highest-signal search keywords or sub-topics (brand, category, policy, infrastructure/product).'}
${sessionContextParts.length > 0 ? `\nExisting Research Context:\n${sessionContextParts.join('\n')}` : ''}

Summarize month-by-month demand momentum, seasonal or policy-driven search volume spikes, and specific dated catalyst events observed in live web search results.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
  });

  const groundingText = (searchResponse.text ?? '').trim();
  const rawChunks = searchResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sourceMap = new Map<string, TrendSourceRef>();
  for (const chunk of rawChunks) {
    const uri = chunk.web?.uri?.trim();
    const title = chunk.web?.title?.trim() || 'Market Signal Source';
    if (!uri) continue;
    const domain = extractDomain(uri, title);
    if (!sourceMap.has(domain)) {
      sourceMap.set(domain, {
        title: title === domain ? `${domain} — Trend Grounding` : title,
        url: uri,
        domain,
      });
    }
  }
  const sources = Array.from(sourceMap.values()).slice(0, 8);

  // Step 2: Structured JSON synthesis into normalized 0-100 Search Volume Index & Momentum series
  const structuringPrompt = `Construct a structured time-series keyword momentum & search volume index dataset for "${params.topic}" in "${marketLabel}" across the exact ${slots.length} monthly periods listed below.

Exact Periods (in chronological order — preserve exact period & isoMonth strings):
${slots.map((s) => `${s.isoMonth} (${s.period})`).join(', ')}

${cleanedCustom.length > 0 ? `Tracked Keywords (use these exact keywords in order as kw1..kw${cleanedCustom.length}): ${cleanedCustom.join(', ')}` : 'Select 4 distinct, concrete, high-signal market keywords relevant to this topic and geography for kw1..kw4.'}

Grounded Search Signals:
${groundingText}
${sessionContextParts.length > 0 ? `\nDossier Signals:\n${sessionContextParts.join('\n')}` : ''}

Rules:
- Each keyword series (kw1..kw4) uses a normalized 0 to 100 Search Volume Index (100 = peak relative search attention within the window).
- Ensure realistic temporal variation grounded in the catalyst dates, policy announcements, and seasonal demand described above—never output flat lines.
- Include brief catalystNote strings ONLY on the 2-4 periods where notable announcements, launches, or policy shifts occurred.
- Keep methodologyNote to 1-2 transparent sentences explaining the grounded 0-100 normalized search volume index.`;

  const structured = await withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: structuringPrompt,
      config: {
        systemInstruction:
          'You are a quantitative market intelligence analyst specializing in temporal search demand indexing and keyword momentum.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            methodologyNote: { type: Type.STRING },
            keywordLabels: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            points: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  period: { type: Type.STRING },
                  isoMonth: { type: Type.STRING },
                  kw1: { type: Type.INTEGER },
                  kw2: { type: Type.INTEGER },
                  kw3: { type: Type.INTEGER },
                  kw4: { type: Type.INTEGER },
                  catalystNote: { type: Type.STRING },
                },
                required: ['period', 'isoMonth', 'kw1', 'kw2', 'kw3', 'kw4'],
              },
            },
            keyInflections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  period: { type: Type.STRING },
                  keyword: { type: Type.STRING },
                  event: { type: Type.STRING },
                },
                required: ['period', 'keyword', 'event'],
              },
            },
          },
          required: ['methodologyNote', 'keywordLabels', 'points', 'keyInflections'],
        },
      },
    });

    return parseJsonSafe<{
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
    }>(response.text, 'Trend analysis returned an unreadable structure.');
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

  // Reconcile points cleanly with exact slot count and compute compositeVolumeIndex + momentumScore mathematically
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

  // Compute period-over-period rolling momentum score (-50 to +100 scaled cleanly as % velocity vs trailing baseline)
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
      'Normalized 0–100 relative search volume index synthesized from live web search grounding signals and milestone timelines.',
    keywords,
    series,
    keyInflections: (structured.keyInflections ?? []).slice(0, 6),
    sources,
  };
}


