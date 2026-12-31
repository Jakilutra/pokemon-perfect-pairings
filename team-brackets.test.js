'use strict';
// Brackets with teams: double elimination, Bo3, a three-way final and one that stops early. They have to be the same as the ones for players, with every match decided by the matches of a team.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));
const sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const rnd = mulberry32(3112), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const result = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : 0, b: win === 1 ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more });
const team = (i, k = 2) => `Team ${i}: ${Array.from({ length: k }, (_, j) => `T${i}${'abcdefghijkl'[j]}`).join(', ')}`, teams = (n, k = 2) => Array.from({ length: n }, (_, i) => team(i + 1, k));
const slots = (B, end = 2) => { let o = Array.from({ length: end }, (_, i) => i + 1); while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); return o; };
const pairsOf = (n, name, end = 1) => { const B = end * 2 ** Math.max(1, Math.ceil(Math.log2(n / end))), o = slots(B, end === 1 ? 2 : end), at = s => s <= n ? name(s) : `~BYE ${B - s + 1}`; return Array.from({ length: B / 2 }, (_, i) => [at(o[2 * i]), at(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), state = c => c.window.eval('playState()'), settle = () => H.sleep(40);
const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const verify = async (posts, change) => { const v = await H.verifierFrom(posts, change), r = await H.runVerify(v); return { v, text: r.banner || r.toast }; };
// Written out by hand from steps 5 and 9 of the guide
const GOLDEN = [['teamdouble', true, ['elimination=double', 'secondSet=1', 'entrants=teams']], ['teamdouble', false, ['elimination=double', 'secondSet=0', 'entrants=teams']], ['teambo3', true, ['elimination=bo3', 'entrants=teams']], ['teams', true, ['elimination=teams', 'final=3'], { three: true }], ['teams', true, ['elimination=teams', 'left=2'], { left: 2 }], ['teams', true, ['elimination=teams'], {}], ['teambo3', true, ['elimination=bo3', 'entrants=teams', 'final=3'], { three: true }]]
  .map(([format, reset, more, end = {}]) => [format, reset, sha(['version 2', 'community ', 'tournament Cup', 'round ', 'ts 1765985580', 'seeded 1', 'Rocket: Jessie, James', 'unseeded 2', 'Aqua: Archie, Shelly', 'Magma: Maxie, Tabitha', 'pad=1', 'byeCap=half-minus-one', 'fcfs=1', ...more].join('\n')), end]);
const PINNED = ['47b9155700a2', 'efef7a022135', 'b0b0d0233d9c', '9e4ab7eac02a', '4d3e6267c1f9', '839c74620c83', '35ba74242091'];
const KINDS = [['teams-double', 'double'], ['teams-reset', 'reset'], ['teams-bo3', 'bo3'], ['teams-bo3-third', 'bo3-third'], ['teams-bo3-three', 'bo3-three'], ['teams-bo3-three-third', 'bo3-three-third'], ['teams-three', 'three'], ['teams-three-third', 'three-third'], ['teams-left 2', 'left 2'], ['teams-left 3', 'left 3'], ['teams-left 4', 'left 4']];

describe('the draw', () => {
  test('it is the draw of players with these names, and the policy has one more line', async () => {
    const P = page(await boot());
    for (let i = 0; i < 60; i++) for (const [format, solo, end] of [['teamdouble', 'double', {}], ['teambo3', 'bo3', {}], ['teambo3', 'bo3', { three: true }], ['teams', 'bracket', {}], ['teams', 'bracket', { three: true }], ['teams', 'bracket', { left: 2 + R(4) }]]) {
      const n = 3 + R(14), all = teams(n, 2 + R(4)).sort(() => rnd() - 0.5), s = R(Math.min(n, 5)), opts = { byeCap: pick(['half-minus-one', '0.25', '0']), fcfs: pick([1, 0.625, 0]), reset: rnd() < 0.5, tags: true, ...end, version: 2, ...(rnd() < 0.3 ? { rulesHash: 'ab'.repeat(32), rules: 'x' } : {}) };
      const run = f => P.call('computeDraw', sha(`seed ${i}`), all.slice(0, s), all.slice(s), { ...opts, format: f });
      let a, b; try { b = await run(solo); } catch (e) { await assert.rejects(run(format)); continue; }
      a = await run(format);
      assert.deepEqual(plain(a.pairs), plain(b.pairs)); assert.deepEqual(plain(a.second), plain(b.second)); assert.deepEqual(plain(a.substitutes), plain(b.substitutes));
      const lines = f => P.call('canonicalPolicy', all.slice(0, s), all.slice(s), { ...opts, format: f, event: {} }, '1765985580').split('\n'), own = lines(format), at = own.indexOf(format === 'teams' ? 'elimination=teams' : 'entrants=teams');
      assert.match(own[at - 1], format === 'teambo3' ? /^elimination=bo3$/ : format === 'teams' ? /^fcfs=/ : /^secondSet=[01]$/); if (format === 'teams' && (end.three || end.left)) assert.equal(own[at + 1], end.three ? 'final=3' : `left=${end.left}`); own.splice(at, 1); assert.deepEqual(own, lines(solo));
    }
  });

  test('GOLDEN: the fingerprints of these draws never change (if this fails, published posts can no longer be checked)', async () => {
    const P = page(await boot()), all = ['Rocket: Jessie, James', 'Aqua: Archie, Shelly', 'Magma: Maxie, Tabitha'];
    assert.deepEqual(GOLDEN.map(g => g[2].slice(0, 12)), PINNED);
    for (const [format, reset, hash, end] of GOLDEN) assert.equal(await P.call('drawPolicyHash', all.slice(0, 1), all.slice(1), { format, reset, ...end, byeCap: 'half-minus-one', fcfs: 1, version: 2, event: { community: '', tournament: 'Cup', round: '' } }, '1765985580'), hash, `${format} ${reset}`);
  });
});


describe('the matches', () => {
  // Every match between two teams against the same bracket of single players called like the teams, who win when the team does
  const compare = (P, kind, solo, pairs, results, k) => {
    const mine = [...P.call('bracketRounds', pairs, results, kind)].flatMap(r => [...r]), duels = [...new Set(mine.map(m => m.duel))], keyOf = d => { const [r, i] = d.key.split('.').map(Number); return `${(r + 1) / 2}.${(i - 1) / k + 1}`; };
    const short = l => /^~BYE/.test(l) ? l : l.split(': ')[0], singles = pairs.map(([a, b, x, y]) => [short(a), short(b), x, y]), won = {};
    for (const d of duels) if (d.side >= 0 && !d.bye) won[keyOf(d)] = result(d.side);
    const rounds = P.call('bracketRounds', singles, won, solo), theirs = new Map([...rounds].flatMap(r => [...r]).map(m => [m.key, m]));
    assert.equal(duels.length, theirs.size);
    for (const d of duels) {
      const m = theirs.get(keyOf(d)); assert.deepEqual([...d.names], [...m.sides], d.key); assert.equal(d.side, m.side, d.key); assert.deepEqual([...d.ranks], [...m.tags], d.key);
      const boards = mine.filter(b => b.duel === d && b.part === 'M'); assert.equal(boards.length, k); assert.ok(boards.every(b => b.known === m.known && (m.known || b.skip === m.skip) || d.needless && b.result), d.key);
      assert.deepEqual([...d.gone], m.side >= 0 && m.out && !m.bye ? [...d.teams][1 - m.side].split(': ')[1].split(', ') : [], `${d.key} gone`);
      if (m.fate) assert.deepEqual([...d.fate], [...m.fate], d.key);
    }
    if (/left/.test(kind)) { const left = P.call('lastStanding', P.call('bracketRounds', pairs, results, kind)); assert.deepEqual([...left].map(short), [...P.call('lastStanding', rounds)]); return left.length === Number(kind.at(-1)) ? left : null; }
    const champion = P.call('bracketWinner', rounds); assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, results, kind)), champion);
    if (/three/.test(kind)) { const last = P.call('bracketRounds', pairs, results, kind).at(-1)[0]; assert.equal(last.last, rounds.at(-1)[0].last); if (champion) assert.equal(short(last.championId), rounds.at(-1)[0].championId); }
    else if (/third/.test(kind)) assert.equal(P.call('thirdPlace', P.call('bracketRounds', pairs, results, kind)), P.call('thirdPlace', rounds));
    return champion;
  };
  for (const [kind, solo] of KINDS) test(`${kind}: at every step it stands where a bracket of players would`, async () => {
    const P = page(await boot()); let ties = 0, ends = 0, changes = 0;
    for (let i = 0; i < 90; i++) {
      const k = 2 + R(5), n = 2 + R(i % 15 ? 9 : 30), end = /three/.test(kind) ? 3 : /left/.test(kind) ? Number(kind.at(-1)) : 1, pairs = pairsOf(end === 1 && kind.includes('bo3') ? n : Math.max(3, end + 1, n), s => team(s, k), end); let results = {}, champion = null;
      for (let step = 0; step < 400; step++) {
        const all = [...P.call('bracketRounds', pairs, results, kind)].flatMap(r => [...r]), open = all.filter(m => m.known && !m.result && !m.skip); if (!open.length) break;
        for (const m of open.sort(() => rnd() - 0.5).slice(0, 1 + R(open.length))) results[m.key] = result(R(2));
        results = plain(P.call('sameMeetings', pairs, results, kind, [], P.call('meetings', pairs, results, kind, [], {}), {}));
        if (rnd() < 0.15) { const key = pick(Object.keys(results)); results = plain(P.call('changeBracket', pairs, results, key, rnd() < 0.5 ? null : result(R(2)), kind).results); changes++; }   // a correction
        champion = compare(P, kind, solo, pairs, results, k);
      }
      assert.ok(champion); ends++; ties += Object.keys(results).filter(key => Number(key.split('.')[0]) % 2 === 0).length;
      // Everything that is left was played between players who are in it
      const all = [...P.call('bracketRounds', pairs, results, kind)].flatMap(r => [...r]); assert.ok(Object.keys(results).every(key => all.find(m => m.key === key)?.known)); assert.equal(new Set(all.map(m => m.key)).size, all.length);
    }
    assert.ok(ends === 90 && ties > 50 && changes > 50, JSON.stringify({ ends, ties, changes }));
  });

  test('longer sets go to the finals of both brackets, and to the rounds of a Bo3 bracket', async () => {
    const P = page(await boot()), len = (kind, n = 8, end = 1) => { const c = P.call('bracketRounds', pairsOf(n, s => team(s), end), {}, kind); return Object.fromEntries([...c].flatMap(r => [...r]).filter(m => m.part === 'M').map(m => [m.phase, m.duel.late])); };
    const d = len('teams-reset'); assert.deepEqual([d['Grand final'], d['Grand final, second set'], d['Losers final'], d['Winners final'], d['Winners round 1'], d['Losers round 1']], [1, 1, 2, 2, Infinity, Infinity]);
    const t = len('teams-three', 12, 3); assert.deepEqual([t['Three-way final'], t['Round 2'], t['Round 1']], [1, 3, 6]);
    const b = len('teams-bo3-third'); assert.deepEqual([b.Final, b['Final, tiebreakers'], b['Round 2'], b['Round 1'], b['Third-place match']], [1, 1, 2, 4, 2]);
  });
});

