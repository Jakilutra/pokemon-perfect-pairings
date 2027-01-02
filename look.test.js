'use strict';
// The look of a draw: group colours, grids, pictures, the next step and the seal. What they show must be true.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, TS } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const light = hex => { const [r, g, b] = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('groups', () => {
  test('sixteen different colours, each with a readable heading', async () => {
    const colours = H.page(await boot()).get('GROUP_COLOURS');
    assert.equal(new Set(colours.map(c => c[0])).size, 16);
    for (const [fill, ink] of colours) assert.ok(contrast(fill, ink) >= 4.5, `${fill} ${ink}: ${contrast(fill, ink).toFixed(2)}`);
  });

  test('every box of a grid is the round in which the two players meet', async () => {
    const c = await boot();
    await H.hostDraw(c, { format: 'rr', players: names(13).join('\n'), groups: 3 });
    const cards = [...c.$('group-view').children];
    assert.equal(cards.length, 3);
    let boxes = 0;
    for (const card of cards) {
      const list = [...card.querySelectorAll('tbody th')].map(th => th.lastChild.textContent), meet = {};
      card.querySelectorAll('h5').forEach((h, i) => { assert.equal(h.textContent, `Round ${i + 1}`); for (const row of h.parentElement.querySelectorAll('.text-sm')) { const [a, b] = row.textContent.split(' vs '); meet[`${a}|${b}`] = meet[`${b}|${a}`] = i + 1; } });
      card.querySelectorAll('tbody tr').forEach((tr, a) => tr.querySelectorAll('td').forEach((td, b) => {
        if (a === b) assert.ok(td.classList.contains('self') && !td.textContent);
        else { assert.equal(Number(td.textContent), meet[`${list[a]}|${list[b]}`]); boxes++; }
      }));
    }
    assert.equal(boxes, 5 * 4 + 4 * 3 * 2);
  });
});

