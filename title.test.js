'use strict';
// The title match: whoever wins the tournament plays the reigning champion, who was not in it. In every format that one player or one team wins.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(3));
const rnd = mulberry32(4711), R = n => Math.floor(rnd() * n), pick = a => a[R(a.length)];
const result = (win, more = {}) => ({ win, go: null, a: win === 0 ? 2 : 0, b: win === 1 ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more });
const lines = (n, k) => Array.from({ length: n }, (_, i) => k ? `Team ${i + 1}: ${Array.from({ length: k }, (_, j) => `T${i + 1}${'abcd'[j]}`).join(', ')}` : `P${i + 1}`);
const champs = k => k ? `Champions: ${Array.from({ length: k }, (_, j) => `Red ${j + 1}`).join(', ')}` : 'Red';
const S = c => c.window.eval('playState()'), stored = c => JSON.parse(c.window.localStorage.getItem('pp-history'))[0];
const fire = (c, el, ...types) => { for (const t of types) el.dispatchEvent(new c.window.Event(t, { bubbles: true, cancelable: true })); };
const set = (c, id, v) => { const el = c.$(id); if (typeof v === 'boolean') el.checked = v; else { el.value = v; assert.equal(el.value, v, `${id}=${v}`); } fire(c, el, 'input', 'change'); };
const shown = (c, id) => !c.$(id).classList.contains('hidden'), put = (c, key, r) => c.window.eval('setResult')(key, r);
const post = async c => (await H.copyThrough(c, 'btn-copy-play')).replace(/ +\n/g, '\n'), isTitle = m => /^10[12]\./.test(m.key), label = (c, key) => c.document.querySelector(`#play-view [data-match="${key}"]`)?.getAttribute('aria-label');
const wd = (c, out, how, name = '') => { c.$('wd-open').click(); set(c, 'wd-out', out); set(c, 'wd-in', how); c.$('wd-name').value = name; fire(c, c.$('wd-form'), 'submit'); return c.$('wd-problem').textContent; };
async function host(format, n, { k = 0, who = champs(k), on = true, before = () => {}, ...more } = {}) {
  const c = await boot(); before(c); await H.hostDraw(c, { format, players: lines(n, k).join('\n'), ...more }); c.$('tab-play').click();
  if (on) { set(c, 'play-defence', true); if (who) set(c, 'play-reigning', who); } return c;
}
const no = x => Number(x.match(/\d+/)[0]);
// Plays every open match that comes before the title match. The lower number wins, or anybody.
function play(c, { random = false, partner = null } = {}) {
  for (let i = 0; i < 900; i++) {
    const m = [...S(c).matches].find(m => m.known && !m.result && !m.off && !isTitle(m) && (partner !== null || m.key !== '103.1')); if (!m) return S(c);
    put(c, m.key, result(m.key === '103.1' ? partner : random ? R(2) : no(m.sides[0]) < no(m.sides[1]) ? 0 : 1));
  }
  throw new Error('It never ends');
}
const one = c => set(c, 'opt-rounds', '1'), three = c => { c.$('opt-three').checked = true; };
const PLAYERS = [['bracket', 5], ['bracket', 6, three], ['double', 5], ['bo3', 5], ['bo3', 6, three], ['gauntlet', 4], ['rr', 4], ['swiss', 2, one], ['bracket', 2]];
const TEAMS = [['teams', 3], ['teams', 6, three], ['teamdouble', 3], ['teambo3', 4], ['teambo3', 6, three], ['teamgauntlet', 3], ['teamrr', 3], ['teamdiv', 4], ['teamswiss', 2, one]];

