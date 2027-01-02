'use strict';
// The public page with the list of tournaments, against made-up answers of its server.
const { describe, test, after } = require('node:test');
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom'), { waitFor, sleep } = require('./helpers');
const HTML = fs.readFileSync(path.join(__dirname, 'tournaments.html'), 'utf8').replace(/<style id="tailwind">[\s\S]*?<\/style>/, ''), open = [];
after(() => open.forEach(w => w.close()));

const now = Math.floor(Date.now() / 1000), id = n => String(n).padStart(16, '0'), H = 'c'.repeat(64);
const draw = (n, more = {}) => ({ id: id(n), state: 'drawn', draw_time: now - 3600, created: now - 9000, updated: now - 100, version: 1, picture: false, community: '', tournament: '', round: 'Round 1', title: `T${n}`, host: 'Lutra', about: 'single elimination', status: '0 of 7 matches played', winner: '', players: 8, teams: false, format_hash: '', policy_hash: H, format_at: null, list_at: now - 7200, first: {}, other_lists: [], other_formats: [], ...more });
const tournament = (n, title, community, archived, draws, more = {}) => ({ id: id(n), community, title, created: now - 9000, updated: now - n, archived, mine: false, draws, ...more });
async function visit(tournaments, { hash = '', host = null, broken = false } = {}) {
  const asked = [], errors = [], dom = new JSDOM(HTML, { runScripts: 'dangerously', url: 'https://example.test/tournaments.html' + hash, beforeParse(w) {
    w.scrollTo = () => {}; w.addEventListener('error', e => errors.push(e.message));
    w.fetch = async (url, options = {}) => {
      const [, what] = String(url).match(/^tournaments-api\.php\?do=(.+)$/); asked.push([what, options.body && JSON.parse(options.body), options.headers?.['X-PP-Token']]);
      if (broken) return { json: async () => { throw new Error('<html>'); } };
      const one = what.match(/^tournament&id=(.+)$/), list = typeof tournaments === 'function' ? tournaments() : tournaments, found = one && list.find(t => t.id === one[1]);
      const data = what === 'me' ? { status: 200, host } : what === 'list' ? { status: 200, tournaments: list } : one ? found ? { status: 200, tournament: { ...found, draws: found.draws.map(d => ({ names: ['Ann', 'Bob'], verify: 'abc', posts: {}, ...d })) } } : { status: 404, error: 'no' } : { status: 200 };
      return { json: async () => w.JSON.parse(JSON.stringify({ app: 'pokemon-perfect-tournaments', ...data })) };
    };
  } });
  open.push(dom.window);
  const { document } = dom.window, $ = x => document.getElementById(x);
  await waitFor(() => !/^Loading/.test($('message').textContent) || $('message').classList.contains('hidden'), { message: 'the page' });
  return { window: dom.window, document, $, asked, errors, chips: () => [...$('communities').children].map(b => b.textContent), titles: () => [...document.querySelectorAll('#tournaments .t-title')].map(a => a.textContent), shelves: () => [...$('shelves').children].map(b => b.textContent), click: el => el.click() };
}
const LIST = [tournament(1, 'Winter Cup', 'Pokémon Perfect', false, [draw(1), draw(11, { round: 'Final' })]), tournament(2, 'Summer Cup', 'pokémon perfect', true, [draw(2, { state: 'finished', winner: 'Ann' })]), tournament(3, 'Smogon Tour', 'Smogon', false, [draw(3, { state: 'listed', draw_time: now + 7200 })]), tournament(4, 'Sooner', 'Smogon', false, [draw(4, { state: 'announced', draw_time: now + 1500, players: 0 })])];

