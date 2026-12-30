'use strict';
// Results: brackets that fill in, standings, and a bracket made from the groups. Nothing here may change a draw or how it verifies.
const { describe, test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, plain, mulberry32, SEED, TS } = H;

let ctx, P;
before(async () => { ctx = await boot(); P = H.page(ctx); });
after(H.closeAll);
afterEach(() => H.closeOld(5));

const names = (n, p = 'P') => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const result = (win, a, b, more) => ({ win, go: null, a, b, t: 0, how: '', at: 0, note: '', ...more });
const untimed = all => Object.fromEntries(Object.entries(all).map(([k, r]) => [k, { ...r, at: 0 }]));
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history'));
const matchOf = (c, key) => c.document.querySelector(`#play-view [data-match="${key}"]`);
const click = (c, el) => el.dispatchEvent(new c.window.MouseEvent('click', { bubbles: true }));
const dialogOpen = c => !c.$('match-dialog').classList.contains('hidden');
// Enters a result the way a host does: click the match, then the score under the winner's name ("Ann wins 2–1").
// Each button shows the score in the order of the two players, so the second player's win reads "1–2, Bob wins"
function enter(c, key, label) {
  click(c, matchOf(c, key));
  assert.ok(dialogOpen(c), `match ${key} opens`);
  if (/, no score$/.test(label)) label = `Wins, battles unknown: ${label.slice(0, -15)}`;
  const [, who, x, y] = label.match(/^(.+) wins (\d+)–(\d+)$/) || [];
  const b = [...c.document.querySelectorAll('#match-sides button')].find(el => [label, `${x}–${y}, ${who} wins`, `${y}–${x}, ${who} wins`].includes(el.getAttribute('aria-label')));
  assert.ok(b, `no "${label}" for match ${key}`);
  click(c, b);
  assert.equal(dialogOpen(c), false);
}
async function drawn(setup) {
  const c = await boot(), d = await H.hostDraw(c, setup);
  c.$('btn-to-play').click();
  return { c, d };
}

describe('brackets fill in', () => {
  test('random tournaments of 2 to 40 players end with the player who won every match', async () => {
    const rnd = mulberry32(41);
    for (const n of [2, 3, 4, 5, 7, 8, 13, 16, 25, 40]) {
      const { pairs } = await P.call('computeDeterministicPairings', SEED, [], names(n), { version: 2, fcfs: 1 });
      let results = {};
      const wins = new Map(names(n).map(x => [x, 0])), out = new Set();
      for (;;) {
        const open = P.call('bracketRounds', pairs, results).flat().filter(m => m.known && !m.result);
        if (!open.length) break;
        const m = open[Math.floor(rnd() * open.length)], w = rnd() < 0.5 ? 0 : 1;
        for (const s of m.sides) assert.ok(!out.has(s), 'nobody plays on after losing');
        wins.set(m.sides[w], wins.get(m.sides[w]) + 1); out.add(m.sides[1 - w]);
        results = P.call('changeBracket', pairs, results, m.key, [w, w ? 0 : 2, w ? 2 : 0]).results;
      }
      const rounds = P.call('bracketRounds', pairs, results);
      assert.equal(Object.keys(results).length, n - 1, 'every match but the byes, once');
      assert.equal(rounds.at(-1)[0].winner, names(n).find(x => !out.has(x)));
      assert.equal(out.size, n - 1);
    }
  });

  test('changing who goes through removes the later results on that path, and only those', async () => {
    const { pairs } = await P.call('computeDeterministicPairings', SEED, [], names(8), { version: 2, fcfs: 1 }), change = (r, k, v) => plain(P.call('changeBracket', pairs, r, k, v));
    const all = Object.fromEntries(['1.1', '1.2', '1.3', '1.4', '2.1', '2.2', '3.1'].map(k => [k, [0, 2, 1]]));
    const other = change(all, '1.3', [1, 0, 2]);
    assert.deepEqual(other.cleared, ['2.2', '3.1']);
    assert.deepEqual(Object.keys(other.results).sort(), ['1.1', '1.2', '1.3', '1.4', '2.1']);
    assert.deepEqual(change(all, '1.3', [0, 2, 0]).cleared, [], 'another score with the same winner changes nothing else');
    assert.deepEqual(change(all, '1.3', null).cleared, ['2.2', '3.1']);
    assert.deepEqual(change(all, '3.1', [1]).cleared, []);
  });
});

describe('standings', () => {
  // Builds a group in which each pair meets once, from "winner loser [score]" lines
  const group = (players, lines) => {
    const rounds = lines.map(l => ({ matches: [l.split(' ').slice(0, 2)], rest: null })), results = {};
    lines.forEach((l, i) => { const s = l.split(' ')[2]; results[`A.${i + 1}.1`] = s ? [0, ...s.split('-').map(Number)] : [0]; });
    return [{ letter: 'A', players, rounds }, results];
  };
  const table = (g, r, order) => plain(P.call('standings', g, r, order, P.get('FIRST_RANKING'))).table.map(x => `${x.pos}${x.level ? '=' : ''} ${x.name} ${x.won}-${x.lost} ${x.battlesWon - x.battlesLost}`);

  test('wins first, then the match between two level players, even against the battle difference', () => {
    // Ann and Bob both win two; Ann beat Bob, while Bob has the better battle difference
    assert.deepEqual(table(...group(['Ann', 'Bob', 'Cy', 'Dee'], ['Ann Bob 2-1', 'Bob Cy 2-0', 'Bob Dee 2-0', 'Ann Cy 2-1', 'Dee Ann 2-0', 'Cy Dee 2-1'])),
      ['1 Ann 2-1 0', '2 Bob 2-1 3', '3 Cy 1-2 -2', '4 Dee 1-2 -1']);
  });

  test('three players who beat each other in a circle go by battle difference', () => {
    assert.deepEqual(table(...group(['Ann', 'Bob', 'Cy', 'Dee'], ['Ann Bob 2-0', 'Bob Cy 2-1', 'Cy Ann 2-1', 'Ann Dee 2-0', 'Bob Dee 2-0', 'Cy Dee 2-0'])),
      ['1 Ann 2-1 3', '2 Cy 2-1 2', '3 Bob 2-1 1', '4 Dee 0-3 -6']);
  });

  test('when that separates only some of them, the rest are compared again among themselves', () => {
    // A circle again: Ann has the best difference, Bob and Cy are level on it, and Bob beat Cy
    const lines = ['Ann Bob 2-0', 'Bob Cy 2-1', 'Cy Ann 2-1', 'Ann Dee 2-0', 'Bob Dee 2-0', 'Cy Dee 2-1'];
    assert.deepEqual(table(...group(['Dee', 'Cy', 'Bob', 'Ann'], lines)), ['1 Ann 2-1 3', '2 Bob 2-1 1', '3 Cy 2-1 1', '4 Dee 0-3 -5']);
  });

  test('players level on everything share a place until the host decides', () => {
    const [g, r] = group(['Ann', 'Bob', 'Cy'], ['Ann Bob', 'Bob Cy', 'Cy Ann']);
    assert.deepEqual(table(g, r), ['1= Ann 1-1 0', '1= Bob 1-1 0', '1= Cy 1-1 0']);
    assert.deepEqual(table(g, r, ['Cy', 'Ann', 'Bob']), ['1 Cy 1-1 0', '2 Ann 1-1 0', '3 Bob 1-1 0']);
    assert.deepEqual(table(g, r, ['Cy']), ['1= Ann 1-1 0', '1= Bob 1-1 0', '1= Cy 1-1 0'], 'half a decision is none');
  });

  test('the order never depends on how players are listed, and never puts fewer wins ahead (300 random groups)', () => {
    const rnd = mulberry32(8);
    for (let i = 0; i < 300; i++) {
      const players = names(3 + Math.floor(rnd() * 6)), lines = [];
      players.forEach((a, x) => players.slice(x + 1).forEach(b => { if (rnd() < 0.9) lines.push(`${rnd() < 0.5 ? `${a} ${b}` : `${b} ${a}`} 2-${Math.floor(rnd() * 2)}`); }));
      const [g, r] = group(players, lines), t = plain(P.call('standings', g, r)).table, key = rows => rows.map(x => `${x.pos}${x.name}`).sort().join();
      assert.equal(key(plain(P.call('standings', { ...g, players: [...players].reverse() }, r)).table), key(t));
      t.forEach((x, k) => { if (k) assert.ok(t[k - 1].won >= x.won); });
      assert.equal(t.reduce((s, x) => s + x.battlesWon - x.battlesLost, 0), 0);
    }
  });
});

