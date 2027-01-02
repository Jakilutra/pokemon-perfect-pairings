'use strict';
// Team round robin by division: the players of every division are drawn into groups, and their results count for the team.
const { describe, test, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, closeAll, page, plain, mulberry32 } = H;
after(closeAll);

const rnd = mulberry32(4711), R = n => Math.floor(rnd() * n), sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const teams = (n, k) => Array.from({ length: n }, (_, t) => `Team ${t + 1}: ${Array.from({ length: k }, (_, j) => `p${t + 1}${'abcdefghijkl'[j]}`).join(', ')}`), nameOf = l => l.split(': ')[0], membersOf = l => l.split(': ')[1].split(', ');
const base = { version: 2, format: 'teamdiv', groups: 4, groupMax: 20, fcfs: 1, event: {} };
const settle = () => H.sleep(40), state = c => c.window.eval('playState')(), stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), visible = (c, id) => !c.$(id).classList.contains('hidden');
const res = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : win === 1 ? 0 : 1, b: win === 1 ? 2 : win === 0 ? 0 : 1, t: 0, how: '', at: 0, note: '', ...more }), set = (c, key, r) => c.window.eval('setResult')(key, r);
const change = (c, id, v) => { const e = c.$(id); if (typeof v === 'boolean') e.checked = v; else { e.value = v; assert.equal(e.value, String(v), `${id} can be ${v}`); } for (const t of ['input', 'change']) e.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const source = c => c.window.eval(`renderDoc(document.getElementById('play-preview')._blocks, 'md')`);
const check = async (posts, mutate) => { const v = await H.verifierFrom(posts, mutate), r = await H.runVerify(v); return { v, text: r.banner || r.toast }; };
const byStrength = (c, tie = () => false) => { const line = c.window.eval('lastDraw').entrants, team = id => line.findIndex(l => membersOf(l).includes(id)); for (const m of [...state(c).matches]) set(c, m.key, tie(m) ? res(null) : res(team(m.ids[0]) < team(m.ids[1]) ? 0 : 1)); };

// The table as the guide words it, counting everything afresh at every step
function tableFromGuide(n, G, k, S) {
  const row = i => Math.floor(i / G), rule = g => { for (let i = 0; i < S; i++) for (let j = i + 1; j < S; j++) if (row(i) === row(j) && g[i] === g[j]) return false; return true; };
  const total = t => { let sum = 0; const has = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const m = t.filter(g => g[i] === g[j]).length; sum += m * m; has[i] += m; has[j] += m; } return sum + n * has.reduce((s, x) => s + x * x, 0); };
  let table = Array.from({ length: k }, (_, p) => Array.from({ length: n }, (_, i) => (i % G + p * row(i)) % G)), best = { total: total(table), table };
  const wait = {};
  for (let t = 1; t <= 300; t++) {
    let pick = null;
    for (let p = 0; p < k; p++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (table[p][i] === table[p][j]) continue;
      const g = [...table[p]]; [g[i], g[j]] = [g[j], g[i]]; if (!rule(g)) continue;
      const next = table.map((x, q) => q === p ? g : x), sum = total(next);
      if ((!pick || sum < pick.sum) && ((wait[[p, i, j]] || 0) <= t || sum < best.total)) pick = { sum, next, key: [p, i, j] };
    }
    if (!pick) break;
    table = pick.next; wait[pick.key] = t + 8 + t % 7; if (pick.sum < best.total) best = { total: pick.sum, table };
  }
  return best.table.map(g => { const size = x => g.filter(y => y === x).length, order = Array.from({ length: G }, (_, x) => x).sort((a, b) => size(b) - size(a) || a - b); return g.map(x => order.indexOf(x)); });
}

