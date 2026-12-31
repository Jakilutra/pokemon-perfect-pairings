'use strict';
// Double elimination and a Bo3 bracket with teams. They have to be the same as the ones for players, with every match decided by the matches of a team.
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
const slots = B => { let o = [1, 2]; while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); return o; };
const pairsOf = (n, name) => { const B = 2 ** Math.max(1, Math.ceil(Math.log2(n))), o = slots(B), at = s => s <= n ? name(s) : `~BYE ${B - s + 1}`; return Array.from({ length: B / 2 }, (_, i) => [at(o[2 * i]), at(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), state = c => c.window.eval('playState()'), settle = () => H.sleep(40);
const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const verify = async (posts, change) => { const v = await H.verifierFrom(posts, change), r = await H.runVerify(v); return { v, text: r.banner || r.toast }; };
// Written out by hand from steps 5 and 9 of the guide
const GOLDEN = [['teamdouble', true, ['elimination=double', 'secondSet=1', 'entrants=teams']], ['teamdouble', false, ['elimination=double', 'secondSet=0', 'entrants=teams']], ['teambo3', true, ['elimination=bo3', 'entrants=teams']]]
  .map(([format, reset, more]) => [format, reset, sha(['version 2', 'community ', 'tournament Cup', 'round ', 'ts 1765985580', 'seeded 1', 'Rocket: Jessie, James', 'unseeded 2', 'Aqua: Archie, Shelly', 'Magma: Maxie, Tabitha', 'pad=1', 'byeCap=half-minus-one', 'fcfs=1', ...more].join('\n'))]);
const PINNED = ['47b9155700a2', 'efef7a022135', 'b0b0d0233d9c'];
const KINDS = [['teams-double', 'double'], ['teams-reset', 'reset'], ['teams-bo3', 'bo3'], ['teams-bo3-third', 'bo3-third']];

describe('the draw', () => {
  test('it is the draw of players with these names, and the policy has one more line', async () => {
    const P = page(await boot());
    for (let i = 0; i < 60; i++) for (const [format, solo] of [['teamdouble', 'double'], ['teambo3', 'bo3']]) {
      const n = 3 + R(14), all = teams(n, 2 + R(4)).sort(() => rnd() - 0.5), s = R(Math.min(n, 5)), opts = { byeCap: pick(['half-minus-one', '0.25', '0']), fcfs: pick([1, 0.625, 0]), reset: rnd() < 0.5, tags: true, version: 2, ...(rnd() < 0.3 ? { rulesHash: 'ab'.repeat(32), rules: 'x' } : {}) };
      const run = f => P.call('computeDraw', sha(`seed ${i}`), all.slice(0, s), all.slice(s), { ...opts, format: f });
      let a, b; try { b = await run(solo); } catch (e) { await assert.rejects(run(format), /at least 3 teams/); continue; }
      a = await run(format);
      assert.deepEqual(plain(a.pairs), plain(b.pairs)); assert.deepEqual(plain(a.second), plain(b.second)); assert.deepEqual(plain(a.substitutes), plain(b.substitutes));
      const lines = f => P.call('canonicalPolicy', all.slice(0, s), all.slice(s), { ...opts, format: f, event: {} }, '1765985580').split('\n'), own = lines(format), at = own.indexOf('entrants=teams');
      assert.match(own[at - 1], format === 'teambo3' ? /^elimination=bo3$/ : /^secondSet=[01]$/); own.splice(at, 1); assert.deepEqual(own, lines(solo));
    }
  });

  test('GOLDEN: the fingerprints of these draws never change (if this fails, published posts can no longer be checked)', async () => {
    const P = page(await boot()), all = ['Rocket: Jessie, James', 'Aqua: Archie, Shelly', 'Magma: Maxie, Tabitha'];
    assert.deepEqual(GOLDEN.map(g => g[2].slice(0, 12)), PINNED);
    for (const [format, reset, hash] of GOLDEN) assert.equal(await P.call('drawPolicyHash', all.slice(0, 1), all.slice(1), { format, reset, byeCap: 'half-minus-one', fcfs: 1, version: 2, event: { community: '', tournament: 'Cup', round: '' } }, '1765985580'), hash, `${format} ${reset}`);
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
      const boards = mine.filter(b => b.duel === d && b.part === 'M'); assert.equal(boards.length, k); assert.ok(boards.every(b => b.known === m.known && (m.known || b.skip === m.skip)), d.key);
      assert.deepEqual([...d.gone], m.side >= 0 && m.out && !m.bye ? [...d.teams][1 - m.side].split(': ')[1].split(', ') : [], `${d.key} gone`);
      if (m.fate) assert.deepEqual([...d.fate], [...m.fate], d.key);
    }
    const champion = P.call('bracketWinner', rounds); assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, results, kind)), champion);
    if (/third/.test(kind)) assert.equal(P.call('thirdPlace', P.call('bracketRounds', pairs, results, kind)), P.call('thirdPlace', rounds));
    return champion;
  };
  for (const [kind, solo] of KINDS) test(`${kind}: at every step it stands where a bracket of players would`, async () => {
    const P = page(await boot()); let ties = 0, ends = 0, changes = 0;
    for (let i = 0; i < 90; i++) {
      const k = 2 + R(5), n = 2 + R(i % 15 ? 9 : 30), pairs = pairsOf(kind.includes('bo3') ? n : Math.max(3, n), s => team(s, k)); let results = {}, champion = null;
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
    const P = page(await boot()), len = (kind, lengths, n = 8) => { const c = P.call('bracketRounds', pairsOf(n, s => team(s)), {}, kind); return Object.fromEntries([...c].flatMap(r => [...r]).filter(m => m.part === 'M').map(m => [m.phase, m.duel.late])); };
    const d = len('teams-reset'); assert.deepEqual([d['Grand final'], d['Grand final, second set'], d['Losers final'], d['Winners final'], d['Winners round 1'], d['Losers round 1']], [1, 1, 2, 2, Infinity, Infinity]);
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

  test('every announcement with them can be read back from its text', async () => {
    const c = await boot(), P = page(c), base = plain(c.window.eval('readForm()'));
    for (const f of ['teamdouble', 'teambo3']) for (const reset of [true, false]) for (const third of [true, false]) for (const size of [2, 3, 12]) {
      const form = { ...base, format: f, reset: f === 'teambo3' || reset, third: f === 'teambo3' && third, teamSize: size, next: '', labels: ['RBY', 'GSC'], swaps: 'subs', byeCap: '0.25' }, text = P.call('formatText', form, {}), back = P.call('readFormat', text);
      assert.ok(back, text); assert.equal(back.format, f); assert.equal(back.teamSize, size); assert.equal(back.third, form.third); assert.equal(back.reset, form.reset); assert.equal(P.call('formatText', back, {}), text);
    }
  });
});
