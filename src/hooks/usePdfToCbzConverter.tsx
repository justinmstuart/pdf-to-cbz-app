import { useCallback, useState } from 'react';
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

  const handleFile = useCallback(
    async (file: File, options: ConvertOptions = {}) => {
      const timeoutMs = options.timeoutMs ?? DEFAULT_CLIENT_TIMEOUT_MS;

      setLoading(true);
      setError(null);

      const controller = new AbortController();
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
          if (timedOut) return;
          const filename = file.name.replace(/\.pdf$/i, '.cbz');

          initiateDownload(blob, filename);
        })();

        await Promise.race([conversionPromise, timeoutPromise]);
      } catch (error) {
        console.error('Error during file conversion:', error);
        setError(
          error instanceof Error && error.message
            ? error.message
            : 'Conversion failed. Please try again.',
        );
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
        setLoading(false);
      }
    },
    [postWithFile],
  );

  return { isLoading, error, handleFile };
};

export default usePdfToCbzConverter;
