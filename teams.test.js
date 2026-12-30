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
const team = (i, k = 2) => `Team ${i}: ${Array.from({ length: k }, (_, j) => `T${i}${'abcdefghi'[j]}`).join(', ')}`, teams = (n, k = 2) => Array.from({ length: n }, (_, i) => team(i + 1, k));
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

  test('played to the end it follows the guide: 1200 random tournaments, teams of 2 to 9, with byes, in any order of play', async () => {
    const P = page(await boot()); let level = 0;
    for (let i = 0; i < 1200; i++) {
      const n = 2 + R(i % 30 ? 12 : 40), k = 2 + R(8), pairs = pairsOf(n, k), beats = (a, b) => parseInt(sha(`${i} ${[a, b].sort()}`)[0], 16) % 2 ? [a, b].sort()[0] : [a, b].sort()[1], want = fromGuide(pairs.flatMap(p => p.slice(0, 2)), beats);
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
    assert.match(problem('Ann\nBob'), /"Ann" has no players\. Write every team on one line/); assert.match(problem('A: a, b\nB: c'), /same number of players\. A has 2, and B has 1/); assert.match(problem('A: a\nB: b'), /2 to 9 players\. A has 1/);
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
    assert.equal(await P.call('drawPolicyHash', s, u, opts, H.TS), sha(text)); assert.equal(await P.call('drawPolicyHash', s, u, { ...opts, rulesHash: 'x', apart: 'AAA' }, H.TS), sha(`${text}\nrules=x`));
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
    const { c } = await play(), first = [...state(c).matches]; assert.equal(first.filter(m => m.known).length, 6, 'three matches between teams, and a bye'); assert.match(first[0].title, /^Quarterfinals: \w+ vs \w+$/);
    const [a, b] = first.filter(m => m.known); set(c, a.key, result(0, { at: 5 })); assert.match(post(c), /1-0 .*\(not decided yet\)/); set(c, b.key, result(1, { at: 6 }));
    const t = [...state(c).matches].find(m => m.part === 'T'); assert.deepEqual([...t.ids], [a.ids[0], b.ids[1]]); set(c, t.key, result(1)); assert.match(post(c), /1-2 \*\*\w+\*\* \[\d\]\n/); assert.match(post(c), /Winners against each other:/);
    assert.deepEqual([...c.document.querySelectorAll('#deadline-list label')].slice(0, 3).map(l => l.firstChild.textContent), ['Quarterfinals', 'Quarterfinals, tiebreakers', 'Semifinals']);
    finish(c); const s = state(c); assert.equal(s.complete, true); assert.ok(/^(Rocket|Aqua|Magma|Galactic|Plasma|Flare|Skull)$/.test(s.winner)); assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner}`); assert.match(post(c), /\*\*Final\*\*/); assert.doesNotMatch(post(c), /to be played|not decided/);
    const texts = [...c.document.querySelectorAll('#play-bracket svg text')].map(x => x.firstChild?.textContent); assert.equal(texts.at(-1), s.winner); assert.ok(texts.includes('Rocket') && texts.includes('Jessie') && !texts.some(x => /: /.test(x)));
    set(c, a.key, result(1)); assert.match(H.toastText(c), /later result/);
  });

  test('one player can be replaced, or a whole team, also by the next substitute team, and it is undone in one step', async () => {
    const { c } = await play({ seeded: '', players: teams(9).join('\n'), cap: '0' });   // eight places, so the ninth team is a substitute
    const line = state(c).matches[0].duel.teams[0], name = line.split(': ')[0], [p1, p2] = players(line), other = state(c).matches[0].duel.names[1];
    c.$('wd-open').click(); assert.ok([...c.$('wd-out').options].some(o => o.textContent === `${p1}, ${name}`)); assert.ok([...c.$('wd-out').options].some(o => o.textContent === `${name}, the whole team`)); assert.equal([...c.$('wd-in').options].some(o => o.value === 'sub 1'), false, 'a team does not come in for one player');
    set(c, state(c).matches[0].key, result(0)); assert.equal(await log(c, `${p2},`, 'other', 'Zoe'), ''); assert.equal([...state(c).matches[1].sides][0], 'Zoe'); assert.equal(state(c).matches[0].duel.names[0], name);
    assert.match(await log(c, `${name}, the whole`, 'other', 'Solo: One'), /needs the same|2 to 9|needs 2 players/); assert.match(await log(c, `${name}, the whole`, 'other', `X: ${players(state(c).matches[0].duel.teams[1])[0]}, y`), /already in the draw/);
    assert.equal(await log(c, `${name}, the whole`, 'sub 1'), ''); let m = [...state(c).matches]; assert.equal(m[0].duel.names[0], 'Team 9'); assert.deepEqual([m[0].sides[0], m[1].sides[0]], [p1, 'T9b'], 'what was played keeps the old name');
    assert.match(c.$('wd-log').textContent, new RegExp(`${name} dropped out, Team 9 came in`)); assert.equal(stored(c)[0].log.length, 4); assert.match(post(c), /Team 9 came in/);
    c.$('wd-undo').click(); c.$('wd-undo').click(); assert.equal(stored(c)[0].log.length, 1); assert.equal(state(c).matches[0].duel.names[0], name);
    assert.equal(await log(c, `${other}, the whole`, 'none'), ''); m = [...state(c).all]; assert.equal(m[0].duel.side, 0, 'the other team goes through'); finish(c); assert.equal(state(c).complete, true); assert.notEqual(state(c).winner, other);
    assert.match((await H.runVerify((c.$('btn-send-to-verify').click(), c))).banner, /VERIFIED/, 'the draw is as it was');
  });

  test('a format announcement: the size of the teams is part of it, and another size is pointed out', async () => {
    const P = page(await boot()), base = { format: 'teams', teamSize: 3, next: '', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 0, groupMax: 20, rounds: 0, bestOf: 3, playAll: 0, ranking: P.get('DEFAULT_RANKING'), diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: [] };
    for (let k = 2; k <= 9; k++) { const t = P.call('formatText', { ...base, teamSize: k }, { community: 'PP' }); assert.equal(P.call('readFormat', t).teamSize, k); assert.equal(/If it is level, the winners from both teams play each other/.test(t), k % 2 === 0); }
    const f = P.call('readFormat', P.call('formatText', base, {})); assert.match(P.call('drawChanges', f, { format: 'teams', teamSize: 2, pad: true, byeCap: '0', fcfs: 1 }).join(), /Players per team: 2 \(announced: 3\)/); assert.deepEqual(plain(P.call('drawChanges', f, { format: 'teams', teamSize: 3, pad: true, byeCap: '0', fcfs: 1 })), []);
    const c = await boot(), change = (id, v) => { const el = c.$(id); if (el.type === 'checkbox') el.checked = v; else el.value = String(v); el.dispatchEvent(new c.window.Event(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', { bubbles: true })); };
    c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); change('ann-on', true); change('ann-tournament', 'Cup'); change('ann-format', 'teams'); change('ann-team-size', 2); assert.equal(visible(c, 'ann-team-size-field'), true);
    c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const announced = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); c.$('btn-tp-use').click(); await settle(); assert.equal(c.$('opt-format').value, 'teams');
    change('gen-players', teams(4, 3).join('\n')); await settle(); assert.match(c.$('format-note').textContent, /Players per team: 3 \(announced: 2\)/); change('gen-players', teams(4).join('\n')); await settle(); assert.match(c.$('format-note').textContent, /This is the format you announced/);
    c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 + 60e3}`); await H.fetchDrand(c); const l = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); assert.match(await verify([announced, l, await H.copyThrough(c, 'btn-copy-results')]), /VERIFIED/);
  });
});
