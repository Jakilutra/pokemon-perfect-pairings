'use strict';
// What the host adds to the results: a match for third place, what each position in a team plays, and line-ups.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const rnd = mulberry32(3112), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const res = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : win === null ? 1 : 0, b: win === 1 ? 2 : win === null ? 1 : 0, t: 0, how: '', at: 0, note: '', ...more });
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), visible = (c, id) => !c.$(id).classList.contains('hidden'), settle = () => H.sleep(40);
const fire = (c, el, e) => el.dispatchEvent(new c.window.Event(e, { bubbles: true, cancelable: true })), change = (c, id, v) => { const e = c.$(id); if (typeof v === 'boolean') e.checked = v; else { e.value = v; assert.equal(e.value, v, `${id} can be ${v}`); } fire(c, e, 'input'); fire(c, e, 'change'); };
const source = c => c.window.eval(`renderDoc(document.getElementById('play-preview')._blocks, 'md')`), set = (c, key, r) => c.window.eval('setResult')(key, r), state = c => c.window.eval('playState')();
const slots = B => { let o = [1, 2]; while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); return o; };
const pairsOf = n => { const B = 2 ** Math.max(1, Math.ceil(Math.log2(n))), o = slots(B), name = s => s <= n ? `p${s}` : `~BYE ${s - n}`; return Array.from({ length: B / 2 }, (_, i) => [name(o[2 * i]), name(o[2 * i + 1]), o[2 * i], o[2 * i + 1]]); };
const league = { format: 'teamrr', groups: 1, players: 'Rocket: Jessie, James, Butch\nAqua: Archie, Shelly, Matt\nMagma: Maxie, Tabitha, Courtney\nPlasma: N, Ghetsis, Colress' };
const cup = { players: 'Ash\nBrock\nMisty\nGary\nErika\nKoga\nSabrina\nBlaine' };

