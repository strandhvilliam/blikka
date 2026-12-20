export const triggerFileDownload = (url: string, filename: string): void => {
  if (globalThis.document === undefined) {
    return;
  }

  const link = globalThis.document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  globalThis.document.body.appendChild(link);
  link.click();
  link.remove();
};
