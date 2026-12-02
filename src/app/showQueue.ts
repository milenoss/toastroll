// The venue slideshow's queue rules, pure so they are unit tested
export type Item = { id: string; by: string | null; type: string; size: number; url: string; thumb: string | null };
export const isVideo = (i: Item) => i.type.startsWith('video/');
const JUMP = 3; // new items per guest per poll that go up next; the rest join the loop
const who = (i: Item) => (i.by || '').replace(/\s+/g, ' ').trim().toLowerCase();

// The first poll only seeds what's been seen; later, up to JUMP new items per guest jump the queue. Unhiding never counts as new.
export function arrivals(seen: Set<string>, items: Item[], first: boolean) {
  const fresh = first ? [] : items.filter(i => !seen.has(i.id));
  items.forEach(i => seen.add(i.id));
  const per = new Map<string, Item[]>();
  for (const i of [...fresh].reverse()) per.set(who(i), [...(per.get(who(i)) ?? []), i]); // oldest first within a guest
  const jump = [...per.values()].flatMap(list => list.slice(0, JUMP));
  const notices = [...per.entries()].map(([, list]) => `${list[0].by?.trim() || 'A guest'} just added ${list.length} ${list.length === 1 ? (isVideo(list[0]) ? 'video' : 'photo') : 'photos'}`);
  return { jump, notices };
}

