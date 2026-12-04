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

const rec = (trackName, duration, synced = true, artistName = 'Band') => ({ trackName, artistName, duration, syncedLyrics: synced ? '[00:01.00] x' : null });
assert.strictEqual(pickBest([rec('Other', 200), rec('Song', 203)], 'Song - Remastered 2011', 'Band', 201).trackName, 'Song', 'same title wins');
assert.strictEqual(pickBest([rec('Song', 200, false)], 'Song', 'Band', 200), null, 'untimed records are not picked');
assert.strictEqual(pickBest([rec('Song', 204), rec('Song', 201)], 'Song', 'Band', 200).duration, 201, 'closest length wins');
// Another version of the same song lends its timing; a stranger's does not.
assert.strictEqual(pickBest([rec('Song', 230)], 'Song', 'Band & Friend', 200).duration, 230, 'another version of the same song is used');
assert.strictEqual(pickBest([rec('Song', 230, true, 'Someone Else')], 'Song', 'Band', 200), null, 'a cover by someone else is not');
assert.strictEqual(pickBest([rec('Other', 230)], 'Song', 'Band', 200), null, 'nor a different song');
assert.strictEqual(pickBest([rec('Song', 260)], 'Song', 'Band', 200), null, 'nor a version laid out very differently');
assert.strictEqual(pickBest([rec('Song', 230), rec('Song', 202)], 'Song', 'Band', 200).duration, 202, 'this length still wins');
// A search also returns other songs; one as long as this one is still not it.
assert.strictEqual(pickBest([rec('Come On Up', 200, true, 'Someone Else')], 'Song', 'Band', 200), null, 'a different song of the same length is not picked');
assert.strictEqual(pickBest([rec('Song (2015 Mix)', 201)], 'Song', 'Band', 200).trackName, 'Song (2015 Mix)', 'a longer name by the same artist is');
assert.strictEqual(pickBest([rec('Song (2015 Mix)', 201, true, 'Someone Else')], 'Song', 'Band', 200), null, 'but not by someone else');
console.log('lyrics lookup checks passed');
