// Looks up time-synced lyrics on LRCLIB (https://lrclib.net), a free public
// lyrics database. Only the song's title, artist, album and length are sent.
const { net } = require('electron');

const API = 'https://lrclib.net/api';
// LRCLIB asks apps to name themselves; no personal details are included.
const HEADERS = { 'User-Agent': 'YTM Desktop (personal music player)' };
const cache = new Map();
// A version whose length differs by more than this is a different recording,
// so its timing would not fit the one playing.
const LENGTH_SLACK = 4;

const text = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// "Song (Official Video) [Explicit] ft. Someone - Remastered 2011" -> "Song"
function cleanTitle(title) {
  return String(title)
    .replace(/\s*[([][^)\]]*(official|video|audio|lyric|visualizer|remaster|live|hd|4k|mv|explicit|clean|mono|stereo|bonus)[^)\]]*[)\]]/gi, '')
    .replace(/\s*[([]\s*(feat|ft|with)\.?\s[^)\]]*[)\]]/gi, '')
    .replace(/\s+[-–—]\s+(\d{4}\s+)?(remaster(ed)?|single|radio|mono|stereo|bonus|edit|from)\b.*$/i, '')
    .replace(/\s+(feat|ft)\.?\s.*$/i, '')
    .trim();
}

// "Artist & Other, Third" -> "Artist"
const firstArtist = (artist) => artist.split(/\s*(?:,|&|\sx\s|\sand\s|feat\.?|ft\.?)\s*/i)[0].trim();

// Lower case, no accents or punctuation, for comparing titles.
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// "[01:02.34] words" -> [{ time: 62.34, text: 'words' }], sorted by time.
function parseLrc(lrc) {
  const lines = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{2}(?:[.:]\d{1,3})?)\]/g)];
    if (!stamps.length) continue;
    const words = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, min, sec] of stamps) {
      lines.push({ time: Number(min) * 60 + Number(sec.replace(':', '.')), text: words });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

// Of the records found, the timed one that best fits the song playing: the same
// (cleaned) title first, then the closest length. Null if none is close enough.
function pickBest(records, title, duration) {
  const want = norm(cleanTitle(title));
  const gap = (r) => (duration ? Math.abs((Number(r.duration) || 0) - duration) : 0);
  const score = (r) => (norm(cleanTitle(r.trackName || r.name || '')) === want ? 0 : 100) + gap(r);
  const usable = records.filter((r) => r && r.syncedLyrics && gap(r) <= LENGTH_SLACK);
  usable.sort((a, b) => score(a) - score(b));
  return usable[0] || null;
}

async function getJson(url) {
  const response = await net.fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(9000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`LRCLIB answered ${response.status}`);
  return response.json();
}

function toResult(record) {
  if (!record) return null;
  const synced = parseLrc(record.syncedLyrics);
  return {
    synced,
    plain: typeof record.plainLyrics === 'string' ? record.plainLyrics : '',
    instrumental: Boolean(record.instrumental),
  };
}

async function lookUp(query) {
  const title = text(query.title);
  const artist = text(query.artist);
  const album = text(query.album);
  const duration = Number.isFinite(query.duration) ? Math.round(query.duration) : 0;
  if (!title || !artist) return null;

  const key = `${title}\n${artist}\n${duration}`.toLowerCase();
  if (cache.has(key)) return cache.get(key);

  // 1. Exact match: title, artist, album and length.
  let exact = null;
  if (duration) {
    const params = new URLSearchParams({ track_name: title, artist_name: artist, duration: String(duration) });
    if (album) params.set('album_name', album);
    exact = await getJson(`${API}/get?${params}`);
  }

  let found = exact && (exact.syncedLyrics || exact.instrumental) ? exact : null;
  if (!found) {
    // 2. YouTube Music often writes the name differently ("- Remastered 2011",
    //    "feat." in the title, several artists), so ask a few ways at once.
    const short = cleanTitle(title) || title;
    const main = firstArtist(artist) || artist;
    const asks = [
      getJson(`${API}/search?${new URLSearchParams({ track_name: short, artist_name: main })}`),
      getJson(`${API}/search?${new URLSearchParams({ q: `${short} ${main}` })}`),
    ];
    if (duration && (short !== title || main !== artist)) {
      asks.push(getJson(`${API}/get?${new URLSearchParams({ track_name: short, artist_name: main, duration: String(duration) })}`));
    }
    const answers = await Promise.allSettled(asks);
    if (!exact && answers.every((a) => a.status === 'rejected')) throw answers[0].reason;
    const records = answers.flatMap((a) => (a.status === 'fulfilled' && a.value ? [].concat(a.value) : []));
    found = pickBest(records, title, duration);
    // Untimed words are still better than nothing, from a version of the right length.
    if (!found) found = exact || records.find((r) => r && r.plainLyrics && (!duration || Math.abs((r.duration || 0) - duration) <= LENGTH_SLACK)) || null;
  }

  const result = toResult(found) || { synced: [], plain: '', instrumental: false };
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  cache.set(key, result);
  return result;
}

module.exports = { lookUp, parseLrc, cleanTitle, pickBest };
