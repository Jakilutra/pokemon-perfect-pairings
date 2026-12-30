'use strict';
// King of the hill, gym challenge and gauntlet: the formats on the Challenges tab with rules of their own.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const rnd = mulberry32(3012), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const battle = (a, b, win = 0) => ({ a, b, r: { win, go: null, a: win ? 0 : 2, b: win ? 2 : 0, t: 0, how: '', at: 5, note: '' }, p: [0, 0] });
const entry = (type, players, events, more = {}) => ({ id: 'open-1767000000000-4f2a', type, players: players.join('\n'), events, pending: [], created: 1, updated: 1, ...more });
const run = (P, ...a) => P.call('challengeState', P.call('cleanChallenge', entry(...a))), names = n => Array.from({ length: n }, (_, i) => `p${i + 1}`), out = n => ({ out: n, at: 1, note: '' });
const visible = (c, id) => !c.$(id).classList.contains('hidden'), stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), problems = s => [...s.steps].map(x => x.problem), said = s => [...s.steps].map(x => [...x.said].join(', '));

describe('king of the hill', () => {
  test('the first battle or the list decides who starts, whoever beats the champion is the new one, and defences in a row win it', async () => {
    const P = page(await boot()), N = ['Ash', 'Brock', 'Misty']; let s = run(P, 'king', N, [battle('Ash', 'Brock', 1)]); assert.equal(s.king, 'Brock'); assert.equal(s.run, 0); assert.equal(run(P, 'king', N, [], { first: true }).king, 'Ash'); assert.equal(run(P, 'king', N, []).king, null);
    s = run(P, 'king', N, [battle('Brock', 'Ash', 1), battle('Misty', 'Ash', 1), battle('Brock', 'Ash', 1)], { first: true, wins: 3 }); assert.equal(s.champion, 'Ash'); assert.equal(s.table[0].best, 3); assert.equal(s.over, true); assert.equal(s.problem('Ash', 'Brock'), 'It is over.');
    s = run(P, 'king', N, [battle('Brock', 'Ash', 1), battle('Misty', 'Ash'), battle('Brock', 'Misty', 1), battle('Ash', 'Misty', 1)], { first: true, wins: 3 }); assert.equal(s.champion, null); assert.equal(s.run, 2, 'the count starts again with a new champion'); assert.equal(s.problem('Ash', 'Brock'), 'Misty is the champion, and has to be one of the two.');
    assert.equal(problems(run(P, 'king', N, [battle('Brock', 'Misty')], { first: true }))[0], 'Ash was the champion, and has to be one of the two.'); s = run(P, 'king', N, [...Array(30)].map(() => battle('Brock', 'Ash', 1)), { first: true }); assert.equal(s.champion, null, 'without a number it goes on');
  });
  test('a champion who drops out leaves the title open, and the last one left wins', async () => {
    const P = page(await boot()), N = ['Ash', 'Brock', 'Misty']; let s = run(P, 'king', N, [out('Ash')], { first: true }); assert.equal(s.king, null); assert.match(s.note, /next battle decides/); assert.equal(s.problem('Brock', 'Misty'), ''); assert.equal(run(P, 'king', N, [out('Ash'), out('Misty')], { first: true }).champion, 'Brock');
  });
  test('the open challenges are a queue for whoever is the champion', async () => {
    const P = page(await boot()), N = names(5), open = (events, pending, more) => [...P.call('openChallenges', P.call('cleanChallenge', entry('king', N, events, { pending: pending.map(([a, b]) => ({ a, b, locked: true, at: 1 })), ...more })))].map(x => `${x.a}>${x.b}`), q = [['p2', 'p1'], ['p3', 'p1'], ['p4', 'p1']];
    assert.deepEqual(open([], q, { first: true }), ['p2>p1', 'p3>p1', 'p4>p1']); assert.deepEqual(open([battle('p5', 'p1')], q, { first: true }), ['p2>p5', 'p3>p5', 'p4>p5']); assert.deepEqual(open([battle('p3', 'p1')], q, { first: true }), ['p2>p3', 'p4>p3'], 'the champion does not wait for themselves');
    assert.deepEqual(open([battle('p5', 'p1'), out('p3')], q, { first: true }), ['p2>p5', 'p4>p5']); assert.deepEqual(open([out('p1')], [['p2', 'p3'], ['p4', 'p1']], { first: true }), ['p2>p3']); assert.deepEqual(open([battle('p2', 'p1', 1)], q, { first: true, wins: 1 }), []);
  });
  test('2000 random ones against a second implementation', async () => {
    const P = page(await boot());
    for (let i = 0; i < 2000; i++) {
      const N = names(2 + R(6)), first = !!R(2), wins = R(5), events = [], reigns = []; let left = [...N], king = first ? N[0] : null, champion = null; if (king) reigns.push([king, 0]);
      for (let k = R(30); k > 0 && !champion; k--) {
        if (!R(15)) { const x = pick(left); left = left.filter(n => n !== x); events.push(out(x)); if (king === x) king = null; if (left.length === 1) champion = left[0]; continue; }
        const rival = pick(left.filter(n => n !== king)), other = king || pick(left.filter(n => n !== rival)), w = R(2); events.push(battle(rival, other, w)); const winner = w ? other : rival;
        if (winner === king) { if (++reigns.at(-1)[1] === wins) champion = king; } else { king = winner; reigns.push([king, 0]); }
      }
      const s = run(P, 'king', N, events, { first, wins }); assert.ok(problems(s).every(p => !p), problems(s).join()); assert.equal(s.champion, champion); if (!champion) assert.equal(s.king, king);
      if (!events.some(e => e.out)) for (const x of s.players.values()) { const own = reigns.filter(r => r[0] === x.name).map(r => r[1]); assert.deepEqual([x.titles, x.defences, x.best], [own.length, own.reduce((a, b) => a + b, 0), Math.max(0, ...own)]); }
    }
  });
});

