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
async function visit(tournaments, { hash = '', host = null, broken = false, publish = null, more = {} } = {}) {
  const asked = [], errors = [], dom = new JSDOM(HTML, { runScripts: 'dangerously', url: 'https://example.test/tournaments.html' + hash, beforeParse(w) {
    w.scrollTo = () => {}; w.addEventListener('error', e => errors.push(e.message));
    w.fetch = async (url, options = {}) => {
      const [, what] = String(url).match(/^tournaments-api\.php\?do=(.+)$/); asked.push([what, options.body && JSON.parse(options.body), options.headers?.['X-PP-Token']]);
      if (broken) return { json: async () => { throw new Error('<html>'); } };
      const one = what.match(/^tournament&id=(.+)$/), list = typeof tournaments === 'function' ? tournaments() : tournaments, found = one && list.find(t => t.id === one[1]);
      const data = more[what] ? more[what](options.body && JSON.parse(options.body)) : what === 'publish' && publish ? publish(JSON.parse(options.body)) : what === 'me' ? { status: 200, host } : what === 'list' ? { status: 200, tournaments: list } : one ? found ? { status: 200, tournament: { ...found, draws: found.draws.map(d => ({ names: ['Ann', 'Bob'], verify: 'abc', posts: {}, ...d })) } } : { status: 404, error: 'no' } : { status: 200 };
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
    assert.deepEqual(p.chips(), ['Pokémon Perfect (2)', 'Smogon (2)']); assert.deepEqual(p.shelves(), ['Current (3)', 'Archive (1)']);
    p.click(p.$('communities').children[0]); assert.deepEqual(p.chips(), ['Pokémon Perfect (2)×']); assert.deepEqual(p.titles(), ['Winter Cup']); assert.deepEqual(p.shelves(), ['Current (1)', 'Archive (1)']);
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

// Part of the post of RBY TB OU Master Tournament 1, as it is on the forum
const OLD_POST = `[CENTER](None) ← [ Part of RBYT OU [URL='https://www.pokemonperfect.com/forums/index.php?threads/a.6593/'][U]Season #1[/U][/URL] & [U]Player Rankings #1[/U] ] → [URL='https://www.pokemonperfect.com/forums/index.php?threads/b.6590/'][U]Master Tournament #2[/U][/URL][/CENTER]
[HEADING=2][ATTACH type="full" width="976px" alt="Tradebacks Master Tournament.png"]1092[/ATTACH][/HEADING]
[HEADING=2][U]Tournament Format[/U][/HEADING]
[LIST]
[*]It will be played in the [Gen 1] Tradebacks OU battle format on [URL='https://play.pokemonshowdown.com/']Pokémon Showdown![/URL]
[*]Single elimination.
[/LIST]
[SPOILER=Signups]
1. [USER=1]Lutra[/USER]
2. [USER=13698]Ortheore[/USER]
3. [USER=36004]PhOS[/USER]
4. [USER=30823]Kanha Greninja[/USER] (substitute)
[/SPOILER]
[SPOILER=Finals Scores]
[B][0.0] Finals:  [/B][5→4→1] [S][USER=36004]PhOS[/USER][/S] [ICODE]2-3[/ICODE] [B][USER=13698]Ortheore[/USER][/B] [2]
[COLOR=rgb(41, 105, 176)][B]Finals–Deadline: Monday October 5th at 06:00AM UTC ([DATE]1791180000[/DATE])[/B][/COLOR]
[/SPOILER]
[SPOILER=Results Table]
[TABLE width="100%"]
[TR]
[th][CENTER]Final Position[/CENTER][/th]
[th][CENTER]Player[/CENTER][/th]
[/TR]
[TR]
[td][CENTER]1st[/CENTER][/td]
[td][CENTER][IMG size="32x32"]https://www.pokemonperfect.com/forums/data/assets/badge.png[/IMG][USER=13698]Ortheore[/USER][/CENTER][/td]
[/TR]
[/TABLE]
[/Spoiler]`;
describe('past tournaments', () => {
  const HOST = { name: 'Lutra', token: 'tok' }, type = (p, id, value) => { p.$(id).value = value; p.$(id).dispatchEvent(new p.window.Event('input', { bubbles: true })); }, press = p => p.$('past-form').dispatchEvent(new p.window.Event('submit', { bubbles: true, cancelable: true }));
  // A list that keeps what is published
  const keeping = (list = []) => ({ list, publish: b => { const at = list.findIndex(t => t.id === b.tournament), t = { id: b.tournament, community: b.summary.community, title: b.summary.tournament, created: 1, updated: now, archived: true, mine: true, draws: [{ ...draw(1), ...b.summary, id: b.id, state: b.state, draw_time: b.draw_time, list_at: null, version: b.version + 1 }] }; if (at < 0) list.push(t); else list[at] = t; return { status: 200, id: b.id, tournament: b.tournament, version: b.version + 1, at: now }; } });
  const opened = async (k, more = {}) => { const p = await visit(() => k.list, { host: HOST, publish: k.publish, hash: '#add', ...more }); await waitFor(() => !p.$('add').classList.contains('hidden'), { message: 'the form' }); return p; };
  const read = async text => { const p = await opened(keeping()); type(p, 'past-post', text); return p; }, value = (p, k) => p.$(`past-${k}`).value;

  test('only a connected host can add one', async () => {
    const p = await visit(LIST, { hash: '#add' }); assert.ok(p.$('btn-add').classList.contains('hidden')); assert.ok(p.$('add').classList.contains('hidden')); assert.ok(!p.$('list').classList.contains('hidden'));
    const h = await visit(LIST, { host: HOST }); assert.ok(!h.$('btn-add').classList.contains('hidden'));
  });

  test('the old forum post is read, corrected, published, and shown with its spoilers still closed', async () => {
    const k = keeping(), p = await opened(k); assert.ok(p.$('past-fields').classList.contains('hidden')); type(p, 'past-post', OLD_POST);
    assert.deepEqual(['title', 'community', 'date', 'winner', 'about', 'host', 'players'].map(f => value(p, f)), ['Master Tournament #1', 'Pokémon Perfect', '2026-10-05', 'Ortheore', 'single elimination', 'Lutra', 'Lutra\nOrtheore\nPhOS\nKanha Greninja']);
    type(p, 'past-title', 'RBY TB OU Master Tournament #1'); type(p, 'past-post', `${OLD_POST}\nmore`); assert.equal(value(p, 'title'), 'RBY TB OU Master Tournament #1', 'what the host wrote stays');
    type(p, 'past-link', 'forum'); press(p); assert.match(p.$('past-problem').textContent, /has to start with https/); type(p, 'past-link', 'https://www.pokemonperfect.com/forums/index.php?threads/a.6578/'); press(p);
    await waitFor(() => p.document.querySelector('#detail .old-post'), { message: 'its page' }); const [what, body, token] = p.asked.find(a => a[0] === 'publish'), d = p.$('detail');
    assert.equal(token, 'tok'); assert.deepEqual([body.state, body.final, body.version, body.draw_time, body.draw, body.picture], ['finished', true, 0, Date.UTC(2026, 9, 5, 12) / 1000, '{"past":true}', '']); assert.deepEqual([body.summary.policy_hash, body.summary.verify, body.summary.winner, body.summary.players], ['', '', 'Ortheore', 4]); assert.match(body.id, /^[0-9a-f]{16}$/); assert.notEqual(body.id, body.tournament);
    assert.match(d.textContent, /RBY TB OU Master Tournament #1 is in the archive\./); assert.match(d.textContent, /Ended on 5 October 2026\. This tournament was not drawn with this tool, so there is no draw to check\./); assert.ok(!/Check this draw|Unix timestamp|Announce|Move back/.test(d.textContent)); assert.equal([...d.querySelectorAll('a')].find(a => a.textContent === 'Open the thread').getAttribute('href'), 'https://www.pokemonperfect.com/forums/index.php?threads/a.6578/');
    const old = d.querySelector('.old-post'); assert.deepEqual([...old.querySelectorAll('details')].map(x => [x.querySelector('summary').textContent, x.open]), [['Signups', false], ['Finals Scores', false], ['Results Table', false]]); assert.equal(old.querySelectorAll('li').length, 2); assert.match(old.querySelector('li').textContent, /^It will be played in the \[Gen 1\] Tradebacks OU/); assert.equal(old.querySelectorAll('table tr').length, 2);
    assert.match(old.textContent, /5 Oct 2026, 06:00 UTC/); assert.ok(!/\[\/?(?:B|USER|URL|TABLE|TD|CENTER|SPOILER|ATTACH|IMG)\b/i.test(old.textContent), old.textContent); assert.equal(old.querySelectorAll('img').length, 1); assert.deepEqual(p.errors, []);
    // In the archive by when it ended, with the newest first
    const q = await visit([...k.list, tournament(2, 'Older', 'Pokémon Perfect', true, [draw(2, { state: 'finished', policy_hash: '', draw_time: 1.6e9, list_at: null })])], {}); q.$('shelves').children[1].click(); assert.deepEqual(q.titles(), ['RBY TB OU Master Tournament #1', 'Older']); assert.match(q.$('tournaments').textContent, /Winner: Ortheore.*ended 5 October 2026/);
  });

  test('can be corrected later, and a tournament with the same name is pointed out', async () => {
    const k = keeping(), p = await opened(k); type(p, 'past-post', OLD_POST); press(p); await waitFor(() => p.document.querySelector('#detail .old-post'), { message: 'its page' });
    [...p.document.querySelectorAll('#detail button')].find(b => b.textContent === 'Edit').click(); assert.equal(value(p, 'post'), OLD_POST); assert.equal(value(p, 'date'), '2026-10-05'); type(p, 'past-winner', 'PhOS'); press(p); await waitFor(() => p.asked.filter(a => a[0] === 'publish').length === 2, { message: 'the change' });
    const [a, b] = p.asked.filter(x => x[0] === 'publish').map(x => x[1]); assert.deepEqual([b.id, b.tournament, b.version, b.summary.winner], [a.id, a.tournament, 1, 'PhOS']); await waitFor(() => /Winner: PhOS/.test(p.$('detail').textContent) && !p.$('detail').classList.contains('hidden'), { message: 'the corrected page' });
    const q = await opened(k); type(q, 'past-post', OLD_POST); press(q); assert.match(q.$('past-problem').textContent, /is in the archive already/); assert.ok(!q.asked.some(x => x[0] === 'publish')); press(q); await waitFor(() => q.asked.some(x => x[0] === 'publish'), { message: 'the second press' });
    const live = await opened(keeping([tournament(1, 'Master Tournament #1', 'Pokémon Perfect', false, [draw(1)])])); type(live, 'past-post', OLD_POST); press(live); press(live); assert.match(live.$('past-problem').textContent, /under way on this list already/); assert.ok(!live.asked.some(x => x[0] === 'publish'));
  });

  test('says what is missing, and what the server has against it', async () => {
    const p = await opened({ list: [], publish: () => ({ status: 409, error: 'Changed elsewhere.' }) }), problem = () => p.$('past-problem').textContent; press(p); assert.match(problem(), /Paste the post/); type(p, 'past-post', 'Final results\n\nAnn beat Bob'); assert.match(p.$('past-note').textContent, /formatting is gone/);
    press(p); assert.match(problem(), /Give the tournament a name/); type(p, 'past-title', 'Old Cup'); press(p); assert.match(problem(), /date on which it ended/); type(p, 'past-date', '2031-01-01'); press(p); assert.match(problem(), /still to come/); type(p, 'past-date', '2019-03-04'); press(p); await waitFor(() => /Changed elsewhere/.test(problem()), { message: 'the answer' }); assert.equal(p.$('btn-past').disabled, false); assert.equal(value(p, 'post'), 'Final results\n\nAnn beat Bob', 'nothing is lost');
  });

  // The scores of Master Tournament 1: a substitute in a bye's place, a walkover, a score that was decided by the host, and a third-place match
  const SCORES = `[SPOILER=Round 1 Matchups/Replays]\n[1] [USER=1]Lutra[/USER] vs ([USER=3]Kanha Greninja[/USER]) [S]bye[/S] [8]\n[[B]Replays[/B]: [URL='https://replay.test/1']1[/URL]]\n[/SPOILER]\n[SPOILER=Round 1 Scores]\n[B][0.0][/B] [1] [S][USER=1]Lutra[/USER][/S] [ICODE]2-1-3[/ICODE] ([B][USER=3]Kanha Greninja[/USER][/B]) [S]bye[/S] [8]\n[B][3.0][/B] [4] [S][USER=4]Goosekhan[/USER][/S] [ICODE]0-3[/ICODE]  [B][USER=5]PhOS[/USER][/B] [5]\n[B][1.0][/B] [2] [B][USER=6]Ortheore[/USER][/B] [ICODE]*W2-0[/ICODE] [S][USER=7]Ryzzantheguy[/USER][/S]  [7]\n[B][2.0][/B] [3] [B][USER=8]Soda[/USER][/B] [ICODE]3-1[/ICODE] [S][USER=9]Bandito[/USER][/S] [6]\n[/SPOILER]\n[SPOILER=Round 2 Scores]\n[B][0.0][/B] [7→1] [S][USER=3]Kanha Greninja[/USER][/S] [ICODE]0-3[/ICODE] [B][USER=5]PhOS[/USER] [/B][5→4]\n[B][1.1][/B] [2] [B][USER=6]Ortheore[/USER][/B] [ICODE]3-0[/ICODE] [S][USER=8]Soda[/USER][/S] [3]\n[/SPOILER][SPOILER=Finals Scores]\n[B][0.0] Finals:  [/B][5→4→1] [S][USER=5]PhOS[/USER][/S] [ICODE]2-3[/ICODE] [B][USER=6]Ortheore[/USER][/B] [2]\n[B][1.1] Bronze: [/B][3] [B][USER=8]Soda[/USER][/B] [ICODE]*A-0[/ICODE] [S][USER=3]Kanha Greninja[/USER][/S] [7→1→4] (Kanha Greninja stopped replying)\n[/SPOILER]\n[TABLE]\n[TR]\n[td]1st[/td]\n[td][USER=6]Ortheore[/USER][/td]\n[td][B]F: [/B]Won 3-2 vs [USER=5]PhOS[/USER][/td]\n[/TR]\n[/TABLE]`;
  const tree = m => m && `(${m.feeds.map((f, i) => f ? tree(f) : m.names[i]).join(' ')} ${m.names[m.win]})`;
  test('the bracket is drawn from the scores in the post, and stays closed until it is opened', async () => {
    const k = keeping(), p = await opened(k); type(p, 'past-post', SCORES); const b = p.window.eval('pastBracket')(SCORES);
    assert.equal(tree(b.final), '(((Lutra Kanha Greninja Kanha Greninja) (Goosekhan PhOS PhOS) PhOS) ((Ortheore Ryzzantheguy Ortheore) (Soda Bandito Soda) Ortheore) Ortheore)'); assert.deepEqual([b.champion, b.rounds, b.third.names[b.third.win], b.final.scores.join('-'), b.third.scores.join('-')], ['Ortheore', 3, 'Soda', '2-3', '*A-0']);
    assert.ok(p.$('past-bracket').querySelector('svg')); assert.equal(value(p, 'winner'), 'Ortheore'); assert.equal(value(p, 'players').split('\n').length, 8); type(p, 'past-title', 'Old'); type(p, 'past-date', '2020-01-02'); press(p); await waitFor(() => p.document.querySelector('#detail svg[role="img"]'), { message: 'the bracket' });
    const fold = p.document.querySelector('#detail svg[role="img"]').closest('details'); assert.equal(fold.open, false); assert.equal(fold.querySelector('summary').textContent, 'Bracket'); assert.match(fold.textContent, /Round 1.*Final.*Third place/s); assert.deepEqual(p.errors, []);
  });
  test('without the scores of a single elimination bracket there is none, and never a wrong one', async () => {
    const p = await read('Final results'), b = p.window.eval('pastBracket'); assert.match(p.$('past-bracket').textContent, /^No bracket: this needs the score of every match/);
    for (const [why, text] of Object.entries({ 'one match': 'Ann 3-1 Bob', 'a round robin': 'Ann 3-1 Bob\nBob 3-0 Cy\nAnn 3-2 Cy', 'two lives': '[1] Ann 3-1 Bob [2]\n[3] Cy 3-1 Dee [4]\nAnn 3-0 Cy\nBob 3-0 Dee\nBob 3-2 Cy\nAnn 3-1 Bob', 'a match is missing': '[1] Ann 3-1 Bob [4]\n[2] Cy 3-1 Dee [3]', 'a tie': '[1] Ann 1-1 Bob [4]\n[2] Cy 3-1 Dee [3]\n[1] Ann 3-1 Cy [2]', 'only numbers from Discord': '[1] <@1234567> 3-1 <@1234568> [4]\n[2] <@1234569> 3-1 <@1234560> [3]\n[1] <@1234567> 3-1 <@1234569> [2]' })) assert.equal(b(text), null, why);
    assert.equal(tree(b('[1] Ann 3-1 Bob [4]\n[2] Cy 0-3 Dee [3]\nFinal: Ann 3-1 Dee').final), '((Ann Bob Ann) (Cy Dee Dee) Ann)'); assert.equal(tree(b('Ann 3-1 Dee\nAnn 3-1 Bob\nCy 0-3 Dee').final), '((Ann Bob Ann) (Cy Dee Dee) Ann)', 'the final first');
    assert.equal(tree(b('[1] Ann 3-1 Bob [4]\n[2] Cy 0-3 Dee [3]\n[1] Ann 3-1 Eve [3→2]').final), '((Ann Bob Ann) (Cy Dee Dee) Ann)', 'Eve came in for Dee');
  });
  test('random tournaments, as five kinds of post, give the bracket that was played', async () => {
    const p = await read('x'), b = p.window.eval('pastBracket'), draws = p.window.eval('pastPicture'); let seed = 11; const rnd = () => (seed = seed * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff, slots = n => { let a = [1]; while (a.length < n) a = a.flatMap(s => [s, a.length * 2 + 1 - s]); return a; }, odd = ['Ann', 'Cy vs Dee', 'Zoë', '[GP]Kim', 'Lu (x)', '-dash-', 'A', 'Bye Bye Birdie', 'x_y_z', '2-1', '狐'];
    for (let k = 0; k < 1000; k++) {
      const n = 3 + Math.floor(rnd() * 38), size = 2 ** Math.ceil(Math.log2(n)), style = k % 5, byes = rnd() < 0.5, esc = s => s.replace(/([\\_*~[\]])/g, '\\$1'), lines = []; let round = slots(size).map(s => s <= n ? { n: odd[(s - 1) * 3 + k % 3] && k % 2 ? odd[(s - 1) * 3 + k % 3] : `Player${s}`, t: String(s), at: null } : { n: `~Bye ${s}`, t: String(s), bye: true, at: null }), lost = [];
      const write = (a, c, sa, sc, win, label) => { const name = (x, i) => style < 2 ? i === win ? `[B][USER=1]${x.n}[/USER][/B]` : `[S][USER=2]${x.n}[/USER][/S]` : style === 2 ? `[USER=1]${x.n}[/USER]` : style === 3 ? i === win ? `**${esc(x.n)}**` : `~~${esc(x.n)}~~` : x.n, score = style < 3 ? `[ICODE]${sa}-${sc}[/ICODE]` : style === 3 ? `\`${sa}-${sc}\`` : `${sa}-${sc}`, tag = t => style === 3 ? `**[${t}]**` : `[${t}]`, head = label ? `${label}: ` : ''; lines.push(`${[`[B][0.0] ${head}[/B]`, `[*][B][1.0][/B] ${head}`, head, `> **[2.1] ${head}** `, head][style]}${tag(a.t)} ${name(a, 0)} ${score} ${name(c, 1)} ${tag(c.t)}${rnd() < 0.2 ? ' (a note, 3-1 here)' : ''}`); };
      while (round.length > 1) { const next = [], out = []; for (let i = 0; i < round.length; i += 2) { const [a, c] = [round[i], round[i + 1]], win = a.bye ? 1 : c.bye ? 0 : rnd() < 0.5 ? 0 : 1, w = win ? c : a, l = win ? a : c, free = a.bye || c.bye, s = [['3', '0'], ['3', '2'], ['*W2', '1'], ['*F²', '0']][Math.floor(rnd() * 4)]; if (!free || byes) write(a, c, ...(free ? win ? ['0', '*W'] : ['*W', '0'] : win ? [s[1], s[0]] : s), win, round.length === 2 ? 'Finals' : ''); next.push({ n: w.n, t: w.t, at: free && !byes ? w.at : `(${a.at || a.n} ${c.at || c.n} ${w.n})` }); out.push(l); } if (round.length === 4) lost = out; round = next; }
      const third = k % 4 === 0 && lost.length === 2 && lost.every(x => !x.bye); if (third) write(lost[0], lost[1], '3', '1', 0, 'Bronze');
      const got = b(lines.join('\n')); assert.ok(got, lines.join('\n')); assert.equal(tree(got.final), round[0].at, lines.join('\n')); assert.equal(got.third?.names[0], third ? lost[0].n : undefined); if (k % 20 === 0) draws(got);
    }
  });

  test('Discord messages keep their headings, and what was hidden stays hidden', async () => {
    const p = await read('[**Master Tournament #2**](<https://discord.com/channels/1/2/3>) ← [ **Finals** ] → Master Tournament #4\n## __RBY TB OU Master Tournament 3 (Brackets): Finals__\n## Finals–Deadline: Monday (<t:1796018400:F>)\n\n__Scores__\n||> **[1.0] Finals: [4→1]** :GoldLevel:@ortheore `3-0` @eniu_14246\n> **[0.0] Bronze: [2→3]** <@137817611470635008> `0-*W` @goosekhan||\n# Congratulations to || <@191046243584180225> ||!');
    assert.equal(value(p, 'title'), 'RBY TB OU Master Tournament 3'); assert.equal(value(p, 'date'), '2026-11-30'); assert.equal(value(p, 'winner'), ''); assert.match(p.$('past-note').textContent, /Discord only gives numbers for 2 mentions/);
    const old = p.$('past-preview').firstChild, hidden = [...old.querySelectorAll('details')]; assert.equal(hidden.length, 2); assert.ok(hidden.every(d => !d.open)); hidden.forEach(d => d.remove()); assert.doesNotMatch(old.textContent, /3-0|ortheore|Gold/); assert.match(old.textContent, /RBY TB OU Master Tournament 3/); assert.match(old.textContent, /30 Nov 2026, 06:00 UTC/);
  });

  test('nothing in a post acts as HTML or calls another site, however broken it is', async () => {
    const bad = "[B]<img src=x onerror=alert(1)>[/B] [URL='javascript:alert(1)']a[/URL] [URL]javascript:alert(2)[/URL] [IMG]https://evil.test/track.png[/IMG] [IMG]javascript:alert(3)[/IMG] [COLOR=red;background:url(https://evil.test)]c[/COLOR] [URL=\"https://ok.test/\" onclick=\"x\"]d[/URL] [USER=1]<script>alert(4)</script>[/USER]";
    const p = await read(bad), box = p.$('past-preview'); assert.equal(box.querySelectorAll('img, script, iframe, [style], [onclick], [onerror]').length, 0); assert.ok([...box.querySelectorAll('a')].every(a => !a.hasAttribute('href') || /^https:\/\//.test(a.getAttribute('href')))); assert.ok(box.textContent.includes('<img src=x onerror=alert(1)>')); assert.ok(box.textContent.includes('<script>alert(4)</script>'));
    // Any order of tags, closed or not
    const tags = ['[B]', '[/B]', '[LIST]', '[*]', '[/LIST]', '[SPOILER=x]', '[/SPOILER]', '[TABLE]', '[TR]', '[TD]', '[/TD]', '[/TABLE]', '[QUOTE]', '[/QUOTE]', '[', ']', '\n', 'word ', '[Gen 1]', '[HEADING=2]', '[/HEADING]', '[URL=https://ok.test]', '[/URL]', '[ISPOILER]', '[/ISPOILER]', '[IMG]', '[/IMG]', '[DATE]1[/DATE]']; let seed = 7; const next = n => (seed = seed * 1103515245 + 12345 & 0x7fffffff) % n;
    for (let i = 0; i < 400; i++) { const text = '[B]' + Array.from({ length: 30 }, () => tags[next(tags.length)]).join(''), words = (text.match(/word /g) || []).length, el = p.window.eval('oldPost')(text); assert.equal((el.textContent.match(/word/g) || []).length, words, text); p.window.eval('readPast')(text); }
  });
});

describe('backups', () => {
  const HOST = { name: 'Lutra', token: 'tok' }, gone = (n, more = {}) => ({ draw: String(n).repeat(16), owner: 7, tournament: 'a'.repeat(16), community: 'Pokémon Perfect', title: 'Winter Cup', round: '', of: 1, less: [], ...more }), file = (id, more = {}) => ({ id, made: now - 3600 * id, tournaments: 3, draws: 3, seen: 0, gone: [], ...more });
  const page = (rows, more = {}, options = {}) => visit([tournament(1, 'Spring Cup', 'Pokémon Perfect', false, [draw(1)])], { host: HOST, more: { backups: () => ({ status: 200, backups: rows }), ...more }, ...options });

  test('nothing of it shows to visitors, or where the server file is an older one', async () => {
    for (const p of [await page([file(1, { gone: [gone(1)] })], {}, { host: null, hash: '#backups' }), await page([], { backups: () => ({ status: 404, error: 'There is nothing here.' }) }, { hash: '#backups' })]) { assert.ok(p.$('btn-backups').classList.contains('hidden')); for (const id of ['gone', 'backups']) assert.ok(p.$(id).classList.contains('hidden'), id); assert.ok(!p.$('list').classList.contains('hidden')); }
  });

  test('says what is gone, once for a whole tournament, and what has less in it, as text', async () => {
    const asked = [], p = await page([file(1), file(30, { gone: [gone(1), gone(2), gone(3, { tournament: 'b'.repeat(16), title: '<b>Cup</b>', round: '2', of: 2 }), gone(4, { title: 'Old', less: ['The winner was Ann and is now Bob'] })] }), file(60, { seen: 5, gone: [gone(9)] })], { putback: b => { asked.push(['putback', b]); return { status: 200 }; }, seen: b => { asked.push(['seen', b]); return { status: 409, error: 'Not now.' }; } });
    const box = p.$('gone'), rows = [...box.querySelectorAll('li')]; assert.ok(!box.classList.contains('hidden')); assert.deepEqual(rows.map(r => r.firstChild.textContent), ['Winter Cup (2 draws) in Pokémon Perfect', '<b>Cup</b>, round 2 in Pokémon Perfect', 'Old: The winner was Ann and is now Bob.']); assert.equal(box.querySelectorAll('h3').length, 1); assert.match(box.textContent, /^Deleted since the backup of \d+ \w+ \d{4}/);
    assert.deepEqual(rows.map(r => r.querySelector('button').textContent), ['Put it back', 'Put it back', 'Put the old one back']); rows[0].querySelector('button').click(); await waitFor(() => asked.length === 1, { message: 'the request' }); assert.deepEqual(asked[0], ['putback', { backup: 30, draws: ['1'.repeat(16), '2'.repeat(16)] }]);
    await sleep(20); [...p.$('gone').querySelectorAll('button')].find(b => b.textContent === 'This was on purpose').click(); await waitFor(() => /Not now\./.test(p.$('gone').textContent), { message: 'the answer' });
  });

  test('a backup that stopped is pointed out, and without any it says how to start', async () => {
    const p = await page([file(1, { made: now - 4 * 86400 })]); assert.match(p.$('gone').textContent, /last automatic backup was 4 days ago/); assert.ok(!p.$('gone').classList.contains('hidden'));
    const q = await page([], {}, { hash: '#backups' }); assert.ok(!q.$('backups').classList.contains('hidden')); assert.match(q.$('backup-last').textContent, /makes no backups yet.*php tournaments-api\.php setup/); assert.ok(q.$('backup-kept').classList.contains('hidden')); assert.ok(q.$('gone').classList.contains('hidden'));
  });

  test('an import only brings what is not there or older there, and says if the times could not be confirmed', async () => {
    const sent = [], p = await page([file(1)], { import: b => { sent.push(b); return { status: 200, result: 'added', trusted: false }; } }, { hash: '#backups' }), entry = (id, updated) => ({ id, updated, log: [] }), t = (n, draws) => ({ id: String(n).repeat(16), title: `Cup ${n}`, draws }), have = draw(1);
    const choose = async text => { Object.defineProperty(p.$('import-file'), 'files', { configurable: true, value: [{ text: async () => text }] }); p.$('import-file').dispatchEvent(new p.window.Event('change')); await sleep(20); return p.$('import-text').textContent; }, data = tournaments => JSON.stringify({ app: 'pokemon-perfect-public-draws', format: 1, tournaments });
    for (const bad of ['', 'x', '[]', '{"app":"other"}', data('x')]) { assert.match(await choose(bad), /not a file with public draws/); assert.ok(p.$('btn-import').classList.contains('hidden')); }
    assert.match(await choose(data([t(1, [entry(have.id, 1)])])), /1 tournament in this file\. All of them are on the list already\./);
    assert.match(await choose(data([t(1, [entry(have.id, 1)]), t(2, [entry('2'.repeat(16), 1), entry('3'.repeat(16), 1)]), t(4, [entry(have.id, 9e9)])])), /3 tournaments in this file\. 1 tournament not on the list: Cup 2\. 1 tournament with something newer or missing\./);
    p.$('btn-import').click(); await waitFor(() => /^Done/.test(p.$('import-text').textContent), { message: 'the import' }); assert.deepEqual(sent.map(b => [b.tournament.title, b.draw.id, 'draws' in b.tournament]), [['Cup 2', '2'.repeat(16), false], ['Cup 2', '3'.repeat(16), false], ['Cup 4', have.id, false]]); assert.match(p.$('import-text').textContent, /2 tournaments imported\. This server could not confirm the times/); assert.deepEqual(p.errors, []);
  });
});