describe('on the page', () => {
  const list = teams(6, 2).join('\n');
  for (const format of ['teamdouble', 'teambo3']) test(`${format}: posts, verifier, results, picture and History`, async () => {
    const c = await boot(), d = await H.hostDraw(c, { format, seeded: teams(1).join('\n'), players: teams(6).slice(1).join('\n') });
    const said = format === 'teamdouble' ? 'team double elimination' : 'team Bo3 bracket';
    for (const post of [d.listPost, d.resultsPost]) { assert.ok(post.includes(`**Format:** ${said}`)); assert.match(post, /\*\*Players per team:\*\* 2/); assert.match(post, /wins more matches wins/); }
    const good = await verify([d.listPost, d.resultsPost]); assert.match(good.text, /VERIFIED/); assert.equal(good.v.$('ver-format').value, format);
    for (const bad of [d.resultsPost.replace('T3a vs', 'T3b vs'), d.resultsPost.replace(said, said.replace('team ', ''))]) { if (bad !== d.resultsPost) assert.doesNotMatch((await verify([d.listPost, bad])).text, /^VERIFIED/); }
    assert.doesNotMatch((await verify([d.listPost, d.resultsPost], v => { v.$('ver-kind').value = format === 'teamdouble' ? 'bo3' : 'double'; v.$('ver-kind').dispatchEvent(new v.window.Event('change', { bubbles: true })); })).text, /^VERIFIED/);
    const bb = await boot(), e = await H.hostDraw(bb, { format, players: list, fmt: 'bb' }); assert.match((await verify([e.listPost, e.resultsPost])).text, /VERIFIED/);
    // the results, by the forms
    c.$('tab-play').click(); set(c, 'play-swaps', 'order'); assert.equal(c.$('play-third-field').classList.contains('hidden'), format === 'teamdouble');
    const clickable = () => c.document.querySelectorAll('#play-view [data-match]').length; assert.equal(clickable(), state(c).all.filter(m => m.known).length);
    if (format === 'teambo3') assert.ok([...c.document.querySelectorAll('[data-lineup]')].some(b => /\(set 2\)$/.test(b.textContent)));
    for (let g = 0; g < 200; g++) { const m = state(c).matches.find(m => m.known && !m.result); if (!m) break; c.window.eval('setResult')(m.key, result(R(2))); }
    const end = state(c); assert.equal(end.complete, true); assert.ok(end.winner); assert.equal(end.leavers.length, 0); assert.equal(clickable(), end.all.filter(m => m.known).length);
    const post = await H.copyThrough(c, 'btn-copy-play'); assert.ok(post.includes(`**Winner:** ${end.winner}`)); assert.match(post, format === 'teamdouble' ? /\*\*Losers final\*\*/ : /\*\*Round 1, set 2\*\*/);
    if (format === 'teamdouble') { const w = post.split('**Winners round 1**')[1].split('**Winners round 2**')[0].split('\n').filter(l => /Team \d.*Team \d/.test(l)); assert.ok(w.length && w.every(l => !l.includes('~~')), 'whoever loses in the winners bracket is not out'); assert.ok(post.split('**Losers round 2**')[1].split('**')[0].length >= 0); }
    // History
    assert.ok(c.$('history-list') && stored(c)[0].format === format); const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } });
    later.$('btn-history').click(); assert.match(later.$('history-list').textContent, new RegExp(said)); later.document.querySelector('#history-list [data-action="open"]').click(); await H.waitFor(() => /^Opened/.test(later.$('toast').textContent));
    later.$('tab-play').click(); assert.equal(state(later).winner, end.winner);
  });

  test('announced, and as the stage after groups: what was announced is what is set up', async () => {
    for (const [kind, format, reset] of [['teamdouble', 'teamdouble', true], ['teamdouble1', 'teamdouble', false], ['teambo3', 'teambo3', true]]) {
      const c = await boot(); set(c, 'ann-on', true); set(c, 'ann-kind', 'rr'); set(c, 'ann-team-size', '2'); set(c, 'ann-groups', '2'); set(c, 'ann-next-kind', kind); set(c, 'ann-through', '2');
      const text = c.window.eval('formatText(readForm(), {})'), back = c.window.eval('readFormat')(text); assert.ok(back, text); assert.equal(back.next, kind);
      assert.match(text, /Each match in the bracket: .*wins more matches wins/);
      await H.copyThrough(c, 'btn-copy-announcement'); c.$('btn-tp-use').click(); await settle();
      assert.equal(c.$('opt-format').value, 'teamrr'); set(c, 'gen-players', teams(8).join('\n'));
      c.window.eval(`Date.now = () => ${Number(c.$('gen-timestamp').value) * 1000 + 60e3}`); await H.fetchDrand(c); await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); c.$('tab-play').click();
      for (let g = 0; g < 100; g++) { const m = [...state(c).matches].find(m => m.known && !m.result && !m.off); if (!m) break; const names = [...m.ids].map(String); c.window.eval('setResult')(m.key, result(names[0] < names[1] ? 0 : 1)); }
      assert.equal(c.$('stage-kind').value, kind); assert.equal(c.$('stage-problem').textContent, ''); assert.match(c.$('stage-format').textContent, /that you announced/);
      c.$('btn-stage').click(); await H.waitFor(() => c.$('opt-format').value === format); await settle(); assert.equal(c.$('opt-reset').checked, reset); assert.equal(c.$('opt-kind').value, format.replace('team', '')); assert.equal(c.$('opt-team-size').value, '2'); assert.doesNotMatch(c.$('format-note').textContent, /Different/);
    }
  });

  const playOut = (c, how) => { for (let g = 0; g < 200; g++) { const m = state(c).matches.find(m => m.known && !m.result); if (!m) break; c.window.eval('setResult')(m.key, result(how([...m.ids]))); } }, better = ids => ids[0] < ids[1] ? 0 : 1;   // Team 1 beats Team 2 and so on
  test('a three-way final and stopping early: posts, verifier, results, and on to the next stage', async () => {
    for (const [fields, line] of [[{ 'opt-three': true }, 'The last 3 teams play a round robin'], [{ 'opt-left': '3' }, '3 teams left, who go on to the next stage']]) for (const fmt of ['md', 'bb']) {
      const c = await boot(); set(c, 'opt-kind', 'bracket'); set(c, 'opt-team-size', '2'); for (const [id, v] of Object.entries(fields)) set(c, id, v);
      const d = await H.hostDraw(c, { format: 'teams', players: teams(6).join('\n'), fmt }); for (const p of [d.listPost, d.resultsPost]) assert.ok(p.includes(line), p);
      const good = await verify([d.listPost, d.resultsPost]); assert.match(good.text, /VERIFIED/); assert.equal(good.v.$('ver-three').checked, !!fields['opt-three']); assert.equal(good.v.$('ver-left').value, fields['opt-left'] || '');
      assert.doesNotMatch((await verify([d.listPost, d.resultsPost], v => { set(v, 'ver-three', false); set(v, 'ver-left', ''); })).text, /^VERIFIED/);
      c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/);
      c.$('tab-play').click(); if (fields['opt-three']) set(c, 'play-third', true); else assert.equal(c.$('play-third-field').classList.contains('hidden'), true);
      playOut(c, better); const end = state(c), text = await H.copyThrough(c, 'btn-copy-play'); assert.equal(end.complete, true); assert.equal(c.document.querySelectorAll('#play-view [data-match]').length, end.all.filter(m => m.known).length);
      const id = stored(c)[0].id, later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } }); later.$('btn-history').click(); assert.match(later.$('history-list').textContent, fields['opt-three'] ? /team bracket · three-way final/ : /team bracket · until 3 are left/);
      later.document.querySelector('#history-list [data-action="open"]').click(); await H.waitFor(() => /^Opened/.test(later.$('toast').textContent)); assert.equal(stored(later)[0].id, id); assert.equal(later.$('opt-team-size').value, '2');
      if (fields['opt-three']) { assert.equal(end.winner, 'Team 1'); assert.ok(end.third); assert.match(text, /Set points: Team 1 4/); continue; }
      assert.equal(end.winner, null); assert.ok(end.goOn.length === 3 && end.goOn.includes(team(1))); assert.match(text, /Through:/); assert.equal(c.$('stage').classList.contains('hidden'), false);
      set(c, 'stage-kind', 'teamrr'); set(c, 'stage-mode', 'fixed'); assert.match(c.$('stage-note').textContent, /^3 teams/); assert.equal(c.$('stage-problem').textContent, ''); c.$('btn-stage').click(); await H.waitFor(() => c.$('opt-format').value === 'teamrr'); assert.equal(c.$('opt-kind').value, 'rr'); assert.equal(c.$('gen-seeded').value.split('\n').length, 3); assert.equal(c.$('opt-left').value, '');
    }
  });

  test('teams that were replaced go on to the next stage as they are now', async () => {
    const c = await boot(); set(c, 'opt-kind', 'bracket'); set(c, 'opt-team-size', '2'); set(c, 'opt-left', '2'); await H.hostDraw(c, { format: 'teams', players: teams(4).join('\n') }); c.$('tab-play').click();
    const out = (who, how, name) => { c.$('wd-open').click(); set(c, 'wd-out', who); set(c, 'wd-in', how); c.$('wd-name').value = name; c.$('wd-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true })); assert.equal(c.$('wd-problem').textContent, ''); };
    playOut(c, better); const [a, b] = [...state(c).goOn]; out(a.split(': ')[1].split(', ')[1], 'other', 'Fresh'); out(`team ${b}`, 'other', 'Skull: Guzma, Plumeria');
    set(c, 'stage-kind', 'teams'); set(c, 'stage-mode', 'fixed'); assert.equal(c.$('stage-problem').textContent, ''); c.$('btn-stage').click(); await H.waitFor(() => c.$('gen-seeded').value.includes('Fresh'));
    assert.deepEqual(c.$('gen-seeded').value.split('\n'), [`${a.split(': ')[0]}: ${a.split(': ')[1].split(', ')[0]}, Fresh`, 'Skull: Guzma, Plumeria']);
  });

  test('announced with either of them, and with a three-way final as the next stage', async () => {
    const c = await boot(), P = page(c), base = plain(c.window.eval('readForm()')), read = f => { const text = P.call('formatText', { ...base, teamSize: 2, labels: [], swaps: '', ...f }, {}), back = P.call('readFormat', text); assert.ok(back, text); assert.equal(P.call('formatText', back, {}), text); return { text, back }; };
    for (const three of ['maybe', true]) for (const third of [true, false]) { const { text, back } = read({ format: 'teams', three, third: three === 'maybe' && third, left: 0, next: '' }); assert.equal(back.three, three); assert.match(text, /The last 3 teams/); }
    for (const next of ['', 'teams', 'teamthree', 'teamdouble1', 'teamrr', 'teamswiss']) for (const mode of ['full', 'part', 'fixed']) { const { text, back } = read({ format: 'teams', three: false, third: next === 'teamthree', left: 8, next, mode, ...(/rr|swiss/.test(next) ? { second: { groups: 2, rounds: 3, bestOf: 3, playAll: 0, next: 'teamthree', through: 2, extra: 0, mode, apart: true } } : {}) }); assert.equal(back.left, 8); assert.equal(back.next, next); assert.match(text, /Ends with: 8 teams left/); }
    assert.doesNotMatch(read({ format: 'teams', three: false, third: true, left: 0, next: '' }).text, /Bracket:|Ends with|Final:/);   // an ordinary team bracket is announced as it always was
    // By the form, up to the stage after it
    const d = await boot(); set(d, 'ann-on', true); set(d, 'ann-kind', 'bracket'); set(d, 'ann-team-size', '2'); set(d, 'ann-left', '4'); set(d, 'ann-next-kind', 'teamthree'); set(d, 'ann-mode', 'full');
    await H.copyThrough(d, 'btn-copy-announcement'); d.$('btn-tp-use').click(); await settle(); assert.equal(d.$('opt-format').value, 'teams'); assert.equal(d.$('opt-left').value, '4'); set(d, 'gen-players', teams(7).join('\n'));
    d.window.eval(`Date.now = () => ${Number(d.$('gen-timestamp').value) * 1000 + 60e3}`); await H.fetchDrand(d); await H.copyThrough(d, 'btn-copy-listpost'); await H.generate(d); d.$('tab-play').click(); assert.match(d.$('play-format').textContent, /by the format you announced/);
    playOut(d, () => R(2)); assert.equal(d.$('stage-kind').value, 'teamthree'); assert.match(d.$('stage-format').textContent, /that you announced/); d.$('btn-stage').click(); await H.waitFor(() => d.$('opt-three').checked); assert.equal(d.$('opt-format').value, 'teams'); assert.equal(d.$('opt-left').value, ''); assert.doesNotMatch(d.$('format-note').textContent, /Different/);
  });

  test('every announcement with them can be read back from its text', async () => {
    const c = await boot(), P = page(c), base = plain(c.window.eval('readForm()'));
    for (const f of ['teamdouble', 'teambo3']) for (const reset of [true, false]) for (const third of [true, false]) for (const size of [2, 3, 12]) {
      const form = { ...base, format: f, reset: f === 'teambo3' || reset, third: f === 'teambo3' && third, teamSize: size, next: '', labels: ['RBY', 'GSC'], swaps: 'subs', byeCap: '0.25' }, text = P.call('formatText', form, {}), back = P.call('readFormat', text);
      assert.ok(back, text); assert.equal(back.format, f); assert.equal(back.teamSize, size); assert.equal(back.third, form.third); assert.equal(back.reset, form.reset); assert.equal(P.call('formatText', back, {}), text);
    }
  });
});
