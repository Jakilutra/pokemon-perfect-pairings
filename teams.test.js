'use strict';
// Team bracket: every entrant is a team, its players meet those of the other team, and a level score is decided between the winners.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]');
const sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const rnd = mulberry32(922), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const result = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : 0, b: win === 1 ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more });
const team = (i, k = 2) => `Team ${i}: ${Array.from({ length: k }, (_, j) => `T${i}${'abcdefghijkl'[j]}`).join(', ')}`, teams = (n, k = 2) => Array.from({ length: n }, (_, i) => team(i + 1, k));
const players = l => l.split(': ')[1].split(', '), isBye = l => /^~BYE/.test(l);
const slots = B => { let o = [1, 2]; while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); return o; };
const pairsOf = (n, k) => { const B = 2 ** Math.max(1, Math.ceil(Math.log2(n))), o = slots(B), name = s => s <= n ? team(s, k) : `~BYE ${B - s + 1}`; return Array.from({ length: B / 2 }, (_, i) => [name(o[2 * i]), name(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };
const all = (P, pairs, results, log = []) => [...P.call('bracketRounds', pairs, results, 'teams', log)].flatMap(r => [...r]);
const visible = (c, id) => !c.$(id).classList.contains('hidden');
const settle = () => H.sleep(40);
const verify = async (posts, change) => { const v = await H.verifierFrom(posts, change), r = await H.runVerify(v); return r.banner || r.toast; };
const draw = { format: 'teams', seeded: 'Rocket: Jessie, James\nAqua: Archie, Shelly', players: 'Magma: Maxie, Tabitha\nGalactic: Cyrus, Mars\nPlasma: N, Ghetsis\nFlare: Lysandre, Malva\nSkull: Guzma, Plumeria' };

// The part on team brackets in step 9 of the guide, written from its words
function fromGuide(entrants, beats) {
  const met = [];
  for (let left = entrants, round = 1; ; round++) {
    const next = [];
    for (let i = 0; i < left.length; i += 2) {
      const [a, b] = [left[i], left[i + 1]]; if (isBye(b)) { next.push(a); continue; }
      let [x, y] = [players(a), players(b)], through = null;
      while (!through) {
        const wins = x.map((p, n) => { met.push(`${p} ${y[n]}`); return beats(p, y[n]) === p; }), won = wins.filter(Boolean).length;
        if (won * 2 !== x.length) through = won * 2 > x.length ? a : b; else [x, y] = [x.filter((_, n) => wins[n]), y.filter((_, n) => !wins[n])];
      }
      next.push(through);
    }
    if (next.length === 1) return { met: met.sort(), champion: next[0].split(': ')[0] };
    left = next;
  }
}

describe('teams and their matches', () => {
  test('two players: two wins go through, and at 1-1 the winner of one team meets the winner of the other', async () => {
    const P = page(await boot()), pairs = [['Rocket: Jessie, James', 'Aqua: Archie, Shelly', 1, 2]], at = r => all(P, pairs, r);
    assert.deepEqual(at({}).filter(m => m.known).map(m => [...m.ids]), [['Jessie', 'Archie'], ['James', 'Shelly']]);
    let r = { '1.1': result(0), '1.2': result(0) }; assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, r, 'teams')), 'Rocket'); assert.equal(at(r).filter(m => m.known && !m.skip).length, 2);
    r = { '1.1': result(0), '1.2': result(1) }; assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, r, 'teams')), null);
    assert.deepEqual(at(r).filter(m => m.part === 'T' && m.known).map(m => [...m.ids]), [['Jessie', 'Shelly']]);
    r['2.1'] = result(1); assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, r, 'teams')), 'Aqua'); assert.deepEqual([...at(r)[0].duel.score], [1, 2]);
  });

  test('three players need no tiebreaker, and what is left after two wins is optional. Four that are level twice go on until it is decided', async () => {
    const P = page(await boot()), winner = (pairs, r) => P.call('bracketWinner', P.call('bracketRounds', pairs, r, 'teams'));
    const three = pairsOf(2, 3); assert.equal(all(P, three, {}).some(m => m.part === 'T'), false);
    let r = { '1.1': result(0), '1.3': result(0) }; assert.equal(winner(three, r), 'Team 1'); assert.equal(all(P, three, r).find(m => m.key === '1.2').skip, true);
    r['1.2'] = result(1); assert.equal(winner(three, r), 'Team 1'); assert.deepEqual([...all(P, three, r)[0].duel.score], [2, 1]);
    const four = pairsOf(2, 4), known = r => all(P, four, r).filter(m => m.part === 'T' && m.known).map(m => [m.key, ...m.ids]);
    r = { '1.1': result(0), '1.2': result(1), '1.3': result(1), '1.4': result(0) }; assert.deepEqual(known(r), [['2.1', 'T1a', 'T2b'], ['2.2', 'T1d', 'T2c']]);
    Object.assign(r, { '2.1': result(1), '2.2': result(0) }); assert.deepEqual(known(r).at(-1), ['2.3', 'T1d', 'T2b']); assert.equal(winner(four, r), null);
    r['2.3'] = result(0); assert.equal(winner(four, r), 'Team 1');
  });

  test('played to the end it follows the guide: 1200 random tournaments, teams of 2 to 12, with byes, in any order of play', async () => {
    const P = page(await boot()); let level = 0;
    for (let i = 0; i < 1200; i++) {
      const n = 2 + R(i % 30 ? 12 : 40), k = 2 + R(11), pairs = pairsOf(n, k), beats = (a, b) => parseInt(sha(`${i} ${[a, b].sort()}`)[0], 16) % 2 ? [a, b].sort()[0] : [a, b].sort()[1], want = fromGuide(pairs.flatMap(p => p.slice(0, 2)), beats);
      let results = {};
      for (;;) {
        const open = all(P, pairs, results).filter(m => m.known && !m.result); if (!open.length) break;   // also what is not needed any more, so that everything is compared
        for (const m of open.sort(() => rnd() - 0.5).slice(0, 1 + R(open.length))) results[m.key] = result([...m.ids].indexOf(beats(...m.ids)));
      }
      const got = all(P, pairs, results).filter(m => m.known); level += got.filter(m => m.part === 'T').length;
      assert.deepEqual(got.map(m => [...m.ids].join(' ')).sort(), want.met); assert.equal(P.call('bracketWinner', P.call('bracketRounds', pairs, results, 'teams')), want.champion);
    }
    assert.ok(level > 1000);
  });

  test('corrections, withdrawals and substitutes: 4000 random steps never leave a result with other players', async () => {
    const P = page(await boot());
    for (let i = 0; i < 100; i++) {
      const pairs = pairsOf(2 + R(9), 2 + R(5)); let results = {}, log = [];
      for (let s = 0; s < 40; s++) {
        const known = all(P, pairs, results, log).filter(m => m.known), before = new Map(known.map(m => [m.key, [...m.ids].join()])), m = pick(known), empty = known.find(x => !x.result) || m, target = rnd() < 0.7 ? empty : m;
        if (rnd() < 0.88 || log.length > 4) results = plain(P.call('changeBracket', pairs, results, target.key, rnd() < 0.12 ? null : result(R(2)), 'teams', log)).results;
        else { const id = pick([...m.ids]), next = [...log, { at: 100 + s, id, out: id, in: rnd() < 0.5 ? `S${s}` : '', kept: known.filter(x => [...x.ids].includes(id) && x.result && !x.walkover).map(x => x.key), void: false, late: false, note: '' }]; results = plain(P.call('unaffectedResults', pairs, results, 'teams', log, next)); log = next; }
        const now = all(P, pairs, results, log).filter(x => x.known);
        for (const k of Object.keys(results)) assert.ok(now.some(x => x.key === k), 'no result without its match');
        for (const x of now) if (results[x.key] && x.key !== target.key) assert.equal([...x.ids].join(), before.get(x.key));
      }
    }
  });
});

