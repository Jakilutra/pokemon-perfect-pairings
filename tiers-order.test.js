'use strict';
// A tier for every round, set or drawn, and drawing only an order.
const { describe, test, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, closeAll, page, plain, mulberry32 } = H;
after(closeAll);

const rnd = mulberry32(5150), R = n => Math.floor(rnd() * n), sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex'), names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const settle = () => H.sleep(40), state = c => c.window.eval('playState')(), stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), visible = (c, id) => !c.$(id).classList.contains('hidden');
const res = (win, more = {}) => ({ win, go: null, a: win ? 0 : 2, b: win ? 2 : 0, t: 0, how: '', at: 0, note: '', ...more }), set = (c, key, r) => c.window.eval('setResult')(key, r);
const change = (c, id, v) => { const e = c.$(id); if (typeof v === 'boolean') e.checked = v; else { e.value = v; assert.equal(e.value, String(v), `${id} can be ${v}`); } for (const t of ['input', 'change']) e.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const source = c => c.window.eval(`renderDoc(document.getElementById('play-preview')._blocks, 'md')`), playAll = c => { for (let i = 0; i < 300; i++) { const m = [...state(c).matches].find(x => x.known && !x.result); if (!m) return; set(c, m.key, res(Number(m.ids[0].slice(1)) < Number(m.ids[1].slice(1)) ? 0 : 1)); } };
const check = async (posts, mutate) => { const v = await H.verifierFrom(posts, mutate), r = await H.runVerify(v); return { v, text: r.banner || r.toast }; };
const host = async (d, tiers, draw = false) => { const c = await boot(); change(c, 'opt-tiers', tiers); change(c, 'opt-tier-draw', draw); const posts = await H.hostDraw(c, d); return { c, posts }; };
const SEED = '9f'.repeat(32), T = ['RBY OU', 'GSC OU', 'ADV OU'];
// The guide's shuffle, with the random numbers for the tiers
const drawn = (list, seed) => { let k = 0, nums = []; const pick = m => { for (;;) { if (!nums.length) nums = sha(`tiers|${seed}|order|${k++}`).match(/.{8}/g).map(x => parseInt(x, 16)); const x = nums.shift(); if (x < Math.floor(2 ** 32 / m) * m) return x % m; } }; list = [...list]; for (let i = list.length - 1; i > 0; i--) { const j = pick(i + 1); [list[i], list[j]] = [list[j], list[i]]; } return list; };

describe('a tier for every round', () => {
  test('the policy has its lines only if there are tiers, for every format, and the draw itself stays the same', async () => {
    const P = page(await boot()), all = names(8), list = ['version 2', 'community ', 'tournament ', 'round ', 'ts 5', 'seeded 0', 'unseeded 8', ...all];
    for (const [opts, lines] of [[{ version: 2, format: 'bracket', pad: true, byeCap: '0', fcfs: 1 }, ['pad=1', 'byeCap=0', 'fcfs=1']], [{ format: 'rr', groups: 2, groupMax: 20, fcfs: 1 }, ['format=round-robin', 'groups=2', 'groupMax=20', 'fcfs=1']], [{ format: 'gauntlet' }, ['format=gauntlet']], [{ format: 'swiss', swiss: { round: 1, rounds: 3, until: 0, points: '', met: '', byes: '' } }, ['format=swiss', 'rounds=3', 'round=1', 'points=', 'met=', 'byes=']]]) {
      const hash = more => P.call('drawPolicyHash', [], all, { ...opts, ...more, event: {} }, '5'); assert.equal(await hash({}), sha([...list, ...lines].join('\n'))); assert.equal(await hash({ tiers: 'RBY OU,GSC OU' }), sha([...list, ...lines, 'tiers=RBY OU, GSC OU'].join('\n'))); assert.equal(await hash({ tiers: 'RBY OU, GSC OU', tierDraw: true, rulesHash: 'ab'.repeat(32) }), sha([...list, ...lines, 'tiers=RBY OU, GSC OU', 'tierOrder=drawn', `rules=${'ab'.repeat(32)}`].join('\n')));
      const a = await P.call('computeDeterministicPairings', SEED, [], all, opts), b = await P.call('computeDeterministicPairings', SEED, [], all, { ...opts, tiers: T.join(), tierDraw: true }); assert.deepEqual(plain(a.matches), plain(b.matches)); assert.deepEqual([...b.tiers], drawn(T, SEED)); assert.equal([...b.streams].at(-1).input, `tiers|${SEED}|order|0`);
    }
    const teams = ['A: a, b', 'B: c, d'], h = more => P.call('drawPolicyHash', [], teams, { format: 'teams', byeCap: '0', fcfs: 1, event: {}, ...more }, '5'); assert.equal(await h({ tiers: 'RBY' }), await h({}), 'not for teams, whose positions have the tiers');
  });
  test('every order of the tiers is equally likely', async () => {
    const P = page(await boot()), seen = {}; for (let i = 0; i < 3000; i++) { const { tiers } = await P.call('drawTiers', sha(`t${i}`), { tiers: 'a, b, c', tierDraw: true }); seen[[...tiers].join('')] = (seen[[...tiers].join('')] || 0) + 1; } assert.equal(Object.keys(seen).length, 6); for (const n of Object.values(seen)) assert.ok(Math.abs(n - 500) < 110, `${n}`);
  });

  test('drawn: posts, checking them, changing them, the link, History, and what is shown where', async () => {
    const { c, posts } = await host({ format: 'rr', groups: 2, players: names(10).join('\n') }, 'RBY OU, GSC OU,ADV OU ,', true), order = drawn(T, SEED); assert.match(posts.listPost, /\*\*Tiers:\*\* RBY OU, GSC OU, ADV OU \(one for each round, in an order that is drawn\)/); assert.doesNotMatch(posts.listPost, /Order of the tiers/); assert.match(posts.resultsPost, new RegExp(`\\*\\*Order of the tiers:\\*\\* ${order.join(', ')}`)); assert.match(c.$('group-view').textContent, new RegExp(`Round 1, ${order[0]}`));
    const good = await check([posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED/); assert.equal(good.v.$('ver-tiers').value, T.join(', ')); assert.equal(good.v.$('ver-tier-draw').checked, true); assert.equal(good.v.$('ver-tier-order').value, order.join(', '));
    const lie = await check([posts.listPost, posts.resultsPost.replace(/(Order of the tiers:\*\*) .*/, `$1 ${[...order].reverse().join(', ')}`)]); assert.doesNotMatch(lie.text, /VERIFIED/); assert.match(lie.text, new RegExp(`not the one that was drawn, which is ${order.join(', ')}`)); assert.doesNotMatch((await check([posts.listPost, posts.resultsPost].map(p => p.replace(/\*\*(Order of the )?tiers:.*\n/gi, '')))).text, /VERIFIED/); assert.doesNotMatch((await check([posts.listPost.replace('RBY OU, GSC OU, ADV OU (one', 'RBY OU, GSC OU, DPP OU (one'), posts.resultsPost])).text, /VERIFIED/); assert.doesNotMatch((await check([posts.listPost, posts.resultsPost].map(p => p.replace('in an order that is drawn', 'in this order')))).text, /VERIFIED/);
    const l = await boot({ hash: posts.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(l)); assert.match(l.$('verify-status-banner').textContent, /MATCH/); assert.equal(l.$('ver-tier-order').value, order.join(', '));
    const d = stored(c)[0]; assert.deepEqual([d.tiers, d.tierDraw], [T.join(', '), true]); assert.equal(await c.window.eval('drawId')(d), d.id); await c.window.eval('openSavedDraw')(d.id); await H.waitFor(() => c.$('opt-tiers').value && state(c), { message: 'the draw to open' }); assert.equal(c.$('opt-tiers').value, T.join(', ')); assert.equal(c.$('opt-tiers').disabled, true); c.$('tab-play').click(); playAll(c); assert.match(source(c), new RegExp(`\\*\\*Tiers:\\*\\* ${order.join(', ')}[\\s\\S]*\\*\\*Group A, round 2, ${order[1]}\\*\\*`)); assert.match(c.$('play-view').textContent, new RegExp(`Round 2, ${order[1]}`)); assert.match(c.document.querySelector('#play-view [data-match]').getAttribute('aria-label'), new RegExp(`round 1, ${order[0]}`));
  });

  test('the drawn order has to be in the posts, once, and the button on the Generate tab takes the tiers along', async () => {
    const { c, posts } = await host({ format: 'rr', groups: 2, players: names(8).join('\n') }, T.join(), true), order = drawn(T, SEED).join(', '), line = posts.resultsPost.match(/\*\*Order of the tiers:.*\n/)[0], wrong = line.replace(order, [...drawn(T, SEED)].reverse().join(', ')); assert.notEqual(wrong, line);
    const both = await check([posts.listPost, posts.resultsPost]); assert.match(both.text, /VERIFIED/); assert.match(both.text, new RegExp(`tiers that was drawn: ${order}`));
    const none = await check([posts.listPost, posts.resultsPost.replace(line, '')]); assert.doesNotMatch(none.text, /VERIFIED/); assert.match(none.text, new RegExp(`Order Of The Tiers Not Checked.*drawn: ${order}`));
    for (const two of [line + wrong, wrong + line]) { const r = await check([posts.listPost, posts.resultsPost.replace(line, two)]); assert.doesNotMatch(r.text, /VERIFIED/); assert.match(r.text, /different order of the tiers/); } const early = await check([posts.listPost.replace(/(\*\*Tiers:.*\n)/, `$1${wrong}`), posts.resultsPost]); assert.doesNotMatch(early.text, /VERIFIED/);
    c.$('btn-send-to-verify').click(); assert.deepEqual([c.$('ver-tiers').value, c.$('ver-tier-draw').checked, c.$('ver-tier-order').value], [T.join(', '), true, order]); assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    const o = await host({ players: names(8).join('\n') }, T.join()), set1 = await check([o.posts.listPost, o.posts.resultsPost]); assert.match(set1.text, /VERIFIED/); assert.doesNotMatch(set1.text, /was drawn:/); o.c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(o.c)).banner, /VERIFIED/); c.window.eval('lastDraw').tiers = ''; const q = await host({ players: names(8).join('\n') }, ''); change(q.c, 'ver-tiers', 'OLD'); q.c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(q.c)).banner, /VERIFIED/, 'nothing is left over');
  });

  test('set by the host, in every kind of bracket: which round has which, and starting again after the last', async () => {
    for (const [d, extra, want] of [[{ players: names(16).join('\n') }, { third: true }, m => m.part === 'P' ? 3 : m.round - 1], [{ players: names(6).join('\n'), three: true }, {}, m => Math.min(m.round - 1, 1)], [{ format: 'bo3', players: names(8).join('\n') }, { third: true }, m => m.forThird ? 2 : Math.ceil(m.round / 2) - 1], [{ format: 'double', players: names(8).join('\n') }, {}, (m, s) => m.part === 'S' ? s.rounds.findIndex(r => r[0].part === 'F') : m.round - 1], [{ format: 'gauntlet', players: names(5).join('\n') }, {}, m => m.round - 1]]) {
      const c = await boot(); change(c, 'opt-tiers', T.join()); if (d.three) change(c, 'opt-three', true); const posts = await H.hostDraw(c, d); assert.match((await check([posts.listPost, posts.resultsPost])).text, /VERIFIED/); c.$('tab-play').click(); c.window.eval('saveResults')(() => extra); playAll(c); const s = state(c); for (const m of s.matches) assert.equal(c.window.eval('tierOf')(s, m), T[want(m, s) % 3], `${d.format} ${m.title}`); assert.match(c.$('play-view').textContent + source(c), /RBY OU: [\s\S]*GSC OU: |, RBY OU[\s\S]*, GSC OU/); assert.ok([...c.window.eval('playPicture()').querySelectorAll('text')].some(t => /(^|, )GSC OU$/.test(t.textContent)), d.format);
    }
  });

  test('later rounds go on where the last one stopped: Swiss with a drawn order, and rounds that are drawn one by one', async () => {
    const { c } = await host({ format: 'swiss', players: names(6).join('\n') }, T.join(), true), order = drawn(T, SEED); c.$('tab-play').click(); playAll(c); c.$('btn-next-round').click(); await settle(); assert.equal(c.$('opt-tiers').value, order.join(', ')); assert.equal(c.$('opt-tier-draw').checked, false); change(c, 'gen-timestamp', H.TS); await H.fetchDrand(c); const list = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); assert.match((await check([list, await H.copyThrough(c, 'btn-copy-results')])).text, /VERIFIED/); c.$('tab-play').click(); const s = state(c); for (const m of s.matches) assert.equal(c.window.eval('tierOf')(s, m), order[m.round - 1]); assert.match(source(c), new RegExp(`Round 2, ${order[1]}`));
    const one = (await host({ players: names(8).join('\n'), pad: false }, T.join())).c; one.$('tab-play').click(); playAll(one); one.$('btn-next-round').click(); await settle(); assert.equal(one.$('opt-tiers').value, 'GSC OU, ADV OU, RBY OU'); one.$('btn-new-draw')?.click();
  });

  test('a later round has to keep to the order that was announced', async () => {
    const P = page(await boot()), base = { format: 'swiss', next: '', reset: true, pad: true, byeCap: 'half-minus-one', fcfs: 1, groups: 1, groupMax: 20, rounds: 3, until: 0, left: 0, teamSize: 2, bestOf: 3, playAll: 0, ranking: [], diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: [], tiers: T.join(', '), tierDraw: false }, swiss = (round, tiers, f = base, tierDraw = false) => [...P.call('stageIn', f, { format: 'swiss', swiss: { round, rounds: 3, until: 0 }, tiers, tierDraw, reset: true, pad: true }).changes].length;
    assert.equal(swiss(2, T.join(', ')), 0); assert.equal(swiss(2, 'GSC OU, RBY OU, ADV OU'), 1); assert.equal(swiss(2, 'GSC OU, ADV OU, RBY OU'), 1); assert.equal(swiss(2, 'RBY OU, GSC OU'), 1); assert.equal(swiss(2, T.join(', '), base, true), 1); const any = { ...base, tierDraw: true }; assert.equal(swiss(1, T.join(', '), any, true), 0); assert.equal(swiss(1, T.join(', '), any), 1); assert.equal(swiss(2, 'ADV OU, RBY OU, GSC OU', any), 0); assert.equal(swiss(2, 'ADV OU, RBY OU, DPP OU', any), 1);
    const one = (tiers, f = {}) => [...P.call('stageIn', { ...base, format: 'bracket', pad: false, ...f }, { format: 'bracket', pad: false, reset: true, tiers, tierDraw: false }).changes].length; assert.equal(one('GSC OU, ADV OU, RBY OU'), 0); assert.equal(one('GSC OU, RBY OU, ADV OU'), 1); assert.equal(one('GSC OU, RBY OU, ADV OU', { tierDraw: true }), 0);
  });

  test('announced as part of the format, for every stage', async () => {
    const c = await boot(); c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`); for (const [k, v] of Object.entries({ 'ann-on': true, 'ann-tournament': 'Cup', 'ann-format': 'rr', 'ann-groups': '2', 'ann-next-kind': 'bracket', 'ann-tiers': T.join(', '), 'ann-tier-draw': true })) change(c, k, v); c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); await settle(); const post = await H.copyThrough(c, 'btn-copy-announcement'); await settle(); assert.match(post, /\*\*Tiers:\*\* RBY OU, GSC OU, ADV OU \(one for each round, in an order that is drawn\)\. Every stage starts/);
    change(c, 'gen-players', names(8).join('\n')); assert.equal(c.$('opt-tiers').value, T.join(', ')); assert.equal(c.$('opt-tier-draw').checked, true); const posts = await H.hostDraw(c, { format: 'rr', groups: 2, players: names(8).join('\n') }); assert.doesNotMatch(posts.listPost, /Changed from/); const r = await check([post, posts.listPost, posts.resultsPost]); assert.match(r.text, /VERIFIED/); assert.doesNotMatch(r.v.$('verify-result-container').textContent, /different from the format/); c.$('tab-play').click(); playAll(c); c.$('btn-stage').click(); await settle(); assert.equal(c.$('opt-tiers').value, T.join(', ')); assert.match(c.$('format-note').textContent, /belongs to the format/); change(c, 'opt-tiers', 'RBY OU'); assert.match(c.$('format-note').textContent, /Tiers: RBY OU \(every round\) \(announced: RBY OU, GSC OU, ADV OU/);
    const P = page(c), base = { format: 'bracket', next: '', reset: true, pad: true, byeCap: '0', fcfs: 1, groups: 2, groupMax: 6, rounds: 0, teamSize: 3, bestOf: 3, playAll: 0, ranking: [{ id: 'setPoints', on: true }], diagonal: false, through: 2, mode: 'part', apart: true, nextBestOf: 3, other: [] }; for (const f of [{}, { format: 'rr', next: 'bracket' }, { format: 'swiss' }, { format: 'bo3' }]) for (const tierDraw of [false, true]) { const t = P.call('formatText', { ...base, ...f, tiers: 'RBY (OU), GSC', tierDraw }, {}), b = P.call('readFormat', t); assert.ok(b, t); assert.deepEqual([b.tiers, b.tierDraw], ['RBY (OU), GSC', tierDraw]); } assert.doesNotMatch(P.call('formatText', { ...base, format: 'teams', tiers: 'RBY' }, {}), /Tiers/);
    const e = await boot(); assert.equal(visible(e, 'opt-tiers-field'), true); change(e, 'opt-format', 'teams'); assert.equal(visible(e, 'opt-tiers-field'), false); change(e, 'opt-tiers', 'RBY'); change(e, 'opt-format', 'bracket'); assert.equal(e.window.eval('getOptions')().tiers, 'RBY'); assert.doesNotMatch(e.window.localStorage.getItem('pp-options'), /RBY/);
  });
});

describe('only an order', () => {
  test('by a hash of its own, for 200 random lists, and every place is as likely', async () => {
    const P = page(await boot()); for (let i = 0; i < 200; i++) { const n = 2 + R(30), list = names(n), seed = sha(`o${i}`), d = await P.call('computeDeterministicPairings', seed, [], list, { format: 'order' }), want = list.map(x => [sha(`order|${seed}|${x}`), x]).sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1]); assert.deepEqual([...d.order], want); assert.deepEqual([...d.matches], want.map((x, j) => `${j + 1}. ${x}`)); }
    const first = {}; for (let i = 0; i < 2000; i++) { const d = await P.call('computeDeterministicPairings', sha(`p${i}`), [], names(4), { format: 'order' }); first[d.order[0]] = (first[d.order[0]] || 0) + 1; } for (const x of Object.values(first)) assert.ok(Math.abs(x - 500) < 100);
    assert.equal(await P.call('drawPolicyHash', [], ['A', 'B'], { format: 'order', event: {}, tiers: 'RBY' }, '5'), sha('version 2\ncommunity \ntournament \nround \nts 5\nseeded 0\nunseeded 2\nA\nB\nformat=order')); await assert.rejects(P.call('computeDeterministicPairings', SEED, ['A'], ['B'], { format: 'order' }), /has no seeds/);
  });
  test('names with bars are not hidden as a spoiler on Discord, and are read back', async () => {
    const people = ['||Ann||', 'Bob | Red', 'C||y', 'D\\|e', '|', 'Eve'], c = await boot(), posts = await H.hostDraw(c, { format: 'gauntlet', players: people.join('\n') }); assert.match(posts.listPost, /^- \\\|\\\|Ann\\\|\\\|$/m); assert.match(posts.listPost, /^- Bob \| Red$/m); const good = await check([posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED/); assert.deepEqual(good.v.$('ver-players').value.split('\n'), people);
  });
  test('posts, checking them, a swapped name, BBCode, the link, History and the picture-less page', async () => {
    const people = ['Ann', 'Bob vs Cy', '3. Dee', 'Eve_', 'Flo', '1) Gus', 'Hal (x)', 'Ida'];
    for (const fmt of ['md', 'bb']) {
      const c = await boot(), posts = await H.hostDraw(c, { format: 'order', fmt, players: people.join('\n') }), order = [...c.window.eval('lastDraw').order]; assert.match(posts.listPost, fmt === 'md' ? /\*\*Format:\*\* order/ : /\[B\]Format:\[\/B\] order/i); assert.doesNotMatch(posts.listPost, /percentage:|Bracket:/); assert.match(posts.resultsPost, /Drawn order/); assert.equal(posts.plain, order.map((n, i) => `${i + 1}. ${n}`).join('\n'));
      const good = await check([posts.listPost, posts.resultsPost]); assert.match(good.text, /VERIFIED/, fmt); assert.match(good.text, /order is the one that the randomness gives/); assert.equal(good.v.$('ver-format').value, 'order'); assert.equal(visible(good.v, 'ver-tiers-field'), false); assert.doesNotMatch((await check([posts.listPost, posts.resultsPost], v => { const l = v.$('ver-claimed').value.split('\n'); [l[0], l[1]] = [l[1].replace('2.', '1.'), l[0].replace('1.', '2.')]; v.$('ver-claimed').value = l.join('\n'); })).text, /VERIFIED/); assert.match((await check([posts.listPost, posts.resultsPost], v => { v.$('ver-claimed').value = order.map((n, i) => `${i + 1}. ${n}`).join('\n'); })).text, /VERIFIED/);
      if (fmt === 'bb') continue; const l = await boot({ hash: posts.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(l)); assert.match(l.$('verify-status-banner').textContent, /MATCH/); assert.deepEqual([...c.$('pair-boxes').querySelectorAll('li')].map(x => x.textContent), order); assert.equal(c.$('results-match-count').textContent, '8 names'); assert.equal(visible(c, 'btn-to-play') || visible(c, 'bracket-section'), false); assert.equal(c.window.eval('playState')(), null); c.$('tab-play').click(); assert.equal(visible(c, 'play-empty'), true); assert.match(c.$('history-list').textContent, /8 players · order/); const d = stored(c)[0]; c.window.eval('openSavedDraw')(d.id); await settle(); await settle(); assert.equal(c.$('opt-format').value, 'order'); assert.equal(posts.plain, c.$('plain-text-output').value);
    }
    const c = await boot(); change(c, 'opt-format', 'order'); for (const id of ['opt-tiers-field', 'opt-bye-cap-field', 'opt-fcfs-field', 'opt-tags-field', 'opt-gauntlet-note', 'opt-bracket-note', 'opt-pad-field']) assert.equal(visible(c, id), false, id); assert.equal(visible(c, 'opt-order-note'), true); change(c, 'gen-players', 'A\nB\nC'); assert.match(c.$('draw-count-total').textContent, /^6$/); change(c, 'gen-seeded', 'D'); change(c, 'gen-timestamp', H.TS); assert.match(c.window.eval('inputError')('gen', true), /has no seeds/); for (const id of ['opt-format', 'ver-format']) assert.equal([...c.$(id).options].at(-1).value, 'order'); assert.ok(![...c.$('ann-format').options].some(o => o.value === 'order')); await settle(); await settle();
  });
});

describe('one tier for everything', () => {
  const OLD = 'one for each round, in this order', oldWay = post => post.replace('**Tier:** RBY OU (every round)', `**Tiers:** RBY OU (${OLD})`);
  test('the posts say so without an order, and both ways of writing it verify', async () => {
    for (const draw of [false, true]) {
      const { posts } = await host({ players: names(8).join('\n') }, 'RBY OU', draw);
      for (const post of [posts.listPost, posts.resultsPost]) { assert.match(post, /^\*\*Tier:\*\* RBY OU \(every round\) *$/m); assert.doesNotMatch(post, /in this order|is drawn\)|Order of the tiers/); }
      for (const way of [x => x, oldWay]) { const r = await check([way(posts.listPost), way(posts.resultsPost)]); assert.match(r.text, /VERIFIED/); assert.equal(r.v.$('ver-tiers').value, 'RBY OU'); assert.equal(r.v.$('ver-tier-draw').checked, false); }
      assert.match((await check([oldWay(posts.listPost), posts.resultsPost])).text, /VERIFIED/); assert.doesNotMatch((await check([posts.listPost.replace('RBY OU (every', 'GSC OU (every'), posts.resultsPost])).text, /VERIFIED/);
    }
  });
  test('it stands once with the draw, and not at every round, in every format', async () => {
    for (const d of [{ format: 'bracket' }, { format: 'double' }, { format: 'bo3' }, { format: 'gauntlet' }, { format: 'rr', groups: 2 }, { format: 'swiss' }]) {
      const many = (await host({ ...d, players: names(6).join('\n') }, 'RBY OU, GSC OU')).c, { c, posts } = await host({ ...d, players: names(6).join('\n') }, 'RBY OU'), count = t => (t.match(/RBY OU/g) || []).length;
      for (const x of [many, c]) x.$('tab-play').click(); const view = x => x.$('play-view').textContent, labels = x => [...x.document.querySelectorAll('#play-view [aria-label]')].map(e => e.getAttribute('aria-label')).join(' ');
      assert.ok(count(view(many)) + count(labels(many)) > 0, `${d.format}: with two tiers they stand at the rounds`);
      assert.equal(count(c.window.eval('playPicture()').textContent), 1, `${d.format}: the picture`); assert.match(c.window.eval('playPicture()').textContent, /Tier: RBY OU/); assert.equal(count(labels(c)), 0, d.format);
      assert.match(c.$('play-title').textContent, /, RBY OU$/); assert.equal(count(posts.resultsPost.split('#v=')[0]), 1, `${d.format}: the pairings post`);
      playAll(c); assert.equal(count(source(c)), 1, `${d.format}: the results post`); assert.match(source(c), /\*\*Tier:\*\* RBY OU/); assert.equal(count(c.window.eval('playPicture()').textContent), 1, d.format);
    }
  });
  test('a line of the host about a tier is not taken for one of the page', async () => {
    const { posts } = await host({ players: names(8).join('\n') }, ''), r = await check([`Tier: RBY OU\n\n${posts.listPost}`, posts.resultsPost]); assert.match(r.text, /VERIFIED/); assert.equal(r.v.$('ver-tiers').value, '');
  });
  test('announcements: the new words, the old ones are still read, and one that is open keeps its own', async () => {
    const c = await boot(); for (const [k, v] of Object.entries({ 'ann-on': true, 'ann-tournament': 'Cup', 'ann-format': 'rr', 'ann-groups': '2', 'ann-next-kind': 'bracket', 'ann-tiers': 'RBY OU' })) change(c, k, v); await settle();
    const now = c.window.eval('shownFormat.text'), old = now.replace('Tier: RBY OU (every round)', `Tiers: RBY OU (${OLD}). Every stage starts with the first one again, or with a draw of its own`); assert.notEqual(now, old); assert.match(now, /^Tier: RBY OU \(every round\)$/m);
    const read = c.window.eval('readFormat'); assert.deepEqual(plain(read(old)), plain(read(now))); assert.equal(read(old).tiers, 'RBY OU'); assert.equal(read(now.replace('(every round)', '(each round)')), null);
    assert.equal(read(now.replace('Tier: RBY OU (every round)', `Tiers: RBY OU, GSC OU (${OLD})`)), null, 'with more stages it says how each one starts');
    // Announced with the old words before this page was updated
    await H.copyThrough(c, 'btn-copy-announcement'); await settle(); const [d] = stored(c); Object.assign(d, { rules: old, rulesHash: sha(old) });
    const b = await boot({ storage: { 'pp-history': JSON.stringify([d]) } }); b.document.querySelector('#history-list [data-action="open"]').click(); await settle(); await settle();
    assert.equal(b.window.eval('shownFormat.hash'), sha(old)); assert.equal(b.$('ann-note').textContent, ''); change(b, 'ann-sets', '5'); await settle(); assert.match(b.window.eval('shownFormat.text'), /^Tier: RBY OU \(every round\)$/m); assert.match(b.$('ann-note').textContent, /already copied a format/);
  });
});
