import { renderHook } from '@testing-library/react';
import useFetch from './useFetch';

describe('useFetch', () => {
  beforeEach(() => {
    global.fetch = jest.fn() as unknown as typeof fetch;
  });

  afterEach(() => {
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
    expect(JSON.stringify(init)).not.toContain('secret');
    expect(JSON.stringify(init)).not.toContain('Bearer');
  });

  it('throws on a non-ok response', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve('{"error":"Unauthorized"}'),
    });

    const { result } = renderHook(() => useFetch());
    const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

    await expect(result.current.postWithFile('/api/pdf-to-cbz', file)).rejects.toThrow('401');
  });
});
