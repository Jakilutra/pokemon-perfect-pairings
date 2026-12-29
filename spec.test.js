'use strict';
// Spec tests: the "How every hash is calculated" guide shown on the page is checked against the real code.
//   - The worked examples in the guide are recomputed here with node:crypto.
//   - A second, independent implementation of the draw is written below purely from the guide's wording
//     (it shares no code with the page) and must agree with the page on hundreds of random drawings.
// If one of these fails, either the page or its written guide is wrong. Fix whichever one drifted.
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { boot, closeAll, page, plain, mulberry32 } = require('./helpers');

let ctx, P, GUIDE;
before(async () => {
  ctx = await boot();
  P = page(ctx);
  GUIDE = ctx.$('hash-guide-text').textContent;
});
after(closeAll);

const sha = text => createHash('sha256').update(text, 'utf8').digest('hex');

// ---- reference implementation, written from the guide ----
const listText = (ts, seeded, unseeded, ev = {}, version = 2) =>
  [`version ${version}`, `community ${ev.community ?? ''}`, `tournament ${ev.tournament ?? ''}`, `round ${ev.round ?? ''}`, `ts ${ts}`, `seeded ${seeded.length}`, ...seeded, `unseeded ${unseeded.length}`, ...unseeded].join('\n');
const policyText = (ts, seeded, unseeded, { pad, cap, share }, ev, version = 2) =>
  [listText(ts, seeded, unseeded, ev, version), `pad=${pad ? 1 : 0}`, `byeCap=${pad ? cap : 'n/a'}`, `fcfs=${pad ? String(share) : 'n/a'}`].join('\n');

function slotOrder(B) {                    // guide step 9
  let order = [1, 2];
  while (order.length < B) { const n = order.length * 2; order = order.flatMap(s => [s, n + 1 - s]); }
  return order;
}

function referenceDraw({ randomness, seeded, unseeded, pad, cap, share, version }) {
  const hash = name => sha(`${randomness}|${name}`);                           // step 4
  const lowestFirst = (a, b) => (hash(a) < hash(b) ? -1 : hash(a) > hash(b) ? 1 : 0);
  const placementHash = name => (version === 1 ? hash(name) : sha(`bracket|${randomness}|${name}`));   // step 8
  const lowestPlacement = (a, b) => (placementHash(a) < placementHash(b) ? -1 : 1);
  let slots, order, play, subs = [], B;
  if (pad) {                                                                    // step 7
    const limit = size => (cap === 'half-minus-one' ? size / 2 - 1 : Math.floor(size * Number(cap)));
    let N = unseeded.length, E;
    for (; N >= 0; N--) {
      E = seeded.length + N;
      B = 2; while (B < E) B *= 2;
      if (B - E <= limit(B)) break;
    }
    if (N < 0) return null;
    const F = Math.floor(N * share);
    const first = unseeded.slice(0, F);
    const rest = unseeded.slice(F).sort(lowestFirst);
    play = [...first, ...rest.slice(0, N - F)].sort(lowestPlacement);          // step 8
    subs = share === 1 ? unseeded.slice(F) : rest.slice(N - F);
    slots = [...seeded, ...play];
    for (let k = E + 1; k <= B; k++) slots.push(`~BYE ${B - k + 1}`);
    order = slotOrder(B);
  } else {                                                                      // step 9, not padded
    play = [...unseeded].sort(lowestPlacement);
    const n = seeded.length + play.length;
    B = Math.max(2, n + (n % 2));
    slots = [...seeded, ...play];
    if (B > n) slots.push('~BYE 1');
    order = [];
    for (let i = 1; i <= B / 2; i++) order.push(i, B + 1 - i);
  }
  const pairs = [];
  for (let i = 0; i < order.length; i += 2) pairs.push([slots[order[i] - 1], slots[order[i + 1] - 1]]);
  return { pairs, play, subs, B };
}

