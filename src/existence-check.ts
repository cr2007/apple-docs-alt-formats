const METHOD_NOT_ALLOWED = 405;

/**
 * Checks whether a URL resolves, without a download of its body.
 *
 * @param url - The absolute URL to check.
 * @returns `true` if the URL resolves with a 2xx status. `false` for
 *   any other status or a network error. It never throws.
 */
export async function urlExists(url: string): Promise<boolean> {
  try {
    const headResponse = await fetch(url, { method: "HEAD" });
    if (headResponse.status !== METHOD_NOT_ALLOWED) {
      return headResponse.ok;
    }
  } catch {}

  try {
    const getResponse = await fetch(url, { headers: { Range: "bytes=0-0" } });
    return getResponse.ok;
  } catch {
    return false;
  }
}
