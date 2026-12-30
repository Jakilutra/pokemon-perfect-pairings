'use strict';
// Whoever wins takes over the better seed of the two, in every bracket.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const rnd = mulberry32(1057), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)], res = w => ({ win: w, go: null, a: w ? 0 : 2, b: w ? 2 : 0, t: 0, how: '', at: 0, note: '' });
const slots = B => { let o = [1, 2]; while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); return o; };
const pairsOf = (n, team) => { const B = 2 ** Math.max(1, Math.ceil(Math.log2(n))), o = slots(B), name = s => s <= n ? team ? `p${s}: p${s}a, p${s}b, p${s}c` : `p${s}` : `~BYE ${s - n}`; return Array.from({ length: B / 2 }, (_, i) => [name(o[2 * i]), name(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };
const now = tag => Number(String(tag).split('→').at(-1)), rounds = (P, pairs, r, kind) => [...P.call('bracketRounds', pairs, r, kind)].map(x => [...x]);
const playAll = (P, pairs, kind) => { const r = {}; for (;;) { const open = rounds(P, pairs, r, kind).flat().filter(m => m.known && !m.result && !m.skip); if (!open.length) return r; r[pick(open).key] = res(R(2)); } };

describe('the names of the rounds', () => {
  test('Round 1 and Round 2 come before any other name but Final, in every bracket, its picture, its posts and its deadlines', async () => {
    const P = page(await boot()), titles = (n, kind, team) => rounds(P, pairsOf(n, team), {}, kind).map(r => r[0].phase || r[0].title), end = ['Quarterfinals', 'Semifinals', 'Final'];
    for (const [n, want] of [[2, ['Final']], [4, ['Round 1', 'Final']], [8, ['Round 1', 'Round 2', 'Final']], [16, ['Round 1', 'Round 2', 'Semifinals', 'Final']], [32, ['Round 1', 'Round 2', ...end]], [64, ['Round 1', 'Round 2', 'Round 3', ...end]]]) { assert.deepEqual(titles(n, true), want); assert.deepEqual(titles(n - (n > 2 ? 1 : 0), 'third'), n > 2 ? [...want, 'Third-place match'] : want); assert.deepEqual(titles(n, 'teams', true).filter(t => !/tie/.test(t)), want); assert.deepEqual(titles(n, 'bo3').filter(t => !/tie/.test(t)), want); }
    assert.deepEqual(titles(32, 'reset').filter(t => /^Winners/.test(t)), ['Winners round 1', 'Winners round 2', 'Winners quarterfinals', 'Winners semifinals', 'Winners final']); assert.deepEqual(titles(8, 'reset').filter(t => /^Winners/.test(t)), ['Winners round 1', 'Winners round 2', 'Winners final']); assert.deepEqual(titles(32, 'double').filter(t => /^Losers/.test(t)), [1, 2, 3, 4, 5, 6, 7].map(i => `Losers round ${i}`).concat('Losers final'));
    const c = await boot(); await H.hostDraw(c, { players: Array.from({ length: 20 }, (_, i) => `n${i}`).join('\n') }); const heads = () => [...c.document.querySelectorAll('svg text')].map(t => t.textContent).filter(t => /^(Round \d|Quarterfinals|Semifinals|Final)$/.test(t)); assert.deepEqual([...new Set(heads())].sort(), ['Final', 'Quarterfinals', 'Round 1', 'Round 2', 'Semifinals']);
    c.$('tab-play').click(); assert.deepEqual([...c.document.querySelectorAll('#deadline-list > div > p')].map(p => p.textContent), ['Round 1', 'Round 2', ...end]); assert.match(c.window.eval(`renderDoc(document.getElementById('remind-preview')._blocks, 'md')`), /^## Reminder: Round 1\n/);
    const t = await boot(); await H.hostDraw(t, { format: 'teams', players: Array.from({ length: 9 }, (_, i) => `T${i}: a${i}, b${i}`).join('\n') }); t.$('tab-play').click(); t.$('play-swaps').value = 'order'; t.$('play-swaps').dispatchEvent(new t.window.Event('change', { bubbles: true })); t.document.querySelector('[data-lineup]').click(); assert.match(t.$('lineup-title').textContent, /^Line-ups for round [12]: /);
  });
});

describe('taking over seeds', () => {
  test('single elimination: in every round the seeds are the usual ones, whoever has them now', async () => {
    const P = page(await boot());
    for (let i = 0; i < 200; i++) {
      const n = 2 + R(39), pairs = pairsOf(n), r = playAll(P, pairs, true); let size = pairs.length * 2;
      for (const round of rounds(P, pairs, r, true)) {
        const o = slots(size); round.forEach((m, k) => { assert.deepEqual([...m.tags].map(now), [o[2 * k], o[2 * k + 1]], 'the same as a bracket that starts here'); m.ids.forEach((id, s) => assert.equal(Number(String(m.tags[s]).split('→')[0]), id.startsWith('p') ? Number(id.slice(1)) : n + Number(id.slice(5)), 'and it starts with their own')); });
        size /= 2;
      }
    }
  });
  test('what is shown: 10 beats 7 and is 7 from then on, and then takes 2', async () => {
    const P = page(await boot()), pairs = pairsOf(16), r = {}, at = () => rounds(P, pairs, r, 'third').flat(), of = id => at().filter(m => m.ids.includes(id)).map(m => m.tags[m.ids.indexOf(id)]), beat = (a, b) => { const m = at().find(x => x.known && !x.result && x.ids.includes(a) && x.ids.includes(b)); r[m.key] = res(m.ids.indexOf(a)); };
    for (let s = 1; s <= 8; s++) beat(s === 7 ? 'p10' : `p${s}`, s === 7 ? 'p7' : `p${17 - s}`); assert.deepEqual(of('p10'), ['10', '10→7']); assert.deepEqual(of('p7'), ['7']); beat('p10', 'p2'); assert.deepEqual(of('p10'), ['10', '10→7', '10→7→2']);
    beat('p1', 'p8'); beat('p5', 'p4'); beat('p3', 'p6'); beat('p1', 'p5'); beat('p3', 'p10'); assert.deepEqual(of('p5'), ['5', '5', '5→4', '5→4'], 'after losing to 1 they are still left with 4'); assert.deepEqual(of('p10').at(-1), '10→7→2→3', 'for third place: they lost to 3, so that is the seed they are left with'); assert.deepEqual(of('p3'), ['3', '3', '3', '3→2']);
  });
  test('double elimination: the two swap, so nobody has the same seed as somebody else who is still in it', async () => {
    const P = page(await boot());
    for (const kind of ['double', 'reset']) for (let i = 0; i < 150; i++) {
      const n = 3 + R(30), pairs = pairsOf(n), r = playAll(P, pairs, kind), all = rounds(P, pairs, r, kind); let size = pairs.length * 2;
      for (const round of all) {
        const seeds = round.flatMap(m => [...m.tags]).filter(Boolean).map(now); assert.equal(new Set(seeds).size, seeds.length, 'once each');
        if (round[0].part === 'W') { assert.deepEqual([...seeds].sort((a, b) => a - b), Array.from({ length: size }, (_, k) => k + 1)); size /= 2; }
        for (const m of round) if (m.side >= 0 && m.part !== 'S') { const later = all.flat().filter(x => x.round > m.round && x.part !== 'S'), next = later.find(x => x.ids.includes(m.through)), down = later.find(x => x.ids.includes(m.dropped)), two = [...m.tags].map(now); if (next) assert.equal(now(next.tags[next.ids.indexOf(m.through)]), Math.min(...two)); if (down && !m.out) assert.equal(now(down.tags[down.ids.indexOf(m.dropped)]), Math.max(...two)); }
      }
      const final = all.flat().find(m => m.part === 'F'); assert.deepEqual([...final.tags].map(now), [1, 2]); const second = all.flat().find(m => m.part === 'S'); if (second?.known) second.ids.forEach((id, s) => assert.equal(second.tags[s], final.tags[final.ids.indexOf(id)], 'the same two seeds in the second set'));
    }
  });
  test('a long way through the losers bracket is shortened in the picture, and the names stay readable', async () => {
    const c = await boot(), P = page(c), pairs = pairsOf(32), r = {}; for (;;) { const o = rounds(P, pairs, r, 'reset').flat().filter(m => m.known && !m.result && !m.skip); if (!o.length) break; const m = o[0]; r[m.key] = res(m.part === 'W' ? 1 : 0); }
    const tags = rounds(P, pairs, r, 'reset').flat().flatMap(m => [...m.tags]), long = Math.max(...tags.map(t => t.split('→').length)); assert.ok(long > 4); const { svg } = P.call('bracketPicture', pairs, { format: 'double', reset: true, pad: true }, {}, [], r), shown = [...svg.querySelectorAll('text')].map(t => t.textContent).filter(t => /^\[.*→/.test(t)); assert.ok(shown.some(t => /^\[\d+→…→\d+\]$/.test(t))); assert.ok(shown.every(t => t.split('→').length <= 4));
  });
  test('team brackets too', async () => {
    const P = page(await boot());
    for (let i = 0; i < 80; i++) { const n = 2 + R(15), pairs = pairsOf(n, true), r = playAll(P, pairs, 'teams'); let size = pairs.length * 2; for (const round of rounds(P, pairs, r, 'teams').filter(x => x[0].part === 'M')) { const o = slots(size), duels = [...new Set(round.map(m => m.duel))]; assert.deepEqual(duels.flatMap(d => [...d.ranks]).map(now), o); size /= 2; } }
  });
  test('on the page: in the picture and the post, and not if the slots are switched off', async () => {
    for (const format of ['bracket', 'double']) {
      const c = await boot(); await H.hostDraw(c, { format, players: 'A\nB\nC\nD\nE\nF\nG\nH' }); c.$('tab-play').click(); const S = () => c.window.eval('playState()'), m = S().matches.find(x => String(x.tags[1]) === '7' || String(x.tags[0]) === '7'), low = [...m.tags].map(Number).indexOf(7), high = String(m.tags[1 - low]);
      c.window.eval('setResult')(m.key, res(low)); for (const x of [...S().matches].filter(y => y.known && !y.result)) c.window.eval('setResult')(x.key, res([...x.tags].map(Number).indexOf(Math.min(...[...x.tags].map(Number)))));
      const post = c.window.eval(`renderDoc(playDoc(playState()), 'md')`), text = [...c.document.querySelectorAll('#play-view svg text')].map(t => t.textContent); assert.match(post, new RegExp(`\\[7→${high}\\\\\\]`)); assert.ok(text.includes(`[7→${high}]`)); if (format === 'double') assert.ok(text.includes(`[${high}→7]`), 'whoever lost to 7 has it now'); c.window.eval('lastDraw').tags = false; c.window.eval('renderPlay')(); assert.ok(![...c.document.querySelectorAll('#play-view svg text')].some(t => /→/.test(t.textContent))); assert.doesNotMatch(c.window.eval(`renderDoc(playDoc(playState()), 'md')`), /→/);
    }
  });
});
