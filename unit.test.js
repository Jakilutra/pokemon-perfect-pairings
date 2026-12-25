'use strict';
// Unit tests: the pure logic of pairings.html (bracket layout, draw algorithm, fingerprints, post formatting/parsing, input checks).
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { SEED, TS, boot, closeAll, page, plain, mulberry32 } = require('./helpers');

let ctx, P;
before(async () => { ctx = await boot(); P = page(ctx); });
after(closeAll);

const names = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const draw = (seed, seeded, unseeded, opts) => P.plain('computeDeterministicPairings', seed, seeded, unseeded, opts);
const DEFAULT = { pad: true, byeCap: 'half-minus-one', fcfs: 1 };
const sha256 = s => createHash('sha256').update(s).digest('hex');

describe('bracket layout', () => {
  test('standard bracket order', () => {
    assert.deepEqual(plain(P.call('generateBracketOrder', 2)), [1, 2]);
    assert.deepEqual(plain(P.call('generateBracketOrder', 4)), [1, 4, 2, 3]);
    assert.deepEqual(plain(P.call('generateBracketOrder', 8)), [1, 8, 4, 5, 2, 7, 3, 6]);
  });

  test('every first-round match pairs slots that sum to size + 1', () => {
    for (const size of [2, 4, 8, 16, 32, 64]) {
      const order = plain(P.call('generateBracketOrder', size));
      for (let i = 0; i < order.length; i += 2) assert.equal(order[i] + order[i + 1], size + 1, `size ${size}`);
      assert.equal(new Set(order).size, size);
    }
  });

  test('seeds 1 and 2 start in opposite halves, so they can only meet in the final', () => {
    for (const size of [4, 8, 16, 32]) {
      const order = plain(P.call('generateBracketOrder', size));
      assert.ok(order.indexOf(1) < size / 2 && order.indexOf(2) >= size / 2, `size ${size}`);
    }
  });

  test('unpadded fold order pairs first with last', () => {
    assert.deepEqual(plain(P.call('generateFoldOrder', 6)), [1, 6, 2, 5, 3, 4]);
  });
});

describe('drand round lookup', () => {
  test('round numbers follow the quicknet schedule', () => {
    const G = 1692803367;
    assert.equal(P.call('roundFor', G).round, 1);
    assert.equal(P.call('roundFor', G + 1).round, 2);   // first round at or after the time
    assert.equal(P.call('roundFor', G + 3).round, 2);
    assert.equal(P.call('roundFor', G + 4).round, 3);
    assert.equal(P.call('roundFor', Number(TS)).round, 24394072);
  });
  test('times before quicknet genesis are rejected', () => {
    assert.throws(() => P.call('roundFor', 1692803366), /genesis/);
  });
});

