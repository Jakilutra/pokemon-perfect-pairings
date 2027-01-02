'use strict';
// Real-browser check in WebKit, the engine Safari uses. Once: npx playwright install webkit. Then: npm run test:safari
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const { webkit, devices } = require('playwright');
const file = [process.env.PAIRINGS_HTML, path.join(__dirname, 'pairings.html'), path.join(__dirname, '..', 'pairings.html')].find(f => f && fs.existsSync(f));

(async () => {
  const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(file)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await webkit.launch();
  try {
    for (const name of ['Desktop Safari', 'iPad (gen 7)', 'iPhone 13']) {
      const context = await browser.newContext({ ...devices[name], acceptDownloads: true });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      // drand is simulated and fonts are skipped, so no network is needed
      await page.route(/^https:/, route => {
        const m = route.request().url().match(/\/public\/(\d+)$/);
        return m ? route.fulfill({ json: { round: Number(m[1]), randomness: '9f'.repeat(32) }, headers: { 'access-control-allow-origin': '*' } }) : route.abort();
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      const noSideScroll = async where => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: page scrolls sideways on ${where}`);

      // Goes to a step of the draw, with its technical details open
      const step = t => page.evaluate(t => { document.getElementById(`tab-${t}`).click(); for (const id of ['draw-tech', 'players-tech']) document.getElementById(id).open = true; }, t);
      await noSideScroll('the start screen');
      await step('timestamp');
      const boxes = [];
      for (const el of await page.locator('[id^="tp-"]:is(input, select)').all()) { const b = await el.boundingBox(); if (b) boxes.push(b); }
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(
        a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1, `${name}: date fields overlap`)));
      await noSideScroll('Announcement');

      await step('generate');
      await page.click('#btn-load-sample');
      await step('draw');
      await page.fill('#gen-timestamp', '1765985580');
      await page.click('#btn-fetch-drand');
      await page.waitForFunction(() => document.getElementById('gen-drand-seed').value);
      await page.click('#btn-generate');
      await page.waitForSelector('#bracket-view svg');
      await noSideScroll('Draw');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-download-bracket')]);
      assert.ok(fs.statSync(await download.path()).size > 1000, `${name}: bracket PNG is empty`);

      // A round robin, then back to a bracket
      await step('generate'); await noSideScroll('Players');
      await page.click('#btn-new-commitment'); await page.click('#btn-new-commitment');
      await page.selectOption('#opt-kind', 'rr');
      await page.selectOption('#opt-groups', '2');
      await page.click('#draw-count summary');
      await step('draw');
      await page.click('#btn-fetch-drand');
      await page.waitForFunction(() => document.getElementById('gen-drand-seed').value);
      await page.click('#btn-generate');
      await page.waitForSelector('#group-view section');
      const [groups] = await Promise.all([page.waitForEvent('download'), page.click('#group-tools .picture-download')]);
      assert.ok(fs.statSync(await groups.path()).size > 1000, `${name}: groups PNG is empty`);
      await noSideScroll('round robin');
      // The ranking list can be dragged into another order
      await page.click('#btn-to-play');
      await page.click('#ranking summary');
      const grip = page.locator('#ranking-list [data-rule="headToHead"] .rank-grip');
      await page.locator('#ranking-list li').nth(1).evaluate(row => row.scrollIntoView({ block: 'center' }));
      const from = await grip.boundingBox(), top = await page.locator('#ranking-list li').first().boundingBox();
      assert.ok(top.y > 0 && from.y + 20 < page.viewportSize().height, `${name}: the first rows are on the screen`);
      await page.mouse.move(from.x + 8, from.y + 12); await page.mouse.down();
      await page.mouse.move(from.x + 8, top.y + 4, { steps: 10 }); await page.mouse.up();
      assert.match(await page.textContent('#ranking-text'), /^Ranked by head-to-head, then set points/, `${name}: dragging a ranking rule`);
      await noSideScroll('Results of groups');
      await step('generate');
      await page.click('#btn-new-commitment'); await page.click('#btn-new-commitment');
      await page.selectOption('#opt-kind', 'bracket');
      await step('draw');
      await page.click('#btn-fetch-drand');
      await page.waitForFunction(() => document.getElementById('gen-drand-seed').value);
      await page.click('#btn-generate');
      await page.waitForSelector('#bracket-view svg');

      // Results: play the first match, then the whole bracket
      const drawnLink = await page.inputValue('#plain-text-output');
      await page.click('#btn-to-play');
      // The page does not jump: the steps stay where they are when one is chosen, and so does a match when its result is entered
      const placeOf = selector => page.evaluate(x => document.querySelector(x).getBoundingClientRect().top, selector);
      for (const y of [0, 150, 300]) for (const tab of ['timestamp', 'generate', 'play', 'draw', 'timestamp', 'play']) {
        await page.evaluate(at => window.scrollTo(0, at), y); const before = await placeOf('#tabbar');
        if (before < await page.evaluate(() => document.querySelector('body > header').getBoundingClientRect().bottom)) continue;   // the tabs are under the header here
        await page.evaluate(id => document.getElementById(id).click(), `tab-${tab}`); const after = await placeOf('#tabbar');
        assert.ok(Math.abs(after - before) <= 1, `${name}: the steps moved from ${before} to ${after} when ${tab} was opened`);
      }
      const row = `#play-view [data-match="${await page.evaluate(() => [...playState().matches].find(m => m.known !== false && !m.result && !m.off && !m.walkover).key)}"]`;
      await page.locator(row).evaluate(e => e.scrollIntoView({ block: 'center' })); const place = await placeOf(row);
      await page.locator(row).click(); await page.locator('#match-sides button').first().click();
      assert.ok(Math.abs(await placeOf(row) - place) <= 1, `${name}: the match moved from ${place} to ${await placeOf(row)} when its result was entered`);
      await page.locator(row).click(); await page.click('#match-clear');
      await page.waitForSelector('#play-bracket svg');
      await page.click('#wd-open');
      await page.selectOption('#wd-in', 'other');
      await page.fill('#wd-name', 'New Player');
      await page.click('#wd-save');
      assert.match(await page.textContent('#wd-log'), /New Player came in/, `${name}: withdrawal saved`);
      for (let i = 0; i < 100; i++) {
        const open = page.locator('#play-view [data-match][aria-label*="no result"]');
        if (!await open.count()) break;
        await open.first().click();
        await page.locator('#match-sides button').first().click();
      }
      assert.match(await page.textContent('#play-winner'), /Winner: /, `${name}: the bracket was played to the end`);
      const [played] = await Promise.all([page.waitForEvent('download'), page.click('#play-picture .picture-download')]);
      assert.ok(fs.statSync(await played.path()).size > 1000, `${name}: results PNG is empty`);
      await noSideScroll('Results');
      await step('draw');
      assert.equal(await page.inputValue('#plain-text-output'), drawnLink, `${name}: results left the draw alone`);

      // The draw above is in History, and opens again after the page is reloaded
      const drawn = await page.inputValue('#plain-text-output');
      await page.reload();
      await page.click('#btn-history');
      await noSideScroll('History');
      await page.locator('#history-list li', { hasNotText: 'round robin' }).locator('[data-action="open"]').click();
      await page.waitForFunction(() => document.getElementById('plain-text-output').value);
      assert.equal(await page.inputValue('#plain-text-output'), drawn, `${name}: draw reopened from History`);

      await page.click('#tab-names');
      await page.click('#btn-names-sample');
      assert.match(await page.inputValue('#names-output'), /AshKetchum/, `${name}: name converter`);
      await noSideScroll('Name Converter');

      // Every format: drawn, checked, played to the end, and its picture
      const set = (id, value) => page.evaluate(([id, value]) => { const e = document.getElementById(id); if (typeof value === 'boolean') e.checked = value; else e.value = value; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }, [id, value]);
      const people = n => 'Ash Brock Misty Gary Erika Koga Sabrina Blaine Giovanni Lorelei Bruno Agatha Lance Red Blue Green'.split(' ').slice(0, n).join('\n');
      const teams = n => 'Rocket Aqua Magma Plasma Flare Skull Galactic Star'.split(' ').slice(0, n).map(t => `${t}: ${['one', 'two', 'three'].map(x => `${t} ${x}`).join(', ')}`).join('\n');
      const playOn = () => page.evaluate(() => {
        for (let i = 0; i < 400; i++) { const state = playState(), m = [...state.matches].find(x => x.known && !x.result && !x.skip && !x.off); if (!m) break; const need = (setOf(state, m).bestOf + 1) / 2, win = m.ids[0] < m.ids[1] ? 0 : 1; setResult(m.key, { win, go: null, a: win ? 0 : need, b: win ? need : 0, t: 0, how: '', at: 0, note: '' }); }
        for (let i = 0; i < 40; i++) (document.querySelector('#play-view [data-order]') || document.querySelector('#stage-level [data-pick]:not(:only-child)'))?.click();
        document.getElementById('toast').classList.add('hidden');
        return playState().complete;
      });
      const draw = async (what, fields) => {
        await step('generate');
        if (await page.locator('#btn-new-commitment').isVisible()) { await page.click('#btn-new-commitment'); await page.click('#btn-new-commitment'); }
        for (const [id, value] of Object.entries({ 'opt-format': 'bracket', 'opt-three': false, 'opt-left': '', 'opt-tiers': '', 'opt-tier-draw': false, 'gen-seeded': '', 'gen-round': what, 'gen-timestamp': '1765985580', ...fields })) await set(id, value);
        await noSideScroll(`Players, ${what}`);
        await step('draw');
        await page.click('#btn-fetch-drand');
        await page.waitForFunction(() => document.getElementById('gen-drand-seed').value);
        await page.click('#btn-generate');
        await page.waitForFunction(() => document.getElementById('plain-text-output').value && !document.getElementById('gen-results-container').classList.contains('hidden'));
        await noSideScroll(`the draw, ${what}`);
        await page.click('#btn-send-to-verify'); await page.click('#btn-verify');
        await page.waitForFunction(() => !document.getElementById('verify-result-container').classList.contains('hidden') && !document.getElementById('btn-verify').disabled);
        assert.match(await page.textContent('#verify-status-banner'), /VERIFIED/, `${name}: ${what} is verified`);
        await noSideScroll(`Verify, ${what}`);
      };
      const tiers = { 'opt-tiers': 'RBY OU, GSC OU, ADV OU', 'opt-tier-draw': true };
      for (const [what, fields, more] of [
        ['Double elimination', { 'opt-format': 'double', 'gen-players': people(8) }], ['Bo3 bracket', { 'opt-format': 'bo3', 'gen-players': people(8), ...tiers }], ['Bo3 bracket with a three-way final', { 'opt-format': 'bo3', 'opt-three': true, 'gen-players': people(11), ...tiers }], ['Three-way final', { 'opt-three': true, 'gen-players': people(10) }],
        ['Stops early', { 'opt-left': '4', 'gen-players': people(13) }, { goesOn: 'rr' }], ['Best thirds', { 'opt-format': 'rr', 'opt-groups': '3', 'gen-players': people(12), ...tiers }, { goesOn: 'bracket', extra: '2' }],
        ['Swiss', { 'opt-format': 'swiss', 'opt-rounds': '1', 'gen-players': people(9) }], ['Gauntlet', { 'opt-format': 'gauntlet', 'gen-players': people(6), ...tiers }], ['Team bracket', { 'opt-format': 'teams', 'gen-players': teams(6) }],
        ['Team Bo3 bracket with a three-way final', { 'opt-format': 'teambo3', 'opt-three': true, 'gen-players': teams(5) }], ['Team three-way final', { 'opt-format': 'teams', 'opt-three': true, 'gen-players': teams(6) }], ['Team bracket that stops early', { 'opt-format': 'teams', 'opt-left': '3', 'gen-players': teams(6) }, { goesOn: 'teamrr' }],
        ['Team double elimination', { 'opt-format': 'teamdouble', 'gen-players': teams(5) }], ['Team Bo3 bracket', { 'opt-format': 'teambo3', 'gen-players': teams(5) }],
        ['Team round robin', { 'opt-format': 'teamrr', 'opt-groups': '1', 'gen-players': teams(4) }], ['Divisions', { 'opt-format': 'teamdiv', 'opt-groups': '2', 'gen-players': teams(8) }, { goesOn: 'teams' }], ['Team Swiss', { 'opt-format': 'teamswiss', 'opt-rounds': '1', 'gen-players': teams(5) }],
        ['Double elimination for pairs', { 'opt-format': 'teamdouble', 'gen-players': 'Rocket: Jessie, James\nAqua: Archie, Shelly\nMagma: Maxie, Tabitha' }], ['Team round robin for pairs', { 'opt-format': 'teamrr', 'opt-groups': '1', 'gen-players': 'Rocket: Jessie, James\nAqua: Archie, Shelly\nMagma: Maxie, Tabitha' }],
        ['Team gauntlet', { 'opt-format': 'teamgauntlet', 'gen-players': teams(4) }], ['Order', { 'opt-format': 'order', 'gen-players': people(16) }]
      ]) {
        await draw(what, fields);
        if (what === 'Order') { await step('draw'); assert.equal(await page.locator('#pair-boxes li').count(), 16, `${name}: the order is shown`); continue; }
        await step('play');
        assert.equal(await playOn(), true, `${name}: ${what} was played to the end`);
        await noSideScroll(`Results, ${what}`);
        // The two partners who won against each other, and the winner against the reigning champion
        if (!more) {
          const pairs = /pairs/.test(what), alone = pairs || !fields['opt-format']?.startsWith('team');
          await page.evaluate(() => { document.getElementById('play-more').open = true; });
          if (pairs) await page.check('#play-solo');
          await page.check('#play-defence');
          await page.fill('#play-reigning', alone ? 'Cynthia' : 'Champions: Cynthia, Steven, Wallace'); await page.press('#play-reigning', 'Tab');
          await playOn();
          assert.equal(await playOn(), true, `${name}: the title match of ${what} was played`);
          assert.match(await page.textContent('#play-winner'), pairs ? /Winner: .* · Partner match: .* · Champion: / : /Winner: .* · Champion: /, `${name}: champion of ${what}`);
          await noSideScroll(`Title match, ${what}`);
        }
        const [picture] = await Promise.all([page.waitForEvent('download'), page.click('#play-picture .picture-download')]);
        assert.ok(fs.statSync(await picture.path()).size > 1000, `${name}: picture of ${what} is empty`);
        if (!more) continue;
        await page.selectOption('#stage-kind', more.goesOn);
        if (more.extra) await page.selectOption('#stage-extra', more.extra);
        await playOn();
        assert.equal((await page.textContent('#stage-problem')).trim(), '', `${name}: ${what} can go on`);
        await noSideScroll(`Next stage, ${what}`);
        await page.click('#btn-stage');
        await page.waitForSelector('#panel-timestamp:not(.hidden)');
        assert.ok((await page.inputValue('#gen-players')).length > 0, `${name}: the players of ${what} went on`);
      }

      // A format announcement with several stages, and an open challenge
      await step('timestamp');
      for (const [id, value] of Object.entries({ 'ann-on': true, 'ann-format': 'rr', 'ann-groups': '4', 'ann-next-kind': 'rr', 'ann-second-groups': '2', 'ann-then-kind': 'three', 'ann-next-length-1': '5', 'ann-tiers': 'RBY OU, GSC OU', 'ann-tier-draw': true })) await set(id, value);
      await noSideScroll('a format announcement');
      await set('ann-on', false);
      await page.click('#tab-challenge');
      await noSideScroll('Challenges');
      assert.deepEqual(errors, [], `${name}: script errors`);
      console.log(`ok - ${name}`);
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
