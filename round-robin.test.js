'use strict';
// Round robin tests: the draw, the written guide (steps 10 to 13), the counts of possible draws, and the full trip from host to player.
const { describe, test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED, TS } = H;

let ctx, P;
before(async () => { ctx = await boot(); P = page(ctx); });
after(H.closeAll);

const sha = text => createHash('sha256').update(text, 'utf8').digest('hex');
const names = (n, prefix = 'P') => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const RR = (groups, groupMax = 20, more = {}) => ({ format: 'rr', groups, groupMax, fcfs: 1, ...more });
const draw = (randomness, seeded, unseeded, opts) => P.plain('computeDeterministicPairings', randomness, seeded, unseeded, opts);
const randomHex = rnd => Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(rnd() * 16)]).join('');

// ---- a second implementation, written only from the guide. It shares no code with the page ----
function numbersFor(randomness, purpose) {                                  // step 11
  let k = 0, queue = [];
  const next = () => {
    if (!queue.length) { const h = sha(`round robin|${randomness}|${purpose}|${k++}`); for (let i = 0; i < 64; i += 8) queue.push(parseInt(h.slice(i, i + 8), 16)); }
    return queue.shift();
  };
  const pick = m => { for (;;) { const x = next(); if (x < 4294967296 - 4294967296 % m) return x % m; } };
  const shuffle = list => { const l = list.slice(); for (let i = l.length - 1; i >= 1; i--) { const j = pick(i + 1), t = l[i]; l[i] = l[j]; l[j] = t; } return l; };
  return { pick, shuffle };
}
function referenceRoundRobin(randomness, S, U, { groups: G, groupMax, fcfs }, single = false) {
  const places = Math.min(G * groupMax, S.length + U.length), N = places - S.length;             // step 10
  const lowest = (a, b) => (sha(`${randomness}|${a}`) < sha(`${randomness}|${b}`) ? -1 : 1);
  const F = Math.floor(N * fcfs), rest = U.slice(F).sort(lowest), playing = new Set([...U.slice(0, F), ...rest.slice(0, N - F)]);
  const subs = fcfs === 1 ? U.slice(F) : rest.slice(N - F);
  const g = numbersFor(randomness, 'groups'), inOrder = U.filter(n => playing.has(n));            // step 12
  const line = [...S, ...g.shuffle(inOrder)], groupOf = new Map();
  for (let i = 0; i < line.length; i += G) g.shuffle(line.slice(i, i + G)).forEach((n, k) => groupOf.set(n, k));
  const out = [];
  for (let k = 0; k < G; k++) {
    const letter = 'ABCDEFGHIJKLMNOP'[k], players = [...S, ...inOrder].filter(n => groupOf.get(n) === k);
    out.push(`Group ${letter}: ${players.join(', ')}`);
    const { pick, shuffle } = numbersFor(randomness, `schedule ${letter}`), n = players.length + players.length % 2;   // step 13
    let matches = [];                                                                             // [round, player, player]
    const find = (r, x) => matches.find(m => (r === null || m[0] === r) && (m[1] === x || m[2] === x));
    for (;;) {
      const gaps = [];
      for (let r = 0; r < n - 1; r++) for (let x = 0; x < n; x++) if (!find(r, x)) gaps.push([r, x]);
      if (!gaps.length) break;
      const [r, x] = gaps[pick(gaps.length)], others = [...Array(n).keys()].filter(y => y !== x);
      const together = y => matches.find(m => (m[1] === x && m[2] === y) || (m[1] === y && m[2] === x));
      const options = pick(2) === 0 ? others.filter(y => !together(y)) : others.filter(y => !find(r, y));
      const y = options[pick(options.length)], drop = [find(r, y), together(y)];
      matches = matches.filter(m => !drop.includes(m));
      matches.push([r, x, y]);
    }
    const drawn = [];
    for (let r = 0; r < n - 1; r++) {
      const inRound = matches.filter(m => m[0] === r).map(m => [Math.min(m[1], m[2]), Math.max(m[1], m[2])]).sort((a, b) => a[0] - b[0]), sits = inRound.find(m => players[m[1]] === undefined);
      drawn.push({ r, list: shuffle(inRound.filter(m => players[m[1]] !== undefined)).map(m => pick(2) === 1 ? [m[1], m[0]] : m), sits: sits && sits[0] });
    }
    const say = m => out.push(m.map(x => players[x]).join(' vs '));
    if (players.length % 2 && !single) drawn.at(-1).list.forEach((m, k) => {   // the posts put the rounds of an odd group together
      out.push(`Round ${k + 1}`);
      drawn.slice(0, -1).filter(d => m.includes(d.sits)).sort((a, b) => a.r - b.r).forEach(d => d.list.forEach(say));
      say(m);
    });
    else for (const d of drawn) { out.push(`Round ${d.r + 1}`); d.list.forEach(say); if (d.sits !== undefined) out.push(`Sits out: ${players[d.sits]}`); }
  }
  return { out, subs };
}