describe('the guide shown on the page', () => {
  test('its worked examples are correct (recomputed with node:crypto)', () => {
    const randomness = '0123456789abcdef'.repeat(4);
    for (const name of ['Alice', 'Bob', 'Cara']) assert.ok(GUIDE.includes(sha(`${randomness}|${name}`)), `player hash for ${name}`);
    const seeded = ['Ash'], unseeded = ['Alice', 'Bob', 'Cara'], ts = '1765985580';
    const ev = { community: 'Perfect', tournament: 'Winter Cup', round: '1' };
    assert.ok(GUIDE.includes(sha(listText(ts, seeded, unseeded, ev))), 'list fingerprint example');
    assert.ok(GUIDE.includes(sha(policyText(ts, seeded, unseeded, { pad: true, cap: 'half-minus-one', share: 1 }, ev))), 'policy fingerprint example');
  });

  test('the "lowest hash first" example order in the guide is the order the hashes really give', () => {
    const randomness = '0123456789abcdef'.repeat(4);
    const order = ['Alice', 'Bob', 'Cara'].sort((a, b) => (sha(`${randomness}|${a}`) < sha(`${randomness}|${b}`) ? -1 : 1));
    assert.notDeepEqual(order, ['Alice', 'Bob', 'Cara'], 'the example would prove nothing if signup order and hash order were the same');
    assert.ok(GUIDE.includes(`so here: ${order.join(', ')}`), `the guide should say: so here: ${order.join(', ')}`);
  });

  test('it quotes the same drand constants and round example as the code', () => {
    assert.ok(GUIDE.includes(P.get('DRAND_CHAIN')));
    assert.ok(GUIDE.includes(String(P.get('DRAND_GENESIS'))));
    assert.match(GUIDE, /one round every 3 seconds/);
    assert.equal(P.call('roundFor', 1765985580).round, 24394072);
    assert.ok(GUIDE.includes('T = 1765985580 gives round 24394072'));
  });

  test('it spells out the exact line formats that are hashed', () => {
    for (const piece of ['ts <Unix timestamp>', 'seeded <number of seeded players>', 'unseeded <number of unseeded players>',
      'pad=', 'byeCap=', 'fcfs=', 'half-minus-one', 'byeCap=n/a', 'fcfs=n/a', 'SHA-256( randomness + "|" + name )', 'SHA-256( "bracket|" + randomness + "|" + name )', '~BYE 1'])
      assert.ok(GUIDE.includes(piece), piece);
  });
});

describe('the code follows the guide', () => {
  test('player lists are normalised as step 2 says', async () => {
    assert.deepEqual(plain(P.call('parsePlayers', 'Al\u200Bice\nNon\u00A0 Breaking\n\u200B\n\u3000Wide\uFEFF')), ['Alice', 'Non Breaking', 'Wide']);
    assert.match(GUIDE, /Zero-width spaces \(U\+200B\) are removed.*non-breaking spaces/);
    assert.deepEqual(plain(P.call('parsePlayers', '  Al \t  Bo \n\n  Cy  \r\n')), ['Al Bo', 'Cy']);
  });

  test('round numbers follow the formula in step 3', () => {
    const rnd = mulberry32(11);
    for (let i = 0; i < 200; i++) {
      const T = 1692803367 + Math.floor(rnd() * 400000000);
      assert.equal(P.call('roundFor', T).round, Math.ceil((T - 1692803367) / 3) + 1, String(T));
    }
  });

  test('list and policy fingerprints are the SHA-256 of the texts in steps 5 and 6', async () => {
    const rnd = mulberry32(5);
    const pick = a => a[Math.floor(rnd() * a.length)];
    for (let i = 0; i < 60; i++) {
      const seeded = Array.from({ length: Math.floor(rnd() * 4) }, (_, k) => `Seed ${k}`);
      const unseeded = Array.from({ length: 1 + Math.floor(rnd() * 12) }, (_, k) => pick(['Zoë', '日本', "O'Neil", 'x vs y', 'Plain']) + ' ' + k);
      const ts = String(1700000000 + Math.floor(rnd() * 100000000));
      const version = 1 + (i % 2), pad = rnd() < 0.7, cap = pick(['half-minus-one', '0.25', '0.10', '0']), share = pick([1, 0.625, 0]);
      assert.equal(await P.call('listHash', seeded, unseeded, ts, {}, version), sha(listText(ts, seeded, unseeded, {}, version)));
      assert.equal(await P.call('drawPolicyHash', seeded, unseeded, { pad, byeCap: cap, fcfs: share, version }, ts),
        sha(policyText(ts, seeded, unseeded, { pad, cap, share }, {}, version)));
    }
  });

  test('an independent implementation of steps 4 to 9 matches the page on 400 random drawings, in both versions', async () => {
    const rnd = mulberry32(2024);
    const pick = a => a[Math.floor(rnd() * a.length)];
    const hex = () => Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(rnd() * 16)]).join('');
    const NAMES = ['Zoë', '日本語', "O'Neil", 'x vs y', 'Plain', 'a|b', 'UPPER', 'lower'];
    let compared = 0, refused = 0;
    for (let i = 0; i < 400; i++) {
      const seeded = Array.from({ length: Math.floor(rnd() * 6) }, (_, k) => `Seed ${k + 1}`);
      const unseeded = Array.from({ length: Math.floor(rnd() * 32) + (seeded.length ? 0 : 2) }, (_, k) => `${pick(NAMES)} ${k + 1}`);
      const opts = { version: 1 + (i % 2), randomness: hex(), seeded, unseeded, pad: rnd() < 0.8, cap: pick(['half-minus-one', '0.25', '0.10', '0']), share: pick([1, 0.625, 0]) };
      const expected = referenceDraw(opts);
      let actual;
      try { actual = plain(await P.call('computeDeterministicPairings', opts.randomness, seeded, unseeded, { pad: opts.pad, byeCap: opts.cap, fcfs: opts.share, version: opts.version })); }
      catch (e) { assert.equal(expected, null, `page refused but the guide says it fits: ${JSON.stringify(opts)}`); refused++; continue; }
      assert.ok(expected, `guide says no draw is possible but the page made one: ${JSON.stringify(opts)}`);
      const where = JSON.stringify({ ...opts, randomness: opts.randomness.slice(0, 8) + '…' });
      assert.deepEqual(actual.pairs.map(p => [p[0], p[1]]), expected.pairs, 'first-round matches ' + where);
      assert.deepEqual(actual.admittedUnseeded, expected.play, 'who plays ' + where);
      assert.deepEqual(actual.substitutes, expected.subs, 'substitutes ' + where);
      assert.equal(actual.bracketSize, expected.B, 'bracket size ' + where);
      compared++;
    }
    assert.ok(compared > 300, `only ${compared} drawings compared`);
    assert.ok(refused > 0, 'the random cases should include some that cannot be drawn');
  });
});

