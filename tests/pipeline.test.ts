import assert from 'node:assert/strict';
import test from 'node:test';
import { PipelineError, sanitizeErrorMessage } from '../server/errors.ts';
import {
  DEFAULT_GROQ_MODEL,
  getGroqClient,
  getGroqModel,
  mapGroqError,
  parseJsonSafe,
} from '../server/llm.ts';
import {
  classifySourceReliability,
  matchesDomainRule,
  normalizeDomainPattern,
  runBriefingStage,
  runDraftingStage,
  runPlannerStage,
  runSynthesisStage,
  runVerificationStage,
  runWebResearchStage,
} from '../server/pipeline.ts';
import { extractDomainFromUrl, getTavilyApiKey, searchTavily } from '../server/tavily.ts';

test('getGroqClient throws clear 401 PipelineError when GROQ_API_KEY is missing', () => {
  const prev = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try {
    assert.throws(
      () => getGroqClient(),
      (err: unknown) => {
        assert.ok(err instanceof PipelineError);
        assert.equal(err.status, 401);
        assert.equal(err.code, 'MISSING_GROQ_KEY');
        assert.match(err.message, /GROQ_API_KEY/);
        return true;
      }
    );
  } finally {
    if (prev !== undefined) process.env.GROQ_API_KEY = prev;
  }
});

test('getTavilyApiKey throws clear 401 PipelineError when TAVILY_API_KEY is missing', () => {
  const prev = process.env.TAVILY_API_KEY;
  delete process.env.TAVILY_API_KEY;
  try {
    assert.throws(
      () => getTavilyApiKey(),
      (err: unknown) => {
        assert.ok(err instanceof PipelineError);
        assert.equal(err.status, 401);
        assert.equal(err.code, 'MISSING_TAVILY_KEY');
        assert.match(err.message, /TAVILY_API_KEY/);
        return true;
      }
    );
  } finally {
    if (prev !== undefined) process.env.TAVILY_API_KEY = prev;
  }
});

test('getGroqModel uses llama-3.3-70b-versatile by default and respects GROQ_MODEL override', () => {
  const prev = process.env.GROQ_MODEL;
  delete process.env.GROQ_MODEL;
  try {
    assert.equal(getGroqModel(), DEFAULT_GROQ_MODEL);
    process.env.GROQ_MODEL = 'llama-3.1-8b-instant';
    assert.equal(getGroqModel(), 'llama-3.1-8b-instant');
  } finally {
    if (prev !== undefined) {
      process.env.GROQ_MODEL = prev;
    } else {
      delete process.env.GROQ_MODEL;
    }
  }
});

test('mapGroqError maps invalid key and rate limit errors without leaking secrets', () => {
  const secretLeak = sanitizeErrorMessage('Invalid key gsk_12345secretABC and tvly-999secretXYZ');
  assert.doesNotMatch(secretLeak, /gsk_12345secretABC/);
  assert.doesNotMatch(secretLeak, /tvly-999secretXYZ/);

  const invalidErr = mapGroqError({ status: 401, message: 'Invalid API key gsk_abc' });
  assert.equal(invalidErr.status, 401);
  assert.equal(invalidErr.code, 'INVALID_GROQ_KEY');
  assert.match(invalidErr.message, /GROQ_API_KEY/);

  const rateErr = mapGroqError({ status: 429, message: 'Rate limit exceeded' });
  assert.equal(rateErr.status, 429);
  assert.equal(rateErr.code, 'RATE_LIMIT');
});

test('parseJsonSafe parses fenced and raw JSON objects safely', () => {
  const parsed = parseJsonSafe<{ ok: boolean; count: number }>(
    '```json\n{"ok": true, "count": 5}\n```',
    'Invalid JSON'
  );
  assert.deepEqual(parsed, { ok: true, count: 5 });
});

