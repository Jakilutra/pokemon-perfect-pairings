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
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history'));
const matchOf = (c, key) => c.document.querySelector(`#play-view [data-match="${key}"]`);
const click = (c, el) => el.dispatchEvent(new c.window.MouseEvent('click', { bubbles: true }));
const dialogOpen = c => !c.$('match-dialog').classList.contains('hidden');
// Enters a result the way a host does: click the match, then the score under the winner's name ("Ann wins 2–1").
// Each button shows the score in the order of the two players, so the second player's win reads "1–2, Bob wins"
function enter(c, key, label) {
  click(c, matchOf(c, key));
  assert.ok(dialogOpen(c), `match ${key} opens`);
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
  const table = (g, r, order) => plain(P.call('standings', g, r, order)).table.map(x => `${x.pos}${x.level ? '=' : ''} ${x.name} ${x.won}-${x.lost} ${x.battlesWon - x.battlesLost}`);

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
    assert.equal(c.$('play-count').textContent, '0 of 3 matches played');
    assert.equal(matchOf(c, '2.1'), null, 'the final has no players yet');
    const sides = key => P.call('bracketRounds', c.window.eval('lastDraw.pairs'), stored(c)[0].results).flat().find(m => m.key === key).sides;
    const [a, b] = sides('1.1'), [x] = sides('1.2');
    enter(c, '1.1', `${b} wins 2–1`);
    assert.deepEqual(stored(c)[0].results, { '1.1': [1, 1, 2] });
    assert.equal(matchOf(c, '1.1').getAttribute('aria-label'), `Semifinals: ${b} beat ${a} 2–1`);
    assert.equal(c.document.activeElement, matchOf(c, '1.1'), 'focus returns to the match');
    enter(c, '1.2', `${x} wins, no score`);
    enter(c, '2.1', `${b} wins 2–0`);
    assert.equal(c.$('play-winner').textContent, `Winner: ${b}`);
    assert.equal(c.$('play-count').textContent, '3 of 3 matches played');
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
    assert.match(c.$('match-problem').textContent, /needs a winner/);
    type('1.5', '1'); assert.match(c.$('match-problem').textContent, /whole numbers/);
    type('6', '4');
    assert.deepEqual(stored(c)[0].results, { '1.1': [0, 6, 4] });
    click(c, matchOf(c, '1.1'));
    assert.equal(c.$('match-a').value, '6');
    c.$('match-dialog').dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(dialogOpen(c), false);
    assert.deepEqual(stored(c)[0].results, { '1.1': [0, 6, 4] }, 'Escape changes nothing');
    click(c, matchOf(c, '1.1')); c.$('match-clear').click();
    assert.deepEqual(stored(c)[0].results, {});
    matchOf(c, '1.2').dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.ok(dialogOpen(c), 'works from the keyboard');
  });

  test('"Best of" sets the scores on offer and is remembered with the draw', async () => {
    const { c } = await drawn({ players: names(4).join('\n') });
    const offered = () => { click(c, matchOf(c, '1.1')); const t = [...c.$('match-sides').querySelectorAll('button')].map(b => b.textContent); c.$('match-cancel').click(); return t.join(' '); };
    assert.equal(offered(), '2–0 2–1 Wins 0–2 1–2 Wins');
    for (const [n, text] of [['1', 'Wins Wins'], ['5', '3–0 3–1 3–2 Wins 0–3 1–3 2–3 Wins']]) {
      c.$('play-best-of').value = n; c.$('play-best-of').dispatchEvent(new c.window.Event('change'));
      assert.equal(offered(), text);
    }
    assert.equal(stored(c)[0].bestOf, 5);
  });

  test('groups: the table ranks as results come in, and level players are put in order by the host', async () => {
    const { c } = await drawn({ format: 'rr', players: 'Ann\nBob\nCy' });
    const rows = () => [...c.document.querySelectorAll('#play-view tbody tr')].map(tr => tr.querySelector('th').textContent + ' ' + [...tr.querySelectorAll('td')].slice(-2).map(t => t.textContent).join(' '));
    const beat = { Ann: 'Bob', Bob: 'Cy', Cy: 'Ann' };   // a circle
    for (const m of [...c.document.querySelectorAll('#play-view button[data-match]')]) {
      const [a, b] = m.getAttribute('aria-label').match(/: (\w+) vs (\w+)/).slice(1);
      enter(c, m.dataset.match, `${beat[a] === b ? a : b} wins 2–1`);
    }
    assert.deepEqual(rows(), ['1=Ann 1–1 0', '1=Bob 1–1 0', '1=Cy 1–1 0']);
    const first = [...c.document.querySelectorAll('#play-view [data-order]')].find(b => b.textContent === 'Cy');
    assert.match(first.closest('div.space-y-2').textContent, /Ann, Bob and Cy are level on everything/);
    click(c, first);
    assert.deepEqual(rows(), ['1Cy 1–1 0', '2Ann 1–1 0', '3Bob 1–1 0']);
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
    await H.page(other).call('importHistory', JSON.stringify({ app: 'pokemon-perfect-pairings', draws: [{ ...saved, results: { [key]: [1 - saved.results[key][0]] } }] }));
    assert.deepEqual(stored(other)[0].results, saved.results);
  });

  test('damaged results in a file are dropped, never shown', () => {
    const clean = r => plain(P.call('cleanResults', r));
    assert.deepEqual(clean({ '1.1': [0, 2, 1], 'A.2.1': [1], '1.2': [0, 1, 2], '1.3': [2], '1.4': [0, 2], '1.5': [0, 100, 1], '1.6': 'x', '0.1': [0], '<b>': [0], 'Q.1.1': [0], '1.7': [0, 2, 2], '1.8': [0, '2', '1'], constructor: [0] }), { '1.1': [0, 2, 1], 'A.2.1': [1] });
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
    assert.match(md, /\*\*Group A, standings\*\*\n\n1\. Player \d+: \d–\d \(Diff [+−]?\d+\)/);
    assert.match(md, /- \*\*Player \d+\*\* 2–0 Player \d+/);
    assert.match(md, /- Player \d+ vs Player \d+ \(to be played\)/);
    const parts = [...c.$('play-parts').querySelectorAll('[data-part]')];
    assert.ok(parts.length > 1);
    for (const b of parts) { const n = c.copied.length; b.click(); await H.waitFor(() => c.copied.length > n); assert.ok(c.copied.at(-1).length <= 2000); }
    const sel = c.document.querySelector('.fmt-select'); sel.value = 'bb'; sel.dispatchEvent(new c.window.Event('change'));
    assert.match(await H.copyThrough(c, 'btn-copy-play'), /\[HEADING=2\]Results so far\[\/HEADING\][\s\S]*\[\*\]\[B\]Player \d+\[\/B\] 2–0 Player \d+/);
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
    assert.equal(fixed.length, 7);
    assert.equal(new Set(fixed.map(x => x.id)).size, 7);
    assert.deepEqual(fixed.filter(x => x.on).map(x => x.id), ['setDiff']);
  });

  const rows = c => [...c.document.querySelectorAll('#ranking-list li')].map(li => (li.querySelector('input').checked ? '+' : '-') + li.dataset.rule);
  test('the list on the page: ticking, the arrow buttons and dragging change the table, are saved with the draw, and start the next group stage', async () => {
    const { c } = await drawn({ format: 'rr', players: names(4).join('\n') });
    assert.deepEqual(rows(c), ['+setPoints', '+headToHead', '+battleDiff', '-battlePoints', '-setRatio', '-battleRatio', '-setDiff']);
    const heads = () => [...c.document.querySelectorAll('#play-view thead th')].map(t => t.textContent).slice(4);
    assert.deepEqual(heads(), ['W–L', 'Diff']);
    const box = c.document.querySelector('[data-rule="battleRatio"] input'); box.checked = true; box.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    assert.deepEqual(heads(), ['W–L', 'Diff', 'Battle %']);
    click(c, c.document.querySelector('[data-rule="battleRatio"] [data-move="-1"]'));
    assert.equal(c.document.activeElement.closest('li').dataset.rule, 'battleRatio', 'focus stays with the row');
    assert.equal(rows(c).indexOf('+battleRatio'), 4);
    // Drag it to the top: jsdom has no layout, so each row is given a height
    const list = c.$('ranking-list');
    c.window.Element.prototype.getBoundingClientRect = function () { const i = [...list.children].indexOf(this); return { top: i * 50, height: 50, left: 0, width: 100, bottom: i * 50 + 50, right: 100 }; };
    const grip = c.document.querySelector('[data-rule="battleRatio"] .rank-grip'), at = (type, y) => grip.dispatchEvent(Object.assign(new c.window.MouseEvent(type, { bubbles: true, cancelable: true, clientY: y }), {}));
    at('pointerdown', 225); at('pointermove', 60); at('pointermove', 5); at('pointerup', 5);
    assert.deepEqual(rows(c), ['+battleRatio', '+setPoints', '+headToHead', '+battleDiff', '-battlePoints', '-setRatio', '-setDiff']);
    assert.equal(c.$('ranking-text').textContent, 'Ranked by battle win ratio, then set points, then head-to-head, then battle difference.');
    assert.equal(stored(c)[0].ranking[0].id, 'battleRatio');
    const storage = Object.fromEntries(Object.entries(c.window.localStorage));
    // Another group stage starts with the same rules. One that already has results keeps the rules it was played under.
    const later = await boot({ storage }); await H.hostDraw(later, { format: 'rr', players: names(5, 'Q').join('\n') }); later.$('btn-to-play').click();
    assert.equal(rows(later)[0], '+battleRatio');
    const old = await boot({ storage: { 'pp-ranking': storage['pp-ranking'], 'pp-history': JSON.stringify(stored(c).map(d => ({ ...d, ranking: undefined, results: { 'A.1.1': [0, 2, 0] } }))) } });
    old.$('btn-history').click(); old.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => rows(old).length, { message: 'the old group stage' });
    assert.equal(rows(old)[0], '+setPoints');
  });

  test('players of different groups are compared per set, so a larger group is no advantage', () => {
    const row = (name, won, lost, up, down) => ({ name, id: name, won, lost, played: won + lost, battlesWon: up, battlesLost: down });
    const groups = [{ g: { letter: 'A' }, table: [row('Big', 3, 1, 7, 3)] }, { g: { letter: 'B' }, table: [row('Small', 3, 0, 6, 1)] }, { g: { letter: 'C' }, table: [row('Third', 3, 0, 6, 0)] }];
    assert.deepEqual(plain(P.call('qualifiers', groups, 1))[0].map(x => x.name), ['Third', 'Small', 'Big']);
    assert.deepEqual(plain(P.call('qualifiers', groups, 1, rank('battlePoints')))[0].map(x => x.name), ['Small', 'Third', 'Big'], '2 per set each, then the letter');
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

  test('a bracket: without a substitute the opponent goes on, two missing players leave the match empty, and it all can be undone', async () => {
    const { c } = await drawn({ players: names(8).join('\n') });
    const at = key => plain(P.call('bracketRounds', c.window.eval('lastDraw.pairs'), stored(c)[0].results, true, stored(c)[0].log)).flat().find(m => m.key === key);
    const [a, b] = at('1.1').sides, [x, y] = at('1.2').sides;
    leave(c, a, 'none');
    assert.equal(at('1.1').winner, b);
    assert.match(matchOf(c, '1.1').getAttribute('aria-label'), new RegExp(`${b} goes on without playing, because ${a} withdrew`));
    assert.equal(c.$('play-count').textContent, '1 of 7 matches played');
    leave(c, b, 'none');
    assert.deepEqual([at('1.1').winner, at('1.1').empty], [null, true]);
    assert.equal(matchOf(c, '1.1'), null, 'nothing to enter there');
    assert.equal(c.$('play-count').textContent, '0 of 6 matches played');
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
    assert.deepEqual(clean([{ id: 'a', out: 'a', at: 5, in: {}, kept: [1, '1.1', 'x'.repeat(50)], void: 1, late: true }]), [{ at: 5, id: 'a', out: 'a', in: '', kept: ['1.1'], void: false, late: false }]);
  });

  test('random tournaments with withdrawals always end, and only someone who is still there wins (400 brackets)', () => {
    const rnd = mulberry32(77);
    for (let i = 0; i < 400; i++) {
      const size = 2 ** (1 + Math.floor(rnd() * 4)), pairs = Array.from({ length: size / 2 }, (_, k) => [`p${2 * k}`, k && rnd() < 0.2 ? `~BYE ${k}` : `p${2 * k + 1}`, 1, 2]);
      let results = {}, log = [];
      for (let step = 0; ; step++) {
        const all = plain(P.call('bracketRounds', pairs, results, true, log)).flat(), open = all.filter(m => m.known && !m.empty && !m.result);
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

  test('fixed places never let two players of a group meet in round one (2 to 16 groups, up to 4 going through)', () => {
    for (let G = 2; G <= 16; G++) for (let N = 1; N <= 4; N++) {
      const groups = Array.from({ length: G }, (_, i) => ({ g: { letter: String.fromCharCode(65 + i) }, table: Array.from({ length: N }, (_, p) => ({ name: `${i}.${p}`, won: 3 - p, lost: p, played: 3, battlesWon: 6 + (i * 7 + p * 3) % 5, battlesLost: 6 })) }));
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
    assert.equal(c.$('play-count').textContent, '0 of 7 matches played');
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
    assert.match(list, /\*\*Version:\*\* 3[\s\S]*\*\*Kept apart in round one:\*\* [A-D]{4} [A-D]{4} \(the group/);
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
    assert.equal(c.window.eval('getOptions().version'), 3);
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
  });
});
