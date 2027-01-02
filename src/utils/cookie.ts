import * as R from 'ramda';

export function parseCookie(cookieString: string): Record<string, string> {
  return R.pipe(
    R.split(';'),
    R.map(R.pipe(R.trim, R.split('='))),
    // @ts-ignore
    R.fromPairs,
  )(cookieString) as Record<string, string>;
}

export function stringifyCookie(cookie: Record<string, string>): string {
  return R.pipe(R.toPairs, R.map(R.join('=')), R.join(';'))(cookie);
}

export function parseOwnerIdFromCookie(cookieString: string): string | null {
  const twid = parseCookie(cookieString)['twid'];
  if (!twid) return null;
  try {
    const id = decodeURIComponent(twid).replace(/^u=/, '').trim();
    return id || null;
  } catch {
    return null;
  }
}

/** 稳定的账号标识：优先用 Cookie 中的 twid，缺失时用 auth_token 生成离线 ID */
export function deriveLocalAccountId(cookieString: string): string {
  const twid = parseOwnerIdFromCookie(cookieString);
  if (twid) return twid;

  const authToken = parseCookie(cookieString)['auth_token'] || cookieString;
  let hash = 0x811c9dc5;
  for (let i = 0; i < authToken.length; i++) {
    hash ^= authToken.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `local-${(hash >>> 0).toString(16)}`;
}
