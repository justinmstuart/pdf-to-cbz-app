import { act, renderHook } from '@testing-library/react';
import usePdfToCbzConverter from './usePdfToCbzConverter';
import { initiateDownload } from '@/utils/blob';

jest.mock('@/utils/blob', () => ({
  initiateDownload: jest.fn(),
}));

describe('usePdfToCbzConverter', () => {
  const file = new File(['fake pdf'], 'comic.pdf', {
    type: 'application/pdf',
  });

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn() as unknown as typeof fetch;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('stores an accessible error message and resets loading when conversion fails', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 400,
      text: () => Promise.resolve('{"error":"Invalid file type, only PDF allowed"}'),
    });

    const { result } = renderHook(() => usePdfToCbzConverter());

    await act(async () => {
      await result.current.handleFile(file);
    });

    expect(result.current.error).toBe('Invalid file type, only PDF allowed');
    expect(result.current.isLoading).toBe(false);
    expect(initiateDownload).not.toHaveBeenCalled();
  });

  it('clears the previous error when a new conversion starts', async () => {
    let resolveSecondFetch: ((value: unknown) => void) | undefined;
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () => Promise.resolve('{"error":"Conversion failed"}'),
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondFetch = resolve;
          }),
      );

    const { result } = renderHook(() => usePdfToCbzConverter());

    await act(async () => {
      await result.current.handleFile(file);
    });
    expect(result.current.error).toBe('Conversion failed');

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.handleFile(file);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolveSecondFetch?.({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob(['cbz'])),
      });
      await pending;
    });

    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(initiateDownload).toHaveBeenCalledTimes(1);
  });

  it('recovers from a client-side timeout with an error message', async () => {
    jest.useFakeTimers();
    (global.fetch as jest.Mock).mockImplementation(
      () => new Promise(() => undefined),
    );

    const { result } = renderHook(() => usePdfToCbzConverter());

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.handleFile(file, { timeoutMs: 100 });
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
      await pending;
    });

    expect(result.current.error).toMatch(/timed out/i);
    expect(result.current.isLoading).toBe(false);
  });

  it('does not download when blob resolves after the timeout', async () => {
    jest.useFakeTimers();
    let resolveBlob: ((value: Blob) => void) | undefined;
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      body: null,
      blob: () =>
        new Promise<Blob>((resolve) => {
          resolveBlob = resolve;
        }),
    });

    const { result } = renderHook(() => usePdfToCbzConverter());

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.handleFile(file, { timeoutMs: 50 });
    });

    await act(async () => {
      await jest.advanceTimersByTimeAsync(50);
      await pending;
    });
    expect(result.current.error).toMatch(/timed out/i);

    await act(async () => {
      resolveBlob?.(new Blob(['late cbz']));
      await Promise.resolve();
    });

    expect(initiateDownload).not.toHaveBeenCalled();
  });
});