describe('writing teams', () => {
  test('teams can be pasted with their players under them, and plain lists are left alone', async () => {
    const P = page(await boot()), tidy = t => P.call('tidyTeams', t), want = 'Team Rocket: Jessie, James\nTeam Aqua: Archie, Shelly';
    for (const t of [want, 'Team Rocket\n- Jessie\n- James\nTeam Aqua\n- Archie\n- Shelly', 'Team Rocket:\nJessie\nJames\nTeam Aqua:\nArchie\nShelly', 'Team Rocket\nJessie\nJames\n\nTeam Aqua\nArchie\nShelly', 'Team Rocket\n  Jessie\n  James\nTeam Aqua\n  Archie\n  Shelly', 'Team Rocket:Jessie,James\n\nTeam Aqua:  Archie ,Shelly',
      'Team Rocket: Jessie, James\n\nTeam Aqua\n* Archie\n* Shelly', '\nTeam Rocket:\n- Jessie\n- James\n\nTeam Aqua:\n- Archie\n- Shelly\n']) assert.equal(tidy(t), want, t);
    assert.equal(tidy('Ann\nBob\nCy'), 'Ann\nBob\nCy'); assert.equal(tidy(''), ''); assert.equal(tidy(want), want);
    const c = await boot(), type = (id, v, e) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event(e, { bubbles: true })); };
    type('gen-players', 'Team Rocket\n- Jessie\n- James', 'change'); assert.match(c.$('gen-players').value, /^Team Rocket\n/, 'only for a team bracket');
    type('opt-format', 'teams', 'change'); assert.equal(c.$('gen-players').value, 'Team Rocket: Jessie, James');
  });

  test('what is wrong with a list of teams is said in words', async () => {
    const c = await boot(), problem = (players, seeded = '') => { H.fillGenerate(c, { format: 'teams', seeded, players }); return page(c).call('inputError', 'gen', true); };
    assert.match(problem('Ann\nBob'), /"Ann" has no players\. Write every team on one line/); assert.match(problem('A: a, b\nB: c'), /same number of players\. A has 2, and B has 1/); assert.match(problem('A: a\nB: b'), /2 to 12 players\. A has 1/);
    assert.equal(problem('X: a, b\nY: c, X'), '', 'a player can be called like a team'); assert.match(problem('A: a, b\nB: c, B2', 'C: a, d'), /a is in the list twice/); assert.match(problem('A: a, b\na: c, d'), /in the list twice/); assert.match(problem('A: a, b'), /at least 2 teams/);
    assert.match(problem('A: a, ~BYE 1\nB: c, d'), /reserved for byes/); assert.match(problem('A: a, @everyone\nB: c, d'), /notify/); assert.equal(problem('A: a, b\nB: c, d'), '');
    assert.deepEqual(['opt-teams-note', 'opt-bo3-note', 'opt-pad-field', 'opt-bye-cap-field'].map(id => visible(c, id)), [true, false, false, true]);
    c.$('gen-seeded').value = c.$('gen-players').value = ''; c.$('btn-load-sample').click(); assert.match(c.$('gen-players').value, /^Team Beta: /); assert.equal(page(c).call('teamsProblem', [c.$('gen-seeded').value, ...c.$('gen-players').value.split('\n')]), '');
  });
});

