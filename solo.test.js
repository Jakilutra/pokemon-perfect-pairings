'use strict';
// The champion match: the two players of a winning team of 2 play each other, in every format that one team wins.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(3));
const rnd = mulberry32(2099), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const result = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : 0, b: win === 1 ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more });
const lines = (n, k = 2) => Array.from({ length: n }, (_, i) => `Team ${i + 1}: ${Array.from({ length: k }, (_, j) => `T${i + 1}${'abcd'[j]}`).join(', ')}`);
const S = c => c.window.eval('playState()'), stored = c => JSON.parse(c.window.localStorage.getItem('pp-history'))[0];
const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else { el.value = v; assert.equal(el.value, v, `${id}=${v}`); } for (const t of ['input', 'change']) el.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const shown = (c, id) => !c.$(id).classList.contains('hidden'), put = (c, key, r) => c.window.eval('setResult')(key, r);
const post = c => H.copyThrough(c, 'btn-copy-play');
const wd = (c, out, how, name = '') => { c.$('wd-open').click(); set(c, 'wd-out', out); set(c, 'wd-in', how); c.$('wd-name').value = name; c.$('wd-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true })); return c.$('wd-problem').textContent; };
async function host(format, n, { solo = true, before = () => {}, k = 2, ...more } = {}) {
  const c = await boot(); before(c); await H.hostDraw(c, { format, players: lines(n, k).join('\n'), ...more }); c.$('tab-play').click();
  if (solo) set(c, 'play-solo', true); return c;
}
// Plays every open match but the champion match, one team stronger than the other by its number so that a table has a clear winner
function play(c, { random = true } = {}) {
  for (let i = 0; i < 900; i++) {
    const s = S(c), m = [...s.matches].find(m => m.known && !m.result && !m.off && m.key !== '99.1'); if (!m) return S(c);
    const no = x => Number(x.match(/\d+/)[0]); put(c, m.key, result(random ? R(2) : no(m.sides[0]) < no(m.sides[1]) ? 0 : 1));
  }
  throw new Error('It never ends');
}
const FORMATS = [['teams'], ['teamdouble'], ['teambo3'], ['teamgauntlet'], ['teamrr'], ['teamdiv'], ['teamswiss', c => set(c, 'opt-rounds', '1')]];

describe('who plays it', () => {
  test('in every format it is the two players of the team that won, once that is known, and whoever wins it is the champion', async () => {
    for (const [format, before] of FORMATS) for (const n of format === 'teamswiss' ? [2] : [3, 5]) {
      const c = await host(format, n, { before }), random = !/rr|div/.test(format);
      assert.ok(shown(c, 'play-solo-field'), format); assert.ok(!S(c).decider?.known);
      const s = play(c, { random }), own = lines(n).find(l => l.startsWith(`${s.winner}: `)).split(': ')[1].split(', ');
      assert.ok(s.winner, format); assert.deepEqual([...s.decider.sides], own); assert.equal(s.champion, null); assert.equal(s.complete, false); assert.equal(s.total - s.played, 1, format);
      assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner}`);
      const hit = c.document.querySelector('#play-view [data-match="99.1"]'); assert.ok(hit, format); assert.match(hit.getAttribute('aria-label'), /^Champion match: /);
      const w = R(2); put(c, '99.1', result(w)); const e = S(c);
      assert.equal(e.champion, own[w]); assert.equal(e.winner, s.winner); assert.equal(e.complete, true); assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner} · Champion: ${own[w]}`);
      const text = await post(c); assert.match(text, /Final results/); assert.match(text, new RegExp(`\\*\\*Champion:\\*\\* ${own[w]}`)); assert.match(text, /\*\*Champion match\*\*/); assert.ok(text.includes(w ? `${own[0]} 0-2 **${own[1]}**` : `**${own[0]}** 2-0 ${own[1]}`), text.slice(-300));
      if (!s.groups) assert.ok([...c.document.querySelectorAll('#play-view svg text')].some(t => t.textContent === 'Champion match'), format);
    }
  });

  test('the rest of the tournament is the same with it and without it', async () => {
    for (const [format, before] of FORMATS) {
      const c = await host(format, format === 'teamswiss' ? 4 : 5, { before, solo: false }); play(c); const view = s => plain([s.winner, s.total, s.played, s.complete, [...s.matches].map(m => [m.key, m.sides, m.side]), s.leavers.length]), was = view(S(c));
      set(c, 'play-solo', true); const now = view(S(c)); assert.equal(now[0], was[0]); assert.deepEqual(now[4].filter(m => m[0] !== '99.1'), was[4]); if (was[0]) assert.equal(now[1], was[1] + 1, format);
      set(c, 'play-solo', false); assert.deepEqual(view(S(c)), was);
    }
  });

  test('brackets with third place or a three-way final, to the end in any order', async () => {
    let left = 0;
    for (const [format, n, three] of [['teams', 4], ['teams', 6, true], ['teambo3', 4], ['teambo3', 6, true], ['teams', 2], ['teambo3', 2]]) for (const third of [false, true]) {
      for (const _ of [1, 2, 3]) { const c = await host(format, n, { before: c => { if (three) c.$('opt-three').checked = true; } }); if (third && n > 2) set(c, 'play-third', true);
      let early = false;
      for (let i = 0; i < 400; i++) { const open = [...S(c).matches].filter(m => m.known && !m.result); if (!open.length) break; const m = open.find(m => m.key === '99.1') || pick(i % 2 || !open.some(m => !m.forThird) ? open : open.filter(m => !m.forThird)); if (m.key === '99.1' && open.length > 1) early = true; put(c, m.key, result(R(2))); }
      const s = S(c); assert.ok(s.complete && s.champion && s.winner, JSON.stringify([format, n, three, third, s.complete, s.champion, s.winner, s.played, s.total])); if (!three || third) assert.equal(third && n > 2, !!s.third);   /* three-way: once all three have played, there is a third anyway */
      assert.equal(s.leavers.length, 0); if (early) left++;
    } }
    assert.ok(left > 0, 'it can be played before the match for third place');
  });

  test('it goes when another team wins, and stays when the same team still does', async () => {
    for (const [format, before] of FORMATS) {
      const c = await host(format, format === 'teamswiss' ? 2 : 3, { before }), s = play(c, { random: false }); assert.equal(s.winner, 'Team 1'); put(c, '99.1', result(1));
      // Every result the other way round, one after another
      const keys = [...s.matches].filter(m => m.result).map(m => m.key).reverse(); let went = false;
      for (const key of keys) { const m = [...S(c).matches].find(m => m.key === key); if (!m?.result) continue; put(c, key, result(1 - m.result.win)); const now = S(c), kept = '99.1' in stored(c).results; assert.equal(kept, now.winner === 'Team 1' && !went, `${format} ${key}`); if (!kept) { went = true; if (now.winner) assert.equal(now.champion, null); } }
      assert.ok(went, format);
    }
  });
});