describe('pictures', () => {
  test('the groups picture holds every group and player, and hostile names stay text', async () => {
    const c = await boot();
    await H.hostDraw(c, { format: 'rr', players: [...names(9), '<img src=x onerror=alert(1)>'].join('\n'), groups: 2 });
    const svg = c.window.eval('currentPicture()'), texts = [...svg.querySelectorAll('text')].map(t => t.textContent);
    for (const t of ['Group A', 'Group B', ...names(9)]) assert.ok(texts.includes(t), t);
    assert.ok(texts.some(t => t.startsWith('<img src=x')));
    assert.equal(svg.querySelectorAll('img, script, foreignObject').length, 0);
  });

  test('every number of groups gets a layout without overlaps, inside the picture', async () => {
    const c = await boot(), P = H.page(c);
    for (let G = 1; G <= 16; G++) {
      const r = await P.call('computeDeterministicPairings', H.SEED, [], names(G * 4 + (G % 3)), { format: 'rr', groups: G, groupMax: 20, fcfs: 1 });
      const svg = P.call('groupsPicture', r.groups, { community: '', tournament: '', round: '' }, ['x']);
      const cards = [...svg.querySelectorAll('rect[rx="8"]')].map(e => ['x', 'y', 'width', 'height'].map(k => Number(e.getAttribute(k))));
      assert.equal(cards.length, G);
      cards.forEach(([x, y, w, h], i) => {
        assert.ok(x >= 0 && x + w <= Number(svg.getAttribute('width')) && y + h <= Number(svg.getAttribute('height')), `group ${i} of ${G}`);
        cards.slice(i + 1).forEach(([X, Y]) => assert.ok(X >= x + w || Y >= y + h || X + w <= x, `groups overlap, ${G}`));
      });
    }
  });

  test('"Copy picture" puts a PNG on the clipboard, or says what to do instead', async () => {
    const c = await boot();
    await H.hostDraw(c, { format: 'rr', players: names(4).join('\n') });
    c.document.querySelector('#group-tools .picture-copy').click();
    assert.match(H.toastText(c), /cannot copy pictures. Use Download PNG/);
    const got = [];
    c.window.ClipboardItem = class { constructor(x) { this.x = x; } };
    c.window.navigator.clipboard.write = async items => got.push(...items);
    c.window.eval("picturePng = async () => 'png'");
    c.document.querySelector('#group-tools .picture-copy').click();
    await H.waitFor(() => /Picture copied/.test(H.toastText(c)));
    assert.equal(await got[0].x['image/png'], 'png');
  });

  test('the title font is inside the page', async () => {
    const css = [...(await boot()).document.querySelectorAll('style')].map(s => s.textContent).join('');
    assert.match(css, /font-family: 'Jersey 15'; src: url\(data:font\/woff2;base64,d09GMg/);
  });
});

describe('the next step', () => {
  // What it is, how it looks, and the buttons
  const step = (c, go = true) => (go && c.window.eval('switchTab(stepTab(currentStep()))'), { key: c.$('next-step').dataset.step, tone: c.$('progress').dataset.tone, head: c.$('next-head').textContent, clock: c.$('progress-clock').textContent, buttons: ['btn-next', 'btn-next-other'].filter(id => !c.$(id).classList.contains('hidden')).map(id => c.$(id).textContent) });
  const clock = (c, at) => { c.window.eval(`Date.now = () => ${at * 1000}`); c.window.eval('updateCountdowns()'); };
  const type = (c, id, v) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); };

  test('goes from the announcement to the final results, and leads to every post', async () => {
    const c = await boot(), at = Number(TS); clock(c, at - 7200);
    assert.deepEqual(step(c), { key: 'announce', tone: 'do', head: 'Announce the draw', clock: '', buttons: [] }, 'its button is under the post');
    c.window.eval(`setPicker(${at})`.replace('setPicker', 'hostActions.setPicker')); c.$('btn-copy-announcement').click();
    await H.waitFor(() => step(c).key === 'signups'); assert.match(c.copied.at(-1), /Pairings announcement/);
    assert.deepEqual([step(c).tone, step(c).head, step(c).clock], ['wait', 'Nothing to do until signups close', '2h 0m 0s left']);
    c.$('btn-next').click(); assert.equal(c.$('tab-generate').getAttribute('aria-selected'), 'true'); assert.deepEqual(step(c).buttons, [], 'the players are typed here');
    clock(c, at - 1800); assert.equal(step(c).tone, 'do'); assert.match(step(c).head, /^Add the players before/);
    type(c, 'gen-players', 'Ann\nBob\nCy'); assert.equal(step(c).key, 'list'); assert.match(step(c).head, /^Post the player list before .*UTC$/);
    clock(c, at - 540); assert.deepEqual([step(c).tone, step(c).head, step(c).clock], ['stop', 'Post the player list now', '9m 0s left']); assert.deepEqual(step(c).buttons, ['Go to the post']); const n = c.copied.length; c.$('btn-next').click(); assert.equal(c.document.activeElement.id, 'list-preview'); assert.equal(c.copied.length, n);
    c.$('btn-copy-listpost').click(); await H.waitFor(() => step(c).key === 'wait'); assert.match(c.copied.at(-1), /Final player list/);
    assert.equal(step(c).tone, 'wait'); assert.match(c.$('progress-note').textContent, /^You copied the player list at \d\d:\d\d\. Make sure it is in your thread\./); assert.deepEqual(step(c).buttons, ['See the player list post']);
    clock(c, at + 10); assert.deepEqual([step(c).key, step(c).clock], ['draw', '']);
    c.$('btn-next').click(); await H.waitFor(() => step(c).key === 'post'); assert.equal(step(c).head, 'Post the pairings');
    c.$('tab-generate').click(); assert.deepEqual([c.$('next-head').textContent, c.$('btn-next').textContent], ['3 players', 'Go to 3. Draw'], 'an earlier step speaks about itself'); c.$('tab-play').click(); assert.equal(c.$('next-head').textContent, 'Post the pairings first'); c.$('tab-timestamp').click(); assert.match(c.$('next-head').textContent, /^Announced for /);
    c.$('btn-next').click(); assert.equal(c.window.eval('activeTab'), 'draw'); c.$('btn-next').click(); assert.equal(c.document.activeElement.id, 'res-preview'); c.$('btn-copy-results').click(); await H.waitFor(() => step(c).key === 'play'); assert.match(c.copied.at(-1), /## Pairings/); assert.equal(step(c).head, '0 of 2 matches played');
    c.$('btn-next').click(); assert.equal(c.$('tab-play').getAttribute('aria-selected'), 'true');
    for (const key of ['1.1', '1.2', '2.1']) if (c.window.eval(`playState().matches.some(m => m.key === '${key}')`)) c.window.eval('setResult')(key, { win: 0, go: null, a: 2, b: 0, t: 0, how: '', at: 0, note: '' });
    await H.waitFor(() => step(c).key === 'done'); assert.match(step(c).head, / won$/); assert.equal(step(c).tone, 'do');
    clock(c, at + 60); c.$('btn-next').click(); assert.equal(c.document.activeElement.id, 'play-preview'); c.$('btn-copy-play').click(); await H.waitFor(() => step(c).tone === 'wait'); assert.match(c.copied.at(-1), /Final results/); assert.deepEqual(step(c).buttons, []);
    // and it is remembered
    const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } }); clock(later, at + 120);
    later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => step(later).key === 'done' && step(later).tone === 'wait');
  });

  test('a time that passed without a player list asks for a new one, in the same entry', async () => {
    const c = await boot(), at = Number(TS), draws = () => JSON.parse(c.window.localStorage.getItem('pp-history')); clock(c, at - 7200);
    type(c, 'gen-tournament', 'Cup'); c.window.eval(`hostActions.setPicker(${at})`); await H.copyThrough(c, 'btn-copy-announcement'); await H.waitFor(() => step(c).key === 'signups');
    type(c, 'gen-players', 'Ann\nBob'); clock(c, at + 5);
    assert.deepEqual([step(c).key, step(c).tone], ['late', 'stop']); assert.deepEqual(step(c).buttons, ['Choose a new time', 'Draw as a test']);
    c.$('btn-next').click(); assert.equal(step(c).head, 'Announce the new draw time'); assert.equal(c.$('tab-timestamp').getAttribute('aria-selected'), 'true');
    await H.copyThrough(c, 'btn-copy-announcement'); await H.waitFor(() => step(c).key === 'list');
    assert.equal(draws().length, 1); assert.ok(Number(draws()[0].ts) > at); assert.equal(c.$('gen-timestamp').value, draws()[0].ts); assert.equal(c.$('gen-players').value, 'Ann\nBob');
  });

  test('a draw without a player list post says so, and that is never passed over', async () => {
    const c = await boot(); H.fillGenerate(c, { players: 'Ann\nBob\nCy' }); await H.fetchDrand(c); await H.generate(c);
    assert.equal(step(c).key, 'post'); assert.match(c.$('progress-note').textContent, /No player list was posted before this draw/);
  });

  test('only a green check of this very draw is remembered, and only that gets the seal', async () => {
    const c = await boot(), stored = () => JSON.parse(c.window.localStorage.getItem('pp-history'));
    await H.hostDraw(c, { players: 'Ann\nBob\nCy\nDee' });
    c.$('btn-send-to-verify').click(); c.$('ver-listhash').value = '0'.repeat(64);
    assert.doesNotMatch((await H.runVerify(c)).banner, /VERIFIED/);
    assert.equal(c.$('verify-status-banner').querySelector('.seal-check'), null, 'no seal'); assert.equal(stored()[0].verified, false);
    const other = await H.hostDraw(await boot(), { players: 'Xi\nYu\nZoe' });
    c.$('btn-clear-verify').click(); c.$('ver-paste').value = [other.listPost, other.resultsPost].join('\n\n'); c.$('btn-fill-post').click();
    assert.match((await H.runVerify(c)).banner, /VERIFIED/); assert.ok(c.$('verify-status-banner').querySelector('.seal-check'), 'the seal');
    assert.equal(stored()[0].verified, false, 'the draw on the Generate tab was not the one checked');
    c.$('btn-clear-verify').click(); c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/); assert.equal(stored()[0].verified, true);
  });

  test('deleting the open draw from History does not rewrite what happened, and an imported one is not taken as verified', async () => {
    const c = await boot(); await H.hostDraw(c, { players: 'Ann\nBob\nCy' }); await H.copyThrough(c, 'btn-copy-results');
    const [entry] = JSON.parse(c.window.localStorage.getItem('pp-history')), before = step(c), title = c.$('progress-title').textContent;
    c.$('btn-history').click(); const del = () => c.document.querySelector('#history-list [data-action="delete"]').click(); del(); del();
    assert.equal(JSON.parse(c.window.localStorage.getItem('pp-history')).length, 0); assert.deepEqual(step(c), before); assert.equal(c.$('progress-title').textContent, title);
    const other = await boot(); await H.page(other).call('importHistory', JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: [{ ...entry, verified: true }] }));
    assert.equal(JSON.parse(other.window.localStorage.getItem('pp-history'))[0].verified, false);
  });

  const states = c => ['timestamp', 'generate', 'draw', 'play'].map(k => c.$(`tab-${k}`).dataset.state).join(' '), shown = (c, id) => !c.$(id).classList.contains('hidden'), now = c => [...c.$('sitenav').children].filter(b => b.hasAttribute('aria-current')).map(b => b.id);

  test('the steps say which are done, which one is next and which were passed over, and nothing is ticked that did not happen', async () => {
    const c = await boot(), at = Number(TS); clock(c, at - 7200); assert.equal(states(c), 'now later later later');
    c.window.eval(`hostActions.setPicker(${at})`); await H.copyThrough(c, 'btn-copy-announcement'); await H.waitFor(() => states(c) === 'done now later later');
    c.$('btn-tp-use').click(); type(c, 'gen-players', 'Ann\nBob'); await H.copyThrough(c, 'btn-copy-listpost'); await H.waitFor(() => states(c) === 'done done now later');
    c.$('btn-to-draw').click(); assert.equal(c.$('panel-generate').dataset.part, 'draw'); clock(c, at + 5); c.$('btn-next').click(); await H.waitFor(() => c.$('next-step').dataset.step === 'post'); assert.equal(states(c), 'done done now later', 'drawn, but not posted yet');
    await H.copyThrough(c, 'btn-copy-results'); await H.waitFor(() => states(c) === 'done done done now');
    c.window.eval('setResult')('1.1', { win: 0, go: null, a: 2, b: 0, t: 0, how: '', at: 0, note: '' }); clock(c, at + 60); c.$('tab-play').click(); await H.copyThrough(c, 'btn-copy-play'); await H.waitFor(() => states(c) === 'done done done done');
    const t = await boot(); t.$('btn-test-draw').click(); type(t, 'gen-players', 'Ann\nBob\nCy'); assert.equal(states(t), 'skipped skipped now later'); assert.equal(t.$('btn-next').textContent, 'Go to 3. Draw'); assert.equal(step(t).head, 'Make a test draw'); t.$('btn-next').click(); await H.waitFor(() => t.window.eval('!!lastDraw')); assert.equal(t.window.eval('activeTab'), 'draw');
  });

  test('a draw of an order has three steps', async () => {
    const c = await boot(); c.$('btn-test-draw').click(); c.$('opt-format').value = 'order'; c.$('opt-format').dispatchEvent(new c.window.Event('change', { bubbles: true })); type(c, 'gen-players', 'Ann\nBob\nCy');
    assert.ok(!shown(c, 'tab-play')); c.$('tab-draw').click(); c.$('btn-next').click(); await H.waitFor(() => c.$('next-step').dataset.step === 'post'); await H.copyThrough(c, 'btn-copy-results'); await H.waitFor(() => states(c).startsWith('skipped skipped done'));
  });

  test('the menu says where you are on the site, and the other pages have nothing of a draw but the way back to it', async () => {
    const c = await boot(); assert.deepEqual(now(c), ['btn-all-draws']);
    for (const tab of ['verify', 'challenge', 'names']) { c.$(`tab-${tab}`).click(); assert.deepEqual(now(c), [`tab-${tab}`]); for (const id of ['tabbar', 'next-step', 'btn-back-draw', 'saved-note']) assert.ok(!shown(c, id), `${tab} ${id}`); assert.ok(c.$('tool-note').textContent.trim()); }
    c.$('btn-all-draws').click(); assert.deepEqual(now(c), ['btn-all-draws']);
    const d = await boot(); await H.hostDraw(d, { players: 'Ann\nBob' }); d.$('tab-play').click(); assert.ok(shown(d, 'tabbar')); d.$('tab-verify').click(); assert.match(d.$('btn-back-draw').textContent, /^Back to Ann, Bob$/); d.$('btn-back-draw').click(); assert.equal(d.window.eval('activeTab'), 'play'); assert.deepEqual(now(d), ['btn-all-draws']);
  });

  test('no button looks like an underlined link', async () => {
    const c = await boot(); await H.hostDraw(c, { players: 'Ann\nBob\nCy' }); c.$('tab-play').click();
    for (const b of c.document.querySelectorAll('button, a')) assert.doesNotMatch(b.className, /(?:^|\s)underline(?:\s|$)/, b.textContent.trim());
  });

  test('a button that is being used is never swapped for another', async () => {
    const c = await boot(), b = c.$('btn-next'); b.focus(); H.fillGenerate(c, { players: 'Ann\nBob' }); await H.fetchDrand(c); await H.generate(c);
    assert.equal(c.$('btn-next'), b); assert.equal(c.document.activeElement, b);
  });

  test('the arrow keys reach every step', async () => {
    const c = await boot(), seen = []; c.$('tab-timestamp').focus();
    for (let i = 0; i < 4; i++) { c.document.activeElement.dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); seen.push(c.document.activeElement.id); }
    assert.deepEqual(seen, [...c.document.querySelectorAll('#tabbar button')].map(b => b.id).slice(1).concat('tab-timestamp'));
  });
});

