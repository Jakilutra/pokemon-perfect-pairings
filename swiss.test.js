'use strict';
// Swiss: one round at a time, paired from the points so far.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED } = H;
after(H.closeAll);
afterEach(() => H.closeOld(3));

const sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const names = (n, p = 'P') => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]');
const rnd = mulberry32(1998), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const visible = (c, id) => !c.$(id).classList.contains('hidden');
const settle = () => H.sleep(40);
const swissOpts = (s, more = {}) => ({ version: 2, format: 'swiss', swiss: { round: 1, rounds: 5, points: '', met: '', byes: '', ...s }, ...more });

// Step 14 of the guide, written from its words, by trying every way to pair up everybody
function fromGuide(randomness, players, { points, met, byes }) {
  const n = players.length, P = points ? points.split(',').map(Number) : players.map(() => 0), had = new Set(byes ? byes.split(',').map(Number) : []), knows = new Set(met ? met.split(',') : []);
  let all = players.map((_, i) => i + 1), bye = null;
  if (n % 2) {
    const free = all.filter(i => !had.has(i)), pool = free.length ? free : all, least = Math.min(...pool.map(i => P[i - 1]));
    bye = pool.filter(i => P[i - 1] === least).map(i => [sha(`swiss|${randomness}|bye|${i}`), i]).sort()[0][1];
    all = all.filter(i => i !== bye);
  }
  let best = null;
  const less = (a, b) => a[0] !== b[0] ? a[0] < b[0] : Math.abs(a[1] - b[1]) > 1e-9 ? a[1] < b[1] : a[2] < b[2];
  const number = new Map(); for (const i of all) for (const j of all) if (i < j) number.set(`${i}-${j}`, BigInt('0x' + sha(`swiss|${randomness}|${i}|${j}`).slice(0, 16)));
  const go = (left, pairs, sum) => {
    if (!left.length) { if (!best || less(sum, best.sum)) best = { sum, pairs }; return; }
    const [i, ...rest] = left;
    for (const j of rest) go(rest.filter(x => x !== j), [...pairs, [i, j]], [sum[0] + knows.has(`${i}-${j}`), sum[1] + (P[i - 1] - P[j - 1]) ** 2, sum[2] + number.get(`${i}-${j}`)]);
  };
  go(all, [], [0, 0, 0n]);
  const hi = p => Math.max(P[p[0] - 1], P[p[1] - 1]), lo = p => Math.min(P[p[0] - 1], P[p[1] - 1]);
  best.pairs.sort((a, b) => hi(b) - hi(a) || lo(b) - lo(a) || a[0] - b[0]);
  return [...best.pairs.map(([i, j]) => `${players[i - 1]} vs ${players[j - 1]}`), ...(bye ? [`Bye: ${players[bye - 1]}`] : [])];
}

describe('the draw of a Swiss round', () => {
  test('GOLDEN: a fixed draw and its policy never change (if this fails, published rounds stop verifying)', async () => {
    const P = page(await boot()), players = names(7), s = { round: 3, rounds: 4, points: '4,2,2,2,1.4,2,2', met: '1-2,1-3,2-5,3-6,4-7', byes: '4,6' };
    const d = await P.plain('computeDeterministicPairings', SEED, [], players, swissOpts(s));
    assert.deepEqual(d.matches, fromGuide(SEED, players, s));
    assert.deepEqual(d.matches, GOLDEN);
    assert.equal(await P.call('drawPolicyHash', [], players, swissOpts(s, { event: {}, rulesHash: 'x' }), 5), sha(`version 2\ncommunity \ntournament \nround \nts 5\nseeded 0\nunseeded 7\n${players.join('\n')}\nformat=swiss\nrounds=4\nround=3\npoints=${s.points}\nmet=${s.met}\nbyes=4,6\nrules=x`));
    assert.equal(await P.call('drawPolicyHash', [], players, swissOpts({}, { event: {} }), 5), sha(`version 2\ncommunity \ntournament \nround \nts 5\nseeded 0\nunseeded 7\n${players.join('\n')}\nformat=swiss\nrounds=5\nround=1\npoints=\nmet=\nbyes=`));
  });

  test('an independent implementation of step 14 gives the same round 500 times, also when rematches cannot be avoided', async () => {
    const P = page(await boot()); let forced = 0, odd = 0;
    for (let i = 0; i < 500; i++) {
      const n = 2 + R(i % 10 ? 7 : 9), players = names(n), randomness = sha(`swiss ${i}`), much = rnd(), met = [], s = { round: 2, rounds: 9 };
      for (let a = 1; a <= n; a++) for (let b = a + 1; b <= n; b++) if (rnd() < much) met.push(`${a}-${b}`);
      Object.assign(s, { points: players.map(() => pick([0, 2, 2, 4, 1.4, 1, 6])).join(','), met: met.join(','), byes: players.flatMap((_, k) => rnd() < 0.4 ? [k + 1] : []).join(',') });
      const d = await P.plain('computeDeterministicPairings', randomness, [], players, swissOpts(s));
      assert.deepEqual(d.matches, fromGuide(randomness, players, s), JSON.stringify(s));
      if (d.rematches) forced++; if (n % 2) odd++;
    }
    assert.ok(forced > 50 && odd > 100, `${forced} ${odd}`);
  });

  test('in round 1 every pairing and every bye is equally likely, and the number of them is right', async () => {
    const P = page(await boot()), chi = async (n, runs) => {
      const seen = new Map(), total = Number(P.call('swissCounts', 0, n, swissOpts({})).total);
      for (let i = 0; i < runs; i++) { const d = await P.call('computeDeterministicPairings', sha(`fair ${n} ${i}`), [], names(n), swissOpts({})), k = [...d.matches].sort().join(); seen.set(k, (seen.get(k) || 0) + 1); }
      assert.equal(seen.size, total); return [[...seen.values()].reduce((s, x) => s + (x - runs / total) ** 2 / (runs / total), 0), total - 1];
    };
    for (const [n, runs] of [[4, 3000], [5, 3000], [6, 4500], [7, 8400]]) { const [x, df] = await chi(n, runs); assert.ok(x < df + 5 * Math.sqrt(2 * df), `${n}: ${x} for ${df}`); }
  });

  test('later on, the order of the list gives nobody an advantage', async () => {
    // Four players with 2 points and three with 0: who floats down, and who has the bye, has to be even
    const P = page(await boot()), s = { round: 2, rounds: 3, points: '2,2,2,0,0,0,0', met: '1-4,2-5,3-6', byes: '7' }, down = [0, 0, 0], bye = [0, 0, 0], runs = 3000;
    for (let i = 0; i < runs; i++) { const d = await P.call('computeDeterministicPairings', sha(`even ${i}`), [], names(7), swissOpts(s)); [...d.pairs].forEach(([a, b]) => { const k = Number(a.slice(1)), l = Number(b.slice(1)); if (k <= 3 && l > 3) down[k - 1]++; }); bye[Number(d.bye.slice(1)) - 4]++; }
    for (const x of [...down, ...bye]) assert.ok(Math.abs(x - runs / 3) < 5 * Math.sqrt(runs * 2 / 9), `${down} ${bye}`);
  });

  test('wrong numbers, seeds and too many players are refused', async () => {
    const P = page(await boot()), no = (players, s, re, seeded = []) => assert.rejects(P.call('computeDeterministicPairings', SEED, seeded, players, swissOpts(s)), re);
    await no(names(4), {}, /no seeds/, ['Z']); await no(names(1), {}, /at least 2/); await no(names(257), {}, /up to 256/); await no(names(4), { round: 6 }, /round has to be/); await no(names(4), { round: 0 }, /round has to be/);
    await no(names(4), { round: 2, points: '2,2,0' }, /points for 3 players/); await no(names(4), { round: 2, points: 'x' }, /Could not read the points/);
    for (const met of ['1-5', '2-1', '1-1', '0-1']) await no(names(4), { round: 2, points: '2,2,0,0', met }, /do not fit/); await no(names(4), { round: 2, points: '2,2,0,0', byes: '5' }, /do not fit/);
  });

  test('a large round is drawn quickly', async () => {
    const P = page(await boot()), n = 128, t = Date.now(), d = await P.call('computeDeterministicPairings', SEED, [], names(n), swissOpts({ round: 4, points: names(n).map((_, i) => 2 * (i % 4)).join(',') }));
    assert.equal(d.pairs.length, 64); assert.ok(Date.now() - t < 20000, `${Date.now() - t} ms`);
  });
});
const GOLDEN = ['P1 vs P7', 'P2 vs P6', 'P3 vs P4', 'Bye: P5'];