describe('the round robin draw', () => {
  test('GOLDEN: a fixed draw never changes (if this fails, published round robins stop verifying)', async () => {
    const r = await draw(SEED, ['Ash', 'Misty'], ['Brock', 'Gary', 'Erika', 'Koga', 'Sabrina'], RR(2, 3));
    assert.deepEqual({ lines: r.singleLines.map(l => l.pair ? l.pair.join(' vs ') : l.players ? `${l.head} ${l.players.join(', ')}` : l.head), subs: r.substitutes }, GOLDEN, 'as it was posted before the rounds of odd groups were put together');
    assert.deepEqual(r.matches, ['Group A: Misty, Brock, Erika', 'Round 1', 'Erika vs Brock', 'Erika vs Misty', 'Brock vs Misty',
      'Group B: Ash, Gary, Koga', 'Round 1', 'Koga vs Gary', 'Koga vs Ash', 'Ash vs Gary']);
  });

  test('every size from 2 to 20: each pair meets once, and nobody plays twice in a round', async () => {
    for (let n = 2; n <= 20; n++) {
      const { groups: [g] } = await draw(sha('size' + n), [], names(n), RR(1));
      assert.equal(g.rounds.length, n % 2 ? n : n - 1);
      const met = new Set();
      for (const r of g.rounds) {
        const busy = [...r.matches.flat(), ...(r.rest === null ? [] : [r.rest])];
        assert.equal(new Set(busy).size, n, 'everyone appears once in the round');
        assert.equal(r.rest !== null, n % 2 === 1);
        r.matches.forEach(m => met.add([...m].sort().join()));
      }
      assert.equal(met.size, n * (n - 1) / 2);
    }
  });

  test('groups are even, seeds are spread out, and what does not fit waits', async () => {
    const rnd = mulberry32(3);
    for (let i = 0; i < 150; i++) {
      const G = 1 + Math.floor(rnd() * 16), max = 3 + Math.floor(rnd() * 4), S = names(Math.floor(rnd() * Math.min(20, G * max)), 'S');
      const U = names(Math.max(0, 2 * G - S.length) + Math.floor(rnd() * 40)), fcfs = [1, 0.625, 0][i % 3];
      const r = await draw(randomHex(rnd), S, U, RR(G, max, { fcfs })), sizes = r.groups.map(g => g.players.length);
      assert.equal(r.groups.length, G);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1 && Math.max(...sizes) <= max, String(sizes));
      const seeds = r.groups.map(g => g.players.filter(n => S.includes(n)));
      for (let row = 0; row * G < S.length; row++)
        assert.ok(seeds.every(list => list.filter(n => Math.floor(S.indexOf(n) / G) === row).length <= 1), 'one seed of each row per group');
      const all = [...r.groups.flatMap(g => g.players), ...r.substitutes];
      assert.deepEqual(all.sort(), [...S, ...U].sort(), 'everyone plays or waits, once');
    }
  });

  test('the largest tournament (16 groups of 20) is drawn, and impossible settings are refused in plain words', async () => {
    const r = await draw(SEED, [], names(330), RR(16));
    assert.equal(r.plan.matches, 16 * 190);
    assert.equal(r.substitutes.length, 10);
    await assert.rejects(draw(SEED, [], names(7), RR(4)), /at least 8 players/);
    await assert.rejects(draw(SEED, names(7), names(3), RR(2, 3)), /6 places.*7 seeded/);
  });

  test('every timetable comes up: exactly evenly for 6 players, and all six kinds for 8', async () => {
    const rnd = mulberry32(77), pick = async m => Math.floor(rnd() * m), T = P.get('drawTimetable');
    const seen = new Map(), runs = 14400;
    for (let i = 0; i < runs; i++) { const k = (await T(6, pick)).map(r => r.join('')).join(); seen.set(k, (seen.get(k) || 0) + 1); }
    assert.equal(seen.size, 720, '6 1-factorizations x 120 orders of the rounds');
    const chi = [...seen.values()].reduce((s, n) => s + (n - 20) ** 2 / 20, 0);
    assert.ok(chi < 719 + 5 * Math.sqrt(2 * 719), `chi-square ${chi}`);
    // The kinds for 8 players differ in how many pairs of rounds join into one ring of all 8
    const kinds = new Set();
    for (let i = 0; i < 12000; i++) {
      const t = await T(8, pick), per = Array(7).fill(0);
      for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
        let x = 0, len = 0;
        do { x = t[b][t[a][x]]; len += 2; } while (x);
        if (len === 8) { per[a]++; per[b]++; }
      }
      kinds.add(per.sort().join());
    }
    assert.equal(kinds.size, 6);
  });

  test('a timetable that takes too many steps starts again and still finishes', async () => {
    const rnd = mulberry32(5);
    const t = await P.call('drawTimetable', 8, async m => Math.floor(rnd() * m), 40);
    assert.ok(t.every(row => [...row].sort().join() === '0,1,2,3,4,5,6,7'));
  });
});