describe('folded options', () => {
  const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
  const text = (c, id) => c.$(`${id}-text`).textContent;

  test('the heading says what is set inside', async () => {
    const c = await boot();
    assert.equal(text(c, 'opt-more'), 'Tiers, stopping early: none set');
    assert.equal(c.$('opt-more').open, false);
    set(c, 'opt-tiers', 'RBY, GSC'); set(c, 'opt-tier-draw', true); set(c, 'opt-left', '4');
    assert.equal(text(c, 'opt-more'), 'Options: RBY, GSC in a drawn order; stops when 4 are left');
    set(c, 'opt-tiers', 'A, B, C, D, E'); assert.match(text(c, 'opt-more'), /^Options: 5 tiers in a drawn order;/);
    set(c, 'opt-format', 'double'); assert.doesNotMatch(text(c, 'opt-more'), /are left/, 'a field that is not used is not in it');
    set(c, 'opt-format', 'teams'); assert.equal(text(c, 'opt-more'), 'Options: stops when 4 are left', 'teams have no tier for each round');
    set(c, 'opt-format', 'teamdouble'); assert.ok(c.$('opt-more').classList.contains('hidden'), 'nothing to set');
    set(c, 'ann-on', true); set(c, 'ann-format', 'bracket');
    assert.equal(text(c, 'ann-more'), 'More settings: tiers, byes, third place, a title match and more');
    set(c, 'ann-length-1', '5'); set(c, 'ann-third', true);
    assert.match(text(c, 'ann-more'), /^Options: First-to-3-wins.* in the final; third place$/);
  });

  test('on Results, and again after the draw is opened from History', async () => {
    const c = await boot(); await H.hostDraw(c, { players: 'Ann\nBob\nCy\nDee\nEve\nFay\nGus\nHal' }); c.$('tab-play').click();
    assert.equal(text(c, 'play-more'), 'Longer sets, third place, a title match: none set');
    set(c, 'play-third', true); assert.equal(text(c, 'play-more'), 'Options: third place');
    const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } });
    later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => /^Opened/.test(later.$('toast').textContent)); later.$('tab-play').click();
    await H.waitFor(() => text(later, 'play-more') === 'Options: third place');
  });

  test('on Verify it names the settings of the post, and opens if one could not be read', async () => {
    const c = await boot(), d = await H.hostDraw(c, { players: 'Ann\nBob\nCy', cap: '0.25' });
    const v = await H.verifierFrom([d.listPost, d.resultsPost]);
    assert.match(text(v, 'ver-more'), /^5\. Format and settings: Single elimination, version 2, 25% byes, First-Come-First-Serve/);
    assert.equal(v.$('ver-more').open, false);
    v.$('btn-clear-verify').click(); assert.match(text(v, 'ver-more'), /50% \[-1\] byes/);
    v.$('ver-paste').value = d.listPost.replace(/.*Maximum bye percentage.*\n/, ''); v.$('btn-fill-post').click();
    assert.equal(v.$('ver-more').open, true, 'the setting to check by hand is in view');
  });
});

