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
  const table = (g, r, order) => plain(P.call('standings', g, r, order)).table.map(x => `${x.pos}${x.level ? '=' : ''} ${x.name} ${x.won}-${x.lost} ${x.diff}`);

  test('wins first, then the match between two level players, even against the game difference', () => {
    // Ann and Bob both win two; Ann beat Bob, while Bob has the better game difference
    assert.deepEqual(table(...group(['Ann', 'Bob', 'Cy', 'Dee'], ['Ann Bob 2-1', 'Bob Cy 2-0', 'Bob Dee 2-0', 'Ann Cy 2-1', 'Dee Ann 2-0', 'Cy Dee 2-1'])),
      ['1 Ann 2-1 0', '2 Bob 2-1 3', '3 Cy 1-2 -2', '4 Dee 1-2 -1']);
  });

  test('three players who beat each other in a circle go by game difference', () => {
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
      assert.equal(t.reduce((s, x) => s + x.diff, 0), 0);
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
    assert.match(md, /\*\*Group A, standings\*\*\n\n1\. Player \d+: \d–\d \([+−]?\d+\)/);
    assert.match(md, /- \*\*Player \d+\*\* 2–0 Player \d+/);
    assert.match(md, /- Player \d+ vs Player \d+ \(to be played\)/);
    const parts = [...c.$('play-parts').querySelectorAll('[data-part]')];
    assert.ok(parts.length > 1);
    for (const b of parts) { const n = c.copied.length; b.click(); await H.waitFor(() => c.copied.length > n); assert.ok(c.copied.at(-1).length <= 2000); }
    const sel = c.document.querySelector('.fmt-select'); sel.value = 'bb'; sel.dispatchEvent(new c.window.Event('change'));
    assert.match(await H.copyThrough(c, 'btn-copy-play'), /\[HEADING=2\]Results so far\[\/HEADING\][\s\S]*\[\*\]\[B\]Player \d+\[\/B\] 2–0 Player \d+/);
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
      const groups = Array.from({ length: G }, (_, i) => ({ g: { letter: String.fromCharCode(65 + i) }, table: Array.from({ length: N }, (_, p) => ({ name: `${i}.${p}`, won: 3 - p, played: 3, diff: (i * 7 + p * 3) % 5 })) }));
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

  test('drawn: winners are seeded, the rest are drawn, and the usual steps lead to a linked, verified bracket', async () => {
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
    assert.match((await H.runVerify(await H.verifierFrom([list, post]))).banner, /VERIFIED/);
    assert.ok(stored(c).some(d => d.seed && d.from === parent && d.event.round === 'Knockout'));
    // An unrelated draw afterwards is not linked
    c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click();
    H.fillGenerate(c, { players: 'X\nY\nZ' });
    await H.copyThrough(c, 'btn-copy-listpost');
    assert.equal(stored(c).find(d => d.players === 'X\nY\nZ').from, '');
  });
});