describe('gauntlet', () => {
  test('the two lowest seeds meet, and the winner climbs to the top seed', async () => {
    const P = page(await boot()), N = ['One', 'Two', 'Three', 'Four'], at = e => run(P, 'gauntlet', N, e); let s = at([]); assert.deepEqual(plain(s.next), { low: 'Four', high: 'Three' }); assert.equal(s.problem('One', 'Two'), 'The next match is Four vs Three.');
    s = at([battle('Four', 'Three')]); assert.deepEqual(plain(s.next), { low: 'Four', high: 'Two' }); s = at([battle('Four', 'Three', 1), battle('Two', 'Three', 1), battle('Three', 'One')]); assert.equal(s.champion, 'Three'); assert.deepEqual([...s.table].map(x => [x.name, x.place]), [['Three', 1], ['One', 2], ['Two', 3], ['Four', 4]]);
    s = at([battle('Four', 'Three', 1), battle('Four', 'Two')]); assert.equal(problems(s)[1], 'Four was out.'); assert.equal(problems(at([battle('One', 'Two')]))[0], 'The match then was Four vs Three.');
    s = at([out('Four')]); assert.deepEqual(plain(s.next), { low: 'Three', high: 'Two' }); s = at([battle('Four', 'Three'), out('Two')]); assert.deepEqual(plain(s.next), { low: 'Four', high: 'One' }); assert.equal(at([battle('Four', 'Three'), out('One'), out('Two')]).champion, 'Four');
  });
  test('1000 random ones against a second implementation', async () => {
    const P = page(await boot());
    for (let i = 0; i < 1000; i++) {
      const N = names(2 + R(i % 50 ? 8 : 60)), events = [], line = [...N]; let count = 0;
      while (line.length > 1) { if (!R(12)) { const x = pick(line); line.splice(line.indexOf(x), 1); events.push(out(x)); continue; } const [up, low] = line.slice(-2), flip = R(2), lowWins = R(2); events.push(battle(flip ? up : low, flip ? low : up, flip === lowWins ? 1 : 0)); line.splice(-2, 2, flip === lowWins ? (flip ? low : up) : (flip ? up : low)); count++; }
      const s = run(P, 'gauntlet', N, events); assert.ok(problems(s).every(p => !p)); assert.equal(s.champion, line[0]); assert.equal(s.plan.length, count); assert.deepEqual([...s.players.values()].map(x => x.place).sort((a, b) => a - b), N.map((_, k) => k + 1));
    }
  });
});

