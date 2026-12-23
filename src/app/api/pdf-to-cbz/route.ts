/**
 * Server-side proxy for PDF → CBZ conversion.
 *
 * The browser uploads the PDF to this route, which forwards it to the Flask
 * API with the bearer token attached server-side. The API secret never ships
 * in the client bundle — Next.js inlines every NEXT_PUBLIC_* variable into
 * the browser build, so the secret must only ever be read here.
 */

import { checkRateLimit, getClientIp } from './rateLimit';

export const runtime = 'nodejs';

const DEFAULT_MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const DEFAULT_CONVERSION_TIMEOUT_MS = 130_000;
const DEFAULT_RATE_LIMIT_MAX = 10;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_ERROR_DETAIL_LENGTH = 300;
const MAX_ERROR_BODY_BYTES = 4096;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function sanitizeErrorDetail(value: string, fallback: string): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (!normalized || normalized.startsWith('<')) return fallback;

  return normalized.length > MAX_ERROR_DETAIL_LENGTH
    ? `${normalized.slice(0, MAX_ERROR_DETAIL_LENGTH - 3)}...`
    : normalized;
}

function extractUpstreamError(
  bodyText: string,
  statusText: string,
  status: number,
): string {
  const fallback = statusText || `Conversion API returned status ${status}.`;
  const trimmed = bodyText.trim();
  if (!trimmed) return fallback;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      for (const key of ['error', 'message', 'detail']) {
        const value = record[key];
        if (typeof value === 'string') {
          return sanitizeErrorDetail(value, fallback);
        }
      }
    }
  } catch {
    // Not JSON; fall through to plain-text sanitisation.
  }

  return sanitizeErrorDetail(trimmed, fallback);
}

class UploadTooLargeError extends Error {
  constructor() {
    super('Upload exceeds maximum allowed size.');
    this.name = 'UploadTooLargeError';
  }
}

function createByteLimitedStream(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
  onExceed: () => void,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let totalBytes = 0;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          onExceed();
          await reader.cancel().catch(() => undefined);
          controller.error(new UploadTooLargeError());
          return;
        }

        controller.enqueue(value);
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined);
    },
  });
}

async function readLimitedText(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string> {
  if (!body) return '';

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      if (total + value.byteLength > maxBytes) {
        const remaining = maxBytes - total;
        if (remaining > 0) {
          text += decoder.decode(value.subarray(0, remaining), {
            stream: true,
          });
        }
        await reader.cancel().catch(() => undefined);
        break;
      }

      total += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The reader was already released or cancelled.
    }
  }
}

function isOriginAllowed(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;

  let requestOrigin: string | null = null;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    requestOrigin = null;
  }

  if (origin === requestOrigin) return true;

  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  return allowedOrigins.includes(origin);
}

function trustProxyHeaders(): boolean {
  return (process.env.TRUST_PROXY_HEADERS ?? '').toLowerCase() === 'true';
}