describe('dropping out', () => {
  test('one of the two leaves: the other is the champion without playing, unless somebody comes in', async () => {
    for (const [format, before] of FORMATS) {
      const c = await host(format, format === 'teamswiss' ? 2 : 3, { before }); play(c, { random: false }); assert.deepEqual([...S(c).decider.sides], ['T1a', 'T1b']);
      if (!/rr|div|swiss/.test(format)) {
        assert.equal(wd(c, 'T1a', 'none'), ''); assert.equal(S(c).champion, 'T1b', format); assert.match(await post(c), /\(T1a withdrew\)/); assert.match(c.document.querySelector('[data-match="99.1"]').getAttribute('aria-label'), /T1b is the champion without playing, because T1a withdrew/);
        c.$('wd-undo').click(); c.$('wd-undo').click(); assert.equal(S(c).champion, null);
      }
      assert.equal(wd(c, 'T1a', 'other', 'Newcomer'), ''); const s = S(c); assert.equal(s.winner, 'Team 1'); assert.deepEqual([...s.decider.sides], ['Newcomer', 'T1b']); put(c, '99.1', result(0)); assert.equal(S(c).champion, 'Newcomer');
      c.$('wd-open').click(); assert.ok(![...c.$('wd-out').options].some(o => o.value.startsWith('team Team 1')), format); c.$('wd-cancel').click();
    }
  });
  test('somebody who comes in after it was played does not take over the name', async () => {
    const c = await host('teamrr', 3); play(c, { random: false }); put(c, '99.1', result(0)); assert.equal(wd(c, 'T1a', 'other', 'Late'), ''); assert.equal(S(c).champion, 'T1a');
  });
});

