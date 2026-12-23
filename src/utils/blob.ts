const REVOKE_DELAY_MS = 500;

export const initiateDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Defer revocation so browsers such as Firefox and Safari have time to
  // start reading the blob before the object URL disappears.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};
