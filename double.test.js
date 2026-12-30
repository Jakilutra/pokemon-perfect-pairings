'use strict';
// Double elimination: drawn like a bracket, then played with a losers bracket and a grand final.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]');
const rnd = mulberry32(224), R = n => Math.floor(rnd() * n);
const result = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : 0, b: win === 1 ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more });
const slots = B => { let o = [1, 2]; while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); return o; };
const pairsOf = (n, B) => { const o = slots(B), name = s => s <= n ? `P${s}` : `~BYE ${B - s + 1}`; return Array.from({ length: B / 2 }, (_, i) => [name(o[2 * i]), name(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };

// Steps 9 a and b of the guide, written from its words: who meets whom, given who wins. n: the table of the guide
function fromGuide(first, n, second, beats) {
  const played = [], isBye = x => /^~BYE/.test(x);
  const play = (a, b) => { if (isBye(a) || isBye(b)) return isBye(a) ? [b, a] : [a, b]; const w = beats(a, b, played.length); played.push([a, b].sort().join(' ')); return w === a ? [a, b] : [b, a]; };
  let win = [], left = [], lost = [];
  for (const [a, b] of first) { const [w, l] = play(a, b); win.push(w); lost.push(l); }
  const halve = list => { const out = [], gone = []; for (let i = 0; i < list.length; i += 2) { const [w, l] = play(list[i], list[i + 1]); out.push(w); gone.push(l); } return [out, gone]; };
  for (let r = 0; win.length > 1; r++) {
    [win, left] = [halve(win), left];
    const losers = win[1]; win = win[0];
    left = halve(r ? left : lost)[0];
    const comes = []; losers.forEach((x, i) => { comes[i ^ n[r]] = x; });
    left = left.map((x, i) => play(x, comes[i])[0]);
  }
  let champion = play(win[0], left[0])[0];
  if (champion === left[0] && second) champion = play(win[0], left[0])[0];
  return { played: played.sort(), champion };
}

describe('the matches of a double elimination', () => {
  test('GOLDEN: where the losers drop in never changes (if this fails, brackets that are under way change)', async () => {
    const P = page(await boot()), guide = P.get('document').getElementById('hash-guide-text').textContent, rows = [...guide.matchAll(/^  (\d+) +((?:\d+(?:, |$))+)$/gm)].filter(m => Number(m[1]) >= 4 && Number.isInteger(Math.log2(Number(m[1]))));
    assert.equal(rows.length, 9);
    for (const [, size, list] of rows) assert.deepEqual(plain(P.call('dropPlaces', Number(size))).slice(2), list.split(', ').map(Number), size);
    assert.deepEqual(rows.slice(0, 4).map(m => m[2]), ['0', '1, 0', '2, 0, 0', '4, 1, 1, 0']);
  });

  test('played to the end it follows the guide: 2000 random tournaments, with byes, with and without a second set', async () => {
    const P = page(await boot()), table = {};
    for (let i = 0; i < 2000; i++) {
      const n = 3 + R(i % 40 === 0 ? 120 : 30), B = 2 ** Math.ceil(Math.log2(n)), kind = pick(['double', 'reset']), pairs = pairsOf(n, B), wins = new Map();
      const beats = (a, b) => { const k = [a, b].sort().join(' '); wins.set(k, (wins.get(k) || 0) + 1); return (H32(`${i} ${k} ${wins.get(k)}`) & 1) ? a < b ? a : b : a < b ? b : a; };
      const results = {}, losses = new Map(), met = [];
      let rounds;
      for (let guard = 0; ; guard++) {
        assert.ok(guard < 400);
        rounds = P.call('bracketRounds', pairs, results, kind);
        // One round at a time, as in the guide: the same two can meet more than once, and the order decides which meeting is which
        const open = [...rounds].map(ms => [...ms].filter(m => m.known && !m.result)).find(ms => ms.length);
        if (!open) break;
        for (const m of open) { const w = beats(m.ids[0], m.ids[1]), side = m.ids[0] === w ? 0 : 1; results[m.key] = result(side); met.push([...m.ids].sort().join(' ')); losses.set(m.ids[1 - side], (losses.get(m.ids[1 - side]) || 0) + 1); assert.equal(m.part === 'S' || losses.get(m.ids[1 - side]) <= 2, true); }
      }
      const champion = P.call('bracketWinner', rounds);
      assert.ok(champion);
      wins.clear();
      const g = fromGuide(pairs, table[B] ||= plain(P.call('dropPlaces', B)).slice(2), kind === 'reset', beats);
      assert.deepEqual([met.sort(), champion], [g.played, g.champion], `${n} ${kind}`);
      // Everyone but the winner is out after two losses, or after losing the only set of the grand final
      const final = [...rounds].find(ms => ms[0].part === 'F')[0], single = kind === 'double' && final.side === 1 ? final.ids[0] : null;
      for (const p of names(n)) assert.equal(losses.get(p) || 0, p === champion ? losses.get(p) || 0 : p === single ? 1 : 2, p);
      assert.ok((losses.get(champion) || 0) <= 1);
      const second = kind === 'reset' && final.side === 1;
      assert.equal(met.length, 2 * n - 2 + (second ? 1 : 0));
      const flat = [...rounds].flatMap(ms => [...ms]);
      assert.deepEqual(flat.filter(m => m.known && m.side >= 0 && m.out).map(m => m.ids[1 - m.side]).sort(), names(n).filter(p => p !== champion).sort(), 'each is marked as out once');
    }
  });

  test('players who already met seldom meet again before the grand final', async () => {
    const P = page(await boot());
    const play = drops => { let again = 0; for (let i = 0; i < 3000; i++) { const g = fromGuide(pairsOf(32, 32), drops, false, (a, b) => rnd() < 0.5 ? a : b), seen = new Set(); g.played.forEach(m => { if (seen.has(m)) again++; seen.add(m); }); } return again / 3000; };
    const ours = play(plain(P.call('dropPlaces', 32)).slice(2)), straight = play([0, 0, 0, 0]), reversed = play([7, 3, 1, 0]);
    assert.ok(ours < 1.5 && ours * 1.7 < reversed && ours * 4 < straight, `${ours} ${reversed} ${straight}`);
  });

  test('changing or removing a result, and withdrawals, never leave a result with other players: 6000 random steps', async () => {
    const P = page(await boot());
    for (let i = 0; i < 150; i++) {
      const n = 3 + R(14), pairs = pairsOf(n, 2 ** Math.ceil(Math.log2(n))), kind = pick(['double', 'reset']); let results = {}, log = [];
      for (let s = 0; s < 40; s++) {
        const rounds = P.call('bracketRounds', pairs, results, kind, log), known = [...rounds].flatMap(ms => [...ms]).filter(m => m.known), before = new Map(known.map(m => [m.key, [...m.ids].join()]));
        for (const k of Object.keys(results)) assert.ok(before.has(k), 'no result without its match');
        const m = pick(known), empty = known.find(x => !x.result) || m, target = rnd() < 0.7 ? empty : m;
        if (rnd() < 0.88 || log.length > 3) results = plain(P.call('changeBracket', pairs, results, target.key, rnd() < 0.12 ? null : result(R(2)), kind, log)).results;
        else { const id = pick([...m.ids]), next = [...log, { at: 100 + s, id, out: id, in: rnd() < 0.5 ? `S${s}` : '', kept: known.filter(x => [...x.ids].includes(id) && x.result && !x.walkover).map(x => x.key), void: false, late: false, note: '' }]; results = plain(P.call('unaffectedResults', pairs, results, kind, log, next)); log = next; }
        const after = [...P.call('bracketRounds', pairs, results, kind, log)].flatMap(ms => [...ms]).filter(x => x.known);
        for (const x of after) if (results[x.key] && x.key !== target.key) assert.equal([...x.ids].join(), before.get(x.key));
      }
    }
  });

  test('someone who withdraws loses twice without playing, and the bracket still finishes', async () => {
    const P = page(await boot()), pairs = pairsOf(8, 8), log = [{ at: 5, id: 'P1', out: 'P1', in: '', kept: [], void: false, late: false, note: '' }], results = {};
    for (let g = 0; g < 40; g++) { const m = [...P.call('bracketRounds', pairs, results, 'reset', log)].flatMap(ms => [...ms]).find(x => x.known && !x.result); if (!m) break; results[m.key] = result(0); }
    const all = [...P.call('bracketRounds', pairs, results, 'reset', log)].flatMap(ms => [...ms]), his = all.filter(m => m.known && [...m.ids].includes('P1'));
    assert.deepEqual(his.map(m => [m.part, m.walkover, m.ids[m.side] === 'P1']), [['W', true, false], ['L', true, false]]);
    assert.ok(P.call('bracketWinner', P.call('bracketRounds', pairs, results, 'reset', log)));
  });
});
const pick = a => a[R(a.length)];
const H32 = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 12)) >>> 0; };

