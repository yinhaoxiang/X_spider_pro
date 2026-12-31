import dayjs from 'dayjs';
import { DownloadFilter } from '../interfaces/DownloadFilter';
import MediaType from '../enums/MediaType';

export interface SerializedDownloadFilter {
  dateRange?: [string, string];
  mediaTypes?: MediaType[];
  source: 'medias' | 'tweets';
}

export const DEFAULT_DOWNLOAD_FILTER: DownloadFilter = {
  mediaTypes: [MediaType.Photo, MediaType.Video, MediaType.Gif],
  source: 'medias',
};

export function serializeDownloadFilter(
  filter?: DownloadFilter,
): SerializedDownloadFilter | undefined {
  if (!filter) return undefined;
  return {
    dateRange: filter.dateRange
      ? [filter.dateRange[0].toISOString(), filter.dateRange[1].toISOString()]
      : undefined,
    mediaTypes: filter.mediaTypes,
    source: filter.source,
  };
}

export function deserializeDownloadFilter(
  serialized?: SerializedDownloadFilter,
): DownloadFilter | undefined {
  if (!serialized) return undefined;
  return {
    dateRange: serialized.dateRange
      ? [dayjs(serialized.dateRange[0]), dayjs(serialized.dateRange[1])]
      : undefined,
    mediaTypes: serialized.mediaTypes,
    source: serialized.source,
  };
}

export function resolveDownloadFilter(
  override?: SerializedDownloadFilter,
  fallback: DownloadFilter = DEFAULT_DOWNLOAD_FILTER,
): DownloadFilter {
  return deserializeDownloadFilter(override) ?? fallback;
}

export function describeDownloadFilter(filter: DownloadFilter): string {
  const typeNames: Record<MediaType, string> = {
    [MediaType.Photo]: '照片',
    [MediaType.Video]: '视频',
    [MediaType.Gif]: 'GIF',
  };
  const types = filter.mediaTypes?.length
    ? filter.mediaTypes.map((t) => typeNames[t]).join('/')
    : '未选类型';
  const source = filter.source === 'medias' ? '媒体' : '帖子';
  const range = filter.dateRange
    ? `${filter.dateRange[0].format('YYYY-MM-DD')} ~ ${filter.dateRange[1].format('YYYY-MM-DD')}`
    : '全部时间';
  return `${source} · ${types} · ${range}`;
}
