export type StageId =
  | 'planner'
  | 'web_research'
  | 'verification'
  | 'synthesis'
  | 'drafting'
  | 'briefing';

export type StageStatus = 'pending' | 'running' | 'completed' | 'failed';

export type ResearchDepth = 'standard' | 'deep';

export interface SubQuestion {
  id: string;
  dimension: string;
  question: string;
  priority: 'High' | 'Medium';
}

export interface SearchQueryPlan {
  id: string;
  query: string;
  targetDimension: string;
  rationale: string;
}

export interface PlannerOutput {
  objective: string;
  scopeSummary: string;
  subQuestions: SubQuestion[];
  searchQueries: SearchQueryPlan[];
}

export interface WebSource {
  id: string;
  index: number;
  title: string;
  url: string;
  domain: string;
  queryMatched: string;
  snippet: string;
  reliability: 'Primary' | 'Institutional' | 'Industry' | 'News';
  score?: number;
  publishedDate?: string;
}

export interface RawQueryFinding {
  query: string;
  dimension: string;
  summary: string;
  sourceIndices: number[];
}

export interface DomainRules {
  whitelist: string[];
  blacklist: string[];
}

export interface WebResearchOutput {
  provider: string;
  queriesExecuted: number;
  sources: WebSource[];
  rawFindings: RawQueryFinding[];
  filteredOutCount?: number;
  appliedDomainRules?: DomainRules;
}

export interface ExtractedMetric {
  label: string;
  value: string;
  unitOrContext: string;
  timeframe: string;
  sourceIndex: number;
  confidence: 'Verified' | 'Corroborated' | 'Single Source';
}

export interface VerifiedClaim {
  claim: string;
  status: 'Verified' | 'Partial' | 'Uncorroborated';
  sourceIndices: number[];
  note: string;
}

export interface SourceAudit {
  sourceIndex: number;
  domain: string;
  reliability: WebSource['reliability'];
  credibilityScore: number;
  domainAuthority: number;
  claimSupportCount: number;
}

export interface CredibilityBucket {
  tier: string;
  range: string;
  count: number;
  avgScore: number;
}

export interface VerificationOutput {
  metrics: ExtractedMetric[];
  verifiedClaims: VerifiedClaim[];
  dataGaps: string[];
  sourceAudits: SourceAudit[];
  credibilityDistribution: CredibilityBucket[];
}

export interface MarketDriver {
  title: string;
  impact: 'High' | 'Medium';
  description: string;
  sourceIndices: number[];
}

export interface MarketBarrier {
  title: string;
  severity: 'High' | 'Medium';
  description: string;
  sourceIndices: number[];
}

export interface MarketPlayer {
  name: string;
  category: string;
  positioning: string;
  keyMove: string;
  sourceIndices: number[];
}

export interface SynthesisOutput {
  marketDrivers: MarketDriver[];
  barriersAndRisks: MarketBarrier[];
  competitiveLandscape: MarketPlayer[];
  policyEnvironment: string;
}

export interface ReportTable {
  headers: string[];
  rows: string[][];
}

export interface ReportSection {
  id: string;
  number: string;
  title: string;
  content: string;
  keyTakeaway: string;
  tableData?: ReportTable;
}

export interface DraftingOutput {
  headline: string;
  subtitle: string;
  sections: ReportSection[];
  wordCount: number;
}

export interface HeadlineStat {
  label: string;
  value: string;
  deltaOrContext: string;
}

export interface StrategicRecommendation {
  horizon: 'Immediate' | 'Near-Term' | 'Long-Term';
  action: string;
  rationale: string;
}

export interface BriefingChartPoint {
  label: string;
  value: number;
  unit: string;
}

export interface BriefingOutput {
  executiveSummary: string;
  headlineStats: HeadlineStat[];
  strategicRecommendations: StrategicRecommendation[];
  chartData: BriefingChartPoint[];
}

export type TrendTimeframe = '6M' | '12M' | '24M';

export interface TrendKeywordSeries {
  key: 'kw1' | 'kw2' | 'kw3' | 'kw4';
  keyword: string;
  currentIndex: number;
  momentumDeltaPct: number;
  peakPeriod: string;
  peakIndex: number;
  velocityLabel: 'Accelerating' | 'Steady' | 'Cooling';
}

export interface TrendDataPoint {
  period: string;
  isoMonth: string;
  compositeVolumeIndex: number;
  momentumScore: number;
  kw1?: number;
  kw2?: number;
  kw3?: number;
  kw4?: number;
  catalystNote?: string;
}

export interface TrendInflection {
  period: string;
  keyword: string;
  event: string;
}

export interface TrendSourceRef {
  title: string;
  url: string;
  domain: string;
}

export interface TrendAnalysisOutput {
  topic: string;
  market: string;
  timeframe: TrendTimeframe;
  generatedAt: string;
  methodologyNote: string;
  keywords: TrendKeywordSeries[];
  series: TrendDataPoint[];
  keyInflections: TrendInflection[];
  sources: TrendSourceRef[];
}

export interface StageState {
  status: StageStatus;
  summary: string;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  error?: string;
}

export interface ResearchSession {
  id: string;
  topic: string;
  market: string;
  focusNotes: string;
  depth: ResearchDepth;
  createdAt: string;
  completedAt?: string;
  status: 'idle' | 'running' | 'completed' | 'failed';
  activeStage?: StageId;
  failedStage?: StageId;
  errorMessage?: string;
  stages: Record<StageId, StageState>;
  planner?: PlannerOutput;
  webResearch?: WebResearchOutput;
  verification?: VerificationOutput;
  synthesis?: SynthesisOutput;
  drafting?: DraftingOutput;
  briefing?: BriefingOutput;
  trendAnalysis?: TrendAnalysisOutput;
}

export interface StageDefinition {
  id: StageId;
  stepNumber: string;
  title: string;
  shortTitle: string;
  description: string;
}

export const PIPELINE_STAGES: StageDefinition[] = [
  {
    id: 'planner',
    stepNumber: '01',
    title: 'Research Planner',
    shortTitle: 'Planner',
    description: 'Decomposes topic and market into targeted sub-questions and search queries.',
  },
  {
    id: 'web_research',
    stepNumber: '02',
    title: 'Live Web Research',
    shortTitle: 'Web Search',
    description: 'Executes real-time search queries and collects grounded source URLs.',
  },
  {
    id: 'verification',
    stepNumber: '03',
    title: 'Source Verification',
    shortTitle: 'Verify',
    description: 'Extracts quantitative figures, dates, and cross-checks source reliability.',
  },
  {
    id: 'synthesis',
    stepNumber: '04',
    title: 'Market Synthesis',
    shortTitle: 'Synthesize',
    description: 'Maps growth drivers, policy shifts, barriers, and key market participants.',
  },
  {
    id: 'drafting',
    stepNumber: '05',
    title: 'Report Drafting',
    shortTitle: 'Draft',
    description: 'Composes structured prose sections, comparative tables, and inline citations.',
  },
  {
    id: 'briefing',
    stepNumber: '06',
    title: 'Executive Briefing',
    shortTitle: 'Briefing',
    description: 'Distills headline indicators, action horizons, and exportable intelligence.',
  },
];

export type ChatPersona = 'strategist' | 'auditor' | 'briefer';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  persona?: ChatPersona;
}

