import Groq from 'groq-sdk';
import type { ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions';
import { PipelineError, sanitizeErrorMessage } from './errors.ts';

export const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';

export function getGroqModel(): string {
  const configured = process.env.GROQ_MODEL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_GROQ_MODEL;
}

export function getGroqClient(): Groq {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GROQ_API_KEY' || apiKey === 'YOUR_GROQ_API_KEY') {
    throw new PipelineError(
      'No Groq API key is configured on the server. Add GROQ_API_KEY in Settings > Secrets.',
      401,
      'MISSING_GROQ_KEY'
    );
  }
  return new Groq({ apiKey });
}

function extractStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const val = (err as { status?: unknown }).status;
    if (typeof val === 'number') return val;
  }
  return undefined;
}

export function mapGroqError(err: unknown): PipelineError {
  if (err instanceof PipelineError) return err;
  const rawMsg = err instanceof Error ? err.message : String(err);
  const safeMsg = sanitizeErrorMessage(rawMsg);
  const lower = safeMsg.toLowerCase();
  const status = extractStatus(err);

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('invalid_api_key') ||
    lower.includes('invalid api key') ||
    lower.includes('authentication') ||
    lower.includes('unauthorized')
  ) {
    return new PipelineError(
      'The Groq API rejected the configured API key. Verify GROQ_API_KEY in Settings > Secrets.',
      401,
      'INVALID_GROQ_KEY'
    );
  }

  if (
    status === 429 ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('quota')
  ) {
    return new PipelineError(
      'Groq rate limit reached while executing this stage. Please wait a moment and retry.',
      429,
      'RATE_LIMIT'
    );
  }

  if (status === 404 || lower.includes('model_not_found') || lower.includes('does not exist')) {
    return new PipelineError(
      `Configured Groq model ("${getGroqModel()}") was not found or is unavailable. Verify GROQ_MODEL.`,
      404,
      'MODEL_NOT_FOUND'
    );
  }

  return new PipelineError(
    safeMsg || 'An unexpected error occurred while calling Groq.',
    status && status >= 400 ? status : 500,
    'GROQ_UPSTREAM_ERROR'
  );
}

export async function withGroqRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const mapped = mapGroqError(err);
      const retryable = mapped.status === 429 || mapped.status >= 500;
      if (!retryable || attempt === maxRetries) {
        throw mapped;
      }
      const delayMs = 900 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw mapGroqError(lastErr);
}

export function parseJsonSafe<T>(raw: string | null | undefined, fallbackMsg: string): T {
  const trimmed = (raw ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!trimmed) {
    throw new PipelineError(fallbackMsg, 502, 'EMPTY_MODEL_RESPONSE');
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Attempt recovery if model emitted leading/trailing prose outside top-level braces
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // fall through to structured error
      }
    }
    throw new PipelineError(fallbackMsg, 502, 'INVALID_JSON_RESPONSE');
  }
}

export async function generateText(params: {
  systemInstruction: string;
  prompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  const client = getGroqClient();
  const model = params.model || getGroqModel();

  return withGroqRetry(async () => {
    const completion = await client.chat.completions.create({
      model,
      temperature: params.temperature ?? 0.25,
      max_tokens: params.maxTokens ?? 1800,
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.prompt },
      ],
    });
    const text = completion.choices[0]?.message?.content?.trim() ?? '';
    if (!text) {
      throw new PipelineError('Groq returned an empty response.', 502, 'EMPTY_MODEL_RESPONSE');
    }
    return text;
  });
}

export async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  fallbackMsg: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<T> {
  const client = getGroqClient();
  const model = params.model || getGroqModel();
  const systemPrompt = `${params.systemInstruction}\n\nYou must output ONLY a valid JSON object matching the requested schema. Do not include markdown fences or explanatory text outside the JSON object.`;

  return withGroqRetry(async () => {
    const completion = await client.chat.completions.create({
      model,
      temperature: params.temperature ?? 0.15,
      max_tokens: params.maxTokens ?? 4096,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: params.prompt },
      ],
    });
    const content = completion.choices[0]?.message?.content;
    return parseJsonSafe<T>(content, params.fallbackMsg);
  });
}

export async function streamChatCompletion(params: {
  systemInstruction: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  message: string;
  model?: string;
  temperature?: number;
  onChunk: (text: string) => void;
}): Promise<void> {
  const client = getGroqClient();
  const model = params.model || getGroqModel();

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: params.systemInstruction },
    ...params.history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: params.message },
  ];

  try {
    const stream = await client.chat.completions.create({
      model,
      temperature: params.temperature ?? 0.3,
      max_tokens: 2048,
      stream: true,
      messages,
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        params.onChunk(delta);
      }
    }
  } catch (err) {
    throw mapGroqError(err);
  }
}
