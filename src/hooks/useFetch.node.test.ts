/**
 * @jest-environment node
 */

import useFetch from './useFetch';

describe('useFetch response body timeouts', () => {
  const file = new File(['fake pdf'], 'comic.pdf', { type: 'application/pdf' });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps the timeout active until the response body is consumed', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        new ReadableStream<Uint8Array>({
          start() {
            // Deliberately never enqueues data.
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const { postWithFile } = useFetch();

    const response = await postWithFile('/api/pdf-to-cbz', file, {
      timeoutMs: 100,
    });
    expect(response.body).not.toBeNull();
    await expect(response.blob()).rejects.toThrow(/timed out/i);
  });

  it('reports a timeout when an error response body hangs', async () => {
    global.fetch = jest.fn().mockImplementation((_url: string, init: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          init.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('Aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(new Response(stream, { status: 500 }));
    }) as unknown as typeof fetch;

    const { postWithFile } = useFetch();

    await expect(
      postWithFile('/api/pdf-to-cbz', file, { timeoutMs: 50 }),
    ).rejects.toThrow(/timed out/i);
  });
});