const HIT = c => c.window.eval('playState()');
const setResult = (c, m, win, more = {}) => c.window.eval('setResult')(m.key, { win, go: null, a: win === 0 ? 2 : win === 1 ? 0 : 1, b: win === 1 ? 2 : win === 0 ? 0 : 1, t: 0, how: '', at: 0, note: '', ...more });
const playRound = (c, win = () => R(2)) => { for (let i = 0; i < 300; i++) { const m = [...HIT(c).matches].find(x => !x.result && x.known); if (!m) return; setResult(c, m, win(m)); } };
// The page of a host who draws round 1
async function start(players, rounds, setup = {}) {
  const c = await boot(); c.$('opt-rounds').value = String(rounds); c.$('opt-rounds').dispatchEvent(new c.window.Event('change'));
  const d = await H.hostDraw(c, { format: 'swiss', players: players.join('\n'), ...setup }); c.$('btn-to-play').click(); return { c, d };
}
async function next(c, { announce = false } = {}) {
  const was = c.$('gen-round').value; c.$('btn-next-round').click(); await H.waitFor(() => c.$('gen-round').value !== was, { message: 'the next round' }); await settle();
  if (announce) { c.$('btn-copy-announcement').click(); await settle(); }
  c.$('gen-timestamp').value = H.TS; c.$('gen-timestamp').dispatchEvent(new c.window.Event('input')); await settle();
  await H.fetchDrand(c); const listPost = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); const resultsPost = await H.copyThrough(c, 'btn-copy-results'); c.$('btn-to-play').click();
  return { listPost, resultsPost };
}
const verify = async (posts, change) => { const v = await H.verifierFrom(posts, change), r = await H.runVerify(v); return r.banner || r.toast; };

