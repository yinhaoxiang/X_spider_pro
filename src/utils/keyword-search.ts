import { match } from 'pinyin-pro';

const LATIN_ONLY = /^[a-z ]+$/;

export function normalizeKeyword(keyword: string): string {
  return keyword.trim().replace(/^@/, '').toLowerCase();
}

/** 原文命中优先；纯字母关键词未命中原文时，再用拼音匹配昵称 */
export function matchesKeyword(
  textFields: (string | undefined)[],
  nickname: string | undefined,
  normalizedKeyword: string,
): boolean {
  if (!normalizedKeyword) return true;
  if (
    textFields.some((field) => field?.toLowerCase().includes(normalizedKeyword))
  ) {
    return true;
  }
  if (!nickname || !LATIN_ONLY.test(normalizedKeyword)) return false;
  return match(nickname, normalizedKeyword) !== null;
}