describe('drawing, posting and checking a team bracket', () => {
  test('GOLDEN: teams are drawn like players with the whole line as their name, and the draw policy never changes', async () => {
    const P = page(await boot()), list = teams(11, 3), [s, u] = [list.slice(0, 3), list.slice(3)], opts = { version: 2, format: 'teams', fcfs: 1, event: {} };
    const d = await P.plain('computeDeterministicPairings', SEED, s, u, opts), b = await P.plain('computeDeterministicPairings', SEED, s, u, { version: 2, fcfs: 1 }); assert.deepEqual(d.pairs, b.pairs);
    const [x, y, i, j] = d.pairs.find(p => !isBye(p[1])), at = d.matches.indexOf(`[${i}] ${x.split(': ')[0]} vs ${y.split(': ')[0]} [${j}]`); assert.ok(at >= 0); assert.deepEqual(d.matches.slice(at + 1, at + 4), players(x).map((p, n) => `${p} vs ${players(y)[n]}`));
    assert.equal(d.matches.length, 8 + 3 * d.pairs.filter(p => !isBye(p[1])).length);
    const text = `version 2\ncommunity \ntournament \nround \nts ${H.TS}\nseeded 3\n${s.join('\n')}\nunseeded 8\n${u.join('\n')}\npad=1\nbyeCap=half-minus-one\nfcfs=1\nelimination=teams`;
    assert.equal(await P.call('drawPolicyHash', s, u, opts, H.TS), sha(text)); assert.equal(await P.call('drawPolicyHash', s, u, { ...opts, rulesHash: 'x' }, H.TS), sha(`${text}\nrules=x`));
    assert.equal(await P.call('drawPolicyHash', s, u, { ...opts, apart: 'ABCABCABCAB' }, H.TS), sha(text.replace('elimination', 'apart=ABCABCABCAB\nelimination')), 'teams from the same group can be kept apart');
    assert.ok(P.get('document').getElementById('hash-guide-text').textContent.includes('elimination=teams'));
  });

  for (const fmt of ['md', 'bb']) test(`posts verify, also by link, from History and after the Name Converter (${fmt})`, async () => {
    const c = await boot(), d = await H.hostDraw(c, { ...draw, fmt });
    assert.match(d.listPost, /Seeded teams \(in seed order\)[\s\S]*Rocket: Jessie, James[\s\S]*Unseeded teams[\s\S]*Skull: Guzma, Plumeria/); for (const p of [d.listPost, d.resultsPost]) { assert.match(p, /Format:(?:\*\*|\[\/B\]) team bracket/); assert.match(p, /Players per team:(?:\*\*|\[\/B\]) 2/); }
    for (const posts of [[d.listPost, d.resultsPost], [d.resultsPost, d.listPost]]) assert.match(await verify(posts), /VERIFIED/);
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(link)); assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/);
    link.$('ver-paste').value = d.listPost; link.$('btn-fill-post').click(); assert.match((await H.runVerify(link)).banner, /VERIFIED/);
    c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    const later = await boot({ storage: { 'pp-history': JSON.stringify(stored(c)) } }); await later.window.eval('openSavedDraw')(stored(c)[0].id); await H.waitFor(() => later.$('plain-text-output').value);
    assert.equal(later.$('policy-fingerprint').textContent, stored(c)[0].id); assert.equal(later.$('plain-text-output').value, c.$('plain-text-output').value); assert.match(later.$('history-list').textContent, /7 teams · team bracket/);
    const from = `${draw.seeded}\n${draw.players}`.split('\n').flatMap(players), to = from.map(n => `${n}Forum`), convert = page(c).get('convertPost'), bare = p => p.split(/\n+(?:\*\*|\[B\])?Name conversions/)[0];
    const there = [d.listPost, d.resultsPost].map(p => bare(convert(p, from, to).text)); assert.match(there[0], /Rocket: JessieForum, JamesForum/); assert.match(there[1], /ArchieForum/); assert.match(await verify(there.map(p => bare(convert(p, to, from).text))), /VERIFIED/);
  });

  test('changed players, teams, or another format never get a green pass', async () => {
    const d = await H.hostDraw(await boot(), draw), q = d.resultsPost.split('\n'), own = q.filter(l => /^> [A-Z]\w* vs /.test(l)); assert.equal(own.length, 6);
    const [a, b] = own, swap = q.map(l => l === a ? b : l === b ? a : l).join('\n'), cross = q.map(l => l === a ? a.replace(/vs \w+/, b.match(/vs \w+/)[0]) : l).join('\n');
    for (const post of [swap, cross, q.filter(l => l !== a).join('\n'), q.filter(l => !own.includes(l)).join('\n')]) { assert.notEqual(post, d.resultsPost); assert.doesNotMatch(await verify([d.listPost, post]), /VERIFIED/); }
    for (const [x, y] of [['Jessie, James', 'James, Jessie'], ['Rocket: Jessie', 'Rockets: Jessie'], ['**Format:** team bracket', ''], ['**Format:** team bracket', '**Format:** Bo3 bracket']]) { assert.ok(d.listPost.includes(x)); assert.doesNotMatch(await verify([d.listPost.replace(x, y), d.resultsPost]), /VERIFIED/, x); }
    assert.doesNotMatch(await verify([d.listPost, d.resultsPost], v => { v.$('ver-format').value = 'bracket'; }), /VERIFIED/);
  });

  test('awkward names, "@", substitutes who are whole teams, and a long list in Discord parts', async () => {
    for (const list of ['A vs B: x vs y, [1] z\nSet 1: **b**, ~q~\nTeam: 1. c, - d', 'Round 1: a, b\nGroup A: c, d\nBye: e, f\nFormat: g, h', 'S: T: a, b\nU: c, d']) for (const fmt of ['md', 'bb']) { const d = await H.hostDraw(await boot(), { ...draw, seeded: '', players: list, fmt }); assert.match(await verify([d.listPost, d.resultsPost]), /VERIFIED/, `${fmt} ${list}`); }
    const c = await boot(); c.$('opt-at').checked = true; c.$('opt-at').dispatchEvent(new c.window.Event('change')); const at = await H.hostDraw(c, draw); assert.match(at.resultsPost, /@Guzma/); assert.doesNotMatch(at.resultsPost, /@Rocket|@Aqua/); assert.match(await verify([at.listPost, at.resultsPost]), /VERIFIED/);
    const s = await H.hostDraw(await boot(), { ...draw, seeded: '', players: teams(9).join('\n'), cap: '0' }); assert.match(s.resultsPost, /1\\?\. Team 9: T9a, T9b/); assert.match(await verify([s.listPost, s.resultsPost]), /VERIFIED/);
    const big = await boot(), b = await H.hostDraw(big, { ...draw, seeded: '', players: teams(40, 4).join('\n') }), parts = id => [...big.window.eval('postParts')(id)]; assert.ok(parts('res-preview').length > 1); assert.match(await verify([...parts('list-preview'), ...parts('res-preview')]), /VERIFIED/); assert.ok(b);
  });
});