test('domain rule normalization and matching work for exact and subdomain patterns', () => {
  assert.equal(normalizeDomainPattern('https://www.Dawn.com/news/123'), 'dawn.com');
  assert.equal(matchesDomainRule('profit.pakistantoday.com.pk', ['pakistantoday.com.pk']), true);
  assert.equal(matchesDomainRule('iea.org', ['reuters.com']), false);
  assert.equal(extractDomainFromUrl('https://www.worldbank.org/en/country/pakistan'), 'worldbank.org');
  assert.equal(classifySourceReliability('worldbank.org Report'), 'Institutional');
  assert.equal(classifySourceReliability('dawn.com Business'), 'News');
});

test('searchTavily passes domain filters, normalizes fields, and maps 401/429 responses', async () => {
  const prev = process.env.TAVILY_API_KEY;
  process.env.TAVILY_API_KEY = 'tvly-test-key-placeholder';

  try {
    let capturedBody: Record<string, unknown> = {};
    const mockFetch: typeof fetch = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          results: [
            {
              title: 'Pakistan NEVP 2025-2030 EV Policy Update',
              url: 'https://www.dawn.com/news/123456',
              content: 'Pakistan targets 30% EV penetration by 2030 with incentives for 2-wheelers.',
              score: 0.942,
              published_date: '2026-02-14',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const results = await searchTavily({
      query: 'Pakistan EV market NEVP incentives',
      maxResults: 5,
      searchDepth: 'basic',
      includeDomains: ['dawn.com'],
      excludeDomains: ['reddit.com'],
      fetchImpl: mockFetch,
    });

    assert.equal(results.length, 1);
    assert.equal(results[0].domain, 'dawn.com');
    assert.equal(results[0].score, 0.94);
    assert.equal(results[0].publishedDate, '2026-02-14');
    assert.deepEqual(capturedBody.include_domains, ['dawn.com']);
    assert.deepEqual(capturedBody.exclude_domains, ['reddit.com']);

    const unauthorizedFetch: typeof fetch = async () =>
      new Response('Unauthorized', { status: 401 });

    await assert.rejects(
      () => searchTavily({ query: 'test', fetchImpl: unauthorizedFetch }),
      (err: unknown) => {
        assert.ok(err instanceof PipelineError);
        assert.equal(err.status, 401);
        assert.equal(err.code, 'INVALID_TAVILY_KEY');
        return true;
      }
    );
  } finally {
    if (prev !== undefined) {
      process.env.TAVILY_API_KEY = prev;
    } else {
      delete process.env.TAVILY_API_KEY;
    }
  }
});

const hasLiveKeys = Boolean(
  process.env.GROQ_API_KEY?.trim() && process.env.TAVILY_API_KEY?.trim()
);

test(
  'live 6-stage research pipeline executes end-to-end with Groq + Tavily for Pakistan EV market',
  { skip: !hasLiveKeys },
  async () => {
    const topic = 'Electric vehicle market in Pakistan';
    const market = 'Pakistan';
    const focusNotes =
      'NEVP policy incentives, 2-wheeler vs 4-wheeler adoption, charging infrastructure, and local assembly players.';

    const planner = await runPlannerStage({ topic, market, focusNotes, depth: 'standard' });
    assert.equal(planner.subQuestions.length, 5);
    assert.equal(planner.searchQueries.length, 6);

    const webResearch = await runWebResearchStage({
      topic,
      market,
      depth: 'standard',
      planner,
    });
    assert.equal(webResearch.provider, 'Tavily Web Search');
    assert.ok(webResearch.sources.length > 0);

    const verification = await runVerificationStage({ topic, market, webResearch });
    assert.ok(verification.metrics.length > 0);
    assert.ok(verification.verifiedClaims.length > 0);

    const synthesis = await runSynthesisStage({ topic, market, webResearch, verification });
    assert.ok(synthesis.marketDrivers.length > 0);
    assert.ok(synthesis.competitiveLandscape.length > 0);

    const drafting = await runDraftingStage({
      topic,
      market,
      planner,
      webResearch,
      verification,
      synthesis,
    });
    assert.equal(drafting.sections.length, 5);
    assert.ok(drafting.wordCount > 100);

    const briefing = await runBriefingStage({
      topic,
      market,
      webResearch,
      verification,
      synthesis,
      drafting,
    });
    assert.ok(briefing.executiveSummary.length > 20);
    assert.equal(briefing.strategicRecommendations.length, 3);
  }
);