// Groups kept apart, from step 8 (a to e), with the random numbers of step 11
// unseeded: everyone who signed up; playing: those of them who got in, in signup order; order: the slots from the top down, if the bracket has no byes to fill it up;
// possible: whether the groups can be kept apart at all
function referenceApart({ randomness, seeded, unseeded, letters, playing = unseeded, order: given, possible = true }) {
  let k = 0, numbers = [];
  const pick = m => {
    for (;;) {
      if (!numbers.length) numbers = sha(`kept apart|${randomness}|slots|${k++}`).match(/.{8}/g).map(h => parseInt(h, 16));
      const x = numbers.shift();
      if (x < Math.floor(4294967296 / m) * m) return x % m;
    }
  };
  const all = [...seeded, ...unseeded], E = seeded.length + playing.length, group = n => letters[all.indexOf(n)];
  let B = 2; while (B < E) B *= 2;
  if (given) B = given.length;
  const order = given || slotOrder(B);
  for (;;) {
    const slots = Array(B + 1).fill(null), left = [...playing];
    seeded.forEach((n, i) => { slots[i + 1] = n; });
    for (let s = E + 1; s <= B; s++) slots[s] = `~BYE ${B - s + 1}`;
    const fill = s => { if (!slots[s]) slots[s] = left.splice(pick(left.length), 1)[0]; };
    let again = false;
    for (let i = 0; i < B && !again; i += 2) {
      const [a, b] = [order[i], order[i + 1]];
      if (a > E || b > E) continue;
      fill(a); fill(b);
      again = possible && group(slots[a]) !== '-' && group(slots[a]) === group(slots[b]);
    }
    if (again) continue;
    for (const s of order) fill(s);
    return Array.from({ length: B / 2 }, (_, i) => [slots[order[2 * i]], slots[order[2 * i + 1]]]);
  }
}