describe('the Results tab', () => {
  test('says what to do without a draw', async () => {
    const c = await boot();
    c.$('tab-play').click();
    assert.match(c.$('play-empty').textContent, /Generate one, or open one from History/);
    assert.ok(c.$('play-body').classList.contains('hidden'));
  });

  test('a bracket: click a match, pick a score, and the winner moves on, to the end', async () => {
    const { c } = await drawn({ players: names(4).join('\n') });
    assert.equal(c.$('play-count').textContent, '0 of 3 matches processed');
    assert.equal(matchOf(c, '2.1'), null, 'the final has no players yet');
    const sides = key => P.call('bracketRounds', c.window.eval('lastDraw.pairs'), stored(c)[0].results).flat().find(m => m.key === key).sides;
    const [a, b] = sides('1.1'), [x] = sides('1.2');
    enter(c, '1.1', `${b} wins 2–1`);
    assert.deepEqual(untimed(stored(c)[0].results), { '1.1': result(1, 1, 2) });
    assert.ok(Math.abs(stored(c)[0].results['1.1'].at - Date.now() / 1000) < 60, 'and when');
    assert.equal(matchOf(c, '1.1').getAttribute('aria-label'), `Round 1: ${b} beat ${a} 2–1`);
    assert.equal(c.document.activeElement, matchOf(c, '1.1'), 'focus returns to the match');
    enter(c, '1.2', `${x} wins, no score`);
    enter(c, '2.1', `${b} wins 2–0`);
    assert.equal(c.$('play-winner').textContent, `Winner: ${b}`);
    assert.equal(c.$('play-count').textContent, '3 of 3 matches processed: 3 played, 3 completed');
    assert.match([...c.document.querySelectorAll('#progress-steps li')].at(-1).textContent, /Played \(done\)/);
    // The other semifinalist after all: the final never happened
    enter(c, '1.1', `${a} wins 2–0`);
    assert.match(H.toastText(c), /1 later result on that path was removed/);
    assert.equal(c.$('play-winner').classList.contains('hidden'), true);
    assert.deepEqual(Object.keys(stored(c)[0].results), ['1.1', '1.2']);
  });

  test('other scores, removing a result, and scores that make no sense', async () => {
    const { c } = await drawn({ players: names(4).join('\n') });
    const type = (a, b) => { c.$('match-a').value = a; c.$('match-b').value = b; c.$('match-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true })); };
    click(c, matchOf(c, '1.1'));
    type('2', '2');
    assert.match(c.$('match-problem').textContent, /Choose who goes through/, 'a tie does not settle a bracket match');
    type('1.5', '1'); assert.match(c.$('match-problem').textContent, /whole numbers/);
    type('6', '4');
    assert.deepEqual(untimed(stored(c)[0].results), { '1.1': result(0, 6, 4) });
    click(c, matchOf(c, '1.1'));
    assert.equal(c.$('match-a').value, '6');
    c.$('match-dialog').dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(dialogOpen(c), false);
    assert.deepEqual(untimed(stored(c)[0].results), { '1.1': result(0, 6, 4) }, 'Escape changes nothing');
    click(c, matchOf(c, '1.1')); c.$('match-clear').click();
    assert.deepEqual(stored(c)[0].results, {});
    matchOf(c, '1.2').dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.ok(dialogOpen(c), 'works from the keyboard');
  });

  test('"First to x wins" sets the scores on offer and is remembered with the draw', async () => {
    const { c } = await drawn({ players: names(4).join('\n') });
    const offered = () => { click(c, matchOf(c, '1.1')); const t = [...c.$('match-sides').querySelectorAll('button')].map(b => b.textContent); c.$('match-cancel').click(); return t.join(' '); };
    const U = 'Wins, battles unknown';
    assert.equal(c.$('play-best-of').selectedOptions[0].textContent, 'First-to-2-wins (~best of 3)');
    assert.deepEqual([...c.$('play-best-of').options].map(o => o.textContent).filter((_, i) => i !== 1), ['First-to-1-win (~best of 1)', 'First-to-3-wins (~best of 5)', 'First-to-4-wins (~best of 7)', 'First-to-5-wins (~best of 9)', 'First-to-6-wins (~best of 11)', 'First-to-7-wins (~best of 13)', 'First-to-8-wins (~best of 15)', 'First-to-9-wins (~best of 17)', 'First-to-10-wins (~best of 19)', 'First-to-11-wins (~best of 21)']);
    assert.equal(offered(), `2–0 2–1 ${U} 0–2 1–2 ${U}`);
    for (const [n, text] of [['1', '1–0 0–1'], ['21', `${Array.from({ length: 11 }, (_, i) => `11–${i}`).join(' ')} ${U} ${Array.from({ length: 11 }, (_, i) => `${i}–11`).join(' ')} ${U}`], ['5', `3–0 3–1 3–2 ${U} 0–3 1–3 2–3 ${U}`]]) {
      c.$('play-best-of').value = n; c.$('play-best-of').dispatchEvent(new c.window.Event('change'));
      assert.equal(offered(), text);
    }
    assert.equal(stored(c)[0].bestOf, 5);
  });

  test('groups: the table ranks as results come in, and level players are put in order by the host', async () => {
    const { c } = await drawn({ format: 'rr', players: 'Ann\nBob\nCy' });
    const rows = () => [...c.document.querySelectorAll('#play-view tbody tr')].map(tr => tr.querySelector('th').textContent + ' ' + [...tr.querySelectorAll('td')].slice(3).filter((_, i) => i === 0 || i === 5).map(t => t.textContent).join(' '));
    const beat = { Ann: 'Bob', Bob: 'Cy', Cy: 'Ann' };   // a circle
    for (const m of [...c.document.querySelectorAll('#play-view button[data-match]')]) {
      const [a, b] = m.getAttribute('aria-label').match(/: (\w+) vs (\w+)/).slice(1);
      enter(c, m.dataset.match, `${beat[a] === b ? a : b} wins 2–1`);
    }
    assert.deepEqual(rows(), ['1=Ann 1–1 0', '1=Bob 1–1 0', '1=Cy 1–1 0']);
    const first = [...c.document.querySelectorAll('#play-view [data-order]')].find(b => b.textContent === 'Cy');
    assert.match(first.closest('div.space-y-2').textContent, /Ann, Bob and Cy are level on everything/);
    click(c, first);
    assert.deepEqual(rows(), ['1Cy 1–1 0', '2=Ann 1–1 0', '2=Bob 1–1 0'], 'the others are still level');
    assert.match(c.$('stage-problem').textContent, /level in group A/); click(c, [...c.document.querySelectorAll('#play-view [data-order]')].find(b => b.textContent === 'Bob')); assert.deepEqual(rows(), ['1Cy 1–1 0', '2Bob 1–1 0', '3Ann 1–1 0']);
    assert.equal(c.$('play-winner').textContent, 'Winner: Cy');
    assert.match(c.$('btn-stage').disabled ? 'off' : 'on', /on/);
  });

  test('results are saved with the draw, reopen with it, and travel in an exported file', async () => {
    const { c } = await drawn({ players: names(6).join('\n') });
    const key = c.document.querySelector('#play-view [data-match]').dataset.match;
    click(c, matchOf(c, key)); click(c, c.document.querySelector('#match-sides button'));
    const [saved] = stored(c);
    assert.equal(Object.keys(saved.results).length, 1);
    const later = await boot({ storage: { 'pp-history': JSON.stringify([saved]) } });
    later.$('btn-history').click();
    assert.match(later.$('history-list').textContent, /1 result/);
    later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => !later.$('panel-play').classList.contains('hidden'), { message: 'a draw under way opens on its results' });
    assert.match(matchOf(later, key).getAttribute('aria-label'), /beat|won/);
    // A second device that has the same draw, without results
    const other = await boot({ storage: { 'pp-history': JSON.stringify([{ ...saved, results: {} }]) } });
    await H.page(other).call('importHistory', JSON.stringify({ app: 'pokemon-perfect-pairings', draws: [saved] }));
    assert.deepEqual(stored(other)[0].results, saved.results);
    // but results that are already there stay
    await H.page(other).call('importHistory', JSON.stringify({ app: 'pokemon-perfect-pairings', draws: [{ ...saved, results: { [key]: [1 - saved.results[key].win] } }] }));
    assert.deepEqual(stored(other)[0].results, saved.results);
  });

  test('damaged results in a file are dropped, never shown', () => {
    const clean = r => plain(P.call('cleanResults', r));
    assert.deepEqual(clean({ '1.1': [0, 2, 1], 'A.2.1': [1], '1.2': [0, 1, 2], '1.3': [2], '1.4': [0, 2], '1.5': [0, 100, 1], '1.6': 'x', '0.1': [0], '<b>': [0], 'Q.1.1': [0], '1.7': [0, 2, 2], '1.8': [0, '2', '1'], constructor: [0] }), { '1.1': result(0, 2, 1), 'A.2.1': result(1, null, null) });
    for (const x of [null, [], 'x', 5]) assert.deepEqual(clean(x), {});
    assert.deepEqual(plain(P.call('cleanOrder', { A: ['x'], Z: ['x'], B: [1], C: 'x' })), { A: ['x'] });
  });

  test('hostile names stay text, in the tab, the dialog, the picture and the post', async () => {
    const evil = '<img src=x onerror=alert(1)>', players = [evil, '[B]x[/B]', '**y**', 'Team vs. Me'].join('\n');
    for (const setup of [{ players }, { format: 'rr', players }]) {
      const { c } = await drawn(setup);
      for (const m of [...c.document.querySelectorAll('#play-view [data-match]')].map(x => x.dataset.match)) { click(c, matchOf(c, m)); assert.equal(c.$('match-dialog').querySelectorAll('img').length, 0); click(c, c.document.querySelector('#match-sides button')); }
      assert.equal(c.$('panel-play').querySelectorAll('img, script').length, 0);
      assert.equal(c.window.eval('currentPicture()').querySelectorAll('img, script').length, 0);
      assert.ok(c.$('panel-play').textContent.includes(evil));
    }
  });
});

describe('results and the draw stay apart', () => {
  test('entering results changes neither the posts, the fingerprints nor the picture of the draw', async () => {
    for (const setup of [{ players: names(8).join('\n') }, { format: 'rr', groups: 2, players: names(8).join('\n') }]) {
      const { c, d } = await drawn(setup), id = stored(c)[0].id;
      c.$('tab-generate').click();
      const picture = c.window.eval('currentPicture()').outerHTML;
      c.$('tab-play').click();
      for (const m of [...c.document.querySelectorAll('#play-view [data-match]')].map(x => x.dataset.match)) { click(c, matchOf(c, m)); click(c, c.document.querySelector('#match-sides button')); }
      assert.notEqual(c.window.eval('currentPicture()').outerHTML, picture, 'the picture on the Results tab has them');
      c.$('tab-generate').click();
      assert.equal(c.window.eval('currentPicture()').outerHTML, picture);
      assert.equal(await H.copyThrough(c, 'btn-copy-results'), d.resultsPost);
      assert.equal(stored(c)[0].id, id);
      // A results post pasted along with the others does not confuse the check
      c.$('tab-play').click();
      const results = await H.copyThrough(c, 'btn-copy-play');
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost, results]))).banner, /VERIFIED/);
    }
  });

  test('the results post lists standings and scores, in both formats, and splits for Discord', async () => {
    const { c } = await drawn({ format: 'rr', groups: 8, players: names(48, 'Player ').join('\n') });
    for (const key of [...c.document.querySelectorAll('#play-view [data-match]')].map(x => x.dataset.match).slice(0, 40)) { click(c, matchOf(c, key)); click(c, c.document.querySelector('#match-sides button')); }
    const md = await H.copyThrough(c, 'btn-copy-play');
    assert.match(md, /^## Results so far/);
    assert.match(md, /\*\*Group A, standings\*\*\n\n1\. Player \d+: \d–\d \(SP \d+, BP \d+, Set % [\d.]+%, Battle % [\d.]+%, Diff [+−]?\d+\)/);
    assert.match(md, /- \\\[\d+\.0\\\] \*\*Player \d+\*\* 2-0 Player \d+/);
    assert.match(md, /- Player \d+ vs Player \d+ \(to be played\)/);
    const parts = [...c.$('play-parts').querySelectorAll('[data-part]')];
    assert.ok(parts.length > 1);
    for (const b of parts) { const n = c.copied.length; b.click(); await H.waitFor(() => c.copied.length > n); assert.ok(c.copied.at(-1).length <= 2000); }
    const sel = c.document.querySelector('.fmt-select'); sel.value = 'bb'; sel.dispatchEvent(new c.window.Event('change'));
    assert.match(await H.copyThrough(c, 'btn-copy-play'), /\[HEADING=2\]Results so far\[\/HEADING\][\s\S]*\[\*\]\[\d+\.0\] \[B\]Player \d+\[\/B\] 2-0 Player \d+/);
  });
});

describe('ranking rules chosen by the host', () => {
  const g4 = (lines, players) => { const rounds = lines.map(l => ({ matches: [l.split(' ').slice(0, 2)], rest: null })), results = {};
    lines.forEach((l, i) => { const x = l.split(' ')[2]; if (x !== '?') results[`A.${i + 1}.1`] = x ? [0, ...x.split('-').map(Number)] : [0]; }); return [{ letter: 'A', players, rounds }, results]; };
  const rank = (...ids) => P.call('cleanRanking', ids.map(id => ({ id, on: true })));
  const order = (data, ...ids) => plain(P.call('standings', data[0], data[1], [], rank(...ids))).table.map(x => x.name + (x.level ? '=' : '')).join(' ');

  test('each of the seven rules ranks by what it says, in any order of priority', () => {
    // Ann: 2 sets of 3, battles 4-4. Bob: 2 of 3, 5-3. Cy: 1 of 1, 1-0. Dee: 0 of 3, battles 3-6.
    const d = g4(['Ann Dee 2-1', 'Bob Dee 2-1', 'Ann Bob 2-1', 'Eve Ann 2-0', 'Bob Eve 2-0', 'Cy Dee 1-0', 'Cy Eve ?'], ['Ann', 'Bob', 'Cy', 'Dee', 'Eve']);
    const t = Object.fromEntries(plain(P.call('standings', d[0], d[1])).table.map(x => [x.name, x])), R = P.get('RANKINGS');
    assert.deepEqual(['Ann', 'Bob', 'Cy', 'Dee', 'Eve'].map(n => [t[n].won, t[n].lost, t[n].battlesWon, t[n].battlesLost]), [[2, 1, 4, 4], [2, 1, 5, 3], [1, 0, 1, 0], [0, 3, 2, 5], [1, 1, 2, 2]]);
    assert.equal(R.battleRatio.show(R.battleRatio.value(t.Bob)), '62.5%');
    assert.equal(order(d, 'setPoints', 'headToHead'), 'Ann Bob Cy= Eve= Dee');
    assert.equal(order(d, 'setPoints', 'battleDiff'), 'Bob Ann Cy Eve Dee');
    assert.equal(order(d, 'battlePoints', 'headToHead'), 'Bob Ann Dee= Eve= Cy'.replace('Dee= Eve=', 'Dee= Eve='));
    assert.equal(order(d, 'battlePoints', 'setPoints'), 'Bob Ann Eve Dee Cy');
    assert.equal(order(d, 'setRatio', 'battleDiff'), 'Cy Bob Ann Eve Dee');
    assert.equal(order(d, 'battleRatio', 'setPoints'), 'Cy Bob Ann Eve Dee');
    assert.equal(order(d, 'setDiff', 'battlePoints'), 'Bob Ann Cy Eve Dee');
    assert.equal(order(d, 'headToHead'), 'Ann Bob Cy= Eve= Dee', 'on its own, head-to-head counts everyone');
  });

  test('with nothing ticked everyone is level, and damaged settings are repaired', () => {
    const none = P.call('cleanRanking', [{ id: 'setPoints', on: false }]);
    const [g, r] = g4(['Ann Bob', 'Bob Cy', 'Ann Cy'], ['Ann', 'Bob', 'Cy']);
    assert.ok(plain(P.call('standings', g, r, [], none)).table.every(x => x.level && x.pos === 1));
    for (const bad of [null, 'x', {}, [], [{ id: '__proto__', on: true }], [{ id: 'constructor', on: true }]]) assert.equal(P.call('cleanRanking', bad), null);
    const fixed = plain(P.call('cleanRanking', [{ id: 'setDiff', on: true }, { id: 'setDiff', on: false }, { id: 'nope', on: true }, null, { id: 'battleDiff', on: 'yes' }]));
    assert.equal(fixed.length, 8);
    assert.equal(new Set(fixed.map(x => x.id)).size, 8);
    assert.deepEqual(fixed.filter(x => x.on).map(x => x.id), ['setDiff']);
  });

  const rows = c => [...c.document.querySelectorAll('#ranking-list li')].map(li => (li.querySelector('input').checked ? '+' : '-') + li.dataset.rule);
  test('the list on the page: ticking, the arrow buttons and dragging change the table, are saved with the draw, and start the next group stage', async () => {
    const { c } = await drawn({ format: 'rr', players: names(4).join('\n') });
    assert.deepEqual(rows(c), ['+setPoints', '+battlePoints', '+headToHead', '+setRatio', '+battleRatio', '+battleDiff', '-setDiff']);
    const heads = () => [...c.document.querySelectorAll('#play-view thead th')].map(t => t.textContent).slice(4);
    assert.deepEqual(heads(), ['W–L', 'SP', 'BP', 'Set %', 'Battle %', 'Diff']);
    const box = c.document.querySelector('#ranking-list [data-rule="setRatio"] input'); box.checked = false; box.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    assert.deepEqual(heads(), ['W–L', 'SP', 'BP', 'Battle %', 'Diff']);
    click(c, c.document.querySelector('#ranking-list [data-rule="battleRatio"] [data-move="-1"]'));
    assert.equal(c.document.activeElement.closest('li').dataset.rule, 'battleRatio', 'focus stays with the row');
    assert.equal(rows(c).indexOf('+battleRatio'), 3);
    // Drag it to the top: jsdom has no layout, so each row is given a height
    const list = c.$('ranking-list');
    c.window.Element.prototype.getBoundingClientRect = function () { const i = [...list.children].indexOf(this); return { top: i * 50, height: 50, left: 0, width: 100, bottom: i * 50 + 50, right: 100 }; };
    const grip = c.document.querySelector('#ranking-list [data-rule="battleRatio"] .rank-grip'), at = (type, y) => grip.dispatchEvent(Object.assign(new c.window.MouseEvent(type, { bubbles: true, cancelable: true, clientY: y }), {}));
    at('pointerdown', 175); at('pointermove', 60); at('pointermove', 5); at('pointerup', 5);
    assert.deepEqual(rows(c), ['+battleRatio', '+setPoints', '+battlePoints', '+headToHead', '-setRatio', '+battleDiff', '-setDiff']);
    assert.equal(c.$('ranking-text').textContent, 'Ranked by battle win ratio, then set points, then battle points, then head-to-head, then battle difference.');
    assert.equal(stored(c)[0].ranking[0].id, 'battleRatio');
    const storage = Object.fromEntries(Object.entries(c.window.localStorage));
    // Another group stage starts with the same rules. One that already has results keeps the rules it was played under.
    const later = await boot({ storage }); await H.hostDraw(later, { format: 'rr', players: names(5, 'Q').join('\n') }); later.$('btn-to-play').click();
    assert.equal(rows(later)[0], '+battleRatio');
    const old = await boot({ storage: { 'pp-ranking': storage['pp-ranking'], 'pp-history': JSON.stringify(stored(c).map(d => ({ ...d, ranking: undefined, results: { 'A.1.1': [0, 2, 0] } }))) } });   // as the first version kept them
    old.$('btn-history').click(); old.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => rows(old).length, { message: 'the old group stage' });
    assert.deepEqual(rows(old).filter(x => x[0] === '+'), ['+setPoints', '+headToHead', '+battleDiff']);
  });

  test('equal averages in groups of different size are level, also with diagonal points', () => {
    const row = (name, n, up) => ({ name, id: name, won: n, tied: 0, lost: 0, played: n, setCut: 6 * n, battleCut: 0, battlesWon: up, battlesTied: 0, battlesGiven: 0, battlesLost: 0 });
    // 4.2 points in 3 sets and 1.4 in 1 are the same average, so the next rule decides, whichever comes first
    for (const [a, b] of [[3, 1], [1, 3], [19, 7], [6, 11]]) {
      const groups = [{ g: { letter: 'A' }, table: [row('Low', a, a)] }, { g: { letter: 'B' }, table: [row('High', b, 2 * b)] }];
      assert.deepEqual(plain(P.call('qualifiers', groups, 1))[0].map(x => x.name), ['High', 'Low'], `${a} and ${b}`);
    }
  });

  test('players of different groups are compared per set, so a larger group is no advantage', () => {
    const row = (name, won, lost, up, down) => ({ name, id: name, won, lost, played: won + lost, tied: 0, battlesWon: up, battlesTied: 0, battlesGiven: 0, battlesLost: down });
    const groups = [{ g: { letter: 'A' }, table: [row('Big', 3, 1, 7, 3)] }, { g: { letter: 'B' }, table: [row('Small', 3, 0, 6, 1)] }, { g: { letter: 'C' }, table: [row('Third', 3, 0, 6, 0)] }];
    assert.deepEqual(plain(P.call('qualifiers', groups, 1))[0].map(x => x.name), ['Third', 'Small', 'Big']);
    assert.deepEqual(plain(P.call('qualifiers', groups, 1, rank('battlePoints')))[0].map(x => x.name), ['Small', 'Third', 'Big'], '2 per set each, then the letter');
  });
});