describe('the guide describes the round robin exactly', () => {
  test('its examples are correct', async () => {
    const guide = ctx.$('hash-guide-text').textContent, R = '0123456789abcdef'.repeat(4);
    const text = ['version 2', 'community Perfect', 'tournament Winter Cup', 'round 1', 'ts 1765985580', 'seeded 1', 'Ash', 'unseeded 3', 'Alice', 'Bob', 'Cara'].join('\n');
    assert.ok(guide.includes(sha(text)) && guide.includes(sha(text + '\nformat=round-robin\ngroups=1\ngroupMax=20\nfcfs=1')));
    const first = sha(`round robin|${R}|groups|0`);
    assert.ok(guide.includes(first) && guide.includes(`${first.slice(0, 8)} = ${parseInt(first.slice(0, 8), 16)}`));
    const { out } = referenceRoundRobin(R, ['Ash'], ['Alice', 'Bob', 'Cara'], RR(1));
    assert.ok(guide.includes(out.slice(1).map(l => '  ' + l).join('\n')), out.join('\n'));
  });

  test('fingerprints are the SHA-256 of the texts in step 10', async () => {
    const event = { community: 'C', tournament: 'T', round: '2' }, opts = { ...RR(4, 5, { fcfs: 0.625 }), event };
    const text = ['version 2', 'community C', 'tournament T', 'round 2', `ts ${TS}`, 'seeded 1', 'A', 'unseeded 2', 'B', 'C'].join('\n');
    assert.equal(await P.call('listHash', ['A'], ['B', 'C'], TS, event, 2), sha(text));
    assert.equal(await P.call('drawPolicyHash', ['A'], ['B', 'C'], opts, TS), sha(text + '\nformat=round-robin\ngroups=4\ngroupMax=5\nfcfs=0.625'));
  });

  test('an independent implementation of steps 10 to 13 gives the same draw 150 times', async () => {
    const rnd = mulberry32(99);
    for (let i = 0; i < 150; i++) {
      const G = 1 + Math.floor(rnd() * 5), opts = RR(G, 3 + Math.floor(rnd() * 8), { fcfs: [1, 0.625, 0][i % 3] });
      const S = names(Math.floor(rnd() * Math.min(9, G * opts.groupMax)), 'Zoë '), U = names(2 * G + Math.floor(rnd() * 25), '日本 '), R = randomHex(rnd);
      const page = await draw(R, S, U, opts), mine = referenceRoundRobin(R, S, U, opts);
      assert.deepEqual(page.matches, mine.out, JSON.stringify([S.length, U.length, opts]));
      assert.deepEqual(page.substitutes, mine.subs);
    }
  });
});