describe('the tickbox', () => {
  test('it is there for teams of 2 in a draw that one team wins, and nowhere else', async () => {
    const cases = [...FORMATS.flatMap(([f]) => [[f, 4, {}, true], [f, 4, { k: 3 }, false]]), ['teams', 4, { before: c => { c.$('opt-left').value = '2'; } }, false], ['teamrr', 6, { groups: 2 }, false], ['teamdiv', 6, { groups: 2 }, true], ['teamswiss', 8, { before: c => set(c, 'opt-rounds', [...c.$('opt-rounds').options].find(o => o.value.startsWith('w')).value) }, false]];
    for (const [format, n, more, yes] of cases) { const c = await host(format, n, { ...more, solo: false }); assert.equal(shown(c, 'play-solo-field'), yes, `${format} ${JSON.stringify(more)}`); set(c, 'play-solo', true); assert.equal(!!S(c).solo, yes); }
    for (const format of ['bracket', 'rr', 'bo3']) { const c = await boot(); await H.hostDraw(c, { format, players: 'A\nB\nC\nD' }); c.$('tab-play').click(); assert.equal(shown(c, 'play-solo-field'), false); }
  });
  test('it cannot be taken away while the match has a result', async () => {
    const c = await host('teams', 2); play(c); put(c, '99.1', result(0)); set(c, 'play-solo', false); assert.equal(c.$('play-solo').checked, true); assert.match(H.toastText(c), /has a result/); put(c, '99.1', null); set(c, 'play-solo', false); assert.equal(S(c).solo, false);
  });
  test('a tie needs a champion, a longer final counts for it, and it has a deadline and a reminder', async () => {
    const c = await host('teams', 2); set(c, 'play-length-1', '7'); play(c); c.document.querySelector('[data-match="99.1"]').dispatchEvent(new c.window.MouseEvent('click', { bubbles: true }));
    assert.equal(c.$('match-title').textContent, 'Champion match'); assert.match(c.$('match-sides').textContent, /4–3/); c.$('match-a').value = '3'; c.$('match-b').value = '3'; c.$('match-a').dispatchEvent(new c.window.Event('input', { bubbles: true })); assert.equal(c.$('match-favour-text').textContent, 'Who is the champion');
    c.$('match-form').dispatchEvent(new c.window.Event('submit', { bubbles: true, cancelable: true })); assert.equal(c.$('match-problem').textContent, 'Choose who is the champion.'); c.$('match-cancel').click();
    const at = Math.floor(Date.now() / 1000) + 7200, field = c.document.querySelector('#deadline-list input[data-round="99"]'); assert.ok(field); field.value = page(c).call('toField', at); field.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    assert.match(c.$('due-soon').textContent, /Champion match: battle deadline in 1 hour, 1 match still/); assert.match(await H.copyThrough(c, 'btn-copy-remind'), /Reminder: Champion match[\s\S]*@T\da vs @T\db/);
  });
  test('it is kept in History, and anything odd in a file is not taken on trust', async () => {
    const c = await host('teamrr', 3); play(c, { random: false }); put(c, '99.1', result(1)); const text = c.window.localStorage.getItem('pp-history'), d = JSON.parse(text); assert.equal(d[0].solo, true);
    const v = await boot({ storage: { 'pp-history': text } }); assert.equal(page(v).call('loadHistory')[0].solo, true); d[0].solo = 'yes'; const w = await boot({ storage: { 'pp-history': JSON.stringify(d) } }); assert.equal(page(w).call('loadHistory')[0].solo, false);
  });
});

