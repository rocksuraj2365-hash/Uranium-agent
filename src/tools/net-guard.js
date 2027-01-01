// SSRF guard: blocks localhost, private/link-local IPs and non-http(s) schemes.
import dns from 'node:dns/promises';
import net from 'node:net';
function ipv4IsPrivate(host) {
  const parts = host.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').trim();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === 'metadata.google.internal' || h === 'metadata') return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return ipv4IsPrivate(h);
  const mapped = h.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return ipv4IsPrivate(mapped[1]);
  if (h.includes(':')) {
    if (h === '::1' || h === '::' || h === '0:0:0:0:0:0:0:1' || h === '0:0:0:0:0:0:0:0') return true;
    if (h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('ff')) return true;
    // Any expanded loopback form like 0:0:0:0:0:0:0:1
    if (/^(0:){5,7}1$/.test(h) || /^(0:){6,7}0$/.test(h)) return true;
  }
  return false;
}

export function assertPublicUrl(input) {
  let parsed;
  try {
    parsed = new URL(String(input));
  } catch {
    throw new Error(`Invalid URL: ${input}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http/https URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new Error('Refusing to fetch localhost/private network addresses.');
  }
  return parsed;
}

/** Extra SSRF protection: reject hostnames that resolve to private/link-local IPs. */
export async function assertPublicUrlResolved(input) {
  const parsed = assertPublicUrl(input);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return parsed;
  try {
    const rows = await dns.lookup(host, { all: true });
    for (const row of rows) {
      if (row?.address && isPrivateHost(row.address)) {
        throw new Error('Refusing to fetch a hostname that resolves to a private network address.');
      }
    }
  } catch (err) {
    if (/^Refusing to fetch/.test(String(err?.message || ''))) throw err;
    // DNS lookup failures are left for fetch to report; do not block on resolver errors.
  }
  return parsed;
}