describe('gym challenge', () => {
  const gyms = { leaders: 'Brock: Rock\nMisty: Water\nSurge' };
  test('a badge for every leader who is beaten, the first with all of them wins, and both have a record', async () => {
    const P = page(await boot()), N = ['Ash', 'Gary'], at = (e, more) => run(P, 'gym', N, e, { ...gyms, ...more }); let s = at([battle('Ash', 'Brock'), battle('Misty', 'Ash'), battle('Ash', 'Misty'), battle('Gary', 'Brock', 1)]);
    assert.deepEqual([...s.players.get('Ash').badges], ['Brock', 'Misty']); assert.deepEqual([...s.leaders].map(g => [g.name, g.gym, g.won, g.lost]), [['Brock', 'Rock', 1, 1], ['Misty', 'Water', 1, 1], ['Surge', '', 0, 0]]); assert.deepEqual(plain(s.players.get('Ash').met.get('Misty')), { won: 1, lost: 1 });
    assert.equal(s.problem('Ash', 'Brock'), 'Ash already has the badge of Brock.'); assert.equal(s.problem('Ash', 'Gary'), 'Choose a player and a gym leader.'); assert.equal(s.problem('Brock', 'Misty'), 'Choose a player and a gym leader.');
    s = at(['Brock', 'Misty', 'Surge'].map(g => battle('Ash', g))); assert.equal(s.champion, 'Ash'); assert.equal(s.over, false, 'Gary can still finish'); assert.equal(s.problem('Ash', 'Brock'), 'Ash has already finished.'); s = at([...['Brock', 'Misty', 'Surge'].flatMap(g => [battle('Ash', g), battle('Gary', g)])]); assert.equal(s.over, true); assert.deepEqual([...s.table].map(x => x.finished), [1, 2]);
    s = at([battle('Gary', 'Misty'), battle('Gary', 'Surge')], { needed: 2 }); assert.equal(s.champion, 'Gary'); s = at([battle('Ash', 'Brock', 1), battle('Ash', 'Brock', 1), battle('Ash', 'Brock')], { tries: 2 }); assert.equal(s.steps[2].problem, 'Ash had used all 2 attempts at the gym of Brock.');
  });
  test('a leader who leaves closes the gym, which can finish somebody, and a player who leaves is out', async () => {
    const P = page(await boot()), s = run(P, 'gym', ['Ash', 'Gary'], [battle('Ash', 'Brock'), battle('Ash', 'Misty'), out('Surge')], gyms); assert.equal(s.champion, 'Ash'); assert.match(said(s)[2], /the gym of Surge is closed, Ash finishes first/); assert.equal(s.problem('Gary', 'Surge'), 'Surge is out.');
    const t = run(P, 'gym', ['Ash', 'Gary'], [out('Ash'), battle('Ash', 'Brock')], gyms); assert.equal(problems(t)[1], 'Ash was out.'); assert.equal(run(P, 'gym', ['Ash'], [out('Ash')], gyms).note, 'Nobody can play on, and nobody has finished.');
  });
  test('1000 random ones against a second implementation', async () => {
    const P = page(await boot());
    for (let i = 0; i < 1000; i++) {
      const N = names(1 + R(6)), L = Array.from({ length: 1 + R(6) }, (_, k) => `g${k + 1}`), needed = R(2) ? 0 : 1 + R(L.length), tries = R(4), events = [], log = [];
      const badges = p => [...new Set(log.filter(x => x.p === p && x.won).map(x => x.g))], done = p => badges(p).length >= (needed || L.length), lost = (p, g) => log.filter(x => x.p === p && x.g === g && !x.won).length, order = [];
      for (let k = R(60); k > 0; k--) { const can = N.filter(p => !done(p)).flatMap(p => L.filter(g => !badges(p).includes(g) && (!tries || lost(p, g) < tries)).map(g => [p, g])); if (!can.length) break; const [p, g] = pick(can), won = !!R(2), flip = R(2); events.push(battle(flip ? g : p, flip ? p : g, won === !!flip ? 1 : 0)); log.push({ p, g, won }); if (done(p)) order.push(p); }
      const s = run(P, 'gym', N, events, { leaders: L.join('\n'), needed, tries }); assert.ok(problems(s).every(p => !p), problems(s).join()); assert.equal(s.champion, order[0] ?? null);
      for (const p of N) { const x = s.players.get(p); assert.deepEqual([...x.badges], badges(p)); assert.deepEqual([x.won, x.lost], [log.filter(l => l.p === p && l.won).length, log.filter(l => l.p === p && !l.won).length]); assert.equal(x.finished, order.indexOf(p) + 1); }
      for (const g of s.leaders) assert.deepEqual([g.won, g.lost], [log.filter(l => l.g === g.name && !l.won).length, log.filter(l => l.g === g.name && l.won).length]);
      assert.equal(s.over, !N.some(p => !done(p) && L.some(g => !badges(p).includes(g) && (!tries || lost(p, g) < tries))));
    }
  });
});