describe('the match for third place', () => {
  test('brackets of 2 to 40 players: the losers of the semifinals meet, and everything else is as it was', async () => {
    const P = page(await boot());
    for (let n = 2; n <= 40; n++) {
      const pairs = pairsOf(n), k = Math.log2(pairs.length * 2), results = {}; let rounds;
      for (;;) { rounds = [...P.call('bracketRounds', pairs, results, 'third')].map(r => [...r]); const open = rounds.flat().filter(m => m.known && !m.result); if (!open.length) break; results[pick(open).key] = res(R(2)); }
      const usual = [...P.call('bracketRounds', pairs, results, true)].map(r => [...r]), strip = r => r.map(m => [m.key, [...m.ids], m.side, m.winner]);
      assert.deepEqual(rounds.slice(0, k).map(strip), usual.map(strip)); assert.equal(P.call('bracketWinner', rounds), P.call('bracketWinner', usual)); assert.equal(rounds.length, k + (k > 1 ? 1 : 0));
      if (k < 2) { assert.equal(P.call('thirdPlace', rounds), null); continue; }
      const third = rounds[k][0], losers = usual[k - 2].map(m => m.ids[1 - m.side]); assert.deepEqual([...third.ids], losers); assert.equal(third.title, 'Third-place match'); assert.equal(third.key, `${k + 1}.1`);
      assert.equal(third.bye, losers.some(x => /^~BYE/.test(x))); assert.equal(P.call('thirdPlace', rounds), third.winner); assert.ok(third.winner && !/BYE/.test(third.winner)); assert.deepEqual(rounds[k - 2].filter(m => !m.bye).map(m => m.out), rounds[k - 2].filter(m => !m.bye).map(() => false), 'they are not out yet');
    }
  });

  test('on the page: switched on, played, in the post and the picture, and only switched off once its result is gone', async () => {
    const c = await boot(); await H.hostDraw(c, cup); const id = stored(c)[0].id; c.$('tab-play').click(); assert.equal(visible(c, 'play-third-field'), true); assert.equal(state(c).total, 7); change(c, 'play-third', true); assert.equal(state(c).total, 8); assert.equal(stored(c)[0].id, id, 'the draw is the same');
    for (const k of ['1.1', '1.2', '1.3', '1.4', '2.1', '2.2']) set(c, k, res(0)); const third = state(c).matches.find(m => m.key === '4.1'), names = [...third.sides]; assert.equal(names.length, 2);
    assert.ok([...state(c).leavers].includes(names[0]), 'whoever lost a semifinal can still drop out'); set(c, '3.1', res(0)); assert.ok(state(c).winner); assert.equal(state(c).complete, false); assert.match(source(c), /^## Results so far/); assert.deepEqual([...state(c).leavers].sort(), [...names].sort());
    set(c, '4.1', res(1)); assert.match(source(c), new RegExp(`^## Final results[\\s\\S]*\\*\\*Third place:\\*\\* ${names[1]}[\\s\\S]*\\*\\*Third-place match\\*\\*\\n\\n- \\\\\\[4\\\\\\] ~~${names[0]}~~ 0-2 \\*\\*${names[1]}`)); assert.equal(state(c).leavers.length, 0);
    assert.ok([...c.document.querySelectorAll('#play-view svg text')].some(t => t.textContent === 'Third place')); assert.ok(c.document.querySelector('#play-view [data-match="4.1"]')); change(c, 'play-third', false); assert.equal(c.$('play-third').checked, true); assert.match(H.toastText(c), /has a result/);
    // Another winner of a semifinal means other players for both matches
    set(c, '2.1', res(1)); assert.deepEqual(Object.keys(stored(c)[0].results).sort(), ['1.1', '1.2', '1.3', '1.4', '2.1', '2.2']); change(c, 'play-third', false); assert.equal(state(c).total, 7); assert.equal(stored(c)[0].third, false);
  });

  test('it is only offered where it makes sense, and a player who withdrew gives it away', async () => {
    for (const d of [{ ...cup, format: 'double' }, { ...cup, format: 'bo3' }, { ...cup, pad: false }, { players: 'A\nB' }, league]) { const c = await boot(); await H.hostDraw(c, d); c.$('tab-play').click(); assert.equal(visible(c, 'play-third-field'), false, JSON.stringify(d)); }
    const c = await boot(); await H.hostDraw(c, { players: 'A\nB\nC' }); c.$('tab-play').click(); change(c, 'play-third', true); for (let i = 0; i < 3; i++) { const m = state(c).matches.find(x => x.known && !x.result); if (m) set(c, m.key, res(0)); } assert.equal(state(c).complete, true); assert.ok(state(c).third, 'the only semifinal had one loser'); assert.doesNotMatch(source(c), /Third-place match/);
    const P = page(c), pairs = pairsOf(4), log = P.call('cleanLog', [{ at: 9, id: 'p4', out: 'p4', in: '', kept: [], note: '' }]), rounds = P.call('bracketRounds', pairs, { '1.2': res(0) }, 'third', log); assert.equal(P.call('thirdPlace', rounds), 'p3'); assert.equal([...rounds].at(-1)[0].walkover, true);
  });
});

describe('labels for the positions', () => {
  test('they are shown with every match, in the post and the picture, and the draw does not change', async () => {
    const c = await boot(); await H.hostDraw(c, { format: 'teams', players: 'Rocket: Jessie, James\nAqua: Archie, Shelly\nMagma: Maxie, Tabitha' }); const id = stored(c)[0].id; c.$('tab-play').click(); assert.equal(visible(c, 'play-labels-field'), true); assert.equal(visible(c, 'play-third-field'), false);
    change(c, 'play-labels', ' RBY OU ,, GSC   OU, ADV OU'); assert.deepEqual(stored(c)[0].labels, ['RBY OU', 'GSC OU']); assert.equal(c.$('play-labels').value, 'RBY OU, GSC OU'); assert.match(H.toastText(c), /only the first 2/); const button = c.document.querySelector('#play-view [data-match]'); fire(c, c.$('play-labels'), 'change'); assert.ok(button.isConnected, 'leaving the field without a change does not draw the page again, which would swallow a click'); assert.equal(stored(c)[0].id, id);
    assert.match(source(c), /\*\*Positions:\*\* RBY OU, GSC OU/); assert.equal((source(c).match(/- RBY OU: \w+ vs \w+ \(to be played\)/g) || []).length, 1); assert.equal([...c.document.querySelectorAll('#play-view svg text')].filter(t => t.textContent === 'GSC OU').length, 2);
    const m = state(c).matches.filter(x => x.known); set(c, m[0].key, res(0, { at: 5 })); set(c, m[1].key, res(1)); assert.match(source(c), /- \\\[0\.0\\\] RBY OU: \*\*\w+\*\* 2-0/); assert.match(source(c), /Winners against each other:\n\n- \w+ vs \w+ \(to be played\)/, 'a tiebreaker has no position');
    c.document.querySelector(`#play-view [data-match="${m[0].key}"]`).dispatchEvent(new c.window.MouseEvent('click', { bubbles: true })); assert.match(c.$('match-title').textContent, /, RBY OU$/); c.$('match-cancel').click();
    change(c, 'play-labels', ''); assert.deepEqual(stored(c)[0].labels, []); assert.doesNotMatch(source(c), /RBY|Positions/);
    const plainDraw = await boot(); await H.hostDraw(plainDraw, cup); plainDraw.$('tab-play').click(); assert.equal(visible(plainDraw, 'play-labels-field'), false);
  });
  test('awkward text and damaged files', async () => {
    const P = page(await boot()); assert.deepEqual([...P.call('cleanLabels', ['a,b', 5, '  ', 'x'.repeat(99), null])], ['a b', 'x'.repeat(40)]); assert.equal(P.call('cleanLabels', Array(50).fill('x')).length, 12); assert.deepEqual(plain(P.call('cleanLabels', null)), []);
    const good = { team: 'R: a, b', who: ['b', 'a'] }; assert.deepEqual(plain(P.call('cleanLineups', { 'A.1.1': [good, null], 'A.1.3': [null, null], 'A.1': [good, good], 'Z.1.1': [good, good], 'B.2.1': [{ team: 5, who: [] }, { team: 'x', who: ['', 'a'] }], 'C.1.1': 'x' })), { 'A.1.1': [good, null] });
    for (const bad of [null, 5, [], 'x']) assert.deepEqual(plain(P.call('cleanLineups', bad)), {});
  });
});

describe('line-ups', () => {
  const dialog = async (more = {}) => { const c = await boot(more); await H.hostDraw(c, league); c.$('tab-play').click(); change(c, 'play-swaps', 'subs'); return c; };
  const duel = (c, a, b, round) => state(c).groups[0].matches.find(m => (!b || [a, b].every(n => m.sides.includes(n))) && m.sides.includes(a) && (!round || m.round === round)), open = (c, m) => c.document.querySelector(`[data-lineup="${m.key}"]`).click(), sideOf = (m, team) => [...m.sides].indexOf(team);
  const boxes = (c, side) => [...c.document.querySelectorAll(`#lineup-sides select[data-side="${side}"]`)], choose = (c, s, v) => { s.value = v; assert.equal(s.value, v, `${v} can be chosen`); fire(c, s, 'change'); }, sub = (c, s, name) => { choose(c, s, 'other'); s.parentElement.querySelector('input').value = name; }, save = c => { fire(c, c.$('lineup-form'), 'submit'); return c.$('lineup-problem').textContent; };
  const team = (m, name) => [...m.boards].map(b => b.sides[sideOf(m, name)]);

  test('choosing someone in another position swaps the two, only in that match', async () => {
    const c = await dialog(), id = stored(c)[0].id, m = duel(c, 'Rocket', 'Aqua'), side = sideOf(m, 'Rocket'); change(c, 'play-labels', 'RBY OU, GSC OU, ADV OU'); open(c, m); assert.equal(visible(c, 'lineup-dialog'), true); assert.match(c.$('lineup-title').textContent, /Line-ups for round \d: /); assert.match(c.$('lineup-sides').textContent, /RBY OU[\s\S]*GSC OU/);
    choose(c, boxes(c, side)[0], 'Butch'); assert.deepEqual(boxes(c, side).map(s => s.value), ['Butch', 'James', 'Jessie']); assert.equal(save(c), ''); assert.equal(visible(c, 'lineup-dialog'), false); assert.deepEqual(team(duel(c, 'Rocket', 'Aqua'), 'Rocket'), ['Butch', 'James', 'Jessie']); assert.deepEqual(team(duel(c, 'Rocket', 'Magma'), 'Rocket'), ['Jessie', 'James', 'Butch']); assert.equal(stored(c)[0].id, id);
    assert.match(source(c), /RBY OU: (?:Butch vs Archie|Archie vs Butch) \(to be played\)/, 'nobody is marked as a substitute'); assert.equal(c.document.querySelector(`[data-lineup="${m.key}"]`).textContent, 'Change line-ups');
    open(c, m); [...c.document.querySelectorAll('#lineup-sides button')].filter(b => b.textContent === 'Usual order')[side].click(); assert.equal(save(c), ''); assert.deepEqual(stored(c)[0].lineups, {}, 'the usual order is not kept as a line-up');
  });

  test('a substitute from outside, who is offered again, and their last line-up', async () => {
    const c = await dialog(), first = duel(c, 'Rocket', null, 1), side = sideOf(first, 'Rocket'); open(c, first); sub(c, boxes(c, side)[1], ' Cassidy '); assert.equal(save(c), ''); let now = duel(c, 'Rocket', null, 1); assert.deepEqual(team(now, 'Rocket'), ['Jessie', 'Cassidy', 'Butch']); assert.match(source(c), /__Cassidy__/, 'underlined, as someone who was subbed in');
    set(c, now.boards[1].key, res(side)); now = duel(c, 'Rocket', null, 1); assert.equal(now.boards[1].winner, 'Cassidy'); assert.equal(now.duel.score[side], 1);
    const next = duel(c, 'Rocket', null, 2), s2 = sideOf(next, 'Rocket'); open(c, next); assert.ok([...boxes(c, s2)[0].options].some(o => o.textContent === 'Cassidy (substitute)')); [...c.document.querySelectorAll('#lineup-sides fieldset')][s2].querySelectorAll('button')[1].click(); assert.deepEqual(boxes(c, s2).map(s => s.value), ['Jessie', 'Cassidy', 'Butch']); assert.equal(save(c), ''); assert.deepEqual(team(duel(c, 'Rocket', null, 2), 'Rocket'), ['Jessie', 'Cassidy', 'Butch']);
  });

  test('what cannot be saved is said', async () => {
    const c = await dialog(), m = duel(c, 'Rocket', 'Aqua'), side = sideOf(m, 'Rocket'); open(c, m); const s = boxes(c, side), field = i => s[i].parentElement.querySelector('input');
    sub(c, s[0], ''); assert.match(save(c), /Enter the name of the substitute in position 1 of Rocket/); for (const [name, why] of [['maxie', /plays for Magma/], ['~BYE 2', /reserved/], ['@everyone', /notify/], ['James', /James is in the line-up of Rocket twice/]]) { field(0).value = name; assert.match(save(c), why); }
    field(0).value = 'Cassidy'; sub(c, s[1], 'cassidy'); assert.match(save(c), /twice/); choose(c, s[1], 'James'); sub(c, boxes(c, 1 - side)[0], 'CASSIDY'); assert.match(save(c), /both teams/); choose(c, boxes(c, 1 - side)[0], 'Archie'); assert.equal(save(c), '');
    open(c, duel(c, 'Magma', 'Aqua')); const magma = sideOf(duel(c, 'Magma', 'Aqua'), 'Magma'); sub(c, boxes(c, magma)[0], 'Cassidy'); assert.match(save(c), /Cassidy plays for Rocket/); c.$('lineup-cancel').click(); assert.equal(visible(c, 'lineup-dialog'), false);
  });

  test('with withdrawals: a new player follows their place, and a substitute takes the walkover away', async () => {
    const c = await dialog(), out = (who, how, name = '') => { c.$('wd-open').click(); change(c, 'wd-out', who); change(c, 'wd-in', how); c.$('wd-name').value = name; fire(c, c.$('wd-form'), 'submit'); assert.equal(c.$('wd-problem').textContent, ''); };
    const m = duel(c, 'Rocket', 'Aqua'), side = sideOf(m, 'Rocket'); open(c, m); choose(c, boxes(c, side)[0], 'James'); assert.equal(save(c), ''); set(c, m.boards[0].key, res(side)); out('James', 'other', 'Cassidy'); let now = duel(c, 'Rocket', 'Aqua'); assert.deepEqual(team(now, 'Rocket'), ['James', 'Jessie', 'Butch'], 'a match that was played keeps the name'); assert.deepEqual(team(duel(c, 'Rocket', 'Magma'), 'Rocket'), ['Jessie', 'Cassidy', 'Butch']);
    const other = duel(c, 'Rocket', 'Magma'), s = sideOf(other, 'Rocket'); open(c, other); choose(c, boxes(c, s)[2], 'James'); assert.equal(boxes(c, s)[2].selectedOptions[0].textContent, 'Cassidy'); assert.equal(save(c), ''); assert.deepEqual(team(duel(c, 'Rocket', 'Magma'), 'Rocket'), ['Jessie', 'Butch', 'Cassidy']);
    out('Cassidy', 'none'); now = duel(c, 'Rocket', 'Magma'); assert.equal(now.boards[2].walkover, true); open(c, now); assert.match(boxes(c, s)[2].selectedOptions[0].textContent, /Cassidy \(dropped out\)/); sub(c, boxes(c, s)[2], 'Cassidy'); assert.match(save(c), /dropped out\. Log/); sub(c, boxes(c, s)[2], 'Mondo'); assert.equal(save(c), ''); now = duel(c, 'Rocket', 'Magma'); assert.equal(now.boards[2].result, null); assert.deepEqual(team(now, 'Rocket'), ['Jessie', 'Butch', 'Mondo']);
    // Another team takes over the place: line-ups of the old one no longer apply, except where they were played. Undone, they are back.
    const rocket = 'team Rocket: Jessie, James, Butch'; c.$('wd-open').click(); if ([...c.$('wd-out').options].some(o => o.value === rocket)) { out(rocket, 'other', 'Skull: Guzma, Plumeria, Gladion'); assert.deepEqual(team(duel(c, 'Skull', 'Magma'), 'Skull'), ['Guzma', 'Plumeria', 'Gladion']); assert.deepEqual(team(duel(c, 'Skull', 'Aqua'), 'Skull'), ['James', 'Plumeria', 'Gladion'], 'the match that was played keeps who was in it'); set(c, duel(c, 'Skull', 'Magma').boards[2].key, res(0)); assert.deepEqual(team(duel(c, 'Skull', 'Magma'), 'Skull'), ['Guzma', 'Plumeria', 'Gladion'], 'a result does not bring the old line-up back'); set(c, duel(c, 'Skull', 'Magma').boards[2].key, null); c.$('wd-undo').click(); c.$('wd-undo').click(); assert.deepEqual(team(duel(c, 'Rocket', 'Magma'), 'Rocket'), ['Jessie', 'Butch', 'Mondo']); } else assert.fail('the whole team can be replaced');
  });

  test('the host decides: fixed at first, only the order, or substitutes too', async () => {
    const c = await boot(); await H.hostDraw(c, league); c.$('tab-play').click(); assert.equal(c.$('play-swaps').value, ''); assert.equal(c.document.querySelector('[data-lineup]'), null); change(c, 'play-swaps', 'order'); const m = duel(c, 'Rocket', 'Aqua'), side = sideOf(m, 'Rocket'); open(c, m); assert.deepEqual([...boxes(c, side)[0].options].map(o => o.value), ['Jessie', 'James', 'Butch'], 'nobody from outside'); choose(c, boxes(c, side)[0], 'James'); assert.equal(save(c), '');
    assert.match(source(c), /\*\*Line-ups:\*\* the order can change from match to match\s/); change(c, 'play-swaps', ''); assert.match(H.toastText(c), /can no longer be changed/); assert.equal(c.document.querySelector('[data-lineup]'), null); assert.deepEqual(team(duel(c, 'Rocket', 'Aqua'), 'Rocket'), ['James', 'Jessie', 'Butch']); change(c, 'play-swaps', 'subs'); open(c, duel(c, 'Rocket', 'Aqua')); assert.ok([...boxes(c, side)[0].options].some(o => o.value === 'other'));
    const P = page(c), old = { ...stored(c)[0] }; delete old.swaps; assert.equal(P.call('cleanDraw', old).swaps, 'subs', 'line-ups from the version before this setting'); assert.equal(P.call('cleanDraw', { ...old, lineups: {} }).swaps, ''); assert.equal(P.call('cleanDraw', { ...old, swaps: 'x' }).swaps, '');
  });

  test('in a team bracket: a line-up per match, tiebreakers follow the winners, and later rounds start from the usual order', async () => {
    const c = await boot(); await H.hostDraw(c, { format: 'teams', players: 'Rocket: Jessie, James\nAqua: Archie, Shelly\nMagma: Maxie, Tabitha\nPlasma: N, Ghetsis' }); c.$('tab-play').click(); assert.equal(c.document.querySelector('[data-lineup]'), null); change(c, 'play-swaps', 'subs'); const buttons = () => [...c.document.querySelectorAll('#play-view [data-lineup]')].map(b => b.textContent); assert.equal(buttons().length, 2);
    const boards = n => [...state(c).all].filter(m => m.part === 'M' && m.duel.names.includes(n) && m.known), of = n => { const b = boards(n), s = [...b[0].duel.names].indexOf(n); return { b, s, key: b[0].duel.key }; }; let { s, key } = of('Rocket'); c.document.querySelector(`[data-lineup="${key}"]`).click(); assert.match(c.$('lineup-title').textContent, /Line-ups for the semifinals: /); choose(c, boxes(c, s)[0], 'James'); sub(c, boxes(c, s)[1], 'Cassidy'); assert.equal(save(c), '');
    assert.deepEqual(boards('Rocket').map(m => m.sides[s]), ['James', 'Cassidy']); assert.ok(buttons().some(b => b.startsWith('Change '))); assert.ok([...c.document.querySelectorAll('#play-view svg text')].some(t => t.textContent.startsWith('Cassidy'))); set(c, boards('Rocket')[0].key, res(1 - s)); set(c, boards('Rocket')[1].key, res(s)); const tie = [...state(c).all].find(m => m.part === 'T' && m.known); assert.equal(tie.sides[s], 'Cassidy'); set(c, tie.key, res(s)); assert.match(source(c), /Winners against each other:\n\n- .*Cassidy/);
    for (const m of [...state(c).matches].filter(m => m.known && !m.result)) set(c, m.key, res(0)); const final = [...state(c).all].filter(m => m.part === 'M' && m.known).slice(-2); assert.deepEqual(final.map(m => m.sides[[...m.duel.names].indexOf('Rocket')]), ['Jessie', 'James']); assert.equal(buttons().length, 3); assert.equal(Object.keys(stored(c)[0].results).length, 5, 'nothing was lost');
    // Another winner of the tiebreaker: the final is with another team, and only its results go
    set(c, tie.key, res(1 - s)); assert.ok(!Object.keys(stored(c)[0].results).some(k => /^[34]\./.test(k))); assert.deepEqual(boards('Rocket').map(m => m.sides[s]), ['James', 'Cassidy']);
  });

  test('300 random team brackets with line-ups: positions decide, whoever plays in them', async () => {
    const P = page(await boot()); let ties = 0;
    for (let i = 0; i < 300; i++) {
      const k = 2 + R(5), n = 2 + R(7), line = t => `T${t}: ${Array.from({ length: k }, (_, j) => `t${t}${'abcdef'[j]}`).join(', ')}`, pairs = pairsOf(n).map(([a, b, x, y]) => [...[a, b].map(p => /^~/.test(p) ? p : line(p.slice(1))), x, y]), results = {}, lineups = {}, at = (l) => [...P.call('bracketRounds', pairs, results, 'teams', [], l)].map(r => [...r]);
      for (;;) {
        const now = at(lineups).flat(), fresh = now.filter(m => m.part === 'M' && m.known && m.duel.key === m.key && !(m.key in lineups)); let set_ = false;
        for (const m of fresh) { lineups[m.key] = [...m.duel.teams].map(t => R(3) ? { team: t, who: [...t.split(': ')[1].split(', ')].sort(() => rnd() - 0.5).map(x => R(6) ? x : `sub-${x}`) } : null); set_ = true; } if (set_) continue;
        const open_ = now.filter(m => m.known && !m.result && !m.skip); if (!open_.length) break; results[pick(open_).key] = res(R(2));
      }
      const withThem = at(lineups).flat(), usual = at({}).flat(); assert.deepEqual(withThem.map(m => [m.key, m.side, m.skip, m.duel.names.join()]), usual.map(m => [m.key, m.side, m.skip, m.duel.names.join()]), 'who goes through only depends on the positions');
      for (const m of withThem.filter(m => m.known)) m.duel.teams.forEach((t, side) => {
        const own = lineups[m.duel.key]?.[side]?.who || t.split(': ')[1].split(', '); if (m.part === 'M') { assert.equal(m.sides[side], own[m.place]); return; } ties++; const before = withThem.filter(x => x.duel === m.duel && x.result && x.key !== m.key && x.sides[side] === m.sides[side] && x.side === side); assert.ok(own.includes(m.sides[side]) && before.length, 'a tiebreaker is between winners');
      });
    }
    assert.ok(ties > 100, String(ties));
  });

  test('300 random leagues against a second implementation', async () => {
    const P = page(await boot()); let subs = 0, walkovers = 0;
    for (let i = 0; i < 300; i++) {
      const k = 2 + R(5), n = 3 + R(4), lines = Array.from({ length: n }, (_, t) => `T${t}: ${Array.from({ length: k }, (_, j) => `t${t}${'abcdef'[j]}`).join(', ')}`), names = l => l.split(': ')[1].split(', '), g = (await P.call('computeDeterministicPairings', H.SEED, [], lines, { version: 2, format: 'teamrr', groups: 1, groupMax: 20, fcfs: 1, event: {} })).groups[0];
      const lineups = {}, results = {}, gone = new Map(), log = []; for (let x = R(3); x-- > 0;) { const id = pick(names(pick(lines))); if (gone.has(id)) continue; const inn = R(2) ? `new-${id}` : ''; gone.set(id, inn); log.push({ at: 5 + log.length, id, out: id, in: inn, kept: [], void: false, late: false, note: '' }); }
      const clean = P.call('cleanLog', log), left = [...gone].filter(([, v]) => !v).map(([id]) => id), expect = [];
      g.rounds.forEach((round, r) => round.matches.forEach((pair, q) => {
        const first = q * k + 1, key = `A.${r + 1}.${first}`, two = [...pair].map(t => { const line = g.rosters[t]; if (R(2)) return null; const who = names(line).sort(() => rnd() - 0.5); if (R(3) === 0) { who[R(k)] = `sub-${t}`; subs++; } return { team: line, who }; }); if (two.some(Boolean)) lineups[key] = two;
        const seats = two.map((s, side) => s ? s.who : names(g.rosters[pair[side]]));
        for (let b = 0; b < k; b++) { const at = `A.${r + 1}.${first + b}`, ids = seats.map(s => s[b]), given = R(4) ? R(3) : null; if (given !== null) results[at] = res(given === 2 ? null : given); const out = ids.map(x => left.indexOf(x)), w = given !== null ? (given === 2 ? null : given) : out.every(o => o < 0) ? undefined : out[0] < 0 ? 0 : out[1] < 0 ? 1 : out[0] < out[1] ? 1 : 0; if (given === null && w !== undefined) walkovers++; expect.push([at, ids.map(x => gone.get(x) || x).join(' '), String(w)]); }
      }));
      const s = P.call('standings', g, results, [], P.get('DEFAULT_RANKING'), clean, 3, false, 0, P.call('cleanLineups', plain(lineups))), boards = [...s.matches].flatMap(m => [...m.boards]);
      assert.deepEqual(boards.map(b => [b.key, [...b.sides].join(' '), String(b.result ? b.result.win : undefined)]), expect);
      // The table only counts teams, so it is the same without line-ups if nobody dropped out
      if (!log.length) assert.deepEqual([...P.call('standings', g, results).table].map(x => [x.id, x.pos, x.won, x.battlesWon]), [...s.table].map(x => [x.id, x.pos, x.won, x.battlesWon]));
    }
    assert.ok(subs > 100 && walkovers > 50, `${subs} ${walkovers}`);
  });

  test('they are kept in History, exported and imported, and go to the next page that is opened', async () => {
    const c = await dialog(), m = duel(c, 'Rocket', 'Aqua'), side = sideOf(m, 'Rocket'), bare = c.window.localStorage.getItem('pp-history'); change(c, 'play-labels', 'RBY OU, GSC OU'); open(c, m); sub(c, boxes(c, side)[0], 'Cassidy'); assert.equal(save(c), ''); const all = stored(c), file = JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: all });
    for (const storage of [{}, { 'pp-history': bare }]) { const d = await boot({ storage }); await d.window.eval('importHistory')(file); assert.deepEqual(stored(d)[0].lineups, all[0].lineups); assert.deepEqual(stored(d)[0].labels, ['RBY OU', 'GSC OU']); }
  });
});

