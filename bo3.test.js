'use strict';
// Bo3 bracket: two opponents in every round, and a tiebreaker for whoever is at 1-1.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]');
const sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const rnd = mulberry32(716), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const result = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : 0, b: win === 1 ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more });
const slots = B => { let o = [1, 2]; while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); return o; };
const pairsOf = (n, B = 2 ** Math.max(1, Math.ceil(Math.log2(n)))) => { const o = slots(B), name = s => s <= n ? `P${s}` : `~BYE ${B - s + 1}`; return Array.from({ length: B / 2 }, (_, i) => [name(o[2 * i]), name(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };
const rounds = (P, pairs, results, log = []) => [...P.call('bracketRounds', pairs, results, 'bo3', log)].map(r => [...r]);
const visible = (c, id) => !c.$(id).classList.contains('hidden');
const settle = () => H.sleep(40);
const verify = async (posts, change) => { const v = await H.verifierFrom(posts, change), r = await H.runVerify(v); return r.banner || r.toast; };
const draw = { format: 'bo3', seeded: 'Ann\nBob\nCy\nDee', players: 'Eve\nFlo\nGus\nHal\nIda\nJo\nKim\nLou\nMax' };

// Step 9, the part on Bo3 brackets, written from its words. seats: the players by seed, from 1. beats(a, b, what) names the winner.
function fromGuide(seats, beats) {
  const met = [], isBye = x => /^~BYE/.test(x);
  for (let B = seats.length - 1, round = 1; ; B /= 2, round++) {
    const wins = new Map(), play = (s, t, what) => { const [a, b] = [seats[s], seats[t]]; if (isBye(b)) { wins.set(s, (wins.get(s) || 0) + 1); return s; } const w = beats(a, b, `${round} ${what}`) === a ? s : t; met.push(`${round} ${what}: ${a} ${b}`); wins.set(w, (wins.get(w) || 0) + 1); return w; };
    if (B === 2) { play(1, 2, 'set 1'); play(1, 2, 'set 2'); if (wins.size === 2) wins.set(play(1, 2, 'tiebreaker'), 9); return { met: met.sort(), champion: seats[[1, 2].find(s => wins.get(s) >= 2)] }; }
    const next = [];
    for (let s = 1; s < B / 2; s += 2) {
      play(s, B + 1 - s, 'set 1'); play(s + 1, B - s, 'set 1'); play(s, B - s, 'set 2'); play(s + 1, B + 2 - (s + 1), 'set 2');
      const four = [s, s + 1, B - s, B + 1 - s], both = four.filter(x => wins.get(x) === 2), even = four.filter(x => wins.get(x) === 1), late = [];
      while (even.length) late.push(play(even.shift(), even.pop(), 'tiebreaker'));
      const left = [...both, ...late.sort((a, b) => a - b)]; assert.equal(left.length, 2);
      next[s] = seats[left[0]]; next[s + 1] = seats[left[1]];
    }
    seats = next;
  }
}

describe('the matches of a Bo3 bracket', () => {
  test('a tournament that was played like this comes out the same: RBY World Championship 7 on Pokémon Perfect, by seed', async () => {
    const P = page(await boot()), pairs = pairsOf(16).map(([, , a, b]) => [`${a}`, `${b}`, a, b]);
    // [seed] vs [seed], and who won, in the order of the post
    const post = [
      '1v16:1 8v9:9 4v13:13 5v12:5 2v15:2 7v10:7 3v14:3 6v11:11 1v15:1 8v10:10 4v14:4 5v11:5 2v16:2 7v9:7 3v13:3 6v12:6', '4v13:13 6v11:6 9v10:10',
      '1v10:10 13v5:5 2v7:7 3v6:6 1v7:1 13v6:6 2v10:2 3v5:5', '1v10:1 2v7:7', '1v6:6 7v5:5 1v5:1 7v6:6', '1v5:5', '6v5:5 6v5:5', ''].map(r => r.split(' ').filter(Boolean).map(x => x.split(/[v:]/)));
    const tags = ['1 16 8 9 4 13 5 12 2 15 7 10 3 14 6 11 1 15 8 10 4 14 5 11 2 16 7 9 3 13 6 12', '4 13 6 11 9 10', '1 10→8 13→4 5 2 7 3 6 1 7 13→4 6 2 10→8 3 5', '1 10→8 2 7', '1 6→4 7→2 5→3 1 5→3 7→2 6→4', '1 5→3', '6→4→1 5→3→2 6→4→1 5→3→2', ''];
    let results = {};
    post.forEach((want, r) => {
      const got = rounds(P, pairs, results)[r].filter(m => m.known);
      assert.deepEqual(got.map(m => [...m.ids]), want.map(([a, b]) => [a, b])); assert.equal(got.flatMap(m => [...m.tags]).join(' '), tags[r]);
      got.forEach((m, i) => { results = plain(P.call('changeBracket', pairs, results, m.key, result([...m.ids].indexOf(want[i][2])), 'bo3')).results; });
    });
    assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, results, 'bo3')), '5');
  });

  test('played to the end it follows the guide: 1500 random tournaments of 2 to 130 players, in any order of play', async () => {
    const P = page(await boot()); let needed = 0;
    for (let i = 0; i < 1500; i++) {
      const n = i % 50 ? 2 + R(33) : 2 + R(129), pairs = pairsOf(n), seats = []; pairs.forEach(([a, b, x, y]) => { seats[x] = a; seats[y] = b; });
      const names2 = { A: 'set 1', B: 'set 2', T: 'tiebreaker' }, beats = (a, b, what) => parseInt(sha(`${i} ${[a, b].sort()} ${what}`)[0], 16) % 2 ? [a, b].sort()[0] : [a, b].sort()[1], want = fromGuide(seats, beats);
      let results = {};
      for (;;) {
        const open = rounds(P, pairs, results).flat().filter(m => m.known && !m.result); if (!open.length) break;
        for (const m of open.sort(() => rnd() - 0.5).slice(0, 1 + R(open.length))) results[m.key] = result([...m.ids].indexOf(beats(...m.ids, `${Math.ceil(m.round / 2)} ${names2[m.part]}`)));
      }
      const all = rounds(P, pairs, results).flat().filter(m => m.known);
      assert.deepEqual(all.map(m => `${Math.ceil(m.round / 2)} ${names2[m.part]}: ${[...m.ids].join(' ')}`).sort(), want.met); assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, results, 'bo3')), want.champion);
      needed += all.filter(m => m.part === 'T').length;
    }
    assert.ok(needed > 1500);
  });

  test('corrections, withdrawals and substitutes: 5000 random steps never leave a result with other players, and nobody plays on after going out', async () => {
    const P = page(await boot());
    for (let i = 0; i < 120; i++) {
      const pairs = pairsOf(2 + R(16)); let results = {}, log = [];
      for (let s = 0; s < 42; s++) {
        const known = rounds(P, pairs, results, log).flat().filter(m => m.known), before = new Map(known.map(m => [m.key, [...m.ids].join()]));
        const m = pick(known), empty = known.find(x => !x.result) || m, target = rnd() < 0.7 ? empty : m;
        if (rnd() < 0.88 || log.length > 3) results = plain(P.call('changeBracket', pairs, results, target.key, rnd() < 0.12 ? null : result(R(2)), 'bo3', log)).results;
        else { const id = pick([...m.ids]), next = [...log, { at: 100 + s, id, out: id, in: rnd() < 0.5 ? `S${s}` : '', kept: known.filter(x => [...x.ids].includes(id) && x.result && !x.walkover).map(x => x.key), void: false, late: false, note: '' }]; results = plain(P.call('unaffectedResults', pairs, results, 'bo3', log, next)); log = next; }
        const now = rounds(P, pairs, results, log), after = now.flat().filter(x => x.known);
        for (const k of Object.keys(results)) assert.ok(after.some(x => x.key === k), 'no result without its match');
        for (const x of after) {
          if (results[x.key] && x.key !== target.key) assert.equal([...x.ids].join(), before.get(x.key));
          for (const [side, id] of [...x.ids].entries()) if (x.fate[side] === 'out') assert.ok(!after.some(y => y.round > x.round && [...y.ids].includes(id)), 'out is out');
        }
        // Two of every group of four are left
        now.forEach((list, r) => { if (r % 2 === 0 && now[r + 2]?.every(x => x.ids.every(y => y !== null))) assert.equal(new Set(now[r + 2].flatMap(x => [...x.ids])).size, list.length / 2); });
      }
    }
  });
});