describe('draw algorithm', () => {
  test('hashing is SHA-256(randomness|name), checked against node:crypto', async () => {
    const r = await draw(SEED, [], ['Alice', 'Bob'], DEFAULT);
    const row = r.proof.find(x => x.name === 'Alice');
    assert.equal(row.input, `${SEED}|Alice`);
    assert.equal(row.hash, sha256(`${SEED}|Alice`));
  });

  // Pinned results: if these change, previously published draws will no longer verify.
  test('golden: 8 players, 100% FCFS', async () => {
    const r = await draw(SEED, [], 'ABCDEFGH'.split(''), DEFAULT);
    assert.deepEqual(r.matches, ['[1] A vs B [8]', '[4] D vs F [5]', '[2] E vs H [7]', '[3] C vs G [6]']);
  });
  test('golden: 2 seeds + 10 players, 25% byes, 62.5% FCFS', async () => {
    const r = await draw(SEED, ['S1', 'S2'], 'ABCDEFGHIJ'.split(''), { pad: true, byeCap: '0.25', fcfs: 0.625 });
    assert.deepEqual(r.matches, [
      '[1] S1 vs ~BYE 1 [16]', '[8] J vs G [9]', '[4] E vs ~BYE 4 [13]', '[5] C vs B [12]',
      '[2] S2 vs ~BYE 2 [15]', '[7] F vs H [10]', '[3] A vs ~BYE 3 [14]', '[6] D vs I [11]']);
  });
  test('golden: unpadded, 5 players', async () => {
    const r = await draw(SEED, [], 'ABCDE'.split(''), { pad: false, byeCap: '0', fcfs: 0 });
    assert.deepEqual(r.matches, ['[1] A vs ~BYE 1 [6]', '[2] E vs B [5]', '[3] C vs D [4]']);
  });

  test('the randomness changes the draw at every FCFS setting (regression: 100% FCFS used to ignore it)', async () => {
    const seeds = ['11', '22', '33', '44', '55', '66'].map(x => x.repeat(32));
    for (const fcfs of [1, 0.625, 0]) {
      const layouts = new Set();
      for (const s of seeds) layouts.add((await draw(s, [], names('P', 8), { ...DEFAULT, fcfs })).matches.join('|'));
      assert.ok(layouts.size > 1, `fcfs ${fcfs} produced the same bracket for every seed`);
    }
  });

  test('signup order never buys a better slot: shuffling the signup list leaves a full bracket unchanged', async () => {
    const list = names('P', 8);
    const base = (await draw(SEED, [], list, DEFAULT)).matches;
    const rnd = mulberry32(7);
    for (let i = 0; i < 5; i++) {
      const shuffled = [...list].sort(() => rnd() - 0.5);
      assert.deepEqual((await draw(SEED, [], shuffled, DEFAULT)).matches, base);
    }
  });

  test('0% FCFS: admission and placement ignore signup order entirely', async () => {
    const list = names('P', 11);
    const opts = { pad: true, byeCap: '0', fcfs: 0 };
    const a = await draw(SEED, [], list, opts);
    const b = await draw(SEED, [], [...list].reverse(), opts);
    assert.deepEqual(a.matches, b.matches);
  });

  test('100% FCFS admits the first N signups and the waiting list follows signup order', async () => {
    const list = names('P', 11);
    const r = await draw(SEED, [], list, { pad: true, byeCap: '0', fcfs: 1 });   // 0% byes -> 8 places
    assert.deepEqual([...r.admittedUnseeded].sort(), list.slice(0, 8).sort());
    assert.deepEqual(r.substitutes, list.slice(8));
  });

  test('62.5% FCFS reserves the first 5 of 8 places in signup order, hash fills the rest', async () => {
    const list = names('Q', 10);
    const r = await draw(SEED, [], list, { pad: true, byeCap: '0', fcfs: 0.625 });
    assert.equal(r.admittedUnseeded.length, 8);
    for (const n of list.slice(0, 5)) assert.ok(r.admittedUnseeded.includes(n), n);
    assert.equal(r.substitutes.length, 2);
    const hashOf = n => r.proof.find(x => x.name === n).hash;
    const pool = list.slice(5).sort((a, b) => hashOf(a).localeCompare(hashOf(b)));
    assert.deepEqual([...r.admittedUnseeded.filter(n => !list.slice(0, 5).includes(n))].sort(), pool.slice(0, 3).sort());
    assert.deepEqual(r.substitutes, pool.slice(3));            // non-FCFS waiting list is hash-ranked
  });

  test('an unsatisfiable bye limit is an error, not a silent change', async () => {
    await assert.rejects(draw(SEED, ['S1', 'S2', 'S3'], [], { pad: true, byeCap: '0', fcfs: 1 }), /bye limit/);
  });

  test('~BYE k always plays seed k', async () => {
    const r = await draw(SEED, ['S1', 'S2', 'S3'], names('U', 6), { pad: true, byeCap: 'half-minus-one', fcfs: 0 });
    for (const [a, b] of r.pairs) {
      for (const [x, y] of [[a, b], [b, a]]) {
        const m = x.match(/^~BYE (\d+)$/);
        if (!m) continue;
        const k = Number(m[1]);
        if (k <= 3) assert.equal(y, `S${k}`);                       // a real seed
        else assert.ok(!y.startsWith('~BYE'), `slot ${k} is held by an unseeded player`);
      }
    }
  });

  test('unpadded brackets pair first with last and give an odd player one bye', async () => {
    const r = await draw(SEED, [], names('P', 5), { pad: false, byeCap: '0', fcfs: 0 });
    assert.equal(r.bracketSize, 6);
    assert.equal(r.pairs.length, 3);
    assert.equal(r.pairs.flat().filter(x => typeof x === 'string' && x.startsWith('~BYE')).length, 1);
  });

  test('property check: 600 random draws keep every invariant', async () => {
    const rnd = mulberry32(20240229);
    const pick = a => a[Math.floor(rnd() * a.length)];
    const hex = () => Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(rnd() * 16)]).join('');
    let ran = 0;
    for (let i = 0; i < 600; i++) {
      const ns = Math.floor(rnd() * 6);
      const nu = Math.floor(rnd() * 30) + (ns ? 0 : 2);
      const seeded = names('S', ns), un = names('U', nu);
      const cap = pick(['half-minus-one', '0.25', '0.10', '0']);
      const fcfs = pick([1, 0.625, 0]);
      const pad = rnd() < 0.8;
      let r;
      try { r = await draw(hex(), seeded, un, { pad, byeCap: cap, fcfs }); }
      catch (e) { assert.match(e.message, /bye limit/); continue; }
      ran++;
      const ctxInfo = JSON.stringify({ ns, nu, cap, fcfs, pad });
      const flat = r.pairs.flatMap(p => [p[0], p[1]]);
      const players = flat.filter(x => !x.startsWith('~BYE'));
      const entering = ns + r.admittedUnseeded.length;
      assert.equal(new Set(players).size, players.length, 'duplicate ' + ctxInfo);
      assert.equal(players.length, entering, 'missing player ' + ctxInfo);
      assert.equal(r.admittedUnseeded.length + r.substitutes.length, nu, 'admitted + subs ' + ctxInfo);
      for (const [a, b] of r.pairs) assert.ok(!(a.startsWith('~BYE') && b.startsWith('~BYE')), 'bye vs bye ' + ctxInfo);
      if (pad) {
        assert.equal(r.bracketSize & (r.bracketSize - 1), 0, 'power of two ' + ctxInfo);
        const byes = r.bracketSize - entering;
        const max = cap === 'half-minus-one' ? r.bracketSize / 2 - 1 : Math.floor(r.bracketSize * Number(cap) + 1e-9);
        assert.ok(byes <= max, `byes ${byes} > ${max} ` + ctxInfo);
        const guaranteed = Math.floor(r.admittedUnseeded.length * fcfs + 1e-9);
        for (let k = 0; k < guaranteed; k++) assert.ok(r.admittedUnseeded.includes(`U${k + 1}`), 'FCFS signup missing ' + ctxInfo);
        const slotOf = k => r.pairs.flatMap(p => [[p[0], p[2]], [p[1], p[3]]]).find(x => x[1] === k)[0];
        for (let k = 1; k <= ns; k++) assert.equal(slotOf(k), `S${k}`, 'seed slot ' + ctxInfo);
      }
      assert.deepEqual((await draw(SEED, seeded, un, { pad, byeCap: cap, fcfs })).matches,
        (await draw(SEED, seeded, un, { pad, byeCap: cap, fcfs })).matches, 'deterministic ' + ctxInfo);
    }
    assert.ok(ran > 400, `only ${ran} valid runs`);
  });
});