describe('the announced format', () => {
  const base = P => ({ groups: 1, groupMax: 20, rounds: 3, until: 0, fcfs: 1, byeCap: 'half-minus-one', pad: true, reset: true, bestOf: 3, playAll: 0, ranking: P.get('DEFAULT_RANKING'), diagonal: false, through: 2, extra: 0, mode: 'part', apart: true, nextBestOf: 3, lengths: {}, labels: [], swaps: '', third: false, playoff: false, three: false, left: 0, tiers: '', tierDraw: false, other: [], next: '', teamSize: 2, solo: true });
  test('the text says it wherever one team of 2 wins at the end, and reads back the same', async () => {
    const P = page(await boot()), f0 = base(P); let yes = 0;
    for (const [f, on] of [...FORMATS.map(([format]) => [{ format }, true]), [{ format: 'teams', teamSize: 4 }, false], [{ format: 'bracket' }, false], [{ format: 'teamrr', groups: 4 }, false], [{ format: 'teamrr', groups: 0 }, true], [{ format: 'teamrr', groups: 4, next: 'teams' }, true], [{ format: 'teamrr', groups: 4, next: 'teambo3three' }, true], [{ format: 'teamswiss', until: 3, rounds: 5 }, false], [{ format: 'teams', left: 4 }, false], [{ format: 'teams', left: 4, next: 'teamgauntlet' }, true],
      [{ format: 'teamrr', groups: 4, next: 'teamrr', second: { groups: 2, rounds: 0, until: 0, bestOf: 3, playAll: 0, next: '', through: 2, extra: 0, mode: 'part', apart: true } }, false], [{ format: 'teamrr', groups: 4, next: 'teamrr', second: { groups: 2, rounds: 0, until: 0, bestOf: 3, playAll: 0, next: 'teamdouble', through: 2, extra: 0, mode: 'part', apart: true } }, true]]) {
      const text = P.call('formatText', { ...f0, ...f }, { community: '', tournament: 'Cup' }), has = /\nChampion match: the two players of the winning team play each other, to decide a single champion$/.test(text); assert.equal(has, on, text);
      if (f.until) continue; const back = P.call('readFormat', text); assert.ok(back, text); assert.equal(back.solo, on); if (on) yes++;
      assert.equal(P.call('formatText', { ...f0, ...f, solo: false }, { community: '', tournament: 'Cup' }), text.replace(/\nChampion match: .*$/, ''));
    }
    assert.ok(yes > 10);
  });
  test('the form offers it, and the draws of the tournament start with it at the right stage', async () => {
    const c = await boot(); c.$('tab-timestamp').click(); set(c, 'ann-on', true); set(c, 'ann-kind', 'rr'); assert.equal(shown(c, 'ann-solo-field'), false); set(c, 'ann-team-size', '3'); assert.equal(shown(c, 'ann-solo-field'), false); set(c, 'ann-team-size', '2'); assert.equal(shown(c, 'ann-solo-field'), true);
    set(c, 'ann-groups', '2'); assert.equal(shown(c, 'ann-solo-field'), false); set(c, 'ann-next-kind', 'teams'); assert.equal(shown(c, 'ann-solo-field'), true); set(c, 'ann-solo', true); assert.match(c.$('ann-more-text').textContent, /a single champion/);
    const P = page(c), text = P.call('formatText', P.call('readForm'), { community: '', tournament: 'Cup' }), f = P.call('readFormat', text); assert.equal(f.solo, true);
    const groups = { format: 'teamrr', groups: 2, groupMax: 20, teamSize: 2, stage: 1 }, bracket = { format: 'teams', pad: true, byeCap: 'half-minus-one', fcfs: 1, teamSize: 2, stage: 2 };
    assert.equal(P.call('playRules', f, groups).solo, false); assert.equal(P.call('playRules', f, bracket).solo, true);
    set(c, 'ann-solo', false); assert.doesNotMatch(P.call('formatText', P.call('readForm'), {}), /Champion match/);
  });
  test('a draw under that format has it from the start, and the results say so if it is taken away', async () => {
    const c = await boot(), ts = String(Math.floor(Date.now() / 1000) + 3600); c.$('tab-timestamp').click(); set(c, 'ann-on', true); set(c, 'ann-kind', 'bracket'); set(c, 'ann-team-size', '2'); set(c, 'ann-solo', true); const P = page(c), f = P.call('readForm'), text = P.call('formatText', f, { community: '', tournament: '' }), hash = await P.call('sha256Hex', text);
    c.window.eval('(t, h) => { announced = { text: t, hash: h, keep: true }; }')(text, hash); await H.hostDraw(c, { format: 'teams', players: lines(4).join('\n') }); assert.ok(ts); c.$('tab-play').click(); assert.equal(stored(c).rulesHash, hash); assert.equal(c.$('play-solo').checked, true); assert.match(c.$('play-format').textContent, /Played by the format you announced/);
    set(c, 'play-solo', false); assert.match(c.$('play-format').textContent, /Champion match: none \(announced: the two players/); c.$('btn-play-format').click(); assert.equal(c.$('play-solo').checked, true);
  });
  test('Swiss: ticked in the first round, it is still on in the last', async () => {
    const c = await host('teamswiss', 4, { before: c => set(c, 'opt-rounds', '2') }); play(c, { random: false }); assert.equal(S(c).decider, null); c.$('btn-next-round').click(); await H.sleep(60);
    c.$('gen-timestamp').value = String(Number(H.TS) + 3); c.$('gen-timestamp').dispatchEvent(new c.window.Event('input', { bubbles: true })); await H.fetchDrand(c); await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); c.$('tab-play').click(); assert.equal(S(c).swiss.round, 2); assert.equal(S(c).solo, true); const s = play(c, { random: false }); assert.equal(s.winner, 'Team 1'); assert.deepEqual([...s.decider.sides], ['T1a', 'T1b']);
  });
});
