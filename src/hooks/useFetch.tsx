const useFetch = () => {
  const postWithFile = async (url: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);

    try {
      // The upload goes to a local Next.js route handler, which attaches the
      // API bearer token server-side. The browser never sees the secret.
      const response = await fetch(url, {
        method: 'POST',
        body: formData,
      });

      console.log('Response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Response error:', errorText);
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return response;
    } catch (error) {
      console.error('Error in postWithFile:', error);
      throw error;
    }
  };

  return { postWithFile };
};

export default useFetch;