describe('the table that spreads the teams', () => {
  test('it is the one that the guide describes', async () => {
    const P = page(await boot());
    for (const [n, G, k, S] of [[4, 2, 3, 0], [6, 2, 3, 2], [7, 2, 4, 1], [8, 2, 4, 4], [9, 3, 4, 0], [9, 3, 3, 3]]) assert.deepEqual(plain(P.call('evenTable', n, G, k, S)), tableFromGuide(n, G, k, S), [n, G, k, S].join());
  });
  test('GOLDEN: it never changes (if this fails, published draws can no longer be checked)', async () => {
    const P = page(await boot());
    assert.deepEqual([[16, 4, 5, 0], [16, 4, 8, 4], [12, 3, 6, 0], [14, 4, 6, 2], [24, 6, 8, 8], [32, 8, 12, 0]].map(a => sha(JSON.stringify(plain(P.call('evenTable', ...a)))).slice(0, 12)), ['cfec085341fc', '68d73d3f6268', 'a01d21bee8da', '80ca57660bc3', '81584ba6927f', '2b1562f347c0']);
  });
  test('perfect where that is possible, and never far from it', async () => {
    const P = page(await boot()), even = (n, G, k, S = 0) => plain(P.call('howEven', P.call('evenTable', n, G, k, S), G, S));
    for (const [n, G, k] of [[16, 4, 5], [9, 3, 4], [25, 5, 6], [5, 1, 4]]) { const e = even(n, G, k); assert.equal(e.least, e.most, `${n}`); assert.equal(e.same, true); }
    assert.deepEqual(even(16, 4, 8), { least: 1, most: 2, same: true }); assert.deepEqual(even(12, 4, 8), { least: 1, most: 2, same: true });
    for (let i = 0; i < 40; i++) {
      const G = 1 + R(6), n = Math.max(3, G * 2) + R(12), k = 2 + R(7), S = R(3) ? 0 : R(n + 1), t = plain(P.call('evenTable', n, G, k, S)), e = even(n, G, k, S), b = Math.floor(n / G);
      for (const g of t) { const sizes = Array.from({ length: G }, (_, x) => g.filter(y => y === x).length); assert.deepEqual(sizes, sizes.map((_, x) => b + (x < n % G ? 1 : 0))); for (let s = 0; s < S; s += G) { const r = g.slice(s, Math.min(S, s + G)); assert.equal(new Set(r).size, r.length, 'seeds of one row are apart'); } }
      const has = Array.from({ length: n }, (_, x) => t.reduce((s, g) => s + g.filter(y => y === g[x]).length - 1, 0)); if (!S) assert.ok(Math.max(...has) - Math.min(...has) <= 1, `matches ${has}`); if (!S) assert.ok(e.most - e.least <= 5, `${[n, G, k]} ${JSON.stringify(e)}`);
    }
  });
});