describe('a whole Swiss tournament', () => {
  for (const fmt of ['md', 'bb']) test(`from round 1 to the winner: every round verifies, nobody meets twice or has two byes (${fmt})`, async () => {
    const { c, d } = await start(names(11), 4, { fmt }); let posts = d;
    assert.match(d.listPost, /Swiss round:(?:\*\*|\[\/B\]) 1 of 4/); assert.doesNotMatch(d.listPost, /Standings before|Bracket:|percentage:/); assert.doesNotMatch(d.resultsPost, /audit/i);
    for (let round = 1; ; round++) {
      assert.match(await verify([posts.listPost, posts.resultsPost]), /VERIFIED/, `round ${round}`);
      const s = HIT(c); assert.deepEqual([s.swiss.round, s.swiss.rounds, s.over], [round, 4, round === 4]);
      assert.equal(visible(c, 'next-round'), round < 4); assert.equal(visible(c, 'stage'), round === 4);
      if (round < 4) assert.match(c.$('next-round-problem').textContent, /5 matches still to be played/);
      playRound(c);
      const g = HIT(c).groups[0].g, met = [...g.rounds].flatMap(r => [...r.matches].map(p => [...p].sort().join())), byes = [...g.rounds].map(r => r.rest);
      assert.equal(new Set(met).size, 5 * round); assert.equal(new Set(byes).size, round);
      if (round === 4) break;
      posts = await next(c); assert.equal(c.$('gen-round').value, String(round + 1)); assert.match(posts.listPost, new RegExp(`Swiss round:(?:\\*\\*|\\[/B\\]) ${round + 1} of 4`)); assert.match(posts.listPost, /P1: \d(?:\.\d)? points?, met/);
    }
    const s = HIT(c), points = [...s.groups[0].table].map(r => c.window.eval('RANKINGS').setPoints.value(r)); assert.equal(points.reduce((a, b) => a + b), 4 * 12, 'two points per match and per bye');
    assert.deepEqual(points, [...points].sort((a, b) => b - a)); assert.equal(stored(c).length, 4); assert.equal(s.complete, true);
    const post = c.window.eval(`renderDoc(playDoc(playState()), 'md')`); assert.match(post, /Final results/); assert.match(post, /Standings after round 4 of 4/); assert.match(post, /\*\*Round 4\*\*/); assert.doesNotMatch(post, /\*\*Round 3\*\*/); assert.match(post, /has the bye/);
  });

  test('the numbers that are committed for the next round are right: ties, walkovers, diagonal points, a substitute and someone who leaves', async () => {
    const { c } = await start(['Ann', 'Bob', 'Cy', 'Dee', 'Eve', 'Flo', 'Gus'], 5);
    c.$('ranking-diagonal').checked = true; c.$('ranking-diagonal').dispatchEvent(new c.window.Event('change', { bubbles: true }));
    const [m1, m2, m3] = [...HIT(c).matches], bye = HIT(c).groups[0].g.rounds[0].rest, who = m => [...m.ids];
    setResult(c, m1, null); setResult(c, m2, 0, { a: 0, b: 0, how: 'A' }); setResult(c, m3, 1);
    const [gone, sub] = [who(m3)[0], who(m1)[0]], log = (id, inn, kept) => ({ at: 9, id, out: id, in: inn, kept, void: false, late: false, note: '' });
    c.window.eval('saveResults')(d => ({ log: [log(gone, '', [m3.key]), log(sub, 'Zoe', [m1.key])] }));
    const list = ['Ann', 'Bob', 'Cy', 'Dee', 'Eve', 'Flo', 'Gus'].filter(n => n !== gone).map(n => n === sub ? 'Zoe' : n), value = { [who(m1)[0]]: 1, [who(m1)[1]]: 1, [who(m2)[0]]: 1.4, [who(m2)[1]]: 0, [who(m3)[1]]: 2, [bye]: 2 };
    const p = await next(c), s = stored(c).find(x => x.swiss.round === 2).swiss, id = n => n === 'Zoe' ? sub : n;
    assert.equal(c.$('gen-players').value, list.join('\n'));
    assert.deepEqual(s.points.split(',').map(Number), list.map(n => value[id(n)]));
    assert.deepEqual(s.met.split(',').sort(), [m1, m2].map(m => who(m).map(n => list.findIndex(x => id(x) === n) + 1).sort((a, b) => a - b).join('-')).sort());
    assert.equal(Number(s.byes), list.indexOf(bye) + 1);
    assert.match(await verify([p.listPost, p.resultsPost]), /VERIFIED/);
    // The table goes on: the results of round 1 are still there, with the old name in the match and the new one in the table
    const g = HIT(c); assert.equal([...g.groups[0].table].length, 7); assert.ok([...g.groups[0].table].some(r => r.name === 'Zoe')); assert.equal([...g.groups[0].table].at(-1).id, gone); assert.ok([...g.matches].find(m => m.key === m1.key).sides.includes(sub));
    assert.equal(c.$('ranking-diagonal').checked, true, 'the rules go on too');
    playRound(c); assert.equal(visible(c, 'next-round'), true); assert.equal(c.$('next-round-problem').textContent, '');
  });

  test('the table: a bye is a win with its battles, opponents\' points, and head-to-head only between players who all met', async () => {
    const P = page(await boot()), r = (win, a, b) => ({ win, go: null, a, b, t: 0, how: '', at: 0, note: '' }), rank = plain(P.get('SWISS_RANKING'));
    const g = { letter: 'A', swiss: true, total: 3, players: ['A', 'B', 'C', 'D', 'E'], rounds: [{ matches: [['A', 'B'], ['C', 'D']], rest: 'E' }, { matches: [['A', 'C'], ['B', 'E']], rest: 'D' }] };
    const res = { 'A.1.1': r(0, 2, 1), 'A.1.2': r(0, 2, 0), 'A.2.1': r(1, 0, 2), 'A.2.2': r(0, 2, 0) }, t = [...P.call('standings', g, res, [], rank).table], by = Object.fromEntries(t.map(x => [x.id, x])), v = (id, k) => P.get('RANKINGS')[k].value(by[id]);
    assert.deepEqual(['A', 'B', 'C', 'D', 'E'].map(x => v(x, 'setPoints')), [2, 2, 4, 2, 2]);
    assert.deepEqual(['A', 'B', 'C', 'D', 'E'].map(x => v(x, 'opponents')), [6, 4, 4, 4, 2]);
    assert.equal(v('E', 'battlePoints'), 4); assert.deepEqual(t.map(x => x.id).slice(0, 2), ['C', 'A']); assert.equal(P.call('recordText', by.E, false), '1–1');
    // A, B, D and E have 2 points. A beat B, but not all of them have met, so head-to-head does not count
    assert.equal(t.find(x => x.id === 'A').level, false);
    const h2h = [...P.call('standings', g, res, [], [{ id: 'setPoints', on: true }, { id: 'headToHead', on: true }]).table]; assert.ok(h2h.slice(1).every(x => x.level));
  });

  test('an announced round survives a reload, and goes on where it was', async () => {
    const { c } = await start(names(6), 3); playRound(c);
    c.$('btn-next-round').click(); await H.waitFor(() => c.$('gen-round').value === '2'); await settle(); c.$('btn-copy-announcement').click(); await settle();
    const waiting = stored(c).find(d => /^announced/.test(d.id)); assert.equal(waiting.waiting.swiss.round, 2);
    const later = await boot({ storage: Object.fromEntries(Object.entries(c.window.localStorage)) }); await later.window.eval('openSavedDraw')(waiting.id); await settle();
    assert.equal(later.$('opt-format').value, 'swiss'); assert.match(later.$('group-plan').textContent, /Round 2 of 3 · 3 matches · everyone plays/); assert.match(later.$('opt-swiss-points').textContent, /^2 points: .*0 points: /);
    later.$('gen-timestamp').value = H.TS; later.$('gen-timestamp').dispatchEvent(new later.window.Event('input')); await settle(); await H.fetchDrand(later); const list = await H.copyThrough(later, 'btn-copy-listpost'); await H.generate(later); const res = await H.copyThrough(later, 'btn-copy-results');
    assert.match(await verify([list, res]), /VERIFIED/); later.$('btn-to-play').click(); assert.equal([...HIT(later).groups[0].g.rounds].length, 2); assert.equal([...HIT(later).matches].filter(m => m.result).length, 3);
    // From an export in another browser, with the same posts
    const other = await boot(), file = draws => JSON.stringify({ app: 'pokemon-perfect-pairings', draws }), entry = stored(later).find(d => d.swiss?.round === 2);
    assert.deepEqual(plain(await other.window.eval('importHistory')(file(stored(later).filter(d => d.swiss)))), { added: 2, known: 0, bad: 0 });
    await other.window.eval('openSavedDraw')(entry.id); await H.waitFor(() => other.$('plain-text-output').value); await settle(); assert.equal(other.window.eval('buildResultsPost()'), res); assert.equal([...HIT(other).matches].filter(m => m.result).length, 3);
    // Damaged entries are refused
    for (const swiss of [null, { ...entry.swiss, points: '9,9,9,9,9,9' }, { ...entry.swiss, round: 3 }, { ...entry.swiss, met: '1-99' }, { ...entry.swiss, play: { ids: ['x'], players: ['x'], past: [] } }, { ...entry.swiss, play: { ...entry.swiss.play, past: [{ matches: [['P1', 'nobody']], rest: null }] } }]) {
      const e = await boot(); assert.deepEqual(plain(await e.window.eval('importHistory')(file([{ ...entry, swiss }]))), { added: 0, known: 0, bad: 1 }, JSON.stringify(swiss));
    }
  });

  test('taking someone off the list, or adding a player, keeps everybody else\'s points and opponents', async () => {
    const { c } = await start(names(8), 3); playRound(c, () => 0); c.$('btn-next-round').click(); await H.waitFor(() => c.$('gen-round').value === '2'); await settle();
    const before = plain(c.window.eval('getOptions().swiss')), list = c.$('gen-players').value.split('\n'), set = l => { c.$('gen-players').value = l.join('\n'); c.$('gen-players').dispatchEvent(new c.window.Event('input')); return plain(c.window.eval('getOptions().swiss')); };
    const s = set([...list.slice(1), 'New']), P = before.points.split(','), shift = before.met.split(',').map(p => p.split('-').map(x => x - 1)).filter(p => p.every(x => x > 0)).map(p => p.join('-'));
    assert.deepEqual(s.points.split(','), [...P.slice(1), '0']); assert.deepEqual(s.met.split(','), shift); assert.equal(s.play.ids.at(-1), 'New'); assert.equal(s.play.players.length, 9);
    const mixed = set([...list].reverse()); assert.deepEqual(mixed.points.split(','), [...P].reverse());
    assert.deepEqual(set(list), before);
  });

  const edit = async (c, f) => { c.$('gen-players').value = f(c.$('gen-players').value.split('\n')).join('\n'); c.$('gen-players').dispatchEvent(new c.window.Event('input')); await settle(); };
  const setUp = async (c, round) => { c.$('btn-next-round').click(); await H.waitFor(() => c.$('gen-round').value === String(round)); await settle(); };
  const draw = async (c, ts = H.TS) => { c.$('gen-timestamp').value = ts; c.$('gen-timestamp').dispatchEvent(new c.window.Event('input')); await settle(); await H.fetchDrand(c); const listPost = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); const resultsPost = await H.copyThrough(c, 'btn-copy-results'); c.$('btn-to-play').click(); return [listPost, resultsPost]; };
  const list = c => c.$('gen-players').value.split('\n'), swissNow = c => plain(c.window.eval('getOptions().swiss')), changes = c => c.$('opt-swiss-changes').textContent;

  test('a player taken off the list by hand has left: they are in the log, and do not come back in a later round or in the bracket', async () => {
    const { c } = await start(names(8), 3); playRound(c, () => 0); await setUp(c, 2);
    assert.equal(changes(c), '');
    await edit(c, l => l.filter(n => n !== 'P1')); assert.match(changes(c), /Taken off the list: P1\. They count as having left/); assert.doesNotMatch(changes(c), /New/);
    assert.match(await verify(await draw(c)), /VERIFIED/);
    const log = stored(c).find(d => d.swiss.round === 2).log; assert.deepEqual(log.map(e => [e.id, e.out, e.in, e.void]), [['P1', 'P1', '', false]]); assert.match(c.$('wd-log').textContent, /P1 dropped out, nobody came in/);
    assert.equal([...HIT(c).groups[0].table].at(-1).name, 'P1'); assert.equal(HIT(c).matches.length, 7, 'four matches of round 1 and three of round 2');
    playRound(c, () => 0); await setUp(c, 3);
    assert.deepEqual(list(c), names(8).slice(1)); assert.equal(changes(c), ''); await draw(c); playRound(c, () => 0);
    assert.equal(stored(c).find(d => d.swiss.round === 3).log.length, 1, 'logged once');
    assert.equal(visible(c, 'stage'), true); assert.ok(!/\bP1\b/.test(c.$('stage-players').textContent), 'and they cannot go through');
  });

  test('someone who left can come back with their points, and a new spelling keeps them when it is logged', async () => {
    const { c } = await start(names(8), 4); playRound(c, () => 0); const winner = HIT(c).matches[0].ids[0];
    const first = stored(c)[0].id;
    await setUp(c, 2); await edit(c, l => l.map(n => n === winner ? 'Pikachu' : n)); assert.match(changes(c), new RegExp(`Taken off the list: ${winner}\\..*New, with 0 points: Pikachu\\..*under Results`));
    // What the note says: go back, log it, and set the round up again
    await c.window.eval('openSavedDraw')(first); await H.waitFor(() => c.window.eval('!!lastDraw')); c.$('btn-to-play').click(); await settle();
    const log = async (out, name) => { c.$('wd-open').click(); c.$('wd-out').value = out; c.$('wd-in').value = name ? 'other' : 'none'; c.$('wd-in').dispatchEvent(new c.window.Event('change')); c.$('wd-name').value = name; c.$('wd-form').dispatchEvent(new c.window.Event('submit', { cancelable: true, bubbles: true })); await settle(); assert.equal(c.$('wd-problem').textContent, ''); };
    await log(winner, 'Pikachu'); await setUp(c, 2);
    const at = list(c).indexOf('Pikachu'); assert.equal(list(c).length, 8); assert.equal(swissNow(c).points.split(',')[at], '2'); assert.equal(changes(c), '');
    await edit(c, l => l.filter(n => n !== 'Pikachu')); await draw(c); playRound(c, () => 0);
    await log('Pikachu', 'Pikachu'); assert.match(c.$('wd-log').textContent, /Pikachu came back/);
    await setUp(c, 3); assert.equal(list(c).length, 8); assert.equal(swissNow(c).points.split(',')[list(c).indexOf('Pikachu')], '2');
    assert.ok(swissNow(c).met.split(',').flatMap(p => p.split('-')).includes(String(list(c).indexOf('Pikachu') + 1)), 'and the opponent they had');
  });

  test('drawing a reopened round again keeps the results of the rounds before it', async () => {
    const { c } = await start(names(8), 4); playRound(c, () => 0); await setUp(c, 2); await draw(c); playRound(c, () => 0);
    const second = stored(c).find(d => d.swiss.round === 2), firstRound = Object.fromEntries(Object.entries(second.results).filter(([k]) => k.startsWith('A.1.')));
    await c.window.eval('openSavedDraw')(second.id); await settle(); c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click(); await settle();
    assert.match(await verify(await draw(c, String(Number(H.TS) - 300))), /VERIFIED/);
    const again = stored(c).find(d => d.swiss.round === 2 && d.id !== second.id); assert.equal(Object.keys(firstRound).length, 4); assert.deepEqual(again.results, firstRound); assert.equal(again.bestOf, second.bestOf);
    assert.deepEqual(stored(c).find(d => d.id === second.id).results, second.results, 'the first draw of the round is as it was');
    playRound(c, () => 0); assert.equal(c.$('next-round-problem').textContent, '');
  });

  test('standings lines that cannot be true are not read', async () => {
    const P = page(await boot()), read = l => P.plain('readSwissLines', l, ['A', 'B']);
    assert.deepEqual(await read(['A: 1.4 points, met 2', 'B: 2 points, met 1, had a bye']), { points: '1.4,2', met: '1-2', byes: '2' });
    for (const bad of [['A: 1.45 points', 'B: 2 points'], ['A: x points', 'B: 2 points'], ['A: -1 points', 'B: 2 points'], ['A: 1 point, met 2', 'B: 2 points'], ['A: 1 point, met 1', 'B: 2 points'], ['A: 1 point, met 3', 'B: 2 points'], ['B: 1 point', 'A: 2 points'], ['A: 1 point']]) assert.equal(await read(bad), null, bad.join(' / '));
  });

  test('after the last round the best go on to a bracket', async () => {
    const { c } = await start(names(6), 1); playRound(c); const s = HIT(c); assert.equal(s.over, true); assert.equal(visible(c, 'stage'), true); assert.match(c.$('stage-about').textContent, /The best players go on/); assert.equal(c.$('stage-count-label').textContent, 'Going through');
    c.window.eval('saveResults')(() => ({ order: { A: [...s.groups[0].table].map(r => r.id) } }));
    c.$('stage-count').value = '4'; c.$('stage-count').dispatchEvent(new c.window.Event('change')); c.$('stage-mode').value = 'fixed'; c.$('stage-mode').dispatchEvent(new c.window.Event('change')); assert.equal(visible(c, 'stage-apart-field'), false);
    const top = [...HIT(c).groups[0].table].slice(0, 4).map(r => r.name); c.$('btn-stage').click(); await H.waitFor(() => c.window.eval('lastDraw?.format') === 'bracket'); assert.equal(c.$('gen-seeded').value, top.join('\n')); assert.match(c.$('play-links').textContent, /Back to the Swiss rounds/);
    assert.equal(c.window.eval('swissFrom'), null);
  });

  test('a format announced for Swiss is filled in, committed in every round, and compared', async () => {
    const c = await boot(), set = (id, v) => { const el = c.$(id); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new c.window.Event(el.tagName === 'INPUT' && el.type !== 'checkbox' ? 'input' : 'change', { bubbles: true })); };
    set('ann-on', true); set('ann-tournament', 'Cup'); set('ann-format', 'swiss'); set('ann-rounds', '2'); set('ann-next-kind', 'double'); set('ann-through', '4'); set('ann-sets', '5'); await settle();
    const post = await H.copyThrough(c, 'btn-copy-announcement'); await settle();
    for (const l of ['Format:** Swiss, then double elimination', 'Rounds:** 2', "Ranking:** set points, then opponents' points, then battle points", 'Going through:** 4']) assert.ok(post.includes(l), l); assert.doesNotMatch(post, /Groups:|First-Come-First-Serve percentage:\*\*|same group/);
    c.$('gen-players').value = names(5).join('\n'); set('gen-tournament', 'Cup'); await settle(); assert.deepEqual([c.$('opt-format').value, c.$('opt-rounds').value], ['swiss', '2']);
    c.$('gen-timestamp').value = H.TS; c.$('gen-timestamp').dispatchEvent(new c.window.Event('input')); await settle(); await H.fetchDrand(c); const list = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); const res = await H.copyThrough(c, 'btn-copy-results');
    const banner = await verify([post, list, res]); assert.match(banner, /VERIFIED.*the one committed/); assert.doesNotMatch(banner, /⚠️/);
    c.$('btn-to-play').click(); assert.equal(c.$('play-best-of').value, '5'); playRound(c); const two = await next(c); assert.match(await verify([post, two.listPost, two.resultsPost]), /VERIFIED.*the one committed/); assert.equal(c.$('play-best-of').value, '5'); playRound(c);
    assert.deepEqual([c.$('stage-kind').value, c.$('stage-count').value], ['double', '4']);
  });
});

