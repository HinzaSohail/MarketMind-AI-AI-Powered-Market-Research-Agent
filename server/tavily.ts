import { PipelineError, sanitizeErrorMessage } from './errors.ts';

export interface TavilySearchResult {
  title: string;
  url: string;
  domain: string;
  content: string;
  score?: number;
  publishedDate?: string;
}

interface TavilyApiRawResult {
  title?: string;
  url?: string;
  content?: string;
  score?: number;
  published_date?: string;
}

interface TavilyApiResponse {
  query?: string;
  results?: TavilyApiRawResult[];
}

export function getTavilyApiKey(): string {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_TAVILY_API_KEY' || apiKey === 'YOUR_TAVILY_API_KEY') {
    throw new PipelineError(
      'No Tavily API key is configured on the server. Add TAVILY_API_KEY in Settings > Secrets.',
      401,
      'MISSING_TAVILY_KEY'
    );
  }
  return apiKey;
}

export function extractDomainFromUrl(url: string, fallbackTitle = ''): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return fallbackTitle.trim().toLowerCase() || 'web-source';
  }
}

export async function searchTavily(params: {
  query: string;
  maxResults?: number;
  searchDepth?: 'basic' | 'advanced';
  includeDomains?: string[];
  excludeDomains?: string[];
  fetchImpl?: typeof fetch;
}): Promise<TavilySearchResult[]> {
  const apiKey = getTavilyApiKey();
  const fetchFn = params.fetchImpl ?? globalThis.fetch;

  const payload: Record<string, unknown> = {
    api_key: apiKey,
    query: params.query,
    search_depth: params.searchDepth ?? 'basic',
    max_results: params.maxResults ?? 6,
    include_answer: false,
    include_raw_content: false,
  };

  if (params.includeDomains && params.includeDomains.length > 0) {
    payload.include_domains = params.includeDomains;
  }
  if (params.excludeDomains && params.excludeDomains.length > 0) {
    payload.exclude_domains = params.excludeDomains;
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const response = await fetchFn('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) {
        const bodyText = sanitizeErrorMessage(await response.text().catch(() => ''));
        if (response.status === 401 || response.status === 403) {
          throw new PipelineError(
            'The Tavily API rejected the configured API key. Verify TAVILY_API_KEY in Settings > Secrets.',
            401,
            'INVALID_TAVILY_KEY'
          );
        }
        if (response.status === 429) {
          throw new PipelineError(
            'Tavily search rate limit reached. Please wait a moment and retry.',
            429,
            'TAVILY_RATE_LIMIT'
          );
        }
        throw new PipelineError(
          `Tavily search failed (${response.status})${bodyText ? `: ${bodyText.slice(0, 160)}` : ''}.`,
          response.status >= 500 ? 502 : response.status,
          'TAVILY_UPSTREAM_ERROR'
        );
      }

      const data = (await response.json()) as TavilyApiResponse;
      const results = Array.isArray(data.results) ? data.results : [];

      return results
        .filter((item) => Boolean(item.url && item.url.trim()))
        .map((item) => {
          const url = (item.url ?? '').trim();
          const title = (item.title ?? '').trim() || url;
          return {
            title,
            url,
            domain: extractDomainFromUrl(url, title),
            content: (item.content ?? '').replace(/\s+/g, ' ').trim(),
            score: typeof item.score === 'number' ? Math.round(item.score * 100) / 100 : undefined,
            publishedDate: item.published_date?.trim() || undefined,
          };
        });
    } catch (err) {
      lastErr = err;
      const mapped =
        err instanceof PipelineError
          ? err
          : new PipelineError(
              err instanceof Error ? err.message : 'Network error calling Tavily search API.',
              502,
              'TAVILY_NETWORK_ERROR'
            );
      const retryable = mapped.status === 429 || mapped.status >= 500;
      if (!retryable || attempt === 2) {
        throw mapped;
      }
      await new Promise((resolve) => setTimeout(resolve, 900 * Math.pow(2, attempt)));
    }
  }

  throw lastErr instanceof PipelineError
    ? lastErr
    : new PipelineError('Tavily web search failed.', 502, 'TAVILY_UPSTREAM_ERROR');
}
