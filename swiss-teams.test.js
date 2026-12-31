'use strict';
// Team Swiss: the draw of a Swiss tournament with teams, and results that are kept per player.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const rnd = mulberry32(3108), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)], sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex'), hex = () => Array.from({ length: 64 }, () => '0123456789abcdef'[R(16)]).join('');
const res = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : win === null ? 1 : 0, b: win === 1 ? 2 : win === null ? 1 : 0, t: 0, how: '', at: 0, note: '', ...more });
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), visible = (c, id) => !c.$(id).classList.contains('hidden'), settle = () => H.sleep(40), state = c => c.window.eval('playState')(), set = (c, key, r) => c.window.eval('setResult')(key, r);
const fire = (c, el, e) => el.dispatchEvent(new c.window.Event(e, { bubbles: true, cancelable: true })), change = (c, id, v) => { const e = c.$(id); if (typeof v === 'boolean') e.checked = v; else { e.value = v; assert.equal(e.value, v, `${id} can be ${v}`); } fire(c, e, 'input'); fire(c, e, 'change'); };
const source = c => c.window.eval(`renderDoc(document.getElementById('play-preview')._blocks, 'md')`), check = async (posts, mutate) => { const v = await H.verifierFrom(posts, mutate), r = await H.runVerify(v); return { v, text: r.banner || r.toast }; };
const team = (n, k) => `T${n}: ${Array.from({ length: k }, (_, j) => `t${n}${'abcdef'[j]}`).join(', ')}`, five = { format: 'teamswiss', players: [1, 2, 3, 4, 5].map(n => team(n, 4)).join('\n') };
const host = async (d, rounds = '3', more = {}) => { const c = await boot(); change(c, 'opt-format', 'teamswiss'); change(c, 'opt-rounds', rounds); for (const [k, v] of Object.entries(more)) change(c, k, v); const posts = await H.hostDraw(c, d); return { c, posts }; };
// The next round is set up on the Results tab, announced for later and drawn
const next = async (c, k) => { c.$('btn-next-round').click(); await settle(); await H.waitFor(() => c.$('gen-players').value && !c.$('gen-timestamp').disabled); change(c, 'gen-timestamp', String(Number(H.TS) + 3600 * k)); c.$('btn-fetch-drand').click(); await H.waitFor(() => c.$('gen-drand-seed').value); const list = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); await settle(); const results = await H.copyThrough(c, 'btn-copy-results'); c.$('tab-play').click(); return { list, results }; };

