// Starts something to play for the tests. Prefers a song ("plays") row from
// the home page; if there is none, opens a known album and plays a track there
// (signed out, YouTube may play the music-video version of it). With a `search`,
// plays the first song that finds instead.
const { sleep, until, skipAdvert } = require('./helpers');

module.exports = async function playSong(ytm, search) {
  if (search) {
    await ytm.evaluate((q) => { location.href = `https://music.youtube.com/search?q=${encodeURIComponent(q)}`; }, search).catch(() => {});
    await until(() => ytm.evaluate(() => {
      const row = [...document.querySelectorAll('ytmusic-search-page ytmusic-responsive-list-item-renderer')].find((r) => /song/i.test(r.textContent) && r.querySelector('ytmusic-play-button-renderer'));
      if (row) row.querySelector('ytmusic-play-button-renderer').click();
      return Boolean(row);
    }), 45000);
    return;
  }
  const fromHome = await ytm.evaluate(() => {
    const rows = [...document.querySelectorAll('ytmusic-browse-response ytmusic-responsive-list-item-renderer')];
    const song = rows.find((r) => / plays/.test(r.textContent) && r.querySelector('ytmusic-play-button-renderer'));
    if (!song) return false;
    song.querySelector('ytmusic-play-button-renderer').click();
    return true;
  });
  if (fromHome) return;
  await ytm.evaluate(() => { location.href = 'https://music.youtube.com/browse/MPREb_QC0L98k1tGe'; }).catch(() => {});
  const albumRow = 'ytmusic-browse-response ytmusic-responsive-list-item-renderer ytmusic-play-button-renderer';
  await until(
    () =>
      ytm.evaluate(
        (sel) => /OLAK5uy_|MPRE/.test(location.href) && document.querySelectorAll(sel).length > 2,
        albumRow,
      ),
    45000,
  );
  await sleep(1500);
  await ytm.evaluate((sel) => document.querySelectorAll(sel)[2].click(), albumRow);
};

// Makes sure what plays is a real song (album picture, not a video picture):
// presses YouTube's own Song switch, and if the track only exists as a video,
// skips ahead until a song comes up.
module.exports.preferSong = async function preferSong(ytm) {
  const isSong = () =>
    ytm.evaluate(() => {
      const p = document.querySelector('ytmusic-player');
      const img = p && p.querySelector('#song-image');
      const ad = document.querySelector('ytmusic-player .ad-showing');
      return Boolean(p && !ad && p.getAttribute('playback-mode') === 'ATV_PREFERRED' && img && img.getClientRects().length);
    });
  // Wait out a page reload (the player is briefly missing while YouTube Music restarts).
  await until(() => ytm.evaluate(() => Boolean(document.querySelector('ytmusic-player') && document.querySelector('ytmusic-player-bar .next-button'))), 30000);
  for (let attempt = 0; attempt < 8; attempt++) {
    await ytm.evaluate(skipAdvert);
    await ytm.evaluate(() => {
      const button = document.querySelector('ytmusic-av-toggle .song-button[aria-pressed="false"]');
      if (button) button.click();
    });
    if (await until(isSong, 6000)) return true;
    if (await ytm.evaluate(() => Boolean(document.querySelector('ytmusic-player .ad-showing')))) continue;
    await ytm.evaluate(() => {
      const next = document.querySelector('ytmusic-player-bar .next-button');
      if (next) (next.querySelector('button') || next).click();
    });
    await sleep(3000);
  }
  // Signed out, YouTube sometimes only offers videos. Lay the player out the way
  // it is for a song (album picture shown, video area hidden) so the song-only
  // features can still be checked, and say so in the results.
  await ytm.evaluate(() => {
    const p = document.querySelector('ytmusic-player');
    const style = document.createElement('style');
    style.id = 'ytmd-test-song-layout';
    style.textContent = 'ytmusic-player #song-video{display:none !important} ytmusic-player #song-image{display:block !important}';
    document.head.append(style);
    const img = p.querySelector('#song-image img');
    const thumb = document.querySelector('ytmusic-player-bar .thumbnail-image-wrapper img');
    if (img && thumb && !img.src) img.src = thumb.src;
  });
  return 'simulated';
};
