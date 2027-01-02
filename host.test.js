'use strict';
// For the host: the start screen, drafts, starting a new draw, and copying and publishing in one press. Nothing that was typed may get lost.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, waitFor, TS } = H;
after(H.closeAll);
afterEach(() => H.closeOld(3));

const at = Number(TS), view = c => c.document.querySelector('main').dataset.view, shown = (c, id) => !c.$(id).classList.contains('hidden'), text = (c, id) => c.$(id).textContent.replace(/\s+/g, ' ').trim();
const clock = (c, t) => { c.window.eval(`Date.now = () => ${t * 1000}`); c.window.eval('updateCountdowns()'); };
const type = (c, id, v) => { const e = c.$(id); if (typeof v === 'boolean') e.checked = v; else e.value = String(v); for (const t of ['input', 'change']) e.dispatchEvent(new c.window.Event(t, { bubbles: true })); };
const storage = c => Object.fromEntries(Array.from({ length: c.window.localStorage.length }, (_, i) => c.window.localStorage.key(i)).map(k => [k, c.window.localStorage.getItem(k)]));
const draws = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), drafts = c => JSON.parse(c.window.localStorage.getItem('pp-drafts') || '[]');
// The page closed and opened again, at a time of its own
const again = async (c, t) => { c.window.dispatchEvent(new c.window.Event('pagehide')); const d = await boot({ storage: storage(c) }); if (t) { clock(d, t); d.window.eval('renderStart()'); } return d; };
const saved = async c => { c.window.eval('saveDraft()'); await H.sleep(5); };
const rows = c => [...c.$('start-list').children].map(li => li.textContent.replace(/\s+/g, ' ')), first = c => text(c, 'start-first'), main = c => c.$('start-first').querySelector('.start-main');
const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`).join('\n');
const result = (win = 0) => ({ win, go: null, a: win ? 0 : 2, b: win ? 2 : 0, t: 0, how: '', at: 0, note: '' });
const names4 = { players: names(4) };
async function announce(c, values = {}, t = at) {
  type(c, 'ann-on', true); for (const [id, v] of Object.entries({ community: 'PP', tournament: 'Cup', ...values })) type(c, `ann-${id}`, v);
  c.window.eval(`hostActions.setPicker(${t})`); await H.sleep(10); const post = await H.copyThrough(c, 'btn-copy-announcement'); await H.sleep(10); return post;
}

describe('the start screen', () => {
  test('somebody new is asked what they came for, and a link that checks a draw goes straight to it', async () => {
    const c = await boot(); assert.equal(view(c), 'start'); assert.equal(text(c, 'start-title'), 'What would you like to do?'); assert.ok(shown(c, 'start-tools')); assert.ok(!shown(c, 'btn-start-new'));
    for (const tab of ['verify', 'challenge', 'names']) { c.document.querySelector(`[data-start-tab="${tab}"]`).click(); assert.equal(c.window.eval('activeTab'), tab); }
    c.$('btn-all-draws').click(); c.$('btn-start-host').click(); assert.ok(c.$('new-from-blank').checked && !shown(c, 'new-past-choice')); c.$('btn-new-start').click(); await waitFor(() => view(c) === 'work' && c.window.eval('activeTab') === 'timestamp');
    const d = await H.hostDraw(c, names4), link = d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0];
    const v = await boot({ storage: storage(c), hash: link }); assert.equal(view(v), 'work'); await waitFor(() => H.resultVisible(v));
    assert.equal(view(await again(c)), 'start');
  });

  test('the draw with the least time comes first, then what can be done now, and finished ones are only named', async () => {
    const c = await boot(); clock(c, at - 7200);
    await announce(c, { tournament: 'Late Cup' }, at + 86400);
    const fresh = async () => { c.$('btn-all-draws').click(); c.$('btn-start-new').click(); c.$('btn-new-start').click(); await waitFor(() => view(c) === 'work' && !c.$('gen-tournament').value); await H.sleep(5); };
    await fresh(); await announce(c, { tournament: 'Soon Cup' }, at - 3600);
    await fresh(); type(c, 'ann-tournament', 'Draft Cup'); type(c, 'ann-format', 'swiss'); await saved(c);
    const d = await again(c, at - 7200);
    assert.equal(text(d, 'start-title'), 'Carry on where you left off');
    assert.match(first(d), /PP: Soon CupSingle eliminationNext: add the players1h 0m 0s left, the draw is at/); assert.equal(rows(d).length, 2);
    assert.match(rows(d)[0], /PP: Late Cup/); assert.match(rows(d)[1], /Draft CupYou last typed in it .* Nobody else can see it\.ContinueDelete/);
    // A draft goes with two clicks
    const del = () => [...d.$('start-list').querySelectorAll('button')].find(b => /Delete|again/.test(b.textContent)); del().click(); assert.equal(drafts(d).length, 1); del().click(); assert.equal(drafts(d).length, 0); assert.equal(rows(d).length, 1);
  });

  test('a tournament under way says how far it is, and is finished once its results are copied or nobody touched it for two weeks', async () => {
    const c = await boot(); clock(c, at - 60); c.$('gen-tournament').value = 'Cup'; H.fillGenerate(c, { ...names4, ts: TS }); await H.copyThrough(c, 'btn-copy-listpost'); clock(c, at + 60); await H.fetchDrand(c); await H.generate(c); await H.copyThrough(c, 'btn-copy-results'); c.$('tab-play').click();
    c.window.eval('setResult')('1.1', result());
    let d = await again(c, at + 120); assert.match(first(d), /1 of 3 matches played/); assert.equal(main(d).textContent, 'Enter results'); main(d).click(); await waitFor(() => d.window.eval('playState()?.entry')); assert.equal(d.window.eval('activeTab'), 'play'); assert.equal(text(d, 'next-head'), '1 of 3 matches played');
    d.window.eval('setResult')('1.2', result()); d.window.eval('setResult')('2.1', result());
    let e = await again(d, at + 200); assert.match(first(e), /Next: post the final results/);
    clock(d, at + 300); await H.copyThrough(d, 'btn-copy-play'); await H.sleep(10); e = await again(d, at + 400); assert.ok(!shown(e, 'start-first')); assert.match(text(e, 'start-finished'), /FinishedCup\. ?See all in History/); assert.ok(shown(e, 'start-none'));
    // Before this version nothing said how far a draw was
    const old = draws(c).map(({ standing, postedAt, listedAt, ...x }) => x); const o = await boot({ storage: { 'pp-history': JSON.stringify(old) } }); clock(o, at + 20 * 86400); o.window.eval('renderStart()'); assert.ok(!shown(o, 'start-first'));
  });

  test('without storage the page works as before, and says that nothing is saved', async () => {
    const c = await boot({ storageBlocked: true }); assert.equal(view(c), 'start'); type(c, 'gen-players', names(3)); c.window.eval('saveDraft()'); assert.match(text(c, 'saved-note'), /^Not saved/); assert.notEqual(c.$('saved-note').dataset.state, 'saved');
  });
});

describe('drafts', () => {
  test('everything typed before anything is copied comes back, in every format', async () => {
    for (const [format, size] of [['bracket', 1], ['double', 1], ['bo3', 1], ['teams', 3], ['teamdouble', 2], ['teambo3', 2], ['rr', 1], ['teamrr', 2], ['teamdiv', 4], ['swiss', 1], ['teamswiss', 2], ['gauntlet', 1], ['teamgauntlet', 2]]) {
      const c = await boot(), values = { community: 'PP', tournament: `Cup ${format}`, format, other: 'One\nTwo', fcfs: '0.625' };
      type(c, 'ann-on', true); type(c, 'ann-format', format); if (size > 1) type(c, 'ann-team-size', size); type(c, 'ann-format', format); for (const [id, v] of Object.entries(values)) if (id !== 'format') type(c, `ann-${id}`, v);
      type(c, 'opt-format', format); if (size === 1) type(c, 'gen-seeded', format === 'swiss' ? '' : 'S1\nS2'); type(c, 'gen-players', size > 1 ? Array.from({ length: 4 }, (_, i) => `T${i}: ` + Array.from({ length: size }, (_, j) => `p${i}${j}`).join(', ')).join('\n') : names(5)); type(c, 'gen-round', 'Round 1'); type(c, 'opt-fcfs', '0');
      await saved(c); const form = JSON.stringify(c.window.eval('readForm()')), opts = JSON.stringify(c.window.eval('getOptions()')), list = c.$('gen-players').value, seeds = c.$('gen-seeded').value; assert.equal(drafts(c).length, 1, format); assert.match(text(c, 'saved-note'), /^Saved on this device at/);
      const d = await again(c); main(d).click(); await waitFor(() => view(d) === 'work'); await H.sleep(10);
      assert.equal(JSON.stringify(d.window.eval('readForm()')), form, format); assert.equal(JSON.stringify(d.window.eval('getOptions()')), opts, format); assert.equal(d.$('gen-players').value, list); assert.equal(d.$('gen-seeded').value, seeds);
      for (const [id, v] of [['gen-tournament', `Cup ${format}`], ['gen-round', 'Round 1'], ['gen-community', 'PP'], ['ann-tournament', `Cup ${format}`]]) assert.equal(d.$(id).value, v); assert.ok(d.$('ann-on').checked);
      await saved(d); assert.equal(drafts(d).length, 1, 'still the same draft');
    }
  });

  test('players typed for an announced draw come back with it, and its format stays the announced one', async () => {
    const c = await boot(); clock(c, at - 7200); await announce(c, { format: 'rr', groups: 0, other: 'One' }); const hash = draws(c)[0].rulesHash;
    type(c, 'gen-players', names(8)); type(c, 'opt-groups', '2'); await saved(c); assert.equal(drafts(c)[0].id, draws(c)[0].id);
    const d = await again(c, at - 3000); assert.match(first(d), /Next: post the player list/); main(d).click(); await waitFor(() => view(d) === 'work'); await H.sleep(20);
    assert.equal(d.$('gen-players').value, names(8)); assert.equal(d.$('opt-groups').value, '2'); assert.equal(d.window.eval('announced.hash'), hash); assert.equal(d.window.eval('activeTab'), 'generate');
    await d.window.eval('renderAnnouncement()'); assert.equal(d.window.eval('shownFormat.hash'), hash, 'a copy of the announcement is the same post');
    const list = await H.copyThrough(d, 'btn-copy-listpost'); assert.match(list, new RegExp(hash)); await H.sleep(5); assert.equal(drafts(d).length, 0, 'it is a draw now'); assert.equal(draws(d).length, 1);
  });

  test('opening another draw keeps what was typed, and nothing asks to throw it away', async () => {
    const c = await boot(); await H.hostDraw(c, names4); c.$('btn-history').click(); c.$('btn-history-new').click(); assert.equal(view(c), 'new'); c.$('btn-new-start').click(); await waitFor(() => view(c) === 'work' && !c.$('gen-players').value);
    type(c, 'gen-players', 'Typed 1\nTyped 2'); c.$('btn-history').click(); c.document.querySelector('#history-list [data-action="open"]').click(); await waitFor(() => c.$('gen-players').value === names(4));
    assert.equal(drafts(c).length, 1); assert.equal(drafts(c)[0].form['gen-players'], 'Typed 1\nTyped 2'); c.$('btn-all-draws').click(); assert.match(text(c, 'start'), /Draft without a name/);
  });

  test('a damaged or foreign draft is passed over', async () => {
    for (const bad of ['nonsense', '{}', '[null, 1, {"id":"x"}]', JSON.stringify([{ id: 'draft-' + 'a'.repeat(16), at: 1, form: {} }])]) { const c = await boot({ storage: { 'pp-drafts': bad } }); assert.ok(!shown(c, 'start-first'), bad); type(c, 'gen-players', 'A\nB'); await saved(c); assert.equal(drafts(c).length, 1); }
    const odd = await boot({ storage: { 'pp-drafts': JSON.stringify([{ id: 'draft-' + 'a'.repeat(16), at: 1, form: { 'gen-seeded': '', 'gen-players': 'A\nB', names: { 'gen-tournament': '<img src=x onerror=alert(1)>' }, options: { 'opt-format': 'nope', 'opt-fcfs': 7 }, format: 'x' } }]) } });
    assert.equal(odd.$('start').querySelector('img'), null); main(odd).click(); await waitFor(() => view(odd) === 'work'); assert.equal(odd.$('opt-format').value, 'bracket'); assert.equal(odd.$('gen-players').value, 'A\nB');
  });
});

describe('a new draw', () => {
  const start = async (c, from) => { c.$('btn-all-draws').click(); c.$('btn-start-new').click(); assert.equal(view(c), 'new'); if (from === null) type(c, 'new-from-blank', true); const list = text(c, 'new-copied-list'); c.$('btn-new-start').click(); await waitFor(() => view(c) === 'work'); await H.sleep(10); return list; };

  test('from a past tournament takes its rules, and never its name, time, players, results or title match', async () => {
    const c = await boot(); clock(c, at - 7200); await announce(c, { format: 'double', tiers: 'RBY OU', sets: 5, other: 'One\nTwo', fcfs: '0.625', defence: true, reigning: 'Red' });
    c.$('btn-next').click(); type(c, 'gen-players', names(6)); await H.copyThrough(c, 'btn-copy-listpost');
    const list = await start(c);
    for (const t of ['Community: PP', 'Format: double elimination', 'Sets: First-to-3-wins', 'Tier: RBY OU', 'First-Come-First-Serve percentage: 62.5%', 'Your 2 other rules']) assert.ok(list.includes(t), t); assert.doesNotMatch(list, /[Cc]hampion|[Tt]itle|Cup/);
    assert.equal(c.$('ann-format').value, 'double'); assert.equal(c.$('opt-format').value, 'double'); assert.equal(c.$('ann-other').value, 'One\nTwo'); assert.equal(c.$('opt-fcfs').value, '0.625'); assert.ok(c.$('ann-on').checked); assert.ok(!c.$('ann-defence').checked); assert.equal(c.$('ann-reigning').value, '');
    for (const id of ['gen-players', 'gen-seeded', 'gen-tournament', 'gen-round', 'gen-timestamp', 'ann-tournament']) assert.equal(c.$(id).value, '', id); assert.equal(c.$('gen-community').value, 'PP'); assert.equal(text(c, 'next-head'), 'Announce the draw'); assert.equal(draws(c).length, 1); assert.equal(drafts(c).length, 0, 'an untouched form is no draft');
  });

  test('from nothing has every setting at its default, whatever was used last', async () => {
    const clean = await boot(), form = JSON.stringify(clean.window.eval('readForm()')), opts = JSON.stringify(clean.window.eval('getOptions()'));
    const c = await boot(); clock(c, at - 7200); await announce(c, { format: 'teamrr', 'team-size': 4, other: 'One', fcfs: '0', groups: 3, 'next-kind': 'teams' }); type(c, 'opt-at', true); await start(c, null);
    assert.equal(JSON.stringify(c.window.eval('readForm()')), form); assert.equal(JSON.stringify(c.window.eval('getOptions()')), opts);
  });

  test('the same settings come back from any draw in any format, also one that was not announced', async () => {
    const teams = n => Array.from({ length: n }, (_, i) => `Team ${i + 1}: T${i + 1}a, T${i + 1}b`).join('\n');
    for (const [format, players] of [['bracket', names(5)], ['double', names(5)], ['bo3', names(5)], ['gauntlet', names(4)], ['rr', names(8)], ['swiss', names(4)], ['teams', teams(3)], ['teamdouble', teams(3)], ['teambo3', teams(4)], ['teamgauntlet', teams(3)], ['teamrr', teams(3)], ['teamdiv', teams(4)], ['teamswiss', teams(4)]]) {
      const c = await boot(); type(c, 'opt-format', format); type(c, 'opt-fcfs', '0.625'); type(c, 'opt-bye-cap', '0.25'); await H.hostDraw(c, { players, format, ...(format === 'rr' ? { groups: 2 } : {}) });
      const was = draws(c)[0]; await start(c); const o = c.window.eval('getOptions()');
      assert.equal(o.format, format); assert.equal(c.$('ann-format').value, format); if (!/swiss|gauntlet/.test(format)) assert.equal(o.fcfs, was.fcfs, format); if (format === 'rr') assert.equal(o.groups, 2); if (format.startsWith('team')) assert.equal(c.$('opt-team-size').value, '2', format);
      assert.equal(c.$('gen-players').value, '');
    }
  });

  test('a stage of a tournament offers the tournament once, with the format of the first stage', async () => {
    const c = await boot(); await H.hostDraw(c, { players: names(8), format: 'rr', groups: 2 }); const [a] = draws(c);
    c.window.eval(`storeHistory([...loadHistory(), { ...loadHistory()[0], id: '${'b'.repeat(64)}', format: 'bracket', from: '${a.id}' }])`);
    assert.deepEqual([...c.window.eval('pastDraws()')].map(d => d.format), ['rr']);
  });
});

describe('copy and publish', () => {
  const fake = (fail = null) => { const s = { got: [], fail }; s.list = async (what, body) => what === 'me' ? { status: 200, host: { name: 'Lutra', token: 't' } } : s.fail ? s.fail() : (s.got.push(body), { status: 200, id: body.id, tournament: body.tournament, version: body.version + 1, at: 1.8e9 }); return s; };
  const POSTS = [['announcement', 'Copy announcement'], ['listpost', 'Copy player list post'], ['results', 'Copy pairings post'], ['play', 'Copy results post']];
  const buttons = c => ['btn-next', 'btn-next-other'].filter(id => shown(c, id)).map(id => c.$(id).textContent);

  test('one press does both, for every post, and "Only copy" never publishes', async () => {
    const s = fake(), c = await boot({ list: s.list }); await waitFor(() => shown(c, 'link-tournaments')); clock(c, at - 1800); type(c, 'gen-tournament', 'Cup'); c.window.eval(`hostActions.setPicker(${at})`);
    for (const [id] of POSTS) { assert.ok(shown(c, `btn-publish-${id}`), id); assert.equal(text(c, `btn-copy-${id}`), 'Only copy'); }
    c.$('btn-publish-announcement').click(); await waitFor(() => s.got.length === 1); assert.equal(s.got[0].state, 'announced'); await waitFor(() => /Copied and published/.test(H.toastText(c)));
    c.$('btn-next').click(); type(c, 'gen-players', names(4)); c.$('btn-copy-listpost').click(); await waitFor(() => c.$('next-step').dataset.step === 'wait'); await H.sleep(20); assert.equal(s.got.length, 1, 'only copied');
    assert.deepEqual(buttons(c), ['Go to 3. Draw']); c.$('btn-next').click(); assert.deepEqual(buttons(c), ['Publish the player list', 'See the player list post']); c.$('btn-next').click(); await waitFor(() => s.got.length === 2); assert.equal(s.got[1].state, 'listed'); assert.equal(s.got[1].id, s.got[0].id); await waitFor(() => !c.$('btn-publish-listpost').disabled);
    c.$('btn-publish-listpost').click(); await waitFor(() => /up to date already/.test(H.toastText(c))); assert.equal(s.got.length, 2, 'nothing new, so nothing is published'); assert.ok(!shown(c, 'btn-publish-announcement'), 'the open draw is another one than what would be announced now');
    clock(c, at + 10); await waitFor(() => c.$('btn-next').textContent === 'Draw' && !c.$('btn-next').disabled); c.$('btn-next').click(); await waitFor(() => c.$('next-step').dataset.step === 'post'); await H.sleep(10); assert.equal(s.got.length, 2, 'drawing does not publish');
    clock(c, at + 20); c.$('btn-publish-results').click(); await waitFor(() => s.got.length === 3); assert.equal(s.got[2].state, 'drawn'); assert.match(c.copied.at(-1), /## Pairings/);
    c.$('tab-play').click(); c.window.eval('setResult')('1.1', result()); assert.deepEqual(buttons(c), ['Publish the results']); c.$('btn-next').click(); await waitFor(() => s.got.length === 4); assert.equal(s.got[3].state, 'playing'); await waitFor(() => !buttons(c).length);
    c.window.eval('setResult')('1.2', result()); c.window.eval('setResult')('2.1', result()); clock(c, at + 60); assert.deepEqual(buttons(c), ['Go to the post']); await waitFor(() => !c.$('btn-publish-play').disabled); c.$('btn-publish-play').click(); await waitFor(() => s.got.length === 5); assert.equal(s.got[4].state, 'finished'); assert.ok(s.got.every(g => g.id === s.got[0].id)); await waitFor(() => !buttons(c).length); assert.equal(c.$('progress').dataset.tone, 'wait');
  });

  test('if publishing fails the post is still copied, and it says why', async () => {
    const s = fake(() => { throw new Error('offline'); }), c = await boot({ list: s.list }); await waitFor(() => shown(c, 'link-tournaments')); clock(c, at - 1800); H.fillGenerate(c, { ...names4, ts: TS }); c.$('btn-copy-announcement'); c.window.eval(`hostActions.setPicker(${at})`);
    c.$('tab-timestamp').click(); c.$('btn-publish-announcement').click(); await waitFor(() => /not published/.test(H.toastText(c))); assert.match(H.toastText(c), /^Copied, but not published\. The public list could not be reached/); assert.equal(c.copied.length, 1); assert.equal(draws(c).length, 1); assert.ok(!draws(c)[0].pub);
  });

  test('a host who is not connected, and a page without a list, only ever copy', async () => {
    for (const list of [undefined, async () => ({ status: 200, host: null })]) { const c = await boot(list ? { list } : {}); await H.sleep(20); for (const [id, name] of POSTS) { assert.ok(!shown(c, `btn-publish-${id}`)); assert.equal(text(c, `btn-copy-${id}`), name); } }
  });
});

describe('the other pages', () => {
  test('checking a draw takes one button: whatever was pasted is read first, and nothing is read twice', async () => {
    const d = await H.hostDraw(await boot(), names4), v = await boot(); v.$('tab-verify').click(); assert.equal(v.$('ver-fields').open, false);
    v.$('ver-paste').value = [d.listPost, d.resultsPost].join('\n\n'); assert.match((await H.runVerify(v)).banner, /VERIFIED/);
    v.$('ver-players').value = v.$('ver-players').value.replace('P1', 'Mallory'); v.$('ver-players').dispatchEvent(new v.window.Event('input', { bubbles: true }));
    assert.doesNotMatch((await H.runVerify(v)).banner, /VERIFIED/, 'what was typed by hand stays');
    v.$('btn-clear-verify').click(); v.$('ver-paste').value = d.listPost; const r = await H.runVerify(v); assert.equal(r.banner, ''); v.$('ver-paste').value = d.resultsPost; assert.match((await H.runVerify(v)).banner, /VERIFIED/, 'one post after the other');
  });

  test('each has an address of its own, for a reload and for links from the public list', async () => {
    assert.deepEqual([...(await boot()).document.querySelectorAll('#sitenav span')].map(s => s.textContent), ['My draws', 'Public draws', 'Check a draw', 'Challenges', 'Name converter', 'How it works']);
    for (const [hash, tab] of [['#check', 'verify'], ['#challenges', 'challenge'], ['#names', 'names'], ['#how', 'how']]) { const c = await boot({ hash }); assert.equal(view(c), 'work'); assert.equal(c.window.eval('activeTab'), tab); c.$('btn-all-draws').click(); assert.equal(c.window.location.hash, ''); c.$(`tab-${tab}`).click(); assert.equal(c.window.location.hash, hash); }
  });
});

describe('settings that were announced', () => {
  test('are not shown a second time, and can still be changed for this draw', async () => {
    const c = await boot(); clock(c, at - 7200); const box = c.$('pad-policy-controls'); assert.ok(!box.classList.contains('as-announced'));
    await announce(c, { format: 'rr', groups: 0, 'group-max': 5 }); type(c, 'gen-players', names(8)); await H.sleep(20);
    assert.ok(box.classList.contains('as-announced')); assert.equal(box.dataset.needs, 'groups', 'what signups decide still has to be chosen');
    c.$('btn-settings').click(); assert.ok(!box.classList.contains('as-announced')); c.$('btn-settings').click(); assert.ok(box.classList.contains('as-announced'));
    c.$('btn-settings').click(); type(c, 'opt-group-max', '4'); await H.sleep(20); assert.ok(!box.classList.contains('as-announced'), 'a difference is always in view'); assert.match(text(c, 'format-note'), /Different from the format/);
  });
});