describe('drawing, posting and checking a Bo3 bracket', () => {
  test('GOLDEN: the slots are those of a bracket, the second set is one seed away, and the draw policy never changes', async () => {
    const P = page(await boot()), [s, u] = [names(12).slice(0, 4), names(12).slice(4)], opts = { version: 2, format: 'bo3', fcfs: 1, event: {} };
    const d = await P.plain('computeDeterministicPairings', SEED, s, u, opts), b = await P.plain('computeDeterministicPairings', SEED, s, u, { version: 2, fcfs: 1 });
    assert.deepEqual(d.pairs, b.pairs); assert.deepEqual(d.matches.slice(0, 8), b.matches);
    assert.deepEqual(d.second.map(p => p.slice(2)), [[1, 15], [8, 10], [4, 14], [5, 11], [2, 16], [7, 9], [3, 13], [6, 12]]);
    const at = new Map(d.pairs.flatMap(([a, c, x, y]) => [[x, a], [y, c]])); for (const [a, c, x, y] of d.second) assert.deepEqual([a, c], [at.get(x), at.get(y)]);
    const text = `version 2\ncommunity \ntournament \nround \nts ${H.TS}\nseeded 4\n${s.join('\n')}\nunseeded 8\n${u.join('\n')}\npad=1\nbyeCap=half-minus-one\nfcfs=1\n`;
    assert.equal(await P.call('drawPolicyHash', s, u, opts, H.TS), sha(`${text}elimination=bo3`));
    assert.equal(await P.call('drawPolicyHash', s, u, { ...opts, apart: 'ABCDABCDABCD', rulesHash: 'x' }, H.TS), sha(`${text}elimination=bo3\nrules=x`), 'it keeps nobody apart');
    const guide = P.get('document').getElementById('hash-guide-text').textContent; assert.ok(guide.includes('elimination=bo3') && guide.includes('1 v 7,  4 v 6,  2 v 8,  3 v 5'));
  });

  for (const fmt of ['md', 'bb']) test(`posts verify, also in parts, by link and from History (${fmt})`, async () => {
    const c = await boot(), d = await H.hostDraw(c, { ...draw, fmt });
    for (const p of [d.listPost, d.resultsPost]) { assert.match(p, /Format:(?:\*\*|\[\/B\]) Bo3 bracket/); assert.match(p, /Each round:(?:\*\*|\[\/B\]) two sets against different opponents, then a tiebreaker/); }
    assert.match(d.resultsPost, /Set 1(?:\*\*|\[\/B\])[\s\S]*Ann vs[\s\S]*Set 2(?:\*\*|\[\/B\])[\s\S]*Ann vs/); assert.equal(d.resultsPost.match(/ vs /g).length >= 16, true);
    for (const posts of [[d.listPost, d.resultsPost], [d.resultsPost, d.listPost]]) assert.match(await verify(posts), /VERIFIED/);
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(link));
    assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/); assert.equal(link.$('ver-format').value, 'bo3');
    link.$('ver-paste').value = d.listPost; link.$('btn-fill-post').click(); assert.match((await H.runVerify(link)).banner, /VERIFIED/);
    c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    const later = await boot({ storage: { 'pp-history': JSON.stringify(stored(c)) } }); await later.window.eval('openSavedDraw')(stored(c)[0].id); await H.waitFor(() => later.$('plain-text-output').value);
    assert.equal(later.$('policy-fingerprint').textContent, stored(c)[0].id); assert.equal(later.$('opt-format').value, 'bo3'); assert.equal(later.$('plain-text-output').value, c.$('plain-text-output').value);
  });

  test('a changed second set, a missing set or another format never gets a green pass', async () => {
    const d = await H.hostDraw(await boot(), draw), swap = (p, a, b) => { assert.ok(p.includes(a), a); return p.replace(a, b); };
    const q = d.resultsPost.split('\n'), at = q.findIndex(l => /\*\*Set 2\*\*/.test(l)), end = q.findIndex((l, i) => i > at && !/^>/.test(l)), set2 = q.slice(at + 1, end).filter(l => / vs /.test(l)); assert.equal(set2.length, 8);
    const [x, y] = set2, moved = q.map(l => l === x ? y : l === y ? x : l).join('\n');
    const other = q.map(l => l === x ? x.replace(/vs .*? (\\?\[)/, y.match(/vs .*? (?=\\?\[)/)[0] + '$1') : l).join('\n'); assert.notEqual(other, d.resultsPost);
    for (const post of [moved, other, q.filter(l => !set2.includes(l)).join('\n'), q.filter(l => l !== x).join('\n')]) assert.doesNotMatch(await verify([d.listPost, post]), /VERIFIED/);
    for (const to of ['**Format:** double elimination', '**Format:** round robin', '']) assert.doesNotMatch(await verify([swap(d.listPost, '**Format:** Bo3 bracket', to), d.resultsPost]), /VERIFIED/);
    for (const f of ['bracket', 'double']) assert.doesNotMatch(await verify([d.listPost, d.resultsPost], v => { v.$('ver-format').value = f; }), /VERIFIED/);
  });

  test('the form shows what belongs to it, the count of possible draws, and awkward names', async () => {
    const c = await boot(), P = page(c);
    H.fillGenerate(c, { format: 'bo3', players: 'A\nB\nC\nD\nE', pad: false });
    assert.deepEqual(['opt-bo3-note', 'opt-pad-field', 'opt-bye-cap-field', 'opt-fcfs-field', 'opt-reset-field', 'opt-bracket-note'].map(id => visible(c, id)), [true, false, true, true, false, true]);
    assert.equal(String(P.call('bracketCounts', 0, 5, { format: 'bo3', pad: true, byeCap: 'half-minus-one', fcfs: 1 }).total), '120');
    H.fillGenerate(c, { format: 'bracket', players: 'A\nB\nC', pad: false }); assert.equal(c.$('opt-pad').checked, false, 'the choice for a plain bracket is kept'); assert.equal(visible(c, 'opt-bo3-note'), false);
    for (const list of ['A vs B\nSet 1\nSet 2\n**x**\n[1] y', 'Bo3 bracket\nTiebreaker\n~x~\n> q', '1\n2']) for (const fmt of ['md', 'bb']) { const d = await H.hostDraw(await boot(), { ...draw, seeded: '', players: list, fmt }); assert.match(await verify([d.listPost, d.resultsPost]), /VERIFIED/, list); }
  });

  test('the Name Converter swaps the names in both posts, and they still belong together', async () => {
    const c = await boot(), d = await H.hostDraw(c, draw), from = `${draw.seeded}\n${draw.players}`.split('\n'), to = from.map(n => n + 'Forum'), convert = page(c).get('convertPost');
    const bare = p => p.split(/\n+(?:\*\*|\[B\])?Name conversions/)[0], there = [d.listPost, d.resultsPost].map(p => bare(convert(p, from, to).text));
    assert.ok(there[1].match(/AnnForum vs /g).length === 2, 'in both sets'); assert.doesNotMatch(there[1], /\bAnn vs/);
    assert.match(await verify(there.map(p => bare(convert(p, to, from).text))), /VERIFIED/);
  });
});

