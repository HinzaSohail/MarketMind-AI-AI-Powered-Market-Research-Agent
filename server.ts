import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  PipelineError,
  runBriefingStage,
  runDraftingStage,
  runPlannerStage,
  runSynthesisStage,
  runTrendAnalysis,
  runVerificationStage,
  runWebResearchStage,
  streamResearchChat,
  type ChatResearchContext,
} from './server/pipeline.ts';
import type {
  ChatMessage,
  ChatPersona,
  DomainRules,
  DraftingOutput,
  PlannerOutput,
  ResearchDepth,
  StageId,
  SynthesisOutput,
  TrendTimeframe,
  VerificationOutput,
  WebResearchOutput,
} from './src/types/research.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (_req, res) => {
  const hasGroqKey = Boolean(
    process.env.GROQ_API_KEY &&
      process.env.GROQ_API_KEY.trim() !== '' &&
      process.env.GROQ_API_KEY !== 'MY_GROQ_API_KEY'
  );
  const hasTavilyKey = Boolean(
    process.env.TAVILY_API_KEY &&
      process.env.TAVILY_API_KEY.trim() !== '' &&
      process.env.TAVILY_API_KEY !== 'MY_TAVILY_API_KEY'
  );
  res.json({
    ok: true,
    hasGroqKey,
    hasTavilyKey,
    hasApiKey: hasGroqKey && hasTavilyKey,
    groqModel: process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
  });
});

interface StageRequestBody {
  stage: StageId;
  topic: string;
  market?: string;
  focusNotes?: string;
  depth?: ResearchDepth;
  domainRules?: DomainRules;
  context?: {
    planner?: PlannerOutput;
    webResearch?: WebResearchOutput;
    verification?: VerificationOutput;
    synthesis?: SynthesisOutput;
    drafting?: DraftingOutput;
  };
}

app.post('/api/research/stage', async (req, res) => {
  try {
    const body = req.body as StageRequestBody;
    const stage = body?.stage;
    const topic = (body?.topic ?? '').trim();
    const market = (body?.market ?? 'Global').trim() || 'Global';
    const focusNotes = (body?.focusNotes ?? '').trim();
    const depth: ResearchDepth = body?.depth === 'deep' ? 'deep' : 'standard';
    const domainRules = body?.domainRules;
    const ctx = body?.context ?? {};

    if (!topic) {
      res.status(400).json({ error: 'Research topic is required.', code: 'VALIDATION_ERROR' });
      return;
    }

    switch (stage) {
      case 'planner': {
        const result = await runPlannerStage({ topic, market, focusNotes, depth });
        const summary = `${result.subQuestions.length} sub-questions, ${result.searchQueries.length} search queries`;
        res.json({ stage, result, summary });
        return;
      }

      case 'web_research': {
        if (!ctx.planner) {
          res.status(400).json({ error: 'Planner output is required before web research.', code: 'MISSING_CONTEXT' });
          return;
        }
        const result = await runWebResearchStage({
          topic,
          market,
          depth,
          planner: ctx.planner,
          domainRules,
        });
        const summary = `${result.sources.length} web sources across ${result.queriesExecuted} queries`;
        res.json({ stage, result, summary });
        return;
      }

      case 'verification': {
        if (!ctx.webResearch) {
          res.status(400).json({ error: 'Web research output is required before verification.', code: 'MISSING_CONTEXT' });
          return;
        }
        const result = await runVerificationStage({ topic, market, webResearch: ctx.webResearch });
        const summary = `${result.metrics.length} metrics extracted, ${result.verifiedClaims.length} claims audited`;
        res.json({ stage, result, summary });
        return;
      }

      case 'synthesis': {
        if (!ctx.webResearch || !ctx.verification) {
          res.status(400).json({ error: 'Verification output is required before synthesis.', code: 'MISSING_CONTEXT' });
          return;
        }
        const result = await runSynthesisStage({
          topic,
          market,
          webResearch: ctx.webResearch,
          verification: ctx.verification,
        });
        const summary = `${result.marketDrivers.length} drivers, ${result.competitiveLandscape.length} key players mapped`;
        res.json({ stage, result, summary });
        return;
      }

      case 'drafting': {
        if (!ctx.planner || !ctx.webResearch || !ctx.verification || !ctx.synthesis) {
          res.status(400).json({ error: 'Synthesis output is required before drafting.', code: 'MISSING_CONTEXT' });
          return;
        }
        const result = await runDraftingStage({
          topic,
          market,
          planner: ctx.planner,
          webResearch: ctx.webResearch,
          verification: ctx.verification,
          synthesis: ctx.synthesis,
        });
        const summary = `${result.sections.length} sections drafted (${result.wordCount} words)`;
        res.json({ stage, result, summary });
        return;
      }

      case 'briefing': {
        if (!ctx.webResearch || !ctx.verification || !ctx.synthesis || !ctx.drafting) {
          res.status(400).json({ error: 'Drafted report is required before executive briefing.', code: 'MISSING_CONTEXT' });
          return;
        }
        const result = await runBriefingStage({
          topic,
          market,
          webResearch: ctx.webResearch,
          verification: ctx.verification,
          synthesis: ctx.synthesis,
          drafting: ctx.drafting,
        });
        const summary = `${result.strategicRecommendations.length} strategic actions, ${result.headlineStats.length} key indicators`;
        res.json({ stage, result, summary });
        return;
      }

      default:
        res.status(400).json({ error: `Unknown research stage: ${String(stage)}`, code: 'INVALID_STAGE' });
    }
  } catch (err) {
    if (err instanceof PipelineError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ error: message, code: 'SERVER_ERROR' });
  }
});