describe('how it works', () => {
  test('is a page of its own, and the links to a part of it open that page with the part in view', async () => {
    const c = await boot(), at = () => c.window.eval('activeTab'); c.$('tab-generate').click();
    c.$('panel-generate').querySelector('[data-open-guide]').click();
    assert.equal(at(), 'how'); assert.equal(c.window.location.hash, '#how'); assert.ok(c.$('hash-guide').open); assert.equal(c.document.activeElement, c.$('hash-guide').querySelector('summary'));
    assert.equal(c.document.querySelector('#sitenav [aria-current]').id, 'tab-how');
    c.$('btn-start-new'); assert.equal(c.document.querySelectorAll('#intro').length, 0);
  });
  test('the technical details of each step are in view, with nothing to open first', async () => {
    const c = await boot(), folded = id => { for (let e = c.$(id).parentElement; e; e = e.parentElement) if (e.tagName === 'DETAILS' && !e.open) return true; return false; };
    for (const id of ['tp-output', 'btn-copy-timestamp', 'list-fingerprint', 'policy-fingerprint', 'gen-timestamp', 'gen-drand-seed', 'drand-round-info', 'btn-fetch-drand', 'btn-generate']) assert.equal(folded(id), false, id);
    assert.ok(c.$('tp-output').closest('.grid').contains(c.$('tp-utc-preview')), 'the timestamp stands next to the draw time');
  });
});