describe('how many draws are possible', () => {
  // The running totals under their own names, and the number of printed draws. The rows must multiply up to it.
  const steps = (fn, ...args) => {
    const c = P.call(fn, ...args), out = {};
    let product = ctx.window.eval('1n');
    for (const s of c.steps) { product *= s.ways; if (s.milestone) out[s.milestone.replace(' so far', '')] = Number(s.total); if (s.name === '1-factorizations') out[s.name] = Number(s.ways); if (s.name === 'Group letters') out['Lettered groups'] = Number(s.total); }
    assert.equal(product, c.total, 'the rows multiply up to the total');
    return { ...out, Permutations: Number(c.total) };
  };
  // Draw again and again until no new outcome has appeared for a long time
  async function distinct(seeded, unseeded, opts, keys, runs) {
    const rnd = mulberry32(seeded * 100 + unseeded), seen = Object.fromEntries(Object.keys(keys).map(k => [k, new Set()]));
    for (let i = 0; i < runs; i++) {
      const r = await draw(randomHex(rnd), names(seeded, 'S'), names(unseeded), opts);
      for (const [k, f] of Object.entries(keys)) seen[k].add(JSON.stringify(f(r)));
    }
    return Object.fromEntries(Object.entries(seen).map(([k, s]) => [k, s.size]));
  }
  const sorted = list => [...list].map(x => JSON.stringify(x)).sort();
  const lettered = r => r.groups.map(g => sorted(g.players));
  const rounds = g => g.rounds.map(x => sorted(x.matches.map(sorted)));

  test('round robin: the numbers match what really comes out of the draw', async () => {
    const keys = { 'Combinations': r => sorted(lettered(r)), 'Lettered groups': lettered };
    for (const [s, u, opts] of [[0, 6, RR(2)], [0, 5, RR(2)], [2, 4, RR(2)], [3, 4, RR(2)], [3, 3, RR(2)], [1, 5, RR(2)], [4, 3, RR(3)], [1, 6, RR(3)], [0, 7, RR(2, 3)], [1, 6, RR(2, 3, { fcfs: 0 })]]) {
      const expected = steps('roundRobinCounts', s, u, opts), got = await distinct(s, u, opts, keys, 3500);
      for (const k of Object.keys(keys)) assert.equal(got[k], expected[k] ?? expected.Combinations, `${k}: ${s} seeded, ${u} unseeded, ${JSON.stringify(opts)}`);
    }
    const single = { '1-factorizations': r => sorted(rounds(r.groups[0])), 'Different schedules': r => rounds(r.groups[0]) };
    for (const [n, runs] of [[3, 200], [4, 200], [5, 9000]]) {
      const expected = steps('roundRobinCounts', 0, n, RR(1)), got = await distinct(0, n, RR(1), single, runs);
      for (const k of Object.keys(single)) assert.equal(got[k], expected[k], `${k} for ${n}`);
    }
    assert.equal((await distinct(0, 3, RR(1), { all: r => r.matches }, 1200)).all, steps('roundRobinCounts', 0, 3, RR(1)).Permutations, 'every printed line');
  });

  test('brackets: the numbers match what really comes out of the draw', async () => {
    const matchSet = r => sorted(r.pairs.map(p => sorted(p.slice(0, 2).map(n => n.replace(/^~BYE \d+/, 'bye')))));
    const tree = r => { let l = r.pairs.map(p => sorted(p.slice(0, 2).map(n => n.replace(/^~BYE \d+/, 'bye')))); while (l.length > 1) l = l.filter((_, i) => i % 2 === 0).map((x, i) => sorted([x, l[2 * i + 1]])); return l; };
    for (const [s, u, opts] of [[0, 4, { fcfs: 1 }], [0, 5, { fcfs: 1 }], [2, 4, { fcfs: 1 }], [1, 4, { fcfs: 1 }], [2, 3, { fcfs: 0, byeCap: '0' }], [0, 5, { fcfs: 0, byeCap: '0' }], [0, 6, { fcfs: 0.625, byeCap: '0' }], [1, 4, { pad: false }], [0, 5, { pad: false }]]) {
      const expected = steps('bracketCounts', s, u, opts);
      const got = await distinct(s, u, { ...opts, version: 2 }, { Combinations: matchSet, ...('Different brackets' in expected ? { 'Different brackets': tree } : {}), Permutations: r => [r.pairs, r.substitutes] }, 3500);
      assert.deepEqual(got, expected, `${s} seeded, ${u} unseeded, ${JSON.stringify(opts)}`);
    }
  });

  test('known values: 8 players have 6,240 1-factorizations, and big numbers are shortened', () => {
    assert.equal(steps('roundRobinCounts', 0, 8, RR(1))['1-factorizations'], 6240);
    assert.equal(steps('roundRobinCounts', 0, 20, RR(1))['1-factorizations'], 1.76e86);
    assert.equal(steps('roundRobinCounts', 0, 4, { groups: 1, groupMax: 4 }).Permutations, 3072, 'no percentage given counts as 0%');
    const big = n => P.call('bigText', ctx.window.eval(n + 'n'));
    assert.equal(big('6240'), '6,240');
    assert.equal(big('999999999999999'), '999,999,999,999,999');
    assert.equal(big('2030000000000000000'), '≈ 2.03 × 10^18');
    assert.equal(big('9999999999999999999'), '≈ 1.00 × 10^19');
  });

  test('the count follows the form, and says when it rests on an estimate', async () => {
    const c = await boot();
    assert.ok(c.$('draw-count').classList.contains('hidden'));
    H.fillGenerate(c, { players: names(4).join('\n') });
    assert.equal(c.$('draw-count-total').textContent, '24');
    H.fillGenerate(c, { players: names(4).join('\n'), format: 'rr' });
    assert.match(c.$('draw-count-steps').textContent, /Groups.*Combinations.*× 1.*Different schedules.*× 8.*Permutations.*= 3,072/s);
    assert.equal(c.$('group-plan').textContent, '1 group of 4 · 3 rounds · 6 matches · everyone plays');
    H.fillGenerate(c, { players: names(20).join('\n'), format: 'rr' });
    assert.match(c.$('draw-count-note').textContent, /Nobody knows the exact number/);
    H.fillGenerate(c, { players: names(64).join('\n'), format: 'rr', groups: 16 });
    assert.equal(c.$('group-plan').textContent, '16 groups of 4 · 3 rounds · 96 matches · everyone plays');
    H.fillGenerate(c, { players: names(5).join('\n'), format: 'rr', groups: 16 });
    assert.match(c.$('group-plan').textContent, /at least 32 players/);
    assert.ok(c.$('draw-count').classList.contains('hidden'));
  });
});