describe('open gauntlet', () => {
  test('2000 random ones against a second implementation, with players who leave and a queue', async () => {
    const P = page(await boot()); let early = 0;
    for (let i = 0; i < 2000; i++) {
      const N = names(2 + R(8)), events = [], went = []; let left = [...N], on = null;
      while (left.length > 1) {
        if (!R(9)) { const x = pick(left); left = left.filter(n => n !== x); went.push(x); events.push(out(x)); if (on === x) on = null; continue; }
        const rival = pick(left.filter(n => n !== on)), other = on || pick(left.filter(n => n !== rival)), [a, b] = R(2) ? [rival, other] : [other, rival], w = R(2), l = w ? a : b; events.push(battle(a, b, w)); on = w ? b : a; left = left.filter(n => n !== l); went.push(l);
      }
      const s = run(P, 'stay', N, events); assert.ok(problems(s).every(p => !p), problems(s).join()); assert.equal(s.champion, left[0]); assert.deepEqual([...s.table].map(x => x.name), [left[0], ...went.reverse()]); assert.deepEqual([...s.table].map(x => x.place), N.map((_, k) => k + 1));
      const cut = R(events.length), h = run(P, 'stay', N, events.slice(0, cut)); assert.equal(h.champion, null); assert.equal(h.waiting.length, h.left - (h.king ? 1 : 0)); const lost = [...h.table].find(x => x.out); if (lost && h.waiting.length) { early++; assert.match(h.problem(lost.name, h.waiting[0]), /is out/); } if (h.king && h.waiting.length > 1) assert.match(h.problem(h.waiting[0], h.waiting[1]), /has stayed on/);
      const played = events.slice(0, cut).filter(e => e.r); [...h.plan].slice(0, played.length).forEach((m, k) => { assert.deepEqual([m.low, m.high].sort(), [played[k].a, played[k].b].sort()); assert.equal(m.winner, played[k].r.win ? played[k].b : played[k].a); });
    }
    assert.ok(early > 500);
  });
});

