import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUniversalSongLink, getInlineEmbed } from './links';
import {
  buildTagWeightedQueue,
  filterDropsByTab,
  formatRelativeTime,
  getUnheardStats,
  parsePinFromHash,
} from './queue';
import {
  detectSupportedRecorderMimeType,
  formatCountdown,
  getActiveComposerPrompt,
  getRecordingMaxSeconds,
  ON_AIR_PROMPTS,
} from './recorder';
import {
  canPlayTrackPreview,
  resolveInitialPhaseForDrop,
  resolveOnEndedTransition,
} from './playerState';
import {
  buildAudioStoragePath,
  canLockInVault,
  collectDropStoragePaths,
  computeDaysLeft,
  getAudioFileExtension,
  mapDbDropToRadioDrop,
  mapDbMemberToFamilyMember,
  mapDbStationSettings,
  mergeHeardDropIds,
} from './supabaseMappers';
import { buildFamilySharePayload } from './share';
import { filterMockCatalog, parsePastedMusicLink } from '../data/mockCatalog';
import { computeMemberInitials, getDefaultMusicAppForMember } from '../data/roster';
import type { RadioDrop } from '../types/radio';

const sampleDrop: RadioDrop = {
  id: 'd1',
  title: 'Hear You Me',
  artist: 'Jimmy Eat World',
  genre: 'Emo',
  djMemberId: 'dad',
  djIntroNote: 'Late night drive',
  createdAt: '2026-12-23T18:00:00.000Z',
  daysLeft: 2,
  inVault: false,
  taggedMemberIds: ['jaimason'],
  introDurationSec: 5,
  previewDurationSec: 30,
  introAudioPath: 'drops/170000_dad.m4a',
  voiceIntroUrl: 'https://example.supabase.co/storage/v1/object/public/audio/drops/170000_dad.m4a',
  previewUrl: 'https://example.supabase.co/preview.mp3',
  sourceUrl: 'https://open.spotify.com/track/source-exact',
  amazonUrl: 'https://music.amazon.com/albums/B000W15K5K',
  appleUrl: 'https://music.apple.com/us/album/hear-you-me/1450030107?i=1450030118',
  spotifyUrl: 'https://open.spotify.com/track/other-id',
  youtubeVideoId: '9pQo9OQlIB8',
  replies: [
    {
      id: 'r1',
      dropId: 'd1',
      memberId: 'rakaya',
      createdAt: '2026-12-23T19:00:00.000Z',
      reaction: 'Hit me hard',
      audioPath: null,
      audioUrl: null,
    },
    {
      id: 'r2',
      dropId: 'd1',
      memberId: 'jaimason',
      createdAt: '2026-12-23T19:05:00.000Z',
      reaction: null,
      audioPath: 'replies/170001_jaimason.webm',
      audioUrl: 'https://example.supabase.co/storage/v1/object/public/audio/replies/170001_jaimason.webm',
      durationSec: 11,
    },
  ],
};

test('Universal App Link Builder returns sourceUrl when domain matches user app', () => {
  assert.equal(
    buildUniversalSongLink(sampleDrop, 'spotify'),
    'https://open.spotify.com/track/source-exact'
  );
  assert.equal(
    buildUniversalSongLink(
      { ...sampleDrop, sourceUrl: 'https://www.youtube.com/watch?v=abc123' },
      'youtube_music'
    ),
    'https://music.youtube.com/search?q=Jimmy%20Eat%20World%20Hear%20You%20Me'
  );
  assert.equal(
    buildUniversalSongLink(
      { ...sampleDrop, sourceUrl: 'https://music.youtube.com/watch?v=abc123' },
      'youtube_music'
    ),
    'https://music.youtube.com/watch?v=abc123'
  );
});

test('Universal App Link Builder uses direct app URLs when present and falls back to search URLs', () => {
  assert.equal(
    buildUniversalSongLink(sampleDrop, 'amazon'),
    'https://music.amazon.com/albums/B000W15K5K'
  );
  assert.equal(
    buildUniversalSongLink(sampleDrop, 'apple'),
    'https://music.apple.com/us/album/hear-you-me/1450030107?i=1450030118'
  );
  assert.equal(
    buildUniversalSongLink(sampleDrop, 'youtube'),
    'https://www.youtube.com/watch?v=9pQo9OQlIB8'
  );
  assert.equal(
    buildUniversalSongLink(sampleDrop, 'tidal'),
    'https://listen.tidal.com/search?q=Jimmy%20Eat%20World%20Hear%20You%20Me'
  );
});

