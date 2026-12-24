import { getMemberById } from '../data/roster';
import type { FamilyMember, MusicAppId, RadioDrop } from '../types/radio';
import { buildUniversalSongLink } from './links';

export function buildYouTubePlaylistUrl(drops: readonly RadioDrop[]): string | null {
  const ids = Array.from(
    new Set(
      drops
        .filter((d) => !d.isOriginal && Boolean(d.youtubeVideoId))
        .map((d) => d.youtubeVideoId!.trim())
        .filter(Boolean)
    )
  ).slice(0, 50);

  if (ids.length === 0) return null;
  return `https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`;
}

export function buildPlainTextTracklist(
  drops: readonly RadioDrop[],
  members: readonly FamilyMember[],
  label: string
): string {
  const lines = drops
    .filter((d) => !d.isOriginal)
    .map((d, idx) => {
      const dj = getMemberById(members, d.djMemberId)?.name ?? 'Family';
      return `${idx + 1}. ${d.title} - ${d.artist} (DJ ${dj})`;
    });
  return `DadRocks.FM — ${label}\n${lines.join('\n')}`;
}

function escapeCsvCell(value: string): string {
  const str = value ?? '';
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvTracklist(
  drops: readonly RadioDrop[],
  members: readonly FamilyMember[],
  musicAppId: MusicAppId
): string {
  const header = 'Title,Artist,DJ,Vaulted,Link';
  const rows = drops
    .filter((d) => !d.isOriginal)
    .map((d) => {
      const dj = getMemberById(members, d.djMemberId)?.name ?? 'Family';
      const link = buildUniversalSongLink(d, musicAppId);
      return [
        escapeCsvCell(d.title),
        escapeCsvCell(d.artist),
        escapeCsvCell(dj),
        d.inVault ? 'Yes' : 'No',
        escapeCsvCell(link),
      ].join(',');
    });
  return [header, ...rows].join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}