describe('in the format announcement', () => {
  const base = { format: 'bracket', next: '', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 2, groupMax: 6, rounds: 0, teamSize: 3, bestOf: 3, playAll: 0, ranking: [{ id: 'setPoints', on: true }], diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: [] };
  test('both are read back from the text, and texts without them are what they were', async () => {
    const P = page(await boot()), text = f => P.call('formatText', { ...base, ...f }, { community: 'PP' }), read = t => P.call('readFormat', t);
    for (const f of [{ format: 'bracket' }, { format: 'rr', next: 'bracket' }, { format: 'swiss', next: 'bracket' }]) { const t = text({ ...f, third: true }); assert.equal((t.match(/^Third-place match: played by the losers of the semifinals$/gm) || []).length, 1); assert.equal(read(t).third, true); assert.equal(read(text(f)).third, false); assert.doesNotMatch(text(f), /Third/); }
    for (const f of [{ format: 'teams' }, { format: 'teamrr', next: 'teams' }]) { const t = text({ ...f, labels: ['RBY OU', 'Gen 9: OU'], swaps: 'subs' }); assert.match(t, /^Positions: RBY OU, Gen 9: OU\nLine-ups: the order can change from match to match, with substitutes from outside the team$/m); assert.equal(read(t).swaps, 'subs'); assert.equal(read(text({ ...f, swaps: 'order' })).swaps, 'order'); assert.equal(read(text(f)).swaps, ''); assert.doesNotMatch(text(f), /Line-ups/); assert.deepEqual([...read(t).labels], ['RBY OU', 'Gen 9: OU']); assert.doesNotMatch(text(f), /Positions/); }
    assert.equal(read(text({ format: 'bracket' }).replace('Maximum bye', 'Third-place match: maybe\nMaximum bye')), null, 'a line that this page would not write');
  });

  test('announced, committed, taken over by the draw, and changes are pointed out', async () => {
    for (const [fields, players, fmt, check] of [[{ 'ann-format': 'bracket', 'ann-third': true }, cup.players, 'bracket', d => d.third === true], [{ 'ann-format': 'teamrr', 'ann-team-size': '3', 'ann-labels': 'RBY OU, GSC OU, ADV OU', 'ann-swaps': 'order' }, league.players, 'teamrr', d => d.labels.join() === 'RBY OU,GSC OU,ADV OU' && d.swaps === 'order']]) {
      const c = await boot(); c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); change(c, 'ann-on', true); change(c, 'ann-tournament', 'Cup'); for (const [k, v] of Object.entries(fields)) change(c, k, v); c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle();
      const post = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); assert.match(post, fmt === 'bracket' ? /\*\*Third-place match:\*\* played by/ : /\*\*Positions:\*\* RBY OU, GSC OU, ADV OU/);
      const posts = await H.hostDraw(c, { format: fmt, groups: 1, players }), d = stored(c).find(x => x.seed); assert.ok(d.rulesHash && check(d), fmt); c.$('tab-play').click(); assert.match(c.$('play-format').textContent, /by the format you announced/);
      if (fmt === 'bracket') change(c, 'play-third', false); else change(c, 'play-labels', 'RBY OU'); assert.match(c.$('play-format').textContent, fmt === 'bracket' ? /Third-place match: none \(announced: played/ : /Positions: RBY OU \(announced: RBY OU, GSC OU, ADV OU\)/); c.$('btn-play-format').click(); assert.ok(check(stored(c).find(x => x.seed)));
      const v = await H.verifierFrom([post, posts.listPost, posts.resultsPost]), r = await H.runVerify(v); assert.match(r.banner, /verified/i); assert.match(v.$('verify-result-container').textContent, /format/i); const w = await H.verifierFrom([post.replace(fmt === 'bracket' ? 'losers of the semifinals' : 'GSC OU', 'X'), posts.listPost, posts.resultsPost]), x = await H.runVerify(w); assert.notEqual(w.$('verify-result-container').textContent + x.toast, v.$('verify-result-container').textContent + r.toast, 'a changed line is noticed');
    }
  });
});
