/**
 * @jest-environment node
 */

import { OPTIONS, POST } from './route';
import { resetRateLimit } from './rateLimit';

const CBZ_BYTES = new Uint8Array([
  0x50, 0x4b, 0x03, 0x04, 0x66, 0x61, 0x6b, 0x65,
]);

function createUploadRequest(headers: Record<string, string> = {}): Request {
  const formData = new FormData();
  formData.append(
    'file',
    new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' }),
  );
  return new Request('http://localhost:3000/api/pdf-to-cbz', {
    method: 'POST',
    headers,
    body: formData,
  });
}

function createRawRequest(
  body: BodyInit,
  headers: Record<string, string> = {},
): Request {
  return new Request('http://localhost:3000/api/pdf-to-cbz', {
    method: 'POST',
    headers: {
      'content-type': 'multipart/form-data; boundary=test-boundary',
      ...headers,
    },
    body,
  });
}

function successfulUpstreamResponse(): Response {
  return new Response(CBZ_BYTES, {
    status: 200,
    headers: {
      'content-type': 'application/vnd.comicbook+zip',
      'content-disposition': 'attachment; filename="comic.cbz"',
    },
  });
}

describe('POST /api/pdf-to-cbz', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api:8000';
    process.env.API_SECRET_KEY = 'test-secret';
    resetRateLimit();
    global.fetch = jest.fn() as unknown as typeof fetch;
  });

  afterEach(() => {
    delete process.env.API_BASE_URL;
    delete process.env.API_SECRET_KEY;
    delete process.env.MAX_UPLOAD_BYTES;
    delete process.env.CONVERSION_TIMEOUT_MS;
    delete process.env.RATE_LIMIT_MAX;
    delete process.env.RATE_LIMIT_WINDOW_MS;
    delete process.env.TRUST_PROXY_HEADERS;
    delete process.env.ALLOWED_ORIGINS;
    resetRateLimit();
    global.fetch = originalFetch;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('returns 500 with a clear message when API_BASE_URL is not configured', async () => {
    delete process.env.API_BASE_URL;

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error).toContain('API_BASE_URL');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns 500 with a clear message when API_SECRET_KEY is not configured', async () => {
    delete process.env.API_SECRET_KEY;

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error).toContain('API_SECRET_KEY');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects non-multipart requests with 400', async () => {
    const request = new Request('http://localhost:3000/api/pdf-to-cbz', {
      method: 'POST',
      body: 'not multipart',
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('forwards the upload to the API with the bearer token attached server-side', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(successfulUpstreamResponse());

    const response = await POST(createUploadRequest());

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [upstreamUrl, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(upstreamUrl).toBe('http://api:8000/pdf-to-cbz/');
    expect(init.method).toBe('POST');
    // The bearer token is attached server-side, never in the browser.
    expect(init.headers.Authorization).toBe('Bearer test-secret');
    expect(init.headers['Content-Type']).toMatch(
      /^multipart\/form-data; boundary=/,
    );
    expect(init.body).toBeInstanceOf(ReadableStream);
    expect(init.signal).toBeInstanceOf(AbortSignal);

    // The CBZ payload and headers flow back to the browser.
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(
      'application/vnd.comicbook+zip',
    );
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="comic.cbz"',
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(CBZ_BYTES);
  });

  it('trims a trailing slash from the configured base URL', async () => {
    process.env.API_BASE_URL = 'http://api:8000/';
    (global.fetch as jest.Mock).mockResolvedValue(successfulUpstreamResponse());

    await POST(createUploadRequest());

    const [upstreamUrl] = (global.fetch as jest.Mock).mock.calls[0];
    expect(upstreamUrl).toBe('http://api:8000/pdf-to-cbz/');
  });

  it('forwards upstream error statuses and detail to the caller', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response('{"error":"Unauthorized"}', {
        status: 401,
        statusText: 'Unauthorized',
      }),
    );

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error).toContain('Unauthorized');
  });

  it('does not forward raw HTML error pages from the API', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response('<!doctype html><html><body>Secret stack trace</body></html>', {
        status: 500,
        statusText: 'Internal Server Error',
      }),
    );

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error).toBe('Internal Server Error');
    expect(body.error).not.toContain('<');
  });

  it('returns 502 when the API is unreachable', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.error).toContain('Could not reach the conversion API');
  });

  it('does not create a shared bucket from spoofed forwarding headers', async () => {
    process.env.RATE_LIMIT_MAX = '1';
    (global.fetch as jest.Mock).mockImplementation(() =>
      Promise.resolve(successfulUpstreamResponse()),
    );

    const first = await POST(
      createUploadRequest({ 'x-forwarded-for': '203.0.113.1' }),
    );
    const second = await POST(
      createUploadRequest({ 'x-forwarded-for': '203.0.113.2' }),
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });

  it('does not consume rate limit quota for invalid or oversized requests', async () => {
    process.env.RATE_LIMIT_MAX = '1';
    process.env.TRUST_PROXY_HEADERS = 'true';
    (global.fetch as jest.Mock).mockImplementation(() =>
      Promise.resolve(successfulUpstreamResponse()),
    );
    const headers = { 'x-forwarded-for': '203.0.113.5' };

    const invalid = await POST(
      new Request('http://localhost:3000/api/pdf-to-cbz', {
        method: 'POST',
        headers,
        body: 'not multipart',
      }),
    );
    const oversized = await POST(
      createRawRequest(new Uint8Array([1, 2, 3]), {
        ...headers,
        'content-length': String(50 * 1024 * 1024 + 1),
      }),
    );
    const valid = await POST(createUploadRequest(headers));

    expect(invalid.status).toBe(400);
    expect(oversized.status).toBe(413);
    expect(valid.status).toBe(200);
  });

  it('refunds rate limit quota for streamed uploads rejected as oversized', async () => {
    process.env.RATE_LIMIT_MAX = '1';
    process.env.TRUST_PROXY_HEADERS = 'true';
    process.env.MAX_UPLOAD_BYTES = '1024';
    (global.fetch as jest.Mock)
      .mockImplementationOnce(async (_url: string, init: RequestInit) => {
        const reader = (init.body as ReadableStream<Uint8Array>).getReader();
        for (;;) {
          const { done } = await reader.read();
          if (done) break;
        }
        return successfulUpstreamResponse();
      })
      .mockImplementationOnce(() =>
        Promise.resolve(successfulUpstreamResponse()),
      );
    const headers = { 'x-forwarded-for': '203.0.113.6' };

    const oversized = await POST(
      createRawRequest(new Uint8Array(2048), headers),
    );
    const valid = await POST(createUploadRequest(headers));

    expect(oversized.status).toBe(413);
    expect(valid.status).toBe(200);
  });

  it('aborts a stalled response body after the upstream timeout', async () => {
    process.env.CONVERSION_TIMEOUT_MS = '20';
    (global.fetch as jest.Mock).mockImplementation((_url: string, init: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          init.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('Aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(
        new Response(stream, {
          status: 200,
          headers: { 'content-type': 'application/vnd.comicbook+zip' },
        }),
      );
    });

    const response = await POST(createUploadRequest());
    expect(response.status).toBe(200);

    await expect(response.arrayBuffer()).rejects.toThrow();
  });

  it('returns 504 when reading an upstream error body times out', async () => {
    process.env.CONVERSION_TIMEOUT_MS = '20';
    (global.fetch as jest.Mock).mockImplementation((_url: string, init: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          init.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('Aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(
        new Response(stream, { status: 500, statusText: 'Server Error' }),
      );
    });

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(504);
    expect((await response.json()).error).toContain('timed out');
  });

  it('returns 504 when the upstream conversion times out', async () => {
    process.env.CONVERSION_TIMEOUT_MS = '20';
    jest.useFakeTimers();
    (global.fetch as jest.Mock).mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }),
    );

    const pending = POST(createUploadRequest());
    await jest.advanceTimersByTimeAsync(20);
    const response = await pending;

    expect(response.status).toBe(504);
    const body = await response.json();
    expect(body.error).toContain('timed out');
    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(init.signal.aborted).toBe(true);
  });

  it('rejects requests with an oversized Content-Length header with 413', async () => {
    const response = await POST(
      createRawRequest(new Uint8Array([1, 2, 3]), {
        'content-length': String(50 * 1024 * 1024 + 1),
      }),
    );

    expect(response.status).toBe(413);
    const body = await response.json();
    expect(body.error).toContain('maximum allowed size');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects streamed uploads that exceed the limit even when Content-Length is missing or wrong', async () => {
    process.env.MAX_UPLOAD_BYTES = '16';
    (global.fetch as jest.Mock).mockImplementation(
      async (_url: string, init: RequestInit) => {
        const reader = (init.body as ReadableStream<Uint8Array>).getReader();
        for (;;) {
          const { done } = await reader.read();
          if (done) break;
        }
        return successfulUpstreamResponse();
      },
    );

    const response = await POST(
      createRawRequest(new Uint8Array(64), { 'content-length': '4' }),
    );

    expect(response.status).toBe(413);
    const body = await response.json();
    expect(body.error).toContain('maximum allowed size');
  });

  it('rejects cross-origin requests with 403', async () => {
    const response = await POST(
      createUploadRequest({ origin: 'https://evil.example' }),
    );

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error).toContain('Origin');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('allows same-origin requests', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(successfulUpstreamResponse());

    const response = await POST(
      createUploadRequest({ origin: 'http://localhost:3000' }),
    );

    expect(response.status).toBe(200);
  });

  it('allows origins listed in ALLOWED_ORIGINS and returns CORS headers', async () => {
    process.env.ALLOWED_ORIGINS =
      'https://allowed.example, https://other.example';
    (global.fetch as jest.Mock).mockResolvedValue(successfulUpstreamResponse());

    const response = await POST(
      createUploadRequest({ origin: 'https://allowed.example' }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe(
      'https://allowed.example',
    );
    expect(response.headers.get('access-control-expose-headers')).toBe(
      'Content-Disposition',
    );
    expect(response.headers.get('vary')).toContain('Origin');
  });

  it('answers CORS preflight requests for allowed origins', async () => {
    process.env.ALLOWED_ORIGINS = 'https://allowed.example';
    const request = new Request('http://localhost:3000/api/pdf-to-cbz', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://allowed.example',
        'access-control-request-method': 'POST',
      },
    });

    const response = await OPTIONS(request);

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(
      'https://allowed.example',
    );
    expect(response.headers.get('access-control-allow-methods')).toContain(
      'POST',
    );
    expect(response.headers.get('access-control-allow-headers')).toContain(
      'Content-Type',
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects CORS preflight requests from disallowed origins', async () => {
    const request = new Request('http://localhost:3000/api/pdf-to-cbz', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example' },
    });

    const response = await OPTIONS(request);

    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('allows requests without an Origin header', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(successfulUpstreamResponse());

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(200);
  });

  it('rate limits repeated requests per client IP with 429 and Retry-After', async () => {
    process.env.RATE_LIMIT_MAX = '2';
    process.env.RATE_LIMIT_WINDOW_MS = '60000';
    process.env.TRUST_PROXY_HEADERS = 'true';
    (global.fetch as jest.Mock).mockImplementation(() =>
      Promise.resolve(successfulUpstreamResponse()),
    );

    const first = await POST(
      createUploadRequest({ 'x-forwarded-for': '203.0.113.1, 10.0.0.1' }),
    );
    const second = await POST(
      createUploadRequest({ 'x-forwarded-for': '203.0.113.1' }),
    );
    const third = await POST(
      createUploadRequest({ 'x-forwarded-for': '203.0.113.1' }),
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.headers.get('retry-after')).toMatch(/^\d+$/);
    const body = await third.json();
    expect(body.error).toContain('Too many requests');
  });

  it('tracks rate limits separately for different client IPs', async () => {
    process.env.RATE_LIMIT_MAX = '1';
    process.env.TRUST_PROXY_HEADERS = 'true';
    (global.fetch as jest.Mock).mockImplementation(() =>
      Promise.resolve(successfulUpstreamResponse()),
    );

    const first = await POST(
      createUploadRequest({ 'x-forwarded-for': '203.0.113.1' }),
    );
    const second = await POST(
      createUploadRequest({ 'x-forwarded-for': '203.0.113.2' }),
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });
});