describe('round robin from host to player', () => {
  afterEach(() => H.closeOld(4));
  const AWKWARD = ['Team vs. Me', '[1] Clan', '# hash', '> quote', 'Sits out: Bob', 'Group A', 'a, b', '**bold**', '- dash', '<img src=x onerror=alert(1)>', '[B]x[/B]', 'Zoë'];
  const SETUPS = {
    'one group of 5': { players: names(5).join('\n') },
    'three uneven groups with seeds': { seeded: 'Alice\nBob\nCara\nDan', players: names(7).join('\n'), groups: 3 },
    'substitutes by hash': { seeded: 'Alice', players: names(14).join('\n'), groups: 3, groupMax: 4, fcfs: 0.625 },
    'awkward names': { players: AWKWARD.join('\n'), groups: 2, groupMax: 5 }
  };
  for (const [label, setup] of Object.entries(SETUPS)) for (const fmt of ['md', 'bb']) {
    test(`${fmt.toUpperCase()}: ${label} verifies`, async () => {
      const d = await H.hostDraw(await boot(), { format: 'rr', ...setup, fmt });
      assert.match(d.listPost, /Format:.* round robin/);
      assert.match(d.listPost, /Version:.* 2/);
      const r = await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]));
      assert.match(r.banner, /VERIFIED — Exact Match/, r.banner + r.toast);
    });
  }

  test('copied from the screen, split into parts, with @ before names, and through the link', async () => {
    const h = await boot();
    const d = await H.hostDraw(h, { format: 'rr', seeded: 'Alice', players: names(8).join('\n'), groups: 2 });
    const shown = id => { const x = h.$(id).cloneNode(true); x.querySelectorAll('br').forEach(b => b.replaceWith('\n')); x.querySelectorAll('p,li,h2,blockquote').forEach(b => b.append('\n')); return x.textContent; };
    assert.match((await H.runVerify(await H.verifierFrom([shown('list-preview'), shown('res-preview')]))).banner, /VERIFIED/, 'copied from the screen');
    const cut = d.resultsPost.indexOf('> **Round 2**', d.resultsPost.indexOf('**Group B:'));
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost.slice(0, cut), d.resultsPost.slice(cut)]))).banner, /VERIFIED/, 'split');
    h.$('opt-at').checked = true; h.$('opt-at').dispatchEvent(new h.window.Event('change'));
    await H.waitFor(() => /@P1/.test(h.$('plain-text-output').value));
    const tagged = await H.copyThrough(h, 'btn-copy-results');
    assert.match(tagged, /@P1/);
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, tagged]))).banner, /VERIFIED/, 'with @');
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] });
    await H.waitFor(() => H.resultVisible(link));
    assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH — Now Check The List Post/);
  });

  test('"Test in Verify Tab" works, and Clear Fields goes back to a bracket', async () => {
    const h = await boot();
    await H.hostDraw(h, { format: 'rr', players: names(9).join('\n'), groups: 2 });
    h.$('btn-send-to-verify').click();
    assert.equal(h.$('ver-groups-fields').classList.contains('hidden'), false);
    assert.match((await H.runVerify(h)).banner, /VERIFIED/);
    h.$('btn-clear-verify').click();
    assert.equal(h.$('ver-format').value, 'bracket');
    assert.ok(h.$('ver-groups-fields').classList.contains('hidden'));
  });

  test('odd groups: everybody meets once, everybody has exactly two matches in every round, and nobody sits out', async () => {
    const P = page(await boot());
    for (let n = 3; n <= 19; n += 2) {
      const d = await P.call('computeDeterministicPairings', SEED, [], names(n), RR(1, 20)), g = d.groups[0], shown = [...P.call('shownRounds', g)].map(x => ({ matches: [...x.matches].map(m => [...m]), rest: x.rest }));
      assert.equal(shown.length, (n - 1) / 2); assert.equal(d.plan.rounds, (n - 1) / 2); assert.doesNotMatch(d.matches.join(), /Sits out/);
      assert.equal(new Set(shown.flatMap(x => x.matches.map(m => [...m].sort().join()))).size, n * (n - 1) / 2);
      shown.forEach(x => {
        const count = new Map(names(n).map(p => [p, 0])); x.matches.flat().forEach(p => count.set(p, count.get(p) + 1));
        assert.equal(x.rest, null); assert.deepEqual([...new Set(count.values())], [2]); assert.equal(x.matches.length, n);
      });
    }
    const even = await P.call('computeDeterministicPairings', SEED, [], names(8), RR(1, 20)); assert.equal(P.call('shownRounds', even.groups[0]), even.groups[0].rounds); assert.equal(even.singleLines, null);
    assert.equal((await P.call('computeDeterministicPairings', SEED, [], names(11), RR(2, 20))).plan.rounds, 5, 'groups of 6 and 5');
  });

  test('older posts, with every round of an odd group on its own, still verify, and changes to them are still caught', async () => {
    const c = await boot(), d = await H.hostDraw(c, { format: 'rr', players: names(12).join('\n'), groups: 2, groupMax: 5, seeded: 'S' });
    assert.doesNotMatch(d.resultsPost, /Sits out/);
    const old = referenceRoundRobin(c.window.eval('lastDraw.seed'), ['S'], names(12), { groups: 2, groupMax: 5, fcfs: c.window.eval('lastDraw.fcfs') }, true).out;
    assert.equal(old.filter(l => /^Sits out/.test(l)).length, 10);
    const check = async text => (await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost], v => { v.$('ver-claimed').value = text.join('\n'); }))).banner;
    assert.match(await check(old), /VERIFIED/);
    const i = old.findIndex(l => /^Sits out/.test(l)), swapped = [...old]; swapped[i] = 'Sits out: S'; if (swapped[i] === old[i]) swapped[i] = 'Sits out: P1'; assert.match(await check(swapped), /MISMATCH/);
    const m = old.map((l, k) => / vs /.test(l) ? k : -1).filter(k => k >= 0), moved = [...old]; [moved[m[0]], moved[m[5]]] = [moved[m[5]], moved[m[0]]]; assert.match(await check(moved), /MISMATCH/);
  });

  test('results saved before, deadlines and the results post fit the rounds of an odd group', async () => {
    const c = await boot(); await H.hostDraw(c, { format: 'rr', players: names(5).join('\n') }); c.$('btn-to-play').click();
    const s = c.window.eval('playState()'); assert.deepEqual([...s.matches].map(x => x.key).sort(), [1, 2, 3, 4, 5].flatMap(r => [`A.${r}.1`, `A.${r}.2`]), 'the keys are still those of the drawn rounds');
    assert.deepEqual([1, 2].map(n => [...s.matches].filter(m => m.round === n).length), [5, 5]);
    assert.deepEqual([...c.document.querySelectorAll('#deadline-list > div > p')].map(l => l.firstChild.textContent), ['Round 1', 'Round 2']);
    for (const x of s.matches) c.window.eval('setResult')(x.key, { win: 0, go: null, a: 2, b: 0, t: 0, how: '', at: 0, note: '' });
    const post = c.window.eval(`renderDoc(playDoc(playState()), 'md')`); assert.match(post, /Group A, round 2\*\*/); assert.doesNotMatch(post, /round 3\*\*/); assert.equal(post.match(/^- .*2[-–]0/gm).length, 10);
    assert.match(c.$('play-view').textContent, /Round 2/); assert.doesNotMatch(c.$('play-view').textContent, /Round 3|Sits out/);
  });

  test('tampering is caught: rounds, groups, and the settings', async () => {
    const d = await H.hostDraw(await boot(), { format: 'rr', players: names(10).join('\n'), groups: 2 });
    const change = async f => (await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost], v => { v.$('ver-claimed').value = f(v.$('ver-claimed').value); }))).banner;
    assert.match(await change(t => t), /VERIFIED/);
    const swap = (t, a, b) => t.replace(a, '\u0001').replace(b, a).replace('\u0001', b);
    assert.match(await change(t => swap(t, 'Round 1\n', 'Round 2\n')), /MISMATCH/, 'two round headings swapped');
    assert.match(await change(t => t.split('\n').slice(0, -1).join('\n')), /MISMATCH/, 'a line left out');
    assert.match(await change(t => t.replace(/^(.+) vs (.+)$/m, '$2 vs $1')), /VERIFIED/, 'which name is first does not matter');
    const v = await H.verifierFrom([d.listPost, d.resultsPost]);
    v.$('ver-group-max').value = '6'; // the same draw, but not the settings that were committed
    assert.match((await H.runVerify(v)).banner, /Draw Policy Fingerprint Does Not Match/);
    const other = await H.verifierFrom([d.listPost, d.resultsPost.replace(/(Groups:\*\*) 2/, '$1 3')]);
    assert.match((await H.runVerify(other)).banner, /Posts Disagree/);
  });

  test('a group heading that a host adds to a bracket post is ignored, like any other note', async () => {
    const d = await H.hostDraw(await boot(), { players: names(4).join('\n') }), first = /^> (?=\\\[1)/m;
    assert.match(d.resultsPost, first);
    for (const note of ['Group A, round 1\n', '> Group A, round 1\n', '> Round 1\n', '> Group A: good luck\n'])
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost.replace(first, note + '> ')]))).banner, /VERIFIED/, note);
  });

  test('a "Round 1" note above the groups is ignored, and headings in the first wording ("Group A, round 1") still verify', async () => {
    const d = await H.hostDraw(await boot(), { format: 'rr', players: names(9).join('\n'), groups: 2 });
    assert.doesNotMatch(d.resultsPost + d.plain, /Group [A-P], round/);
    for (const note of ['Round 1\n\n', '> Round 1\n\n'])
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, note + d.resultsPost]))).banner, /VERIFIED/, note);
    let letter = '';
    const first = d.resultsPost.split('\n').map(l => { letter = l.match(/^> \*\*Group ([A-P]):/)?.[1] || letter; return l.replace(/^> \*\*Round (\d+)\*\*/, `> **Group ${letter}, round $1**`); }).join('\n');
    assert.match(first, /Group B, round 3/);
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, first]))).banner, /VERIFIED/);
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, first.replace('Group B, round 3', 'Group A, round 3')]))).banner, /MISMATCH/);
  });

  test('16 groups of 4 works start to finish, and a very long draw leaves out the link', async () => {
    const h = await boot();
    const d = await H.hostDraw(h, { format: 'rr', players: names(66).join('\n'), groups: 16, groupMax: 4 });
    assert.equal(h.$('group-view').children.length, 16);
    assert.equal(h.$('results-match-count').textContent, '96 matches');
    assert.ok(h.$('bracket-section').classList.contains('hidden') && h.$('pair-boxes').classList.contains('hidden'));
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]))).banner, /VERIFIED/);
    const big = await H.hostDraw(await boot(), { format: 'rr', players: names(320).join('\n'), groups: 16 });
    assert.doesNotMatch(big.resultsPost, /#v=/);
    assert.match((await H.runVerify(await H.verifierFrom([big.listPost, big.resultsPost]))).banner, /VERIFIED/);
  });

  test('impossible settings are refused before anything is copied or locked', async () => {
    const c = await boot();
    H.fillGenerate(c, { format: 'rr', players: names(5).join('\n'), groups: 3 });
    c.$('btn-copy-listpost').click();
    await H.waitFor(() => /at least 6 players/.test(H.toastText(c)));
    assert.equal(c.copied.length, 0);
    assert.equal(c.$('gen-players').disabled, false);
  });

  test('hostile names stay text in the group cards, and the settings lock with the draw', async () => {
    const h = await boot();
    await H.hostDraw(h, { format: 'rr', players: AWKWARD.join('\n') });
    assert.equal(h.$('group-view').querySelectorAll('img, b, script').length, 0);
    assert.ok(['opt-format', 'opt-groups', 'opt-group-max'].every(id => h.$(id).disabled));
    assert.match(h.$('proof-table-body').textContent, /round robin\|9f9f.*\|schedule A\|0/);
  });

  test('History reopens a round robin exactly, and still reads draws saved before round robins existed', async () => {
    const h = await boot();
    const d = await H.hostDraw(h, { format: 'rr', players: names(9).join('\n'), groups: 2, groupMax: 4 });
    const saved = JSON.parse(h.window.localStorage.getItem('pp-history'));
    const page2 = await boot(), old = { plain: (await draw(SEED, [], names(5), { fcfs: 1 })).matches.join('\n') };   // no version: the old way
    const oldEntry = { id: await page(page2).call('drawPolicyHash', [], names(5), { pad: true, byeCap: 'half-minus-one', fcfs: 1, event: {} }, TS), ts: TS, seeded: '', players: names(5).join('\n'),
      pad: true, byeCap: 'half-minus-one', fcfs: 1, seed: SEED, event: {}, created: 1, updated: 1 };
    const c = await boot({ storage: { 'pp-history': JSON.stringify([...saved, oldEntry]) } });
    const open = async id => { c.$('btn-history').click(); c.document.querySelector(`[data-id="${id}"] [data-action="open"]`).click(); };
    await open(saved[0].id);
    await H.waitFor(() => c.$('plain-text-output').value === d.plain, { message: 'the same round robin' });
    assert.equal(c.$('opt-format').value, 'rr');
    assert.equal(await H.copyThrough(c, 'btn-copy-results'), d.resultsPost);
    await open(oldEntry.id);
    await H.waitFor(() => c.$('plain-text-output').value === old.plain, { message: 'the old bracket' });
    assert.equal(c.$('opt-format').value, 'bracket');
    assert.ok(c.$('group-view').classList.contains('hidden'));
  });

  test('the converter swaps player names but not the headings', async () => {
    const d = await H.hostDraw(await boot(), { format: 'rr', players: 'Group\nA\nround\nBob\nCy', fmt: 'md' });
    const r = P.call('convertPost', d.resultsPost, ['Group', 'A', 'round', 'Bob', 'Cy'], ['G2', 'A2', 'r2', 'B2', 'C2']);
    assert.match(r.text, /\[B\]Group A:\[\/B\] G2, A2, r2, B2, C2/);
    assert.match(r.text, /\[B\]Round 1\[\/B\]/);
    // Older posts say who sits out
    const older = page(await boot()).call('convertPost', d.resultsPost.replace(/(\n> )(\S+ vs \S+)(?![\s\S]* vs )/, '$1$2$1**Sits out:** P1'), ['P1'], ['Zed']).text; assert.match(older, /Sits out:(?:\[\/B\])? Zed/);
    assert.match(r.text, /Format:\[\/B\] round robin/);
  });
});