describe('the list', () => {
  test('communities are filters with their number of tournaments, and the one in use has a cross to take it off', async () => {
    const p = await visit(LIST);
    assert.match(p.$('tournaments').textContent, /8 players, 2 draws/);
    assert.deepEqual(p.chips(), ['Pokémon Perfect (2 tournaments)', 'Smogon (2 tournaments)']); assert.deepEqual(p.shelves(), ['Current (3)', 'Archive (1)']);
    p.click(p.$('communities').children[0]); assert.deepEqual(p.chips(), ['Pokémon Perfect (2 tournaments)×']); assert.deepEqual(p.titles(), ['Winter Cup']); assert.deepEqual(p.shelves(), ['Current (1)', 'Archive (1)']);
    assert.match(p.$('communities').children[0].getAttribute('aria-label'), /Show all communities/); assert.equal(p.document.activeElement, p.$('communities').children[0]);
    p.click(p.$('communities').children[0]); assert.equal(p.chips().length, 2); assert.equal(p.titles().length, 3);
  });
  test('whichever draw comes next is first, and the archive has its own shelf', async () => {
    const p = await visit(LIST); assert.deepEqual(p.titles(), ['Sooner', 'Smogon Tour', 'Winter Cup']); assert.match(p.$('tournaments').textContent, /Draw in 25 minutes/); assert.match(p.$('tournaments').textContent, /Players posted, draw in 2 hours/);
    p.click(p.$('shelves').children[1]); assert.deepEqual(p.titles(), ['Summer Cup']); assert.match(p.$('tournaments').textContent, /Winner: Ann/); assert.equal(p.$('shelves').children[1].getAttribute('aria-pressed'), 'true');
  });
  test('search goes by titles, winners and hosts, and says when nothing fits', async () => {
    const p = await visit(LIST), type = v => { p.$('search').value = v; p.$('search').dispatchEvent(new p.window.Event('input')); };
    type('winter'); assert.deepEqual(p.titles(), ['Winter Cup']); type('ann'); assert.deepEqual(p.shelves(), ['Current (0)', 'Archive (1)']); assert.match(p.$('empty').textContent, /1 tournament in the archive/); type('zzz'); assert.match(p.$('empty').textContent, /match your search/);
  });
  test('an empty list and a broken server say so', async () => {
    assert.match((await visit([])).$('empty').textContent, /No tournaments have been published yet/);
    const p = await visit([], { broken: true }); assert.match(p.$('message').textContent, /could not be loaded/); assert.ok(!p.$('message').classList.contains('hidden'));
  });
});

describe('around the list', () => {
  test('tournaments without a community keep their filter too, and a slow list does not cover a tournament', async () => {
    const list = [...LIST, tournament(7, 'Lone', '', false, [draw(7)])], p = await visit(list), go = async h => { p.window.location.hash = h; await sleep(30); };
    p.click([...p.$('communities').children].find(b => /^Other/.test(b.textContent))); assert.deepEqual(p.titles(), ['Lone']); await go(`#${id(7)}`); await go(''); assert.deepEqual(p.titles(), ['Lone']);
    const real = p.window.fetch; p.window.fetch = async (...a) => { if (/do=list/.test(a[0])) await sleep(80); return real(...a); };
    await go(''); p.window.location.hash = `#${id(1)}`; await sleep(20); p.window.location.hash = ''; await sleep(20); await go(`#${id(1)}`); await sleep(120); assert.ok(p.$('list').classList.contains('hidden')); assert.ok(!p.$('detail').classList.contains('hidden'));
  });
  test('a removal that was refused says so', async () => {
    const p = await visit([{ ...LIST[0], mine: true }], { hash: `#${id(1)}`, host: { name: 'L', token: 't' } }), real = p.window.fetch; p.window.fetch = async (...a) => /do=remove/.test(a[0]) ? { json: async () => ({ app: 'pokemon-perfect-tournaments', status: 401, error: 'no' }) } : real(...a);
    const b = [...p.document.querySelectorAll('#detail button')].find(x => x.textContent === 'Take it off the list'); b.click(); b.click(); await sleep(20); assert.match(b.textContent, /did not work/);
  });
});