describe('team swiss', () => {
  test('the pairs are those of a Swiss round with the same points, and the policy says that they are teams', async () => {
    const P = page(await boot());
    for (let i = 0; i < 60; i++) {
      const n = 2 + R(11), k = 2 + R(5), lines = Array.from({ length: n }, (_, t) => team(t, k)), seed = hex(), later = R(2) && n > 3, swiss = { round: later ? 2 : 1, rounds: 5, until: 0, points: later ? lines.map(() => pick([0, 1, 2])).join() : '', met: later ? '1-2,3-4' : '', byes: '' };
      const t = await P.call('computeDeterministicPairings', seed, [], lines, { format: 'teamswiss', swiss }), s = await P.call('computeDeterministicPairings', seed, [], lines, { format: 'swiss', swiss }); assert.deepEqual(plain(t.pairs), plain(s.pairs)); assert.equal(t.bye, s.bye);
      const want = [...t.pairs].flatMap(([a, b]) => { const [x, y] = [a, b].map(l => l.split(': ')); return [`${x[0]} vs ${y[0]}`, ...x[1].split(', ').map((p, j) => `${p} vs ${y[1].split(', ')[j]}`)]; }); assert.deepEqual([...t.matches], [...want, ...(t.bye ? [`Bye: ${t.bye.split(': ')[0]}`] : [])]);
      const text = ['version 2', 'community ', 'tournament ', 'round ', 'ts 5', 'seeded 0', `unseeded ${n}`, ...lines, 'format=swiss', 'entrants=teams', 'rounds=5', `round=${swiss.round}`, `points=${swiss.points}`, `met=${swiss.met}`, 'byes='].join('\n'); assert.equal(await P.call('drawPolicyHash', [], lines, { format: 'teamswiss', swiss }, '5'), sha(text));
    }
    await assert.rejects(P.call('computeDeterministicPairings', hex(), [], [team(1, 2), team(2, 3)], { format: 'teamswiss', swiss: { round: 1, rounds: 3, points: '', met: '', byes: '' } }), /same number of players/);
  });

  test('a whole tournament on the page: posts that can be checked, points per team, and the next rounds', async () => {
    const { c, posts } = await host(five); assert.equal(visible(c, 'opt-playoff-field'), true); assert.match(posts.listPost, /\*\*Format:\*\* team Swiss *\n\*\*Players per team:\*\* 4 *\n\*\*Each match:\*\* .*\n\*\*Swiss round:\*\* 1 of 3/); assert.match(posts.resultsPost, /> \*\*T\d vs T\d\*\* *\n> t\da vs t\da/); assert.match(posts.resultsPost, /> \*\*Bye:\*\* T\d/);
    const good = await check([posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED/); assert.equal(good.v.$('ver-format').value, 'teamswiss'); const lines = posts.plain.split('\n').filter(Boolean), swap = [...lines]; [swap[1], swap[2]] = [swap[2], swap[1]]; assert.doesNotMatch((await check([posts.listPost, posts.resultsPost], v => { v.$('ver-claimed').value = swap.join('\n'); })).text, /VERIFIED/); assert.doesNotMatch((await check([posts.listPost.replace('team Swiss', 'Swiss'), posts.resultsPost.replace('team Swiss', 'Swiss')])).text, /VERIFIED/);
    const l = await boot({ hash: posts.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(l)); assert.match(l.$('verify-status-banner').textContent, /MATCH/);
    c.$('tab-play').click(); assert.equal(visible(c, 'play-third-field'), false); const points = {}, player = {}, met = new Set(), byes = [];
    for (let round = 1; round <= 3; round++) {
      const s = state(c), now = [...s.groups[0].matches].filter(m => m.round === round); assert.equal(now.length, 2); const rest = s.groups[0].g.rounds[round - 1].rest; byes.push(rest); points[rest] = (points[rest] || 0) + 2; player[rest] = (player[rest] || 0) + 8;
      for (const m of now) { const pair = [...m.sides].sort().join(); assert.ok(!met.has(pair)); met.add(pair); const won = [0, 0]; for (const b of m.boards) { assert.match(b.key, new RegExp(`^A\\.${round}\\.`)); const w = R(2); won[w]++; set(c, b.key, res(w)); } m.sides.forEach((n, i) => { points[n] = (points[n] || 0) + (won[i] > won[1 - i] ? 2 : won[i] === won[1 - i] ? 1 : 0); player[n] = (player[n] || 0) + 2 * won[i]; }); }
      for (const r of state(c).groups[0].table) { assert.equal(2 * (r.won + r.byes) + r.tied, points[r.name] || 0); assert.equal(2 * (r.battlesWon + r.battlesGiven), player[r.name] || 0); } assert.match(source(c), new RegExp(`\\*\\*Round ${round}\\*\\*\\n\\n[*_~]*T\\d`)); assert.ok([...c.document.querySelectorAll('#play-view h4')].some(h => h.textContent === `Round ${round}`));
      if (round === 3) break; const post = await next(c, round); assert.match(post.list, new RegExp(`\\*\\*Swiss round:\\*\\* ${round + 1} of 3`)); assert.match(post.list, /\d\. T\d: \d points?, met \d/); assert.match((await check([post.list, post.results])).text, /VERIFIED/);
    }
    assert.equal(new Set(byes).size, 3); assert.equal(state(c).complete, true); assert.equal(visible(c, 'stage'), true); assert.deepEqual([...c.$('stage-kind').options].map(o => o.value).includes('teams'), true); assert.equal(stored(c).filter(d => d.format === 'teamswiss').length, 3);
  });

  test('line-ups, the winners\u2019 playoff, a new player and a team that leaves carry over to the next round', async () => {
    const { c } = await host({ ...five, players: [1, 2, 3, 4].map(n => team(n, 4)).join('\n') }, '3', { 'opt-playoff': true }); c.$('tab-play').click(); assert.equal(c.$('play-playoff').checked, true); change(c, 'play-swaps', 'order'); change(c, 'play-labels', 'RBY, GSC, ADV, DPP'); assert.ok(c.document.querySelector('#play-view [data-lineup]'));
    const [m] = [...state(c).groups[0].matches]; [0, 1, 0, 1].forEach((w, i) => set(c, m.boards[i].key, res(w))); assert.equal(state(c).groups[0].matches[0].ties.length, 2); for (let i = 0; i < 20; i++) { const x = [...state(c).matches].find(b => b.known && !b.result); if (x) set(c, x.key, res(0)); }
    const gone = m.sides[0], id = [...state(c).holders].find(h => h.name === `t${gone[1]}a`).name; c.$('wd-open').click(); change(c, 'wd-out', id); change(c, 'wd-in', 'other'); c.$('wd-name').value = 'Zoe'; fire(c, c.$('wd-form'), 'submit'); assert.equal(c.$('wd-problem').textContent, '');
    c.$('btn-next-round').click(); await settle(); await H.waitFor(() => c.$('gen-players').value && !c.$('gen-timestamp').disabled); assert.match(c.$('gen-players').value, new RegExp(`^${gone}: Zoe, t${gone[1]}b`, 'm')); assert.match(c.$('opt-swiss-points').textContent, /points: T\d/); assert.doesNotMatch(c.$('opt-swiss-points').textContent, /Zoe/);
    const all = c.$('gen-players').value.split('\n'), out = all.find(l => !l.startsWith(gone)); change(c, 'gen-players', all.filter(l => l !== out).join('\n')); assert.match(c.$('opt-swiss-changes').textContent, new RegExp(`Taken off the list: ${out.split(':')[0]}\\.`));
    change(c, 'gen-timestamp', String(Number(H.TS) + 3600)); c.$('btn-fetch-drand').click(); await H.waitFor(() => c.$('gen-drand-seed').value); await H.generate(c); await settle(); c.$('tab-play').click(); const s = state(c), d = stored(c).find(x => x.swiss?.round === 2); assert.deepEqual([d.playoff, d.swaps, d.labels.join()], [true, 'order', 'RBY,GSC,ADV,DPP']); assert.equal(s.swiss.round, 2);
    assert.equal([...s.groups[0].table].find(r => r.name === out.split(':')[0]).gone !== null, true); assert.equal([...s.groups[0].table].length, 4); assert.ok([...s.matches].some(b => b.round === 2 && b.sides.includes('Zoe')) || s.groups[0].g.rounds[1].rest === gone); assert.ok([...s.matches].filter(b => b.round === 1).every(b => !b.sides.includes('Zoe')), 'what was played keeps the old name');
    const P = page(c); assert.ok(P.call('cleanDraw', d)); assert.equal(P.call('cleanDraw', { ...d, swiss: { ...d.swiss, play: { ...d.swiss.play, rosters: { T1: 5 } } } }), null); c.window.eval('openSavedDraw')(d.id); await settle(); await settle(); assert.equal(c.$('opt-format').value, 'teamswiss');
  });

  test('until everyone is through or out, and in the format announcement', async () => {
    const { c } = await host({ ...five, players: [1, 2, 3, 4].map(n => team(n, 3)).join('\n') }, 'w2'); c.$('tab-play').click(); for (let round = 1; round <= 3; round++) { for (const x of [...state(c).matches].filter(b => b.known && !b.result)) set(c, x.key, res(0)); if (state(c).over) break; await next(c, round); } assert.equal(state(c).over, true); const table = [...state(c).groups[0].table]; assert.deepEqual(table.map(r => r.fate), ['through', 'through', 'out', 'out']);
    const P = page(c), base = { format: 'teamswiss', next: 'teams', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 1, groupMax: 6, rounds: 5, until: 0, teamSize: 3, bestOf: 3, playAll: 0, ranking: [{ id: 'setPoints', on: true }, { id: 'opponents', on: true }], diagonal: false, through: 4, mode: 'part', apart: true, nextBestOf: 3, other: [], playoff: true, labels: ['RBY OU'], swaps: 'subs' }, t = P.call('formatText', base, {}), f = P.call('readFormat', t);
    assert.match(t, /^Format: team Swiss, then team bracket\nPlayers per team: 3\nPositions: RBY OU\nLine-ups: .*\nEach match: .*to decide it.*\nRounds: 5\n/); assert.match(t, /Ranking: team points, then opponents' points/); assert.ok(f); assert.deepEqual([f.format, f.playoff, f.teamSize, f.next], ['teamswiss', true, 3, 'teams']);
  });
});

test('team Swiss stops at the number of matches in a round that results have room for', async () => {
  const P = page(await boot()), swiss = { round: 1, rounds: 3, until: 0, points: '', met: '', byes: '' }, teams = (n, k) => Array.from({ length: n }, (_, i) => `T${i}: ${Array.from({ length: k }, (_, j) => `t${i}x${j}`).join(', ')}`);
  assert.equal((await P.call('computeDeterministicPairings', hex(), [], teams(167, 12), { format: 'teamswiss', swiss })).pairs.length, 83); await assert.rejects(P.call('computeDeterministicPairings', hex(), [], teams(168, 12), { format: 'teamswiss', swiss }), /12 players per team works with up to 167 teams/); assert.equal((await P.call('computeDeterministicPairings', hex(), [], teams(256, 7), { format: 'teamswiss', swiss })).pairs.length, 128);
});
