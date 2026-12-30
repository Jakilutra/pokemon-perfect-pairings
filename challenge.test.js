'use strict';
// Open challenge: no pairings, players challenge whoever they like. Possession, or points.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const rnd = mulberry32(1230), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const battle = (a, b, win = 0, p = [0, 0]) => ({ a, b, r: { win, go: null, a: win === null ? 1 : win ? 0 : 2, b: win === null ? 1 : win ? 2 : 0, t: 0, how: '', at: 5, note: '' }, p });
const entry = (players, events, more = {}) => ({ id: 'open-1767000000000-4f2a', type: 'possession', players: players.join('\n'), events, pending: [], created: 1, updated: 1, start: 100, limit: 0, ...more });
const stand = s => [...s.players.values()].map(x => `${x.name}${x.out ? ' out' : x.over ? ` under ${x.over}` : ''}${x.lives ? ` +${x.lives}` : ''}`).join(', ');
const visible = (c, id) => !c.$(id).classList.contains('hidden');

// A second implementation: camps. Every camp has a leader, its members and the leader's extra lives.
function camps(names) {
  let list = names.map(n => ({ lead: n, men: [], lives: 0 })), final = null, champion = null;
  const of = n => list.find(c => c.lead === n || c.men.includes(n)), size = () => list.reduce((n, c) => n + 1 + c.men.length, 0);
  const after_ = () => {
    if (size() === 1) { champion = list[0].lead; return; }
    if (list.length > 1 || final) return;
    if (size() === 2) { final = { lead: list[0].lead, man: list[0].men[0], score: 0 }; return; }
    list = [{ lead: list[0].lead, men: [], lives: list[0].lives + 1 }, ...list[0].men.map(m => ({ lead: m, men: [], lives: 0 }))];
  };
  return {
    allowed: (a, b) => !champion && a !== b && !!of(a) && !!of(b) && (!!final || of(a) !== of(b)),
    fight(winner, loser) {
      if (final) { if (loser === final.man) champion = winner; else if (++final.score === 2) champion = winner; if (champion) list = [{ lead: champion, men: [], lives: 0 }]; return; }
      const [w, l] = [of(winner), of(loser)];
      if (l.lead !== loser) l.men = l.men.filter(m => m !== loser);
      else if (l.lives) l.lives--;
      else { w.men.push(l.lead, ...l.men); list = list.filter(c => c !== l); }
      after_();
    },
    leave(n) { const c = of(n); if (final) { champion = [final.lead, final.man].find(x => x !== n); list = [{ lead: champion, men: [], lives: 0 }]; return; } if (c.lead === n) list = [...list.filter(x => x !== c), ...c.men.map(m => ({ lead: m, men: [], lives: 0 }))]; else c.men = c.men.filter(m => m !== n); after_(); },
    alive: () => list.flatMap(c => [c.lead, ...c.men]), camp: () => list.map(c => `${c.lead}: ${[...c.men].sort()}`).sort(), lives: () => Object.fromEntries(list.map(c => [c.lead, c.lives])), champion: () => champion, final: () => final
  };
}

