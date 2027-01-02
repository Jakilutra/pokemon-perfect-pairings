'use strict';
// The pages, the server, MySQL and a stand-in for the forum together, in a real browser: from announcing a draw to its place in the archive.
// Needs PP_TEST_DATABASE (see server.test.js) and a browser of Playwright. Run: node server/browser.check.js
const assert = require('node:assert/strict'), { chromium } = require('playwright'), { start } = require('./stand-in');
const shots = process.env.PP_SHOTS || '';

(async () => {
  const s = await start(), browser = await chromium.launch(process.env.PP_CHROME ? { executablePath: process.env.PP_CHROME } : {}), errors = [];
  const device = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, ...options });
    await context.route(/^https:/, route => { const m = route.request().url().match(/\/public\/(\d+)$/); return m ? route.fulfill({ json: { round: Number(m[1]), randomness: '9f'.repeat(32) }, headers: { 'access-control-allow-origin': '*' } }) : route.abort(); });
    context.on('page', p => { p.on('pageerror', e => errors.push(e.message)); });
    return context;
  };
  const open = async (context, page = 'pairings.html') => { const p = await context.newPage(); await p.goto(`${s.site}/${page}`); return p; };
  const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
  const status = p => p.locator('#publish-status').textContent();
  const until = (p, text) => p.waitForFunction(t => document.getElementById('publish-status').textContent.includes(t), text);
  const connect = async p => { await p.click('#btn-history'); await p.click('#btn-list-connect'); await p.waitForFunction(() => /connected as Lutra/.test(document.getElementById('list-host').textContent)); };
  const noSideScroll = async (p, where) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${where} scrolls sideways`);
  try {
    // A visitor sees the way to the list, and nothing of the host's side
    const guest = await device(), g = await open(guest);
    await g.waitForSelector('#link-tournaments:not(.hidden)');
    assert.equal(await g.isVisible('#publish'), false);
    const list = await open(guest, 'tournaments.html');
    await list.waitForSelector('#empty:not(.hidden)'); assert.match(await list.textContent('#empty'), /No tournaments have been published yet/);

    // The host announces a draw and publishes it
    const home = await device(), h = await open(home);
    await h.waitForSelector('#link-tournaments:not(.hidden)');
    await connect(h); await shot(h, 'history'); await h.click('#btn-history-close');
    assert.equal(await h.isVisible('#publish'), false);
    await h.click('#btn-start-host'); await h.click('#btn-new-start'); await h.waitForSelector('#next-step[data-step="announce"]');
    await h.evaluate(() => { for (const [id, v] of [['gen-community', 'Pokémon Perfect'], ['gen-tournament', 'Winter Cup <b>1</b>'], ['gen-round', 'Round 1'], ['gen-author', 'Lutra']]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } }); });
    await h.click('#btn-copy-announcement');
    await until(h, 'is not on the public list');
    await h.click('#btn-publish'); await until(h, 'The list is up to date');
    await list.reload(); await list.waitForSelector('#tournaments li');
    assert.match(await list.textContent('#tournaments'), /Winter Cup <b>1<\/b>.*Draw in/s);

    // The players
    await h.click('#btn-tp-use');
    await h.fill('#gen-players', ['Ann', 'Böb 🦊', 'Cy & Co', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal'].join('\n'));
    await h.click('#btn-copy-listpost');
    await until(h, 'is not on the list yet'); await h.click('#btn-publish'); await until(h, 'The list is up to date'); await shot(h, 'publish-bar');
    const [draw] = await h.evaluate(() => loadHistory()); assert.ok(draw.pub && draw.id.length === 64, 'the list took the place of the announcement');

    // The draw time comes, the pairings are drawn, and a second device gets the same draw
    await h.evaluate(ts => { const real = Date.now.bind(Date), ahead = ts * 1000 + 60000 - real(); Date.now = () => real() + ahead; }, Number(draw.ts));
    await h.click('#btn-to-draw'); await h.click('#btn-fetch-drand'); await h.waitForFunction(() => document.getElementById('gen-drand-seed').value);
    await h.click('#btn-generate'); await h.waitForFunction(() => document.getElementById('plain-text-output').value);
    await until(h, 'is not on the list yet'); await h.click('#btn-publish'); await until(h, 'The list is up to date');
    const pad = await device(), i = await open(pad);
    await i.waitForSelector('#link-tournaments:not(.hidden)'); await connect(i);
    await i.click('#btn-list-get'); await i.waitForFunction(() => /Added 1 draw/.test(document.getElementById('history-status').textContent));
    await i.click('#history-list [data-action="open"]'); await i.waitForFunction(() => document.getElementById('plain-text-output').value);
    assert.equal(await i.inputValue('#plain-text-output'), await h.inputValue('#plain-text-output'));
    await until(i, 'The list is up to date');

    // Results on both devices: the second to publish is asked, and nothing is lost without a choice
    const win = async (p, n) => { await p.waitForFunction(() => playState()?.entry); await p.evaluate(async n => { switchTab('play'); for (let k = 0; k < n; k++) { const m = playState().matches.find(m => !m.result && !m.walkover); saveResults(d => ({ results: { ...d.results, [m.key]: { a: 2, b: 0, t: 0, win: 0, how: '', note: '', go: null } } })); } }, n); };
    await win(i, 1); await until(i, 'is not on the list yet'); await i.click('#btn-publish'); await until(i, 'The list is up to date');
    await win(h, 2); await h.click('#btn-publish'); await until(h, 'Another device published a newer version'); await shot(h, 'both-changed');
    await h.click('#btn-publish-load'); await until(h, 'The list is up to date');
    assert.equal(await h.evaluate(() => Object.keys(loadHistory()[0].results).length), 1);
    await win(h, 6); await until(h, 'is not on the list yet'); await h.click('#btn-publish'); await until(h, 'The list is up to date');
    await i.click('#btn-history'); await i.click('#btn-list-get'); await i.waitForFunction(() => /Updated 1/.test(document.getElementById('history-status').textContent));
    await i.waitForFunction(() => playState()?.complete);

    // Everyone sees it finished, in the archive, and can check it
    await list.reload(); await list.waitForSelector('#shelves button'); await list.click('#shelves button:nth-child(2)');
    assert.match(await list.textContent('#communities'), /Pokémon Perfect \(1\)/); assert.match(await list.textContent('#tournaments'), /Winner: Ann|Winner: /);
    await list.click('#communities button'); await shot(list, 'archive');
    await list.click('#tournaments a'); await list.waitForSelector('#detail img');
    await list.waitForFunction(() => { const x = document.querySelector('#detail img'); x.loading = 'eager'; return x.complete && x.naturalWidth > 100; });
    await list.evaluate(() => document.querySelectorAll('#detail details').forEach((d, k) => { d.open = k < 2; })); await shot(list, 'detail');
    assert.equal(await list.locator('#detail b').count(), 0, 'names are text');
    const text = await list.textContent('#detail'); assert.match(text, /Player list published/); assert.match(text, /before the draw/); assert.match(text, /Böb 🦊/);
    await list.click('text=Check this draw'); await list.waitForSelector('#verify-result-container:not(.hidden)');
    assert.match(await list.textContent('#verify-status-banner'), /VERIFIED[\s\S]*The public list had this fingerprint .* before the draw time/); assert.match(await list.inputValue('#ver-paste'), /Final player list/); await shot(list, 'checked');

    // The next stage of the same tournament stands under it, and a phone can read it all
    const phone = await device({ viewport: { width: 360, height: 740 }, isMobile: true, colorScheme: 'dark' }); await phone.addInitScript(() => { try { localStorage.setItem('pp-theme', 'dark'); } catch (e) { /* a blank page */ } });
    const p = await open(phone, 'tournaments.html'); await p.waitForSelector('#shelves button'); await noSideScroll(p, 'The list on a phone'); await p.click('#shelves button:nth-child(2)'); await shot(p, 'phone-list');
    await p.click('#tournaments a'); await p.waitForSelector('#detail img'); await noSideScroll(p, 'A tournament on a phone'); await shot(p, 'phone-detail');
    const small = await open(phone); await small.waitForSelector('#link-tournaments:not(.hidden)'); await noSideScroll(small, 'The pairings page on a phone'); await shot(small, 'phone-tool');

    // The host's side of the public page, and taking it off
    const own = await open(home, 'tournaments.html'); await own.waitForSelector('#shelves button'); await own.click('#shelves button:nth-child(2)'); await own.click('#tournaments a');
    await own.click('text=Move back to current tournaments'); await own.waitForSelector('text=Move to the archive');
    // The next tournament starts from this one, and one press copies and publishes its announcement. A new device finds both on its start screen.
    await h.click('#btn-all-draws'); await shot(h, 'start'); await h.click('#btn-start-new'); await h.click('#btn-new-start'); await h.waitForSelector('#next-step[data-step="announce"]');
    await h.check('#ann-on'); await h.fill('#ann-tournament', 'Spring Cup'); await h.click('#btn-publish-announcement'); await until(h, 'The list is up to date'); await h.waitForSelector('#toast:has-text("Copied and published")'); await shot(h, 'copied-and-published');
    const third = await device({ viewport: { width: 390, height: 844 } }), t = await open(third); await t.waitForSelector('#link-tournaments:not(.hidden)'); await connect(t); await t.click('#btn-list-get'); await t.waitForFunction(() => /Added 2 draws/.test(document.getElementById('history-status').textContent)); await t.reload();
    await t.waitForSelector('#start-list-server:not(.hidden)'); assert.match(await t.textContent('#start-first'), /Spring Cup/); await noSideScroll(t, 'The start screen on a phone'); await shot(t, 'start-phone');
    await t.click('#btn-start-get'); await t.waitForFunction(() => /Added 0 draws/.test(document.getElementById('start-status').textContent));
    await h.evaluate(() => hostDraws.open(loadHistory().find(d => d.seed).id)); await until(h, 'The list is up to date');
    await h.click('#btn-publish-remove'); await h.click('#btn-publish-remove'); await until(h, 'is not on the public list'); assert.equal(await h.evaluate(() => loadHistory().length), 2);
    await own.reload(); await own.waitForSelector('text=This tournament is not on the list any more');
    // Results from before this tool: pasted, published, corrected, and left alone by the pairings page
    await own.goto(own.url().split('#')[0] + '#add'); await own.reload(); await own.waitForSelector('#add:not(.hidden)'); await own.fill('#past-post', "[HEADING=2]Old Cup #1[/HEADING]\n[SPOILER=Signups]\n1. [USER=1]Ann[/USER]\n2. [USER=2]Böb 🦊[/USER]\n[/SPOILER]\n[SPOILER=Finals Scores][B]Ann[/B] 3-2 <b>Böb</b>[/SPOILER]\n" + 'A long report.\n'.repeat(60));
    await own.fill('#past-title', 'Old Cup #1'); await own.fill('#past-date', '2019-03-04'); await own.fill('#past-winner', 'Böb 🦊'); await shot(own, 'past-form'); await own.click('#btn-past'); await own.waitForSelector('text=Old Cup #1 is in the archive.');
    assert.equal(await own.locator('.old-spoiler[open]').count(), 0); assert.equal(await own.evaluate(() => scrollY < 200), true, 'its page starts at the top'); assert.match(await own.textContent('#detail'), /Winner: Böb 🦊[\s\S]*Ended on 4 March 2019/);
    await own.click('#detail button:text-is("Edit")'); await own.fill('#past-winner', 'Ann'); await own.click('#btn-past'); await own.waitForFunction(() => /Winner: Ann/.test(document.getElementById('detail').textContent)); assert.equal(await own.evaluate(() => scrollY < 200), true, 'and again after a correction'); await shot(own, 'past');
    const reader = await open(await device({ viewport: { width: 360, height: 740 } }), 'tournaments.html'); await reader.waitForSelector('#shelves button'); assert.equal(await reader.isVisible('#btn-add'), false); await reader.click('#shelves button:nth-child(2)'); await reader.click('#tournaments a:has-text("Old Cup #1")'); await reader.waitForSelector('.old-post'); await noSideScroll(reader, 'A past tournament on a phone'); assert.equal(await reader.locator('#detail button:text-is("Edit")').count(), 0);
    await h.click('#btn-history'); await h.click('#btn-list-get'); await h.waitForFunction(() => /^(Added|Updated) 0|^Added 0/.test(document.getElementById('history-status').textContent));

    // Backups: every night a file, a notice if something went, put back, exported and imported again
    const list2 = own.url().split('#')[0]; s.php('tournaments-api.php', 'backup'); await own.goto(list2 + '#backups'); await own.reload(); await own.waitForSelector('#backups:not(.hidden)'); assert.match(await own.textContent('#backup-last'), /Last time: .* UTC, \d+ tournaments?\./); assert.equal(await own.isVisible('#gone'), false);
    const [file] = await Promise.all([own.waitForEvent('download'), own.click('#btn-export')]), exported = await file.path(); assert.match(file.suggestedFilename(), /^public-draws-\d{4}-\d\d-\d\d\.json$/);
    await own.goto(list2); await own.click('#shelves button:nth-child(2)'); const inArchive = await own.textContent('#shelves button:nth-child(2)'); await own.click('#tournaments a:has-text("Old Cup #1")'); await own.click('text=Take it off the list'); await own.click('text=Click again to take it off'); await own.waitForSelector('text=This tournament is not on the list any more');
    s.php('tournaments-api.php', 'backup'); await own.goto(list2); await own.reload(); await own.waitForSelector('#gone:not(.hidden)'); assert.match(await own.textContent('#gone'), /Deleted since the backup of .*Old Cup #1 in Pokémon Perfect/); await shot(own, 'gone'); await noSideScroll(own, 'The notice');
    const other2 = await open(await device({ viewport: { width: 360, height: 740 } }), 'tournaments.html'); await other2.waitForSelector('#shelves button'); assert.equal(await other2.isVisible('#gone'), false); assert.equal(await other2.isVisible('#btn-backups'), false);
    await own.click('#gone >> text=Put it back'); await own.waitForSelector('#gone', { state: 'hidden' }); await own.click('#shelves button:nth-child(2)'); assert.equal(await own.textContent('#shelves button:nth-child(2)'), inArchive);
    await own.click('#tournaments a:has-text("Old Cup #1")'); await own.click('text=Take it off the list'); await own.click('text=Click again to take it off'); await own.waitForSelector('text=This tournament is not on the list any more');
    await own.goto(list2 + '#backups'); await own.reload(); await own.waitForSelector('#backups:not(.hidden)'); await own.setInputFiles('#import-file', exported); await own.waitForSelector('#btn-import:not(.hidden)'); assert.match(await own.textContent('#import-text'), /1 tournament not on the list: Old Cup #1/); await shot(own, 'backups'); await own.setViewportSize({ width: 360, height: 740 }); await noSideScroll(own, 'The backups on a phone'); await shot(own, 'backups-phone'); await own.setViewportSize({ width: 1200, height: 900 });
    await own.click('#btn-import'); await own.waitForFunction(() => /^Done\. 1 tournament imported\.$/.test(document.getElementById('import-text').textContent)); await own.goto(list2); await own.click('#shelves button:nth-child(2)'); assert.equal(await own.textContent('#shelves button:nth-child(2)'), inArchive);
    assert.deepEqual(errors, []); assert.equal(s.errors(), '');
    console.log('ok - the pages, the server and the forum login work together');
  } finally { await browser.close(); s.stop(); }
})().catch(e => { console.error(e); process.exit(1); });