describe('who plays it', () => {
  test('one player: the winner of every format against the champion, who keeps the title or loses it', async () => {
    for (const [format, n, before] of PLAYERS) for (const win of [0, 1]) {
      const c = await host(format, n, { before }); assert.ok(shown(c, 'play-defence-field'), format); assert.ok(!S(c).title.known);
      const s = play(c, { random: !/rr|swiss/.test(format) }); assert.ok(s.winner, format); assert.equal(s.complete, false); assert.equal(s.total - s.played, 1, format);
      const [m] = s.title.matches; assert.deepEqual([...m.sides], [s.winner, 'Red'], format); assert.match(label(c, '101.1'), /^Title match: /); assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner}`);
      put(c, '101.1', result(win)); const e = S(c), champion = win ? 'Red (kept the title)' : s.winner; assert.equal(e.champion, champion); assert.equal(e.winner, s.winner); assert.ok(e.complete); assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner} · Champion: ${champion}`);
      const text = await post(c); assert.match(text, /Final results/); assert.ok(text.includes(`**Winner:** ${s.winner}\n`) && text.includes(`**Champion:** ${champion}\n`), text); assert.match(text, /\*\*Title match\*\*/); assert.ok(text.includes(win ? `${s.winner} 0-2 **Red**` : `**${s.winner}** 2-0 Red`), text.slice(-300)); assert.doesNotMatch(text, /~~Red~~/);
      if (!s.groups) assert.ok([...c.document.querySelectorAll('#play-view svg text')].some(t => t.textContent === 'Title match'), format);
    }
  });
  test('teams: a match between the two teams, with one for each player, and the winners again if it is level', async () => {
    for (const [format, n, before] of TEAMS) for (const k of [2, 3]) {
      const c = await host(format, n, { before, k }), s = play(c, { random: !/rr|div|swiss/.test(format) }), own = lines(n, k)[no(s.winner) - 1].split(': ')[1].split(', '), boards = [...s.title.matches].filter(m => m.part === 'M');
      assert.ok(s.title.known, format); assert.deepEqual(plain(boards.map(m => [...m.sides])), own.map((p, i) => [p, `Red ${i + 1}`])); assert.equal(s.total - s.played, k, format); assert.ok(boards.every((_, i) => label(c, `101.${i + 1}`)), format);
      put(c, '101.1', result(0)); put(c, '101.2', result(1));
      if (k === 3) { assert.equal(S(c).champion, null); put(c, '101.3', result(1)); assert.equal(S(c).champion, 'Champions (kept the title)', format); }
      else { const t = S(c); assert.equal(t.champion, null); const tie = [...t.title.matches].find(m => m.key === '102.1'); assert.deepEqual([...tie.sides], [own[0], 'Red 2']); assert.ok(label(c, '102.1'), format); put(c, '102.1', result(0)); assert.equal(S(c).champion, s.winner, format); }
      const e = S(c); assert.ok(e.complete, format); const text = await post(c); assert.ok(text.includes(k === 3 ? `${s.winner} 1-2 **Champions**` : `**${s.winner}** 2-1 Champions`), text.slice(-500)); assert.equal((text.match(/\*\*Title match\*\*/g) || []).length, 1); assert.ok(![...c.document.querySelectorAll('#play-view svg text')].some(t => t.textContent === '[]'), format);
    }
  });
  test('teams that decide it early do not have to play the rest', async () => {
    for (const format of ['teams', 'teamrr']) { const c = await host(format, 3, { k: 3 }); play(c); put(c, '101.1', result(1)); put(c, '101.3', result(1)); const s = S(c); assert.equal(s.champion, 'Champions (kept the title)'); assert.ok(s.complete, format); assert.doesNotMatch(await post(c), /to be played/); }
  });
  test('after a match between the two partners, its winner plays for the title alone', async () => {
    for (const [format, n, before] of TEAMS) {
      const c = await host(format, n, { before, k: 2, who: 'Red' }); assert.match(c.$('play-reigning-problem').textContent, /has no players/); set(c, 'play-solo', true); assert.equal(c.$('play-reigning-problem').textContent, '');
      const s = play(c, { random: !/rr|div|swiss/.test(format) }); assert.ok(s.decider.known); assert.ok(!s.title.known); assert.equal(s.total - s.played, 2, format); assert.equal(s.leavers.length >= 2, true);
      put(c, '103.1', result(1)); const t = S(c), single = t.decider.sides[1]; assert.deepEqual([...t.title.matches[0].sides], [single, 'Red']); assert.equal(c.$('play-winner').textContent, `Winner: ${s.winner} · Partner match: ${single}`); assert.doesNotMatch(label(c, '103.1'), /champion/);
      put(c, '101.1', result(0)); assert.equal(S(c).champion, single); assert.ok(S(c).complete); const text = await post(c); assert.ok(text.includes(`**Partner match:** won by ${single}\n`) && text.includes(`**Champion:** ${single}\n`)); assert.ok(text.indexOf('**Partner match**') < text.indexOf('**Title match**'));
      put(c, '103.1', result(0)); assert.equal('101.1' in stored(c).results, false, `${format}: another partner, so the title match goes`);
    }
  });
  test('the tournament itself is the same with it and without it', async () => {
    for (const [list, k] of [[PLAYERS, 0], [TEAMS, 2]]) for (const [format, n, before] of list) {
      const c = await host(format, n, { before, k, on: false }); play(c, { random: true }); const view = s => plain([s.winner, s.third ?? null, s.total, s.played, s.complete, s.leavers.length, s.holders.length, [...s.matches].map(m => [m.key, m.sides, m.side])]), was = view(S(c));
      set(c, 'play-reigning', champs(k)); set(c, 'play-defence', true); const now = view(S(c)); assert.equal(now[0], was[0]); assert.deepEqual(now[7].filter(m => !/^10[12]\./.test(m[0])), was[7], format); assert.equal(now[2], was[2] + (was[0] ? k || 1 : 0), format);
      set(c, 'play-defence', false); assert.deepEqual(view(S(c)), was, format);
    }
  });
  test('third place can still be open, and nobody is left to drop out once everything is played', async () => {
    for (const [format, n, k, before] of [['bracket', 4, 0], ['bracket', 6, 0, three], ['bo3', 4, 0], ['teams', 4, 2], ['teambo3', 4, 2]]) {
      const c = await host(format, n, { k, before }); set(c, 'play-third', true); let early = false;
      for (let i = 0; i < 200; i++) { const open = [...S(c).matches].filter(m => m.known && !m.result); if (!open.length) break; const m = open.find(isTitle) || open.find(m => !m.forThird && m.part !== 'P') || pick(open); if (isTitle(m) && open.some(m => !isTitle(m))) early = true; put(c, m.key, result(R(2))); }
      const s = S(c); assert.ok(s.complete && s.champion && s.third, format); assert.deepEqual([...s.leavers], []); if (!before) assert.ok(early, format);
    }
  });
});