describe('ties, decided matches and the results markup', () => {
  const full = (win, a, b, more) => result(win, a, b, more);
  const set = (c, id, v) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('change', { bubbles: true })); };
  // Fills in the form for everything that is not a plain score
  function other(c, key, { a, t = '', b, how = '', favour, at, note }) {
    click(c, matchOf(c, key));
    set(c, 'match-how', how);
    if (a !== undefined) c.$('match-a').value = a; if (b !== undefined) c.$('match-b').value = b;
    c.$('match-t').value = t; c.$('match-a').dispatchEvent(new c.window.Event('input', { bubbles: true }));
    if (favour !== undefined) c.$('match-favour').value = String(favour);
    if (at) c.$('match-at').value = at; if (note) c.$('match-text').value = note;
    c.$('match-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
    const problem = c.$('match-problem').textContent;
    if (problem) c.$('match-cancel').click();
    return problem;
  }
  const score = (r, side = 0) => P.call('scoreFor', r, side, '-');

  test('scores: tied battles in the middle, a symbol with the player it favours, U for unknown', () => {
    assert.equal(score(full(0, 3, 2, { t: 1 })), '3-1-2');
    assert.equal(score(full(0, 3, 2, { t: 1 }), 1), '2-1-3');
    assert.equal(score(full(1, 1, 1, { how: 'A' })), '1-*A1');
    assert.equal(score(full(0, 0, 0, { how: 'W' })), '*W-0', 'a symbol on its own means no battles');
    assert.equal(score(full(0, 0, 0, { how: 'W' }), 1), '0-*W');
    assert.equal(score(full(0, 1, 0, { how: 'W', t: 1 })), '*W1-1-0');
    assert.equal(score(full(0, 0, 1, { how: 'F2' })), '*F²-1');
    assert.equal(score(full(1, 0, 0, { how: 'F' })), '0-*F');
    assert.equal(score(full(null, 0, 0, { how: 'D' })), '*D-D');
    assert.equal(score(full(null, 1, 1, { how: 'D' }), 1), '*D1-D1');
    assert.equal(score(full(0, null, null)), 'U-U');
    assert.equal(score(full(0, 2, null)), '2-U');
  });

  test('processed, played and completed are counted apart', async () => {
    const P = H.page(await boot()), r = (a, b, how = '', t = 0, win = a > b ? 0 : a < b ? 1 : null) => ({ win, go: null, a, b, t, how, at: 0, note: '' }), count = (list, length) => H.plain(P.call('matchCounts', list, length)), bo3 = { bestOf: 3, playAll: 0 };
    const all = { 'a full set': [r(2, 1), [1, 1, 1]], 'a walkover before it began': [r(0, 0, 'W', 0, 0), [1, 0, 0]], 'a walkover after one battle': [r(0, 1, 'W', 0, 0), [1, 1, 0]], 'adjudged at 1-1': [r(1, 1, 'A', 0, 1), [1, 1, 0]], 'a coin flip without a battle': [r(0, 0, 'F', 0, 1), [1, 0, 0]], 'dead after a tied battle': [r(0, 0, 'D', 1), [1, 1, 0]], 'won, battles not known': [r(null, null, '', 0, 0), [1, 1, 1]], 'no result': [null, [0, 0, 0]] };
    for (const [what, [x, want]] of Object.entries(all)) for (const length of [null, bo3]) assert.deepEqual(Object.values(count([x], length)), want, what); assert.deepEqual(count(Object.values(all).map(x => x[0])), { processed: 7, played: 5, completed: 2 });
    // In a group a score that stops short of the set is not completed. In a bracket another length can be right for that round.
    assert.equal(count([r(1, 0)], bo3).completed, 0); assert.equal(count([r(1, 0)]).completed, 1); assert.equal(count([r(2, 1)], { bestOf: 3, playAll: 4 }).completed, 0); assert.equal(count([r(2, 1, '', 1)], { bestOf: 3, playAll: 4 }).completed, 1); assert.equal(count([r(1, 1)], { bestOf: 3, playAll: 2 }).completed, 1);
    assert.equal(P.call('countsText', { processed: 3, played: 3, completed: 2 }, 6), '3 of 6 matches processed: 3 played, 2 completed'); assert.equal(P.call('countsText', { processed: 1, played: 0, completed: 0 }), '1 match processed: 0 played, 0 completed'); assert.equal(P.call('countsText', { processed: 0, played: 0, completed: 0 }, 1), '0 of 1 match processed');
  });

  test('every match that was not completed has exactly one "*", from either side', () => {
    for (const how of ['A', 'F', 'F2', 'W', 'D']) for (const win of how === 'D' ? [null] : [0, 1]) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [null, null]]) for (const side of [0, 1])
      assert.equal(score(full(win, a, b, { how }), side).split('*').length, 2, `${how} ${win} ${a} ${b}`);
  });

  test('points: 2 for a win and 1 for a tie, in sets and battles, and a walkover gives the full points of a won set', () => {
    const g = { letter: 'A', players: ['Ann', 'Bob', 'Cy'], rounds: [['Ann', 'Bob'], ['Ann', 'Cy'], ['Bob', 'Cy']].map(m => ({ matches: [m], rest: null })) }, R = P.get('RANKINGS');
    const table = (results, bestOf = 3) => Object.fromEntries(plain(P.call('standings', g, results, [], P.get('DEFAULT_RANKING'), [], bestOf)).table.map(x => [x.name, x]));
    const points = x => [R.setPoints.value(x), R.battlePoints.value(x)];
    const t = table({ 'A.1.1': full(null, 1, 1, { t: 1 }), 'A.2.1': full(0, 2, 0, { t: 1 }), 'A.3.1': full(0, 1, 0, { how: 'W' }) });
    assert.deepEqual([t.Ann, t.Bob, t.Cy].map(points), [[3, 8], [3, 7], [0, 1]]);
    assert.deepEqual([t.Ann.won, t.Ann.tied, t.Ann.lost], [1, 1, 0]);
    assert.equal(t.Bob.battlesWon, 2, 'the given battle counts for points only, not for the ratio and the difference');
    assert.equal(R.setRatio.value(t.Ann), 0.75);
    assert.deepEqual(points(table({ 'A.1.1': full(0, 0, 0, { how: 'W' }) }, 5).Ann), [2, 6]);
    assert.deepEqual(points(table({ 'A.1.1': full(0, 1, 0, { how: 'A' }) }).Ann), [2, 4], 'an adjudged win gives them like a walkover');
    assert.deepEqual(points(table({ 'A.1.1': full(0, 1, 1, { how: 'F' }) }).Ann), [2, 2], 'a coin flip gives no battles');
    assert.deepEqual(points(table({ 'A.1.1': full(null, 0, 0, { how: 'D' }) }).Ann), [1, 0]);
  });

  test('diagonal points: what a walkover or an adjudged win gives without being played is worth 0.7, battles that were played count in full', () => {
    const g = { letter: 'A', players: ['Ann', 'Bob', 'Cy', 'Dee'], rounds: [['Ann', 'Bob'], ['Ann', 'Cy'], ['Ann', 'Dee'], ['Bob', 'Cy']].map(m => ({ matches: [m], rest: null })) }, R = P.get('RANKINGS');
    const W = (a, b, how = 'W') => full(0, a, b, { how }), t = Object.fromEntries(plain(P.call('standings', g, { 'A.1.1': W(1, 1), 'A.2.1': W(0, 0), 'A.3.1': W(0, 0, 'A'), 'A.4.1': full(0, 2, 0) }, [], P.get('DEFAULT_RANKING'), [], 3, true)).table.map(x => [x.name, x]));
    // Ann: 3 sets at 1.4. Battles: 1 played at 2, and 1 + 2 + 2 given at 1.4
    assert.deepEqual([R.setPoints.value(t.Ann), R.battlePoints.value(t.Ann), t.Ann.won], [4.2, 9, 3]);
    assert.deepEqual([R.setPoints.value(t.Bob), R.battlePoints.value(t.Bob)], [2, 6], 'a win that was played is worth 2');
  });

  test('the diagonal tickbox changes the table, the post and the picture, is kept with the draw and used for the next one', async () => {
    const { c } = await drawn({ format: 'rr', players: names(4).join('\n') }), key = c.document.querySelector('#play-view [data-match]').dataset.match;
    other(c, key, { how: 'W', favour: 0 });
    const top = () => c.document.querySelector('#play-view tbody tr').textContent, tick = on => { c.$('ranking-diagonal').checked = on; c.$('ranking-diagonal').dispatchEvent(new c.window.Event('change', { bubbles: true })); };
    assert.match(top(), /1–024100%/);
    tick(true);
    assert.match(top(), /1–01\.42\.8100%/);
    assert.match(await H.copyThrough(c, 'btn-copy-play'), /Walkovers and adjudged wins are worth 0\.7 of the points\.[\s\S]*SP 1\.4, BP 2\.8/);
    assert.match(c.window.eval('currentPicture()').textContent, /Walkovers and adjudged wins are worth 0\.7/);
    assert.equal(stored(c)[0].diagonal, true);
    const later = await boot({ storage: Object.fromEntries(Object.entries(c.window.localStorage)) }); await H.hostDraw(later, { format: 'rr', players: names(4, 'Q').join('\n') }); later.$('btn-to-play').click();
    assert.ok(later.$('ranking-diagonal').checked);
    tick(false);
    assert.match(top(), /1–024100%/);
    assert.equal(stored(c)[0].diagonal, false);
    // A group stage that was under way before this existed is not changed by it
    const old = await boot({ storage: { 'pp-diagonal': '1', 'pp-history': JSON.stringify(stored(c).map(d => ({ ...d, diagonal: undefined }))) } });
    old.$('btn-history').click(); old.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => old.document.querySelector('#ranking-list li'));
    assert.equal(old.$('ranking-diagonal').checked, false);
  });

  test('a separate scorer ranks 1,500 random groups the same, whatever the rules, outcomes and order of the list', () => {
    const rnd = mulberry32(6006), int = n => Math.floor(rnd() * n), ids = Object.keys(P.get('RANKINGS')).filter(id => id !== 'opponents'), above = (a, b) => b[0] * a[1] - a[0] * b[1];   // fractions, so nothing is rounded
    for (let i = 0; i < 1500; i++) {
      const players = names(3 + int(5)), pairs = players.flatMap((x, k) => players.slice(k + 1).map(y => [x, y])), bestOf = [1, 3, 5][int(3)], need = (bestOf + 1) / 2, diagonal = rnd() < 0.5, results = {}, T = {}, met = {};
      for (const p of players) T[p] = { set: 0, battle: 0, played: 0, won: 0, tied: 0, up: 0, level: 0, down: 0 };
      pairs.forEach((pair, k) => {
        if (rnd() < 0.12) return;
        const how = ['', '', '', 'W', 'A', 'F', 'D'][int(7)], win = how === 'D' || !how && rnd() < 0.15 ? null : int(2), a = how ? int(need) : win === null ? 1 : win ? int(need) : need, b = how ? int(need) : win === null ? 1 : win ? need : int(need), t = int(2);
        results[`A.${k + 1}.1`] = result(win, a, b, { how, t });
        pair.forEach((p, side) => {
          const x = T[p], own = side ? b : a, won = win === side, awarded = won && 'WA'.includes(how || '-'), unit = awarded && diagonal ? 14 : 20, points = won ? unit : win === null ? 10 : 0;   // in tenths
          x.set += points; x.battle += 20 * own + 10 * t + (awarded ? (need - own) * unit : 0); x.played++; x.won += won; x.tied += win === null; x.up += own; x.level += t; x.down += side ? a : b; met[p + pair[1 - side]] = points;
        });
      });
      const value = { setPoints: x => [x.set, 1], battlePoints: x => [x.battle, 1], setRatio: x => x.played ? [2 * x.won + x.tied, 2 * x.played] : [0, 1], battleRatio: x => x.up + x.level + x.down ? [2 * x.up + x.level, 2 * (x.up + x.level + x.down)] : [0, 1], battleDiff: x => [x.up - x.down, 1], setDiff: x => [2 * x.won + x.tied - x.played, 1] };
      const ranking = [...ids].sort(() => rnd() - 0.5).map(id => ({ id, on: rnd() < 0.7 }));
      const split = list => {
        for (const { id } of list.length > 1 ? ranking.filter(r => r.on) : []) {
          const v = p => id === 'headToHead' ? [list.reduce((n, q) => n + (met[p + q] || 0), 0), 1] : value[id](T[p]), sets = [];
          for (const p of [...list].sort((p, q) => above(v(p), v(q)))) if (sets.length && above(v(sets.at(-1)[0]), v(p)) === 0) sets.at(-1).push(p); else sets.push([p]);
          if (sets.length > 1) return sets.flatMap(split);
        }
        return [[...list].sort()];
      };
      const g = { letter: 'A', players: [...players].sort(() => rnd() - 0.5), rounds: pairs.map(m => ({ matches: [m], rest: null })) }, got = new Map();
      for (const r of plain(P.call('standings', g, results, [], ranking, [], bestOf, diagonal)).table) got.set(r.set, [...(got.get(r.set) || []), r.name].sort());
      assert.deepEqual([...got.values()], split(players), JSON.stringify([ranking.filter(r => r.on).map(r => r.id), results]));
    }
  });

  test('groups can play a fixed number of battles: every score on offer, ties, points and walkovers', async () => {
    const { c } = await drawn({ format: 'rr', players: names(4).join('\n') }), keys = [...c.document.querySelectorAll('#play-view [data-match]')].map(x => x.dataset.match), entry = () => stored(c)[0];
    const offered = key => { click(c, matchOf(c, key)); const t = [...c.document.querySelectorAll('#match-sides button, #match-tie button')].map(b => b.textContent.replace('Wins, battles unknown', 'U')).join(' '); c.$('match-cancel').click(); return t; };
    set(c, 'play-best-of', 'all 2');
    assert.equal(c.$('play-best-of').selectedOptions[0].textContent, 'All 2 battles played');
    assert.equal(offered(keys[0]), '2–0 U 0–2 U 1–1, a tie');
    set(c, 'play-best-of', 'all 3'); assert.equal(offered(keys[0]), '3–0 2–1 U 0–3 1–2 U');
    set(c, 'play-best-of', 'all 4'); assert.equal(offered(keys[0]), '4–0 3–1 U 0–4 1–3 U 2–2, a tie');
    click(c, matchOf(c, keys[0])); click(c, c.document.querySelector('#match-tie button'));
    assert.deepEqual(untimed(entry().results), { [keys[0]]: result(null, 2, 2) });
    assert.match(other(c, keys[1], { a: 2, b: 1 }), /Every match here is 4 battles, and this adds up to 3/);
    assert.equal(other(c, keys[1], { a: 2, t: 1, b: 1 }), '');
    assert.equal(other(c, keys[2], { a: 1, b: 1, how: 'W', favour: 0 }), '', 'a match that was not finished says why');
    assert.match(await H.copyThrough(c, 'btn-copy-play'), /\*\*Sets:\*\* All 4 battles played/);
    // Three battles, 2-1: 2 set points for the winner, 4 and 2 battle points. A walkover gets every battle that was left.
    const g = { letter: 'A', players: ['Ann', 'Bob', 'Cy'], rounds: [['Ann', 'Bob'], ['Ann', 'Cy']].map(m => ({ matches: [m], rest: null })) }, R = P.get('RANKINGS');
    const table = (r, playAll, diagonal) => Object.fromEntries(plain(P.call('standings', g, r, [], P.get('DEFAULT_RANKING'), [], 3, diagonal, playAll)).table.map(x => [x.name, [R.setPoints.value(x), R.battlePoints.value(x)]]));
    assert.deepEqual(table({ 'A.1.1': full(0, 2, 1) }, 3, false), { Ann: [2, 4], Bob: [0, 2], Cy: [0, 0] });
    assert.deepEqual(table({ 'A.1.1': full(0, 1, 1, { how: 'W', t: 1 }) }, 5, false).Ann, [2, 7], '1 won, 1 tied and 2 given');
    assert.deepEqual(table({ 'A.1.1': full(0, 1, 0, { how: 'A' }) }, 3, true).Ann, [1.4, 4.8], '2 for the one played, 2 x 1.4 for the others');
    // It is kept with the draw, and back to first-to-x works
    const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } });
    later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => later.$('play-best-of').value === 'all 4', { message: 'the saved length' });
    set(c, 'play-best-of', '5'); assert.deepEqual([entry().bestOf, entry().playAll], [5, 0]);
    // A bracket needs somebody to go through, so it has no such choice
    const b = (await drawn({ players: names(4).join('\n') })).c;
    assert.equal([...b.$('play-best-of').options].some(o => /^all/.test(o.value)), false);
  });

  test('the reasons for an unfinished match are one click away', async () => {
    const { c } = await drawn({ players: names(4).join('\n') }), button = t => [...c.document.querySelectorAll('#match-decided button')].find(b => b.textContent.includes(t));
    click(c, matchOf(c, '1.1'));
    assert.deepEqual([...c.document.querySelectorAll('#match-decided button')].map(b => b.textContent), ['Walkover *W', 'Adjudged *A', 'Coin flip *F', '75:25 flip *F²', 'Dead match *D']);
    button('*A').click();
    assert.ok(c.$('match-more').open);
    assert.deepEqual([c.$('match-how').value, c.$('match-a').value, c.$('match-b').value, c.document.activeElement.id], ['A', '0', '0', 'match-favour']);
    c.$('match-favour').value = '1';
    c.$('match-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
    assert.deepEqual(untimed(stored(c)[0].results), { '1.1': full(1, 0, 0, { how: 'A' }) });
  });

  test('head-to-head counts a tie as one point each', () => {
    const g = { letter: 'A', players: ['Ann', 'Bob'], rounds: [{ matches: [['Ann', 'Bob']], rest: null }] };
    assert.ok(plain(P.call('standings', g, { 'A.1.1': full(null, 1, 1) })).table.every(x => x.level));
  });

  test('prefixes: the order in which the matches of a round finished, and whether that was after its deadline', () => {
    const m = (key, round, at) => ({ key, round, at }), p = P.call('completionPrefixes', [m('1.1', 1, 300), m('1.2', 1, 100), m('1.3', 1, 0), m('1.4', 1, 200), m('2.1', 2, 900)], { 1: 200 });
    assert.deepEqual(plain([...p.entries()]).sort(), [['1.1', '[2.1]'], ['1.2', '[0.0]'], ['1.4', '[1.0]'], ['2.1', '[0.0]']]);
  });

  test('a bracket in the markup: won, tied, through, out, subbed in, with prefixes, notes and deadlines', async () => {
    const { c } = await drawn({ players: names(8).join('\n') }), at = key => plain(P.call('bracketRounds', c.window.eval('lastDraw.pairs'), stored(c)[0].results, true, stored(c)[0].log)).flat().find(m => m.key === key);
    const sides = [1, 2, 3, 4].map(i => at(`1.${i}`).sides);
    assert.match(other(c, '1.1', { a: 1, b: 1 }), /Choose who goes through/);
    assert.match(other(c, '1.1', { a: '', b: '' }), /choose who won/);
    assert.match(other(c, '1.1', { a: 1, b: 1, how: 'A' }), /Choose who it was decided for/);
    assert.equal(other(c, '1.1', { a: 1, b: 1, favour: 1, at: '2027-01-02T12:00' }), '');
    other(c, '1.2', { a: 1, b: 0, how: 'W', favour: 0, at: '2027-01-01T12:00', note: 'connection lost' });
    other(c, '1.3', { how: 'F2', favour: 1, at: '2027-01-03T12:00' });
    other(c, '1.4', { a: 3, t: 1, b: 2, at: '2027-01-04T12:00' });
    const field = c.document.querySelector('#deadline-list [data-round="1"]'); field.value = '2027-01-03T00:00'; field.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    c.$('wd-open').click(); set(c, 'wd-out', sides[0][1]); set(c, 'wd-in', 'other'); c.$('wd-name').value = 'Newt'; c.$('wd-reason').value = 'banned';
    c.$('wd-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
    const md = await H.copyThrough(c, 'btn-copy-play'), has = x => assert.ok(md.includes(x), `${x}\n${md}`);
    has(`- \\[1.0\\] \\[1\\] ~~*${sides[0][0]}*~~ 1-1 __*${sides[0][1]}*__ \\[8\\]\n`);
    has(`- \\[0.0\\] \\[4\\] **${sides[1][0]}** \\*W1-0 ~~${sides[1][1]}~~ \\[5\\] (connection lost)`);
    has(`- \\[2.1\\] \\[2\\] ~~${sides[2][0]}~~ 0-\\*F² **${sides[2][1]}** \\[7\\]`);
    has(`- \\[3.1\\] \\[3\\] **${sides[3][0]}** 3-1-2 ~~${sides[3][1]}~~ \\[6\\]`);
    has(`- \\[8→1\\] __Newt__ vs ${sides[1][0]} \\[4\\] (to be played)`);
    has('**Deadline for round 1:** Sun, 03 Jan 2027');
    has('Newt came in (banned)');
    assert.equal((md.match(/\\\*/g) || []).length, 2, 'the stars count the matches that were not completed');
    assert.match(c.$('play-count').textContent, /^4 of 7 matches processed: 3 played, 2 completed$/);
    const fmt = c.document.querySelector('.fmt-select'); fmt.value = 'bb'; fmt.dispatchEvent(new c.window.Event('change'));
    const bb = await H.copyThrough(c, 'btn-copy-play');
    assert.ok(bb.includes(`[*][1.0] [1] [S][I]${sides[0][0]}[/I][/S] 1-1 [U][I]${sides[0][1]}[/I][/U] [8]`), bb);
    // The converter turns one into the other, both ways, and swaps names inside the markup
    const conv = (t, from = [], to = []) => P.call('convertPost', t, from, to).text;
    assert.equal(conv(md).trim(), bb.trim());
    assert.equal(conv(bb).trim(), md.trim());
    assert.ok(conv(md, [sides[0][1]], ['Zed']).includes('[U][I]Zed[/I][/U]'));
    // The dialog shows what was saved
    click(c, matchOf(c, '1.2'));
    assert.deepEqual(['match-a', 'match-b', 'match-how', 'match-favour', 'match-at', 'match-text'].map(id => c.$(id).value), ['1', '0', 'W', '0', '2027-01-01T12:00', 'connection lost']);
    assert.ok(c.$('match-more').open);
    c.$('match-cancel').click();
    // And it all survives a reload
    const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } });
    later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => later.$('play-preview')._blocks);
    assert.equal(P.call('renderDoc', later.window.eval('playDoc(playState())'), 'md'), md);
  });

  test('a group: a tie in italics, a walkover, a dead match, and won, tied and lost in the table', async () => {
    const { c } = await drawn({ format: 'rr', players: names(4).join('\n') }), keys = [...c.document.querySelectorAll('#play-view [data-match]')].map(x => x.dataset.match);
    const pair = key => matchOf(c, key).getAttribute('aria-label').match(/: (\w+) vs (\w+)/).slice(1), [a, b] = pair(keys[0]), [x, y] = pair(keys[1]);
    assert.equal(other(c, keys[0], { a: 1, b: 1 }), '', 'a tie is a result here');
    assert.equal(other(c, keys[1], { how: 'D' }), '');
    assert.match(c.document.querySelector('#play-view thead').textContent, /W–T–L/);
    assert.match(matchOf(c, keys[0]).getAttribute('aria-label'), /a tie$/);
    const md = await H.copyThrough(c, 'btn-copy-play');
    assert.ok(md.includes(`*${a}* 1-1 *${b}*`), md);
    assert.ok(md.includes(`*${x}* \\*D-D *${y}*`), md);
    assert.match(md, /1\\?\. \w+: 0–1–0 \(SP 1, BP 2,/);
    const texts = [...c.window.eval('currentPicture()').querySelectorAll('text')].map(t => t.textContent);
    for (const t of ['W–T–L', '1–1', '*D–D', 'D–*D']) assert.ok(texts.includes(t) || t === 'D–*D', t);
  });

  test('matches entered one after the other keep their order, and an edited match keeps its time', async () => {
    const { c } = await drawn({ players: names(8).join('\n') });
    for (const key of ['1.3', '1.1']) { click(c, matchOf(c, key)); click(c, c.document.querySelector('#match-sides button')); await new Promise(r => setTimeout(r, 1050)); }
    const at = stored(c)[0].results['1.3'].at;
    click(c, matchOf(c, '1.3')); click(c, c.document.querySelectorAll('#match-sides button')[1]);
    assert.equal(stored(c)[0].results['1.3'].at, at);
    const md = await H.copyThrough(c, 'btn-copy-play');
    assert.ok(md.indexOf('[1.0') < md.indexOf('[0.0'), 'the match listed first finished second');
  });

  test('nothing is saved from a half-typed date, a 0-0 that nothing decided, or a match that another tab has changed', async () => {
    const { c } = await drawn({ format: 'rr', players: names(4).join('\n') }), [key, second] = [...c.document.querySelectorAll('#play-view [data-match]')].map(x => x.dataset.match);
    assert.match(other(c, key, { a: 0, b: 0 }), /Nothing was played/);
    const half = (el, on) => Object.defineProperty(el, 'validity', { configurable: true, value: { badInput: on } });
    click(c, matchOf(c, key)); half(c.$('match-at'), true);
    click(c, c.document.querySelector('#match-sides button'));
    assert.match(c.$('match-problem').textContent, /Finish the date and time/);
    half(c.$('match-at'), false); c.$('match-at').value = '';
    click(c, c.document.querySelector('#match-sides button'));
    assert.equal(stored(c)[0].results[key].at, 0, 'an emptied field means the time is not known');
    const field = c.document.querySelector('#deadline-list [data-round="1"]'), fire = (el, type) => el.dispatchEvent(new c.window.Event(type, { bubbles: true }));
    field.value = '2027-01-03T20:00'; fire(field, 'change');
    const saved = JSON.stringify(stored(c)[0].deadlines); assert.notEqual(saved, '{}');
    const now = c.document.querySelector('#deadline-list [data-round="1"]'); half(now, true); now.value = ''; fire(now, 'change'); fire(now, 'focusout');
    assert.equal(JSON.stringify(stored(c)[0].deadlines), saved); assert.equal(now.value, '2027-01-03T20:00');
    // Another tab replaces a player while the dialog is open here
    click(c, matchOf(c, second));
    const draws = stored(c), id = matchOf(c, second).getAttribute('aria-label').match(/: (\w+) vs/)[1];
    c.window.localStorage.setItem('pp-history', JSON.stringify(draws.map(d => ({ ...d, log: [{ at: 5, id, out: id, in: 'Newt', kept: [] }] }))));
    click(c, c.document.querySelector('#match-sides button'));
    assert.match(H.toastText(c), /changed in another tab/);
    assert.equal(stored(c)[0].results[second], undefined);
    assert.ok(c.$('match-dialog').classList.contains('hidden'));
  });

  test('damaged outcomes, deadlines and notes are dropped', () => {
    const clean = r => plain(P.call('cleanResult', r));
    for (const bad of [{}, { win: 2 }, { win: 0, a: -1, b: 0 }, { win: 0, a: 1.5, b: 0 }, { win: 0, a: 'x', b: 0 }, { how: 'constructor', win: 0, a: 0, b: 0 }, { how: 'W', win: null, a: 0, b: 0 }, { win: null, a: null, b: 1 }, null, 'x', 5]) assert.equal(clean(bad), null, JSON.stringify(bad));
    assert.deepEqual(clean({ win: 1, a: 2, b: 0, how: '', go: 1, at: 'x', note: {} }), full(0, 2, 0), 'the battles say who won');
    assert.deepEqual(clean({ how: 'D', win: 0, go: 1, a: 1, b: 1 }), { ...full(null, 1, 1, { how: 'D' }), go: 1 });
    assert.deepEqual(plain(P.call('cleanDeadlines', { 1: 5, 2: -1, x: 5, 3: '7', 100: 5 })), { 1: 5 });
  });

  test('names full of markup go from Discord to the forum and back unchanged (3,000 random lines)', () => {
    const rnd = mulberry32(808), int = n => Math.floor(rnd() * n), conv = t => P.call('convertPost', t, [], []).text.trim(), one = (blocks, fmt) => P.call('renderDoc', blocks, fmt);
    const bits = ['*', '**', '_', '__', '~~', '[', ']', '(', ')', '\\', '`', 'a', 'Ann', '[b]', '[/b]', '[U]', '[*]', '[URL=x]', '||', '>', '#', '-', '1', ' ', 'é', '<i>', '&amp;', '*W1', '[0.0]'];
    const name = () => { for (;;) { const n = P.call('cleanLabel', Array.from({ length: 1 + int(4) }, () => bits[int(bits.length)]).join('')); if (n) return n; } };
    const marks = () => { const won = rnd() < 0.5; return { b: won, i: !won && rnd() < 0.4, u: rnd() < 0.4, s: rnd() < 0.4 }; };   // nobody both wins and ties
    for (let i = 0; i < 3000; i++) {
      const blocks = [{ h: 'Results so far' }, { list: 'ul', items: [['[0.0] ', { t: name(), ...marks() }, ' *W1-0 ', { t: name(), ...marks() }, ` (${name()})`]] }], md = one(blocks, 'md').trim(), bb = one(blocks, 'bb').trim();
      assert.equal(conv(md), bb); assert.equal(conv(bb), md);
    }
  });

  test('BBCode from the converter is always properly nested, and brackets in an address do not end the tag', () => {
    const conv = t => P.call('convertPost', t, [], []).text;
    assert.equal(conv('***Ann*** and __***Bob***__ won'), '[B][I]Ann[/I][/B] and [U][B][I]Bob[/I][/B][/U] won');
    assert.equal(conv('~~**Ann~~ x** y'), '[S][B]Ann[/B][/S][B] x[/B] y');
    assert.equal(conv('[here](https://a.b/x[1]y)'), '[URL=https://a.b/x%5B1%5Dy]here[/URL]');
    const rnd = mulberry32(909), bits = ['*', '**', '__', '~~', '***', ' ', 'Ann', 'x'];
    for (let i = 0; i < 3000; i++) {
      const open = [], text = 'x ' + Array.from({ length: 2 + Math.floor(rnd() * 9) }, () => bits[Math.floor(rnd() * bits.length)]).join('');
      for (const [, end, tag] of conv(text).matchAll(/\[(\/?)([BIUS])\]/g)) if (end) assert.equal(open.pop(), tag, `${text} -> ${conv(text)}`); else open.push(tag);
    }
  });

  test('the converter leaves "*" and "__" inside words and on their own alone', () => {
    const conv = t => P.call('convertPost', t, [], []).text;
    assert.equal(conv('snake__case__name and 2*3*4 * x'), 'snake__case__name and 2*3*4 * x');
    assert.equal(conv('__Ann__ beat *Bob*, ~~__**Cy**__~~'), '[U]Ann[/U] beat [I]Bob[/I], [S][U][B]Cy[/B][/U][/S]');
    assert.equal(conv('[U]Ann[/U] [I]Bob[/I] [B]x[/B]'), '__Ann__ *Bob* **x**');
  });
});