test('Inline embed resolver returns Apple Music embed for Apple Music users and YouTube fallback otherwise', () => {
  const appleEmbed = getInlineEmbed(sampleDrop, 'apple');
  assert.equal(appleEmbed?.kind, 'apple');
  assert.equal(
    appleEmbed?.src,
    'https://embed.music.apple.com/us/album/hear-you-me/1450030107?i=1450030118'
  );

  const spotifyFallback = getInlineEmbed(sampleDrop, 'spotify');
  assert.equal(spotifyFallback?.kind, 'youtube');
  assert.equal(spotifyFallback?.src, 'https://www.youtube.com/embed/9pQo9OQlIB8?rel=0');
});

test('Tag-weighted queue prioritizes unheard tagged, then unheard untagged newest-first, then 3x weighted heard', () => {
  const mk = (id: string, createdAt: string, tagged: boolean): RadioDrop => ({
    ...sampleDrop,
    id,
    createdAt,
    taggedMemberIds: tagged ? ['rakaya'] : ['dad'],
  });

  const drops: RadioDrop[] = [
    mk('u-other-old', '2026-12-20T10:00:00.000Z', false),
    mk('u-tag-old', '2026-12-21T10:00:00.000Z', true),
    mk('u-tag-new', '2026-12-23T10:00:00.000Z', true),
    mk('u-other-new', '2026-12-22T10:00:00.000Z', false),
    mk('h-other', '2026-12-19T10:00:00.000Z', false),
    mk('h-tag', '2026-12-18T10:00:00.000Z', true),
  ];

  const heard = new Set(['h-other', 'h-tag']);
  const queue = buildTagWeightedQueue(drops, 'rakaya', heard, () => 0.5);
  assert.deepEqual(
    queue.map((d) => d.id),
    ['u-tag-new', 'u-tag-old', 'u-other-new', 'u-other-old', 'h-tag', 'h-other']
  );
});

test('MediaRecorder codec detection follows exact iPhone + Android priority order', () => {
  const checked: string[] = [];
  assert.equal(
    detectSupportedRecorderMimeType((mime) => {
      checked.push(mime);
      return true;
    }),
    'audio/mp4'
  );
  assert.deepEqual(checked, ['audio/mp4']);

  assert.equal(
    detectSupportedRecorderMimeType((mime) => mime === 'audio/webm;codecs=opus'),
    'audio/webm;codecs=opus'
  );
  assert.equal(
    detectSupportedRecorderMimeType((mime) => mime === 'audio/webm'),
    'audio/webm'
  );
  assert.equal(detectSupportedRecorderMimeType(() => false), '');
});