test('the longest gauntlet, of 100 players, can be played to the end, with a title match after it and without', async () => {
  for (const on of [false, true]) {
    const c = await host('gauntlet', 100, { on }); for (let i = 1; i <= 99; i++) put(c, `${i}.1`, result(1)); let s = S(c); const { winner } = s; assert.ok(winner); assert.equal(Object.keys(stored(c).results).length, 99); assert.equal(s.complete, !on);
    if (on) { put(c, '101.1', result(0)); s = S(c); assert.equal(s.champion, winner); assert.ok(s.complete); put(c, '99.1', result(0)); assert.equal('101.1' in stored(c).results, false); }
  }
});

describe('corrections', () => {
  test('its result goes when somebody else wins, and stays while the same one still does', async () => {
    for (const [list, k] of [[PLAYERS, 0], [TEAMS, 2]]) for (const [format, n, before] of list) {
      const c = await host(format, n, { before, k }), s = play(c), was = s.winner; for (const m of [...S(c).title.matches].filter(m => m.part !== 'T')) put(c, m.key, result(1)); assert.match(S(c).champion, /kept/, format); let went = false;
      for (const key of [...s.matches].filter(m => m.result).map(m => m.key).reverse()) {
        const m = [...S(c).matches].find(m => m.key === key); if (!m?.result) continue; put(c, key, result(1 - m.result.win)); const now = S(c), kept = Object.keys(stored(c).results).some(x => x.startsWith('101.'));
        assert.equal(kept, !went && now.winner === was, `${format} ${key}`); if (!kept) went = true;
      }
      assert.ok(went, format);
    }
  });
  test('the name cannot change under a result, and the box cannot be unticked', async () => {
    const c = await host('bracket', 2); play(c); put(c, '101.1', result(0)); set(c, 'play-reigning', 'Blue'); assert.equal(c.$('play-reigning').value, 'Red'); assert.match(H.toastText(c), /has a result/); set(c, 'play-defence', false); assert.equal(c.$('play-defence').checked, true);
    put(c, '101.1', null); set(c, 'play-reigning', 'Blue'); assert.equal(S(c).title.matches[0].sides[1], 'Blue'); set(c, 'play-defence', false); assert.equal(S(c).title, null);
  });
});

