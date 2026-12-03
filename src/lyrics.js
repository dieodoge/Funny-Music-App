// Looks up time-synced lyrics on LRCLIB (https://lrclib.net), a free public
// lyrics database. Only the song's title, artist, album and length are sent.
const { net } = require('electron');

const API = 'https://lrclib.net/api';
// LRCLIB asks apps to name themselves; no personal details are included.
const HEADERS = { 'User-Agent': 'YTM Desktop (personal music player)' };
const cache = new Map();
// A record within this many seconds of the song's length is this recording.
const LENGTH_SLACK = 4;
// Another version of the same song (same name and artist) up to this much
// longer or shorter still has the right timing, used as it is: measured on 575
// pairs of versions on LRCLIB, their lines start within about a second of each
// other (they mostly differ in how long the ending runs). Stretching to fit
// was far worse.
const OTHER_VERSION = 0.25;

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

const lengthGap = (r, duration) => (duration ? Math.abs((Number(r.duration) || 0) - duration) : 0);
const nameOf = (r) => norm(cleanTitle(r.trackName || r.name || ''));
const byArtist = (r, artist) => norm(r.artistName).includes(norm(firstArtist(artist)));
// The same song: the same (cleaned) name, by the main artist.
const sameSong = (r, title, artist) => nameOf(r) === norm(cleanTitle(title)) && byArtist(r, artist);
// This recording, going by name (its length is checked separately): the same
// name, or one inside the other ("Song" / "Song (2015 Mix)") by the same artist.
// A search also returns other songs, one of which may happen to be as long.
function thisSong(r, title, artist) {
  const a = nameOf(r);
  const b = norm(cleanTitle(title));
  return a === b || (Boolean(a && b) && (a.includes(b) || b.includes(a)) && byArtist(r, artist));
}
// A record that fits the song playing: this recording's length, or another
// version of the same song (see OTHER_VERSION).
const fits = (r, title, artist, duration) =>
  (thisSong(r, title, artist) && lengthGap(r, duration) <= LENGTH_SLACK) || (sameSong(r, title, artist) && lengthGap(r, duration) <= duration * OTHER_VERSION);

// Of the records found, the timed one that best fits the song playing: the same
// (cleaned) title first, then the closest length. Null if none fits.
function pickBest(records, title, artist, duration) {
  const score = (r) => (nameOf(r) === norm(cleanTitle(title)) ? 0 : 100) + lengthGap(r, duration);
  const usable = records.filter((r) => r && r.syncedLyrics && fits(r, title, artist, duration));
  usable.sort((a, b) => score(a) - score(b));
  return usable[0] || null;
}

async function getJson(url) {
  const response = await net.fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(9000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`LRCLIB answered ${response.status}`);
  return response.json();
}

function toResult(record, duration) {
  if (!record) return null;
  const synced = parseLrc(record.syncedLyrics);
  return {
    synced,
    // Timed for another version of the song (see OTHER_VERSION), so possibly a little off.
    otherVersion: synced.length > 0 && lengthGap(record, duration) > LENGTH_SLACK,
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
    found = pickBest(records, title, artist, duration);
    // Untimed words are still better than nothing: from this length, or any version of the same song.
    if (!found) found = exact || records.find((r) => r && r.plainLyrics && (fits(r, title, artist, duration) || sameSong(r, title, artist))) || null;
  }

  let result = toResult(found, duration);
  // An uploaded video named "Artist - Song (Official Video)": look up that song instead.
  const dash = !found && (cleanTitle(title) || title).match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dash) result = await lookUp({ title: dash[2], artist: dash[1], duration });
  result = result || { synced: [], plain: '', instrumental: false };
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  cache.set(key, result);
  return result;
}

module.exports = { lookUp, parseLrc, cleanTitle, pickBest };
