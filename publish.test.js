'use strict';
// The Publish button, against a stand-in for the public list. The real server has its own tests in server/.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, plain, waitFor } = H;
after(H.closeAll);
afterEach(() => H.closeOld(3));

// Keeps what is published, and refuses an older copy as the real one does
function fakeList({ host = { name: 'Lutra', token: 'tok' } } = {}) {
  const s = { host, draws: new Map(), asked: [], fail: null };
  s.list = async (what, body, token) => {
    s.asked.push([what, body, token]);
    if (s.fail) return s.fail(what);
    if (what === 'me') return { status: 200, host: s.host };
    if (!s.host) return { status: 401, error: 'You are not connected. Connect your forum account first.' };
    if (what === 'mine') return { status: 200, draws: [...s.draws.values()].map(d => ({ id: d.id, tournament: d.tournament, version: d.version, at: 1.8e9, draw: d.draw })) };
    const old = s.draws.get(body.id);
    if (what === 'remove') { s.draws.delete(body.id); return old ? { status: 200 } : { status: 404, error: 'gone' }; }
    if ((old?.version || 0) !== body.version) return { status: 409, version: old?.version || 0 };
    const same = !old && body.summary.policy_hash && [...s.draws.values()].find(d => d.summary.policy_hash === body.summary.policy_hash);
    if (same) return { status: 409, id: same.id, tournament: same.tournament, version: same.version };
    s.draws.set(body.id, { ...body, version: body.version + 1 });
    return { status: 200, id: body.id, tournament: body.tournament, version: body.version + 1, at: 1.8e9 };
  };
  return s;
}
const shown = (c, id) => !c.$(id).classList.contains('hidden'), status = c => c.$('publish-status').textContent, drawn = c => c.window.eval('loadHistory()');
const device = async (s, storage) => { const c = await boot({ list: s.list, storage }); await waitFor(() => shown(c, 'link-tournaments'), { message: 'the list' }); return c; };
const publish = async c => { const n = c.$('toast').textContent; c.$('btn-publish').click(); await waitFor(() => !/…$/.test(c.$('btn-publish').textContent), { message: 'publishing' }); return n; };
const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`).join('\n'), result = win => ({ win, go: null, a: win ? 0 : 2, b: win ? 2 : 0, t: 0, how: '', at: 0, note: '' });
const named = (c, tournament, round = '') => { for (const [id, v] of [['gen-community', 'Pokémon Perfect'], ['gen-tournament', tournament], ['gen-round', round]]) c.$(id).value = v; };
const get = async c => { c.$('btn-list-get').click(); await waitFor(() => c.$('history-status').textContent !== 'Getting your draws…', { message: 'the draws' }); return c.$('history-status').textContent; };
const put = (c, key, win = 0) => c.window.eval('setResult')(key, result(win));

describe('where there is no list', () => {
  test('nothing of it shows, and a saved draw is the same as before', async () => {
    const c = await boot(); await H.hostDraw(c, { players: names(4) }); await H.sleep(20);
    assert.equal(c.$('footer-publish').textContent, ''); for (const id of ['publish', 'link-tournaments', 'history-list-server']) assert.ok(!shown(c, id), id);
    assert.ok(!('pub' in JSON.parse(c.window.localStorage.getItem('pp-history'))[0]));
  });
  test('another page at that address is not taken for the list', async () => {
    const c = await boot({ list: async () => ({ app: 'something else' }) }); await H.sleep(20);
    assert.ok(!shown(c, 'link-tournaments'));
  });
});

describe('publishing', () => {
  test('a visitor sees the way to the list, but no Publish button', async () => {
    const c = await device(fakeList({ host: null })); await H.hostDraw(c, { players: names(4) });
    assert.ok(!shown(c, 'publish')); assert.ok(shown(c, 'btn-list-connect')); assert.ok(!shown(c, 'btn-list-get'));
  });

  test('a draw keeps its place on the list from its players to its winner', async () => {
    const s = fakeList(), c = await device(s); named(c, 'Winter Cup', 'Round 1');
    assert.ok(!shown(c, 'publish'), 'nothing to publish yet');
    H.fillGenerate(c, { players: names(4), ts: H.TS }); await H.fetchDrand(c); c.$('gen-drand-seed').value = '';
    await H.copyThrough(c, 'btn-copy-listpost');
    assert.match(status(c), /is not on the public list\.$/); await publish(c);
    const [first] = s.draws.values(); assert.equal(first.state, 'listed'); assert.equal(first.summary.policy_hash, drawn(c)[0].id); assert.deepEqual(first.summary.names, ['P1', 'P2', 'P3', 'P4']); assert.match(first.summary.posts.list, /Draw policy fingerprint: `[0-9a-f]{64}`/);
    assert.match(status(c), /The list is up to date/); assert.ok(!shown(c, 'btn-publish'));
    await H.fetchDrand(c); await H.generate(c);
    assert.match(status(c), /What changed since then/); await publish(c);
    let d = s.draws.get(first.id); assert.equal(s.draws.size, 1); assert.equal(d.state, 'drawn'); assert.match(d.picture, /^<svg /); assert.match(d.summary.posts.pairings, /P\d vs P\d/); assert.ok(!d.summary.posts.results);
    c.$('tab-play').click(); put(c, '1.1'); await publish(c);
    d = s.draws.get(first.id); assert.equal(d.state, 'playing'); assert.equal(d.summary.status, '1 of 3 matches played'); assert.equal(d.final, false); assert.match(d.summary.posts.results, /2-0/);
    put(c, '1.2'); put(c, '2.1'); await publish(c);
    d = s.draws.get(first.id); assert.equal(d.state, 'finished'); assert.equal(d.final, true); assert.equal(d.summary.winner, c.window.eval('playState()').winner); assert.equal(d.version, 4);
    assert.ok(s.asked.filter(a => a[0] === 'publish').every(a => a[2] === 'tok'));
  });

  test('the link to check it is a real one: the Verify tab agrees', async () => {
    const s = fakeList(), c = await device(s); await H.hostDraw(c, { players: names(9) }); await publish(c);
    const v = await boot({ hash: `#v=${[...s.draws.values()][0].summary.verify}` }); await waitFor(() => H.resultVisible(v), { message: 'the check' });
    assert.match(v.$('verify-status-banner').textContent, /match/i); assert.doesNotMatch(v.$('verify-status-banner').textContent, /do not match|mismatch/i);
  });

  test('the check from the list brings the format announcement and the list post with it', async () => {
    const T = '1'.repeat(16), D = '2'.repeat(16), s = fakeList(), c = await device(s); named(c, 'Cup');
    const set = (id, v, type) => { const e = c.$(id); if (type === 'change') e.checked = v; else e.value = v; e.dispatchEvent(new c.window.Event(type, { bubbles: true })); };
    set('ann-on', true, 'change'); set('ann-community', 'PP', 'input'); set('ann-tournament', 'Cup', 'input'); await H.sleep(40); await H.copyThrough(c, 'btn-copy-announcement'); await H.sleep(40);
    const [ann] = drawn(c); assert.ok(ann.rulesHash, 'a format was announced');
    c.$('btn-tp-use').click(); c.$('gen-players').value = names(4); await H.copyThrough(c, 'btn-copy-listpost');
    const real = c.window.Date.now; c.window.eval(`{ const was = Date.now, ahead = ${Number(ann.ts) * 1000 + 60000} - Date.now(); Date.now = () => was() + ahead; }`); await H.fetchDrand(c); await H.generate(c); await publish(c);
    const [p] = s.draws.values(), ts = Number(ann.ts), sum = p.summary;
    const check = async (more, { hash = `#t=${T}.${D}`, fail = false } = {}) => { const v = await boot({ hash, list: async what => { if (what === 'me') return { status: 200, host: null }; if (fail) throw new Error('offline'); return { status: 200, tournament: { id: T, draws: [{ id: D, ...sum, draw_time: ts, ...more }] } }; } }); await waitFor(() => H.resultVisible(v) || /\S/.test(v.$('toast').textContent), { message: 'the check' }); return { v, banner: v.$('verify-status-banner').textContent.replace(/\s+/g, ' ') }; };
    const good = await check({ list_at: ts - 7200 });
    assert.match(good.banner, /VERIFIED.*The format announcement is the one committed with this draw.*had this fingerprint .*2.* before the draw time.*by the clock of this site/); assert.match(good.v.$('ver-paste').value, /^## Format announcement\n\n[^]*\*\*Community:\*\* PP *\n\*\*Tournament:\*\* Cup *\n\*\*Format:\*\* /); assert.match(good.v.$('ver-paste').value, /Final player list/);
    // Posts that were published as plain text, before they kept their formatting, are read the same
    const plain = sum.posts.list.replace(/^(## |> |- )/gm, '').replace(/\*\*|`| +$/gm, ''), old = await check({ list_at: ts - 7200, posts: { ...sum.posts, list: plain } }); assert.match(plain, /^Final player list\n/); assert.match(old.banner, /VERIFIED.*had this fingerprint/); old.v.$('btn-fill-post').click(); assert.match((await H.runVerify(old.v)).banner, /VERIFIED.*the one committed/);
    // The posts in the box are whole: filling in from them gives the same
    good.v.$('btn-fill-post').click(); assert.match((await H.runVerify(good.v)).banner, /VERIFIED.*the one committed/);
    // The list cannot vouch for a player list it got later, or for another one
    for (const late of [{ list_at: ts }, { list_at: ts + 5 }, { list_at: null }, { list_at: ts - 7200, policy_hash: 'd'.repeat(64) }]) { const r = await check(late); assert.match(r.banner, /Now Check The List Post.*the one committed.*did not have this fingerprint before the draw time/); assert.doesNotMatch(r.v.$('ver-paste').value, /Final player list/); }
    assert.match((await check({ list_at: ts - 7200, posts: { ...sum.posts, announcement: sum.posts.announcement + ' changed' } })).banner, /PAIRINGS MATCH.*does not match its own fingerprint/);
    assert.match((await check({ verify: '' })).v.$('toast').textContent, /have not been published yet/); assert.match((await check({}, { fail: true })).v.$('toast').textContent, /could not be read from the public list/);
    assert.match((await check({}, { hash: `#v=${sum.verify}` })).banner, /Now Check The List Post/, 'the link in a post stays as it was');
  });

  test('the published list post is the one the host posted, for every format', async () => {
    const teams = n => Array.from({ length: n }, (_, i) => `Team ${i + 1}: T${i + 1}a, T${i + 1}b`).join('\n');
    for (const [format, players] of [['bracket', names(5)], ['double', names(5)], ['bo3', names(5)], ['gauntlet', names(4)], ['rr', names(4)], ['swiss', names(4)], ['order', names(4)], ['teams', teams(3)], ['teamdouble', teams(3)], ['teambo3', teams(4)], ['teamgauntlet', teams(3)], ['teamrr', teams(3)], ['teamdiv', teams(4)], ['teamswiss', teams(4)]]) {
      const c = await boot(); named(c, 'Cup'); await H.hostDraw(c, { players, format }); await c.window.eval('updateFingerprint()');
      assert.equal(c.window.eval('publication(publishEntry()).summary.posts.list'), c.window.eval(`richPost(document.getElementById('list-preview')._blocks)`), format);
    }
  });

  test('the list post that is shown has to fit the draw that is checked', async () => {
    const teams = n => Array.from({ length: n }, (_, i) => `Team ${i + 1}: T${i + 1}a, T${i + 1}b`).join('\n'), T = '1'.repeat(16), D = '2'.repeat(16), ts = Number(H.TS);
    const check = async sum => { const v = await boot({ hash: `#t=${T}.${D}`, list: async what => what === 'me' ? { status: 200, host: null } : { status: 200, tournament: { id: T, draws: [{ id: D, ...sum, draw_time: ts, list_at: ts - 7200 }] } } }); await waitFor(() => H.resultVisible(v), { message: 'the check' }); return v.$('verify-status-banner').textContent.replace(/\s+/g, ' '); };
    let sum;
    for (const [format, players] of [['bracket', names(4) + '\nA (b) "c" & é'], ['double', names(5)], ['bo3', names(5)], ['gauntlet', names(4)], ['rr', names(4)], ['swiss', names(4)], ['order', names(4)], ['teams', teams(3)], ['teamdouble', teams(3)], ['teambo3', teams(4)], ['teamgauntlet', teams(3)], ['teamrr', teams(3)], ['teamdiv', teams(4)], ['teamswiss', teams(4)]]) {
      const c = await boot(); named(c, 'Cup', 'Round 1'); await H.hostDraw(c, { players, format }); const now = plain(c.window.eval('publication(publishEntry()).summary')); sum ??= now;
      assert.match(await check(now), /VERIFIED.*had this fingerprint/, format);
    }
    const { list } = sum.posts;
    assert.match(await check({ ...sum, posts: {} }), /VERIFIED/, 'the fingerprint and its time are enough');
    for (const [bad, says] of [[list.replace('P2', 'Zed'), /gives a different player list from this draw/], [list.replace(/[0-9a-f]{64}/g, 'e'.repeat(64)), /gives a different list fingerprint and policy fingerprint from this draw/]]) { const r = await check({ ...sum, posts: { list: bad } }); assert.match(r, says); assert.doesNotMatch(r, /VERIFIED/); }
  });

  test('what only the host needs is not public', async () => {
    const s = fakeList(), c = await device(s); await H.hostDraw(c, { players: names(4) }); c.$('tab-play').click();
    const d = drawn(c)[0]; d.contacts = { 1: 1234567890 }; d.name = 'Shown'; c.window.eval('storeHistory')([d]); await publish(c);
    const [p] = s.draws.values(); assert.match(p.draw, /1234567890/); assert.doesNotMatch(JSON.stringify([p.summary, p.picture]), /1234567890|contacts/); assert.doesNotMatch(p.draw, /"pub"/); assert.equal(p.summary.title, 'Shown');
  });

  test('results of past tournaments stay on the list: they are no draws for this page', async () => {
    const s = fakeList(), c = await device(s); s.draws.set('a'.repeat(16), { id: 'a'.repeat(16), tournament: 'b'.repeat(16), version: 1, draw: '{"past":true}', summary: {} });
    assert.equal(await get(c), 'Added 0 draws.'); assert.equal(drawn(c).length, 0);
  });
  test('nothing about a draw is sent before Publish is pressed, however much is done with it', async () => {
    const s = fakeList(), c = await device(s); named(c, 'Secret Cup'); await H.copyThrough(c, 'btn-copy-announcement'); await H.hostDraw(c, { players: names(4) });
    c.$('tab-play').click(); put(c, '1.1'); await H.copyThrough(c, 'btn-copy-play'); await get(c); await H.sleep(20);
    assert.deepEqual(s.asked.map(a => a[0]), ['me', 'mine']); assert.ok(s.asked.every(a => a[1] === undefined));
    await publish(c); assert.deepEqual(s.asked.map(a => a[0]), ['me', 'mine', 'publish']);
  });

  test('checking a draw changes nothing on the list, a new result does', async () => {
    const s = fakeList(), c = await device(s); await H.hostDraw(c, { players: names(4) }); await publish(c);
    c.window.eval('markVerified')(drawn(c)[0].id); assert.equal(drawn(c)[0].verified, true); assert.match(status(c), /up to date/);
    c.$('tab-play').click(); put(c, '1.1'); assert.match(status(c), /What changed since then/);
  });

  test('a list that is made again takes the place of the one before, and another round does not', async () => {
    const s = fakeList(), c = await device(s); named(c, 'Cup', '1'); await H.hostDraw(c, { players: names(8) }); await publish(c);
    const [old] = drawn(c), again = async (players, round) => { c.$('btn-new-commitment').click(); await H.sleep(5); if (c.$('gen-players').disabled || c.$('gen-players').readOnly) c.$('btn-new-commitment').click(); await H.sleep(5); named(c, 'Cup', round); await H.hostDraw(c, { players }); };
    await again(names(8) + '\nP9', '1');
    let all = drawn(c), next = all.find(d => d.id !== old.id); assert.equal(next.pub.id, old.pub.id); assert.ok(!all.find(d => d.id === old.id).pub, 'the old one gave its place away');
    assert.match(status(c), /What changed since then/); await publish(c); assert.equal(s.draws.size, 1); assert.equal([...s.draws.values()][0].version, 2);
    await again(names(5), '2'); all = drawn(c); assert.ok(!all.find(d => d.event.round === '2').pub); await publish(c); assert.equal(s.draws.size, 2);
  });

  test('the next stage belongs to the same tournament', async () => {
    const s = fakeList(), c = await device(s); await H.hostDraw(c, { players: names(4), format: 'rr' }); await publish(c);
    const [a] = drawn(c), { pub, ...b } = a; Object.assign(b, { id: 'f'.repeat(64), from: a.id });
    assert.equal(c.window.eval('tournamentIn')([a, b], b), pub.t); assert.equal(c.window.eval('tournamentIn')([{ ...a, pub: undefined }, { ...b, pub }], a), pub.t); assert.equal(c.window.eval('tournamentIn')([a], { ...b, from: '' }), '');
  });

  test('when something goes wrong it says so, and the next press tries again', async () => {
    const s = fakeList(), c = await device(s); await H.hostDraw(c, { players: names(4) });
    s.fail = () => { throw new Error('offline'); }; await publish(c); assert.match(status(c), /could not be reached, so nothing was published/); assert.ok(!drawn(c)[0].pub);
    s.fail = () => ({ status: 500, error: 'The public list has a problem.' }); await publish(c); assert.match(status(c), /has a problem/);
    s.fail = null; await publish(c); assert.match(status(c), /up to date/);
    c.$('tab-play').click(); put(c, '1.1'); s.host = null; await publish(c); assert.match(status(c), /You are not connected/); assert.equal(c.$('btn-publish').textContent, 'Connect to publish'); assert.ok(shown(c, 'publish'));
  });

  test('taking it off needs two clicks and keeps the draw', async () => {
    const s = fakeList(), c = await device(s); await H.hostDraw(c, { players: names(4) }); await publish(c);
    c.$('btn-publish-remove').click(); await H.sleep(5); assert.equal(s.draws.size, 1); c.$('btn-publish-remove').click(); await waitFor(() => !drawn(c)[0].pub); assert.equal(s.draws.size, 0); assert.match(status(c), /is not on the public list/);
    // Taken off on another device: publishing again is a choice
    await publish(c); s.draws.clear(); c.$('tab-play').click(); put(c, '1.1'); await publish(c); assert.match(status(c), /was taken off the list\. Publish it again\?/); await publish(c); assert.equal(s.draws.size, 1); assert.match(status(c), /up to date/);
  });

  test('a challenge can be published too', async () => {
    const s = fakeList(), c = await device(s); c.$('tab-challenge').click(); assert.ok(!shown(c, 'publish'));
    c.$('ch-players').value = 'Ash\nBrock\nMisty'; c.$('ch-setup').dispatchEvent(new c.window.Event('submit', { cancelable: true, bubbles: true })); await waitFor(() => /is not on the public list/.test(status(c))); await publish(c);
    const [p] = s.draws.values(); assert.equal(p.draw_time, 0); assert.deepEqual(p.summary.names, ['Ash', 'Brock', 'Misty']); assert.match(p.picture, /^<svg /);
    const b = await device(s); assert.match(await get(b), /Added 1 draw/); assert.equal(drawn(b)[0].id, drawn(c)[0].id);
  });
});

describe('the same draws on every device', () => {
  test('they are added, updated, and never overwritten when both changed', async () => {
    const s = fakeList(), a = await device(s), b = await device(s); await H.hostDraw(a, { players: names(4) }); await publish(a);
    assert.equal(await get(b), 'Added 1 draw.'); assert.equal(drawn(b)[0].id, drawn(a)[0].id); assert.equal(drawn(b)[0].unchecked, true, 'its random number is compared with drand again'); assert.equal(await get(b), 'Added 0 draws.');
    a.$('tab-play').click(); put(a, '1.1'); await publish(a); assert.equal(await get(b), 'Updated 1.'); assert.equal(Object.keys(drawn(b)[0].results).length, 1);
    b.document.querySelector('#history-list [data-action="open"]').click(); await waitFor(() => b.window.eval('playState()'), { message: 'the draw to open' }); assert.match(status(b), /up to date/);
    put(a, '1.2'); await publish(a); b.$('tab-play').click(); put(b, '1.2', 1);
    assert.match(await get(b), /1 draw changed here and on another device/); assert.equal(drawn(b)[0].results['1.2'].win, 1);
    await publish(b); assert.match(status(b), /Which one do you want to keep\?/); assert.equal(b.$('btn-publish').textContent, 'Publish mine instead');
    b.$('btn-publish-load').click(); await waitFor(() => drawn(b)[0].results['1.2'].win === 0, { message: 'the published one' }); await waitFor(() => /up to date/.test(status(b)));
    // The other choice
    put(a, '1.1', 1); await publish(a); b.$('tab-play').click(); await waitFor(() => b.window.eval('playState()?.entry')); put(b, '2.1'); await publish(b); await publish(b); assert.match(status(b), /up to date/); assert.ok(JSON.parse([...s.draws.values()][0].draw).results['2.1']);
  });

  test('a draw that was changed on the way is not taken in', async () => {
    const s = fakeList(), a = await device(s), b = await device(s); await H.hostDraw(a, { players: names(4) }); await publish(a);
    const [d] = s.draws.values(), good = d.draw;
    for (const bad of [good.replace('P1', 'X1'), '{}', 'x', 'null']) { d.draw = bad; assert.match(await get(b), /1 could not be read/); assert.equal(drawn(b).length, 0); }
  });

  test('a draw this browser already has is not added twice', async () => {
    const s = fakeList(), a = await device(s); await H.hostDraw(a, { players: names(4) }); const before = a.window.localStorage.getItem('pp-history'); await publish(a);
    const b = await device(s, { 'pp-history': before }); await get(b); assert.equal(drawn(b).length, 1); assert.equal(drawn(b)[0].pub.id, [...s.draws.keys()][0]);
  });

  test('a draw that is on two devices and was published from one: the other is asked, and nothing is lost or doubled', async () => {
    for (const first of ['get', 'publish']) for (const keep of ['mine', 'published']) {
      const s = fakeList(), a = await device(s), name = `${first}, ${keep}`; await H.hostDraw(a, { players: names(4) }); const file = a.window.localStorage.getItem('pp-history');
      a.$('tab-play').click(); put(a, '1.1'); put(a, '1.2'); await publish(a);
      const b = await device(s, { 'pp-history': file }), results = () => Object.keys(JSON.parse([...s.draws.values()][0].draw).results).length;
      if (first === 'get') { assert.match(await get(b), /1 draw changed here and on another device: open it and press Publish to choose/, name); assert.ok(!drawn(b)[0].pub); }
      b.document.querySelector('#history-list [data-action="open"]').click(); await waitFor(() => b.window.eval('playState()?.entry')); assert.match(status(b), /is not on the public list/, name);
      await publish(b); assert.match(status(b), /on the list already, published from another device. Which one do you want to keep/, name); assert.equal(results(), 2, name);
      if (keep === 'mine') await publish(b); else b.$('btn-publish-load').click();
      await waitFor(() => /up to date/.test(status(b)), { message: name });
      assert.equal(s.draws.size, 1, name); assert.equal(results(), keep === 'mine' ? 0 : 2, name); assert.equal(drawn(b).length, 1, name); assert.equal(Object.keys(drawn(b)[0].results).length, keep === 'mine' ? 0 : 2, name); assert.equal(drawn(b)[0].pub.id, [...s.draws.keys()][0], name);
    }
  });

  test('odd places on the list are dropped, the draw is kept', async () => {
    const c = await boot(); await H.hostDraw(c, { players: names(4) }); const [d] = plain(drawn(c)), good = { id: 'a'.repeat(16), t: 'b'.repeat(16), v: 1, at: 5, mark: 'x' };
    assert.deepEqual(plain(c.window.eval('cleanDraw')({ ...d, pub: good })).pub, good);
    for (const pub of [null, 1, {}, { ...good, id: '<b>' }, { ...good, v: 0 }, { ...good, t: 5 }, { ...good, at: 'x' }]) assert.ok(!('pub' in c.window.eval('cleanDraw')({ ...d, pub })));
  });
});
