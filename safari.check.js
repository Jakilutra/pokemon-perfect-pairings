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

      await page.click('#tab-timestamp');
      const boxes = [];
      for (const el of await page.locator('[id^="tp-"]:is(input, select)').all()) { const b = await el.boundingBox(); if (b) boxes.push(b); }
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(
        a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1, `${name}: date fields overlap`)));
      await noSideScroll('Announcement');

      await page.click('#tab-generate');
      await page.click('#btn-load-sample');
      await page.fill('#gen-timestamp', '1765985580');
      await page.click('#btn-fetch-drand');
      await page.waitForFunction(() => document.getElementById('gen-drand-seed').value);
      await page.click('#btn-generate');
      await page.waitForSelector('#bracket-view svg');
      await noSideScroll('Generate');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-download-bracket')]);
      assert.ok(fs.statSync(await download.path()).size > 1000, `${name}: bracket PNG is empty`);

      // A round robin, then back to a bracket
      await page.click('#btn-new-commitment'); await page.click('#btn-new-commitment');
      await page.selectOption('#opt-format', 'rr');
      await page.selectOption('#opt-groups', '2');
      await page.click('#draw-count summary');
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
      await page.click('#tab-generate');
      await page.click('#btn-new-commitment'); await page.click('#btn-new-commitment');
      await page.selectOption('#opt-format', 'bracket');
      await page.click('#btn-fetch-drand');
      await page.waitForFunction(() => document.getElementById('gen-drand-seed').value);
      await page.click('#btn-generate');
      await page.waitForSelector('#bracket-view svg');

      // Results: play the first match, then the whole bracket
      const drawnLink = await page.inputValue('#plain-text-output');
      await page.click('#btn-to-play');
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
      await page.click('#tab-generate');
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
      assert.deepEqual(errors, [], `${name}: script errors`);
      console.log(`ok - ${name}`);
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