describe('on the Challenges tab', () => {
  const fire = (c, id, e) => c.$(id).dispatchEvent(new c.window.Event(e, { bubbles: true, cancelable: true })), type = (c, id, v) => { if (typeof v === 'boolean') c.$(id).checked = v; else c.$(id).value = String(v); fire(c, id, 'input'); fire(c, id, 'change'); };
  const fill = async (kind, players, more = {}) => { const c = await boot(); c.$('tab-challenge').click(); type(c, 'ch-type', kind); type(c, 'ch-players', players.join('\n')); type(c, 'ch-lock', 'auto'); for (const [k, v] of Object.entries(more)) type(c, k, v); fire(c, 'ch-setup', 'submit'); return c; };
  const options = (c, id) => [...c.$(id).options].map(o => o.textContent), pending = c => [...c.document.querySelectorAll('#ch-pending li')].map(li => li.firstChild.textContent.replace('Locked in', '')), source = c => c.window.eval(`renderDoc(document.getElementById('ch-preview')._blocks, 'md')`);
  const ask = (c, a, b) => { c.$('ch-a').value = a; fire(c, 'ch-a', 'change'); c.$('ch-b').value = b; assert.equal(c.$('ch-b').value, b); fire(c, 'ch-new-form', 'submit'); }, enter = (c, x, y, i = 0) => { c.document.querySelectorAll('#ch-pending [data-result]')[i].click(); type(c, 'ch-score-a', x); type(c, 'ch-score-b', y); fire(c, 'ch-form', 'submit'); assert.equal(c.$('ch-problem').textContent, ''); };

  test('the tab is called Challenges', async () => { const c = await boot(); assert.equal(c.$('tab-challenge').textContent.trim(), 'Challenges'); assert.match(c.$('guide-steps').textContent, /Challenges tab: no pairings at all/); });
  test('points is what it starts with, and every type shows its own settings', async () => {
    const c = await boot(); c.$('tab-challenge').click(); assert.equal(c.$('ch-type').value, 'points'); const fields = ['ch-points-fields', 'ch-king-fields', 'ch-gym-fields', 'ch-lock-field'];
    for (const [t, on] of [['points', [1, 0, 0, 1]], ['possession', [0, 0, 0, 1]], ['king', [0, 1, 0, 1]], ['gym', [0, 0, 1, 1]], ['stay', [0, 0, 0, 1]]]) { type(c, 'ch-type', t); assert.deepEqual(fields.map(f => Number(visible(c, f))), on, t); } type(c, 'ch-type', 'king'); type(c, 'ch-wins', ''); assert.match(c.$('ch-setup-rules').textContent, /goes on until the host/);
  });
  test('gym challenge: players challenge leaders, and the picture has the leaders down the side and the players across', async () => {
    let c = await fill('gym', ['Ash', 'Gary']); assert.match(c.$('ch-setup-problem').textContent, /at least one gym leader/); type(c, 'ch-leaders', 'Ash: Rock\nMisty'); fire(c, 'ch-setup', 'submit'); assert.match(c.$('ch-setup-problem').textContent, /Ash is there twice\. A gym leader/); type(c, 'ch-leaders', 'Brock: Rock\nMisty'); type(c, 'ch-needed', 3); fire(c, 'ch-setup', 'submit'); assert.match(c.$('ch-setup-problem').textContent, /up to 2/); type(c, 'ch-needed', ''); fire(c, 'ch-setup', 'submit');
    assert.deepEqual(options(c, 'ch-a'), ['Ash', 'Gary']); assert.deepEqual(options(c, 'ch-b'), ['Brock (Rock)', 'Misty']); ask(c, 'Ash', 'Brock'); enter(c, 2, 1); assert.match(H.toastText(c), /Ash earns the badge of Brock, 1 of 2/); ask(c, 'Gary', 'Brock'); enter(c, 0, 2); ask(c, 'Ash', 'Misty'); enter(c, 2, 0);
    assert.equal(c.$('ch-winner').textContent, 'First to finish: Ash'); assert.equal(visible(c, 'ch-new'), true); assert.match(source(c), /^## Gym challenge/); assert.match(source(c), /- \*\*Brock\*\* \(Rock\): 1–1\n- \*\*Misty\*\*: 0–1/); assert.match(source(c), /1\. \*\*Ash\*\*: 2 badges \(2–0\), finished first\. Beat Brock and Misty\n2\. \*\*Gary\*\*: 0 badges \(0–1\)/);
    const t = [...c.document.querySelectorAll('#ch-view svg text')], y = n => Number(t.find(e => e.textContent === n).getAttribute('y')), x = n => Number(t.find(e => e.textContent === n).getAttribute('x')); assert.ok(y('Brock') < y('Misty') && x('Brock') === x('Misty')); assert.ok(x('Ash') < x('Gary') && y('Ash') === y('Gary'));
    assert.ok(options(c, 'ch-out').includes('Misty')); c.$('ch-out').value = 'Misty'; fire(c, 'ch-leave', 'submit'); assert.match(source(c), /~~\*\*Misty\*\*~~|\*\*~~Misty~~\*\*/);
  });
  test('king of the hill: only the champion can be challenged, and the queue moves on', async () => {
    const c = await fill('king', names(4), { 'ch-first': true, 'ch-wins': 2 }); assert.deepEqual(options(c, 'ch-a'), ['p2', 'p3', 'p4']); assert.deepEqual(options(c, 'ch-b'), ['p1']); ask(c, 'p2', 'p1'); ask(c, 'p3', 'p1'); assert.deepEqual(pending(c), ['p2 vs p1', 'p3 vs p1']); enter(c, 2, 0); assert.deepEqual(pending(c), ['p3 vs p2']); assert.match(c.$('ch-count').textContent, /p2 has the title, not defended yet/);
    enter(c, 0, 2); ask(c, 'p1', 'p2'); enter(c, 1, 2); assert.equal(c.$('ch-winner').textContent, 'Winner: p2'); assert.match(source(c), /1\. \*\*p2\*\*: 3–0, 1 title, 2 defences, at most 2 in a row/);
    c.document.querySelector('#ch-log [data-edit="2"]').click(); type(c, 'ch-score-a', 2); type(c, 'ch-score-b', 1); c.$('ch-win').value = '0'; fire(c, 'ch-form', 'submit'); assert.equal(visible(c, 'ch-winner'), false); assert.match(c.$('ch-count').textContent, /p1 has the title/);
  });
  test('a result never lands on another battle when the list changes under an open form', async () => {
    // Another tab takes one of the challenges away. Whether this page has heard of it yet or not, the form follows its own battle, or closes if that is the one that is gone.
    for (const told of [false, true]) for (const gone of [0, 1]) {
      const c = await fill('points', names(5)), tell = () => { const e = new c.window.Event('storage'); e.key = 'pp-history'; c.window.dispatchEvent(e); }; ask(c, 'p1', 'p2'); ask(c, 'p3', 'p4'); ask(c, 'p1', 'p5'); c.document.querySelectorAll('#ch-pending [data-result]')[1].click(); assert.match(c.$('ch-form-title').textContent, /p3 vs p4/); type(c, 'ch-score-a', 2); type(c, 'ch-score-b', 0); type(c, 'ch-points-a', 10);
      const all = stored(c); all[0].pending.splice(gone, 1); c.window.localStorage.setItem('pp-history', JSON.stringify(all)); if (told) tell(); if (!gone || !told) fire(c, 'ch-form', 'submit');
      if (gone) { assert.deepEqual(stored(c)[0].events, []); assert.match(H.toastText(c), /changed while you were entering/); assert.deepEqual(pending(c), ['p1 vs p2', 'p1 vs p5']); } else { assert.deepEqual(stored(c)[0].events.map(e => [e.a, e.b, e.r.win, e.p[0]]), [['p3', 'p4', 0, 10]]); assert.deepEqual(pending(c), ['p1 vs p5']); }
      assert.equal(visible(c, 'ch-form'), false);
    }
    // In one tab: somebody ahead in the queue drops out, and then the one whose result is being entered
    const c = await fill('king', names(4), { 'ch-first': true }); for (const n of ['p2', 'p3', 'p4']) ask(c, n, 'p1'); c.document.querySelectorAll('#ch-pending [data-result]')[1].click(); type(c, 'ch-score-a', 2); const leave = n => { c.$('ch-out').value = n; fire(c, 'ch-leave', 'submit'); }; leave('p2'); assert.match(c.$('ch-form-title').textContent, /p3 vs p1/); assert.equal(visible(c, 'ch-form'), true); assert.equal(c.$('ch-score-a').value, '2'); leave('p3'); assert.equal(visible(c, 'ch-form'), false); assert.deepEqual(pending(c), ['p4 vs p1']);
    // Correcting an older one: another tab took something out before it, so its number means another battle now
    const d = await fill('points', names(4)); for (const [a, b] of [['p1', 'p2'], ['p3', 'p4'], ['p1', 'p3']]) { ask(d, a, b); d.document.querySelector('#ch-pending [data-result]').click(); type(d, 'ch-score-a', 2); type(d, 'ch-score-b', 0); type(d, 'ch-points-a', 5); fire(d, 'ch-form', 'submit'); }
    d.document.querySelector('#ch-log [data-edit="1"]').click(); type(d, 'ch-score-a', 2); type(d, 'ch-score-b', 1); const all = stored(d); all[0].events.shift(); d.window.localStorage.setItem('pp-history', JSON.stringify(all)); fire(d, 'ch-form', 'submit'); assert.deepEqual(stored(d)[0].events, all[0].events); assert.match(H.toastText(d), /changed while you were entering/);
  });
  test('a gauntlet in the order of the list that was started before: the next match is there by itself, also after a correction', async () => {
    const c = await boot(); c.window.localStorage.setItem('pp-history', JSON.stringify([entry('gauntlet', ['One', 'Two', 'Three'], [], { pending: [{ a: 'Three', b: 'Two', locked: true, at: 0 }] })])); c.$('tab-challenge').click(); c.window.eval('openChallenge')('open-1767000000000-4f2a'); assert.deepEqual(pending(c), ['Three vs Two']); assert.equal(visible(c, 'ch-new-form'), false); assert.equal(c.document.querySelector('#ch-pending [data-drop]'), null); enter(c, 2, 0); assert.deepEqual(pending(c), ['Three vs One']); c.document.querySelector('#ch-log [data-edit="0"]').click(); type(c, 'ch-score-a', 0); type(c, 'ch-score-b', 2); c.$('ch-win').value = '1'; fire(c, 'ch-form', 'submit'); assert.deepEqual(pending(c), ['Two vs One']);
    assert.match(source(c), /1\. ~~Three~~ 0-2 \*\*Two\*\*\n2\. Two vs One \(to be played\)/); enter(c, 2, 1); assert.equal(c.$('ch-winner').textContent, 'Winner: Two'); assert.deepEqual(stored(c)[0].pending, []); c.$('btn-history').click(); assert.match(c.$('history-list').textContent, /Gauntlet · Two won/);
  });
  test('open gauntlet: the winner stays on for whoever comes forward next, and everyone gets one try', async () => {
    const c = await fill('stay', names(4)); assert.match(c.$('ch-rules').textContent, /winner stays on.*one try/s); ask(c, 'p1', 'p2'); assert.equal(visible(c, 'ch-new-form'), true); enter(c, 0, 2); assert.match(c.$('ch-count').textContent, /p2 is on, 2 still to come/); assert.deepEqual(options(c, 'ch-a'), ['p3', 'p4'], 'whoever lost is out'); assert.deepEqual(options(c, 'ch-b'), ['p2']);
    ask(c, 'p4', 'p2'); ask(c, 'p3', 'p2'); assert.deepEqual(pending(c), ['p4 vs p2', 'p3 vs p2']); enter(c, 2, 1); assert.deepEqual(pending(c), ['p3 vs p4'], 'the next one meets whoever is on now'); assert.match(source(c), /^## Open Gauntlet[\s\S]*\*\*On now:\*\* p4, 1 win *\n\*\*Still to come:\*\* p3[\s\S]*1\. ~~p1~~ 0-2 \*\*p2\*\*\n2\. ~~p2~~ 1-2 \*\*p4\*\*/); assert.match(c.$('ch-view').textContent, /Still to come: p3/);
    enter(c, 0, 2); assert.equal(c.$('ch-winner').textContent, 'Winner: p4'); assert.deepEqual(stored(c)[0].pending, []); assert.doesNotMatch(source(c), /On now/); c.$('btn-history').click(); assert.match(c.$('history-list').textContent, /Open Gauntlet · p4 won/);
    const d = await fill('stay', names(3)); ask(d, 'p1', 'p2'); d.$('ch-out').value = 'p3'; fire(d, 'ch-leave', 'submit'); enter(d, 2, 0); assert.equal(d.$('ch-winner').textContent, 'Winner: p1');
    const t = await boot(); assert.deepEqual([...t.$('ch-type').options].map(o => o.textContent.split(':')[0]), ['Points', 'Possession', 'King of the hill', 'Gym challenge', 'Open Gauntlet']); assert.equal(t.$('btn-gauntlet'), null); assert.ok([...t.$('ann-format').options].some(o => o.textContent === 'Gauntlet'));
  });
  test('damaged files, pictures of every size, and what was saved before', async () => {
    const P = page(await boot()), clean = (t, more, n = 3) => P.call('cleanDraw', entry(t, names(n), [], more)); assert.equal(clean('gym', {}), null); assert.equal(clean('gym', { leaders: 'p1' }), null); assert.equal(clean('gym', { leaders: names(41).map(x => `g${x}`).join('\n') }), null); assert.deepEqual(plain(clean('king', { wins: 1e9, first: 'yes' })).wins, 0); assert.equal(clean('king', { first: 'yes' }).first, false); assert.equal(clean('gym', { leaders: 'g', needed: 7, tries: -1 }).needed, 0); assert.equal(clean('nonsense').type, 'possession'); assert.equal(P.call('cleanDraw', entry('king', names(2), [{ ...battle('p1', 'p2'), r: { ...battle('p1', 'p2').r, win: null, a: 1, b: 1 } }])).events.length, 0);
    for (const t of ['king', 'stay', 'gauntlet', 'gym', 'points', 'possession']) for (const n of [2, 5, 40]) { const d = clean(t, { leaders: 'Brock: A very long description of what this gym plays today\nMisty' }, n), svg = P.call('challengePicture', d), w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height')); assert.ok(P.call('renderDoc', P.call('challengeDoc', d), 'bb').length > 50); for (const r of svg.querySelectorAll('rect')) { const v = k => Number(r.getAttribute(k) || 0); assert.ok(v('x') >= 0 && v('x') + v('width') <= w + 3 && v('y') + v('height') <= h + 1, `${t} ${n}`); } }
  });
});
