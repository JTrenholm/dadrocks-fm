import type { FeedTab, MemberId, RadioDrop } from '../types/radio';

function compareNewestFirst(a: RadioDrop, b: RadioDrop): number {
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

/**
 * Weighted shuffle without replacement.
 * Items with higher weight are proportionally more likely to be drawn earlier.
 */
export function weightedShuffle<T>(
  items: readonly T[],
  getWeight: (item: T) => number,
  randomFn: () => number = Math.random
): T[] {
  const pool = items.map((item) => ({
    item,
    weight: Math.max(0.0001, getWeight(item)),
  }));
  const result: T[] = [];

  while (pool.length > 0) {
    const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
    let target = randomFn() * totalWeight;
    let pickedIndex = pool.length - 1;

    for (let i = 0; i < pool.length; i += 1) {
      target -= pool[i].weight;
      if (target < 0) {
        pickedIndex = i;
        break;
      }
    }

    const [picked] = pool.splice(pickedIndex, 1);
    result.push(picked.item);
  }

  return result;
}

/**
 * Tag-Weighted Queue Function:
 * 1. Unheard drops tagged for current user (newest-first)
 * 2. Other unheard drops (newest-first)
 * 3. Weighted shuffle of remaining drops where drops tagged for current user get 3x weight
 */
export function buildTagWeightedQueue(
  drops: readonly RadioDrop[],
  currentMemberId: MemberId,
  heardDropIds: ReadonlySet<string>,
  randomFn: () => number = Math.random
): RadioDrop[] {
  const unheardTagged: RadioDrop[] = [];
  const unheardOther: RadioDrop[] = [];
  const remaining: RadioDrop[] = [];

  for (const drop of drops) {
    const isHeard = heardDropIds.has(drop.id);
    const isTaggedForUser = drop.taggedMemberIds.includes(currentMemberId);

    if (!isHeard && isTaggedForUser) {
      unheardTagged.push(drop);
    } else if (!isHeard) {
      unheardOther.push(drop);
    } else {
      remaining.push(drop);
    }
  }

  unheardTagged.sort(compareNewestFirst);
  unheardOther.sort(compareNewestFirst);

  const shuffledRemaining = weightedShuffle(
    remaining,
    (drop) => (drop.taggedMemberIds.includes(currentMemberId) ? 3 : 1),
    randomFn
  );

  return [...unheardTagged, ...unheardOther, ...shuffledRemaining];
}

export function filterDropsByTab(
  drops: readonly RadioDrop[],
  tab: FeedTab,
  currentMemberId: MemberId
): RadioDrop[] {
  let filtered: RadioDrop[];

  switch (tab) {
    case 'on_air':
      filtered = drops.filter((drop) => !drop.inVault);
      break;
    case 'picked_for_me':
      filtered = drops.filter((drop) => drop.taggedMemberIds.includes(currentMemberId));
      break;
    case 'vault':
      filtered = drops.filter((drop) => drop.inVault);
      break;
  }

  return filtered.sort(compareNewestFirst);
}

export function getUnheardStats(
  drops: readonly RadioDrop[],
  currentMemberId: MemberId,
  heardDropIds: ReadonlySet<string>
): { unheardTotal: number; unheardPickedForYou: number } {
  let unheardTotal = 0;
  let unheardPickedForYou = 0;

  for (const drop of drops) {
    if (!heardDropIds.has(drop.id)) {
      unheardTotal += 1;
      if (drop.taggedMemberIds.includes(currentMemberId)) {
        unheardPickedForYou += 1;
      }
    }
  }

  return { unheardTotal, unheardPickedForYou };
}

export function parsePinFromHash(hash: string): string | null {
  if (!hash) return null;
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(cleaned);
  const pin = params.get('pin');
  return pin ? pin.trim() : null;
}

export function formatRelativeTime(isoDate: string, nowMs: number = Date.now()): string {
  const diffMs = Math.max(0, nowMs - new Date(isoDate).getTime());
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days}d ago`;

  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}
