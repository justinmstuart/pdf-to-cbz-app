export const DEFAULT_CLIENT_TIMEOUT_MS = 135_000;
export const CLIENT_TIMEOUT_MESSAGE = 'Conversion timed out. Please try again.';
export const CLIENT_CANCELLED_MESSAGE = 'Conversion was cancelled.';
const NETWORK_ERROR_MESSAGE =
  'Could not reach the conversion service. Please try again.';
const MAX_ERROR_MESSAGE_LENGTH = 240;

export interface PostWithFileOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

class HttpResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HttpResponseError';
  }
}

function sanitizeUserMessage(value: string): string | null {
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized || normalized.startsWith('<')) return null;

  return normalized.length > MAX_ERROR_MESSAGE_LENGTH
    ? `${normalized.slice(0, MAX_ERROR_MESSAGE_LENGTH - 3)}...`
    : normalized;
}

export function extractErrorMessage(bodyText: string, status: number): string {
  const fallback = `Conversion failed (HTTP ${status}). Please try again.`;
  if (!bodyText) return fallback;

  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      for (const key of ['error', 'message']) {
        const value = record[key];
        if (typeof value === 'string') {
          const safeMessage = sanitizeUserMessage(value);
          if (safeMessage) return safeMessage;
        }
      }
    }
  } catch {
    // Not JSON; use the fallback message below.
  }

  return fallback;
}

const useFetch = () => {
  const postWithFile = async (
    url: string,
    file: File,
    options: PostWithFileOptions = {},
  ) => {
    const {
      timeoutMs = DEFAULT_CLIENT_TIMEOUT_MS,
      signal: externalSignal,
    } = options;

    const formData = new FormData();
    formData.append('file', file);

    const controller = new AbortController();
    let timedOut = false;
    let cleanedUp = false;
    let rejectOnAbort: ((reason: Error) => void) | null = null;

    const abortError = () =>
      new Error(timedOut ? CLIENT_TIMEOUT_MESSAGE : CLIENT_CANCELLED_MESSAGE);
    const abortPromise = new Promise<never>((_, reject) => {
      rejectOnAbort = reject;
    });
    const handleAbort = () => {
      rejectOnAbort?.(abortError());
    };
    const handleExternalAbort = () => controller.abort();
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      clearTimeout(timeoutId);
      controller.signal.removeEventListener('abort', handleAbort);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', handleExternalAbort);
      }
    };

    controller.signal.addEventListener('abort', handleAbort, { once: true });
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', handleExternalAbort, {
          once: true,
        });
      }
    }

    try {
      // The upload goes to a local Next.js route handler, which attaches the
      // API bearer token server-side. The browser never sees the secret.
      const response = await Promise.race([
        fetch(url, {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        }),
        abortPromise,
      ]);

      if (!response.ok) {
        let errorText = '';
        try {
          errorText = await Promise.race([response.text(), abortPromise]);
        } catch (readError) {
          if (timedOut) throw new Error(CLIENT_TIMEOUT_MESSAGE);
          if (controller.signal.aborted) {
            throw new Error(CLIENT_CANCELLED_MESSAGE);
          }
          console.error('Error reading response body:', readError);
        }
        cleanup();
        console.error('Response error:', errorText);
        throw new HttpResponseError(
          extractErrorMessage(errorText, response.status),
        );
      }

      if (!response.body) {
        cleanup();
        return response;
      }

      // Keep the timeout and external abort linked to the response body so a
      // stalled download cannot outlive the request timeout.
      const reader = response.body.getReader();
      let streamController: ReadableStreamDefaultController<Uint8Array> | null =
        null;

      const cleanupStream = () => {
        controller.signal.removeEventListener('abort', cancelOnAbort);
        streamController = null;
        cleanup();
      };

      const cancelOnAbort = () => {
        reader.cancel().catch(() => undefined);
        if (streamController) {
          const activeController = streamController;
          const error = abortError();
          cleanupStream();
          try {
            activeController.error(error);
          } catch {
            // The stream already closed.
          }
        }
      };
      controller.signal.addEventListener('abort', cancelOnAbort, {
        once: true,
      });

      const wrappedBody = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
        },
        async pull(streamCtrl) {
          try {
            const { done, value } = await reader.read();
            if (done) {
              cleanupStream();
              streamCtrl.close();
              return;
            }
            streamCtrl.enqueue(value);
          } catch (error) {
            cleanupStream();
            if (timedOut) {
              streamCtrl.error(new Error(CLIENT_TIMEOUT_MESSAGE));
            } else if (controller.signal.aborted) {
              streamCtrl.error(new Error(CLIENT_CANCELLED_MESSAGE));
            } else {
              streamCtrl.error(error);
            }
          }
        },
        async cancel(reason) {
          cleanupStream();
          await reader.cancel(reason).catch(() => undefined);
        },
      });

      return new Response(wrappedBody, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch (error) {
      cleanup();
      if (error instanceof HttpResponseError) throw error;
      if (timedOut) throw new Error(CLIENT_TIMEOUT_MESSAGE);
      if (controller.signal.aborted) throw new Error(CLIENT_CANCELLED_MESSAGE);
      if (error instanceof Error && error.message === CLIENT_TIMEOUT_MESSAGE) {
        throw error;
      }
      if (
        error instanceof Error &&
        error.message === CLIENT_CANCELLED_MESSAGE
      ) {
        throw error;
      }
      console.error('Error in postWithFile:', error);
      throw new Error(NETWORK_ERROR_MESSAGE);
    }
  };

  return { postWithFile };
};

export default useFetch;