describe('the withdrawal log', () => {
  const change = (c, id, v) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('change', { bubbles: true })); };
  // Logs a withdrawal through the form. who: 'next' for the next substitute, 'none', or a name
  function leave(c, out, who, rest) {
    c.$('wd-open').click();
    change(c, 'wd-out', out);
    if (who === 'none') change(c, 'wd-in', 'none'); else if (who !== 'next') { change(c, 'wd-in', 'other'); c.$('wd-name').value = who; }
    if (rest) change(c, 'wd-rest', rest);
    c.$('wd-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
    return c.$('wd-problem').textContent;
  }
  const undo = c => { c.$('wd-undo').click(); c.$('wd-undo').click(); };

  test('a bracket: the next substitute takes the place from there on, and finished matches keep the old name', async () => {
    const { c } = await drawn({ players: names(11).join('\n'), cap: '0' });   // 8 play, 3 are substitutes
    const draw = c.$('plain-text-output').value, sides = key => matchOf(c, key).getAttribute('aria-label');
    const [a, b] = sides('1.1').match(/: (\w+) vs (\w+)/).slice(1);
    enter(c, '1.1', `${a} wins 2–0`);
    c.$('wd-open').click();
    assert.ok(![...c.$('wd-out').options].some(o => o.value === b), 'whoever lost has nothing to drop out of');
    assert.match(c.$('wd-in').options[0].textContent, /^P\d+ \(substitute 1, next in line\)$/);
    const first = c.$('wd-in').options[0].textContent.split(' ')[0];
    c.$('wd-cancel').click();
    assert.equal(leave(c, a, 'next'), '');
    assert.match(sides('1.1'), new RegExp(`${a} beat ${b} 2–0`));
    const [x] = sides('1.2').match(/: (\w+) vs (\w+)/).slice(1);
    enter(c, '1.2', `${x} wins 2–1`);
    assert.match(sides('2.1'), new RegExp(`${first} vs ${x}`));
    const [entry] = stored(c)[0].log;
    assert.deepEqual([entry.id, entry.out, entry.in, entry.kept], [a, a, first, ['1.1']]);
    assert.ok(Math.abs(entry.at - Date.now() / 1000) < 120);
    assert.match(c.$('wd-log').textContent, new RegExp(`${a} dropped out, ${first} came in`));
    // The second substitute is next now, and the substitute can be replaced as well
    c.$('wd-open').click(); assert.match(c.$('wd-in').options[0].textContent, /substitute 2, next in line/); c.$('wd-cancel').click();
    assert.equal(leave(c, first, 'Zed'), '');
    assert.match(sides('2.1'), new RegExp(`Zed vs ${x}`));
    assert.match(sides('1.1'), new RegExp(`${a} beat ${b}`));
    assert.match(c.$('play-bracket').textContent, /Zed/);
    undo(c);
    assert.match(sides('2.1'), new RegExp(`${first} vs ${x}`));
    assert.equal(c.$('plain-text-output').value, draw, 'the draw never changes');
    c.$('tab-generate').click(); c.$('btn-send-to-verify').click();
    assert.match((await H.runVerify(c)).banner, /VERIFIED/);
  });

  test('a bracket: without a substitute the opponent goes on, also if they leave later, and it all can be undone', async () => {
    const { c } = await drawn({ players: names(8).join('\n') });
    const at = key => plain(P.call('bracketRounds', c.window.eval('lastDraw.pairs'), stored(c)[0].results, true, stored(c)[0].log)).flat().find(m => m.key === key);
    const [a, b] = at('1.1').sides, [x, y] = at('1.2').sides;
    leave(c, a, 'none');
    assert.equal(at('1.1').winner, b);
    assert.match(matchOf(c, '1.1').getAttribute('aria-label'), new RegExp(`${b} goes on without playing, because ${a} withdrew`));
    assert.equal(c.$('play-count').textContent, '1 of 7 matches processed: 0 played, 0 completed');
    leave(c, b, 'none');
    assert.equal(at('1.1').winner, b, 'the walkover was won before that');
    assert.equal(c.$('play-count').textContent, '1 of 7 matches processed: 0 played, 0 completed');
    enter(c, '1.2', `${x} wins 2–0`);
    assert.equal(at('2.1').winner, x, 'straight through to the final');
    undo(c);
    assert.deepEqual(at('2.1').sides, [b, x]);
    enter(c, '2.1', `${b} wins 2–0`);
    // The empty place can no longer be filled, because the opponent has played on. After taking that result back, it can.
    c.$('wd-open').click(); assert.ok(![...c.$('wd-out').options].some(o => o.value === a)); c.$('wd-cancel').click();
    click(c, matchOf(c, '2.1')); c.$('match-clear').click();
    assert.equal(leave(c, a, 'none'), `${a} is already logged as out. Choose who comes in.`);
    c.$('wd-cancel').click();
    assert.equal(leave(c, a, 'Newt'), '');
    assert.deepEqual([at('1.1').sides, at('1.1').winner], [['Newt', b], null]);
    assert.match(c.$('wd-log').lastChild.textContent, new RegExp(`Newt came in for ${a}`));
    undo(c); enter(c, '2.1', `${b} wins 2–0`);
    assert.ok(stored(c)[0].results['2.1']);
    undo(c);
    assert.equal(stored(c)[0].log.length, 0);
    assert.deepEqual(Object.keys(stored(c)[0].results), ['1.2'], 'a result of a match that is not reached any more goes too');
    assert.equal(y, at('1.2').sides[1]);
  });

  test('a group: opponents win what is left or nothing counts, and whoever left cannot go through', async () => {
    const { c } = await drawn({ format: 'rr', groups: 2, players: names(8).join('\n') });
    const group = () => plain(c.window.eval('JSON.parse(JSON.stringify(playState().groups[0]))'));
    const key = [...c.document.querySelectorAll('#play-view [data-match]')][0].dataset.match, [a, b] = matchOf(c, key).getAttribute('aria-label').match(/: (\w+) vs (\w+)/).slice(1);
    enter(c, key, `${a} wins 2–0`);
    leave(c, a, 'none', 'lose');
    let t = group(), row = n => t.table.find(x => x.name === n);
    assert.equal(t.table.at(-1).name, a);
    assert.deepEqual([row(a).won, row(a).lost, t.played, t.total], [1, 2, 3, 6]);
    assert.match(c.document.querySelector('#play-view table').textContent, /\(withdrew\)/);
    undo(c);
    leave(c, a, 'none', 'void');
    t = group();
    assert.deepEqual([row(a).played, row(b).played, t.played, t.total], [0, 0, 0, 3]);
    assert.ok(matchOf(c, key).disabled);
    assert.deepEqual([...c.$('stage-count').options].map(o => o.value), ['1', '2', '3']);
    // Everyone else plays: two of the three who are left go through, never the one who left
    for (const el of [...c.document.querySelectorAll('#play-view [data-match]:not(:disabled)')]) { const [p, q] = el.getAttribute('aria-label').match(/: (\w+) vs (\w+)/).slice(1); enter(c, el.dataset.match, `${p < q ? p : q} wins 2–0`); }
    change(c, 'stage-count', '3');
    assert.equal(c.$('stage-problem').textContent, '');
    assert.ok(!c.$('stage-players').textContent.includes(`${a} (`));
    assert.match(await H.copyThrough(c, 'btn-copy-play'), new RegExp(`\\*\\*Withdrawals\\*\\*\n\n- \\w{3}, \\d\\d \\w{3} \\d{4} \\d\\d:\\d\\d UTC: ${a} dropped out, nobody came in, and none of their matches count`));
  });

  test('a group: a substitute takes over the record, under the new name', async () => {
    const { c } = await drawn({ format: 'rr', groups: 1, groupMax: 4, players: names(6).join('\n') });
    const key = [...c.document.querySelectorAll('#play-view [data-match]')][0].dataset.match, [a, b] = matchOf(c, key).getAttribute('aria-label').match(/: (\w+) vs (\w+)/).slice(1);
    enter(c, key, `${a} wins 2–0`);
    leave(c, a, 'next');
    const table = c.document.querySelector('#play-view table').textContent;
    assert.ok(!table.includes(a)); assert.match(table, /P5/);
    assert.match(matchOf(c, key).textContent, new RegExp(`${a} 2–0 ${b}`));
    assert.match(c.document.querySelector('#play-view tbody tr').textContent, /P5.*1–0/);
  });

  test('a form that was left open cannot log someone who is out by now, and closes when another draw is opened', async () => {
    const { c } = await drawn({ players: names(8).join('\n') }), [a, b] = matchOf(c, '1.1').getAttribute('aria-label').match(/: (\w+) vs (\w+)/).slice(1), first = stored(c)[0].id;
    c.$('wd-open').click(); change(c, 'wd-out', a); change(c, 'wd-in', 'none');
    enter(c, '1.1', `${b} wins 2–0`);
    const submit = () => { c.$('wd-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true })); return c.$('wd-problem').textContent; };
    assert.equal(submit(), `${a} has no matches left to drop out of.`);
    assert.equal(stored(c)[0].log.length, 0);
    // A second draw with the same players: the form belongs to the first one
    const storage = Object.fromEntries(Object.entries(c.window.localStorage)), other = await boot({ storage });
    await H.hostDraw(other, { players: names(8).reverse().join('\n') }); other.$('btn-to-play').click();
    other.$('wd-open').click();
    await other.window.eval('openSavedDraw')(first);
    await H.waitFor(() => other.window.eval('lastDraw?.policyHash') === first, { message: 'the first draw' });
    assert.ok(other.$('wd-form').classList.contains('hidden'));
  });

  test('a button that asks twice asks again when another draw was opened in between', async () => {
    const { c } = await drawn({ players: names(8).join('\n') }), first = stored(c)[0].id;
    enter(c, '1.1', matchOf(c, '1.1').getAttribute('aria-label').match(/: (\w+) vs/)[1] + ' wins 2–0');
    const other = await boot({ storage: Object.fromEntries(Object.entries(c.window.localStorage)) });
    await H.hostDraw(other, { players: names(8).reverse().join('\n') }); other.$('btn-to-play').click();
    other.$('btn-clear-play').click();
    await other.window.eval('openSavedDraw')(first);
    await H.waitFor(() => other.window.eval('lastDraw?.policyHash') === first, { message: 'the first draw' });
    const results = () => Object.keys(stored(other).find(d => d.id === first).results).length;
    other.$('btn-clear-play').click(); assert.equal(results(), 1, 'the first click here only asks');
    other.$('btn-clear-play').click(); assert.equal(results(), 0);
  });

  test('names that cannot come in are refused', async () => {
    const { c } = await drawn({ players: names(4).join('\n') }), [out, other] = c.window.eval('playState().leavers');
    for (const [name, why] of [['', /Enter the name/], [other.toLowerCase(), /already in the draw/], ['@' + other, /already in the draw/], ['~BYE 1', /reserved/], ['@everyone', /notify/]]) { assert.match(leave(c, out, name), why); c.$('wd-cancel').click(); }
    c.$('wd-open').click(); change(c, 'wd-in', 'other'); c.$('wd-name').value = 'Zed'; c.$('wd-at').value = '';
    c.$('wd-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true }));
    assert.match(c.$('wd-problem').textContent, /date and time/);
    assert.equal(stored(c)[0].log.length, 0);
  });

  test('a player may leave, come back in another place and leave again: every finished match keeps its own name', () => {
    const pairs = [['A', 'B', 1, 4], ['C', 'D', 2, 3]], log = P.call('cleanLog', [{ at: 1, id: 'A', out: 'A', in: 'X', kept: ['1.1'] }, { at: 2, id: 'C', out: 'C', in: 'A', kept: [] }, { at: 3, id: 'C', out: 'A', in: 'Y', kept: ['1.2'] }]);
    const r = plain(P.call('bracketRounds', pairs, { '1.1': [0], '1.2': [0] }, true, log));
    assert.deepEqual(r.map(x => x.map(m => m.sides)), [[['A', 'B'], ['A', 'D']], [['X', 'Y']]]);
  });

  test('the log is part of History and of an exported file, hostile entries do no harm, and its post does not confuse Verify', async () => {
    const { c, d } = await drawn({ players: names(5).join('\n') }), out = c.window.eval('playState().leavers')[0];
    leave(c, out, '<img src=x onerror=alert(1)>');
    assert.equal(c.document.querySelector('#panel-play img'), null);
    const file = JSON.stringify({ app: 'pokemon-perfect-pairings', draws: stored(c) }), post = await H.copyThrough(c, 'btn-copy-play');
    c.$('btn-history').click(); assert.match(c.$('history-list').textContent, /1 withdrawal/);
    const other = await boot({ storage: { 'pp-history': JSON.stringify(stored(c).map(x => ({ ...x, log: [] }))) } });
    await other.window.eval('importHistory')(file);
    assert.equal(stored(other)[0].log[0].out, out);
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, `${d.resultsPost}\n\n${post}`]))).banner, /VERIFIED/);
    const clean = v => plain(P.call('cleanLog', v));
    assert.deepEqual(clean([null, 1, {}, { id: 'a', out: 'a' }, { id: 'a', out: 'a', at: -1 }, { id: 'a', out: '', at: 5 }, { id: 3, out: 'a', at: 5 }]), []);
    assert.deepEqual(clean([{ id: 'a', out: 'a', at: 5, in: {}, kept: [1, '1.1', 'x'.repeat(50)], void: 1, late: true }]), [{ at: 5, id: 'a', out: 'a', in: '', kept: ['1.1'], void: false, late: false, note: '' }]);
  });

  test('a result never ends up with other players: random results, corrections, withdrawals, late substitutes and undoing (600 brackets)', () => {
    const rnd = mulberry32(4242), int = n => Math.floor(rnd() * n), seen = { undone: 0, dropped: 0, late: 0, refused: 0 };
    for (let i = 0; i < 600; i++) {
      const size = 2 ** (2 + int(3)), pairs = Array.from({ length: size / 2 }, (_, k) => [`p${2 * k}`, k && rnd() < 0.2 ? `~BYE ${k}` : `p${2 * k + 1}`, 1, 2]), entered = {};
      let results = {}, log = [];
      const all = l => plain(P.call('bracketRounds', pairs, results, true, l || log)).flat(), unaffected = after => plain(P.call('unaffectedResults', pairs, results, true, log, after)), count = x => Object.keys(x).length;
      const kept = id => all().filter(m => m.ids.includes(id) && m.result && !m.walkover).map(m => m.key);
      const check = what => { const now = new Map(all().map(m => [m.key, m])); for (const k in results) { assert.ok(now.get(k).known, `${what}: ${k} is not reached`); assert.deepEqual(now.get(k).ids, entered[k], `${what}: ${k} has other players`); } };
      for (let n = 0; n < 25; n++) {
        const open = all().filter(m => m.known), m = open[int(open.length)], x = rnd();
        if (!m) break;
        const side = int(2), id = m.ids[side], gone = plain(P.call('holder', log, id)).gone, lost = all().some(y => y.result && y.ids[1 - y.side] === id);
        if (x < 0.6) {
          const r = rnd() < 0.15 ? null : rnd() < 0.15 ? result(null, 1, 1, { go: side }) : result(side, side ? 0 : 2, side ? 2 : 0);
          results = plain(P.call('changeBracket', pairs, results, m.key, r, true, log)).results; if (r) entered[m.key] = m.ids; check('a result');
        } else if (x < 0.85) {
          const entry = { at: n + 1, id, out: m.sides[side], in: gone || rnd() < 0.5 ? `new${n}` : '', kept: kept(id), void: false, late: !!gone };
          if (gone) { if (count(unaffected([...log, entry])) < count(results)) { seen.refused++; continue; } seen.late++; } else if (lost) continue;
          log = [...log, entry]; check(gone ? 'a late substitute' : 'a withdrawal');
        } else if (log.length) {
          const before = count(results); results = unaffected(log.slice(0, -1)); log = log.slice(0, -1); seen.undone++; seen.dropped += before - count(results); check('undoing');
        }
      }
    }
    assert.ok(Object.values(seen).every(x => x > 5), JSON.stringify(seen));
  });

  test('undoing a withdrawal takes the later results along that needed it, and says so', async () => {
    const { c } = await drawn({ players: names(8).join('\n') }), at = key => plain(P.call('bracketRounds', c.window.eval('lastDraw.pairs'), stored(c)[0].results, true, stored(c)[0].log)).flat().find(m => m.key === key);
    const [a, b] = at('1.1').sides, x = at('1.2').sides[0];
    enter(c, '1.2', `${x} wins 2–0`);
    leave(c, a, 'none');
    enter(c, '2.1', `${b} wins 2–0`);
    undo(c);
    assert.deepEqual([at('1.1').result, at('2.1').sides], [null, [null, x]]);
    assert.match(H.toastText(c), /1 later result went with it/);
    assert.deepEqual(Object.keys(stored(c)[0].results), ['1.2']);
  });

  test('someone who went through because the opponent left keeps their results when they leave later themselves', async () => {
    const { c } = await drawn({ players: names(8).join('\n') }), at = key => plain(P.call('bracketRounds', c.window.eval('lastDraw.pairs'), stored(c)[0].results, true, stored(c)[0].log)).flat().find(m => m.key === key);
    const [a, b] = at('1.1').sides, x = at('1.2').sides[0], [y, z] = [at('1.3').sides[0], at('1.4').sides[0]];
    leave(c, a, 'none');
    enter(c, '1.2', `${x} wins 2–0`); enter(c, '2.1', `${b} wins 2–1`);
    leave(c, b, 'none');
    assert.deepEqual([at('1.1').winner, at('2.1').winner, at('2.1').sides], [b, b, [b, x]]);
    enter(c, '1.3', `${y} wins 2–0`); enter(c, '1.4', `${z} wins 2–0`); enter(c, '2.2', `${z} wins 2–0`);
    assert.equal(at('3.1').winner, z);
    const md = await H.copyThrough(c, 'btn-copy-play');
    assert.ok(md.includes(`\\[1\\] ~~${a}~~ 0-\\*W **${b}** \\[8\\] (${a} withdrew)`) && md.includes(`\\[8→1\\] **${b}** 2-1 ~~${x}~~ \\[4\\]`) && md.includes(`\\[8→1\\] ~~${b}~~ 0-\\*W **${z}** \\[3→2\\] (${b} withdrew)`), md);
  });

  test('random tournaments with withdrawals always end, and only someone who is still there wins (400 brackets)', () => {
    const rnd = mulberry32(77);
    for (let i = 0; i < 400; i++) {
      const size = 2 ** (1 + Math.floor(rnd() * 4)), pairs = Array.from({ length: size / 2 }, (_, k) => [`p${2 * k}`, k && rnd() < 0.2 ? `~BYE ${k}` : `p${2 * k + 1}`, 1, 2]);
      let results = {}, log = [];
      for (let step = 0; ; step++) {
        const all = plain(P.call('bracketRounds', pairs, results, true, log)).flat(), open = all.filter(m => m.known && !m.result);
        for (const m of all) if (m.result && !m.walkover) assert.ok(results[m.key]);
        if (!open.length) {
          const last = all.at(-1), gone = log.filter(e => !e.in).map(e => e.id);
          if (last.winner) assert.ok(!gone.includes(last.through) || results[last.key]);
          else assert.ok(gone.length, 'only withdrawals leave a bracket without a winner');
          break;
        }
        assert.ok(step < 100);
        const m = open[Math.floor(rnd() * open.length)], side = Math.floor(rnd() * 2);
        if (rnd() < 0.25) log = [...log, { at: 1, id: m.ids[side], out: m.sides[side], in: rnd() < 0.5 ? `new${step}` : '', kept: all.filter(x => x.ids.includes(m.ids[side]) && x.result && !x.walkover).map(x => x.key), void: false }];
        else results = { ...results, [m.key]: [side, side ? 0 : 2, side ? 2 : 0] };
      }
    }
  });
});