describe('possession', () => {
  const at = async (players, events) => { const P = page(await boot()); return P.call('challengeState', P.call('cleanChallenge', entry(players, events))); };
  test('losing puts you under the winner, and those under someone battle for them', async () => {
    assert.equal(stand(await at(['Ash', 'Brock', 'Misty', 'Gary'], [battle('Ash', 'Brock'), battle('Brock', 'Misty')])), 'Ash, Brock under Ash, Misty under Ash, Gary');
  });
  test('a possessor who loses takes everyone along, and a loss while under someone puts you out', async () => {
    assert.equal(stand(await at(['Ash', 'Brock', 'Gary', 'Erika'], [battle('Ash', 'Brock'), battle('Gary', 'Ash')])), 'Ash under Gary, Brock under Gary, Gary, Erika');
    const s = await at(['Ash', 'Brock', 'Gary', 'Erika'], [battle('Ash', 'Brock'), battle('Gary', 'Brock')]); assert.equal(stand(s), 'Ash, Brock out, Gary, Erika'); assert.equal(s.players.get('Brock').place, 4);
  });
  test('whoever has everyone gets an extra life and the others go free, and the life takes the place of one loss', async () => {
    const sweep = [battle('Ash', 'Brock'), battle('Ash', 'Misty')]; let s = await at(['Ash', 'Brock', 'Misty'], sweep); assert.equal(stand(s), 'Ash +1, Brock, Misty'); assert.match([...s.steps[1].said].join(), /Misty goes under Ash,Ash had everyone, so they get an extra life and the others are free/);
    assert.equal(stand(await at(['Ash', 'Brock', 'Misty'], [...sweep, battle('Brock', 'Ash')])), 'Ash, Brock, Misty'); assert.equal(stand(await at(['Ash', 'Brock', 'Misty'], [...sweep, battle('Brock', 'Ash'), battle('Brock', 'Ash')])), 'Ash under Brock, Brock, Misty');
    assert.equal(stand(await at(['Ash', 'Brock', 'Misty', 'Gary'], [battle('Ash', 'Brock'), battle('Ash', 'Misty'), battle('Ash', 'Gary'), battle('Ash', 'Brock'), battle('Gary', 'Ash')])), 'Ash, Brock under Ash, Misty, Gary', 'losing a life does not cost anyone under them');
  });
  test('the host can limit the extra lives: having everyone while at the limit wins', async () => {
    const P = page(await boot()), N = ['Ash', 'Brock', 'Misty'], sweep = [battle('Ash', 'Brock'), battle('Ash', 'Misty')], at = (events, mostLives) => P.call('challengeState', P.call('cleanChallenge', entry(N, events, { mostLives })));
    let s = at(sweep, 0); assert.equal(s.champion, 'Ash'); assert.deepEqual([...s.players.values()].map(x => x.place), [1, 2, 2]); s = at(sweep, 1); assert.equal(s.champion, null); assert.equal(s.players.get('Ash').lives, 1); s = at([...sweep, ...sweep], 1); assert.equal(s.champion, 'Ash'); assert.match([...s.steps[3].said].join(), /Ash had everyone with 1 extra life, and wins/);
    s = at([...sweep, battle('Brock', 'Ash'), ...sweep], 1); assert.equal(s.champion, null, 'a life that was lost can be won again'); assert.equal(at([...sweep, ...sweep, ...sweep], null).players.get('Ash').lives, 3); assert.equal(at(sweep, 'x').champion, null); assert.equal(P.call('cleanChallenge', entry(N, [], { mostLives: -1 })).mostLives, null);
    assert.match([...P.call('challengeRules', { type: 'possession', mostLives: 2 })].join(), /while they have 2 extra lives wins/); assert.match([...P.call('challengeRules', { type: 'possession', mostLives: 0 })].join(), /Whoever has all the others wins/); assert.doesNotMatch([...P.call('challengeRules', { type: 'possession' })].join(), /while they have/);
  });
  test('with two left it is a final: one win for the possessor, two for the other', async () => {
    const two = ['Ash', 'Brock'], first = battle('Ash', 'Brock'); let s = await at(two, [first]); assert.deepEqual(plain(s.final), { top: 'Ash', under: 'Brock', won: 0 }); assert.equal(s.problem('Ash', 'Brock'), '');
    assert.equal((await at(two, [first, battle('Ash', 'Brock')])).champion, 'Ash'); s = await at(two, [first, battle('Brock', 'Ash')]); assert.equal(s.champion, null); assert.equal(s.final.won, 1);
    assert.equal((await at(two, [first, battle('Brock', 'Ash'), battle('Ash', 'Brock')])).champion, 'Ash'); s = await at(two, [first, battle('Brock', 'Ash'), battle('Ash', 'Brock', 1)]); assert.equal(s.champion, 'Brock'); assert.equal(s.players.get('Ash').place, 2); assert.equal(s.table[0].name, 'Brock');
  });
  test('nobody battles on their own side, with someone who is out, or after the end, and such a battle does not count', async () => {
    const s = await at(['Ash', 'Brock', 'Misty', 'Gary', 'Erika'], [battle('Ash', 'Brock'), battle('Ash', 'Misty'), battle('Brock', 'Misty'), battle('Brock', 'Ash'), battle('Gary', 'Misty'), battle('Misty', 'Erika')]);
    assert.deepEqual([...s.steps].map(x => x.problem), ['', '', 'Brock and Misty were both under Ash.', 'Brock was under Ash.', '', 'Misty was out.']); assert.equal(s.problem('Ash', 'Ash'), 'Choose two different players.'); assert.equal(s.problem('Ash', 'Brock'), 'Brock is under Ash.');
    assert.equal((await at(['A', 'B'], [battle('A', 'B'), battle('A', 'B'), battle('B', 'A')])).steps[2].problem, 'It was already over.');
  });
  test('someone who drops out is out, and whoever was under them is free', async () => {
    const s = await at(['Ash', 'Brock', 'Misty', 'Gary'], [battle('Ash', 'Brock'), battle('Ash', 'Misty'), { out: 'Ash', at: 3, note: 'ill' }]); assert.equal(stand(s), 'Ash out, Brock, Misty, Gary'); assert.equal((await at(['A', 'B'], [{ out: 'A', at: 1 }])).champion, 'B');
  });

  test('3000 random tournaments against a second implementation, played to the end', async () => {
    const P = page(await boot()); let sweeps = 0, comebacks = 0, ended = 0;
    for (let i = 0; i < 3000; i++) {
      const names = Array.from({ length: 2 + R(i % 20 ? 7 : 24) }, (_, k) => `p${k}`), model = camps(names), events = [];
      for (let step = 0; step < 400 && !model.champion(); step++) {
        const alive = model.alive(); if (rnd() < 0.02) { const n = pick(alive); events.push({ out: n, at: 1, note: '' }); model.leave(n); continue; }
        const pairs = alive.flatMap(a => alive.filter(b => model.allowed(a, b)).map(b => [a, b])); assert.ok(pairs.length, 'there is always somebody to challenge');
        const [a, b] = pick(pairs), w = R(2), inFinal = model.final(); events.push(battle(a, b, w)); model.fight(w ? b : a, w ? a : b); if (inFinal && model.champion() === inFinal.man) comebacks++;
      }
      const s = P.call('challengeState', P.call('cleanChallenge', entry(names, events))); assert.ok([...s.steps].every(x => !x.problem));
      assert.equal(s.champion, model.champion()); assert.deepEqual([...s.players.values()].filter(x => !x.out).map(x => x.name).sort(), [...model.alive()].sort());
      if (!s.champion) assert.deepEqual(Object.entries(plain(s.held)).map(([n, l]) => `${n}: ${[...l].sort()}`).sort(), model.camp()); else { ended++; assert.deepEqual([...s.players.values()].map(x => x.place).sort((x, y) => x - y), names.map((_, k) => k + 1), 'everyone has a place of their own'); }
      sweeps += [...s.steps].filter(x => [...x.said].some(t => /had everyone/.test(t))).length;
      const cut = P.call('challengeState', P.call('cleanChallenge', entry(names, events.slice(0, R(events.length + 1))))), again = camps(names); [...cut.steps].forEach(({ event: e }) => e.out !== undefined ? again.leave(e.out) : again.fight(e.r.win ? e.b : e.a, e.r.win ? e.a : e.b));
      assert.deepEqual(Object.entries(plain(cut.held)).map(([n, l]) => `${n}: ${[...l].sort()}`).sort(), again.camp()); if (!cut.final && !cut.champion) for (const [n, l] of Object.entries(again.lives())) assert.equal(cut.players.get(n).lives, l);
    }
    assert.ok(ended > 2900 && sweeps > 300 && comebacks > 100, `${ended} ${sweeps} ${comebacks}`);
  });
});