describe('the reigning champion', () => {
  test('has to be named, and cannot be somebody from the draw', async () => {
    const c = await host('bracket', 4, { who: '' }); assert.equal(c.$('play-reigning-problem').textContent, ''); const s = play(c); assert.equal(s.title.known, false); assert.equal(s.complete, false); assert.match(c.$('play-reigning-problem').textContent, /^Enter the reigning champion, so/);
    for (const [name, says] of [['p3', /p3 is in this draw/i], ['~BYE 3', /reserved/], ['@everyone', /whole Discord/]]) { set(c, 'play-reigning', name); assert.match(c.$('play-reigning-problem').textContent, says); assert.equal(S(c).title.known, false); }
    set(c, 'play-reigning', '  Red   Two '); assert.equal(c.$('play-reigning').value, 'Red Two'); assert.ok(S(c).title.known);
    const t = await host('teamrr', 3, { k: 2, who: 'Champions: Red' }); play(t); assert.match(t.$('play-reigning-problem').textContent, /A team has 2 to 12/);
    for (const [name, says] of [['Champions: A, B, C', /need 2 players/], ['Team 2: A, B', /Team 2 is in this draw/], ['Champions: A, T2b', /T2b is in this draw/], ['Champions: A, A', /twice/]]) { set(t, 'play-reigning', name); assert.match(t.$('play-reigning-problem').textContent, says); }
    assert.ok(t.$('title-card')); set(t, 'play-reigning', champs(2)); assert.ok(S(t).title.known);
  });
  test('drops out: the winner takes the title, unless somebody comes in. The same the other way round', async () => {
    for (const [format, n, before] of PLAYERS) {
      const c = await host(format, n, { before }), s = play(c); assert.equal(s.winner, 'P1'); assert.ok(s.leavers.includes('Red') && s.leavers.includes('P1'), format);
      assert.equal(wd(c, 'Red', 'none'), ''); assert.equal(S(c).champion, 'P1', format); assert.match(await post(c), /\(Red withdrew\)/); c.$('wd-undo').click(); c.$('wd-undo').click(); assert.equal(S(c).champion, null);
      assert.equal(wd(c, 'Red', 'other', 'Blue'), ''); assert.deepEqual([...S(c).title.matches[0].sides], ['P1', 'Blue']); put(c, '101.1', result(1)); assert.equal(S(c).champion, 'Blue (kept the title)'); put(c, '101.1', null);
      if (!s.groups) { assert.equal(wd(c, 'P1', 'none'), ''); assert.equal(S(c).champion, 'Blue (kept the title)', format); }
    }
    for (const [format, n, before] of TEAMS) {
      const c = await host(format, n, { before, k: 2 }); play(c); c.$('wd-open').click(); assert.ok([...c.$('wd-out').options].some(o => o.value === `team ${champs(2)}`), format); c.$('wd-cancel').click();
      assert.equal(wd(c, 'Red 1', 'other', 'Sub'), ''); assert.equal(S(c).title.matches[0].sides[1], 'Sub'); assert.equal(wd(c, `team ${champs(2)}`, 'other', 'Others: X, Y'), ''); assert.deepEqual([...S(c).title.duel.names], ['Team 1', 'Others']); assert.equal(S(c).title.matches[1].sides[1], 'Y');
      assert.equal(wd(c, `team ${champs(2)}`, 'none'), ''); assert.equal(S(c).champion, 'Team 1', format);
    }
  });
  test('line-ups can be set for it', async () => {
    for (const format of ['teams', 'teamrr']) {
      const c = await host(format, 3, { k: 2 }); set(c, 'play-swaps', 'subs'); play(c); const b = c.document.querySelector('[data-lineup="101.1"]'); assert.ok(b, format); b.click(); assert.match(c.$('lineup-title').textContent, /^Line-ups for the title match: Team 1 vs Champions$/);
      const selects = [...c.document.querySelectorAll('#lineup-sides select[data-side="1"]')]; selects[0].value = 'Red 2'; fire(c, selects[0], 'change'); fire(c, c.$('lineup-form'), 'submit'); assert.equal(c.$('lineup-problem').textContent, ''); assert.deepEqual([...S(c).title.matches].filter(m => m.part === 'M').map(m => m.sides[1]), ['Red 2', 'Red 1'], format);
    }
  });
});

