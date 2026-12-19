/**
 * @jest-environment node
 */

import { POST } from './route';

const CBZ_BYTES = new Uint8Array([
  0x50, 0x4b, 0x03, 0x04, 0x66, 0x61, 0x6b, 0x65,
]);

function createUploadRequest(): Request {
  const formData = new FormData();
  formData.append(
    'file',
    new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' }),
  );
  return new Request('http://localhost:3000/api/pdf-to-cbz', {
    method: 'POST',
    body: formData,
  });
}

describe('POST /api/pdf-to-cbz', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api:8000';
    process.env.API_SECRET_KEY = 'test-secret';
    global.fetch = jest.fn() as unknown as typeof fetch;
  });

  afterEach(() => {
    delete process.env.API_BASE_URL;
    delete process.env.API_SECRET_KEY;
    global.fetch = originalFetch;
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
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(CBZ_BYTES, {
        status: 200,
        headers: {
          'content-type': 'application/vnd.comicbook+zip',
          'content-disposition': 'attachment; filename="comic.cbz"',
        },
      }),
    );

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
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(CBZ_BYTES, {
        status: 200,
        headers: { 'content-type': 'application/vnd.comicbook+zip' },
      }),
    );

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

  it('returns 502 when the API is unreachable', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));

    const response = await POST(createUploadRequest());

    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.error).toContain('Could not reach the conversion API');
  });
});