describe('from groups to a bracket', () => {
  // Plays every match: the player whose name comes first in the alphabet wins, so A1-style names give known standings
  async function played(setup) {
    const x = await drawn({ format: 'rr', ...setup });
    for (const el of [...x.c.document.querySelectorAll('#play-view [data-match]')]) {
      const [a, b] = el.getAttribute('aria-label').match(/: (.+) vs (.+), no/).slice(1);
      enter(x.c, el.dataset.match, `${a < b ? a : b} wins 2–0`);
    }
    return x;
  }

  test('results that do not fit the length of the sets are pointed out, never changed, and brackets are left alone', async () => {
    const { c } = await played({ groups: 1, players: 'A\nB\nC\nD' }), note = () => c.$('play-misfits').textContent, length = v => { c.$('play-best-of').value = v; c.$('play-best-of').dispatchEvent(new c.window.Event('change')); };
    const keys = [...c.document.querySelectorAll('#play-view [data-match]')].map(e => e.dataset.match), save = (k, r) => c.window.eval('setResult')(k, { win: null, go: null, a: null, b: null, t: 0, how: '', at: 0, note: '', ...r });
    assert.equal(note(), '');
    const before = JSON.stringify(stored(c)[0].results);
    length('all 4'); assert.match(note(), /^6 results do not fit "All 4 battles played": . vs . \((?:2–0|0–2)\), .* and 1 more\. They still count as entered/);
    assert.equal(JSON.stringify(stored(c)[0].results), before);
    for (const k of keys) save(k, { a: 2, b: 2 }); assert.equal(note(), '');
    save(keys[0], { a: 1, b: 1, t: 2 }); assert.equal(note(), '');
    length('3'); assert.match(note(), /^5 results do not fit "First-to-2-wins \(~best of 3\)"/);
    // Battles unknown, and whatever the host settled, always fit
    for (const k of keys) save(k, { win: 0 }); assert.equal(note(), '');
    for (const how of ['A', 'F', 'W']) save(keys[0], { win: 1, a: 1, b: 0, how }); assert.equal(note(), '');
    save(keys[0], { win: 0, a: 1, b: 0 }); assert.match(note(), /^1 result does not fit .*\(1–0\)\./);
    save(keys[0], { win: 0, a: 2, b: 1, t: 3 }); assert.equal(note(), '');
    const b = await drawn({ format: 'bracket', players: 'A\nB\nC\nD' }); b.c.window.eval('setResult')('1.1', { win: 0, go: null, a: 3, b: 1, t: 0, how: '', at: 0, note: '' });
    assert.equal(b.c.$('play-misfits').textContent, '');
  });

  test('every score keeps its battles through saving, also when one of them is 0', async () => {
    const { c } = await drawn({ format: 'bracket', players: 'A\nB' }), clean = r => plain(c.window.eval('cleanResult')(r));
    for (let a = 0; a <= 11; a++) for (let b = 0; b <= 11; b++) for (const t of [0, 2]) { const r = { win: a > b ? 0 : a < b ? 1 : null, go: null, a, b, t, how: '', at: 0, note: '' }; assert.deepEqual(clean(JSON.parse(JSON.stringify(r))), r); }
  });

  test('fixed places never let two players of a group meet in round one (2 to 16 groups, up to 4 going through)', () => {
    for (let G = 2; G <= 16; G++) for (let N = 1; N <= 4; N++) {
      const groups = Array.from({ length: G }, (_, i) => ({ g: { letter: String.fromCharCode(65 + i) }, table: Array.from({ length: N }, (_, p) => ({ name: `${i}.${p}`, won: 3 - p, tied: 0, lost: p, played: 3, battlesTied: 0, battlesGiven: 0, battlesWon: 6 + (i * 7 + p * 3) % 5, battlesLost: 6 })) }));
      const tiers = P.call('qualifiers', groups, N), seeds = P.call('fixedSeeds', tiers), order = P.call('generateBracketOrder', 2 ** Math.max(1, Math.ceil(Math.log2(G * N))));
      assert.equal(new Set(seeds.map(s => s.name)).size, G * N);
      seeds.forEach((s, i) => assert.equal(s.place, Math.floor(i / G) + 1, 'winners stay above runners-up'));
      for (let i = 0; i < order.length; i += 2) { const [a, b] = [seeds[order[i] - 1], seeds[order[i + 1] - 1]]; if (a && b) assert.notEqual(a.letter, b.letter, `${G} groups, ${N} through`); }
    }
  });

  test('it waits until every match is played and every tie that matters is settled', async () => {
    const { c } = await drawn({ format: 'rr', groups: 2, players: names(6).join('\n') });
    assert.ok(c.$('btn-stage').disabled);
    const keys = [...c.document.querySelectorAll('#play-view [data-match]')].map(x => x.dataset.match);
    for (const key of keys.slice(0, -1)) { click(c, matchOf(c, key)); click(c, c.document.querySelector('#match-sides button')); }
    assert.match(c.$('stage-problem').textContent, /1 match still to be played/);
    assert.ok(c.$('btn-stage').disabled);
  });

  test('fixed: the bracket is made at once, linked both ways, and verifies like any draw', async () => {
    const { c } = await played({ groups: 4, players: names(16, 'P').map(n => n.padStart(3, '0')).join('\n') });
    c.$('stage-mode').value = 'fixed'; c.$('stage-mode').dispatchEvent(new c.window.Event('change'));
    assert.equal(c.$('btn-stage').disabled, false, c.$('stage-problem').textContent);
    const parent = stored(c)[0].id;
    c.$('btn-stage').click();
    await H.waitFor(() => /bracket is ready/.test(H.toastText(c)), { message: 'the bracket' });
    const child = stored(c).find(d => d.from === parent);
    assert.ok(child);
    assert.equal(child.event.round, 'Knockout');
    assert.match(c.$('play-bracket').textContent, /Every player is seeded, so nothing was left to a draw/);
    assert.equal(c.$('play-count').textContent, '0 of 7 matches processed');
    c.$('tab-generate').click();
    c.$('btn-send-to-verify').click();
    assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    c.$('tab-play').click();
    [...c.$('play-links').querySelectorAll('button')].find(b => /Back to the groups/.test(b.textContent)).click();
    await H.waitFor(() => c.document.querySelectorAll('#play-view table').length === 4, { message: 'the groups again' });
    [...c.$('play-links').querySelectorAll('button')].find(b => /Open the bracket/.test(b.textContent)).click();
    await H.waitFor(() => c.$('play-bracket'), { message: 'the bracket again' });
  });

  test('part-drawn: winners are seeded, the rest are drawn with rivals kept apart, and the usual steps lead to a linked, verified bracket', async () => {
    const { c } = await played({ groups: 4, players: names(16, 'P').map(n => n.padStart(3, '0')).join('\n') });
    const winners = [...c.document.querySelectorAll('#play-view table')].map(t => t.querySelector('tbody th').lastChild.textContent), parent = stored(c)[0].id;
    c.$('btn-stage').click();
    await H.waitFor(() => /Announce a draw time/.test(H.toastText(c)));
    assert.deepEqual(c.$('gen-seeded').value.split('\n').sort(), winners.sort());
    assert.equal(c.$('gen-players').value.split('\n').length, 4);
    c.$('btn-copy-announcement').click();
    await H.waitFor(() => stored(c).some(d => /^announced/.test(d.id) && d.from === parent), { message: 'the announcement keeps the link' });
    c.$('tab-generate').click();
    c.$('gen-timestamp').value = TS; c.$('gen-timestamp').dispatchEvent(new c.window.Event('input', { bubbles: true }));
    const list = await H.copyThrough(c, 'btn-copy-listpost');
    await H.fetchDrand(c); await H.generate(c);
    const post = await H.copyThrough(c, 'btn-copy-results');
    assert.match(list, /\*\*Version:\*\* 2[\s\S]*\*\*Kept apart in round one:\*\* [A-D]{4} [A-D]{4} \(the group/);
    assert.match((await H.runVerify(await H.verifierFrom([list, post]))).banner, /VERIFIED/);
    assert.ok(stored(c).some(d => d.seed && d.from === parent && d.event.round === 'Knockout'));
    // An unrelated draw afterwards is not linked
    c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click();
    H.fillGenerate(c, { players: 'X\nY\nZ' });
    await H.copyThrough(c, 'btn-copy-listpost');
    assert.equal(stored(c).find(d => d.players === 'X\nY\nZ').from, '');
  });

  test('fully drawn: nobody is seeded, and rivals are only kept apart if the host asks for it', async () => {
    const { c } = await played({ groups: 4, players: names(16, 'P').map(n => n.padStart(3, '0')).join('\n') });
    const set = (id, v) => { if (typeof v === 'boolean') c.$(id).checked = v; else c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('change', { bubbles: true })); };
    assert.equal(c.$('stage-mode').value, 'part'); assert.ok(c.$('stage-apart').checked);
    set('stage-mode', 'full');
    assert.ok(!c.$('stage-apart').checked);
    assert.doesNotMatch(c.$('stage-players').textContent, /Seeds/);
    const id = stored(c)[0].id;
    c.$('btn-stage').click();
    await H.waitFor(() => /Announce a draw time/.test(H.toastText(c)));
    assert.equal(c.$('gen-seeded').value, ''); assert.equal(c.$('gen-players').value.split('\n').length, 8);
    assert.equal(c.$('opt-apart-note').textContent, '');
    assert.equal(c.window.eval('getOptions().version'), 2);
    await c.window.eval('openSavedDraw')(id);
    await H.waitFor(() => !c.$('panel-play').classList.contains('hidden'));
    set('stage-mode', 'full'); set('stage-apart', true);
    c.$('btn-stage').click();
    await H.waitFor(() => /kept apart in round one/.test(c.$('opt-apart-note').textContent));
    assert.equal(c.window.eval('getOptions().version'), 2);
  });

  test('an announced next stage keeps its players and groups for the day of the draw', async () => {
    const { c } = await played({ groups: 4, players: names(16, 'P').map(n => n.padStart(3, '0')).join('\n') });
    c.$('btn-stage').click();
    await H.waitFor(() => /Announce a draw time/.test(H.toastText(c)));
    const players = c.$('gen-players').value, seeded = c.$('gen-seeded').value, apart = c.window.eval('apartLetters()');
    c.$('btn-copy-announcement').click();
    await H.waitFor(() => stored(c).some(d => /^announced/.test(d.id)));
    const later = await boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') } });
    later.$('btn-history').click();
    [...later.document.querySelectorAll('#history-list li')].find(li => /^announced/.test(li.dataset.id)).querySelector('[data-action="open"]').click();
    await H.waitFor(() => /the players are on the Generate tab/.test(H.toastText(later)), { message: 'the announcement' });
    assert.deepEqual([later.$('gen-players').value, later.$('gen-seeded').value, later.window.eval('apartLetters()')], [players, seeded, apart]);
    await new Promise(r => setTimeout(r, 300));   // the page is still updating the possible draws; closing it now would fail the run
  });

  test('two brackets announced for the same time stay apart: names, players, group stage and progress', async () => {
    const { c } = await played({ groups: 4, players: names(16, 'P').map(n => n.padStart(3, '0')).join('\n') }), stage = stored(c)[0].id;
    const type = (id, v) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); }, ts = String(Math.floor(Date.now() / 1000) + 86400);
    const announced = () => stored(c).filter(d => /^announced/.test(d.id)), find = t => stored(c).find(d => d.event.tournament === t);
    c.$('btn-stage').click();
    await H.waitFor(() => /Announce a draw time/.test(H.toastText(c)));
    type('gen-tournament', 'Main Cup'); c.$('gen-timestamp').value = ts;
    assert.ok(c.window.eval('saveAnnouncement')(Number(ts)));
    const players = c.$('gen-players').value;
    // The plate: a new draw at the same time, with its own names
    c.$('btn-history').click(); c.$('btn-history-new').click(); if (/again/.test(c.$('btn-history-new').textContent)) c.$('btn-history-new').click();
    await H.waitFor(() => /New draw started/.test(H.toastText(c)));
    c.$('gen-timestamp').value = ts; type('gen-tournament', 'Plate');
    assert.equal(announced().length, 1); assert.equal(find('Main Cup').waiting.players, players, 'typing the other name does not rename it');
    assert.equal(c.window.eval('drawProgress().done[0]'), false, 'the plate is not announced yet');
    assert.ok(c.window.eval('saveAnnouncement')(Number(ts)));
    assert.equal(c.window.eval('drawProgress().done[0]'), true);
    assert.deepEqual(announced().map(d => [d.event.tournament, !!d.waiting, d.from]).sort(), [['Main Cup', true, stage], ['Plate', false, '']]);
    // Copied again, it is still the same one
    c.window.eval('saveAnnouncement')(Number(ts)); assert.equal(announced().length, 2);
    // Its list replaces its own announcement only
    c.$('opt-format').value = 'bracket';
    type('gen-players', ['w', 'x', 'y', 'z'].join('\n')); c.$('btn-copy-listpost').click();
    await H.waitFor(() => stored(c).some(d => d.event.tournament === 'Plate' && !/^announced/.test(d.id)));
    assert.deepEqual(announced().map(d => d.event.tournament), ['Main Cup']);
    assert.deepEqual([find('Plate').from, find('Plate').announced], ['', true]);
    // The main cup opens with its players, and is linked to its groups once it is posted
    const id = announced()[0].id; await c.window.eval('openSavedDraw')(id);
    await H.waitFor(() => c.$('gen-players').value === players);
    c.$('btn-copy-listpost').click();
    await H.waitFor(() => !announced().length);
    assert.equal(find('Main Cup').from, stage);
    // Both survive a move to another browser that has announced something for that time as well
    const waiting = { ...find('Plate'), id: `announced-${ts}`, seeded: '', players: '', event: { community: '', tournament: 'Third', round: '' } }, other = await boot({ storage: { 'pp-history': JSON.stringify([waiting]) } });
    const file = t => ({ ...waiting, event: { community: '', tournament: t, round: '' } });
    assert.deepEqual(plain(await other.window.eval('importHistory')(JSON.stringify({ app: 'pokemon-perfect-pairings', draws: [file('Third'), file('Fourth'), { ...file('x'), id: `announced-${ts}-x` }] }))), { added: 1, known: 1, bad: 1 });
    assert.deepEqual(stored(other).map(d => d.event.tournament).sort(), ['Fourth', 'Third']);
  });
});

