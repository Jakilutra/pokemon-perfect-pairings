'use strict';
// A Bo3 bracket that ends in a three-way final, against a second implementation written from the words of the guide only.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));
const sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const rnd = mulberry32(31129), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const result = win => ({ win, go: null, a: win === 0 ? 2 : 0, b: win === 1 ? 2 : 0, t: 0, how: '', at: 0, note: '' });
const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`), bye = x => /^~BYE/.test(x || '');
const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const state = c => c.window.eval('playState()'), settle = () => H.sleep(40), stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]');

// ---- From the guide ----
const order = B => { let list = [1, 2, 3]; while (list.length < B) list = list.flatMap(s => [s, 2 * list.length + 1 - s]); return list; };
const setTwo = (s, B) => B === 6 ? { 1: 4, 2: 6, 3: 5 }[s] : s % 2 ? B - s : B + 2 - s;
// at[seed] is who has it. wins(round, part, x, y) says who wins, or null if it was not played yet. Gives every match that can be played or was, and who won it all
function fromGuide(at, wins) {
  const seen = []; let B = at.length - 1, round = 1;
  const play = (part, x, y) => { if (x === null || y === null) return null; if (bye(x) || bye(y)) return bye(x) ? y : x; const w = wins(round, part, x, y); seen.push(`${round} ${part} ${[x, y].sort().join(' ')} ${w}`); return w; };
  for (; B > 3; B /= 2, round++) {
    const won = Object.fromEntries(at.slice(1).filter(Boolean).map(x => [x, []])), next = [null];
    for (const [part, other] of [['set 1', s => B + 1 - s], ['set 2', s => setTwo(s, B)]]) for (let s = 1; s <= B / 2; s++) { const x = at[s], y = at[other(s)], w = play(part, x, y); for (const p of [x, y]) if (p !== null) won[p].push(w === null ? null : w === p); }
    const groups = B === 6 ? [[1, 2, 3, 4, 5, 6]] : Array.from({ length: B / 4 }, (_, i) => [2 * i + 1, 2 * i + 2, B - 2 * i - 1, B - 2 * i]);
    for (const g of groups) {
      const count = s => won[at[s]].filter(Boolean).length; let left = null;
      if (g.every(s => at[s] !== null && won[at[s]].length === 2 && !won[at[s]].includes(null))) {
        const level = g.filter(s => count(s) === 1), through = g.filter(s => count(s) === 2), extra = []; assert.equal(level.length % 2, 0); assert.equal(through.length, g.filter(s => count(s) === 0).length);
        while (level.length) { const a = level.shift(), b = level.pop(), w = play('tiebreaker', at[a], at[b]); extra.push(w === null ? null : w === at[a] ? a : b); }
        if (!extra.includes(null)) left = [...through, ...extra.sort((a, b) => a - b)];
      }
      for (let i = 0; i < g.length / 2; i++) next[g[i]] = left ? at[left[i]] : null;
    }
    at = next;
  }
  if (at.slice(1).includes(null)) return { seen, champion: null };
  for (let n = 0; ; n++, round++) {
    const score = {}; let open = false; const now = [];
    for (const [a, b] of [[2, 3], [1, 3], [1, 2]]) { const before = seen.length, w = play('final', at[a], at[b]); now.push([before, w]); if (w === null) open = true; else score[w] = (score[w] || 0) + 1; }
    const best = Object.keys(score).find(x => score[x] === 2);
    if (best) { for (const [i, w] of now.reverse()) if (w === null) seen.splice(i, 1); return { seen, champion: best }; }
    if (open) return { seen, champion: null };
  }
}
const pairsOf = n => { let B = 6; while (B < n) B *= 2; const o = order(B), at = s => s <= n ? `P${s}` : `~BYE ${B - s + 1}`; return Array.from({ length: B / 2 }, (_, i) => [at(o[2 * i]), at(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };
const PINNED = '775de2176121';
const PART = { A: 'set 1', B: 'set 2', T: 'tiebreaker', R: 'final' };

describe('against the guide', () => {
  test('the draw: slots, both sets and byes', async () => {
    const P = page(await boot());
    for (let i = 0; i < 80; i++) {
      const n = 4 + R(45), all = names(n).sort(() => rnd() - 0.5), s = R(Math.min(n, 7)), opts = { format: 'bo3', three: true, byeCap: pick(['half-minus-one', '0.25']), fcfs: pick([1, 0.5, 0]), tags: true, version: 2 }, seed = sha(`three ${i}`);
      let d; try { d = await P.call('computeDraw', seed, all.slice(0, s), all.slice(s), opts); } catch (e) { assert.match(e.message, /three-way final has 6, 12, 24/); continue; }
      const B = d.bracketSize; assert.ok([6, 12, 24, 48].includes(B)); const o = order(B), hash = x => sha(`bracket|${seed}|${x}`);
      const inside = [...all.slice(0, s), ...[...d.admittedUnseeded].sort((a, b) => hash(a) < hash(b) ? -1 : 1)], at = k => inside[k - 1] ?? `~BYE ${B - k + 1}`;
      assert.deepEqual(plain(d.pairs), Array.from({ length: B / 2 }, (_, k) => [at(o[2 * k]), at(o[2 * k + 1]), o[2 * k], o[2 * k + 1]]));
      assert.deepEqual(plain(d.second), Array.from({ length: B / 2 }, (_, k) => [at(o[2 * k]), at(setTwo(o[2 * k], B)), o[2 * k], setTwo(o[2 * k], B)]));
      // Nobody has the same opponent twice, and if there is a single bye it is with the seeds 1 and 2
      d.pairs.forEach((p, k) => assert.notEqual(p[1], d.second[k][1])); if (inside.length === B - 1) assert.deepEqual([...d.pairs, ...d.second].filter(p => bye(p[1])).map(p => p[2]), [1, 2]);
    }
  });

  test('GOLDEN: the fingerprint of the draw policy never changes', async () => {
    const P = page(await boot()), said = sha(['version 2', 'community ', 'tournament Cup', 'round ', 'ts 1765985580', 'seeded 1', 'Ann', 'unseeded 4', 'Bob', 'Cy', 'Dee', 'Eve', 'pad=1', 'byeCap=half-minus-one', 'fcfs=1', 'elimination=bo3', 'final=3'].join('\n'));
    assert.equal(said.slice(0, 12), PINNED); assert.equal(await P.call('drawPolicyHash', ['Ann'], ['Bob', 'Cy', 'Dee', 'Eve'], { format: 'bo3', three: true, byeCap: 'half-minus-one', fcfs: 1, version: 2, event: { community: '', tournament: 'Cup', round: '' } }, '1765985580'), said);
    // and one without it is what it always was
    assert.doesNotMatch(P.call('canonicalPolicy', ['Ann'], ['Bob'], { format: 'bo3', byeCap: 'half-minus-one', fcfs: 1, version: 2, event: {} }, '1'), /final/);
  });

  for (const kind of ['bo3-three', 'bo3-three-third']) test(`${kind}: every match, step by step, with corrections`, async () => {
    const P = page(await boot()); let replays = 0, ends = 0, six = 0;
    for (let i = 0; i < 150; i++) {
      const n = 4 + R(i % 10 ? 9 : 40), pairs = pairsOf(n), at = [null]; for (const [a, b, x, y] of pairs) { at[x] = a; at[y] = b; }
      let results = {}, champion = null;
      for (let step = 0; step < 300; step++) {
        const rounds = P.call('bracketRounds', pairs, results, kind), all = [...rounds].flatMap(r => [...r]), open = all.filter(m => m.known && !m.result);
        // The same from the guide: its rounds have three parts, and those of the page two, with a final after them
        const before = [...rounds].filter(r => r[0].part === 'A').length, number = m => m.part === 'R' ? m.round - before : Math.ceil(m.round / 2), won = new Map(all.filter(m => m.result && !m.bye).map(m => [`${number(m)} ${PART[m.part]} ${[...m.ids].sort().join(' ')}`, m.through]));
        const guide = fromGuide(at, (r, part, x, y) => won.get(`${r} ${part} ${[x, y].sort().join(' ')}`) ?? null), mine = all.filter(m => m.known).map(m => `${number(m)} ${PART[m.part]} ${[...m.ids].sort().join(' ')} ${m.through}`);
        const late = kind.endsWith('third') && guide.champion ? all.filter(m => m.part === 'R' && m.known && !m.result).map(m => `${number(m)} final ${[...m.ids].sort().join(' ')} null`) : [];
        assert.deepEqual(mine.sort(), [...guide.seen, ...late].sort(), `${n} ${JSON.stringify(results)}`);
        champion = P.call('bracketWinner', rounds); assert.equal(champion, guide.champion); if (!open.length) { assert.ok(champion); ends++; replays += rounds.at(-1)[0].title.includes('replay'); six += pairs.length === 3; if (kind.endsWith('third')) assert.ok(rounds.at(-1)[0].last && rounds.at(-1)[0].last !== champion); break; }
        for (const m of open.sort(() => rnd() - 0.5).slice(0, 1 + R(open.length))) results[m.key] = result(R(2));
        results = plain(P.call('sameMeetings', pairs, results, kind, [], P.call('meetings', pairs, results, kind, [], {}), {}));
        if (rnd() < 0.12) results = plain(P.call('changeBracket', pairs, results, pick(Object.keys(results)), rnd() < 0.5 ? null : result(R(2)), kind).results);
      }
    }
    assert.ok(ends === 150 && replays > 10 && six > 10, JSON.stringify({ ends, replays, six }));
  });

  test('fixed places after groups: nobody from the same group in one group of four, if that can be', async () => {
    const P = page(await boot()), tiers = [1, 2, 3].map(place => ['A', 'B', 'C', 'D'].map(letter => ({ id: letter + place, name: letter + place, letter, place }))), seeds = [...P.call('fixedSeeds', tiers, true, true)].map(p => p.letter);
    for (const g of [[1, 2, 11, 12], [3, 4, 9, 10], [5, 6, 7, 8]]) assert.equal(new Set(g.map(s => seeds[s - 1])).size, 4, seeds.join(''));
  });
});

describe('on the page', () => {
  const playOut = (c, how = () => R(2)) => { for (let g = 0; g < 300; g++) { const m = state(c).matches.find(m => m.known && !m.result); if (!m) break; c.window.eval('setResult')(m.key, result(how([...m.ids]))); } }, better = ids => Number(ids[0].slice(1)) < Number(ids[1].slice(1)) ? 0 : 1;
  const verify = async (posts, change) => { const v = await H.verifierFrom(posts, change), r = await H.runVerify(v); return { v, text: r.banner || r.toast }; };
  test('posts, verifier, results, picture and History', async () => {
    for (const [n, third, fmt] of [[5, false, 'md'], [6, true, 'bb'], [11, true, 'md']]) {
      const c = await boot(); set(c, 'opt-kind', 'bo3'); assert.equal(c.$('opt-three-field').classList.contains('hidden'), false); assert.equal(c.$('opt-left-field').classList.contains('hidden'), true); set(c, 'opt-three', true);
      const d = await H.hostDraw(c, { format: 'bo3', players: names(n).join('\n'), fmt }); for (const p of [d.listPost, d.resultsPost]) { assert.match(p, /Bo3 bracket/); assert.match(p, /three-way\. The last 3 players/); } assert.match(d.listPost, /padded to 3 times a power of 2/);
      const good = await verify([d.listPost, d.resultsPost]); assert.match(good.text, /VERIFIED/); assert.equal(good.v.$('ver-three').checked, true); assert.match(good.v.$('ver-more-text').textContent, /Bo3 bracket, .*three-way final/);
      assert.doesNotMatch((await verify([d.listPost, d.resultsPost], v => set(v, 'ver-three', false))).text, /^VERIFIED/);
      c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/);
      c.$('tab-play').click(); if (third) set(c, 'play-third', true); assert.match(c.$('play-third-text').textContent, /two players who did not win the three-way final/);
      const clickable = () => c.document.querySelectorAll('#play-view [data-match]').length; assert.equal(clickable(), state(c).all.filter(m => m.known).length);
      set(c, 'play-length-1', '7'); set(c, 'play-length-4', '5'); const long = m => c.window.eval('setOf')(state(c), m).bestOf, first = state(c).matches.find(m => m.known); assert.equal(long(first), n > 6 ? 3 : 5);
      playOut(c, better); const end = state(c); assert.equal(long(end.all.find(m => m.part === 'R')), 7); assert.equal(end.complete, true); assert.equal(end.winner, 'P1'); assert.equal(end.third, third ? 'P3' : end.third); assert.equal(end.leavers.length, 0); assert.equal(clickable(), end.all.filter(m => m.known).length);
      const text = await H.copyThrough(c, 'btn-copy-play'); assert.match(text, /Set points: P1 4/); assert.match(text, /Three-way final/); if (third) assert.match(text, /Third place:.* P3/);
      const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } }); later.$('btn-history').click(); assert.match(later.$('history-list').textContent, /Bo3 bracket · three-way final/); later.document.querySelector('#history-list [data-action="open"]').click(); await H.waitFor(() => /^Opened/.test(later.$('toast').textContent)); assert.equal(stored(later)[0].id, stored(c)[0].id); later.$('tab-play').click(); assert.equal(state(later).winner, 'P1');
    }
  });

  test('only if it means fewer byes, and hinted at if it would', async () => {
    const c = await boot(); set(c, 'opt-kind', 'bo3');
    for (let n = 4; n <= 26; n++) { set(c, 'opt-three', true); set(c, 'gen-players', names(n).join('\n')); const three = [5, 6, 9, 10, 11, 12].includes(n) || n >= 17 && n <= 24; assert.equal(c.window.eval('getOptions().three'), three, String(n)); set(c, 'opt-three', false); assert.equal(/three-way final would fit/.test(c.$('group-plan').textContent), three, String(n)); }
  });

  test('tiers go by round, and the final has one of its own', async () => {
    const c = await boot(); set(c, 'opt-kind', 'bo3'); set(c, 'opt-three', true); set(c, 'opt-tiers', 'RBY, GSC, ADV'); await H.hostDraw(c, { format: 'bo3', players: names(12).join('\n') }); c.$('tab-play').click(); playOut(c);
    for (const m of state(c).all) assert.equal(c.window.eval('tierOf')(state(c), m), m.part === 'R' ? 'ADV' : ['RBY', 'GSC'][Math.ceil(m.round / 2) - 1]);
  });

  test('announced, read back, and as a next stage, for players and teams', async () => {
    const c = await boot(), P = page(c), base = plain(c.window.eval('readForm()'));
    const read = f => { const text = P.call('formatText', { ...base, teamSize: 2, labels: [], swaps: '', ...f }, {}), back = P.call('readFormat', text); assert.ok(back, text); assert.equal(P.call('formatText', back, {}), text); return { text, back }; };
    for (const format of ['bo3', 'teambo3']) { const who = format === 'bo3' ? 'players' : 'teams';
      for (const three of ['maybe', true]) for (const third of [true, false]) { const { text, back } = read({ format, three, third: three === 'maybe' && third, lengths: { 1: 5 } }); assert.equal(back.three, three); assert.equal(back.third, three === 'maybe' && third); assert.match(text, new RegExp(`The last 3 ${who}`)); assert.match(text, /Sets in the/); }
      const plainOne = read({ format, three: false, third: true }).text; assert.doesNotMatch(plainOne, /Final:|Bracket:/);
      for (const end of ['three', 'trio']) for (const third of [true, false]) { const { back } = read({ format: format === 'bo3' ? 'rr' : 'teamrr', three: false, groups: 4, next: format + end, through: 3, third: end === 'three' && third, mode: 'part' }); assert.equal(back.next, format + end); assert.equal(back.third, end === 'three' && third); }
    }
    for (const [groups, kind, list] of [['rr', 'bo3three', names(12)], ['teamrr', 'teambo3three', names(12).map(p => `${p}: ${p}a, ${p}b`)]]) {
      const d = await boot(); set(d, 'ann-on', true); set(d, 'ann-kind', 'rr'); set(d, 'ann-team-size', groups === 'rr' ? '1' : '2'); set(d, 'ann-groups', '2'); set(d, 'ann-next-kind', kind); set(d, 'ann-through', '3'); assert.equal(d.$('ann-next-third-field').classList.contains('hidden'), false); set(d, 'ann-next-third', true);
      await H.copyThrough(d, 'btn-copy-announcement'); d.$('btn-tp-use').click(); await settle(); set(d, 'gen-players', list.join('\n'));
      d.window.eval(`Date.now = () => ${Number(d.$('gen-timestamp').value) * 1000 + 60e3}`); await H.fetchDrand(d); await H.copyThrough(d, 'btn-copy-listpost'); await H.generate(d); d.$('tab-play').click(); playOut(d, ids => better(ids.map(x => x.replace(/[ab]$/, ''))));
      assert.equal(d.$('stage-kind').value, kind); assert.equal(d.$('stage-problem').textContent, ''); assert.match(d.$('stage-format').textContent, /that you announced/); assert.match(d.$('stage-note').textContent, /ends in a three-way final, because that means fewer byes/); assert.equal(d.$('stage-apart-field').classList.contains('hidden'), true);
      d.$('btn-stage').click(); await H.waitFor(() => d.$('opt-three').checked); await settle(); assert.equal(d.$('opt-kind').value, 'bo3'); assert.equal(d.$('opt-format').value, kind.replace('three', '')); assert.equal(d.window.eval('getOptions().three'), true); assert.doesNotMatch(d.$('format-note').textContent, /Different/);
    }
    // Announced for the draw itself
    const e = await boot(); set(e, 'ann-on', true); set(e, 'ann-kind', 'bo3'); set(e, 'ann-three', 'maybe'); set(e, 'ann-third', true); await H.copyThrough(e, 'btn-copy-announcement'); e.$('btn-tp-use').click(); await settle(); assert.equal(e.$('opt-three').checked, true); set(e, 'gen-players', names(6).join('\n')); assert.doesNotMatch(e.$('format-note').textContent, /Different/);
    set(e, 'opt-three', false); assert.match(e.$('format-note').textContent, /Different.*Final/); await H.sleep(300);   // the previews are still being written
  });
});