describe('commitment fingerprints', () => {
  const L = (s, u, ts = TS) => P.call('listHash', s, u, ts);
  const POL = (s, u, o, ts = TS) => P.call('drawPolicyHash', s, u, o, ts);

  test('the list fingerprint format is pinned', async () => {
    assert.equal(await L(['S'], ['A', 'B']), sha256(`version 1\ncommunity \ntournament \nround \nts ${TS}\nseeded 1\nS\nunseeded 2\nA\nB`));
  });
  test('the list fingerprint changes with the timestamp, seed order, signup order or a name', async () => {
    const base = await L(['S1', 'S2'], ['A', 'B', 'C']);
    assert.equal(base, await L(['S1', 'S2'], ['A', 'B', 'C']));
    for (const other of [
      await L(['S1', 'S2'], ['A', 'B', 'C'], String(Number(TS) + 1)),
      await L(['S2', 'S1'], ['A', 'B', 'C']),
      await L(['S1', 'S2'], ['C', 'B', 'A']),
      await L(['S1', 'S2'], ['A', 'B', 'c']),
      await L(['S1'], ['S2', 'A', 'B', 'C'])
    ]) assert.notEqual(other, base);
  });
  test('the policy fingerprint changes with padding, bye limit and FCFS', async () => {
    const o = { pad: true, byeCap: 'half-minus-one', fcfs: 1 };
    const base = await POL(['S'], ['A', 'B'], o);
    assert.equal(base, await POL(['S'], ['A', 'B'], { ...o }));
    for (const change of [{ pad: false }, { byeCap: '0.25' }, { fcfs: 0.625 }, { fcfs: 0 }])
      assert.notEqual(await POL(['S'], ['A', 'B'], { ...o, ...change }), base, JSON.stringify(change));
  });
  test('presentation options (@ and seed numbers) are not part of the commitment', async () => {
    const o = { pad: true, byeCap: '0', fcfs: 1 };
    assert.equal(await POL([], ['A', 'B'], { ...o, at: true, tags: false }), await POL([], ['A', 'B'], o));
  });
});