describe('the next round of a bracket that is drawn one round at a time', () => {
  const res = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : win === 1 ? 0 : 1, b: win === 1 ? 2 : win === 0 ? 0 : 1, t: 0, how: '', at: 0, note: '', ...more });
  const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history')), P = n => Array.from({ length: n }, (_, i) => `P${i + 1}`), wait = () => new Promise(r => setTimeout(r, 60));
  const start = async (seeded, players, round = '1') => {
    const c = await H.boot(); c.$('gen-round').value = round;
    await H.hostDraw(c, { seeded: seeded.join('\n'), players: players.join('\n'), pad: false }); c.$('btn-to-play').click(); return c;
  };
  const shown = (c, id) => !c.$(id).classList.contains('hidden'), state = c => c.window.eval('playState()');
  const go = async c => { const was = c.$('gen-round').value; c.$('btn-next-round').click(); await H.waitFor(() => c.$('gen-round').value !== was); await wait(); };
  const drawIt = async c => { c.$('gen-timestamp').value = H.TS; c.$('gen-timestamp').dispatchEvent(new c.window.Event('input')); await wait(); await H.fetchDrand(c); const l = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); const r = await H.copyThrough(c, 'btn-copy-results'); c.$('btn-to-play').click(); return [l, r]; };

  test('from the first round to the winner: players, seeds, round and settings are filled in, and every round verifies', async () => {
    const c = await start(['S1', 'S2', 'S3'], P(8)); c.$('play-best-of').value = '7'; c.$('play-best-of').dispatchEvent(new c.window.Event('change'));
    assert.equal(shown(c, 'next-round'), true); assert.equal(shown(c, 'stage'), true); assert.equal(c.$('btn-stage').disabled, true); assert.match(c.$('next-round-problem').textContent, /still to be played/); assert.equal(c.$('btn-next-round').disabled, true);
    let left = 11;
    for (let round = 1; ; round++) {
      // S2 loses the first round. Otherwise the seeds win, or whoever is named first
      for (const m of state(c).matches) { const win = m.sides[0] === 'S2' ? 1 : m.sides[1] === 'S2' ? 0 : /^S/.test(m.sides[1]) && !/^S/.test(m.sides[0]) ? 1 : 0; c.window.eval('setResult')(m.key, res(win)); }
      const s = state(c), on = [...s.all].map(m => m.through); left = Math.ceil(left / 2); assert.equal(on.length, left);
      if (left === 1) { assert.equal(s.winner, on[0]); assert.equal(shown(c, 'next-round'), false); assert.equal(c.$('play-winner').textContent, `Winner: ${on[0]}`); break; }
      assert.equal(c.$('btn-next-round').disabled, false); await go(c);
      assert.deepEqual([c.$('gen-round').value, c.$('opt-format').value, c.$('opt-pad').checked, c.$('gen-timestamp').value], [String(round + 1), 'bracket', false, '']);
      const seeded = c.$('gen-seeded').value.split('\n').filter(Boolean), players = c.$('gen-players').value.split('\n').filter(Boolean);
      assert.deepEqual([...seeded, ...players].sort(), [...on].sort()); assert.deepEqual(seeded, ['S1', 'S3'].filter(x => on.includes(x))); assert.deepEqual(players, P(8).filter(x => on.includes(x)), 'in the order of the list');
      const posts = await drawIt(c), v = await H.runVerify(await H.verifierFrom(posts)); assert.match(v.banner, /VERIFIED/);
      assert.doesNotMatch(c.$('panel-play').textContent, /First round/);
      assert.equal(c.$('play-best-of').value, '7', 'sets are as long as before'); assert.match(c.$('play-links').textContent, /Back to the round before/);
    }
    assert.deepEqual(stored(c).map(d => d.event.round).sort(), ['1', '2', '3', '4']);
  });

  test('the name of the next round: numbers go up, and "Round of 16" goes down to the players who are left', async () => {
    for (const [name, wanted] of [['Round of 16', 'Round of 6'], ['Top 12', 'Top 6'], ['Last 16', 'Last 6'], ['1', '2'], ['Round 9', 'Round 10'], ['Winners Round 2', 'Winners Round 3'], ['Semis', 'Round 2'], ['', 'Round 2'], ['Season 3 Finals', 'Round 2']]) {
      const c = await start([], P(12), name);
      for (const m of state(c).matches) c.window.eval('setResult')(m.key, res(0));
      assert.equal(c.window.eval('nextOneRound(playState())').round, wanted, name);
    }
  });

  test('drawing a round again keeps its link to the round before and the length of its sets', async () => {
    for (const reopen of [false, true]) {
      const c = await start([], P(8)); c.$('play-best-of').value = '7'; c.$('play-best-of').dispatchEvent(new c.window.Event('change'));
      for (const m of state(c).matches) c.window.eval('setResult')(m.key, res(0));
      const first = stored(c)[0].id; await go(c); await drawIt(c); const second = stored(c).find(d => d.event.round === '2');
      if (reopen) { await c.window.eval('openSavedDraw')(second.id); await wait(); }
      c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click(); await wait();
      c.$('gen-timestamp').value = String(Number(H.TS) - 300); c.$('gen-timestamp').dispatchEvent(new c.window.Event('input')); await wait(); await H.fetchDrand(c); await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); c.$('btn-to-play').click(); await wait();
      const again = stored(c).find(d => d.event.round === '2' && d.id !== second.id);
      assert.deepEqual([again.from, again.bestOf, Object.keys(again.results).length], [first, 7, 0]); assert.match(c.$('play-links').textContent, /Back to the round before/);
      // Another list after a new commitment is another draw
      c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click(); await wait();
      c.$('gen-players').value = 'X\nY\nZ\nW'; c.$('gen-players').dispatchEvent(new c.window.Event('input')); await wait(); await H.copyThrough(c, 'btn-copy-listpost'); await wait();
      const other = stored(c).find(d => d.players.startsWith('X')); assert.deepEqual([other.from, other.bestOf], ['', 3]);
      // A new draw has nothing to do with it
      c.$('btn-history-new').click(); await wait(); if (!/^$/.test(c.$('gen-players').value)) { c.$('btn-history-new').click(); await wait(); }
      assert.equal(c.window.eval('stageFrom + redrawOf'), '');
    }
  });

  test('a tie needs somebody who goes through, a substitute goes on, and someone who left does not', async () => {
    const c = await start([], P(8)), [m1, m2, m3, m4] = [...state(c).matches], set = (m, r) => c.window.eval('setResult')(m.key, r);
    set(m1, res(null)); set(m2, res(0)); set(m3, res(1)); set(m4, res(0));
    assert.match(c.$('next-round-problem').textContent, new RegExp(`${m1.sides[0]} and ${m1.sides[1]} tied`)); set(m1, res(null, { go: 1 })); assert.equal(c.$('next-round-problem').textContent, '');
    const log = (id, inn, kept) => ({ at: 9, id, out: id, in: inn, kept, void: false, late: false, note: '' });
    c.window.eval('saveResults')(() => ({ log: [log(m2.sides[0], 'Sub', [m2.key]), log(m3.sides[1], '', [m3.key])] }));
    assert.match(c.$('next-round-note').textContent, /^3 players go on/); await go(c);
    assert.deepEqual(c.$('gen-players').value.split('\n').sort(), [m1.sides[1], 'Sub', m4.sides[0]].sort());
  });

  test('the round goes up from any name that ends with a number, and is counted when it has none', async () => {
    for (const [from, to] of [['Round 1', 'Round 2'], ['R9', 'R10'], ['', 'Round 2'], ['Qualifier', 'Round 2']]) {
      const c = await start([], P(4), from); state(c).matches.forEach(m => c.window.eval('setResult')(m.key, res(0))); await go(c); assert.equal(c.$('gen-round').value, to, from);
    }
  });

  test('an announced next round keeps its players and stays one round, and the round before says so', async () => {
    const c = await start(['S1'], P(7)); state(c).matches.forEach(m => c.window.eval('setResult')(m.key, res(0))); await go(c); const lists = [c.$('gen-seeded').value, c.$('gen-players').value];
    c.$('btn-copy-announcement').click(); await wait(); const id = stored(c).find(d => /^announced/.test(d.id)).id, first = stored(c).find(d => !/^announced/.test(d.id)).id;
    const later = await H.boot({ storage: Object.fromEntries(Object.entries(c.window.localStorage)) }); await later.window.eval('openSavedDraw')(id); await wait();
    assert.deepEqual([later.$('gen-seeded').value, later.$('gen-players').value, later.$('opt-pad').checked, later.$('gen-round').value], [...lists, false, '2']);
    await later.window.eval('openSavedDraw')(first); await H.waitFor(() => /next round has already been set up/.test(later.$('play-hint').textContent)); assert.match(later.$('play-links').textContent, /Open the next round/);
  });

  test('a padded bracket, groups and a single match do not offer it', async () => {
    const c = await H.boot(); await H.hostDraw(c, { players: P(4).join('\n') }); c.$('btn-to-play').click(); assert.equal(shown(c, 'next-round'), false);
    const one = await start([], P(2)); assert.equal(shown(one, 'next-round'), false);
  });
});
