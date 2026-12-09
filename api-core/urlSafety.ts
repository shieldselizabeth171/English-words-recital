function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((p) => /^\d+$/.test(p))) {
    return false;
  }
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;

  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.arpa')
  ) {
    return true;
  }

  if (isPrivateIpv4(lower)) return true;

  // Block numeric IP encodings like 0x7f000001 or decimal 2130706433
  if (/^\d+$/.test(lower) || /^0x[0-9a-f]+$/i.test(lower)) {
    return true;
  }

  // IPv6 loopback, unique local (fc/fd), link-local (fe80), IPv4-mapped (::ffff:)
  if (lower.includes(':')) {
    if (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80:') ||
      lower.startsWith('::ffff:')
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Validate that a user-supplied URL is a safe public http(s) endpoint and block SSRF targets.
 */
export function assertSafePublicUrl(rawUrl: string): URL {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('请输入有效长度的英文网页 URL。');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL 格式无效，请输入完整网址（例如 https://...）。');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http:// 或 https:// 公网网页链接。');
  }

  if (parsed.username || parsed.password) {
    throw new Error('不支持包含账号密码凭据的链接。');
  }

  if (isPrivateHostname(parsed.hostname)) {
    throw new Error('处于安全策略限制，禁止访问内网或本机保留地址。');
  }

  return parsed;
}