describe('the option', () => {
  test('it is there wherever one player or team can win, and nowhere else', async () => {
    for (const [format, n, more, yes] of [['rr', 8, { groups: 2 }, false], ['teamrr', 8, { groups: 2, k: 2 }, false], ['teamdiv', 8, { groups: 2, k: 2 }, true], ['bracket', 8, { before: c => { c.$('opt-left').value = '4'; } }, false], ['bracket', 8, { pad: false }, false], ['bracket', 2, { pad: false }, true],
      ['swiss', 8, { before: c => set(c, 'opt-rounds', [...c.$('opt-rounds').options].find(o => o.value.startsWith('w')).value) }, false]]) {
      const c = await host(format, n, { ...more, on: false }); assert.equal(shown(c, 'play-defence-field'), yes, `${format} ${JSON.stringify(more)} ${c.window.eval('JSON.stringify([lastDraw.left, lastDraw.pad, lastDraw.pairs?.length])')}`); set(c, 'play-defence', true); set(c, 'play-reigning', champs(more.k)); assert.equal(!!S(c).title, yes);
      if (yes && format === 'bracket') { play(c); assert.ok(c.$('title-card')); c.document.querySelector('#title-card [data-match="101.1"]').click(); assert.equal(c.$('match-title').textContent, 'Title match'); c.$('match-cancel').click(); put(c, '101.1', result(0)); assert.ok(S(c).complete); assert.match(await post(c), /\*\*Title match\*\*/); }
    }
  });
  test('it is as long as the final, or has a length of its own', async () => {
    for (const format of ['bracket', 'rr', 'swiss']) {
      const c = await host(format, 2, { before: format === 'swiss' ? one : undefined }); if (format === 'bracket') set(c, 'play-length-1', '7'); play(c); const sides = () => { c.document.querySelector('[data-match="101.1"]').dispatchEvent(new c.window.MouseEvent('click', { bubbles: true })); const t = c.$('match-sides').textContent; c.$('match-cancel').click(); return t; };
      assert.match(sides(), format === 'bracket' ? /4–3/ : /2–1/); set(c, 'play-defence-sets', '9'); assert.match(sides(), /5–4/); put(c, '101.1', result(0, { a: 5, b: 3 })); assert.doesNotMatch(c.$('play-misfits').textContent, /Red/); assert.match(await post(c), /\*\*Sets in the title match:\*\* First-to-5-wins/); assert.match(c.$('play-count').textContent, /: 2 played, 2 completed|: 2 played, 1 completed/);
    }
  });
  test('deadline, reminder, and a tie that needs a winner', async () => {
    const c = await host('rr', 3); set(c, 'play-best-of', 'all 4'); for (const m of [...S(c).matches].filter(m => !isTitle(m))) put(c, m.key, result(no(m.sides[0]) < no(m.sides[1]) ? 0 : 1, no(m.sides[0]) < no(m.sides[1]) ? { a: 3, b: 1 } : { a: 1, b: 3 }));
    c.document.querySelector('[data-match="101.1"]').click(); c.$('match-a').value = '2'; c.$('match-b').value = '2'; fire(c, c.$('match-a'), 'input'); assert.equal(c.$('match-favour-text').textContent, 'Who wins'); fire(c, c.$('match-form'), 'submit'); assert.equal(c.$('match-problem').textContent, 'Choose who wins.'); c.$('match-cancel').click();
    const field = c.document.querySelector('#deadline-list input[data-round="101"]'); field.value = page(c).call('toField', Math.floor(Date.now() / 1000) + 7200); fire(c, field, 'change'); assert.match(c.$('due-soon').textContent, /Title match: battle deadline in [12] hours?/); assert.match(await H.copyThrough(c, 'btn-copy-remind'), /Reminder: Title match[\s\S]*@P1 vs @Red/);
  });
  test('it is kept in History, and anything odd in a file is not taken on trust', async () => {
    const c = await host('bracket', 2); set(c, 'play-defence-sets', '5'); play(c); put(c, '101.1', result(1)); const text = c.window.localStorage.getItem('pp-history'), v = await boot({ storage: { 'pp-history': text } }), d = page(v).call('loadHistory')[0]; assert.deepEqual([d.defence, d.reigning, d.titleSets, '101.1' in d.results], [true, 'Red', 5, true]);
    const odd = JSON.parse(text); Object.assign(odd[0], { defence: 1, reigning: { a: 1 }, titleSets: 4 }); const w = await boot({ storage: { 'pp-history': JSON.stringify(odd) } }), e = page(w).call('loadHistory')[0]; assert.deepEqual([e.defence, e.reigning, e.titleSets], [false, '', 0]);
  });
  test('a name can hold anything', async () => {
    for (const who of ['A+title:{"x"}', 'Say "hi" \\ <b>', '+solo', 'Winner: me']) { const c = await host('bracket', 3, { who }); play(c); put(c, '101.1', result(1)); assert.equal(S(c).champion, `${who} (kept the title)`); put(c, '2.1', result(1 - S(c).results['2.1'].win)); assert.ok(!('101.1' in stored(c).results)); }
  });
  test('Swiss: named in the first round, it is there in the last', async () => {
    const c = await host('swiss', 4, { before: c => set(c, 'opt-rounds', '2') }); play(c); assert.equal(S(c).title.known, false); assert.equal(S(c).total, 2); c.$('btn-next-round').click(); await H.sleep(60);
    c.$('gen-timestamp').value = String(Number(H.TS) + 3); fire(c, c.$('gen-timestamp'), 'input'); await H.fetchDrand(c); await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); c.$('tab-play').click(); assert.equal(S(c).swiss.round, 2); const s = play(c); assert.deepEqual([...s.title.matches[0].sides], ['P1', 'Red']);
  });
});

