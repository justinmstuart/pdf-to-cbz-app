import { useCallback, useEffect, useRef, useState } from 'react';
import useFetch, {
  CLIENT_TIMEOUT_MESSAGE,
  DEFAULT_CLIENT_TIMEOUT_MS,
} from './useFetch';
import { initiateDownload } from '@/utils/blob';

export interface ConvertOptions {
  timeoutMs?: number;
}

const usePdfToCbzConverter = () => {
  const { postWithFile } = useFetch();
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRequestId = useRef(0);
  const activeController = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      activeRequestId.current += 1;
      activeController.current?.abort();
    },
    [],
  );

  const handleFile = useCallback(
    async (file: File, options: ConvertOptions = {}) => {
      const timeoutMs = options.timeoutMs ?? DEFAULT_CLIENT_TIMEOUT_MS;

      // Supersede any in-flight conversion so stale errors/timeouts cannot
      // overwrite the state of the newer request.
      activeController.current?.abort();
      const requestId = activeRequestId.current + 1;
      activeRequestId.current = requestId;
      const controller = new AbortController();
      activeController.current = controller;

      setLoading(true);
      setError(null);

      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;

      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            timedOut = true;
            controller.abort();
            reject(new Error(CLIENT_TIMEOUT_MESSAGE));
          }, timeoutMs);
        });

        const conversionPromise = (async () => {
          const response = await postWithFile('/api/pdf-to-cbz', file, {
            timeoutMs,
            signal: controller.signal,
          });

          const blob = await response.blob();
          if (timedOut || activeRequestId.current !== requestId) return;
          const filename = file.name.replace(/\.pdf$/i, '.cbz');

          initiateDownload(blob, filename);
        })();

        await Promise.race([conversionPromise, timeoutPromise]);
      } catch (error) {
        if (activeRequestId.current !== requestId) return;
        console.error('Error during file conversion:', error);
        setError(
          error instanceof Error && error.message
            ? error.message
            : 'Conversion failed. Please try again.',
        );
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
        if (activeRequestId.current === requestId) {
          activeController.current = null;
          setLoading(false);
        }
      }
    },
    [postWithFile],
  );

  return { isLoading, error, handleFile };
};

export default usePdfToCbzConverter;