describe('points', () => {
  test('points are added up, whoever falls to the limit is out, and the last one left wins', async () => {
    const P = page(await boot()), at = (events, more) => P.call('challengeState', P.call('cleanChallenge', entry(['Ash', 'Brock', 'Misty'], events, { type: 'points', start: 20, limit: 5, ...more })));
    let s = at([battle('Ash', 'Brock', 0, [10, -10]), battle('Misty', 'Ash', null, [0.1, 0.2])]); assert.deepEqual([...s.table].map(x => [x.name, x.points, x.out]), [['Ash', 30.2, false], ['Misty', 20.1, false], ['Brock', 10, false]]); assert.equal(s.players.get('Ash').tied, 1);
    s = at([battle('Ash', 'Brock', 0, [15, -15]), battle('Brock', 'Ash', 0, [5, -5]), battle('Misty', 'Ash', 0, [30, -30])]); assert.equal(s.players.get('Brock').out, true, 'at the limit is out'); assert.equal(s.steps[1].problem, 'Brock was out.'); assert.equal(s.champion, 'Misty');
    s = at([battle('Ash', 'Brock', 0, [-20, -20])]); assert.equal(s.champion, 'Misty'); assert.deepEqual([s.players.get('Ash').place, s.players.get('Brock').place], [2, 2]);
    s = at([{ out: 'Misty', at: 1 }, battle('Ash', 'Brock', 0, [-20, -20])]); assert.equal(s.champion, null); assert.equal(s.over, true);
    assert.equal(at([battle('Ash', 'Brock', 1, [7, -3])], { limit: -10 }).players.get('Brock').points, 17, 'the points do not have to follow the result');
  });
});