describe('playing a Bo3 bracket on the page', () => {
  const play = async (extra = {}) => { const c = await boot(), d = await H.hostDraw(c, { ...draw, seeded: names(16).join('\n'), players: '', ...extra }); c.$('btn-to-play').click(); return { c, d }; };
  const state = c => c.window.eval('playState()'), set = (c, key, r) => c.window.eval('setResult')(key, r);
  // The better seed wins, or whoever wins() says
  const finish = (c, wins = m => Number(m.sides[0].slice(1)) < Number(m.sides[1].slice(1)) ? 0 : 1, until = () => false) => { for (let i = 0; i < 300; i++) { const m = [...state(c).matches].find(x => x.known && !x.result); if (!m || until(m)) return m; set(c, m.key, { ...result(wins(m)), at: 1000 + i }); } };
  const post = c => c.window.eval(`renderDoc(playDoc(playState()), 'md')`).replace(/\\(?=[[\]])/g, '');

  test('from both sets to the winner: the counts, the markup of who is through, out or level, and the seeds that were taken over', async () => {
    const { c } = await play(); let s = state(c); assert.deepEqual([s.total, s.played, s.knockout], [30, 0, 'bo3']); assert.equal(visible(c, 'stage'), false); assert.equal(visible(c, 'next-round'), false);
    const by = (a, b, part) => [...state(c).matches].find(m => m.known && m.part === part && [...m.ids].includes(a) && [...m.ids].includes(b));
    // Seed 16 beats 1 and loses to 2, and seed 15 loses twice: 1 and 16 play a tiebreaker
    set(c, by('P1', 'P16', 'A').key, result(1)); set(c, by('P2', 'P15', 'A').key, result(0)); set(c, by('P1', 'P15', 'B').key, result(0));
    assert.equal([...state(c).matches].some(m => m.part === 'T'), false, 'not before all four sets are played');
    set(c, by('P2', 'P16', 'B').key, result(0));
    const t = by('P1', 'P16', 'T'); assert.ok(t); assert.equal(state(c).total, 31);
    let text = post(c); const line = (a, b) => text.split('\n').find(l => l.includes(a) && l.includes(b) && !/tiebreaker/.test(l));
    // 1 is at 1-1 (italic), 15 is out (struck through), 2 is through (underlined) and 16 is at 1-1
    const second = text.split('**Round of 16, set 2**')[1].split('**Round of 16, tiebreaker**')[0].split('\n').filter(l => l.startsWith('- '));
    assert.equal(line('P1 0-2', 'P16'), '- [1] P1 0-2 **P16** [16]', 'the first set only says who won');
    assert.match(second[0], /^- \[1\] \*\*\*P1\*\*\* 2-0 ~~P15~~ \[15\]$/); assert.match(second.find(l => l.includes('P2')), /^- \[2\] (?:__\*\*P2\*\*__|\*\*__P2__\*\*|<u>\*\*P2\*\*<\/u>|\*\*<u>P2<\/u>\*\*) 2-0 \*P16\* \[16\]$/);
    assert.match(text, /\*\*Round of 16, tiebreaker\*\*\n\n- \[1\] P1 vs P16 \[16\] \(to be played\)/);
    set(c, t.key, result(1)); finish(c);
    s = state(c); assert.equal(s.winner, 'P2'); assert.equal(s.complete, true); text = post(c);
    assert.match(text, /\[16→2\]/); assert.match(text, /\[2→1\]/, 'whoever needed no tiebreaker comes first'); assert.match(text, /\*\*Final, set 2\*\*/); assert.doesNotMatch(text, /to be played/); assert.match(c.$('play-winner').textContent, /Winner: P2/);
    // Another result early on takes away what came after it
    set(c, t.key, result(0)); assert.match(H.toastText(c), /later result/); assert.equal(state(c).winner, null);
  });

  test('one deadline and one order of finishing for both sets of a round, and another for its tiebreakers', async () => {
    const { c } = await play(); const labels = [...c.document.querySelectorAll('#deadline-list > div > p')].map(l => l.firstChild.textContent);
    assert.deepEqual(labels.slice(0, 4), ['Round of 16', 'Round of 16, tiebreakers', 'Quarterfinals', 'Quarterfinals, tiebreakers']); assert.equal(labels.length, 8);
    const first = [...state(c).matches].filter(m => m.known); assert.equal(first.length, 16);
    set(c, first[12].key, result(0, { at: 500 })); set(c, first[0].key, result(0, { at: 600 }));
    assert.deepEqual([state(c).prefixes.get(first[12].key), state(c).prefixes.get(first[0].key)], ['[0.0]', '[1.0]']);
  });

  test('the picture: every match can be clicked once its players are known, and a tiebreaker that is not needed says so', async () => {
    const { c } = await play({ seeded: names(13).join('\n') }), hits = () => [...c.document.querySelectorAll('#play-bracket .match-hit')], texts = () => [...c.document.querySelectorAll('#play-bracket svg text')].map(t => t.firstChild?.textContent ?? '');
    assert.equal(hits().length, 10, '16 sets, 6 of them against a bye'); assert.match(hits()[0].getAttribute('aria-label'), /Round of 16, set 1: /);
    for (const x of ['Round of 16', 'Quarterfinals', 'Semifinals', 'Final', 'Set 1', 'Set 2', 'Tiebreaker', 'Not needed']) assert.ok(texts().includes(x), x);
    finish(c, () => R(2)); assert.ok(texts().some(x => /^\[\d+→\d+\]$/.test(x))); assert.equal(state(c).complete, true);
    const svg = c.document.querySelector('#play-bracket svg'), w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height'));
    for (const r of svg.querySelectorAll('rect')) { const n = k => Number(r.getAttribute(k)); assert.ok(n('x') + n('width') <= w + 3 && n('y') + n('height') <= h + 1, 'inside the picture'); }
    for (const n of [2, 3, 4, 5, 9, 17, 33, 70]) assert.ok(page(c).call('bracketPicture', pairsOf(n), { format: 'bo3', pad: true }, { community: '', tournament: '', round: '' }, [], {}, []).svg);
  });

  test('someone who withdraws loses what is left, a substitute takes over the place, and the bracket still finishes', async () => {
    const { c } = await play(), log = (id, inn = '', kept = []) => ({ at: 9, id, out: id, in: inn, kept, void: false, late: false, note: '' });
    c.window.eval('saveResults')(d => ({ log: [log('P1'), log('P2', 'Zoe')] })); finish(c, m => m.sides[0] === 'Zoe' ? 0 : m.sides[1] === 'Zoe' ? 1 : 0);
    const s = state(c); assert.equal(s.complete, true); assert.equal(s.winner, 'Zoe'); assert.equal([...s.all].filter(m => [...m.ids].includes('P1')).length, 2); assert.match(post(c), /P1 dropped out/);
  });

  test('a format announcement for it, and a group stage that goes on to one', async () => {
    const P = page(await boot()), base = { format: 'bo3', next: '', reset: true, pad: true, byeCap: '0.25', fcfs: 0.625, groups: 0, groupMax: 20, rounds: 0, bestOf: 5, playAll: 0, ranking: P.get('DEFAULT_RANKING'), diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: ['Gen 1 OU'] };
    const text = P.call('formatText', base, { community: 'PP', tournament: 'Cup' });
    assert.match(text, /^Format: Bo3 bracket\nEach round: two sets against different opponents, then a tiebreaker for whoever is at 1-1\nMaximum bye percentage: 25%\nFirst-Come-First-Serve percentage: 62\.5%\nSets: First-to-3-wins/m);
    const back = P.call('readFormat', text); assert.deepEqual([back.format, back.byeCap, back.fcfs, back.bestOf], ['bo3', '0.25', 0.625, 5]);
    for (const mode of ['full', 'part', 'fixed']) { const t = P.call('formatText', { ...base, format: 'rr', next: 'bo3', mode }, {}); assert.match(t, /Format: round robin, then Bo3 bracket/); assert.equal(P.call('readFormat', t)?.next, 'bo3', mode); }
    assert.deepEqual(plain(P.call('drawChanges', back, { format: 'bo3', pad: true, byeCap: '0.25', fcfs: 0.625 })), []);
    assert.match(P.call('drawChanges', back, { format: 'bracket', pad: true, byeCap: '0.25', fcfs: 0.625 }).join(), /Format: single elimination \(announced: Bo3 bracket\)/);
    // Announced, drawn and checked
    const c = await boot(), change = (id, v) => { const el = c.$(id); if (el.type === 'checkbox') el.checked = v; else el.value = String(v); el.dispatchEvent(new c.window.Event(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', { bubbles: true })); };
    c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); change('ann-on', true); change('ann-tournament', 'Cup'); change('ann-format', 'bo3'); assert.equal(visible(c, 'ann-bye-cap-field'), true); assert.equal(visible(c, 'ann-pad-field'), false);
    c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const announced = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); c.$('btn-tp-use').click(); await settle();
    assert.equal(c.$('opt-format').value, 'bo3'); change('gen-players', names(9).join('\n')); await settle(); c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 + 60e3}`); await H.fetchDrand(c);
    const l = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); assert.match(await verify([announced, l, await H.copyThrough(c, 'btn-copy-results')]), /VERIFIED/);
    // From groups
    for (const mode of ['part', 'full', 'fixed']) {
      const g = await boot(); await H.hostDraw(g, { format: 'rr', groups: 4, players: names(16).join('\n') }); g.$('btn-to-play').click();
      for (const m of [...g.window.eval('playState()').matches]) g.window.eval('setResult')(m.key, result(0));
      const to = (id, v) => { g.$(id).value = v; g.$(id).dispatchEvent(new g.window.Event('change', { bubbles: true })); }; to('stage-kind', 'bo3'); to('stage-mode', mode);
      for (let b; (b = g.document.querySelector('#play-view [data-order]'));) b.click();
      assert.equal(visible(g, 'stage-apart-field'), false, 'nobody is kept apart'); assert.equal(g.$('stage-problem').textContent, ''); g.$('btn-stage').click(); await H.waitFor(() => g.$('opt-format').value === 'bo3' && (mode !== 'fixed' || g.window.eval('lastDraw')?.format === 'bo3')); await settle();
      assert.equal(g.window.eval('getOptions()').apart, '');
      if (mode === 'fixed') { const s = g.window.eval('playState()'), group = id => [...g.window.eval('loadHistory()').find(d => d.format === 'rr').players.split('\n')].indexOf(id); assert.equal(s.knockout, 'bo3'); assert.ok(group([...s.matches][0].ids[0]) >= 0); }
    }
  });
});
