// Quick checks of the lyrics lookup's name clean-up and version picking (no
// network, no app). Run with:  node test/lyrics-lookup.js
const assert = require('assert');
const { cleanTitle, pickBest } = require('../src/lyrics');

const titles = [
  ['Song (Official Video) [4K]', 'Song'],
  ['Song - Remastered 2011', 'Song'],
  ['Song - 2011 Remaster', 'Song'],
  ['Song - Single Version', 'Song'],
  ['Song (feat. Someone)', 'Song'],
  ['Song ft. Someone', 'Song'],
  ['Song [Explicit]', 'Song'],
  ['Love Story (Taylor\'s Version)', 'Love Story (Taylor\'s Version)'], // part of the name: kept
  ['Re-Do', 'Re-Do'],
  ['Mr. Blue - From "Film"', 'Mr. Blue'],
];
for (const [input, want] of titles) assert.strictEqual(cleanTitle(input), want, input);

const rec = (trackName, duration, synced = true) => ({ trackName, duration, syncedLyrics: synced ? '[00:01.00] x' : null });
assert.strictEqual(pickBest([rec('Other', 200), rec('Song', 203)], 'Song - Remastered 2011', 201).trackName, 'Song', 'same title wins');
assert.strictEqual(pickBest([rec('Song', 230)], 'Song', 200), null, 'a different length is a different recording');
assert.strictEqual(pickBest([rec('Song', 200, false)], 'Song', 200), null, 'untimed records are not picked');
assert.strictEqual(pickBest([rec('Song', 204), rec('Song', 201)], 'Song', 200).duration, 201, 'closest length wins');
console.log('lyrics lookup checks passed');