describe('what comes from a file is not trusted', () => {
  test('damaged entries are refused or cleaned', async () => {
    const P = page(await boot()), clean = more => P.call('cleanDraw', entry(['A', 'B', 'C'], [], more));
    assert.ok(clean({})); for (const bad of [{ players: 'A' }, { players: 'A\na' }, { players: 7 }, { type: 'points', start: 5, limit: 5 }, { id: 'open-1-zzzz' }, { players: Array.from({ length: 201 }, (_, i) => i).join('\n') }]) assert.equal(clean(bad), null, JSON.stringify(bad).slice(0, 60));
    const d = clean({ start: Infinity, bestOf: 4, pending: [{ a: 'A', b: 'A' }, { a: 'A', b: 'Z' }, { a: 'A', b: 'B', locked: 'yes' }, null], events: [{ a: 'A', b: 'B', r: { win: 7 } }, { out: 'Z' }, battle('A', 'B', null), battle('A', 'B', 0, ['x', 1e99]), 5, { out: 'A', at: -4, note: 9 }] });
    assert.deepEqual([d.start, d.bestOf, d.pending.length, d.pending[0].locked, d.events.length], [100, 3, 1, false, 2]); assert.deepEqual([...d.events[0].p], [0, 0]); assert.equal(d.events[1].at, 0);
  });
});