describe('the announced format', () => {
  const base = P => ({ groups: 1, groupMax: 20, rounds: 3, until: 0, fcfs: 1, byeCap: 'half-minus-one', pad: true, reset: true, bestOf: 3, playAll: 0, ranking: P.get('DEFAULT_RANKING'), diagonal: false, through: 2, extra: 0, mode: 'part', apart: true, nextBestOf: 3, lengths: {}, labels: [], swaps: '', third: false, playoff: false, three: false, left: 0, tiers: '', tierDraw: false, other: [], next: '', teamSize: 2, solo: false, defence: true, reigning: '', titleSets: 0 });
  test('the text says it wherever there is one winner at the end, and reads back the same', async () => {
    const P = page(await boot()), names = { community: '', tournament: 'Cup' }; let yes = 0;
    const second = more => ({ groups: 2, rounds: 0, until: 0, bestOf: 3, playAll: 0, next: '', through: 2, extra: 0, mode: 'part', apart: true, ...more });
    for (const [f, on] of [...[...PLAYERS, ...TEAMS].map(([format]) => [{ format }, true]), [{ format: 'bracket', pad: false }, true], [{ format: 'rr', groups: 4 }, false], [{ format: 'rr', groups: 0 }, true], [{ format: 'teamdiv', groups: 4 }, true], [{ format: 'rr', groups: 4, next: 'bracket' }, true], [{ format: 'swiss', until: 3, rounds: 5 }, false], [{ format: 'bracket', left: 4 }, false], [{ format: 'bracket', left: 4, next: 'gauntlet' }, true],
      [{ format: 'rr', groups: 4, next: 'rr', second: second() }, false], [{ format: 'rr', groups: 4, next: 'rr', second: second({ next: 'double' }) }, true]]) for (const more of [{}, { reigning: 'Red: the best' }, { reigning: champs(2), titleSets: 7 }]) {
      const text = P.call('formatText', { ...base(P), ...f, ...more }, names), tail = `\nTitle match: the winner plays the reigning champion for the title${more.reigning ? `\nReigning champion: ${more.reigning}` : ''}${more.titleSets ? '\nSets in the title match: First-to-4-wins (~best of 7)' : ''}`; assert.equal(text.toLowerCase().endsWith(tail.toLowerCase()), on, text);
      assert.equal(P.call('formatText', { ...base(P), ...f, ...more, defence: false }, names), on ? text.slice(0, -tail.length) : text);
      if (f.until) continue; const back = P.call('readFormat', text); assert.ok(back, text); assert.equal(back.defence, on); if (on) { yes++; assert.equal(back.reigning, more.reigning || ''); assert.equal(back.titleSets, more.titleSets || 0); }
    }
    assert.ok(yes > 60);
  });
  test('a format with the partner match under its first name can still be read', async () => {
    const P = page(await boot()), text = P.call('formatText', { ...base(P), format: 'teams', solo: true, defence: false }, { community: '', tournament: 'Cup' }); assert.match(text, /\nPartner match: the two players/); const f = P.call('readFormat', text.replace('Partner match:', 'Champion match:')); assert.ok(f); assert.equal(f.solo, true);
  });
  test('the form offers it, a draw under the format starts with it, and the results say what is different', async () => {
    const c = await boot(), P = page(c); c.$('tab-timestamp').click(); set(c, 'ann-on', true); set(c, 'ann-kind', 'rr'); assert.equal(shown(c, 'ann-defence-field'), true); set(c, 'ann-groups', '2'); assert.equal(shown(c, 'ann-defence-field'), false); set(c, 'ann-kind', 'bracket');
    assert.equal(shown(c, 'ann-defence-more'), false); set(c, 'ann-defence', true); assert.equal(shown(c, 'ann-defence-more'), true); assert.match(c.$('ann-more-text').textContent, /title match against the reigning champion/); set(c, 'ann-reigning', 'Red'); set(c, 'ann-defence-sets', '5'); assert.match(c.$('ann-more-text').textContent, /title match against Red/);
    const text = P.call('formatText', P.call('readForm'), { community: '', tournament: '' }), hash = await P.call('sha256Hex', text); c.window.eval('(t, h) => { announced = { text: t, hash: h, keep: true }; }')(text, hash); await H.hostDraw(c, { format: 'bracket', players: lines(4).join('\n') }); c.$('tab-play').click();
    assert.equal(c.$('play-defence').checked, true); assert.equal(c.$('play-reigning').value, 'Red'); assert.equal(c.$('play-defence-sets').value, '5'); assert.match(c.$('play-format').textContent, /Played by the format you announced/);
    set(c, 'play-reigning', 'Blue'); assert.match(c.$('play-format').textContent, /Reigning champion: Blue \(announced: Red\)/); set(c, 'play-defence', false); assert.match(c.$('play-format').textContent, /Title match: none/); c.$('btn-play-format').click(); assert.equal(S(c).title.rival ?? c.$('play-reigning').value, 'Red'); assert.ok(S(c).title);
  });
  test('a champion who was not named in the format can be named later without being a change', async () => {
    const c = await boot(), P = page(c), text = P.call('formatText', { ...base(P), format: 'bracket' }, { community: '', tournament: '' }), hash = await P.call('sha256Hex', text); c.window.eval('(t, h) => { announced = { text: t, hash: h, keep: true }; }')(text, hash); await H.hostDraw(c, { format: 'bracket', players: lines(4).join('\n') }); c.$('tab-play').click(); set(c, 'play-reigning', 'Red'); assert.match(c.$('play-format').textContent, /Played by the format you announced/); assert.ok(S(c).title);
  });
  test('groups first: it belongs to the last stage', async () => {
    const P = page(await boot()), f = P.call('readFormat', P.call('formatText', { ...base(P), format: 'rr', groups: 2, next: 'bracket', reigning: 'Red' }, { community: '', tournament: 'Cup' })); assert.equal(P.call('playRules', f, { format: 'rr', groups: 2, groupMax: 20, stage: 1 }).defence, false); const last = P.call('playRules', f, { format: 'bracket', pad: true, byeCap: 'half-minus-one', fcfs: 1, stage: 2 }); assert.equal(last.defence, true); assert.equal(last.reigning, 'Red');
  });
});