const GOLDEN = { subs: ["Sabrina"], lines: [
  'Group A: Misty, Brock, Erika',
  'Round 1',
  'Erika vs Brock',
  'Sits out: Misty',
  'Round 2',
  'Erika vs Misty',
  'Sits out: Brock',
  'Round 3',
  'Brock vs Misty',
  'Sits out: Erika',
  'Group B: Ash, Gary, Koga',
  'Round 1',
  'Koga vs Gary',
  'Sits out: Ash',
  'Round 2',
  'Koga vs Ash',
  'Sits out: Gary',
  'Round 3',
  'Ash vs Gary',
  'Sits out: Koga'
] };

test('an odd group: exactly two matches for everybody in every round, and never as many lines as in older posts, for every size and number of groups', async () => {
  const P = H.page(await H.boot()), shown = P.get('shownRound'); let odd = 0;
  for (let groups = 1; groups <= 16; groups++) for (let n = 3 * groups; n <= Math.min(20 * groups, 60 + groups); n += groups > 4 ? 3 : 1) {
    const players = Array.from({ length: n }, (_, i) => `P${i + 1}`), randomness = require('node:crypto').createHash('sha256').update(`${groups} ${n}`).digest('hex');
    const d = await P.call('computeDeterministicPairings', randomness, [], players, { version: 2, format: 'rr', groups, groupMax: 20, fcfs: 1, event: {} });
    if (d.singleLines) assert.ok(d.singleLines.length > d.lines.length);
    for (const g of d.groups) {
      if (g.players.length % 2 === 0) continue;
      const times = new Map(), pairs = new Set(); odd++;
      [...g.rounds].forEach((r, ri) => [...r.matches].forEach((m, i) => { pairs.add([...m].sort().join()); for (const x of m) { const k = `${shown(g, ri, i)} ${x}`; times.set(k, (times.get(k) || 0) + 1); } }));
      const m = g.players.length; assert.equal(pairs.size, m * (m - 1) / 2); assert.equal(times.size, m * (m - 1) / 2, 'nobody sits out'); assert.ok([...times.values()].every(v => v === 2));
    }
  }
  assert.ok(odd > 500, String(odd));
});