const draw = { format: 'double', seeded: 'P1\nP2', players: names(12).slice(2).join('\n') };
const one = c => { c.$('opt-reset').checked = false; c.$('opt-reset').dispatchEvent(new c.window.Event('change')); };
const verify = async (posts, change) => (await H.runVerify(await H.verifierFrom(posts, change))).banner;

describe('drawing, posting and checking a double elimination', () => {
  test('GOLDEN: the draw is the one of a bracket, and the draw policy never changes', async () => {
    const P = page(await boot()), [s, u] = [names(12).slice(0, 4), names(12).slice(4)], opts = { version: 2, format: 'double', reset: true, fcfs: 1, event: {} };
    const d = await P.plain('computeDeterministicPairings', SEED, s, u, opts), b = await P.plain('computeDeterministicPairings', SEED, s, u, { version: 2, fcfs: 1 });
    assert.deepEqual(d.pairs, b.pairs);
    const text = `version 2\ncommunity \ntournament \nround \nts ${H.TS}\nseeded 4\n${s.join('\n')}\nunseeded 8\n${u.join('\n')}\npad=1\nbyeCap=half-minus-one\nfcfs=1\n`, sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
    assert.equal(await P.call('drawPolicyHash', s, u, opts, H.TS), sha(`${text}elimination=double\nsecondSet=1`));
    assert.equal(await P.call('drawPolicyHash', s, u, { ...opts, reset: false, apart: 'ABCDABCDABCD', rulesHash: 'x' }, H.TS), sha(`${text}apart=ABCDABCDABCD\nelimination=double\nsecondSet=0\nrules=x`));
    await assert.rejects(P.call('computeDeterministicPairings', SEED, [], ['A', 'B'], opts), /at least 3 players/);
  });

  for (const fmt of ['md', 'bb']) for (const single of [false, true]) test(`posts verify, also by link and from History (${fmt}, ${single ? 'one set' : 'second set'})`, async () => {
    const c = await boot(); if (single) one(c);
    const d = await H.hostDraw(c, { ...draw, fmt }), said = single ? /Grand final:(?:\*\*|\[\/B\]) one set/ : /Grand final:(?:\*\*|\[\/B\]) a second set if/;
    for (const p of [d.listPost, d.resultsPost]) { assert.match(p, /Format:(?:\*\*|\[\/B\]) double elimination/); assert.match(p, said); }
    for (const posts of [[d.listPost, d.resultsPost], [d.resultsPost, d.listPost]]) assert.match(await verify(posts), /VERIFIED/);
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(link));
    assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/); assert.equal(link.$('ver-reset').checked, !single);
    link.$('ver-paste').value = d.listPost; link.$('btn-fill-post').click(); assert.match((await H.runVerify(link)).banner, /VERIFIED/);
    c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    const later = await boot({ storage: { 'pp-history': JSON.stringify(stored(c)) } }); await later.window.eval('openSavedDraw')(stored(c)[0].id); await H.waitFor(() => later.$('plain-text-output').value);
    assert.equal(later.$('policy-fingerprint').textContent, stored(c)[0].id); assert.equal(later.$('opt-reset').checked, !single);
  });

  test('another format or grand final than was posted never gets a green pass', async () => {
    const d = await H.hostDraw(await boot(), draw), swap = (p, a, b) => { assert.ok(p.includes(a), a); return p.replace(a, b); };
    const text = 'a second set if the player from the losers bracket wins the first';
    for (const posts of [[swap(d.listPost, text, 'one set'), d.resultsPost], [d.listPost, swap(d.resultsPost, text, 'one set')], [swap(d.listPost, '**Format:** double elimination', ''), d.resultsPost], [swap(d.listPost, '**Format:** double elimination', '**Format:** round robin'), d.resultsPost],
      [swap(d.listPost, text, 'one set'), swap(d.resultsPost, text, 'one set')]]) assert.doesNotMatch(await verify(posts), /VERIFIED/);
    for (const change of [v => { v.$('ver-reset').checked = false; }, v => { v.$('ver-format').value = 'bracket'; }]) assert.doesNotMatch(await verify([d.listPost, d.resultsPost], change), /VERIFIED/);
    const v = await H.verifierFrom([swap(d.listPost, `**Grand final:** ${text}`, '')]); assert.match(H.toastText(v), /Could not read the length of the grand final/);
    // A plain bracket is still a plain bracket
    const b = await H.hostDraw(await boot(), { ...draw, format: 'bracket' }); assert.doesNotMatch(b.listPost + b.resultsPost, /elimination|Grand final/);
  });

  test('the form shows what belongs to it, and says when there are too few players', async () => {
    const c = await boot(), shown = id => !c.$(id).classList.contains('hidden');
    H.fillGenerate(c, { format: 'double', players: 'A\nB', pad: false });
    assert.deepEqual(['opt-reset-field', 'opt-pad-field', 'pad-policy-selects', 'opt-double-note', 'opt-groups-fields'].map(shown), [true, false, true, true, false]);
    assert.match(page(c).call('inputError', 'gen', true), /at least 3 players/);
    H.fillGenerate(c, { format: 'bracket', players: 'A\nB', pad: false });
    assert.deepEqual(['opt-reset-field', 'opt-pad-field'].map(shown), [false, true]); assert.equal(c.$('opt-pad').checked, false, 'the choice for a plain bracket is kept');
  });
});

