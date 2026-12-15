// Device checks and saving files.
export const isIOS = () =>
  /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isInstalled = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

/**
 * Save a text file. Where the share sheet takes files (iPhone: Save to Files) it opens;
 * elsewhere the file downloads. Resolves true once the file has been handed over, false if
 * the share sheet was cancelled (AbortError), so nothing is recorded.
 */
export async function saveFile(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e?.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}