describe('keeping groups apart follows the guide', () => {
  test('its example is right', () => {
    const pairs = referenceApart({ randomness: '0123456789abcdef'.repeat(4), seeded: ['Ann', 'Bob'], unseeded: ['Cy', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal'], letters: 'ABABABAB' });
    assert.ok(GUIDE.includes('apart=ABABABAB, and the matches are:\n' + pairs.map(p => `  ${p.join(' vs ')}`).join('\n')));
  });

  test('an independent implementation matches the page on 150 random drawings, and so do the fingerprints', async () => {
    const rnd = mulberry32(3003);
    for (let i = 0; i < 150; i++) {
      const G = 2 + Math.floor(rnd() * 7), n = G * (2 + Math.floor(rnd() * 4)), seeds = rnd() < 0.7 ? G : 0, all = Array.from({ length: n }, (_, k) => `Player ${k + 1}`);
      const letters = all.map((_, k) => rnd() < 0.05 ? '-' : String.fromCharCode(65 + k % G)).join(''), randomness = sha(`draw ${i}`);
      const opts = { version: 2, apart: letters, pad: true, byeCap: 'half-minus-one', fcfs: 1 }, [seeded, unseeded] = [all.slice(0, seeds), all.slice(seeds)];
      const d = plain(await P.call('computeDeterministicPairings', randomness, seeded, unseeded, opts));
      assert.deepEqual(d.pairs.map(p => p.slice(0, 2)), referenceApart({ randomness, seeded, unseeded, letters }), letters);
      assert.equal(await P.call('drawPolicyHash', seeded, unseeded, opts, '1765985580'), sha(`${policyText('1765985580', seeded, unseeded, { pad: true, cap: 'half-minus-one', share: 1 }, {}, 2)}\napart=${letters}`));
    }
  });
});

describe('keeping groups apart in the less usual brackets', () => {
  test('with substitutes, without byes and with groups that cannot be kept apart it follows the guide too, and the same players get in as without it', async () => {
    const rnd = mulberry32(3103), seen = { substitutes: 0, unpadded: 0, impossible: 0 };
    for (let i = 0; i < 300; i++) {
      const n = 3 + Math.floor(rnd() * 20), seeds = Math.floor(rnd() * Math.min(n - 1, 6)), all = Array.from({ length: n }, (_, k) => `Player ${k + 1}`), pad = rnd() < 0.7;
      const letters = all.map(() => 'ABC-'[Math.floor(rnd() * (i % 5 ? 4 : 1.3))]).join(''), randomness = sha(`other ${i}`), [seeded, unseeded] = [all.slice(0, seeds), all.slice(seeds)];
      const opts = { version: 2, apart: letters, pad, byeCap: ['0', '0.25', 'half-minus-one'][Math.floor(rnd() * 3)], fcfs: [0, 0.5, 1][Math.floor(rnd() * 3)] };
      let d; try { d = plain(await P.call('computeDeterministicPairings', randomness, seeded, unseeded, opts)); } catch (e) { continue; }   // no bracket with this bye limit
      assert.deepEqual(d.substitutes, plain(await P.call('computeDeterministicPairings', randomness, seeded, unseeded, { ...opts, apart: '' })).substitutes);
      const playing = unseeded.filter(x => !d.substitutes.includes(x)), E = seeds + playing.length, letter = x => letters[all.indexOf(x)];
      let B = 2; while (B < E) B *= 2;
      const order = pad ? slotOrder(B) : plain(P.call('generateFoldOrder', E + E % 2)), possible = P.call('countApart', [...letters.slice(0, seeds)], playing.map(letter), order) > 0n;
      assert.deepEqual(d.pairs.map(p => p.slice(0, 2)), referenceApart({ randomness, seeded, unseeded, letters, playing, order, possible }), `${letters} ${JSON.stringify(opts)}`);
      if (d.substitutes.length) seen.substitutes++; if (!pad) seen.unpadded++; if (!possible) seen.impossible++;
    }
    assert.ok(Object.values(seen).every(x => x > 20), JSON.stringify(seen));
  });
});

describe('rounding has no hidden edge cases', () => {
  // The page rounds with Math.floor(x + 1e-9) as a safeguard; the guide (and the reference draw above) use a plain floor.
  // They can only differ if some supported value lands within 1e-9 below a whole number. These tests prove that never happens
  // for the values the tool offers, and fail if someone adds an option that would need the two to be reconsidered.
  test('the dropdowns only offer bye limits and First-Come-First-Serve shares that the guide covers', () => {
    assert.deepEqual([...ctx.$('opt-bye-cap').options].map(o => o.value).sort(), ['0', '0.10', '0.25', 'half-minus-one']);
    assert.deepEqual([...ctx.$('opt-fcfs').options].map(o => Number(o.value)).sort(), [0, 0.625, 1]);
    assert.deepEqual([...ctx.$('ver-bye-cap').options].map(o => o.value).sort(), ['0', '0.10', '0.25', 'half-minus-one']);
    assert.deepEqual([...ctx.$('ver-fcfs').options].map(o => Number(o.value)).sort(), [0, 0.625, 1]);
  });

  test('bye limits: the safeguard never changes a result, for every bracket size up to 16 million slots', () => {
    for (let k = 1; k <= 24; k++) {
      const size = 2 ** k;
      for (const cap of ['0.25', '0.10', '0']) {
        const x = size * Number(cap);
        assert.equal(Math.floor(x + 1e-9), Math.floor(x), `size ${size}, limit ${cap}`);
      }
    }
  });

  test('First-Come-First-Serve counts: the safeguard never changes a result, for up to 200,000 players', () => {
    for (const share of [1, 0.625, 0]) {
      for (let n = 0; n <= 200000; n++) {
        const x = n * share;
        if (Math.floor(x + 1e-9) !== Math.floor(x)) assert.fail(`share ${share}, N ${n}`);
      }
    }
  });

  test('"100% share" means exactly 1, so the page\'s >= 1 and the guide\'s "share is 100%" agree', () => {
    for (const share of [1, 0.625, 0]) assert.equal(share >= 1, share === 1);
  });
});