export async function POST(request: Request): Promise<Response> {
  // Read configuration per request so it stays a runtime variable in the
  // standalone build instead of a build-time constant.
  const apiBaseUrl = process.env.API_BASE_URL;
  const apiSecretKey = process.env.API_SECRET_KEY;

  if (!apiBaseUrl) {
    return Response.json(
      { error: 'Missing server configuration: API_BASE_URL is not set.' },
      { status: 500 },
    );
  }

  if (!apiSecretKey) {
    return Response.json(
      { error: 'Missing server configuration: API_SECRET_KEY is not set.' },
      { status: 500 },
    );
  }

  if (!isOriginAllowed(request)) {
    return Response.json(
      { error: 'Origin is not allowed to use this endpoint.' },
      { status: 403 },
    );
  }

  const rateLimitMax = parsePositiveInt(
    process.env.RATE_LIMIT_MAX,
    DEFAULT_RATE_LIMIT_MAX,
  );
  const rateLimitWindowMs = parsePositiveInt(
    process.env.RATE_LIMIT_WINDOW_MS,
    DEFAULT_RATE_LIMIT_WINDOW_MS,
  );
  const rateLimit = checkRateLimit(
    getClientIp(request.headers, trustProxyHeaders()),
    {
      maxRequests: rateLimitMax,
      windowMs: rateLimitWindowMs,
    },
  );

  if (!rateLimit.allowed) {
    return Response.json(
      { error: 'Too many requests. Please try again later.' },
      {
        status: 429,
        headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
      },
    );
  }

  const contentType = request.headers.get('content-type');
  if (!contentType?.startsWith('multipart/form-data')) {
    return Response.json(
      { error: 'Expected a multipart/form-data file upload.' },
      { status: 400 },
    );
  }

  if (!request.body) {
    return Response.json({ error: 'No file in request.' }, { status: 400 });
  }

  const maxUploadBytes = parsePositiveInt(
    process.env.MAX_UPLOAD_BYTES,
    DEFAULT_MAX_UPLOAD_BYTES,
  );
  const uploadTooLargeMessage = `Upload exceeds the maximum allowed size of ${maxUploadBytes} bytes.`;

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxUploadBytes) {
      return Response.json({ error: uploadTooLargeMessage }, { status: 413 });
    }
  }

  const conversionTimeoutMs = parsePositiveInt(
    process.env.CONVERSION_TIMEOUT_MS,
    DEFAULT_CONVERSION_TIMEOUT_MS,
  );

  const upstreamUrl = `${apiBaseUrl.replace(/\/+$/, '')}/pdf-to-cbz/`;

  let exceededUploadSize = false;
  const limitedBody = createByteLimitedStream(
    request.body,
    maxUploadBytes,
    () => {
      exceededUploadSize = true;
    },
  );

  const abortController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    abortController.abort();
  }, conversionTimeoutMs);

  let upstream: Response;
  try {
    // Stream the upload through without buffering, preserving the
    // multipart boundary from the incoming Content-Type. Node's fetch
    // (undici) requires duplex: 'half' when sending a stream body; the
    // DOM lib types do not model that option yet.
    const init: RequestInit & { duplex?: 'half' } = {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiSecretKey}`,
        'Content-Type': contentType,
      },
      body: limitedBody,
      duplex: 'half',
      signal: abortController.signal,
    };

    upstream = await fetch(upstreamUrl, init);
  } catch (error) {
    clearTimeout(timeoutId);

    if (exceededUploadSize) {
      return Response.json({ error: uploadTooLargeMessage }, { status: 413 });
    }

    if (timedOut || (error instanceof Error && error.name === 'TimeoutError')) {
      return Response.json(
        { error: 'The conversion API timed out.' },
        { status: 504 },
      );
    }

    console.error('Error proxying PDF conversion request:', error);
    return Response.json(
      { error: 'Could not reach the conversion API.' },
      { status: 502 },
    );
  }

  if (!upstream.ok) {
    let detail = '';
    try {
      detail = await readLimitedText(upstream.body, MAX_ERROR_BODY_BYTES);
    } catch (error) {
      if (!timedOut) {
        console.error('Error reading upstream error response:', error);
      }
    }
    clearTimeout(timeoutId);

    if (timedOut) {
      return Response.json(
        { error: 'The conversion API timed out.' },
        { status: 504 },
      );
    }

    return Response.json(
      {
        error: extractUpstreamError(
          detail,
          upstream.statusText,
          upstream.status,
        ),
      },
      { status: upstream.status },
    );
  }

  if (!upstream.body) {
    clearTimeout(timeoutId);
    return Response.json(
      { error: 'The conversion API returned an empty response.' },
      { status: 502 },
    );
  }

  // Keep the timeout active while the upstream body streams. If a timeout
  // fires after headers were sent, the browser sees the aborted stream rather
  // than a 504 (status codes cannot be changed once streaming starts).
  const reader = upstream.body.getReader();
  const clearConversionTimeout = () => clearTimeout(timeoutId);
  const responseBody = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          clearConversionTimeout();
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        clearConversionTimeout();
        controller.error(error);
      }
    },
    async cancel(reason) {
      clearConversionTimeout();
      await reader.cancel(reason).catch(() => undefined);
    },
  });

  return new Response(responseBody, {
    status: upstream.status,
    headers: {
      'Content-Type':
        upstream.headers.get('content-type') ?? 'application/octet-stream',
      'Content-Disposition':
        upstream.headers.get('content-disposition') ??
        'attachment; filename="converted.cbz"',
    },
  });
}