test('Supabase mappers, storage paths, vault 25-track cap, self-delete path collection, and Safari wipe merge', () => {
  assert.equal(getAudioFileExtension('audio/mp4'), 'm4a');
  assert.equal(getAudioFileExtension('audio/webm;codecs=opus'), 'webm');
  assert.equal(getAudioFileExtension('audio/webm'), 'webm');

  assert.equal(
    buildAudioStoragePath('drops', 'dad', 'audio/mp4', 1700000000),
    'drops/1700000000_dad.m4a'
  );
  assert.equal(
    buildAudioStoragePath('replies', 'rakaya', 'audio/webm;codecs=opus', 1700000123),
    'replies/1700000123_rakaya.webm'
  );

  assert.deepEqual(collectDropStoragePaths(sampleDrop), [
    'drops/170000_dad.m4a',
    'replies/170001_jaimason.webm',
  ]);

  // Vault cap: 25 max
  const twentyFourVaulted = Array.from({ length: 24 }, (_, idx) => ({
    ...sampleDrop,
    id: `v-${idx}`,
    inVault: true,
  }));
  assert.equal(canLockInVault(twentyFourVaulted).allowed, true);
  assert.equal(canLockInVault([...twentyFourVaulted, { ...sampleDrop, id: 'v-25', inVault: true }]).allowed, false);

  // Member & station settings mappers
  const dad = mapDbMemberToFamilyMember({
    id: 'dad',
    name: 'Dad',
    sort_order: 1,
    music_app: 'amazon',
    heard_drop_ids: ['d1'],
  });
  assert.equal(dad.isHost, true);
  assert.equal(dad.musicApp, 'amazon');
  assert.equal(computeMemberInitials('Dad'), 'DD');
  assert.equal(getDefaultMusicAppForMember('dad'), 'amazon');
  assert.equal(getDefaultMusicAppForMember('rakaya'), 'apple');

  const req = mapDbStationSettings({ id: 1, request_prompt: 'Sunset drive out of Meridian' });
  assert.equal(req?.text, 'Sunset drive out of Meridian');
  assert.equal(mapDbStationSettings({ id: 1, request_prompt: '' }), null);

  // Drop row mapping + daysLeft calculation
  const now = Date.parse('2026-12-23T20:00:00.000Z');
  const mapped = mapDbDropToRadioDrop(
    {
      id: 'db-1',
      member_id: 'dad',
      title: 'Porch Song',
      artist: 'Dad',
      note: 'Late take',
      original_tag: 'Guitar',
      is_original: true,
      is_vaulted: false,
      expires_at: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(),
      tagged_members: ['rakaya'],
      replies: [
        { id: 'r1', drop_id: 'db-1', member_id: 'rakaya', reaction: 'That vocal' },
      ],
    },
    now
  );
  assert.equal(mapped.daysLeft, 2);
  assert.equal(mapped.originalTag, 'Guitar');
  assert.equal(mapped.replies[0].reaction, 'That vocal');
  assert.equal(computeDaysLeft(null, true, now), undefined);

  // Safari wipe merge preserves both remote and local heard IDs without duplicates
  assert.deepEqual(mergeHeardDropIds(['d1', 'd2'], ['d2', 'd3']), ['d1', 'd2', 'd3']);
});

test('Family Chat share payload includes fun one-liner and direct #pin unlock URL', () => {
  const payload = buildFamilySharePayload({
    drop: sampleDrop,
    djName: 'Dad',
    pin: '1976',
    origin: 'https://dadrocks.fm',
    pathname: '/',
  });
  assert.equal(payload.url, 'https://dadrocks.fm/#pin=1976');
  assert.ok(payload.text.includes('Dad'));
  assert.ok(payload.text.includes('Hear You Me'));
  assert.ok(payload.text.includes('Jimmy Eat World'));
});

test('Sequential playback, prompts, tabs, PIN hash, and mock catalog helpers', () => {
  assert.equal(parsePinFromHash('#pin=1976'), '1976');
  assert.equal(getRecordingMaxSeconds('share_song'), 45);
  assert.equal(getRecordingMaxSeconds('own_take'), 180);
  assert.equal(formatCountdown(15), '0:15');
  assert.equal(getActiveComposerPrompt(null, 0).text, ON_AIR_PROMPTS[0]);

  assert.equal(canPlayTrackPreview(sampleDrop, 'full_radio'), true);
  assert.equal(resolveInitialPhaseForDrop(sampleDrop, 'full_radio'), 'intro');
  assert.deepEqual(
    resolveOnEndedTransition({
      drop: sampleDrop,
      phase: 'intro',
      playbackMode: 'full_radio',
      playContext: 'queue',
      queueIndex: 0,
      queueLength: 2,
    }),
    { action: 'play_preview_after_pause', delayMs: 500 }
  );

  assert.equal(filterDropsByTab([sampleDrop], 'on_air', 'jaimason').length, 1);
  assert.equal(getUnheardStats([sampleDrop], 'jaimason', new Set()).unheardPickedForYou, 1);
  assert.equal(formatRelativeTime('2026-12-23T17:00:00.000Z', Date.parse('2026-12-23T20:00:00.000Z')), '3h ago');
  assert.equal(filterMockCatalog('Lord Huron').length, 1);
  assert.equal(parsePastedMusicLink('https://youtu.be/abc12345')?.youtubeVideoId, 'abc12345');
});
