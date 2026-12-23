import { renderHook } from '@testing-library/react';
import useFetch from './useFetch';

describe('useFetch', () => {
  beforeEach(() => {
    global.fetch = jest.fn() as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('posts the file to the given route without any auth headers', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200 });

    const { result } = renderHook(() => useFetch());
    const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

    await result.current.postWithFile('/api/pdf-to-cbz', file);

    // The security property: the browser request must carry no Authorization
    // header and no secret — the server-side proxy attaches it.
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('/api/pdf-to-cbz');
    expect(init.method).toBe('POST');
    expect(init.headers).toBeUndefined();
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.body.get('file')).toBe(file);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.stringify(init)).not.toContain('secret');
    expect(JSON.stringify(init)).not.toContain('Bearer');
  });

  it('extracts the safe error message from a JSON error response', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 400,
      text: () =>
        Promise.resolve('{"error":"Invalid file type, only PDF allowed"}'),
    });

    const { result } = renderHook(() => useFetch());
    const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

    await expect(
      result.current.postWithFile('/api/pdf-to-cbz', file),
    ).rejects.toThrow('Invalid file type, only PDF allowed');
  });

  it('falls back to a generic message when an error response is not useful JSON', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 502,
      text: () => Promise.resolve('<html>Bad Gateway</html>'),
    });

    const { result } = renderHook(() => useFetch());
    const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

    await expect(
      result.current.postWithFile('/api/pdf-to-cbz', file),
    ).rejects.toThrow('Conversion failed (HTTP 502)');
  });

  it('falls back to a generic message when JSON lacks an error string', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 429,
      text: () => Promise.resolve('{"error":{"code":123}}'),
    });

    const { result } = renderHook(() => useFetch());
    const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

    await expect(
      result.current.postWithFile('/api/pdf-to-cbz', file),
    ).rejects.toThrow('Conversion failed (HTTP 429)');
  });

  it('times out a hung request and aborts it', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (global.fetch as jest.Mock).mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }),
    );

    const { result } = renderHook(() => useFetch());
    const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

    const pending = result.current.postWithFile('/api/pdf-to-cbz', file, {
      timeoutMs: 50,
    });
    const assertion = expect(pending).rejects.toThrow(/timed out/i);

    await jest.advanceTimersByTimeAsync(50);
    await assertion;

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(init.signal.aborted).toBe(true);
  });

  it('recovers when the request is cancelled via an external signal', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (global.fetch as jest.Mock).mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }),
    );

    const controller = new AbortController();
    const { result } = renderHook(() => useFetch());
    const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

    const pending = result.current.postWithFile('/api/pdf-to-cbz', file, {
      signal: controller.signal,
    });
    const assertion = expect(pending).rejects.toThrow(/cancelled/i);

    controller.abort();
    await assertion;
  });
});