describe('the draw', () => {
  test('300 random draws: everyone is in one group of their division, and meets everyone there once', async () => {
    const P = page(await boot());
    for (let i = 0; i < 300; i++) {
      const G = 1 + R(4), n = Math.max(3, 2 * G) + R(8), k = 2 + R(5), all = teams(n, k), s = R(3) ? 0 : R(n), S = all.slice(0, s), U = all.slice(s), max = i % 5 ? 20 : Math.max(3, Math.ceil(n / G) - 1), opts = { ...base, groups: G, groupMax: max, fcfs: [0, 0.625, 1][i % 3] };
      if (s > G * max) continue; const d = await P.call('computeDeterministicPairings', sha(`draw ${i}`), S, U, opts), plays = [...d.entrants], sub = [...d.substitutes]; assert.equal(plays.length, Math.min(n, G * max)); assert.deepEqual([...plays, ...sub].sort(), [...all].sort()); assert.equal(d.groups.length, G * k); assert.deepEqual([...d.groups].map(g => g.letter), Array.from({ length: k }, (_, p) => Array.from({ length: G }, (_, g) => `${p + 1}${'ABCD'[g]}`)).flat());
      for (let p = 0; p < k; p++) assert.deepEqual([...d.groups].filter(g => g.division === p).flatMap(g => [...g.players]).sort(), plays.map(l => membersOf(l)[p]).sort());
      let count = 0; for (const g of d.groups) { const met = [...g.rounds].flatMap(r => [...r.matches].map(m => [...m].sort().join())); assert.equal(new Set(met).size, g.players.length * (g.players.length - 1) / 2); assert.equal(met.length, new Set(met).size); count += met.length; } assert.equal(count, d.plan.matches);
    }
  });
  test('the numbers come from the randomness as the guide says, and the policy has a line of its own', async () => {
    const P = page(await boot()), seed = sha('numbers'), all = teams(11, 3), S = all.slice(0, 5), U = all.slice(5), d = await P.call('computeDeterministicPairings', seed, S, U, { ...base, groups: 3 });
    let k = 0, nums = []; const pick = m => { for (;;) { if (!nums.length) nums = sha(`round robin|${seed}|groups|${k++}`).match(/.{8}/g).map(x => parseInt(x, 16)); const x = nums.shift(); if (x < Math.floor(2 ** 32 / m) * m) return x % m; } }, shuffle = l => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = pick(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    const line = [...shuffle(S.slice(0, 3)), ...shuffle(S.slice(3)), ...shuffle(U)]; assert.deepEqual([...d.numbers], line); const table = tableFromGuide(11, 3, 3, 5);
    for (const g of d.groups) assert.deepEqual([...g.players].sort(), line.filter((_, i) => table[g.division][i] === 'ABC'.indexOf(g.letter[1])).map(l => membersOf(l)[g.division]).sort(), g.letter);
    const text = ['version 2', 'community ', 'tournament ', 'round ', 'ts 5', 'seeded 0', 'unseeded 11', ...all, 'format=round-robin', 'entrants=divisions', 'groups=3', 'groupMax=20', 'fcfs=1'].join('\n'); assert.equal(await P.call('drawPolicyHash', [], all, { ...base, groups: 3, apart: 'ABAB' }, '5'), sha(text), 'nobody is kept apart');
    const a = d.groups[0], again = await P.call('computeDeterministicPairings', seed, S, U, { ...base, groups: 3 }); assert.deepEqual(plain(again.lines), plain(d.lines)); assert.equal([...d.streams][1].input, `round robin|${seed}|schedule 1A|0`); assert.equal(a.division, 0);
    await assert.rejects(P.call('computeDeterministicPairings', seed, [], teams(65, 2), base), /up to 64 teams/); await assert.rejects(P.call('computeDeterministicPairings', seed, [], ['A', 'B: c, d'], base), /has no players/); await assert.rejects(P.call('computeDeterministicPairings', seed, [], teams(7, 2), base), /at least 8/);
  });
  test('every two teams are equally likely to share a group in any division', async () => {
    const P = page(await boot()), n = 6, all = teams(n, 2), runs = 3000, seen = {};
    for (let i = 0; i < runs; i++) { const d = await P.call('computeDeterministicPairings', sha(`fair ${i}`), [], all, { ...base, groups: 2 }); const g = d.groups[2]; for (const a of g.players) for (const b of g.players) if (a < b) seen[a + b] = (seen[a + b] || 0) + 1; const h = d.groups[3]; for (const a of h.players) for (const b of h.players) if (a < b) seen[a + b] = (seen[a + b] || 0) + 1; }
    const want = runs * 6 / 15, all15 = Object.values(seen); assert.equal(all15.length, 15); for (const x of all15) assert.ok(Math.abs(x - want) < 5 * Math.sqrt(runs * 0.4 * 0.6), `${x} ${want}`);
  });
});

describe('results', () => {
  test('the table of the teams against a count by hand: 80 random ones with ties, walkovers, diagonal points and uneven groups', async () => {
    const P = page(await boot()), rule = P.get('RANKINGS'); let uneven = 0;
    for (let i = 0; i < 80; i++) {
      const G = 1 + R(3), n = Math.max(3, 2 * G) + R(6), k = 2 + R(4), all = teams(n, k), d = await P.call('computeDeterministicPairings', sha(`table ${i}`), [], all, { ...base, groups: G }), diagonal = i % 2 === 0, results = {}, hand = Object.fromEntries(all.map(l => [nameOf(l), { sp: 0, bp: 0, w: 0, t: 0, l: 0, m: 0 }])), teamOf = id => nameOf(all.find(l => membersOf(l).includes(id)));
      const ranked = [...d.groups].map(g => { [...P.call('groupMatches', g, {}, [])].forEach(m => { m.ids.forEach(id => hand[teamOf(id)].m++); const x = rnd(); if (x < 0.1) return; const [a, b] = [...m.ids].map(id => hand[teamOf(id)]); if (x < 0.2) { results[m.key] = res(null); [a, b].forEach(y => { y.sp += 1; y.bp += 2; y.t++; }); return; } const w = R(2), award = x > 0.85, [y, z] = w ? [b, a] : [a, b]; results[m.key] = award ? res(w, { a: 0, b: 0, how: 'W' }) : res(w); y.w++; z.l++; y.sp += award && diagonal ? 1.4 : 2; y.bp += award && diagonal ? 2.8 : 4; }); return { g, ...P.call('standings', g, results, [], P.get('DEFAULT_RANKING'), [], 3, diagonal, 0) }; });
      const t = P.call('teamTable', d.entrants, ranked, [], P.get('DEFAULT_RANKING'), [], 3, diagonal, 0), due = new Set(Object.values(hand).map(h => h.m)); assert.equal(!!t.g.due, due.size > 1); if (due.size > 1) uneven++; assert.equal(t.table.length, n); assert.equal(t.total, d.plan.matches);
      for (const r of t.table) { const h = hand[r.id]; assert.deepEqual([r.won, r.tied, r.lost], [h.w, h.t, h.l]); assert.ok(Math.abs(rule.setPoints.value(r) - h.sp) < 1e-9 && Math.abs(rule.battlePoints.value(r) - h.bp) < 1e-9, `${rule.battlePoints.value(r)} ${h.bp}`); }
      const worth = [...t.table].map(r => hand[r.id].sp / (due.size > 1 ? hand[r.id].m : 1)); worth.forEach((x, j) => { if (j) assert.ok(x <= worth[j - 1] + 1e-6, `${i} ${worth}`); });
      const cells = P.call('divisionRows', t.g, t); [...cells].forEach(r => assert.equal([...r.cells].filter(c => c.text !== '·').reduce((s, c) => s + Number(c.text.split('–')[0]), 0), hand[r.id].w));
    }
    assert.ok(uneven > 10, `${uneven}`);
  });

  test('on the page: posts, checking them, History, results, the picture, and on to a team bracket', async () => {
    const c = await boot(), all = teams(8, 4), posts = await H.hostDraw(c, { format: 'teamdiv', groups: 2, seeded: all.slice(0, 2).join('\n'), players: all.slice(2).join('\n') }); assert.match(c.$('group-plan').textContent, /^2 groups of 4 in each of 4 divisions · 3 rounds · 48 matches · everyone plays\. .*Seeds are kept apart\./); assert.equal(c.$('opt-groups-text').textContent, 'Groups per division'); assert.equal(visible(c, 'opt-teamdiv-note') && !visible(c, 'opt-groups-note') && !visible(c, 'opt-playoff-field'), true); assert.equal(visible(c, 'draw-count'), false);
    assert.match(posts.listPost, /\*\*Format:\*\* team round robin by division *\n\*\*Players per team:\*\* 4 *\n\*\*Each division:\*\* .* *\n\*\*Groups:\*\* 2/); assert.match(posts.resultsPost, /\*\*Group sizes:\*\* 2 groups of 4 in each of 4 divisions/); assert.match(posts.resultsPost, /> \*\*Group 4B:\*\* p\dd, p\dd, p\dd, p\dd/);
    const good = await check([posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED/); assert.equal(good.v.$('ver-format').value, 'teamdiv'); assert.equal(good.v.$('ver-groups-text').textContent, 'Groups per division'); assert.equal(visible(good.v, 'ver-apart-field'), false);
    const m = posts.resultsPost.match(/> \*\*Group 2A:\*\* (\w+), /)[1], o = posts.resultsPost.match(/> \*\*Group 2B:\*\* (\w+), /)[1], swapped = posts.resultsPost.replace(new RegExp(`\\b(${m}|${o})\\b`, 'g'), x => x === m ? o : m); assert.doesNotMatch((await check([posts.listPost, swapped])).text, /VERIFIED/); assert.doesNotMatch((await check([posts.listPost, posts.resultsPost.replace('Group 3A:', 'Group 3B:')])).text, /VERIFIED/); for (const f of ['team round robin', 'round robin']) assert.doesNotMatch((await check([posts.listPost, posts.resultsPost].map(p => p.replace('team round robin by division', f)))).text, /VERIFIED/, f);
    const l = await boot({ hash: posts.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(l)); assert.match(l.$('verify-status-banner').textContent, /MATCH/);
    const id = stored(c)[0].id; assert.match(c.$('history-list').textContent, /8 teams · by division, 2 groups each/); c.window.eval('openSavedDraw')(id); await settle(); await settle(); assert.equal(c.$('opt-format').value, 'teamdiv'); c.$('tab-play').click(); const s0 = state(c); assert.equal(s0.matches.length, 48); assert.equal(s0.matches[0].key.split('.')[0], '1A');
    change(c, 'play-labels', 'RBY, GSC, ADV, DPP'); assert.equal(visible(c, 'play-swaps-field') || visible(c, 'play-playoff-field'), false); byStrength(c); assert.equal(state(c).winner, null, 'the two seeds never met, and both won everything'); const upset = [...state(c).matches].find(m => m.ids.some(n => /^p2[a-d]$/.test(n))); set(c, upset.key, res(/^p2/.test(upset.ids[0]) ? 1 : 0)); const s = state(c); assert.equal(s.complete, true); assert.equal(s.winner, 'Team 1'); assert.deepEqual([...s.pool.table].map(r => r.name).slice(0, 1), ['Team 1']); assert.equal(c.$('play-winner').textContent, 'Winner: Team 1');
    const text = source(c); assert.match(text, /\*\*Winner:\*\* Team 1/); assert.match(text, /\*\*Divisions:\*\* RBY, GSC, ADV, DPP/); assert.match(c.$('play-labels-text').textContent, /^What each division is called/); assert.match(text, /\*\*Teams\*\*\n\n1\. Team 1: 12–0 \(SP 24,/); assert.match(text, /\*\*Group 1A, RBY, standings\*\*\n\n1\. p\da \(Team \d\): 3–0/); assert.match(text, /\*\*Group 4B, DPP, round 3\*\*/); assert.match(c.$('play-view').textContent, /Teams.*Group 1A, RBY/s); const svg = [...c.window.eval('playPicture()').querySelectorAll('text')].map(t => t.textContent); assert.ok(svg.some(t => /^Team 1/.test(t)) && svg.includes('Teams') && svg.includes('3–0')); assert.doesNotMatch(svg.join(), /p1a/);
    assert.deepEqual([...c.$('stage-kind').options].map(o => o.value), ['teams', 'teamthree', 'teamdouble', 'teamdouble1', 'teambo3', 'teambo3three', 'teamrr', 'teamswiss', 'teamgauntlet']); assert.equal(c.$('stage-count-label').textContent, 'Going through'); assert.equal(visible(c, 'stage-apart-field'), false); for (let i = 0; i < 20; i++) c.document.querySelector('#play-view [data-order]')?.click(); change(c, 'stage-count', '4'); change(c, 'stage-mode', 'fixed'); assert.equal(c.$('stage-problem').textContent, ''); assert.match(c.$('stage-about').textContent, /The best teams go on/); assert.match(c.$('stage-players').textContent, /Seeds, in order: Team 1, Team \d/); const order = [...state(c).pool.table].slice(0, 4).map(r => r.name);
    c.$('btn-stage').click(); await H.waitFor(() => stored(c).some(d => d.format === 'teams' && d.seed)); const b = stored(c).find(d => d.format === 'teams'); assert.deepEqual(b.seeded.split('\n').map(nameOf), order); assert.equal(b.from, id); assert.deepEqual(b.labels, ['RBY', 'GSC', 'ADV', 'DPP']);
  });

  test('twelve divisions, in BBCode and in parts for Discord, with results that are still there afterwards', async () => {
    for (const fmt of ['bb', 'md']) {
      const c = await boot(), posts = await H.hostDraw(c, { format: 'teamdiv', groups: 3, fmt, players: teams(9, 12).join('\n') }); assert.match((await check([posts.listPost, posts.resultsPost])).text, /VERIFIED/, fmt); if (fmt === 'md') { const parts = [...c.window.eval('postParts')('res-preview')]; assert.ok(parts.length > 1); assert.match((await check([posts.listPost, ...parts])).text, /VERIFIED/, 'in parts'); }
      c.$('tab-play').click(); const m = [...state(c).matches].at(-1); assert.match(m.key, /^12C\./); set(c, m.key, res(1)); assert.ok(stored(c)[0].results[m.key]); assert.equal(state(c).played, 1); assert.match(source(c), /Group 12C, round/); c.$('tab-generate').click(); const opening = c.window.eval('openSavedDraw')(stored(c)[0].id); c.$('tab-play').click(); await opening; await settle(); c.$('tab-play').click(); assert.equal(state(c).played, 1); assert.match(source(c), /Group 12C, round/);
    }
  });

  test('a player and a whole team drop out or are replaced, and level teams are put in order by the host', async () => {
    const c = await boot(); await H.hostDraw(c, { format: 'teamdiv', groups: 2, groupMax: 3, players: teams(7, 2).join('\n') }); c.$('tab-play').click(); const sub = c.window.eval('lastDraw').substitutes[0], who = state(c).matches[0].ids[0], team = c.window.eval('teamOf')(state(c), who), submit = () => { c.$('wd-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true })); assert.equal(c.$('wd-problem').textContent, ''); };
    c.$('wd-open').click(); change(c, 'wd-out', who); change(c, 'wd-in', 'other'); c.$('wd-name').value = 'Newbie'; submit(); assert.ok([...state(c).matches].some(m => m.sides.includes('Newbie'))); assert.match(c.$('play-view').textContent, new RegExp(`Newbie ${team}`)); set(c, [...state(c).matches].find(m => m.sides[0] === 'Newbie' || m.sides[1] === 'Newbie').key, res(0)); assert.equal([...state(c).pool.table].reduce((n, r) => n + r.won, 0), 1);
    const other = [...state(c).pool.table].find(r => r.name !== team && !r.played); c.$('wd-open').click(); const line = c.window.eval('lastDraw').entrants.find(l => nameOf(l) === other.name); change(c, 'wd-out', `team ${line}`); change(c, 'wd-in', 'sub 1'); submit(); assert.ok([...state(c).pool.table].some(r => r.name === nameOf(sub))); assert.ok(![...state(c).pool.table].some(r => r.name === other.name));
    c.$('wd-open').click(); change(c, 'wd-out', `team ${line}`); change(c, 'wd-in', 'none'); assert.equal(visible(c, 'wd-rest-field'), false); submit(); const gone = [...state(c).pool.table].at(-1); assert.equal(gone.name, nameOf(sub)); assert.ok(gone.gone); assert.match(source(c), new RegExp(`${nameOf(sub)}: 0–4 .*, withdrew`));
    const e = await boot(); await H.hostDraw(e, { format: 'teamdiv', groups: 1, players: teams(3, 3).join('\n') }); e.$('tab-play').click(); for (const m of [...state(e).matches]) set(e, m.key, res(null)); assert.equal(state(e).winner, null); assert.match(e.$('stage-problem').textContent, /Teams are level in the table/); assert.equal([...e.document.querySelectorAll('#play-view [data-order]')].length, 3, 'only for the teams'); e.document.querySelector('#play-view [data-order]').click(); e.document.querySelector('#play-view [data-order]')?.click(); assert.ok(state(e).winner); assert.equal(e.$('stage-problem').textContent, '');
  });

  test('announced as a format, followed and checked, and read back from its text', async () => {
    const P = page(await boot()), f = { format: 'teamdiv', next: 'teams', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 4, groupMax: 4, rounds: 0, until: 0, left: 0, teamSize: 8, bestOf: 3, playAll: 0, ranking: [{ id: 'setPoints', on: true }, { id: 'headToHead', on: true }], diagonal: true, through: 8, mode: 'fixed', apart: true, nextBestOf: 5, other: ['Gen 9 OU'], labels: ['RBY', 'GSC'], swaps: '', third: true, three: false, playoff: false };
    for (const next of ['', 'teams', 'teamgauntlet', 'teamrr', 'teamswiss']) for (const mode of ['full', 'part', 'fixed']) { const t = P.call('formatText', { ...f, next, mode, third: next === 'teams', ...(/rr|swiss/.test(next) ? { second: { groups: 2, rounds: 3, bestOf: 3, playAll: 0, next: 'teams', through: 2, mode: 'part', apart: true }, third: true } : {}) }, { community: 'PP' }), r = P.call('readFormat', t); assert.ok(r, t); assert.equal(r.format, 'teamdiv'); assert.equal(r.next, next); assert.match(t, /^Ranking: set points, then head-to-head$/m); if (next) assert.match(t, /^Going through: 8$/m); assert.doesNotMatch(t.split('second stage')[0], /same group/); }
    const c = await boot(); c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); for (const [k, v] of Object.entries({ 'ann-on': true, 'ann-tournament': 'World Cup', 'ann-format': 'teamdiv', 'ann-team-size': '3', 'ann-groups': '2', 'ann-group-max': '4', 'ann-labels': 'RBY, GSC, ADV', 'ann-next-kind': 'teams', 'ann-through': '4', 'ann-mode': 'fixed', 'ann-next-sets': '5' })) change(c, k, v); assert.equal(visible(c, 'ann-swaps-field') || visible(c, 'ann-playoff-field') || visible(c, 'ann-apart-field'), false); assert.equal(c.$('ann-groups-text').textContent, 'Groups per division'); assert.equal(c.$('ann-through-label').textContent, 'Going through'); assert.match(c.$('ann-ranking-text').textContent, /set points/); c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const post = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); assert.match(post, /\*\*Format:\*\* team round robin by division, then team bracket/); assert.match(post, /\*\*Divisions:\*\* RBY, GSC, ADV/); assert.match(c.$('ann-labels-text').textContent, /^What each division is called/);
    const posts = await H.hostDraw(c, { format: 'teamdiv', groups: 2, groupMax: 4, players: teams(8, 3).join('\n') }); assert.doesNotMatch(posts.listPost, /Changed from/); const r = await check([post, posts.listPost, posts.resultsPost]); assert.match(r.text, /VERIFIED/); assert.doesNotMatch(r.v.$('verify-result-container').textContent, /different from the format/); c.$('tab-play').click(); assert.match(c.$('play-format').textContent, /Played and ranked by the format you announced/); assert.equal(c.$('play-labels').value, 'RBY, GSC, ADV'); byStrength(c); assert.equal(c.$('stage-kind').value, 'teams'); assert.equal(c.$('stage-count').value, '4'); assert.equal(c.$('stage-mode').value, 'fixed'); assert.match(c.$('stage-format').textContent, /This is the bracket that you announced/); c.$('btn-stage').click(); await H.waitFor(() => stored(c).some(d => d.format === 'teams' && d.seed)); assert.equal(stored(c).find(d => d.format === 'teams').bestOf, 5);
  });
});