describe('playing a team bracket on the page', () => {
  const play = async (extra = {}) => { const c = await boot(), d = await H.hostDraw(c, { ...draw, ...extra }); c.$('btn-to-play').click(); return { c, d }; };
  const state = c => c.window.eval('playState()'), set = (c, key, r) => c.window.eval('setResult')(key, r), post = c => c.window.eval(`renderDoc(playDoc(playState()), 'md')`).replace(/\\(?=[[\]])/g, '');
  const finish = (c, wins = () => R(2)) => { for (let i = 0; i < 500; i++) { const m = [...state(c).matches].find(x => x.known && !x.result); if (!m) return; set(c, m.key, { ...result(wins(m)), at: 1000 + i }); } };
  const log = async (c, out, choice, name = '') => { c.$('wd-open').click(); c.$('wd-out').value = [...c.$('wd-out').options].find(o => o.textContent.startsWith(out)).value; c.$('wd-out').dispatchEvent(new c.window.Event('change')); c.$('wd-in').value = choice; c.$('wd-in').dispatchEvent(new c.window.Event('change')); c.$('wd-name').value = name; c.$('wd-form').dispatchEvent(new c.window.Event('submit', { cancelable: true, bubbles: true })); await settle(); return c.$('wd-problem').textContent; };

  test('from the first match to the winner: scores of the teams, the winners\' matches, deadlines and the post', async () => {
    const { c } = await play(), first = [...state(c).matches]; assert.equal(first.filter(m => m.known).length, 6, 'three matches between teams, and a bye'); assert.match(first[0].title, /^Round 1: \w+ vs \w+$/);
    const [a, b] = first.filter(m => m.known); set(c, a.key, result(0, { at: 5 })); assert.match(post(c), /1-0 .*\(not decided yet\)/); set(c, b.key, result(1, { at: 6 }));
    const t = [...state(c).matches].find(m => m.part === 'T'); assert.deepEqual([...t.ids], [a.ids[0], b.ids[1]]); set(c, t.key, result(1)); assert.match(post(c), /1-2 \*\*\w+\*\* \[\d\]\n/); assert.match(post(c), /Winners against each other:/);
    assert.deepEqual([...c.document.querySelectorAll('#deadline-list > div > p')].slice(0, 3).map(l => l.firstChild.textContent), ['Round 1', 'Round 1, tiebreakers', 'Round 2']);
    finish(c); const s = state(c); assert.equal(s.complete, true); assert.ok(/^(Rocket|Aqua|Magma|Galactic|Plasma|Flare|Skull)$/.test(s.winner)); assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner}`); assert.match(post(c), /\*\*Final\*\*/); assert.doesNotMatch(post(c), /to be played|not decided/);
    const texts = [...c.document.querySelectorAll('#play-bracket svg text')].map(x => x.firstChild?.textContent); assert.equal(texts.at(-1), s.winner); assert.ok(texts.includes('Rocket') && texts.includes('Jessie') && !texts.some(x => /: /.test(x)));
    set(c, a.key, result(1)); assert.match(H.toastText(c), /later result/);
  });

  test('one player can be replaced, or a whole team, also by the next substitute team, and it is undone in one step', async () => {
    const { c } = await play({ seeded: '', players: teams(9).join('\n'), cap: '0' });   // eight places, so the ninth team is a substitute
    const line = state(c).matches[0].duel.teams[0], name = line.split(': ')[0], [p1, p2] = players(line), other = state(c).matches[0].duel.names[1];
    c.$('wd-open').click(); assert.ok([...c.$('wd-out').options].some(o => o.textContent === `${p1}, ${name}`)); assert.ok([...c.$('wd-out').options].some(o => o.textContent === `${name}, the whole team`)); assert.equal([...c.$('wd-in').options].some(o => o.value === 'sub 1'), false, 'a team does not come in for one player');
    set(c, state(c).matches[0].key, result(0)); assert.equal(await log(c, `${p2},`, 'other', 'Zoe'), ''); assert.equal([...state(c).matches[1].sides][0], 'Zoe'); assert.equal(state(c).matches[0].duel.names[0], name);
    assert.match(await log(c, `${name}, the whole`, 'other', 'Solo: One'), /needs the same|2 to 12|needs 2 players/); assert.match(await log(c, `${name}, the whole`, 'other', `X: ${players(state(c).matches[0].duel.teams[1])[0]}, y`), /already in the draw/);
    assert.equal(await log(c, `${name}, the whole`, 'sub 1'), ''); let m = [...state(c).matches]; assert.equal(m[0].duel.names[0], 'Team 9'); assert.deepEqual([m[0].sides[0], m[1].sides[0]], [p1, 'T9b'], 'what was played keeps the old name');
    assert.match(c.$('wd-log').textContent, new RegExp(`${name} dropped out, Team 9 came in`)); assert.equal(stored(c)[0].log.length, 4); assert.match(post(c), /Team 9 came in/);
    c.$('wd-undo').click(); c.$('wd-undo').click(); assert.equal(stored(c)[0].log.length, 1); assert.equal(state(c).matches[0].duel.names[0], name);
    assert.equal(await log(c, `${other}, the whole`, 'none'), ''); m = [...state(c).all]; assert.equal(m[0].duel.side, 0, 'the other team goes through'); finish(c); assert.equal(state(c).complete, true); assert.notEqual(state(c).winner, other);
    assert.match((await H.runVerify((c.$('btn-send-to-verify').click(), c))).banner, /VERIFIED/, 'the draw is as it was');
  });

  test('a format announcement: the size of the teams is part of it, and another size is pointed out', async () => {
    const P = page(await boot()), base = { format: 'teams', teamSize: 3, next: '', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 0, groupMax: 20, rounds: 0, bestOf: 3, playAll: 0, ranking: P.get('DEFAULT_RANKING'), diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: [] };
    for (let k = 2; k <= 12; k++) { const t = P.call('formatText', { ...base, teamSize: k }, { community: 'PP' }); assert.equal(P.call('readFormat', t).teamSize, k); assert.equal(/If it is level, the winners from both teams play each other/.test(t), k % 2 === 0); }
    const f = P.call('readFormat', P.call('formatText', base, {})); assert.match(P.call('drawChanges', f, { format: 'teams', teamSize: 2, pad: true, byeCap: '0', fcfs: 1 }).join(), /Players per team: 2 \(announced: 3\)/); assert.deepEqual(plain(P.call('drawChanges', f, { format: 'teams', teamSize: 3, pad: true, byeCap: '0', fcfs: 1 })), []);
    const c = await boot(), change = (id, v) => { const el = c.$(id); if (el.type === 'checkbox') el.checked = v; else el.value = String(v); el.dispatchEvent(new c.window.Event(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', { bubbles: true })); };
    c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); change('ann-on', true); change('ann-tournament', 'Cup'); change('ann-format', 'teams'); change('ann-team-size', 2); assert.equal(visible(c, 'ann-team-size-field'), true);
    c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const announced = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); c.$('btn-tp-use').click(); await settle(); assert.equal(c.$('opt-format').value, 'teams');
    change('gen-players', teams(4, 3).join('\n')); await settle(); assert.match(c.$('format-note').textContent, /Players per team: 3 \(announced: 2\)/); change('gen-players', teams(4).join('\n')); await settle(); assert.match(c.$('format-note').textContent, /This is the format you announced/);
    c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 + 60e3}`); await H.fetchDrand(c); const l = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); assert.match(await verify([announced, l, await H.copyThrough(c, 'btn-copy-results')]), /VERIFIED/);
  });
});