describe('one tournament', () => {
  test('its stages are there, the newest first, with a link to check each', async () => {
    const p = await visit(LIST, { hash: `#${id(1)}` }), heads = [...p.document.querySelectorAll('#detail h3')].map(h => h.textContent); assert.deepEqual(heads, ['Final', 'Round 1']);
    assert.equal(p.document.querySelector('#detail section a').getAttribute('href'), `pairings.html#t=${id(1)}.${id(11)}`); assert.match(p.$('detail').textContent, /Player list published.*, an? hour before|60 minutes before the draw/); assert.match(p.$('detail').textContent, /Players \(2\)AnnBob/);
  });
  test('it does not claim more than it can show about the time of the list', async () => {
    const late = tournament(5, 'Late', 'X', false, [draw(5, { list_at: now - 60, other_lists: [{ hash: 'd'.repeat(64), at: now - 7200 }] })]), p = await visit([late], { hash: `#${id(5)}` }), text = p.$('detail').textContent;
    assert.match(text, /after the draw time\. So this site cannot show that it was posted in time/); assert.match(text, /Another player list was published .* and then replaced after the draw time\. Its fingerprint was d{64}/);
  });
  test('four steps say how far a draw is, and whatever speaks against it stands in view', async () => {
    const look = async more => { const p = await visit([tournament(1, 'Cup', 'PP', false, [draw(1, more)])], { hash: `#${id(1)}` }); return { steps: [...p.$('detail').querySelectorAll('.step')].map(x => x.dataset.state).join(' '), now: p.$('detail').querySelector('[aria-current="step"] .step-name')?.textContent, box: p.$('detail').querySelector('.road-box').textContent, facts: p.$('detail').querySelector('.stage > dl')?.textContent || '', ...(p.$('detail').querySelector('.text-amber-700') ? { against: p.$('detail').querySelectorAll('.text-amber-700').length } : {}) }; };
    const waiting0 = await look({ state: 'announced', draw_time: now + 7200, list_at: null, status: '' }); assert.ok(waiting0.facts.includes(`Unix timestamp${now + 7200}`)); assert.match(waiting0.facts, /drand quicknet round \d{8}/);
    assert.deepEqual(await look({ state: 'announced', draw_time: now + 7200, list_at: null, status: '' }), { steps: 'done now later later', now: 'Players', box: 'Draw in 2 hours', facts: waiting0.facts });
    const waiting = await look({ state: 'listed', draw_time: now + 7200, list_at: now, status: '' }); assert.deepEqual([waiting.steps, waiting.now], ['done done now later', 'Draw']); assert.match(waiting.box, /The player list was published 2 hours before the draw/);
    assert.equal((await look({ state: 'playing' })).steps, 'done done done now'); assert.equal((await look({ state: 'finished', winner: 'Ann' })).steps, 'done done done done'); assert.equal((await look({ state: 'drawn', about: 'order', status: '' })).steps, 'done done done');
    for (const bad of [{ list_at: now }, { other_lists: [{ hash: H, at: now - 8000 }] }, { other_formats: [{ hash: H, at: now - 8000 }] }]) { const r = await look(bad); assert.equal(r.against, 1, JSON.stringify(bad)); if (bad.list_at) assert.doesNotMatch(r.box, /before the draw/); }
    const open = await visit([tournament(1, 'Open', 'PP', false, [draw(1, { draw_time: 0, state: 'playing', status: 'Ann leads', about: 'points' })])], { hash: `#${id(1)}` }); assert.equal(open.$('detail').querySelectorAll('.step').length, 0, 'a challenge has no draw'); assert.match(open.$('detail').querySelector('.road-box').textContent, /Ann leads/);
  });

  test('a tournament that was taken off, and one opened by its link after another', async () => {
    const p = await visit(LIST, { hash: `#${id(9)}` }); assert.match(p.$('detail').textContent, /not on the list any more/);
    p.window.location.hash = `#${id(2)}`; await waitFor(() => /Summer Cup/.test(p.$('detail').textContent)); p.window.location.hash = ''; await waitFor(() => !p.$('list').classList.contains('hidden'));
  });
  test('whatever a host wrote stays text', async () => {
    const bad = '<img src=x onerror="window.hacked=1"><b>x</b>', t = tournament(6, bad, bad, false, [draw(6, { round: bad, about: bad, status: bad, host: bad, title: bad, names: [bad], posts: { list: bad, results: bad } })]);
    for (const hash of ['', `#${id(6)}`]) { const p = await visit([t], { hash }); await sleep(20); assert.equal(p.document.querySelectorAll('main img, main b').length, 0); assert.ok(p.document.querySelector('main').textContent.includes(bad)); assert.equal(p.window.hacked, undefined); assert.deepEqual(p.errors, []); }
  });
  test('only the host who published it can move it or take it off, and taking off needs two clicks', async () => {
    const button = (p, text) => [...p.document.querySelectorAll('#detail button')].find(b => b.textContent === text);
    assert.ok(!button(await visit(LIST, { hash: `#${id(1)}` }), 'Move to the archive'));
    const mine = [{ ...LIST[0], mine: true }], p = await visit(mine, { hash: `#${id(1)}`, host: { name: 'Lutra', token: 'tok' } });
    button(p, 'Move to the archive').click(); await sleep(20); assert.deepEqual(p.asked.find(a => a[0] === 'archive'), ['archive', { id: id(1), archived: true }, 'tok']);
    button(p, 'Take it off the list').click(); await sleep(10); assert.ok(!p.asked.some(a => a[0] === 'remove')); button(p, 'Click again to take it off').click(); await sleep(20); assert.deepEqual(p.asked.find(a => a[0] === 'remove'), ['remove', { id: id(11) }, 'tok']);
  });
});