describe('match formatting', () => {
  const fm = (...a) => P.call('formatMatch', ...a);
  test('seed tags, @ prefix and byes', () => {
    assert.equal(fm('Al', 'Bo', 1, 8), '[1] Al vs Bo [8]');
    assert.equal(fm('Al', 'Bo', 1, 8, false), 'Al vs Bo');
    assert.equal(fm('Al', '~BYE 1', 1, 8, true, true, true), '[1] @Al vs ~BYE 1 [8]');
    assert.equal(fm('@Al', 'Bo', 1, 8, true, true, true), '[1] @Al vs @Bo [8]');   // no double @
  });
  test('names that contain "vs" are wrapped in round brackets', () => {
    assert.equal(fm('Sam vs Max', 'Bob', 1, 4), '[1] (Sam vs Max) vs Bob [4]');
    assert.equal(fm('Sam vs Max', 'Bob', 1, 4, true, true, true), '[1] (@Sam vs Max) vs @Bob [4]');
  });
});

describe('forum post formatting and parsing', () => {
  const NASTY = ['Bob', 'Jo*e_x', '[B]oss', '1. Cy', '-dash', 'Zed (EU)', '#hash', 'a~b', 'x<y>z', 'Sam vs Max',
    '[/QUOTE][URL=http://evil.test]click', '[LIST]', '[*]item'];

  test('BBCode: player names cannot inject tags into the post', () => {
    const out = P.call('renderDoc', [{ quote: true, lines: [['[1] [/QUOTE][URL=http://evil.test]x vs Bob [2]']] }], 'bb');
    assert.ok(!out.includes('[/QUOTE][URL='), 'raw injected tags survived');
    assert.equal((out.match(/\[\/QUOTE\]/g) || []).length, 1, 'only the real closing tag may remain');
    assert.ok(!/\[URL=/.test(out.replace(/\u200B/g, '\u0000')) || out.includes('[\u200BURL='));
  });

  for (const fmt of ['md', 'bb']) {
    test(`${fmt}: awkward names survive post -> parsePost`, () => {
      const lines = NASTY.map((n, i) => `[${i + 1}] ${n} vs Opp${i} [${i + 100}]`);
      const doc = P.call('renderDoc', [{ quote: true, lines: lines.map(l => [l]) }], fmt);
      assert.deepEqual(plain(P.call('parsePost', doc).pairings), lines);
    });
    test(`${fmt}: player lists survive post -> parsePost`, () => {
      const doc = P.call('renderDoc', [
        { lines: [[{ b: 'Seeded players (in seed order)' }]] }, { list: 'ol', items: ['Top Seed', '[B]oss'].map(n => [n]) },
        { lines: [[{ b: 'Unseeded players' }]] }, { list: 'ul', items: NASTY.map(n => [n]) }], fmt);
      const parsed = P.call('parsePost', doc);
      assert.deepEqual(plain(parsed.seeded), ['Top Seed', '[B]oss']);
      assert.deepEqual(plain(parsed.unseeded), NASTY);
    });
  }

  test('policy lines map to the exact dropdown values (10% -> "0.10")', () => {
    // every test post carries a fixed First-Come-First-Serve line of 62.5%, so '0.625' below is read from the post, not a default
    const post = pct => `**Maximum bye percentage:** ${pct}\n**FCFS percentage:** 62.5%`;
    assert.equal(P.call('parsePost', post('10%')).byeCap, '0.10');
    assert.equal(P.call('parsePost', post('25%')).byeCap, '0.25');
    assert.equal(P.call('parsePost', post('0%')).byeCap, '0');
    assert.equal(P.call('parsePost', post('50% \\[-1\\]')).byeCap, 'half-minus-one');
    assert.equal(P.call('parsePost', post('10%')).fcfs, '0.625');
    for (const [pct, val] of [['100%', '1'], ['0%', '0']])
      assert.equal(P.call('parsePost', `**FCFS percentage:** ${pct}`).fcfs, val);
  });

  test('the First-Come-First-Serve line is read in both the new wording and the old abbreviation', () => {
    for (const label of ['First-Come-First-Serve percentage', 'FCFS percentage', 'first-come-first-serve percentage'])
      for (const [pct, val] of [['100%', '1'], ['62.5%', '0.625'], ['0%', '0']])
        assert.equal(P.call('parsePost', `**${label}:** ${pct}`).fcfs, val, `${label} ${pct}`);
    assert.equal(P.call('parsePost', 'First-Come-First-Serve admissions: 5').fcfs, undefined, 'only the percentage line is a setting');
  });

  test('timestamps, fingerprints and the unpadded flag are extracted', () => {
    const h1 = 'a'.repeat(64), h2 = 'b'.repeat(64);
    const p = P.call('parsePost', `**Draw time:** x (Unix timestamp \`${TS}\`)  \n**Bracket:** not padded to a power of 2 (first plays last)\n> SHA-256 fingerprint of this list: \`${h1}\`  \n> Draw policy fingerprint: \`${h2}\``);
    assert.equal(p.ts, TS);
    assert.equal(p.pad, false);
    assert.equal(p.hash, h1);
    assert.equal(p.policyHash, h2);
  });

  test('several different timestamps in one paste are flagged as ambiguous', () => {
    const p = P.call('parsePost', `Unix timestamp ${TS}\nUnix timestamp ${Number(TS) + 5}`);
    assert.equal(p.ambiguousTs, true);
  });
});

describe('verifier input checks', () => {
  const VALID = 'Bob\nAl\nCy\nSam vs Max\n@Handle';
  const check = (claimed, extra = {}) => {
    const f = { 'ver-timestamp': TS, 'ver-seeded': '', 'ver-players': VALID, 'ver-claimed': claimed, ...extra };
    for (const [id, v] of Object.entries(f)) ctx.$(id).value = v;
    return P.call('inputError', 'ver');
  };
  test('accepts plain, @-prefixed, bracketed and tagged lines', () => {
    assert.equal(check('[1] Bob vs Al [4]\n[2] Cy vs ~BYE 1 [3]'), '');
    assert.equal(check('Bob vs Al'), '');
    assert.equal(check('[1] @Bob vs @Al [4]'), '');
    assert.equal(check('Match 1: Bob vs Al'), '');
  });
  test('accepts names that contain "vs", with or without @', () => {
    assert.equal(check('[1] (Sam vs Max) vs Bob [4]'), '');
    assert.equal(check('[1] (@Sam vs Max) vs @Bob [4]'), '');
  });
  test('accepts a name that really starts with @', () => {
    assert.equal(check('[1] @Handle vs Bob [4]'), '');
    assert.match(check('[1] Handle vs Bob [4]'), /line 1/);        // the list says "@Handle", so plain "Handle" is not that player
  });
  test('rejects names that are not on the list', () => {
    assert.match(check('[1] Zed vs Bob [4]'), /line 1/);
    assert.match(check('Bob vs Al\nBob vs Nobody'), /line 2/);
  });
  test('rejects lines without "vs"', () => assert.match(check('Bob and Al'), /vs/));
  test('timestamps must be digits without leading zeros', () => {
    assert.match(check('Bob vs Al', { 'ver-timestamp': '0' + TS }), /timestamp/i);
    assert.match(check('Bob vs Al', { 'ver-timestamp': '12ab' }), /timestamp/i);
    assert.equal(check('Bob vs Al', { 'ver-timestamp': TS }), '');
  });
  test('draw times must lie between the start of drand quicknet and 2100 (typos like an extra digit are caught)', () => {
    const ok = ['1692803367', '1765985580', '4102444800'];
    const bad = ['1692803366', '1000000000', '4102444801', '1765985580000', '17659855800', '99999999999999999999'];
    for (const ts of ok) assert.equal(check('Bob vs Al', { 'ver-timestamp': ts }), '', ts);
    for (const ts of bad) assert.match(check('Bob vs Al', { 'ver-timestamp': ts }), /between 1692803367 .* 4102444800/, ts);
    // the same rule on the Generate tab
    const gen = ts => { for (const [id, v] of Object.entries({ 'gen-timestamp': ts, 'gen-seeded': '', 'gen-players': 'A\nB\nC' })) ctx.$(id).value = v; return P.call('inputError', 'gen', true); };
    for (const ts of ok) assert.equal(gen(ts), '', ts);
    for (const ts of bad) assert.match(gen(ts), /between 1692803367 .* 4102444800/, ts);
  });
  test('~BYE names are reserved', () => {
    assert.match(check('Bob vs Al', { 'ver-players': 'Bob\n~BYE 1' }), /reserved/);
  });
  test('names are de-duplicated ignoring case', () => {
    assert.deepEqual(plain(P.call('findDuplicateNames', ['Alice'], ['alice', 'Bob'])), ['alice']);
    assert.deepEqual(plain(P.call('findDuplicateNames', ['Alice'], ['Alicia'])), []);
  });
  test('player lists are trimmed, collapsed and stripped of zero-width characters', () => {
    assert.deepEqual(plain(P.call('parsePlayers', '  Al   Bo \n\n\tCy\r\nD\u200Bi\n')), ['Al Bo', 'Cy', 'Di']);
  });
});
