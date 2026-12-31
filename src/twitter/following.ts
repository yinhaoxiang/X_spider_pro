import { request } from '../ipc/network';
import { FollowingUser } from '../interfaces/FollowingUser';
import { useAppStateStore } from '../stores/app-state';
import { parseCookie } from '../utils/cookie';
import { getAccountInfo, getCommonHeaders, getUser } from './api';

const HOST = 'x.com';

// 已知历史 queryId，作为种子；过期时会自动从 x.com 静态资源发现
const SEED_QUERY_IDS = ['T5wihsMTYHncY7BB4YxHSg', 'g5P4cbXR4ta4oCeE7y2vLQ'];

// 单次用户操作内缓存 queryId 发现结果，避免过期时逐页重复探测
let queryIdUnavailable = false;
let discoveryAttempted = false;
let lastDiscoveredQueryId: string | undefined;

export function resetFollowingQueryIdState() {
  queryIdUnavailable = false;
  discoveryAttempted = false;
  lastDiscoveredQueryId = undefined;
}

const FOLLOWING_FEATURES = {
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  tweetypie_unmention_optimization_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  rweb_video_timestamps_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_enhance_cards_enabled: false,
};

export type FollowingErrorKind =
  | 'rate-limit'
  | 'auth'
  | 'query-not-found'
  | 'network';

export class FollowingApiError extends Error {
  constructor(
    message: string,
    public kind: FollowingErrorKind,
    public rateLimitReset?: number,
  ) {
    super(message);
    this.name = 'FollowingApiError';
  }
}

export interface FollowingPage {
  users: FollowingUser[];
  cursor: string | null;
  rateLimitRemaining?: number;
}

function getHeaderNumber(
  headers: Record<string, string[]>,
  name: string,
): number | undefined {
  const entry = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === name.toLowerCase(),
  );
  const raw = entry?.[1]?.[0];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function isQueryNotFound(body: any): boolean {
  const errors = body?.errors;
  if (!Array.isArray(errors)) return false;
  return errors.some((err: any) =>
    /query not found|could not find query|unknown query/i.test(
      String(err?.message ?? ''),
    ),
  );
}

function parseUserResult(result: any): FollowingUser | null {
  if (!result || typeof result !== 'object') return null;
  const legacy = result.legacy ?? {};
  const core = result.core ?? {};
  const id = String(result.rest_id ?? legacy.id_str ?? '').trim();
  const screenName = String(
    legacy.screen_name ?? core.screen_name ?? '',
  ).trim();
  if (!id || !screenName) return null;

  return {
    id,
    screenName,
    name: String(legacy.name ?? core.name ?? screenName),
    description: legacy.description ?? core.description,
    avatar: legacy.profile_image_url_https ?? result.avatar?.image_url,
  };
}

function parseFollowingPage(body: any): {
  users: FollowingUser[];
  cursor: string | null;
} {
  const instructions =
    body?.data?.user?.result?.timeline?.timeline?.instructions ??
    body?.data?.user?.result?.timeline_v2?.timeline?.instructions;
  if (!Array.isArray(instructions)) {
    return { users: [], cursor: null };
  }

  const addEntries = instructions.find(
    (item: any) => item?.type === 'TimelineAddEntries',
  );
  const entries = Array.isArray(addEntries?.entries) ? addEntries.entries : [];

  const users: FollowingUser[] = [];
  let cursor: string | null = null;

  for (const entry of entries) {
    const entryId = String(entry?.entryId ?? '');
    if (entryId.startsWith('promoted')) continue;

    if (entry?.content?.cursorType === 'Bottom') {
      const value = entry?.content?.value;
      if (typeof value === 'string' && !value.startsWith('0|')) {
        cursor = value;
      }
      continue;
    }

    if (!entryId.startsWith('user-')) continue;
    const result = entry?.content?.itemContent?.user_results?.result;
    const user = parseUserResult(result);
    if (user) users.push(user);
  }

  return { users, cursor };
}