interface TrendsRequestBody {
  topic: string;
  market?: string;
  timeframe?: TrendTimeframe;
  keywords?: string[];
  context?: {
    planner?: PlannerOutput;
    webResearch?: WebResearchOutput;
    verification?: VerificationOutput;
    synthesis?: SynthesisOutput;
  };
}

app.post('/api/trends', async (req, res) => {
  try {
    const body = req.body as TrendsRequestBody;
    const topic = (body?.topic ?? '').trim();
    const market = (body?.market ?? 'Global').trim() || 'Global';
    const timeframe: TrendTimeframe =
      body?.timeframe === '6M' || body?.timeframe === '24M' ? body.timeframe : '12M';
    const customKeywords = Array.isArray(body?.keywords)
      ? body.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 4)
      : undefined;

    if (!topic || topic.length < 2) {
      res.status(400).json({ error: 'Topic is required to generate trend analysis.', code: 'VALIDATION_ERROR' });
      return;
    }

    const trendAnalysis = await runTrendAnalysis({
      topic,
      market,
      timeframe,
      customKeywords,
      planner: body?.context?.planner,
      webResearch: body?.context?.webResearch,
      verification: body?.context?.verification,
      synthesis: body?.context?.synthesis,
    });

    res.json({ trendAnalysis });
  } catch (err) {
    if (err instanceof PipelineError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ error: message, code: 'SERVER_ERROR' });
  }
});

interface ChatRequestBody {
  persona?: ChatPersona;
  history?: ChatMessage[];
  message: string;
  researchContext?: ChatResearchContext;
}

app.post('/api/chat', async (req, res) => {
  const body = req.body as ChatRequestBody;
  const message = (body?.message ?? '').trim();
  const persona: ChatPersona =
    body?.persona === 'auditor' || body?.persona === 'briefer' ? body.persona : 'strategist';
  const history = Array.isArray(body?.history) ? body.history : [];

  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.', code: 'VALIDATION_ERROR' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    await streamResearchChat({
      persona,
      history,
      message,
      researchContext: body?.researchContext,
      onChunk: (text) => {
        res.write(`data: ${JSON.stringify({ type: 'chunk', text })}\n\n`);
      },
    });
    res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    res.end();
  } catch (err) {
    const errMsg =
      err instanceof PipelineError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Chat streaming failed.';
    res.write(`data: ${JSON.stringify({ type: 'error', error: errMsg })}\n\n`);
    res.end();
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Meridian Research server running on http://0.0.0.0:${port}`);
  });
}

startServer();