describe('posts with their formatting', () => {
  const helpers = require('./helpers');
  after(helpers.closeAll);
  const opened = async posts => { const p = await visit([tournament(1, 'Cup', 'PP', false, [draw(1, { posts })])], { hash: `#${id(1)}` }); return { p, folds: [...p.document.querySelectorAll('#detail .rich')] }; };
  const ODD = ['*star*', '__under__', '[x](https://evil.test)', '`code`', '<img src=x onerror=alert(1)>', '~~gone~~', 'a||b||c', '1. one', '- dash', '# head', '> quote', 'back\\slash\\', '**', '***', '_', '[8] Bob', 'Ann (<t:1:R>)', 'Team: x'];
  // The same elements with the same text, whatever the two pages call a heading, and wherever a link opens
  const shape = el => el.innerHTML.replace(/<(\/?)h[24][^>]*>/g, '<$1h>').replace(/<a [^>]*href="([^"]*)"[^>]*>/g, '<a href="$1">').replace(/ start="1"/g, '');

  test('the post on the list is the one of the preview, for odd names too', async () => {
    for (const [format, players, marked] of [['bracket', ODD], ['rr', ODD.slice(0, 9)], ['rr', ODD.slice(9)], ['order', ODD], ['swiss', ODD], ['double', ODD.slice(2, 12)], ['teams', ODD.slice(0, 4).map((n, i) => `T${i} ${n.replace(/[:,]/g, '')}: a${i}, b${i}`)]]) {
      const c = await helpers.boot(); await helpers.hostDraw(c, { players: players.join('\n'), format });
      if (format !== 'order') { c.$('tab-play').click(); const m = [...c.window.eval('playState()').matches].find(x => x.open !== false && x.key); c.window.eval('setResult')(m.key, { win: 0, go: null, a: 2, b: 0, t: 0, how: '', at: 0, note: '' }); }
      const docs = { results: c.window.eval('(() => { const s = playState(); return s ? playDoc(s) : null; })()'), pairings: c.window.eval('resultsDoc()'), list: c.$('list-preview')._blocks }, keys = Object.keys(docs).filter(k => docs[k]), { p, folds } = await opened(Object.fromEntries(keys.map(k => [k, c.window.eval('richPost')(docs[k])])));
      assert.equal(folds.length, keys.length); assert.deepEqual(p.errors, []);
      keys.forEach((k, i) => { const t = c.document.createElement('div'); t.innerHTML = c.window.eval('renderDoc')(docs[k], 'html'); assert.equal(shape(folds[i]), shape(t), `${format}, ${k}`); });
      assert.equal(p.document.querySelectorAll('#detail :is(img, script, iframe)').length, 0);
      if (docs.results) assert.ok(folds[0].querySelector('strong'), 'the winner stands out');
    }
  });
  test('only web addresses become links, and HTML stays text', async () => {
    const { p, folds: [f] } = await opened({ results: '## Hi\n\n[a](javascript:alert(1)) <script>x</script> <b>no</b> **yes** [b](https://ok.test/x)\n\n**open *never closed' });
    assert.deepEqual([...f.querySelectorAll('a')].map(a => a.getAttribute('href')), ['https://ok.test/x']); assert.equal(p.document.querySelectorAll('#detail :is(script, b)').length, 0); assert.match(f.textContent, /<script>x<\/script> <b>no<\/b> yes/); assert.match(f.textContent, /open never closed/);
  });
  test('what was published before as plain text gets its headings and names of lines', async () => {
    const { folds: [f] } = await opened({ results: 'Final results\n\nCommunity: PP\nSets: First-to-2-wins\n\nRound 1\n\n[1] Flo 2-0 Eve [8]\n[4] Bob 2-0 Dee [5]\n\nFinal\n\n[1] Flo 2-0 Cy [2]' });
    assert.deepEqual([...f.querySelectorAll('h4, h5')].map(h => h.textContent), ['Final results', 'Round 1', 'Final']); assert.deepEqual([...f.querySelectorAll('strong')].map(h => h.textContent), ['Community:', 'Sets:']); assert.equal(f.querySelectorAll('br').length, 2); assert.match(f.textContent, /\[1\] Flo 2-0 Cy \[2\]/);
  });
  test('without a picture the newest post is open, and the players are a list', async () => {
    const { p } = await opened({ list: '## Final player list', announcement: 'Format: x' }); assert.deepEqual([...p.document.querySelectorAll('#detail details')].map(d => [d.querySelector('summary').textContent, d.open]), [['Players (2)', false], ['Player list post', true], ['Format announcement', false]]); assert.equal(p.document.querySelectorAll('.names li').length, 2);
  });
});
