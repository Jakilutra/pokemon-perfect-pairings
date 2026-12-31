'use strict';
// The look of a draw: group colours, grids, pictures, the progress bar and the seal. What they show must be true.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, TS } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const steps = c => [...c.document.querySelectorAll('#progress-steps li')].map(li => li.dataset.state).join(' ');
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

describe('the progress bar', () => {
  test('follows a draw from the announcement to the green check', async () => {
    const c = await boot(), change = id => c.$(id).dispatchEvent(new c.window.Event('change'));
    assert.equal(steps(c), 'next later later later later');
    assert.match(c.$('progress-note').textContent, /Pick a draw time/);
    c.$('btn-copy-announcement').click();
    await H.waitFor(() => steps(c) === 'done next later later later');
    assert.match(c.$('progress-clock').textContent, /^1h|^\d+m/);
    assert.equal(c.document.querySelector('#progress-steps [aria-current="step"]').textContent, '2List posted');
    c.$('btn-tp-use').click();
    c.$('gen-players').value = 'Ann\nBob\nCy'; c.$('gen-players').dispatchEvent(new c.window.Event('input', { bubbles: true }));
    c.$('btn-copy-listpost').click();
    await H.waitFor(() => steps(c) === 'done done next later later');
    await H.fetchDrand(c);
    await H.generate(c);
    assert.equal(steps(c), 'done done done next later');
    c.$('btn-send-to-verify').click();
    assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    assert.equal(steps(c), 'done done done done next');
    // and it is remembered
    const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } });
    later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => steps(later) === 'done done done done next');
    c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click();
    assert.doesNotMatch(steps(c), /done later$|done next$/);
    change('opt-pad');
  });

  test('a check in another tab counts, and deleting the draw from History does not rewrite what happened', async () => {
    const c = await boot();
    await H.hostDraw(c, { players: 'Ann\nBob\nCy' });
    const key = 'pp-history', stored = JSON.parse(c.window.localStorage.getItem(key));
    c.window.localStorage.setItem(key, JSON.stringify(stored.map(d => ({ ...d, verified: true }))));   // what another tab would save
    c.window.dispatchEvent(new c.window.StorageEvent('storage', { key }));
    assert.equal(steps(c), 'missed done done done next');
    const title = c.$('progress-title').textContent;
    c.$('btn-history').click();
    const del = () => c.document.querySelector('#history-list [data-action="delete"]').click();
    del(); del();
    assert.equal(JSON.parse(c.window.localStorage.getItem(key)).length, 0);
    assert.equal(steps(c), 'missed done done done next');
    assert.equal(c.$('progress-title').textContent, title);
    c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click();
    assert.equal(steps(c), 'next later later later later');
  });

  test('steps that were passed over are marked as skipped, not as done', async () => {
    const c = await boot();
    H.fillGenerate(c, { players: 'Ann\nBob\nCy' });
    await H.fetchDrand(c); await H.generate(c);
    assert.equal(steps(c), 'missed missed done next later');
    assert.match(c.$('progress-steps').textContent, /List posted \(skipped\)/);
  });

  test('a check that is not green, or of another draw, does not complete it', async () => {
    const c = await boot();
    await H.hostDraw(c, { players: 'Ann\nBob\nCy\nDee' });
    c.$('btn-send-to-verify').click();
    c.$('ver-listhash').value = '0'.repeat(64);
    assert.doesNotMatch((await H.runVerify(c)).banner, /VERIFIED/);
    assert.equal(c.$('verify-status-banner').querySelector('.seal-check'), null, 'no seal');
    assert.equal(steps(c), 'missed done done next later');
    const other = await H.hostDraw(await boot(), { players: 'Xi\nYu\nZoe' });
    c.$('btn-clear-verify').click();
    c.$('ver-paste').value = [other.listPost, other.resultsPost].join('\n\n'); c.$('btn-fill-post').click();
    assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    assert.ok(c.$('verify-status-banner').querySelector('.seal-check'), 'the seal');
    assert.equal(steps(c), 'missed done done next later', 'the draw on the Generate tab was not the one checked');
  });

  test('an imported draw is not taken as verified, and the bar is on every tab', async () => {
    const c = await boot(), d = await H.hostDraw(c, { players: 'Ann\nBob' });
    const [entry] = JSON.parse(c.window.localStorage.getItem('pp-history'));
    const other = await boot();
    await H.page(other).call('importHistory', JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: [{ ...entry, verified: true }] }));
    assert.equal(JSON.parse(other.window.localStorage.getItem('pp-history'))[0].verified, false);
    const v = await H.verifierFrom([d.listPost, d.resultsPost]);
    for (const tab of ['timestamp', 'generate', 'verify', 'play', 'challenge', 'names']) {
      for (const page of [v, c]) {
        page.$(`tab-${tab}`).click();
        assert.ok(!page.$('progress').closest('.hidden'), tab);
        assert.equal(page.document.querySelectorAll('#progress-steps li').length, 5, tab);
      }
    }
    assert.equal(steps(v), 'next later later later later', 'checking a post of someone else is not a step of a draw of your own');
  });

  test('a step opens the tab where it is done, and keeps the focus', async () => {
    const c = await boot(), buttons = [...c.document.querySelectorAll('#progress-steps button')];
    for (const [i, tab] of ['timestamp', 'generate', 'generate', 'verify', 'play'].entries()) {
      buttons[i].focus(); buttons[i].click();
      assert.equal(c.$(`tab-${tab}`).getAttribute('aria-selected'), 'true', tab);
      assert.equal(c.document.activeElement, buttons[i], 'the step is still there');
    }
    // typing on the form redraws the bar, which must not swap the button that is being pressed
    H.fillGenerate(c, { players: 'Ann\nBob' }); await H.fetchDrand(c); await H.generate(c);
    assert.equal(c.document.querySelectorAll('#progress-steps button')[2], buttons[2]);
    assert.equal(steps(c), 'missed missed done next later');
  });

  test('the arrow keys reach every tab', async () => {
    const c = await boot(), seen = []; c.$('tab-timestamp').focus();
    for (let i = 0; i < 6; i++) { c.document.activeElement.dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); seen.push(c.document.activeElement.id); }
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
    assert.equal(text(c, 'ann-more'), 'Longer sets, tiers, stopping early, third place, a title match: none set');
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

describe('the introduction', () => {
  test('is open on a first visit, folded on the next, and remembers a choice', async () => {
    const first = await boot(), folded = c => c.$('intro').classList.contains('folded');
    assert.equal(folded(first), false);
    const next = await boot({ storage: { 'pp-seen': '1' } });
    assert.ok(folded(next));
    assert.equal(next.$('btn-intro').getAttribute('aria-expanded'), 'false');
    next.$('btn-intro').click();
    assert.equal(folded(next), false);
    assert.equal(folded(await boot({ storage: { 'pp-seen': '1', 'pp-intro': 'show' } })), false);
    const linked = await boot({ storage: { 'pp-seen': '1' } });
    linked.document.querySelector('[data-open-guide]').click();
    assert.equal(folded(linked), false, 'the guide links open it');
    assert.ok(linked.$('hash-guide').open);
  });
});
