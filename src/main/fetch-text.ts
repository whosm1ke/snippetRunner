// fetch-text.ts — one HTTP(S) GET returning the body as text, for
// subscribed libraries. Plain node:http/https: follows redirects (GitHub and
// gist links are often one), caps the size, and always settles — a server
// that goes silent or drops the connection halfway is an error, not an
// endless "Syncing…".
import http from 'node:http';
import https from 'node:https';

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2MB — a snippet library is text, this is generous
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15000;

function get(url: URL, signal: AbortSignal): Promise<{ redirect: URL } | { text: string }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(url, { signal, headers: { 'User-Agent': 'SnippetRunner' } }, (res) => {
      const status = res.statusCode || 0;
      const location = res.headers.location;
      if (status >= 300 && status < 400 && location) {
        res.resume();
        resolve({ redirect: new URL(location, url) });
        return;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error(`Server responded ${status}`));
        return;
      }
      let size = 0;
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          reject(new Error('Response too large (>2MB)'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ text: Buffer.concat(chunks).toString('utf8') }));
      // After the headers, a dropped connection is reported here only — the
      // request's own 'error' no longer fires.
      res.on('error', reject);
      res.on('close', () => reject(new Error('The connection was closed before the whole response arrived')));
    });
    req.on('error', reject);
  });
}

function parseHttpUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Only http:// and https:// URLs are supported');
  return parsed;
}

export async function fetchText(url: string, timeoutMs = TIMEOUT_MS): Promise<string> {
  let current = parseHttpUrl(url);
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      // eslint-disable-next-line no-await-in-loop
      const result = await get(current, signal);
      if ('text' in result) return result.text;
      const next = parseHttpUrl(result.redirect.href);
      if (current.protocol === 'https:' && next.protocol === 'http:') throw new Error('The server redirects from https:// to an insecure http:// address');
      current = next;
    }
  } catch (err) {
    if (signal.aborted) throw new Error('Request timed out');
    throw err;
  }
  throw new Error('Too many redirects');
}