describe('checking a Swiss round', () => {
  test('changed points, opponents, byes or rounds never get a green pass', async () => {
    const { c } = await start(names(7), 4); playRound(c); const { listPost: L, resultsPost: Q } = await next(c), line = L.match(/\d+\. (P\d+): 2 points, met (\d+)/), bye = L.match(/P\d+: 2 points, had a bye/)[0];
    assert.match(await verify([L, Q]), /VERIFIED/); assert.match(await verify([Q, L]), /VERIFIED/);
    const swap = (p, a, b) => { assert.ok(p.includes(a), a); return p.replace(a, b); };
    for (const list of [swap(L, `${line[1]}: 2 points`, `${line[1]}: 4 points`), swap(L, bye, bye.replace(', had a bye', '')), swap(L, `, met ${line[2]}`, ''), swap(L, 'Swiss round:** 2 of 4', 'Swiss round:** 2 of 5'), swap(L, 'Swiss round:** 2 of 4', 'Swiss round:** 1 of 4'), swap(L, '**Format:** Swiss', '**Format:** round robin'), L.replace(/\*\*Standings before this round\*\*[\s\S]*?\n\n(?=> )/, '')])
      assert.doesNotMatch(await verify([list, Q]), /VERIFIED/);
    assert.doesNotMatch(await verify([L, swap(Q, 'Swiss round:** 2 of 4', 'Swiss round:** 3 of 4')]), /VERIFIED/);
    for (const change of [v => { v.$('ver-swiss-points').value = v.$('ver-swiss-points').value.replace('2', '4'); }, v => { v.$('ver-swiss-byes').value = ''; }, v => { v.$('ver-swiss-rounds').value = '6'; }]) assert.doesNotMatch(await verify([L, Q], change), /VERIFIED/);
    const v = await H.verifierFrom([swap(L, `${line[1]}: 2 points`, `${line[1]}: two points`)]); assert.match(H.toastText(v), /Could not read the standings before this round/);
    const moved = Q.split('\n').filter(l => /^> (?:P\d+ vs|\*\*Bye)/.test(l)); assert.equal(moved.length, 4);
    assert.doesNotMatch(await verify([L, swap(Q, moved.at(-1), '')]), /VERIFIED/, 'the bye is checked too');
    const link = await boot({ hash: Q.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(link)); assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/);
    link.$('ver-paste').value = L; link.$('btn-fill-post').click(); assert.match((await H.runVerify(link)).banner, /VERIFIED/);
    c.$('tab-generate').click(); c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/);
  });

  test('a long round is split for Discord, and verifies from its parts', async () => {
    const { c } = await start(names(70, 'A longer player name '), 3); playRound(c); const { listPost, resultsPost } = await next(c), P = page(c);
    const parts = await (async () => { c.$('tab-generate').click(); return [['list-preview'], ['res-preview']].flatMap(([id]) => [...P.call('postParts', id)]); })();
    assert.ok(parts.length > 4 && parts.every(p => p.length <= 2000)); assert.match(await verify([parts.join('\n\nLutra — Today at 16:00\n\n')]), /VERIFIED/); assert.match(await verify([listPost, resultsPost]), /VERIFIED/);
  });

  test('awkward names: 30 random second rounds verify, and no altered one does', async () => {
    const BITS = ['Ash: 4 points', 'met 3', 'had a bye', 'Bye: Ann', 'Bye:', 'vs', 'vs.', '(a)', '@', '- ', '1. ', '> ', '**', '_', '[B]', '[*]', '# ', 'Swiss round: 9 of 9', 'Standings before this round', ', ', ': 2 points', 'Round 2', 'Version: 2', 'Format: Swiss', '<b>', '日本', '🎮', 'x', 'Ann'];
    let n = 0;
    for (let i = 0; i < 30; i++) {
      H.closeOld(3);
      const tidy = page(await boot()), players = Array.from({ length: 4 + R(5) }, () => tidy.call('parsePlayers', Array.from({ length: 1 + R(3) }, () => pick(BITS)).join(pick(['', ' '])))[0]).filter(Boolean);
      if (players.length < 4 || tidy.call('findDuplicateNames', [], players, true).length || players.some(p => /@(?:everyone|here)|^~bye/i.test(p))) continue;
      const { c } = await start(players, 3, { fmt: pick(['md', 'bb']) }); playRound(c); const { listPost, resultsPost } = await next(c);
      assert.match(await verify([listPost, resultsPost]), /VERIFIED/, JSON.stringify(players));
      const said = await verify([listPost, resultsPost], v => { const l = v.$('ver-claimed').value.split('\n'); [l[0], l[1]] = [l[1], l[0]]; v.$('ver-claimed').value = l.join('\n'); }); assert.doesNotMatch(said, /VERIFIED/); n++;
    }
    assert.ok(n > 15, String(n));
  });

  test('the Name Converter swaps the names in both posts, and they still belong together', async () => {
    const { c } = await start(['Ann', 'Bob', 'Cy', 'Dee', 'Bye'], 3); playRound(c); const { listPost, resultsPost } = await next(c), from = ['Ann', 'Bob', 'Cy', 'Dee', 'Bye'], to = from.map(n => n + 'Forum'), convert = page(c).get('convertPost');
    const bare = p => p.split(/\n+(?:\*\*|\[B\])?Name conversions/)[0], there = [listPost, resultsPost].map(p => bare(convert(p, from, to).text));
    assert.match(there[0], /AnnForum: \d points?/); assert.match(there[1], /Bye:(?:\[\/B\])? \w+Forum/);
    assert.match(await verify(there.map(p => bare(convert(p, to, from).text))), /VERIFIED/);
  });

  test('the forms, the table on the page and the picture', async () => {
    const c = await boot(); H.fillGenerate(c, { format: 'swiss', players: names(9).join('\n') }); await settle();
    assert.deepEqual(['opt-swiss-fields', 'opt-swiss-note', 'opt-fcfs-field', 'opt-bye-cap-field', 'opt-pad-field', 'opt-tags-field', 'opt-groups-fields', 'opt-bracket-note'].map(x => visible(c, x)), [true, true, false, false, false, false, false, false]);
    assert.match(c.$('group-plan').textContent, /Round 1 of 5 · 4 matches · one bye\. For 9 players 4 rounds are usual/); assert.match(c.$('draw-count-total').textContent, /945/);
    c.$('gen-seeded').value = 'Z'; assert.match(page(c).call('inputError', 'gen', true), /no seeds/); c.$('gen-seeded').value = '';
    const { c: d } = await start(names(9), 2); playRound(d, () => 0); await next(d);
    const cells = [...d.document.querySelectorAll('#play-view tbody tr')].map(tr => [...tr.querySelectorAll('td')].slice(0, 2).map(x => x.textContent)); assert.equal(cells.length, 9);
    for (const [one, two] of cells) { assert.match(one, /^(?:2–0 #\d|0–2 #\d|bye)$/); assert.match(two, /^(?:vs #\d|bye)$/); }
    assert.match(d.$('play-hint').textContent, /#3 means the opponent who is third/); const rules = [...d.document.querySelectorAll('#ranking-list li')].map(l => l.dataset.rule); assert.ok(rules.includes('opponents')); assert.equal(d.document.querySelector('#ranking-list li').dataset.rule, 'setPoints');
    const svg = d.window.eval('playPicture()'), text = [...svg.querySelectorAll('text')].map(t => t.textContent); assert.ok(text.includes('Standings, round 2 of 2') && text.includes('R1') && text.includes('R2') && text.filter(t => t === 'bye').length === 2);
    const H9 = Number(svg.getAttribute('height')); assert.ok([...svg.querySelectorAll('text')].every(t => Number(t.getAttribute('y')) <= H9));
    // The first round says that a later one exists, and offers to go there
    const first = stored(d).find(x => x.swiss.round === 1); await d.window.eval('openSavedDraw')(first.id); await H.waitFor(() => /Round 2 has been set up/.test(d.$('play-hint').textContent)); assert.match(d.$('play-links').textContent, /Open round 2/);
  });
});

describe('until a number of wins or losses', () => {
  const table = c => [...HIT(c).groups[0].table], fates = c => Object.fromEntries(table(c).map(r => [r.id, r.fate]));
  for (const [n, until, fmt] of [[16, 3, 'md'], [11, 2, 'bb'], [9, 3, 'md'], [6, 4, 'md']]) test(`${n} players until ${until}: whoever is through or out does not play on, and every round verifies`, async () => {
    const { c, d } = await start(names(n), `w${until}`, { fmt }); let posts = d; const won = Object.fromEntries(names(n).map(p => [p, 0])), lost = { ...won }; let playing = names(n);
    for (let round = 1; ; round++) {
      assert.match(posts.listPost, new RegExp(`Swiss round:(?:\\*\\*|\\[/B\\]) ${round} of ${2 * until - 1}`)); assert.match(posts.listPost, new RegExp(`Swiss ends at:(?:\\*\\*|\\[/B\\]) ${until} wins or ${until} losses`)); assert.match(await verify([posts.listPost, posts.resultsPost]), /VERIFIED/, `round ${round}`);
      const last = [...HIT(c).groups[0].g.rounds].at(-1), here = [...last.matches].flatMap(m => [...m]).concat(last.rest === null ? [] : [last.rest]); assert.deepEqual([...here].sort(), [...playing].sort(), 'exactly those who were still in it');
      if (last.rest !== null) won[last.rest]++; playRound(c); for (const m of [...HIT(c).matches].filter(m => m.round === round)) { won[m.ids[m.result.win]]++; lost[m.ids[1 - m.result.win]]++; }
      playing = names(n).filter(p => won[p] < until && lost[p] < until); const alone = playing.length === 1;
      assert.deepEqual(fates(c), Object.fromEntries(names(n).map(p => [p, won[p] >= until || alone && playing[0] === p ? 'through' : lost[p] >= until ? 'out' : ''])));
      const over = playing.length < 2; assert.equal(HIT(c).over, over); assert.equal(visible(c, 'next-round'), !over); assert.equal(visible(c, 'stage'), over); assert.ok(round <= 2 * until - 1); if (over) break;
      posts = await next(c); assert.deepEqual(stored(c).find(x => x.swiss.round === round + 1).log, [], 'nobody counts as having left');
    }
    const through = names(n).filter(p => fates(c)[p] === 'through'), order = table(c); assert.deepEqual(order.slice(0, through.length).map(r => r.id).sort(), [...through].sort());
    const worth = r => ({ through: 2, out: 0 })[r.fate] * 100 + won[r.id] - lost[r.id]; assert.deepEqual(order.map(worth), order.map(worth).sort((a, b) => b - a)); if (n === 16) assert.deepEqual([through.length, order[0].lost, order.at(-1).won], [8, 0, 0]);
    assert.match(c.$('play-winner').textContent, /^Through: /); assert.deepEqual([...c.$('stage-count').options].map(o => o.value), [String(through.length)]); const post = c.window.eval(`renderDoc(playDoc(playState()), 'md')`); assert.equal((post.match(/, through/g) || []).length, through.length); assert.match(post, /Standings after round \d of up to \d/); assert.match(post, /Whoever is through comes first/);
    if (!c.$('btn-stage').disabled) { c.$('btn-stage').click(); await settle(); assert.equal(c.$('opt-format').value, 'bracket'); assert.equal([...c.window.eval('parsePlayers')(`${c.$('gen-seeded').value}\n${c.$('gen-players').value}`)].length, through.length); await settle(); await settle(); }
  });

  test('somebody who is through or out and is typed in again is pointed out, and is not called new', async () => {
    const { c } = await start(names(8), 'w2'); playRound(c, () => 0); await next(c); playRound(c, () => 0); const t = table(c), through = t.find(r => r.fate === 'through').name, out = t.find(r => r.fate === 'out').name; c.$('btn-next-round').click(); await H.waitFor(() => c.$('gen-round').value === '3'); await settle();
    const list = c.$('gen-players').value, note = extra => { c.$('gen-players').value = [list, ...extra].join('\n'); c.$('gen-players').dispatchEvent(new c.window.Event('input', { bubbles: true })); return c.$('opt-swiss-changes').textContent; }; assert.equal(note([]), '');
    assert.equal(note([through]), `Already through or out: ${through}. Take this name off the list, or it starts again with 0 points.`); assert.match(note([through, `@${out}`]), /^Already through or out: .* and @.* Take them off/); const both = note([out, 'Zoe']); assert.match(both, new RegExp(`out: ${out}\\.`)); assert.match(both, /New, with 0 points: Zoe\./);
  });

  test('ties: it stops after the last round, and whoever is neither through nor out does not go on', async () => {
    const { c } = await start(names(4), 'w2'); for (let round = 1; round < 3; round++) { playRound(c, () => null); assert.equal(HIT(c).over, false); await next(c); } playRound(c, () => null); assert.equal(HIT(c).over, true); assert.ok(table(c).every(r => r.fate === '')); assert.match(c.$('stage-problem').textContent, /Fewer than 2 players are through/); assert.equal(c.$('btn-stage').disabled, true);
  });

  test('it is committed: another number, or none, is noticed, and usual rounds have the text they had', async () => {
    const { c, d } = await start(names(6), 'w3'), P = page(c), s = stored(c)[0]; assert.deepEqual([s.swiss.until, s.swiss.rounds], [3, 5]); assert.ok(P.call('canonicalPolicy', [], names(6), { ...swissOpts({ until: 3 }), event: {} }, H.TS).includes('\nformat=swiss\nrounds=5\nuntil=3\nround=1\npoints='));
    assert.ok(P.call('canonicalPolicy', [], names(6), { ...swissOpts({}), event: {} }, H.TS).endsWith('\nformat=swiss\nrounds=5\nround=1\npoints=\nmet=\nbyes='));
    for (const change of [t => t.replace('3 wins or 3 losses', '2 wins or 2 losses'), t => t.replace(/^.*Swiss ends at.*\n/m, ''), t => t.replace('3 wins or 3 losses', '3 wins or 2 losses')]) assert.doesNotMatch(await verify([change(d.listPost), d.resultsPost]), /✓|^VERIFIED|PAIRINGS VERIFIED/);
    // A line that cannot be read is said to be unreadable, and the field stays empty for the reader to fill in
    const bad = p => p.replace('3 wins or 3 losses', '3 wins or 4 losses'), v = await H.verifierFrom([bad(d.listPost), bad(d.resultsPost)]); assert.match(H.toastText(v), /Could not read the number of wins or losses that ends it from the post/); assert.equal(v.$('ver-swiss-until').value, ''); assert.match((await H.runVerify(v)).banner, /Policy Fingerprint Does Not Match/); v.$('ver-swiss-until').value = '3'; v.$('ver-swiss-until').dispatchEvent(new v.window.Event('input', { bubbles: true })); assert.match((await H.runVerify(v)).banner, /VERIFIED/);
    const w = await H.verifierFrom([d.listPost, bad(d.resultsPost)]); assert.match(H.toastText(w), /different number of wins or losses that ends it/); assert.equal(w.$('ver-swiss-until').value, '3'); assert.match((await H.runVerify(w)).banner, /Posts Disagree/);
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(link)); assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/); assert.equal(link.$('ver-swiss-until').value, '3');
    for (const bad of [{ until: 1, rounds: 1 }, { until: 3, rounds: 7 }, { until: 9, rounds: 17 }, { until: 2.5, rounds: 4 }]) assert.match(P.call('swissProblem', { round: 1, points: '', met: '', byes: '', ...bad }, 8), /wins or losses/);
  });

  test('in the format announcement, and remembered for the next draw', async () => {
    const P = page(await boot()), base = { format: 'swiss', next: 'bracket', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 0, groupMax: 6, rounds: 5, until: 3, teamSize: 2, bestOf: 3, playAll: 0, ranking: [{ id: 'setPoints', on: true }], diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: [] };
    const t = P.call('formatText', base, {}), f = P.call('readFormat', t); assert.match(t, /^Rounds: until everyone has 3 wins or 3 losses, at most 5$/m); assert.match(t, /^Going through: everyone with 3 wins$/m); assert.deepEqual([f.until, f.rounds], [3, 5]); assert.equal(P.call('readFormat', t.replace('at most 5', 'at most 9')), null);
    assert.deepEqual([...P.call('drawChanges', f, { format: 'swiss', swiss: { rounds: 5, until: 3 } })], []); assert.match(P.call('drawChanges', f, { format: 'swiss', swiss: { rounds: 5 } })[0], /Rounds: 5 \(announced: until everyone has 3/);
    const { c } = await start(names(4), 'w4'), again = await boot({ storage: { 'pp-options': c.window.localStorage.getItem('pp-options') } }); assert.equal(again.$('opt-rounds').value, 'w4'); assert.match(c.$('group-plan').textContent, /Round 1 of up to 7/);
  });
});