function extractQueryIdNearFollowing(source: string): string | null {
  const normalized = source.replace(/\\"/g, '"');
  const operationPattern = /operationName\s*:\s*["']Following["']/g;
  let match: RegExpExecArray | null;
  while ((match = operationPattern.exec(normalized)) !== null) {
    const start = Math.max(0, match.index - 300);
    const end = Math.min(normalized.length, match.index + 300);
    const nearby = normalized.slice(start, end);
    const queryIdMatch = nearby.match(/queryId\s*:\s*["']([^"']+)["']/);
    if (queryIdMatch) return queryIdMatch[1];
  }
  return null;
}

/** 从 x.com HTML 与其主 JS 包中发现当前有效的 Following queryId */
export async function discoverFollowingQueryId(): Promise<string | undefined> {
  try {
    const htmlRes = await request({
      method: 'GET',
      url: `https://${HOST}`,
      responseType: 'text',
      headers: getCommonHeaders(false),
    });
    if (htmlRes.status >= 400) return undefined;
    const html = String(htmlRes.body ?? '');

    const inlineQueryId = extractQueryIdNearFollowing(html);
    if (inlineQueryId) return inlineQueryId;

    const scriptUrls = Array.from(
      html.matchAll(/(?:https?:)?\/\/[^\s"'<>]+\/main\.[A-Za-z0-9_.-]+\.js/g),
    ).map((m) => m[0].replace(/^\/\//, 'https://'));
    const uniqueUrls = Array.from(new Set(scriptUrls)).slice(0, 2);

    for (const scriptUrl of uniqueUrls) {
      const scriptRes = await request({
        method: 'GET',
        url: scriptUrl,
        responseType: 'text',
        headers: getCommonHeaders(false),
      });
      if (scriptRes.status >= 400) continue;
      const found = extractQueryIdNearFollowing(String(scriptRes.body ?? ''));
      if (found) return found;
    }
  } catch (err) {
    log.warn('Discover Following queryId failed', err);
  }
  return undefined;
}

/** 优先从 Cookie 中的 twid 取当前登录账号 ID，缺失时再查账号信息 */
export async function getFollowingOwnerId(): Promise<string> {
  const cookieString = useAppStateStore.getState().cookieString;
  if (!cookieString) {
    throw new FollowingApiError('请先设置 Cookie', 'auth');
  }
  const twid = parseCookie(cookieString)['twid'];
  if (twid) {
    try {
      const id = decodeURIComponent(twid).replace(/^u=/, '').trim();
      if (id) return id;
    } catch {
      // twid 编码异常时回退到账号信息查询
    }
  }
  const accountInfo = await getAccountInfo(cookieString);
  const user = await getUser(accountInfo.screenName);
  if (!user?.id) {
    throw new FollowingApiError('无法获取当前登录账号 ID', 'auth');
  }
  return user.id;
}

async function fetchFollowingWithCandidate(
  queryId: string,
  ownerId: string,
  cursor?: string,
  count = 50,
): Promise<{ status: number; body: any; headers: Record<string, string[]> }> {
  const res = await request({
    method: 'GET',
    url: `https://${HOST}/i/api/graphql/${queryId}/Following`,
    responseType: 'json',
    query: {
      features: JSON.stringify(FOLLOWING_FEATURES),
      variables: JSON.stringify({
        userId: ownerId,
        count,
        cursor,
        includePromotedContent: false,
        withGrokTranslatedBio: false,
      }),
    },
    headers: getCommonHeaders(),
  });
  return {
    status: res.status,
    body: res.body,
    headers: res.headers ?? {},
  };
}

function throwForStatus(
  status: number,
  headers: Record<string, string[]>,
): void {
  if (status === 429) {
    throw new FollowingApiError(
      '触发 X 阅读限流，请等待限流窗口结束后再试',
      'rate-limit',
      getHeaderNumber(headers, 'x-rate-limit-reset'),
    );
  }
  if (status === 401 || status === 403) {
    throw new FollowingApiError('登录态失效，请检查 Cookie', 'auth');
  }
  if (status >= 400 && status !== 404) {
    throw new FollowingApiError(`请求失败：status=${status}`, 'network');
  }
}

export async function getFollowing(params: {
  ownerId: string;
  queryId?: string;
  cursor?: string;
  count?: number;
}): Promise<FollowingPage & { queryId: string }> {
  const { ownerId, cursor, count = 50 } = params;
  if (queryIdUnavailable) {
    throw new FollowingApiError(
      'Following 接口 queryId 已失效，暂无法读取关注列表',
      'query-not-found',
    );
  }

  const primary = params.queryId || lastDiscoveredQueryId || SEED_QUERY_IDS[0];
  const first = await fetchFollowingWithCandidate(
    primary,
    ownerId,
    cursor,
    count,
  );
  throwForStatus(first.status, first.headers);

  if (first.status !== 404 && !isQueryNotFound(first.body)) {
    return {
      ...parseFollowingPage(first.body),
      queryId: primary,
      rateLimitRemaining: getHeaderNumber(
        first.headers,
        'x-rate-limit-remaining',
      ),
    };
  }

  // queryId 失效时只做一次发现，最多再试 2 个候选；失败则停止整批，避免逐页放大请求
  if (!discoveryAttempted) {
    discoveryAttempted = true;
    lastDiscoveredQueryId = await discoverFollowingQueryId();
  }
  const fallbackCandidates = Array.from(
    new Set(
      [lastDiscoveredQueryId, ...SEED_QUERY_IDS].filter(
        (id): id is string => !!id,
      ),
    ),
  )
    .filter((id) => id !== primary)
    .slice(0, 2);

  for (const candidate of fallbackCandidates) {
    const retry = await fetchFollowingWithCandidate(
      candidate,
      ownerId,
      cursor,
      count,
    );
    throwForStatus(retry.status, retry.headers);
    if (retry.status !== 404 && !isQueryNotFound(retry.body)) {
      return {
        ...parseFollowingPage(retry.body),
        queryId: candidate,
        rateLimitRemaining: getHeaderNumber(
          retry.headers,
          'x-rate-limit-remaining',
        ),
      };
    }
  }

  queryIdUnavailable = true;
  throw new FollowingApiError(
    'Following 接口 queryId 已失效，暂无法读取关注列表',
    'query-not-found',
  );
}
