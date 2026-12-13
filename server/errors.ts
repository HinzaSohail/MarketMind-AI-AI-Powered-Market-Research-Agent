export class PipelineError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = 'PIPELINE_ERROR') {
    super(sanitizeErrorMessage(message));
    this.name = 'PipelineError';
    this.status = status;
    this.code = code;
  }
}

export function sanitizeErrorMessage(raw: string): string {
  return raw
    .replace(/gsk_[A-Za-z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/tvly-[A-Za-z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
}