describe('the Challenges tab', () => {
  const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), fire = (c, id, e) => c.$(id).dispatchEvent(new c.window.Event(e, { bubbles: true, cancelable: true })), type = (c, id, v) => { c.$(id).value = String(v); fire(c, id, 'input'); }, choose = (c, id, v) => { c.$(id).value = v; assert.equal(c.$(id).value, v, `${v} can be chosen`); fire(c, id, 'change'); };
  const start = async ({ kind = 'possession', lock = 'accept', players = ['Ash', 'Brock', 'Misty', 'Gary'], from = 30, limit = 0, c = null } = {}) => { c ||= await boot(); c.$('tab-challenge').click(); type(c, 'ch-tournament', 'Cup'); type(c, 'ch-players', players.join('\n')); c.$('ch-type').value = kind; fire(c, 'ch-type', 'input'); c.$('ch-lock').value = lock; fire(c, 'ch-lock', 'input'); if (kind === 'points') { type(c, 'ch-start', from); type(c, 'ch-limit', limit); } fire(c, 'ch-setup', 'submit'); return c; };
  const ask = (c, a, b) => { choose(c, 'ch-a', a); choose(c, 'ch-b', b); fire(c, 'ch-new-form', 'submit'); }, button = (c, text) => [...c.document.querySelectorAll('#ch-pending button')].find(b => b.textContent === text);
  const fight = (c, a, b, x, y, points) => { ask(c, a, b); if (button(c, 'Accept')) button(c, 'Accept').click(); [...c.document.querySelectorAll('#ch-pending [data-result]')].at(-1).click(); type(c, 'ch-score-a', x); type(c, 'ch-score-b', y); if (points !== undefined) type(c, 'ch-points-a', points); fire(c, 'ch-form', 'submit'); assert.equal(c.$('ch-problem').textContent, ''); };
  const log = c => [...c.document.querySelectorAll('#ch-log li')].map(li => li.children[1].textContent), pending = c => [...c.document.querySelectorAll('#ch-pending li')].map(li => li.firstChild.textContent), source = c => c.window.eval(`renderDoc(document.getElementById('ch-preview')._blocks, 'md')`);

  test('what is wrong with the list or the points is said, and the rules follow the settings', async () => {
    const c = await start({ players: ['Ash'] }); assert.match(c.$('ch-setup-problem').textContent, /at least 2/); type(c, 'ch-players', 'Ash\n@ash'); fire(c, 'ch-setup', 'submit'); assert.match(c.$('ch-setup-problem').textContent, /in the list twice/); type(c, 'ch-players', 'Ash\n@everyone'); fire(c, 'ch-setup', 'submit'); assert.match(c.$('ch-setup-problem').textContent, /notify/);
    assert.equal(visible(c, 'ch-points-fields'), false); assert.match(c.$('ch-setup-rules').textContent, /goes under the winner/); c.$('ch-type').value = 'points'; fire(c, 'ch-type', 'input'); assert.equal(visible(c, 'ch-points-fields'), true); type(c, 'ch-players', 'Ash\nBrock'); type(c, 'ch-start', 5); type(c, 'ch-limit', 5); assert.match(c.$('ch-setup-rules').textContent, /starts with 5 points[\s\S]*falls to 5 or below/); fire(c, 'ch-setup', 'submit'); assert.match(c.$('ch-setup-problem').textContent, /more points than/); type(c, 'ch-start', ''); fire(c, 'ch-setup', 'submit'); assert.match(c.$('ch-setup-problem').textContent, /Enter the points/); assert.equal(stored(c).length, 0);
  });

  test('a challenge is accepted or declined, or locked in at once, and only possible opponents are offered', async () => {
    const c = await start(); ask(c, 'Ash', 'Brock'); assert.deepEqual(pending(c), ['Ash challenges BrockWaiting for an answer']); assert.equal(button(c, 'Enter result'), undefined); assert.equal([...c.$('ch-b').options].some(o => o.value === 'Brock') && c.$('ch-a').value === 'Ash', false, 'not twice');
    button(c, 'Decline').click(); assert.deepEqual(pending(c), []); assert.equal(visible(c, 'ch-pending-none'), true); fight(c, 'Ash', 'Brock', 2, 1); choose(c, 'ch-a', 'Ash'); assert.deepEqual([...c.$('ch-b').options].map(o => o.value), ['Gary', 'Misty']); choose(c, 'ch-a', 'Misty'); assert.ok([...c.$('ch-b').options].some(o => o.textContent === 'Brock (under Ash)'));
    ask(c, 'Gary', 'Misty'); choose(c, 'ch-auto', 'auto'); assert.deepEqual(pending(c), ['Gary vs MistyLocked in'], 'what was waiting is locked in too'); ask(c, 'Gary', 'Brock'); assert.ok(button(c, 'Enter result')); assert.equal(button(c, 'Accept'), undefined); assert.equal(stored(c)[0].auto, true);
    // Misty comes under Ash, so Brock vs Misty cannot be played for now
    const d = await start({ lock: 'auto' }); fight(d, 'Ash', 'Brock', 2, 0); ask(d, 'Misty', 'Brock'); fight(d, 'Ash', 'Misty', 2, 0); assert.match(pending(d)[0], /Cannot be played now: Misty and Brock are both under Ash\./); assert.equal(button(d, 'Enter result'), undefined);
  });

  test('from the first challenge to the winner, with what came of every battle', async () => {
    const c = await start({ players: ['Ash', 'Brock', 'Misty'], lock: 'auto' }); fight(c, 'Ash', 'Brock', 2, 0); fight(c, 'Brock', 'Misty', 2, 1); assert.match(H.toastText(c), /Ash had everyone/); assert.match(c.$('ch-count').textContent, /3 of 3 still in · 2 matches processed: 2 played, 2 completed/);
    fight(c, 'Misty', 'Brock', 2, 0); fight(c, 'Ash', 'Brock', 2, 0); assert.match(c.$('ch-final').textContent, /^$/); fight(c, 'Misty', 'Ash', 2, 0); fight(c, 'Misty', 'Ash', 2, 1); assert.match(c.$('ch-final').textContent, /The final: Misty vs Ash\. Misty needs one win, Ash needs two\./); fight(c, 'Ash', 'Misty', 2, 1); assert.match(c.$('ch-final').textContent, /the next one decides it/); fight(c, 'Ash', 'Misty', 2, 1);
    assert.equal(c.$('ch-winner').textContent, 'Winner: Ash'); assert.equal(visible(c, 'ch-new'), false); assert.equal(visible(c, 'ch-leave-card'), false); assert.equal(log(c)[0], 'Ash 2-1 Misty: Misty is out, Ash wins'); assert.match(source(c), /\*\*Winner:\*\* Ash/); assert.match(source(c), /4\. \*\*Ash\*\* 2-0 Brock: Brock is out/);
    const t = [...c.document.querySelectorAll('#ch-view svg text')].map(x => x.textContent); assert.ok(t.includes('Winner: Ash') && t.includes('Ash') && t.some(x => /^Out: Misty, Brock/.test(x)));
  });

  test('points: one box follows the other until it is changed, ties are possible, and the result is checked', async () => {
    const c = await start({ kind: 'points', lock: 'auto' }); ask(c, 'Ash', 'Brock'); button(c, 'Enter result').click(); assert.equal(visible(c, 'ch-points'), true); const save = () => { fire(c, 'ch-form', 'submit'); return c.$('ch-problem').textContent; };
    assert.match(save(), /Choose who won/); type(c, 'ch-score-a', 2); assert.match(save(), /both scores/); type(c, 'ch-score-b', 1); assert.equal(c.$('ch-win').value, '0', 'the score says who won'); assert.match(save(), /Enter the points for both/); type(c, 'ch-points-a', 12); assert.equal(c.$('ch-points-b').value, '-12'); type(c, 'ch-points-b', -10); type(c, 'ch-points-a', 11); assert.equal(c.$('ch-points-b').value, '-10', 'it was typed, so it stays');
    c.$('ch-win').value = '1'; assert.match(save(), /do not match/); c.$('ch-win').value = '0'; assert.equal(save(), ''); assert.equal(log(c)[0], 'Ash (+11) 2-1 Brock (−10)'); ask(c, 'Misty', 'Gary'); button(c, 'Enter result').click(); type(c, 'ch-score-a', 1); type(c, 'ch-score-b', 1); assert.equal(c.$('ch-win').value, 'tie'); type(c, 'ch-points-b', 0); assert.equal(c.$('ch-points-a').value, '0'); assert.equal(save(), ''); assert.match(source(c), /1\. \*\*Ash\*\*: 41 \(1–0\)/); assert.match(source(c), /Misty\*\*: 30 \(0–1–0\)/);
    fight(c, 'Gary', 'Brock', 2, 0, 20); assert.match(H.toastText(c), /Brock is out/); assert.match(source(c), /\*\*Out:\*\* ~~Brock~~/); assert.equal([...c.$('ch-a').options].some(o => o.value === 'Brock'), false);
    // Without a score, and decided by the host
    ask(c, 'Ash', 'Misty'); button(c, 'Enter result').click(); c.$('ch-win').value = '1'; type(c, 'ch-points-a', -5); assert.equal(save(), ''); assert.equal(log(c)[0], 'Ash (−5) lost to Misty (+5)'); ask(c, 'Ash', 'Misty'); button(c, 'Enter result').click(); c.$('ch-how').value = 'W'; c.$('ch-win').value = '0'; type(c, 'ch-points-a', 5); type(c, 'ch-note', 'no show'); assert.equal(save(), ''); assert.match(log(c)[0], /\*W.*\(no show\)/);
  });

  test('a possession battle needs a winner', async () => {
    const c = await start({ lock: 'auto' }); ask(c, 'Ash', 'Brock'); button(c, 'Enter result').click(); assert.equal(visible(c, 'ch-points'), false); type(c, 'ch-score-a', 1); type(c, 'ch-score-b', 1); fire(c, 'ch-form', 'submit'); assert.match(c.$('ch-problem').textContent, /Someone has to win/); c.$('ch-how').value = 'F'; c.$('ch-win').value = '1'; fire(c, 'ch-form', 'submit'); assert.equal(c.$('ch-problem').textContent, ''); assert.match(log(c)[0], /\*F.*Brock.*Ash goes under Brock/);
  });

  test('correcting or removing something works out everything after it again', async () => {
    const c = await start({ lock: 'auto' }); fight(c, 'Ash', 'Brock', 2, 0); fight(c, 'Brock', 'Misty', 2, 0); fight(c, 'Gary', 'Brock', 2, 0); assert.equal(log(c)[0], 'Gary 2-0 Brock: Brock is out');
    c.document.querySelector('#ch-log [data-edit="0"]').click(); assert.match(c.$('ch-form-title').textContent, /Correct number 1: Ash vs Brock/); assert.equal(c.$('ch-score-a').value, '2'); type(c, 'ch-score-a', 0); type(c, 'ch-score-b', 2); fire(c, 'ch-form', 'submit'); assert.match(H.toastText(c), /Corrected/);
    assert.deepEqual(log(c).reverse(), ['Ash 0-2 Brock: Ash goes under Brock', 'Brock 2-0 Misty: Misty goes under Brock', 'Gary 2-0 Brock: Brock goes under Gary, with Ash and Misty, Gary had everyone, so they get an extra life and the others are free']);
    c.document.querySelector('#ch-log [data-remove="1"]').click(); assert.equal(log(c).length, 3, 'only after a second click'); c.document.querySelector('#ch-log [data-remove="1"]').click(); assert.equal(log(c).length, 2); assert.equal(log(c)[0], 'Gary 2-0 Brock: Brock goes under Gary, with Ash');
    const d = await start({ lock: 'auto' }); fight(d, 'Ash', 'Brock', 0, 2); fight(d, 'Gary', 'Misty', 2, 0); fight(d, 'Brock', 'Misty', 2, 0); d.document.querySelector('#ch-log [data-edit="1"]').click(); type(d, 'ch-score-a', 0); type(d, 'ch-score-b', 2); fire(d, 'ch-form', 'submit'); assert.equal(log(d)[0], 'Brock 2-0 Misty: Misty goes under Brock, with Gary, Brock had everyone, so they get an extra life and the others are free');
    const e = await start({ kind: 'points', from: 10, lock: 'auto' }); fight(e, 'Ash', 'Brock', 2, 0, 5); fight(e, 'Misty', 'Brock', 2, 0, 1); e.document.querySelector('#ch-log [data-edit="0"]').click(); type(e, 'ch-points-b', -10); fire(e, 'ch-form', 'submit'); assert.match(H.toastText(e), /1 later battle no longer counts/); assert.match(log(e)[0], /does not count: Brock was out/);
  });

  test('dropping out frees whoever was under them, and takes their challenges away', async () => {
    const c = await start({ lock: 'auto', players: ['Ash', 'Brock', 'Misty', 'Gary', 'Erika'] }); fight(c, 'Ash', 'Brock', 2, 0); ask(c, 'Ash', 'Misty'); ask(c, 'Gary', 'Erika'); c.$('ch-out').value = 'Ash'; c.$('ch-out-note').value = 'holiday'; fire(c, 'ch-leave', 'submit');
    assert.equal(log(c)[0], 'Ash dropped out (holiday): Brock is free'); assert.deepEqual(pending(c), ['Gary vs ErikaLocked in']); assert.match(source(c), /\*\*Out:\*\* ~~Ash~~/);
  });

  test('it opens again by itself, is in History next to the draws, and survives export and import', async () => {
    const c = await start({ lock: 'auto' }); fight(c, 'Ash', 'Brock', 2, 0); const saved = c.window.localStorage.getItem('pp-history'), id = stored(c)[0].id;
    const again = await boot({ storage: { 'pp-history': saved, 'pp-challenge': id } }); again.$('tab-challenge').click(); assert.deepEqual(log(again), ['Ash 2-0 Brock: Brock goes under Ash']);
    const other = await boot({ storage: { 'pp-history': saved } }); other.$('tab-challenge').click(); assert.equal(visible(other, 'ch-setup'), true); await H.hostDraw(other, { players: 'A\nB\nC' }); assert.equal(stored(other).length, 2, 'a draw does not disturb it'); other.$('btn-history').click(); assert.match(other.$('history-list').textContent, /CupOpen challenge, possession · 4 of 4 still in/);
    [...other.document.querySelectorAll('#history-list li')].find(li => li.dataset.id === id).querySelector('[data-action="open"]').click(); assert.equal(visible(other, 'ch-live'), true); assert.equal(visible(other, 'panel-challenge'), true); assert.equal(other.$('ch-title').textContent, 'Cup'); fight(other, 'Misty', 'Gary', 2, 0);
    const file = JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: stored(other) }); assert.deepEqual(plain(await again.window.eval('importHistory')(file)), { added: 1, known: 1, bad: 0 }); again.$('tab-challenge').click(); assert.equal(log(again).length, 2, 'the newer one is kept'); assert.deepEqual(plain(await other.window.eval('importHistory')(JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: JSON.parse(saved) }))), { added: 0, known: 1, bad: 0 }); assert.equal(stored(other).find(d => d.id === id).events.length, 2);
    other.$('btn-history').click(); const del = () => [...other.document.querySelectorAll('#history-list li')].find(li => li.dataset.id === id).querySelector('[data-action="delete"]'); del().click(); del().click(); other.$('btn-history-close').click(); other.$('tab-challenge').click(); assert.equal(visible(other, 'ch-setup'), true); assert.equal(stored(other).length, 1);
  });

  test('what another tab saved meanwhile is kept, and the Generate tab hands over its players', async () => {
    const c = await start({ lock: 'auto' }), all = stored(c); all[0].events = [battle('Misty', 'Gary')]; c.window.localStorage.setItem('pp-history', JSON.stringify(all)); fight(c, 'Ash', 'Brock', 2, 0); assert.equal(stored(c)[0].events.length, 2);
    const g = await boot(); type(g, 'gen-seeded', 'Ash'); type(g, 'gen-players', 'Brock\nMisty'); type(g, 'gen-tournament', 'Free for all'); g.$('btn-open-challenge').click(); assert.equal(g.$('ch-players').value, 'Ash\nBrock\nMisty'); assert.equal(g.$('ch-tournament').value, 'Free for all'); assert.equal(visible(g, 'panel-challenge'), true); assert.equal(g.$('gen-players').value, 'Brock\nMisty'); assert.equal(visible(g, 'progress'), false);
  });

  test('the post copies as Markdown and BBCode, a long one in parts for Discord, and awkward names stay whole', async () => {
    const odd = ['**x**', 'a: b', '[b]c', '<i>d</i>', '1. e'], c = await start({ players: odd, lock: 'auto' }); fight(c, '**x**', 'a: b', 2, 0); fight(c, '[b]c', '<i>d</i>', 2, 0); assert.ok(source(c).includes('\\*\\*x\\*\\*')); assert.equal(c.$('ch-preview').querySelector('i'), null); assert.ok(c.$('ch-preview').textContent.includes('<i>d</i>')); const md = await H.copyThrough(c, 'btn-copy-ch'); assert.equal(md, source(c));
    const s = c.document.querySelectorAll('#panel-challenge .fmt-select')[0]; s.value = 'bb'; s.dispatchEvent(new c.window.Event('change')); assert.match(await H.copyThrough(c, 'btn-copy-ch'), /\[HEADING=2\]Open challenge\[\/HEADING\][\s\S]*\[LIST=1\]/);
    const big = await boot(), names = Array.from({ length: 60 }, (_, i) => `Player number ${i}`); big.window.localStorage.setItem('pp-history', JSON.stringify([entry(names, names.slice(1).map((n, i) => battle(n, names[(i * 7) % 60 === i + 1 ? 0 : (i * 7) % 60], i % 2)))])); big.window.eval('openChallenge')('open-1767000000000-4f2a'); const parts = [...big.window.eval('postParts')('ch-preview')]; assert.ok(parts.length > 2 && parts.every(p => p.length <= 2000)); assert.ok(big.document.querySelectorAll('#ch-parts [data-part]').length === parts.length);
    for (const type_ of ['possession', 'points']) for (const n of [2, 3, 9, 40]) { const svg = c.window.eval('challengePicture')(page(c).call('cleanChallenge', entry(names.slice(0, n), [battle(names[0], names[1], 0, [10, -10])], { type: type_ }))), w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height')); for (const r of svg.querySelectorAll('rect')) { const v = k => Number(r.getAttribute(k) || 0); assert.ok(v('x') + v('width') <= w + 3 && v('y') + v('height') <= h + 1); } }
  });
});