describe('playing a double elimination on the page', () => {
  const play = async (extra = {}, prepare) => { const c = await boot(); if (prepare) prepare(c); const d = await H.hostDraw(c, { ...draw, ...extra }); c.$('btn-to-play').click(); return { c, d }; };
  // The better player (the lower number) wins, or whoever wins() names
  const finish = (c, wins = (a, b) => Number(a.slice(1)) < Number(b.slice(1)) ? 0 : 1, until = () => false) => { for (let i = 0; i < 200; i++) { const m = [...c.window.eval('playState()').matches].find(x => x.known && !x.result); if (!m || until(m)) return m; c.window.eval('setResult')(m.key, { ...result(wins(m.sides[0], m.sides[1], m)), at: 1000 + i }); } };

  test('losing in the winners bracket is not the end, and the results post has every round by name', async () => {
    const { c } = await play(); finish(c);
    const s = c.window.eval('playState()'); assert.deepEqual([s.winner, s.total, s.played, s.complete], ['P1', 22, 22, true]);
    assert.equal(c.$('play-winner').textContent, 'Winner: P1');
    const post = c.window.eval(`renderDoc(playDoc(playState()), 'md')`);
    for (const t of ['Winners round of 16', 'Winners quarterfinals', 'Winners semifinals', 'Winners final', 'Losers round 2', 'Losers final', 'Grand final']) assert.ok(post.includes(`**${t}**`), t);
    assert.doesNotMatch(post, /second set/);
    const section = t => post.split(`**${t}**`)[1].split('\n\n')[1] ?? post.split(`**${t}**`)[1];
    assert.doesNotMatch(section('Winners quarterfinals'), /~~/, 'nobody is out yet'); assert.match(section('Losers final'), /~~/);
  });

  test('the second set is only played when it is needed, and a changed first set takes it away', async () => {
    const { c } = await play(); const gf = finish(c, undefined, m => m.part === 'F');
    c.window.eval('setResult')(gf.key, result(1));
    let s = c.window.eval('playState()'); assert.deepEqual([s.winner, s.total, s.complete], [null, 23, false]);
    const second = [...s.matches].find(m => m.part === 'S'); assert.deepEqual([...second.sides], [...gf.sides]);
    assert.equal([...s.leavers].length, 2, 'both can still drop out');
    c.window.eval('setResult')(second.key, result(0)); s = c.window.eval('playState()'); assert.deepEqual([s.winner, s.complete], [gf.sides[0], true]);
    c.window.eval('setResult')(gf.key, result(0)); s = c.window.eval('playState()'); assert.deepEqual([s.winner, s.total], [gf.sides[0], 22]); assert.equal(stored(c)[0].results[second.key], undefined);
    assert.match(H.toastText(c), /1 later result/);
    const o = await play({}, one); const only = finish(o.c, undefined, m => m.part === 'F'); o.c.window.eval('setResult')(only.key, result(1)); assert.deepEqual([o.c.window.eval('playState()').winner, o.c.window.eval('playState()').complete], [only.sides[1], true]);
  });

  test('the picture: every match once, numbered, with where the losers go, and it can be clicked', async () => {
    const { c } = await play(), svg = c.document.querySelector('#play-bracket svg'), texts = () => [...c.document.querySelectorAll('#play-bracket svg text')].map(t => t.firstChild?.textContent ?? '');
    assert.ok(svg); const t = texts();
    for (const x of ['Winners final', 'Losers final', 'Grand final', 'Second set']) assert.ok(t.includes(x), x);
    const numbers = t.filter(x => /^\d+$/.test(x)).map(Number).sort((a, b) => a - b); assert.deepEqual(numbers, Array.from({ length: 23 }, (_, i) => i + 1));
    const losers = t.filter(x => /^Loser of \d+$/.test(x)); assert.ok(losers.length >= 11); assert.ok([...c.document.querySelectorAll('#play-bracket .match-hit')].length === 4, 'the first matches that are known');
    finish(c); assert.equal(texts().filter(x => x === 'P1').length > 5, true); assert.equal(texts().filter(x => /^Loser of/.test(x)).length, 0, 'everybody is known at the end');
    const ys = [...c.document.querySelectorAll('#play-bracket svg rect')].map(r => [Number(r.getAttribute('y')) + Number(r.getAttribute('height')), Number(r.getAttribute('x')) + Number(r.getAttribute('width'))]), el = c.document.querySelector('#play-bracket svg');
    assert.ok(ys.every(([y, x]) => y <= Number(el.getAttribute('height')) && x <= Number(el.getAttribute('width')) + 1), 'everything is inside the picture');
  });

  test('the picture at every stage, for every number of byes, and a second set that is not needed says so', async () => {
    const c = await boot(), w = c.window, P = page(c);
    for (let n = 3; n <= 17; n++) for (const reset of [true, false]) for (const upset of [false, true]) {
      const pairs = pairsOf(n, 2 ** Math.ceil(Math.log2(n))), kind = reset ? 'reset' : 'double', texts = r => [...w.eval('bracketPicture')(pairs, { format: 'double', reset, pad: true }, { community: '', tournament: '', round: '' }, [], r, []).svg.querySelectorAll('text')].map(t => t.firstChild?.textContent ?? '');
      let results = {};
      for (let i = 0; i < 99; i++) {
        const t = texts(results), m = [...P.call('bracketRounds', pairs, results, kind, [])].flatMap(r => [...r]).find(x => x.known && !x.result);
        const settled = reset && !upset && !m; assert.equal(t.filter(x => x === 'Not needed').length, settled ? 2 : 0, `${n} players, step ${i}`);
        if (!m) break;
        results = plain(P.call('changeBracket', pairs, results, m.key, result(m.part === 'F' ? (upset ? 1 : 0) : R(2)), kind, [])).results;
      }
    }
  });

  test('deadlines and withdrawals work in both brackets', async () => {
    const { c } = await play(), fields = [...c.document.querySelectorAll('#deadline-list > div > p')].map(l => l.firstChild.textContent);
    assert.ok(fields.includes('Winners final') && fields.includes('Losers round 2') && fields.includes('Grand final'));
    const m = [...c.window.eval('playState()').matches].find(x => x.known); c.window.eval('setResult')(m.key, result(0));
    assert.ok([...c.window.eval('playState()').leavers].includes(m.sides[1]), 'a player with one loss can still drop out');
  });

  test('a format announcement for it, and a group stage that goes on to one', async () => {
    const P = page(await boot()), f = { format: 'double', next: '', reset: false, pad: true, byeCap: '0.25', groups: 1, groupMax: 20, fcfs: 1, bestOf: 3, playAll: 0, ranking: plain(P.get('DEFAULT_RANKING')), diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 5, other: [] };
    assert.equal(P.call('formatText', f, {}), 'Format: double elimination\nGrand final: one set\nMaximum bye percentage: 25%\nFirst-Come-First-Serve percentage: 100%\nSets: First-to-2-wins (~best of 3)');
    assert.deepEqual(plain(P.call('drawChanges', P.call('readFormat', P.call('formatText', f, {})), { format: 'double', reset: true, byeCap: '0.25', fcfs: 1 })), ['Grand final: a second set if the player from the losers bracket wins the first (announced: one set)']);
    assert.match(P.call('formatText', { ...f, format: 'rr', next: 'double' }, {}), /^Format: round robin, then double elimination\n[\s\S]*\nGrand final: a second set if[^\n]*\nSets in the bracket: First-to-3-wins/);
    const c = await boot(); await H.hostDraw(c, { format: 'rr', groups: 2, groupMax: 4, players: names(8).join('\n') }); c.$('btn-to-play').click(); finish(c);
    c.$('stage-kind').value = 'double1'; c.$('stage-kind').dispatchEvent(new c.window.Event('change')); c.$('stage-mode').value = 'fixed'; c.$('stage-mode').dispatchEvent(new c.window.Event('change'));
    c.$('btn-stage').click(); await H.waitFor(() => c.window.eval('lastDraw?.format') === 'double'); assert.equal(c.window.eval('lastDraw.reset'), false);
    finish(c); assert.equal(c.window.eval('playState()').winner, 'P1');
  });
});
