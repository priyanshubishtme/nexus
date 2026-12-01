import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new HttpError(
      400,
      'Validation failed',
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  if (/UNIQUE constraint failed/.test((err as Error)?.message ?? '')) {
    res.status(409).json({ error: 'Already exists' });
    return;
  }
  const status = (err as { status?: number; type?: string })?.status;
  if (status && status >= 400 && status < 500) {
    res.status(status).json({ error: 'Bad request' });
    return;
  }
  // Never echo internals or request data; log only the message.
  console.error('[nexus] internal error:', (err as Error)?.message);
  res.status(500).json({ error: 'Internal error' });
}