describe('team round robin', () => {
  const league = { format: 'teamrr', groups: 1, players: 'Rocket: Jessie, James\nAqua: Archie, Shelly\nMagma: Maxie, Tabitha\nGalactic: Cyrus, Mars\nPlasma: N, Ghetsis' };
  const play = async (extra = {}) => { const c = await boot(), d = await H.hostDraw(c, { ...league, ...extra }); c.$('btn-to-play').click(); return { c, d }; };
  const state = c => c.window.eval('playState()'), set = (c, key, r) => c.window.eval('setResult')(key, r), post = c => c.window.eval(`renderDoc(playDoc(playState()), 'md')`).replace(/\\(?=[[\]])/g, '');
  const all = (c, win = () => R(2)) => { for (const m of [...state(c).matches]) if (m.known && !m.result) { const w = win(m); set(c, m.key, w === null ? result(null, { a: 1, b: 1 }) : result(w)); } };
  const log = async (c, out, choice, name = '', rest) => { c.$('wd-open').click(); const o = [...c.$('wd-out').options].find(x => x.textContent.startsWith(out)); assert.ok(o, out); c.$('wd-out').value = o.value; c.$('wd-out').dispatchEvent(new c.window.Event('change')); c.$('wd-in').value = choice; c.$('wd-in').dispatchEvent(new c.window.Event('change')); c.$('wd-name').value = name; if (rest) { assert.equal(visible(c, 'wd-rest-field'), true); c.$('wd-rest').value = rest; } c.$('wd-form').dispatchEvent(new c.window.Event('submit', { cancelable: true, bubbles: true })); await settle(); return c.$('wd-problem').textContent; };

  test('GOLDEN: it is the round robin draw with the lines of the teams, every player meets one opponent per match, and the draw policy never changes', async () => {
    const P = page(await boot());
    for (const [n, k, groups] of [[5, 2, 1], [9, 3, 2], [16, 12, 4], [7, 4, 1], [6, 5, 2]]) {
      const list = teams(n, k), opts = { version: 2, format: 'teamrr', groups, groupMax: 20, fcfs: 1, event: {} }, d = await P.plain('computeDeterministicPairings', SEED, list.slice(0, 2), list.slice(2), opts), b = await P.plain('computeDeterministicPairings', SEED, list.slice(0, 2), list.slice(2), { ...opts, format: 'rr' });
      const short = l => l.split(': ')[0], line = new Map(list.map(l => [short(l), l]));
      d.groups.forEach((g, i) => { assert.deepEqual(g.players, b.groups[i].players.map(short)); assert.deepEqual(g.rounds.map(r => r.matches), b.groups[i].rounds.map(r => r.matches.map(m => m.map(short)))); });
      const want = b.lines.flatMap(l => l.pair ? [l.pair.map(short).join(' vs '), ...players(l.pair[0]).map((p, j) => `${p} vs ${players(l.pair[1])[j]}`)] : l.players ? [`${l.head} ${l.players.map(short).join(', ')}`] : [l.head]); assert.deepEqual(d.matches, want); assert.equal(line.size, n);
    }
    const list = teams(4), text = `version 2\ncommunity \ntournament \nround \nts ${H.TS}\nseeded 0\nunseeded 4\n${list.join('\n')}\nformat=round-robin\nentrants=teams\ngroups=1\ngroupMax=20\nfcfs=1`;
    assert.equal(await P.call('drawPolicyHash', [], list, { version: 2, format: 'teamrr', groups: 1, groupMax: 20, fcfs: 1, event: {} }, H.TS), sha(text)); assert.ok(P.get('document').getElementById('hash-guide-text').textContent.includes('  entrants=teams'));
    await assert.rejects(P.call('computeDeterministicPairings', SEED, [], ['A', 'B: c, d'], { version: 2, format: 'teamrr', groups: 1, groupMax: 20, fcfs: 1 }), /has no players/);
  });

  for (const fmt of ['md', 'bb']) test(`posts verify, also by link, from History, in parts and after the Name Converter (${fmt})`, async () => {
    const c = await boot(), d = await H.hostDraw(c, { ...league, fmt });
    for (const p of [d.listPost, d.resultsPost]) { assert.match(p, /Format:(?:\*\*|\[\/B\]) team round robin/); assert.match(p, /Players per team:(?:\*\*|\[\/B\]) 2/); } assert.match(d.resultsPost, /(?:\*\*|\[B\])\w+ vs \w+(?:\*\*|\[\/B\])/, 'the teams stand out');
    for (const posts of [[d.listPost, d.resultsPost], [d.resultsPost, d.listPost]]) assert.match(await verify(posts), /VERIFIED/);
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(link)); assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/); assert.equal(link.$('ver-format').value, 'teamrr');
    c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED|PAIRINGS MATCH/);
    const later = await boot({ storage: { 'pp-history': JSON.stringify(stored(c)) } }); await later.window.eval('openSavedDraw')(stored(c)[0].id); await H.waitFor(() => later.$('plain-text-output').value); assert.equal(later.$('plain-text-output').value, c.$('plain-text-output').value); assert.match(later.$('history-list').textContent, /5 teams · round robin/);
    const from = league.players.split('\n').flatMap(players), to = from.map(n => `${n}Forum`), convert = page(c).get('convertPost'), bare = p => p.split(/\n+(?:\*\*|\[B\])?Name conversions/)[0], there = [d.listPost, d.resultsPost].map(p => bare(convert(p, from, to).text)); assert.match(there[1], /ArchieForum/); assert.match(await verify(there.map(p => bare(convert(p, to, from).text))), /VERIFIED/);
    const big = await boot(), b = await H.hostDraw(big, { ...league, fmt, groups: 4, players: teams(16, 6).join('\n') }), parts = id => [...big.window.eval('postParts')(id)]; assert.ok(b && parts('res-preview').length > 2); assert.match(await verify([...parts('list-preview'), ...parts('res-preview')]), /VERIFIED/);
    for (const list of ['A vs B: x vs y, z\n**C**: **b**, ~q~\nRound 1: a, d', 'Group A: a, b\nBye: c, d\nSits out: e, f', '**C: a, b\nD**: c, d\nE*: e*, *f']) { const o = await H.hostDraw(await boot(), { ...league, players: list, fmt }); assert.match(await verify([o.listPost, o.resultsPost]), /VERIFIED/, list); }
  });

  test('changed matches, players or format never get a green pass', async () => {
    const d = await H.hostDraw(await boot(), league), q = d.resultsPost.split('\n'), own = q.filter(l => /^> [A-Z]\w* vs /.test(l)), bold = q.filter(l => /^> \*\*\w+ vs /.test(l)); assert.deepEqual([own.length, bold.length], [20, 10]);
    const swap = (a, b) => q.map(l => l === a ? b : l === b ? a : l).join('\n');
    for (const p of [swap(own[0], own[1]), swap(own[0], own[5]), swap(bold[0], bold[1]), q.filter(l => l !== own[3]).join('\n'), q.filter(l => l !== bold[3]).join('\n'), q.filter(l => !own.includes(l)).join('\n')]) assert.doesNotMatch(await verify([d.listPost, p]), /VERIFIED/);
    for (const [x, y] of [['Jessie, James', 'James, Jessie'], ['team round robin', 'round robin'], ['team round robin', 'team bracket']]) { assert.ok(d.listPost.includes(x)); assert.doesNotMatch(await verify([d.listPost.replace(x, y), d.resultsPost]), /VERIFIED/, `${x} ${y}`); }
    assert.doesNotMatch(await verify([d.listPost, d.resultsPost], v => { v.$('ver-format').value = 'rr'; }), /VERIFIED/);
  });

  test('the table against a count by hand: 60 random leagues with ties between players, level teams, walkovers and diagonal points', async () => {
    const P = page(await boot());
    for (let i = 0; i < 60; i++) {
      const k = 2 + R(11), n = 3 + R(5), list = teams(n, k), d = await P.call('computeDeterministicPairings', sha(`league ${i}`), [], list, { version: 2, format: 'teamrr', groups: 1, groupMax: 20, fcfs: 1, event: {} }), g = d.groups[0], diagonal = i % 2 === 0, results = {}, hand = Object.fromEntries([...g.players].map(t => [t, { team: 0, player: 0, w: 0, t: 0, l: 0 }]));
      [...P.call('teamMatches', g, {}, [])].forEach(m => {
        const score = [0, 0], given = [0, 0], full = rnd() < 0.85;
        [...m.boards].forEach((b, j) => { if (!full && j === 0) return; const x = rnd(); if (x < 0.15) { results[b.key] = result(null, { a: 1, b: 1 }); if (full) [0, 1].forEach(s => { hand[m.ids[s]].player += 1; }); return; } const w = R(2), award = x > 0.8; results[b.key] = result(w, award ? { a: 0, b: 0, how: 'W' } : {}); score[w]++; if (award) given[w]++; if (full) hand[m.ids[w]].player += award && diagonal ? 1.4 : 2; });
        if (!full) return;
        if (score[0] === score[1]) m.ids.forEach(t => { hand[t].team += 1; hand[t].t++; }); else { const w = score[0] > score[1] ? 0 : 1; hand[m.ids[w]].team += diagonal && score[w] - given[w] <= score[1 - w] ? 1.4 : 2; hand[m.ids[w]].w++; hand[m.ids[1 - w]].l++; }
      });
      const s = P.call('standings', g, results, [], P.get('DEFAULT_RANKING'), [], 3, diagonal, 0), rule = P.get('RANKINGS'); assert.equal(s.total, k * n * (n - 1) / 2);
      for (const row of s.table) { const h = hand[row.id]; assert.ok(Math.abs(rule.setPoints.value(row) - h.team) < 1e-9 && Math.abs(rule.battlePoints.value(row) - h.player) < 1e-9, `${i} ${row.id}: ${rule.setPoints.value(row)} ${h.team}, ${rule.battlePoints.value(row)} ${h.player}`); assert.deepEqual([row.won, row.tied, row.lost], [h.w, h.t, h.l]); }
      const points = [...s.table].map(r => rule.setPoints.value(r)); assert.deepEqual(points, [...points].sort((a, b) => b - a));
    }
  });

  test('from the first result to the winner on the page: scores, rounds, the names of the rules, the post and the picture', async () => {
    const { c } = await play(), first = [...state(c).matches]; assert.equal(first.length, 20); assert.match(first[0].title, /^Group A, round \d: \w+ vs \w+$/); assert.match(c.$('ranking-text').textContent, /Ranked by team points, then player points/); assert.match(c.$('ranking-list').textContent, /2 for a match won by the team/); assert.equal(c.$('group-who').textContent, 'teams');
    set(c, first[0].key, result(0)); assert.match(post(c), /1-0 \w+ \(not finished\)/); set(c, first[1].key, result(1)); assert.match(post(c), /\*\w+\* 1-1 \*\w+\*/); assert.match(post(c), /TP 1, PP 2/);
    all(c, m => Number(m.ids[0] > m.ids[1])); const s = state(c); assert.equal(s.complete, true); assert.equal(s.teams, true); if (s.winner) assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner}`);
    const svg = c.window.eval('playPicture()'), t = [...svg.querySelectorAll('text')].map(x => x.textContent); assert.ok(t.includes('Rocket') && t.includes('TP') && !t.some(x => /Jessie/.test(x))); assert.equal([...c.document.querySelectorAll('#play-view [data-match]')].length, 20);
  });

  test('a player or a whole team is replaced, and a team that leaves loses the rest or is taken out of the table', async () => {
    const { c } = await play({ groupMax: 4 }); const sub = c.window.eval('lastDraw.substitutes')[0]; assert.match(sub, /^Plasma: /);
    const m0 = state(c).matches[0], [a, b] = m0.duel.names, line = m0.duel.teams[0], [p1, p2] = players(line); set(c, m0.key, result(0)); set(c, state(c).matches[1].key, result(0));
    assert.equal(await log(c, `${p2}, ${a}`, 'other', 'Zoe'), ''); assert.ok([...state(c).matches].some(m => m.sides.includes('Zoe'))); assert.equal(state(c).matches[1].sides[0], p2, 'what was played keeps the old name');
    assert.equal(await log(c, `${a}, the whole`, 'sub 1'), ''); const row = [...state(c).groups[0].table].find(r => r.id === a); assert.equal(row.name, 'Plasma'); assert.equal(row.won, 1); assert.equal(state(c).matches[0].duel.names[0], a); assert.ok([...state(c).matches].some(m => m.sides.includes('Ghetsis')));
    c.$('wd-undo').click(); c.$('wd-undo').click(); assert.equal([...state(c).groups[0].table].find(r => r.id === a).name, a); assert.equal(stored(c)[0].log.length, 1);
    // Out, and the other teams win what was left
    assert.equal(await log(c, `${b}, the whole`, 'none', '', 'lose'), ''); let t = [...state(c).groups[0].table]; assert.equal(t.at(-1).id, b); assert.ok(t.at(-1).gone); assert.equal(t.at(-1).lost, 3); assert.match(c.$('wd-log').textContent, new RegExp(`${b} dropped out, nobody came in`));
    c.$('wd-undo').click(); c.$('wd-undo').click(); assert.equal(await log(c, `${b}, the whole`, 'none', '', 'void'), ''); t = [...state(c).groups[0].table]; assert.equal(t.at(-1).played, 0, 'none of its matches count'); assert.equal([...state(c).groups[0].table].find(r => r.id === a).won, 0);
    all(c); assert.equal(state(c).complete, true); c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED/, 'the draw is as it was');
    // One player who leaves only loses their own matches
    const o = await play(); assert.equal(await log(o.c, 'Jessie, Rocket', 'none'), ''); const jessie = [...state(o.c).matches].filter(m => m.ids.includes('Jessie')); assert.equal(jessie.length, 4); assert.ok(jessie.every(m => m.walkover)); assert.equal([...state(o.c).groups[0].table].find(r => r.id === 'Rocket').gone, null);
  });

  test('the best teams go on to a team bracket with the players they have now, and can be kept apart', async () => {
    for (const mode of ['part', 'full', 'fixed']) {
      const { c } = await play({ groups: 2, players: teams(8, 3).join('\n') }); assert.equal(await log(c, 'T1a, Team 1', 'other', 'Newbie'), ''); all(c, m => /^(?:T1|Newbie|T2|T3)/.test(m.sides[0]) ? 0 : /^(?:T1|Newbie|T2|T3)/.test(m.sides[1]) ? 1 : 0);
      for (let b; (b = c.document.querySelector('#play-view [data-order]'));) b.click();
      assert.deepEqual([...c.$('stage-kind').options].map(o => o.value), ['teams', 'teamthree', 'teamdouble', 'teamdouble1', 'teambo3', 'teambo3three', 'teamrr', 'teamswiss', 'teamgauntlet']); const to = (id, v) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('change', { bubbles: true })); }; to('stage-mode', mode); assert.equal(c.$('stage-problem').textContent, ''); assert.equal(visible(c, 'stage-apart-field'), mode !== 'fixed');
      c.$('btn-stage').click(); await H.waitFor(() => c.$('opt-format').value === 'teams' && (mode !== 'fixed' || c.window.eval('lastDraw')?.format === 'teams')); await settle();
      const list = `${c.$('gen-seeded').value}\n${c.$('gen-players').value}`; assert.equal(list.split('\n').filter(Boolean).length, 4); assert.match(list, /Team 1: Newbie, T1b, T1c/);
      if (mode === 'fixed') continue;
      assert.equal(c.window.eval('getOptions()').apart.replace(/[^AB]/g, '').length, mode === 'part' ? 4 : c.window.eval('getOptions()').apart.length);
      c.$('gen-timestamp').value = H.TS; c.$('gen-timestamp').dispatchEvent(new c.window.Event('input')); await settle(); await H.fetchDrand(c); const l = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); assert.match(await verify([l, await H.copyThrough(c, 'btn-copy-results')]), /VERIFIED/, mode); if (mode === 'part') assert.match(l, /Kept apart in round one/);
    }
    const c = await boot(); await H.hostDraw(c, { format: 'rr', groups: 1, players: 'A\nB\nC' }); c.$('btn-to-play').click(); assert.deepEqual([...c.$('stage-kind').options].map(o => o.value), ['bracket', 'three', 'double', 'double1', 'bo3', 'bo3three', 'rr', 'swiss', 'gauntlet']);
  });

  test('a format announcement: every size, the names of the rules, and the bracket after it', async () => {
    const P = page(await boot()), base = { format: 'teamrr', teamSize: 3, next: 'teams', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 2, groupMax: 6, rounds: 0, bestOf: 3, playAll: 0, ranking: P.get('DEFAULT_RANKING'), diagonal: true, through: 2, mode: 'part', apart: true, nextBestOf: 5, other: ['Bring snacks'] };
    for (let k = 2; k <= 12; k++) for (const next of ['', 'teams']) { const t = P.call('formatText', { ...base, teamSize: k, next }, { community: 'PP' }), f = P.call('readFormat', t); assert.deepEqual([f.format, f.teamSize, f.next, f.groups], ['teamrr', k, next, 2]); assert.match(t, /Ranking: team points, then player points/); assert.equal(/Format: team round robin, then team bracket/.test(t), !!next); assert.deepEqual(plain(f.ranking).filter(r => r.on), plain(base.ranking).filter(r => r.on)); }
    const c = await boot(), change = (id, v) => { const el = c.$(id); if (el.type === 'checkbox') el.checked = v; else el.value = String(v); el.dispatchEvent(new c.window.Event(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', { bubbles: true })); };
    c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); change('ann-on', true); change('ann-tournament', 'League'); change('ann-format', 'rr'); change('ann-next-kind', 'double'); change('ann-format', 'teamrr'); assert.deepEqual([...c.$('ann-next-kind').options].map(o => o.value), ['', 'teams', 'teamthree', 'teamdouble', 'teamdouble1', 'teambo3', 'teambo3three', 'teamrr', 'teamswiss', 'teamgauntlet']); assert.equal(c.$('ann-next-kind').value, 'teams'); assert.match(c.$('ann-ranking').textContent, /Team points/); change('ann-team-size', 2);
    c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const announced = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); c.$('btn-tp-use').click(); await settle(); assert.equal(c.$('opt-format').value, 'teamrr');
    change('gen-players', league.players); await settle(); c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 + 60e3}`); await H.fetchDrand(c); const l = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); assert.match(await verify([announced, l, await H.copyThrough(c, 'btn-copy-results')]), /VERIFIED/); c.$('btn-to-play').click(); assert.match(c.$('play-format').textContent, /Played and ranked by the format you announced/);
  });
});
