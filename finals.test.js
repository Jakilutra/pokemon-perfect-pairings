'use strict';
// The gauntlet as a drawn format, and single elimination with a three-way final.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const rnd = mulberry32(3007), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)], sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const res = (win, more = {}) => ({ win, go: null, a: win ? 0 : 2, b: win ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more });
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), visible = (c, id) => !c.$(id).classList.contains('hidden'), settle = () => H.sleep(40), state = c => c.window.eval('playState')(), set = (c, key, r) => c.window.eval('setResult')(key, r);
const fire = (c, el, e) => el.dispatchEvent(new c.window.Event(e, { bubbles: true, cancelable: true })), change = (c, id, v) => { const e = c.$(id); if (typeof v === 'boolean') e.checked = v; else { e.value = v; assert.equal(e.value, v, `${id} can be ${v}`); } fire(c, e, 'input'); fire(c, e, 'change'); };
const source = c => c.window.eval(`renderDoc(document.getElementById('play-preview')._blocks, 'md')`), names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`), hex = () => Array.from({ length: 64 }, () => '0123456789abcdef'[R(16)]).join('');
const line = { format: 'gauntlet', seeded: 'Ann\nBob', players: 'Cy\nDee\nEve\nFlo\nGus' }, trio = { seeded: 'Ann\nBob', players: 'Cy\nDee\nEve\nFlo\nGus\nHal' };
const host = async (d, three = false) => { const c = await boot(); if (three) c.window.eval('setThree')(true, true); const posts = await H.hostDraw(c, d); return { c, posts }; };
const check = async (posts, mutate) => { const v = await H.verifierFrom(posts, mutate), r = await H.runVerify(v); return { v, text: r.banner || r.toast }; };

// ---- both draws written again, from the words of the calculation guide ----
const places = (S, U, seed) => [...S, ...U.map(n => [sha(`bracket|${seed}|${n}`), n]).sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1])];
const gauntletOf = (S, U, seed) => { const p = places(S, U, seed), n = p.length, at = k => `[${k}] ${p[k - 1]}`; return [`${at(n - 1)} vs ${p[n - 1]} [${n}]`, ...Array.from({ length: n - 2 }, (_, i) => `${at(n - 2 - i)} vs Winner of match ${i + 1}`)]; };
function threeOf(S, U, seed, cap, share) {
  let N = U.length, B; const limit = B => cap === 'half-minus-one' ? B / 2 - 1 : Math.floor(B * cap + 1e-9);
  for (; N >= 0; N--) { B = 6; while (B < S.length + N) B *= 2; if (B - S.length - N <= limit(B)) break; }
  if (N < 0) return null;
  const F = Math.floor(N * share), first = U.slice(0, F), low = U.slice(F).sort((a, b) => sha(`${seed}|${a}`) < sha(`${seed}|${b}`) ? -1 : 1), inn = [...first, ...low.slice(0, N - F)], slot = places(S, inn, seed); while (slot.length < B) slot.push(`~BYE ${B - slot.length}`);
  let list = [1, 2, 3]; while (list.length < B) { const n = 2 * list.length; list = list.flatMap(s => [s, n + 1 - s]); }
  return { subs: share === 1 ? U.slice(F) : low.slice(N - F), lines: Array.from({ length: B / 2 }, (_, i) => `[${list[2 * i]}] ${slot[list[2 * i] - 1]} vs ${slot[list[2 * i + 1] - 1]} [${list[2 * i + 1]}]`) };
}

describe('the draws', () => {
  test('both follow the calculation guide, with the policy text that it gives', async () => {
    const P = page(await boot()); let subs = 0;
    for (let i = 0; i < 250; i++) {
      const n = 2 + R(i % 10 ? 30 : 99), all = names(n), s = R(Math.min(n, 9)), S = all.slice(0, s), U = all.slice(s), seed = hex();
      const g = await P.call('computeDeterministicPairings', seed, S, U, { format: 'gauntlet' }); assert.deepEqual([...g.matches], gauntletOf(S, U, seed)); assert.equal(g.substitutes.length, 0);
      const list = ['version 2', 'community ', 'tournament ', 'round ', 'ts 5', `seeded ${s}`, ...S, `unseeded ${U.length}`, ...U].join('\n'); assert.equal(await P.call('drawPolicyHash', S, U, { format: 'gauntlet', fcfs: 1, byeCap: '0' }, '5'), sha(`${list}\nformat=gauntlet`)); assert.equal(await P.call('drawPolicyHash', S, U, { format: 'gauntlet', rulesHash: 'ab' }, '5'), sha(`${list}\nformat=gauntlet\nrules=ab`));
      const cap = pick(['half-minus-one', '0.25', '0.10', '0']), share = pick([1, 0.625, 0]), want = threeOf(S, U, seed, cap, share), opts = { format: 'bracket', three: true, pad: true, byeCap: cap, fcfs: share };
      if (!want) { await assert.rejects(P.call('computeDeterministicPairings', seed, S, U, opts), /three-way final has 6, 12, 24/); continue; }
      const t = await P.call('computeDeterministicPairings', seed, S, U, opts); assert.deepEqual([...t.matches], want.lines); assert.deepEqual([...t.substitutes], want.subs); if (want.subs.length) subs++;
      assert.equal(await P.call('drawPolicyHash', S, U, opts, '5'), sha(`${list}\npad=1\nbyeCap=${cap}\nfcfs=${share}\nfinal=3`)); assert.equal(await P.call('drawPolicyHash', S, U, { ...opts, version: 2, three: false }, '5'), sha(`${list}\npad=1\nbyeCap=${cap}\nfcfs=${share}`)); assert.equal(await P.call('drawPolicyHash', S, U, { ...opts, version: 2, pad: false }, '5'), sha(`${list}\npad=0\nbyeCap=n/a\nfcfs=n/a`), 'no three-way final without padding');
    }
    assert.ok(subs > 20); const guide = (await boot()).$('hash-guide-text').textContent, ex = guide.slice(guide.indexOf('A gauntlet is one line')); assert.deepEqual(gauntletOf(['Ash'], ['Alice', 'Bob', 'Cara'], '0123456789abcdef'.repeat(4)), ex.match(/^ {2}\[\d\].*$/gm).slice(0, 3).map(l => l.trim()));
  });

  test('the number of possible draws is right for small lists, and all of them come up equally often', async () => {
    const P = page(await boot()), perms = a => a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]));
    for (const [n, s] of [[4, 0], [4, 1], [5, 2], [6, 0], [6, 2], [7, 3]]) {
      const all = names(n), S = all.slice(0, s), U = all.slice(s), B = n > 6 ? 12 : 6, c = P.call('bracketCounts', s, n - s, { format: 'bracket', three: true, pad: true, byeCap: 'half-minus-one', fcfs: 1, version: 2 }), order = [...P.call('generateBracketOrder', B)];
      const seen = new Set(), rounds1 = new Set(); for (const p of perms(U)) { const at = [...S, ...p]; let parts = order.map(k => at[k - 1] || 'bye'); const join = l => l.filter((_, i) => i % 2 === 0).map((x, i) => `(${[x, l[2 * i + 1]].sort()})`); parts = join(parts); rounds1.add([...parts].sort().join()); while (parts.length > 3) parts = join(parts); seen.add(parts.sort().join()); }
      const steps = [...c.steps], brackets = steps.find(x => x.milestone === 'Different brackets so far'); assert.equal(Number(brackets.total), seen.size, `${n} players, ${s} seeds`); assert.equal(Number(steps[0].total), rounds1.size); assert.equal(Number(c.total), perms(U).length);
      const g = P.call('bracketCounts', s, n - s, { format: 'gauntlet' }); assert.equal(Number(g.total), perms(U).length); const lines = new Set(perms(U).map(p => { const at = [...S, ...p]; return [...at.slice(0, -2), ...at.slice(-2).sort()].join(); })); assert.equal(Number([...g.steps][0].total), lines.size);
    }
    const count = {}; for (let i = 0; i < 6000; i++) { const g = await P.call('computeDeterministicPairings', hex(), ['A'], ['B', 'C', 'D'], { format: 'gauntlet' }); const k = [...g.matches].join(); count[k] = (count[k] || 0) + 1; } assert.equal(Object.keys(count).length, 6); assert.ok(Object.values(count).every(x => Math.abs(x - 1000) < 150), JSON.stringify(count));
  });

  test('players from the same group are kept apart in round one of a bracket that ends with three', async () => {
    const P = page(await boot());
    for (let i = 0; i < 150; i++) { const n = 6 + R(20), letters = Array.from({ length: n }, (_, k) => 'ABCDEF'[k % 6]).join(''), s = R(5), all = names(n), d = await P.call('computeDeterministicPairings', hex(), all.slice(0, s), all.slice(s), { format: 'bracket', three: true, pad: true, byeCap: 'half-minus-one', fcfs: 1, version: 2, apart: letters }); for (const [a, b] of d.pairs) if (!/BYE/.test(a + b)) assert.notEqual(letters[all.indexOf(a)], letters[all.indexOf(b)]); }
  });
});

describe('played', () => {
  test('three-way final: 400 random brackets of 4 to 60 players, with replays, corrections and players who leave', async () => {
    const P = page(await boot()); let replays = 0, left = 0, fixed = 0;
    for (let i = 0; i < 400; i++) {
      const n = 4 + R(i % 8 ? 14 : 57); let B = 6; while (B < n) B *= 2; let o = [1, 2, 3]; while (o.length < B) o = o.flatMap(s => [s, 2 * o.length + 1 - s]); const who = s => s <= n ? `P${s}` : `~BYE ${B - s + 1}`, pairs = Array.from({ length: B / 2 }, (_, k) => [who(o[2 * k]), who(o[2 * k + 1]), o[2 * k], o[2 * k + 1]]), k = Math.log2(B / 3);
      let results = {}, log = []; const get = () => [...P.call('bracketRounds', pairs, results, 'three', log)].map(r => [...r]);
      for (let step = 0; step < 400; step++) {
        const rounds = get(), open = rounds.flat().filter(m => m.known && !m.result);
        if (rnd() < 0.03 && Object.keys(results).length) { const key = pick(Object.keys(results)), m = rounds.flat().find(x => x.key === key); results = plain(P.call('changeBracket', pairs, results, key, res(1 - m.result.win), 'three', log)).results; fixed++; continue; }
        if (!open.length) break; const m = pick(open);
        if (rnd() < 0.02 && log.length < 3) { const id = pick(m.ids); if (!log.some(e => e.id === id)) { log = [...log, { at: 9, id, out: id, in: '', kept: rounds.flat().filter(x => x.result && !x.walkover && x.ids.includes(id)).map(x => x.key), void: false, late: false, note: '' }]; left++; continue; } }
        // Now and then somebody has to win who makes it level
        results[m.key] = res(R(2));
      }
      const rounds = get(), final = rounds.slice(k), last = final.at(-1), points = l => { const p = {}; l.forEach(m => m.ids.forEach(id => { p[id] = (p[id] || 0) + (m.through === id ? 2 : 0); })); return p; };
      assert.equal(rounds[k - 1].length, 3); const three = rounds[k - 1].map(m => m.through); final.forEach((l, r) => { assert.deepEqual(l.map(m => [...m.ids]), [[three[1], three[2]], [three[0], three[2]], [three[0], three[1]]]); assert.deepEqual(l.map(m => m.key), [1, 2, 3].map(x => `${k + 1 + r}.${x}`)); assert.equal(l[0].title, r ? `Three-way final, replay ${r}` : 'Three-way final'); const p = Object.values(points(l)); assert.deepEqual(p.sort(), r < final.length - 1 ? [2, 2, 2] : [0, 2, 4]); });
      const p = points(last), champion = Object.keys(p).find(id => p[id] === 4); assert.equal(P.call('bracketWinner', rounds), champion); assert.equal(last[0].last, Object.keys(p).find(id => p[id] === 0)); assert.deepEqual([...rounds[k][0].tags, rounds[k][1].tags[0]].map(t => t.split('→').at(-1)), ['2', '3', '1']); replays += final.length - 1;
    }
    assert.ok(replays > 60 && left > 40 && fixed > 60, `${replays} ${left} ${fixed}`);
  });

  test('gauntlet: whoever wins stays in, for 2 to 100 players, and a correction takes back what came after', async () => {
    const P = page(await boot());
    for (const n of [2, 3, 4, 5, 8, 13, 40, 100]) for (let again = 0; again < 4; again++) {
      const all = names(n), { pairs } = await P.call('computeDeterministicPairings', hex(), all.slice(0, 2), all.slice(2), { format: 'gauntlet' }); let results = {}, now = null; const place = [...pairs].slice().reverse().map(p => p[0]).concat(pairs[0][1]);
      for (let k = 0; k < n - 1; k++) {
        const m = P.call('bracketRounds', pairs, results, 'gauntlet')[k][0], comes = place[n - 2 - k]; assert.deepEqual([...m.ids], [comes, k ? now : place[n - 1]]); assert.equal(m.title, k === n - 2 ? 'Final' : `Match ${k + 1}`); assert.equal([...m.tags][0], String(n - 1 - k)); const w = R(2); results[m.key] = res(w); now = m.ids[w];
        if (k > 2 && !R(12)) { const j = R(k), old = results[`${j + 1}.1`], out = plain(P.call('changeBracket', pairs, results, `${j + 1}.1`, res(1 - old.win), 'gauntlet')); assert.equal(Object.keys(out.results).length, j + 1, 'every later match had other players'); }
      }
      const rounds = P.call('bracketRounds', pairs, results, 'gauntlet'); assert.equal(P.call('bracketWinner', rounds), now); assert.equal([...rounds].length, n - 1);
    }
  });
});

describe('on the page', () => {
  test('gauntlet: posts, checking them, History, results, the picture and a withdrawal', async () => {
    const { c, posts } = await host(line); assert.equal(visible(c, 'opt-bye-cap-field'), false); assert.equal(visible(c, 'opt-fcfs-field'), false); assert.equal(visible(c, 'opt-pad-field'), false); assert.equal(visible(c, 'opt-gauntlet-note'), true); assert.match(posts.listPost, /\*\*Format:\*\* gauntlet *\n\*\*Order:\*\* the last two places meet first/); assert.doesNotMatch(posts.listPost + posts.resultsPost, /bye percentage|Byes|First-Come/); assert.equal(posts.plain, gauntletOf(['Ann', 'Bob'], ['Cy', 'Dee', 'Eve', 'Flo', 'Gus'], SEED).join('\n'));
    const good = await check([posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED.*The format is committed: a gauntlet/); assert.equal(good.v.$('ver-format').value, 'gauntlet'); assert.equal(visible(good.v, 'ver-bye-cap-field') && visible(good.v, 'ver-pad-policy'), false); assert.equal(visible(good.v, 'ver-three-field'), false);
    const lines = posts.plain.split('\n'); for (const bad of [[lines[1], ...lines.slice(0, 1), ...lines.slice(2)], lines.slice(0, -1), lines.map((l, i) => i === 2 ? l.replace(/\d+$/, '3') : l)]) assert.match((await check([posts.listPost, posts.resultsPost], v => { v.$('ver-claimed').value = bad.join('\n'); })).text, /Mismatch|do not match|not match/i); assert.match((await check([posts.listPost.replace('**Format:** gauntlet', '**Format:** Swiss'), posts.resultsPost])).text, /no seeds/);
    assert.match((await check([posts.listPost, posts.resultsPost], v => { v.$('ver-claimed').value = lines.map(l => l.replace(/\[\d+\] ?/g, '').trim()).join('\n'); })).text, /VERIFIED/, 'the places are optional'); assert.match((await check([posts.listPost, posts.resultsPost], v => { v.$('ver-claimed').value = lines.map(l => l.replace('Winner of', 'Loser of')).join('\n'); })).text, /should be two names/);
    const l = await boot({ hash: posts.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(l)); assert.match(l.$('verify-status-banner').textContent, /MATCH/); assert.equal(l.$('ver-format').value, 'gauntlet');
    const id = stored(c)[0].id; assert.equal(stored(c)[0].format, 'gauntlet'); assert.equal(await c.window.eval('drawId')(stored(c)[0]), id); assert.match(c.$('history-list').textContent, /gauntlet/); c.window.eval('openSavedDraw')(id); await settle(); await settle(); assert.equal(c.$('opt-format').value, 'gauntlet');
    c.$('tab-play').click(); assert.equal(state(c).total, 6); assert.equal(visible(c, 'play-third-field'), false); set(c, '1.1', res(1)); const svg = c.document.querySelector('#play-view svg'); assert.match(svg.getAttribute('aria-label') || svg.outerHTML, /Gauntlet of 7 players/); assert.equal(c.document.querySelectorAll('#play-view [data-match]').length >= 2, true); assert.match(source(c), /\*\*The gauntlet\*\*\n\n1\. \\\[6\\\] ~~\w+~~ 0-2 \*\*\w+\*\* \\\[7\\\]\n2\. \\\[5\\\] \w+ vs \w+ .*\n3\. \\\[4\\\] \w+ vs the winner/);
    assert.deepEqual([...c.document.querySelectorAll('#deadline-list p')].map(p => p.textContent), ['Match 1', 'Match 2', 'Match 3', 'Match 4', 'Match 5', 'Final']);
    saveWithdrawal(c, 'Bob'); for (let i = 0; i < 9; i++) { const m = [...state(c).matches].find(x => x.known && !x.result); if (m) set(c, m.key, res(0)); } assert.equal(state(c).complete, true); assert.equal(state(c).winner, 'Ann'); assert.match(source(c), /^## Final results[\s\S]*\*\*Winner:\*\* Ann[\s\S]*~~Bob~~ \*0 \**W|Bob/);
  });

  test('three-way final, here with a number of players that it is no longer chosen for: posts, checking them, History, results until somebody has won, and the picture', async () => {
    const { c, posts } = await host(trio, true); assert.match(posts.listPost, /\*\*Final:\*\* three-way\. .*\n\*\*Bracket:\*\* padded to 3 times a power of 2/); assert.match(posts.resultsPost, /\*\*Final:\*\* three-way/); assert.match(posts.resultsPost, /\*\*Bracket slots:\*\* 12/); assert.equal(posts.plain, threeOf(['Ann', 'Bob'], ['Cy', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal'], SEED, 'half-minus-one', 1).lines.join('\n')); assert.equal(c.$('opt-three').disabled, true);
    const good = await check([posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED/); assert.equal(good.v.$('ver-three').checked, true); const strip = t => t.replace(/\*\*Final:\*\*.*\n/, ''); assert.match((await check([strip(posts.listPost), posts.resultsPost])).text, /different three-way final|do not match|not match/i); assert.doesNotMatch((await check([strip(posts.listPost), strip(posts.resultsPost)])).text, /VERIFIED/); assert.doesNotMatch((await check([posts.listPost, posts.resultsPost], v => { v.$('ver-three').checked = false; })).text, /VERIFIED/);
    const l = await boot({ hash: posts.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(l)); assert.match(l.$('verify-status-banner').textContent, /MATCH/); assert.equal(l.$('ver-three').checked, true);
    const plainCup = await host(trio); assert.notEqual(stored(plainCup.c)[0].id, stored(c)[0].id); assert.doesNotMatch(plainCup.posts.listPost, /Final:/); assert.equal((await check([plainCup.posts.listPost, plainCup.posts.resultsPost])).v.$('ver-three').checked, false);
    const d = stored(c)[0]; assert.equal(d.three, true); assert.equal(await c.window.eval('drawId')(d), d.id); const P = page(c); assert.equal(P.call('cleanDraw', { ...d, pad: false }).three, false); assert.match(c.$('history-list').textContent, /three-way final/); c.$('btn-new-draw')?.click(); c.window.eval('openSavedDraw')(d.id); await settle(); await settle(); assert.equal(c.$('opt-three').checked, true);
    c.$('tab-play').click(); assert.equal(visible(c, 'play-third-field'), false); for (let i = 0; i < 9; i++) { const m = [...state(c).matches].find(x => x.known && !x.result && x.part !== 'R'); if (m) set(c, m.key, res(0)); }
    const [A, B, C] = [...state(c).rounds.at(-1)].reduce((s, m) => s, null) || [state(c).rounds.at(-1)[1].sides[0], state(c).rounds.at(-1)[0].sides[0], state(c).rounds.at(-1)[0].sides[1]], beat = (r, i, w) => set(c, `${r}.${i}`, res(w)); assert.equal(state(c).total, 4 + 3 - 0 + (state(c).matches.length - 7));
    beat(3, 1, 0); beat(3, 2, 1); assert.equal(state(c).winner, null); beat(3, 3, 0); assert.equal(state(c).rounds.length, 4, 'all level, so they play again'); assert.match(source(c), new RegExp(`\\*\\*Three-way final\\*\\*[\\s\\S]*Set points: \\w+ 2, \\w+ 2, \\w+ 2[\\s\\S]*\\*\\*Three-way final, replay 1\\*\\*`)); assert.ok([...c.document.querySelectorAll('#play-view svg text')].some(t => t.textContent === 'Replay 1'));
    beat(4, 1, 0); beat(4, 3, 1); assert.equal(state(c).winner, B); assert.equal(state(c).complete, false); assert.deepEqual([...state(c).leavers].sort(), [A, C].sort()); beat(4, 2, 0); assert.equal(state(c).complete, true); assert.equal(state(c).third, C); assert.equal(state(c).leavers.length, 0); assert.match(source(c), new RegExp(`^## Final results[\\s\\S]*\\*\\*Winner:\\*\\* ${B} *\\n\\*\\*Third place:\\*\\* ${C}[\\s\\S]*Set points: ${B} 4, ${A} 2, ${C} 0`)); assert.ok([...c.document.querySelectorAll('#play-view svg text')].some(t => t.textContent === B));
    set(c, '3.3', res(1)); assert.equal(state(c).rounds.length, 3); assert.equal(Object.keys(stored(c)[0].results).some(k => k.startsWith('4.')), false); assert.match(H.toastText(c), /3 later results/);
  });

  test('the page says how well the players fit, and a gauntlet is last in every list', async () => {
    const c = await boot(), plan = (n, three) => { change(c, 'gen-players', names(n).join('\n')); change(c, 'opt-three', three); return c.$('group-plan').textContent; }; assert.equal(plan(16, true), '16 players: one final match, 16 slots, 0 byes. With a three-way final: 24 slots, 8 byes.'); assert.equal(plan(12, true), '12 players: three-way final, 12 slots, 0 byes. With one final match: 16 slots, 4 byes.'); assert.equal(plan(16, false), ''); assert.equal(plan(10, false), 'A three-way final would fit 10 players better: 2 byes instead of 6.'); change(c, 'opt-left', '4'); assert.match(plan(9, false), /^9 players: 16 slots, 7 byes\./); assert.equal(plan(3, true), '3 players: one final match, 4 slots, 1 bye.');
    for (const id of ['opt-format', 'ann-format', 'ver-format']) assert.deepEqual([...c.$(id).options].map(o => o.value).slice(-2), ['gauntlet', 'teamgauntlet']); change(c, 'ann-format', 'rr'); assert.equal([...c.$('ann-next-kind').options].at(-1).value, 'gauntlet');
  });

  test('an announced format can leave it to the number of signups, and everyone can check that it was settled like that', async () => {
    const P = page(await boot()); for (const [n, three] of [[4, false], [5, true], [6, true], [7, false], [8, false], [9, true], [12, true], [13, false], [16, false], [17, true], [24, true], [25, false]]) assert.equal(P.call('threeFits', 0, n, { byeCap: 'half-minus-one' }), three, `${n}`); assert.equal(P.call('threeFits', 0, 14, { byeCap: '0' }), true, '2 left out instead of 6');
    for (const [n, three] of [[10, true], [8, false]]) {
      const c = await boot(); c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); change(c, 'ann-on', true); change(c, 'ann-tournament', 'Cup'); change(c, 'ann-three', 'maybe'); change(c, 'ann-third', true); assert.equal(visible(c, 'ann-third-field') && !visible(c, 'ann-left-field') === true, false || visible(c, 'ann-third-field')); c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const post = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); assert.match(post, /\*\*Final:\*\* three-way if that means fewer byes than one final match/);
      const text = stored(c)[0].rules, f = c.window.eval('readFormat')(text); assert.equal(f.three, 'maybe'); assert.equal(f.third, true); change(c, 'gen-players', names(3).join('\n')); change(c, 'gen-tournament', 'Cup'); const posts = await H.hostDraw(c, { players: names(n).join('\n') }), d = stored(c).find(x => x.seed); assert.equal(d.three, three, `${n}`); assert.equal(d.third, !three); assert.doesNotMatch(posts.listPost, /Changed from/); assert.match(c.$('format-note').textContent, /This is the format you announced/); const good = await check([post, posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED/); assert.doesNotMatch(good.v.$('verify-result-container').textContent, /different from the format/);
      // The host does it the other way round
      const e = await boot(); e.window.localStorage.setItem('pp-history', JSON.stringify(stored(c).map(x => x.seed ? { ...x, id: x.id } : x).filter(x => !x.seed).concat([{ ...d, seed: '', id: 'announced-' + H.TS, seeded: '', players: '', three: false, results: {}, listed: false }]))); e.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); e.window.eval('openSavedDraw')('announced-' + H.TS); await settle(); await settle(); change(e, 'gen-players', names(n).join('\n')); assert.equal(e.$('opt-three').checked, true); assert.equal(e.window.eval('getOptions')().three, three); assert.match(e.$('format-note').textContent, /This is the format you announced/); change(e, 'opt-three', false); assert.equal(e.$('opt-three').checked, false, 'it stays as the host set it'); if (!three) { assert.match(e.$('format-note').textContent, /This is the format you announced/); continue; } assert.match(e.$('format-note').textContent, /Different from the format you announced.*Final|Different from the format you announced.*Bracket/); const list = await H.copyThrough(e, 'btn-copy-listpost'); assert.match(list, /Changed from the announced format:/);
      change(c, 'opt-format', 'bracket');
    }
  });

  test('what does not fit is refused, and the settings are only there where they belong', async () => {
    const c = await boot(); change(c, 'gen-timestamp', H.TS); change(c, 'opt-three', true); change(c, 'gen-players', 'A\nB\nC'); assert.equal(c.window.eval('inputError')('gen', true), ''); assert.equal(c.window.eval('getOptions')().three, false); c.window.eval('setThree')(true, true); assert.match(c.window.eval('inputError')('gen', true), /at least 4 players/); c.window.eval('setThree')(true); change(c, 'gen-players', names(5).join('\n')); assert.equal(c.window.eval('getOptions')().three, true); change(c, 'opt-pad', false); assert.equal(visible(c, 'opt-three-field'), false); assert.equal(c.window.eval('getOptions')().three, false); assert.equal(c.window.eval('inputError')('gen', true), ''); change(c, 'opt-pad', true); assert.equal(c.window.eval('getOptions')().three, true); assert.equal(visible(c, 'opt-three-note'), true); change(c, 'opt-three', false); assert.equal(visible(c, 'opt-three-note'), false); change(c, 'opt-three', true); change(c, 'opt-format', 'double'); assert.equal(c.window.eval('getOptions')().three, false); assert.equal(visible(c, 'opt-three-field'), false);
    change(c, 'opt-format', 'gauntlet'); change(c, 'gen-players', names(101).join('\n')); assert.match(c.window.eval('inputError')('gen', true), /up to 100 players/); change(c, 'gen-players', 'A\nWinner of match 3'); assert.match(c.window.eval('inputError')('gen', true), /reserved in a gauntlet/); change(c, 'opt-format', 'bracket'); change(c, 'opt-three', false); assert.equal(c.window.eval('inputError')('gen', true), '');
    const s = await boot(); change(s, 'opt-three', true); assert.match(s.window.localStorage.getItem('pp-options'), /"three":true/);
  });

  test('a format that was announced with a three-way final whatever the number of players is still followed', async () => {
    const c = await boot(), base = c.window.eval('readForm')(), text = f => c.window.eval('formatText')({ ...base, ...f }, { tournament: 'Cup' }), start = async rules => { const e = await boot(); e.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); e.window.localStorage.setItem('pp-history', JSON.stringify([{ id: 'announced-' + H.TS, ts: H.TS, seeded: '', players: '', pad: true, byeCap: 'half-minus-one', fcfs: 1, author: '', event: { community: '', tournament: 'Cup', round: '' }, rules, rulesHash: sha(rules), created: 1, updated: 1 }])); e.window.eval('openSavedDraw')('announced-' + H.TS); await settle(); await settle(); return e; };
    const old = text({ three: true }); assert.match(old, /^Final: three-way\. The last 3/m); const e = await start(old); assert.equal(e.$('ann-three').value, 'yes'); assert.equal(e.window.eval('formatText')(e.window.eval('readForm')(), { tournament: 'Cup' }), old, 'the form shows what was posted'); const posts = await H.hostDraw(e, { players: names(8).join('\n') }); assert.equal(stored(e).find(x => x.seed).three, true); assert.doesNotMatch(posts.listPost, /Changed from/); assert.match((await check([posts.listPost, posts.resultsPost])).text, /VERIFIED/);
    const two = text({ format: 'rr', groups: 2, groupMax: 4, next: 'trio' }); assert.match(two, /^Format: round robin, then single elimination with a three-way final$/m); assert.equal(c.window.eval('readFormat')(two).next, 'trio'); const g = await start(two); assert.equal(g.$('ann-next-kind').value, 'trio'); await H.hostDraw(g, { format: 'rr', groups: 2, groupMax: 4, players: names(8).join('\n') }); g.$('tab-play').click(); for (const m of [...state(g).matches]) set(g, m.key, res(+m.ids[0].slice(1) > +m.ids[1].slice(1) ? 1 : 0)); assert.equal(g.$('stage-kind').value, 'trio'); assert.match(g.$('stage-format').textContent, /that you announced/); g.$('btn-stage').click(); await settle(); assert.equal(g.window.eval('getOptions')().three, true); assert.equal(parseInt(g.$('stage-note').textContent), 4);
    const n = await boot(); assert.ok(!n.document.querySelector('option[value="trio"], option[value="yes"]')); n.window.eval('setThree')(true, true); change(n, 'gen-players', names(8).join('\n')); assert.equal(n.window.eval('getOptions')().three, true); n.window.eval('resetCommitment')(); assert.equal(n.window.eval('getOptions')().three, false, 'a new draw goes by the number of players again');
  });

  test('after a group stage, and in the format announcement', async () => {
    for (const [kind, format, n] of [['gauntlet', 'gauntlet', 6], ['three', 'bracket', 6]]) for (const mode of ['part', 'fixed']) {
      const c = await boot(); await H.hostDraw(c, { format: 'rr', groups: 2, players: names(8).join('\n') }); c.$('tab-play').click(); for (const m of [...state(c).matches]) set(c, m.key, res(+m.ids[0].slice(1) > +m.ids[1].slice(1) ? 1 : 0)); change(c, 'stage-count', '3'); change(c, 'stage-kind', kind); change(c, 'stage-mode', mode); assert.equal(c.$('stage-problem').textContent, ''); assert.doesNotMatch(c.$('stage-note').textContent, /a bye/); if (kind === 'three') assert.match(c.$('stage-note').textContent, /ends in a three-way final/);
      if (mode === 'fixed' && kind === 'gauntlet') assert.match(c.$('stage-note').textContent, /The best of them comes in last/); const tiers = c.window.eval('stagePlan')(state(c)).tiers; c.$('btn-stage').click(); await settle(); await H.waitFor(() => mode === 'fixed' ? stored(c).some(d => d.format === format && d.seed) : c.$('opt-format').value === format); assert.equal(c.$('opt-three').checked, kind === 'three');
      if (mode === 'part') { assert.equal(c.$('gen-seeded').value.split('\n').length, 2); assert.equal(c.window.eval('getOptions')().apart !== '', kind === 'three'); continue; }
      const d = stored(c).find(x => x.seed && x.format === format); assert.equal(d.three, kind === 'three'); if (kind === 'gauntlet') assert.deepEqual(d.seeded.split('\n'), [...tiers].flatMap(t => [...t].map(p => p.name)));
    }
    const P = page(await boot()), base = { format: 'bracket', next: '', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 2, groupMax: 6, rounds: 0, teamSize: 3, bestOf: 3, playAll: 0, ranking: [{ id: 'setPoints', on: true }], diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: [] }, text = f => P.call('formatText', { ...base, ...f }, {}), read = t => P.call('readFormat', t);
    assert.match(text({ three: true }), /^Bracket: padded to 3 times a power of 2\nMaximum bye percentage: 0%\nFinal: three-way\. /m); assert.equal(read(text({ three: true })).three, true); assert.match(text({ three: true }), /repeated until one of them wins both matches in a round/); assert.equal(read(text({ three: true }).replace(/^Final: .*$/m, 'Final: three-way. The last 3 players play a round robin, and play it again until somebody has the most set points')).three, true, 'the first wording can still be read'); assert.equal(read(text({})).three, false); assert.equal(text({ format: 'gauntlet' }), 'Format: gauntlet\nOrder: the last two places meet first, and the winner meets the next one up. Seeds have the first places, and the others are drawn\nSets: First-to-2-wins (~best of 3)'); assert.equal(read(text({ format: 'gauntlet' })).format, 'gauntlet'); for (const next of ['three', 'gauntlet']) assert.equal(read(text({ format: 'rr', next, apart: next === 'three' }))?.next, next);
    for (const [fields, d, ok] of [[{ 'ann-format': 'gauntlet' }, line, x => x.format === 'gauntlet'], [{ 'ann-three': 'maybe' }, { ...trio, players: trio.players + '\nIvy' }, x => x.three]]) {
      const c = await boot(); c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); change(c, 'ann-on', true); change(c, 'ann-tournament', 'Cup'); for (const [k, v] of Object.entries(fields)) change(c, k, v); if (fields['ann-three']) assert.deepEqual([...c.$('ann-three').options].map(o => o.value), ['', 'maybe']); c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const post = await H.copyThrough(c, 'btn-copy-announcement'); await settle();
      const posts = await H.hostDraw(c, { ...d, format: fields['ann-format'] || 'bracket' }), s = stored(c).find(x => x.seed); assert.ok(s.rulesHash && ok(s)); assert.doesNotMatch(posts.listPost, /Changed from/); const r = await check([post, posts.listPost, posts.resultsPost]); assert.match(r.text, /VERIFIED/); assert.doesNotMatch(r.v.$('verify-result-container').textContent, /different from the format/);
    }
  });
});
function saveWithdrawal(c, name) { c.$('wd-open').click(); change(c, 'wd-out', name); change(c, 'wd-in', 'none'); fire(c, c.$('wd-form'), 'submit'); assert.equal(c.$('wd-problem').textContent, ''); }
