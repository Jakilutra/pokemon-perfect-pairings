'use strict';
// The tournament list with a real PHP and MySQL, and a stand-in for the forum. Skipped where no test database is given:
// PP_TEST_DATABASE="mysql:host=127.0.0.1;port=3306;dbname=pp_test;charset=utf8mb4" node --test server/server.test.js
const { test, before, after, describe } = require('node:test'), assert = require('node:assert/strict');
const { start, visitor, DATABASE } = require('./stand-in');

const A = 'a'.repeat(16), B = 'b'.repeat(16), T = '1'.repeat(16), T2 = '2'.repeat(16), H = 'c'.repeat(64), H2 = 'd'.repeat(64), F = 'e'.repeat(64), OWN = JSON.stringify({ id: H, secret: 'contacted Ann', results: {}, fcfs: 0.625 });
const summary = (more = {}) => ({ community: 'Pokémon Perfect', tournament: 'Winter Cup', round: 'Round 1', title: 'Pokémon Perfect: Winter Cup', host: 'Lutra', about: 'Single elimination', status: '8 players', winner: '', players: 8, teams: false, names: ['Ann', 'Böb 🦊'], format_hash: F, policy_hash: H, verify: 'abc_-1', posts: { list: 'The list' }, ...more });
const draw = (more = {}, s = {}) => ({ id: A, tournament: T, version: 0, state: 'listed', draw_time: 1800000000, final: false, summary: summary({ ...(more.id && more.id !== A && typeof more.id === 'string' ? { policy_hash: require('node:crypto').createHash('sha256').update(more.id).digest('hex') } : {}), ...s }), picture: '', draw: OWN, ...more });

describe('the tournament list', { skip: DATABASE ? false : 'no test database (PP_TEST_DATABASE)' }, () => {
  let s, lutra;
  before(async () => { s = await start(); lutra = visitor(s.site); await lutra.connect(); });
  after(() => { require('../helpers').closeAll(); s?.stop(); });
  const clear = async () => { for (const t of (await visitor(s.site).get('list')).tournaments) for (const d of t.draws) await lutra.post('remove', { id: d.id }); };

  test('setup says what to fill in at the forum, and can be run again', async () => {
    assert.match(s.setup, /The database is ready\.\nThe forum can be reached\.\n/);
    assert.ok(s.setup.includes(`Redirect address for the forum's OAuth2 client: ${s.site}/tournaments-api.php\n`));
    assert.match(s.setup, /Hosts: Lutra \(user id 7\)/);
    assert.match(await s.runSetup(), /is ready/);
  });

  test('connecting: the forum confirms who it is, and no password or forum token is kept', async () => {
    const me = await lutra.get('me');
    assert.equal(me.host.name, 'Lutra');
    const ask = s.board.state.requests.find(r => r.path === '/oauth2/authorize').query, token = s.board.state.requests.find(r => r.path === '/api/oauth2/token').body;
    assert.equal(ask.code_challenge_method, 'S256'); assert.equal(ask.scope, 'user:read'); assert.match(ask.state, /^[0-9a-f]{64}$/);
    assert.ok(!('client_secret' in ask), 'the secret never goes through the browser');
    assert.match(token.code_verifier, /^[0-9a-f]{64}$/);
    const stored = JSON.stringify(s.rows('SELECT * FROM pp_sessions'));
    assert.ok(!stored.includes([...lutra.jar.values()][0]), 'only a hash of the session is stored');
    assert.equal(s.rows('SELECT * FROM pp_logins').length, 0);
  });

  test('the cookies cannot be read by scripts or sent from other sites', async () => {
    const res = await visitor(s.site).visit(`${s.site}/tournaments-api.php?do=login`), [cookie] = res.headers.getSetCookie();
    assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Lax/i); assert.match(cookie, /path=\//i);
  });

  test('setup says what is wrong with the forum\'s address or the database', async () => {
    const setup = async more => { s.write({ 7: 'Lutra' }, more); const out = await s.runSetup(); s.write({ 7: 'Lutra', 8: 'Second host' }); return out; };
    assert.match(await setup({ user_url: s.site + '/nothing' }), /Check 'forum' in the settings: .*\/nothing answered with status 404/);
    assert.match(await setup({ forum: 'http://127.0.0.1:1' }), /Not ready: The forum could not be reached/);
    assert.match(await setup({ database_password: 'wrong' }), /Not ready: .*Access denied/);
    assert.match(await setup({ site: 'http://list.example' }), /has to start with https/);
  });

  test('a forum with index.php? in its addresses works too, and the settings can be kept in another folder', async () => {
    const fs = require('node:fs'), path = require('node:path'), at = s.board.url + '/index.php?', file = path.join(s.web, '..', 'tournaments-settings.php'), kept = path.join(s.web, '..', 'elsewhere.php');
    s.write({ 7: 'Lutra' }, { authorize_url: at + 'oauth2/authorize', token_url: at + 'api/oauth2/token', user_url: at + 'api/me' });
    fs.renameSync(file, kept); fs.writeFileSync(file, `<?php return require '${kept}';`);
    assert.match(await s.runSetup(), /The forum can be reached/);
    const v = visitor(s.site); await v.connect();
    assert.equal((await v.get('me')).host.name, 'Lutra'); assert.ok(s.board.state.long);
    s.write({ 7: 'Lutra', 8: 'Second host' });
  });

  test('connecting from another address of the site says where to go', async () => {
    const text = await (await visitor(s.site).visit(`${s.site.replace('127.0.0.1', 'localhost')}/tournaments-api.php?do=login`)).text();
    assert.ok(text.includes(`Connecting works only at ${s.site}.`), text);
  });

  test('on a real site the cookies are only ever sent over https, and nothing secret goes over http', async () => {
    s.write({ 7: 'Lutra' }, { site: 'https://list.example', forum: 'https://forum.example' });
    // fetch() does not let a test set the Host header
    const res = await new Promise((done, fail) => require('node:http').get(`${s.site}/tournaments-api.php?do=login`, { headers: { Host: 'list.example' } }, done).on('error', fail)), [cookie] = res.headers['set-cookie']; res.resume();
    assert.match(cookie, /^__Host-pp-login=[0-9a-f]{64};/); assert.match(cookie, /; secure/i);
    const to = new URL(res.headers.location);
    assert.equal(to.origin + to.pathname, 'https://forum.example/oauth2/authorize'); assert.equal(to.searchParams.get('redirect_uri'), 'https://list.example/tournaments-api.php');
    for (const bad of [{ site: 'http://list.example' }, { site: 'https://list.example', forum: 'http://forum.example' }]) { s.write({ 7: 'Lutra' }, bad); assert.equal((await lutra.get('me')).status, 500); }
    s.write({ 7: 'Lutra', 8: 'Second host' });
    assert.equal((await lutra.get('me')).host.name, 'Lutra');
  });

  test('only the accounts in the settings file can publish, and taking one off works at once', async () => {
    s.board.state.user = { user_id: 99, username: 'Stranger' };
    const stranger = visitor(s.site), page = await stranger.connect();
    assert.match(page, /This account cannot publish/); assert.match(page, /user id 99/);
    assert.equal((await stranger.get('me')).host, null);
    assert.equal((await stranger.post('publish', draw())).status, 401);
    s.board.state.user = { user_id: 8, username: 'Second <b>host</b>' };
    const second = visitor(s.site); await second.connect();
    assert.equal((await second.get('me')).host.name, 'Second <b>host</b>');
    s.write({ 7: 'Lutra' });
    assert.equal((await second.get('me')).host, null);
    assert.equal((await second.post('publish', draw())).status, 401);
    s.write({ 7: 'Lutra', 8: 'Second host' });
    s.board.state.user = { user_id: 7, username: 'Lutra' };
  });

  test('a connection that was not started here, was refused, or is used twice does not work', async () => {
    const v = visitor(s.site);
    assert.match(await (await v.visit(`${s.site}/tournaments-api.php?code=x&state=${'0'.repeat(64)}`)).text(), /Not connected/);
    // The answer of one person's login, opened by another
    const mine = visitor(s.site), first = await mine.visit(`${s.site}/tournaments-api.php?do=login`), back = (await mine.visit(first.headers.get('location'))).headers.get('location');
    assert.match(await (await v.visit(back)).text(), /was not started here/);
    // A wrong state uses the attempt up
    assert.match(await (await mine.visit(back.replace(/state=./, 'state=z'))).text(), /Not connected/);
    assert.match(await (await mine.visit(back)).text(), /Not connected/);
    assert.equal((await mine.get('me')).host, null);
    s.board.state.refuse = true;
    assert.match(await v.connect(), /did not connect your account/);
    s.board.state.refuse = false;
    for (const broken of ['token', 'me']) { s.board.state.broken = broken; assert.match(await v.connect(), /Not connected/); assert.equal((await v.get('me')).host, null); }
    s.board.state.broken = '';
    assert.ok(!/client-secret|access_token/.test(s.errors()), 'no secrets in the error log');
  });

  test('a change needs a connected host, the page\'s own token, POST and this site', async () => {
    assert.equal((await visitor(s.site).post('publish', draw())).status, 401);
    assert.equal((await lutra.post('publish', draw(), { 'X-PP-Token': 'x' })).status, 403);
    assert.equal((await lutra.post('publish', draw(), { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await lutra.get('publish')).status, 405);
    assert.equal((await lutra.post('publish', '{')).status, 400);
    assert.equal((await visitor(s.site).get('list')).tournaments.length, 0);
  });

  test('a published draw can be read by everyone, without the host\'s own copy', async () => {
    const done = await lutra.post('publish', draw());
    assert.deepEqual([done.status, done.version, done.tournament], [200, 1, T]);
    const all = visitor(s.site), list = await all.get('list'), [t] = list.tournaments;
    assert.deepEqual([t.community, t.title, t.archived, t.mine, t.draws.length], ['Pokémon Perfect', 'Winter Cup', false, false, 1]);
    assert.equal((await lutra.get('list')).tournaments[0].mine, true);
    const one = (await all.get('tournament', `&id=${T}`)).tournament.draws[0];
    assert.deepEqual(one.names, ['Ann', 'Böb 🦊']); assert.equal(one.posts.list, 'The list'); assert.equal(one.verify, 'abc_-1');
    assert.ok(Math.abs(one.list_at - list.now) < 5);
    assert.ok(!JSON.stringify([list, one]).includes('contacted'));
    assert.equal((await all.get('mine')).status, 401);
    const mine = await lutra.get('mine');
    assert.deepEqual([mine.draws[0].id, mine.draws[0].version, mine.draws[0].draw], [A, 1, OWN]);
  });

  test('an older copy never overwrites a newer one', async () => {
    const late = await lutra.post('publish', draw({ version: 0 }));
    assert.deepEqual([late.status, late.version], [409, 1]);
    assert.equal((await lutra.post('publish', draw({ version: 1, state: 'drawn' }))).version, 2);
    assert.equal((await lutra.post('publish', draw({ version: 1 }))).status, 409);
  });

  test('a list that is replaced stays visible with its time', async () => {
    assert.equal((await lutra.post('publish', draw({ version: 2 }, { policy_hash: H2 }))).status, 200);
    const d = (await visitor(s.site).get('tournament', `&id=${T}`)).tournament.draws[0];
    assert.equal(d.policy_hash, H2);
    assert.deepEqual(d.other_lists.map(x => x.hash), [H]);
    assert.ok(d.other_lists[0].at <= d.list_at);
  });

  test('rounds of one tournament are kept together: by its number, or by the same names while it is going on', async () => {
    assert.equal((await lutra.post('publish', draw({ id: B, draw_time: 1800100000 }, { round: 'Round 2' }))).tournament, T);
    const c = await lutra.post('publish', draw({ id: 'c'.repeat(16), tournament: T2, draw_time: 1800200000 }, { community: 'pokémon perfect ', tournament: 'WINTER CUP', round: 'Final' }));
    assert.equal(c.tournament, T);
    assert.equal((await lutra.post('publish', draw({ id: 'd'.repeat(16), tournament: T2 }, { tournament: 'Summer Cup' }))).tournament, T2);
    const list = (await visitor(s.site).get('list')).tournaments;
    assert.equal(list.length, 2);
    assert.deepEqual(list.find(t => t.id === T).draws.map(d => d.round), ['Round 1', 'Round 2', 'Final']);
  });

  test('a finished tournament goes to the archive, the next one with its name is a new one, and a host can choose otherwise', async () => {
    const at = async id => (await visitor(s.site).get('list')).tournaments.find(t => t.id === id)?.archived, end = 'c'.repeat(16), next = 'f'.repeat(16), T3 = '3'.repeat(16);
    assert.equal((await lutra.post('publish', draw({ id: end, version: 1, draw_time: 1800200000, state: 'playing', final: true }))).status, 200);
    assert.equal(await at(T), false);
    assert.equal((await lutra.post('publish', draw({ id: end, version: 2, draw_time: 1800200000, state: 'finished', final: true }, { winner: 'Ann' }))).status, 200);
    assert.equal(await at(T), true);
    assert.equal((await lutra.post('publish', draw({ id: next, tournament: T3 }))).tournament, T3);
    assert.equal((await lutra.post('archive', { id: T, archived: false })).status, 200);
    assert.equal(await at(T), false);
    assert.equal((await lutra.post('archive', { id: T3, archived: true })).status, 200);
    assert.equal(await at(T3), true);
    assert.equal((await lutra.post('archive', { id: T3, archived: 'yes' })).status, 422);
  });

  test('a host cannot change what another host published', async () => {
    s.board.state.user = { user_id: 8, username: 'Second' };
    const second = visitor(s.site); await second.connect();
    s.board.state.user = { user_id: 7, username: 'Lutra' };
    assert.equal((await second.post('publish', draw({ version: 3 }))).status, 403);
    assert.equal((await second.post('publish', draw({ id: '9'.repeat(16) }))).status, 403);
    assert.equal((await second.post('remove', { id: A })).status, 403);
    assert.equal((await second.post('archive', { id: T, archived: true })).status, 403);
    assert.deepEqual((await second.get('mine')).draws, []);
    // The same names from two hosts are two tournaments
    assert.equal((await second.post('publish', draw({ id: '9'.repeat(16), tournament: '9'.repeat(16) }))).tournament, '9'.repeat(16));
    assert.equal((await second.post('remove', { id: '9'.repeat(16) })).status, 200);
  });

  test('the same draw under another number is the one that is there already, whoever asks is told which', async () => {
    const other = '7'.repeat(16), same = await lutra.post('publish', draw({ id: other, tournament: other }, { policy_hash: H2 }));
    assert.deepEqual([same.status, same.id, same.tournament], [409, A, T]); assert.ok(same.version > 0);
    // A list that was replaced does not count: that draw is another one now
    assert.equal((await lutra.post('publish', draw({ id: other, tournament: other }, { policy_hash: H, tournament: 'Older' }))).status, 200);
    assert.equal((await lutra.post('remove', { id: other })).status, 200);
  });

  test('taking draws off: the tournament goes with the last one, and the log keeps its lines', async () => {
    const lines = s.rows('SELECT COUNT(*) AS n FROM pp_log')[0].n;
    await clear();
    assert.deepEqual((await visitor(s.site).get('list')).tournaments, []);
    assert.ok(s.rows('SELECT COUNT(*) AS n FROM pp_log')[0].n > lines);
    assert.equal(s.rows('SELECT * FROM pp_tournaments').length, 0);
    assert.equal((await lutra.post('remove', { id: A })).status, 404);
    // This device still thinks it is there
    const gone = await lutra.post('publish', draw({ version: 3 }));
    assert.deepEqual([gone.status, gone.version], [409, 0]);
    assert.equal((await lutra.post('publish', draw())).status, 200);
    await clear();
  });

  test('pictures are only pictures', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text x="1" y="5">Böb &lt;script&gt;</text></svg>';
    assert.equal((await lutra.post('publish', draw({ picture: svg }))).status, 200);
    const res = await visitor(s.site).visit(`${s.site}/tournaments-api.php?do=picture&id=${A}`);
    assert.equal(await res.text(), svg);
    assert.match(res.headers.get('content-type'), /^image\/svg\+xml/); assert.match(res.headers.get('content-security-policy'), /default-src 'none'.*sandbox/); assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    for (const bad of ['<svg><script>1</script></svg>', '<html></html>', '<svg><foreignObject/></svg>', '<svg><a href="javascript:1"/></svg>', '<svg><image href="//evil"/></svg>', '<!DOCTYPE x><svg/>', '<svg><!ENTITY x "y"></svg>'])
      assert.equal((await lutra.post('publish', draw({ version: 1, picture: bad }))).status, 422, bad);
    await clear();
  });

  test('odd values are refused, and nothing of them is stored', async () => {
    const long = 'x'.repeat(201);
    const bad = [{ id: 'x' }, { id: A + '\n' }, { tournament: 5 }, { state: 'won' }, { version: '0' }, { version: -1 }, { draw_time: 5e9 }, { draw: 'x' }, { draw: '[]' }, { draw: {} }, { summary: null },
      ...[{ community: long }, { tournament: ['x'] }, { policy_hash: 'abc' }, { policy_hash: H + '\n' }, { verify: 'a"b' }, { names: 'Ann' }, { names: { a: 1 } }, { names: [1] }, { players: 1.5 }, { posts: { list: 5 } }].map(m => ({ summary: summary(m) }))];
    for (const b of bad) assert.equal((await lutra.post('publish', draw(b))).status, 422, JSON.stringify(b).slice(0, 80));
    assert.equal(s.rows('SELECT * FROM pp_draws').length, 0);
    assert.equal(s.rows('SELECT * FROM pp_tournaments').length, 0);
    assert.equal((await lutra.post('publish', draw({ draw: JSON.stringify({ x: 'y'.repeat(3_000_000) }) }))).status, 413);
    // Fields that are not known do not become public
    assert.equal((await lutra.post('publish', draw({}, { contacts: 'private', posts: { notes: 'private' } }))).status, 200);
    assert.ok(!JSON.stringify(await visitor(s.site).get('tournament', `&id=${T}`)).includes('private'));
    await clear();
  });

  test('the results of a past tournament go into the archive, with a date and no fingerprint', async () => {
    await clear(); const post = "[SPOILER=Scores]\n[B]Örtheore[/B] 3-2 <b>x</b> 🦊[/SPOILER]", when = Date.UTC(2019, 2, 4, 12) / 1000;
    const body = { id: 'a1'.repeat(8), tournament: 'b2'.repeat(8), version: 0, state: 'finished', final: true, draw_time: when, picture: '', draw: '{"past":true}', summary: { community: 'Pokémon Perfect', tournament: 'Old Cup', round: '', title: 'Old Cup', host: 'Lutra', about: 'single elimination', status: '', winner: 'Örtheore', players: 2, teams: false, names: ['Örtheore', 'Bob'], format_hash: '', policy_hash: '', verify: '', posts: { results: post, announcement: 'https://forum.test/1' } } };
    assert.equal((await lutra.post('publish', body)).status, 200); const [t] = (await visitor(s.site).get('list')).tournaments, one = (await visitor(s.site).get(`tournament&id=${t.id}`)).tournament.draws[0]; assert.equal(t.archived, true); assert.deepEqual([one.draw_time, one.policy_hash, one.list_at, one.winner, one.posts.results, one.posts.announcement], [when, '', null, 'Örtheore', post, 'https://forum.test/1']);
    // Two of them with the same name are two tournaments, and a correction stays one
    assert.equal((await lutra.post('publish', { ...body, version: 1, summary: { ...body.summary, winner: 'Bob' } })).version, 2); assert.equal((await lutra.post('publish', { ...body, id: 'c3'.repeat(8), tournament: 'd4'.repeat(8) })).status, 200); assert.equal((await visitor(s.site).get('list')).tournaments.length, 2); await clear();
  });

  test('names that look like SQL or HTML are only names', async () => {
    const odd = "Robert'); DROP TABLE pp_draws;-- <img src=x onerror=1> \\ %_";
    assert.equal((await lutra.post('publish', draw({}, { tournament: odd, names: [odd] }))).status, 200);
    const [t] = (await visitor(s.site).get('list')).tournaments;
    assert.equal(t.title, odd);
    await clear();
  });

  test('unknown requests, and a problem on the server, say so without details', async () => {
    const v = visitor(s.site);
    assert.equal((await v.get('nothing')).status, 404);
    assert.equal((await v.get('tournament', '&id=x')).status, 422);
    assert.equal((await v.get('tournament', '&id[]=x')).status, 422);
    assert.equal((await v.get('tournament', `&id=${T}`)).status, 404);
    s.write({ 7: 'Lutra' }, { database_password: 'wrong-password' });
    const down = await v.get('list');
    assert.equal(down.status, 500); assert.ok(!/wrong|SQL|pp_test/.test(JSON.stringify(down)));
    assert.ok(!s.errors().includes('wrong-password'));
    s.write({ 7: 'Lutra', 8: 'Second host' });
  });

  const fs = require('node:fs'), path = require('node:path'), saved = () => fs.existsSync(s.folder) ? fs.readdirSync(s.folder).sort() : [], read = f => JSON.parse(fs.readFileSync(path.join(s.folder, f), 'utf8'));
  const old = (n, more = {}, top = {}) => ({ id: String(n).repeat(16), tournament: (n + 7).toString(16).repeat(16), version: 0, state: 'finished', final: true, draw_time: 1.55e9, picture: '<svg xmlns="http://www.w3.org/2000/svg"></svg>', draw: '{"past":true,"x":{}}', summary: summary({ tournament: `Cup ${n}`, title: `Cup ${n}`, winner: 'Örtheore', policy_hash: '', format_hash: '', posts: { results: `Results 🦊 ${n} `.repeat(20) }, ...more }), ...top });
  const all = () => ['tournaments', 'draws', 'log'].map(t => s.rows(`SELECT * FROM pp_${t} ORDER BY id`)), backups = async (v = lutra) => (await v.get('backups')).backups;

  test('backups: the one before is deleted if the new one has all of it, and kept and reported if something is gone', async () => {
    await clear(); assert.deepEqual(saved(), []); assert.match(s.setup, /Backups go to: .*tournaments-backups\n[\s\S]*backup/);
    for (const n of [1, 2, 3]) assert.equal((await lutra.post('publish', old(n))).status, 200);
    assert.match(s.php('tournaments-api.php', 'backup'), /^Saved 3 tournaments \(draws: 3\) in .*public-draws-\d{4}-\d\d-\d\d-\d{6}\.json\n$/); const [first] = saved(); assert.equal(saved().length, 1); assert.equal(read(first).tournaments[0].draws[0].draw, '{"past":true,"x":{}}');
    // More on the list, and a draw that went on: nothing of the first one is missing
    await lutra.post('publish', old(4, { winner: '' }, { state: 'playing', final: false })); await lutra.post('publish', { ...old(1, { posts: { results: 'Results 🦊 1 '.repeat(20) + 'and replays' } }), version: 1 }); assert.match(s.php('tournaments-api.php', 'backup'), /Deleted earlier backups that had nothing more in them: 1/); assert.equal(saved().length, 1); assert.ok(!saved().includes(first)); const [second] = saved();
    assert.ok((await backups()).every(b => !b.gone.length));
    // One taken off, one with another winner and no post any more
    const before = all(); await lutra.post('remove', { id: old(2).id }); await lutra.post('publish', { ...old(3, { winner: 'Bob', posts: {} }), version: 1 }); assert.match(s.php('tournaments-api.php', 'backup'), /gone or have less in them: 2\./); assert.equal(saved().length, 2); assert.ok(saved().includes(second));
    const [, kept] = await backups(); assert.deepEqual(kept.gone.map(g => [g.draw, g.title, g.less]), [[old(2).id, 'Cup 2', []], [old(3).id, 'Cup 3', ['The winner was Örtheore and is now Bob', 'The post is gone']]].map((x, i) => i ? [x[0], x[1], x[2].map(l => l.replace('The post', 'The results'))] : x));
    // The next nights it stays, whatever else happens
    s.php('tournaments-api.php', 'backup'); s.php('tournaments-api.php', 'backup'); assert.equal(saved().length, 2); assert.ok(saved().includes(second));
    await lutra.post('remove', { id: old(4).id }); s.php('tournaments-api.php', 'backup'); assert.equal(saved().length, 3); assert.deepEqual((await backups()).map(b => b.gone.length), [0, 1, 2]);
    // Put back as it was, and then nothing needs the old ones any more
    for (const b of (await backups()).slice(1)) assert.equal((await lutra.post('putback', { backup: b.id, draws: b.gone.map(g => g.draw) })).status, 200); assert.ok((await backups()).every(b => !b.gone.length));
    const after = all(), plain = rows => rows.map(({ version, updated, ...r }) => r); assert.deepEqual(plain(after[1]), plain(before[1])); assert.deepEqual(plain(after[0]).filter(t => t.title !== 'Cup 3' && t.title !== 'Cup 1'), plain(before[0]).filter(t => t.title !== 'Cup 3' && t.title !== 'Cup 1'));
    s.php('tournaments-api.php', 'backup'); assert.equal(saved().length, 1);
  });

  test('backups: what was meant to go is not reported again, and its backup goes after 30 days', async () => {
    await lutra.post('remove', { id: old(1).id }); s.php('tournaments-api.php', 'backup'); const [, kept] = await backups(); assert.equal((await lutra.post('seen', { backup: kept.id })).status, 200); assert.ok((await backups())[1].seen > 0); assert.doesNotMatch(s.php('tournaments-api.php', 'backup'), /gone or have less/); assert.equal(saved().length, 2);
    s.sql('UPDATE pp_backups SET seen = seen - 31 * 86400 WHERE seen > 0'); s.php('tournaments-api.php', 'backup'); assert.equal(saved().length, 1);
  });

  test('backups: only for connected hosts, each with their own draws, and never in the web folder', async () => {
    const other = visitor(s.site); s.board.state.user = { user_id: 8, username: 'Second host' }; await other.connect(); s.board.state.user = { user_id: 7, username: 'Lutra' };
    await other.post('publish', { ...old(1), id: 'e'.repeat(16), tournament: 'f'.repeat(16) }); s.php('tournaments-api.php', 'backup'); const [{ id }] = await backups();
    for (const what of ['backups', 'backup', 'export']) assert.equal((await visitor(s.site).get(what, `&id=${id}`)).status, 401, what); for (const what of ['import', 'putback', 'seen']) assert.equal((await visitor(s.site).post(what, {})).status, 401, what);
    const own = async (v, what) => (await v.get(what, `&id=${id}`)).backup.tournaments.map(t => t.id); assert.deepEqual(await own(other, 'backup'), ['f'.repeat(16)]); assert.deepEqual(await own(other, 'export'), ['f'.repeat(16)]); assert.ok(!(await own(lutra, 'backup')).includes('f'.repeat(16))); assert.ok((await own(lutra, 'export')).length > 1);
    await other.post('remove', { id: 'e'.repeat(16) }); s.php('tournaments-api.php', 'backup'); assert.ok((await backups()).every(b => !b.gone.length), 'what another host took off'); const kept = (await backups(other)).find(b => b.gone.length); assert.equal((await lutra.post('putback', { backup: kept.id, draws: ['e'.repeat(16)] })).status, 404); await lutra.post('seen', { backup: kept.id });
    fs.renameSync(s.folder, s.folder + 'x'); assert.match((await lutra.get('backup', `&id=${id}`)).error, /not be allowed to read the folder|not there any more/); fs.renameSync(s.folder + 'x', s.folder);
    assert.equal((await lutra.post('putback', { backup: 999999, draws: ['x'] })).status, 404); assert.equal((await lutra.post('seen', { backup: "1' OR 1=1" })).status, 422);
    s.write({ 7: 'Lutra', 8: 'Second host' }, { backups: path.join(s.web, 'copies') }); assert.throws(() => s.php('tournaments-api.php', 'backup'), e => /outside the web folder/.test(e.stdout)); assert.ok(!fs.existsSync(path.join(s.web, 'copies'))); s.write({ 7: 'Lutra', 8: 'Second host' });
  });

  test('export and import: everything comes back with its times, newer ones stay, and made-up times do not count', async () => {
    await clear(); const hash = 'ab'.repeat(32), listed = old(5, { winner: '', policy_hash: hash, verify: 'abc' }, { state: 'listed', final: false, draw_time: 4e9 }); await lutra.post('publish', listed); await lutra.post('publish', old(6)); s.sql('UPDATE pp_log SET at = at - 7200'); s.sql('UPDATE pp_draws SET created = created - 7200, updated = updated - 7200');
    const before = all(), file = (await lutra.get('export')).backup, each = async (f, v = lutra) => { const out = []; for (const { draws, ...tournament } of f.tournaments) for (const draw of draws) { const r = await v.post('import', { tournament, draw }); out.push([r.status, r.result, r.trusted]); } return out; };
    assert.deepEqual(await each(file), [[200, 'there', true], [200, 'there', true]]); assert.deepEqual(all(), before);
    await clear(); assert.deepEqual(await each(JSON.parse(JSON.stringify(file))), [[200, 'added', true], [200, 'added', true]]); const now = all(); assert.deepEqual(now[1], before[1]); assert.deepEqual(now[0], before[0]); assert.deepEqual(now[2].filter(l => l.what !== 'removed').length, before[2].filter(l => l.what !== 'removed').length, 'the log has each line once');
    // Newer on the list
    await lutra.post('publish', { ...old(6, { winner: 'Later' }), version: 1 }); assert.deepEqual((await each(file)).map(x => x[1]), ['there', 'there']);
    // A list that was "published" a year ago, says the file
    await clear(); s.sql('DELETE FROM pp_log'); const fake = structuredClone(file), d = fake.tournaments.flatMap(t => t.draws).find(x => x.id === listed.id); d.log[0].at -= 365 * 86400; d.created = d.log[0].at;
    assert.ok((await each(fake)).some(r => r[1] === 'added' && r[2] === false)); const shown = (await visitor(s.site).get('tournament', `&id=${listed.tournament}`)).tournament.draws[0]; assert.ok(Date.now() / 1000 - shown.list_at < 60, 'it counts from now on'); assert.ok(Date.now() / 1000 - shown.created < 60);
    // Nothing gets in that could not be published
    const bad = async change => { const f = structuredClone(file), t = f.tournaments[0]; change(t.draws[0], t); const { draws: [draw], ...tournament } = t; return (await lutra.post('import', { tournament, draw })).status; }; await clear();
    assert.equal(await bad(x => { x.picture = '<svg><script>1</script></svg>'; }), 422); assert.equal(await bad(x => { x.state = 'won'; }), 422); assert.equal(await bad(x => { x.log = 'x'; }), 422); assert.equal(await bad(x => { x.log = [1]; }), 200); assert.equal(await bad((x, t) => { x.id = 'X'; t.id = '1'; }), 422); assert.equal((await lutra.post('import', {})).status, 422);
  });

  test('after the database is lost, a backup brings all of it back', async () => {
    await clear(); fs.rmSync(s.folder, { recursive: true }); for (const n of [1, 2]) await lutra.post('publish', old(n)); s.php('tournaments-api.php', 'backup'); const before = all(), file = path.join(s.folder, saved().at(-1));
    for (const t of ['tournaments', 'draws', 'log', 'backups']) s.sql(`DROP TABLE pp_${t}`); assert.deepEqual(await backups(), []); s.sql('SELECT 1'); await s.runSetup(); assert.match(s.php('tournaments-api.php', 'backup'), /gone or have less in them: 2\./, 'the files in the folder are found again');
    assert.match(s.php('tournaments-api.php', 'restore', file), /^Draws put back: 2\. Brought up to date: 0\. On the list already: 0\.\n$/); const now = all(); assert.deepEqual(now[0], before[0]); assert.deepEqual(now[1], before[1]); assert.match(s.php('tournaments-api.php', 'restore', file), /On the list already: 2/); assert.throws(() => s.php('tournaments-api.php', 'restore', '/nothing.json'), e => /cannot be read/.test(e.stdout)); await clear();
  });

  test('disconnecting ends the session on the server too', async () => {
    const v = visitor(s.site); await v.connect();
    const old = new Map(v.jar);
    assert.equal((await v.post('disconnect', {})).status, 200);
    old.forEach((value, key) => v.jar.set(key, value));
    assert.equal((await v.get('me')).host, null);
    assert.equal((await lutra.get('me')).host.name, 'Lutra', 'other devices stay connected');
  });

  test('a draw of every format, and every kind of challenge, can be published from the page and read back the same', async () => {
    await clear();
    const H = require('../helpers'), lines = (n, k) => Array.from({ length: n }, (_, i) => k ? `Team ${i + 1}: ${Array.from({ length: k }, (_, j) => `T${i + 1}${'ab'[j]}`).join(', ')}` : `P${i + 1} "&' é`).join('\n');
    const list = (what, body, token) => body === undefined ? lutra.get(what) : lutra.post(what, body), ids = new Set();
    const publish = async (c, name) => {
      c.$('btn-publish').click(); await H.waitFor(() => !/…$/.test(c.$('btn-publish').textContent)); assert.match(c.$('publish-status').textContent, /up to date/, `${name}: ${c.$('publish-status').textContent}`);
      const d = c.window.eval('publishEntry()'); ids.add(d.pub.id); return d;
    };
    const read = async d => (await visitor(s.site).get('tournament', `&id=${d.pub.t}`)).tournament.draws.find(x => x.id === d.pub.id);
    const play = c => { for (let i = 0; i < 200; i++) { const m = [...(c.window.eval('playState()')?.matches || [])].find(m => m.known !== false && !m.result && !m.off); if (!m) return; c.window.eval('setResult')(m.key, { win: 0, go: null, a: 2, b: 0, t: 0, how: '', at: 0, note: '' }); } };
    for (const [format, n, k] of [['bracket', 5], ['double', 5], ['bo3', 5], ['gauntlet', 4], ['rr', 4], ['swiss', 4], ['order', 4], ['teams', 3, 2], ['teamdouble', 3, 2], ['teambo3', 4, 2], ['teamgauntlet', 3, 2], ['teamrr', 3, 2], ['teamdiv', 4, 2], ['teamswiss', 4, 2]]) {
      const c = await H.boot({ list }); await H.waitFor(() => c.window.eval('listServer?.host')); await H.hostDraw(c, { format, players: lines(n, k) });
      let d = await publish(c, format), got = await read(d); assert.equal(got.state, format === 'order' ? 'finished' : 'drawn', format); assert.equal(got.players, n); assert.equal(got.teams, !!k); assert.ok(got.about && got.verify, format); assert.equal(got.picture, format !== 'order', format);
      if (format === 'order') continue;
      c.$('tab-play').click(); play(c); d = await publish(c, format); got = await read(d); assert.equal(got.state, /swiss/.test(format) ? 'playing' : 'finished', `${format}: ${got.status}`); assert.ok(got.posts.results, format);
      if (!/swiss/.test(format)) assert.ok(got.winner, format);
      if (got.picture) assert.match(await (await visitor(s.site).visit(`${s.site}/tournaments-api.php?do=picture&id=${d.pub.id}`)).text(), /^<svg /);
      const back = (await lutra.get('mine')).draws.find(x => x.id === d.pub.id), { pub, ...own } = JSON.parse(JSON.stringify(d)); assert.deepEqual(JSON.parse(back.draw), own, format);
    }
    for (const kind of ['possession', 'points', 'king', 'stay', 'gym']) {
      const c = await H.boot({ list }), fire = (id, type) => c.$(id).dispatchEvent(new c.window.Event(type, { bubbles: true, cancelable: true })); await H.waitFor(() => c.window.eval('listServer?.host'));
      c.$('tab-challenge').click(); c.$('ch-type').value = kind; fire('ch-type', 'input'); c.$('ch-players').value = 'Ash\nMisty\nGary'; fire('ch-players', 'input'); if (kind === 'gym') { c.$('ch-leaders').value = 'Brock: Rock'; fire('ch-leaders', 'input'); } fire('ch-setup', 'submit');
      const got = await read(await publish(c, kind)); assert.equal(got.state, 'listed'); assert.equal(got.players, 3, kind); assert.ok(got.picture && got.posts.results, kind);
    }
    assert.equal(ids.size, 19); H.closeAll(); await clear();
  });

  test('changes at the same moment: nothing is left half done, and nobody gets an error', async () => {
    const busy = await start({ workers: 8 }), v = visitor(busy.site); await v.connect();
    const number = () => require('node:crypto').randomBytes(8).toString('hex'), one = (id, tournament, name) => draw({ id, tournament }, { tournament: name, policy_hash: '' }), soon = () => new Promise(r => setTimeout(r, Math.random() * 4)), got = {};
    try {
      for (let i = 0; i < 60; i++) {
        const t = number(), a = number(), name = `Cup ${i}`; await v.post('publish', one(a, t, name));
        const all = await Promise.all([soon().then(() => v.post('remove', { id: a })), soon().then(() => v.post('publish', one(number(), i % 2 ? number() : t, name))), ...Array.from({ length: 3 }, (_, k) => v.post('publish', one(number(), number(), `New ${i}-${k}`)))]);
        for (const r of all) got[r.status] = (got[r.status] || 0) + 1;
      }
      assert.deepEqual(got, { 200: 300 });
      assert.equal(busy.rows('SELECT d.id FROM pp_draws d LEFT JOIN pp_tournaments t ON t.id = d.tournament WHERE t.id IS NULL').length, 0, 'draws without a tournament');
      assert.equal(busy.rows('SELECT t.id FROM pp_tournaments t LEFT JOIN pp_draws d ON d.tournament = t.id WHERE d.id IS NULL').length, 0, 'tournaments without a draw');
      const d = one(number(), number(), 'Twice'), twice = (await Promise.all([1, 2, 3].map(() => v.post('publish', d)))).map(r => r.status).sort(); assert.deepEqual(twice, [200, 409, 409]);
      assert.equal(busy.errors(), '');
    } finally { busy.stop(); }
  });

  test('the server ran without any warnings of its own', () => {
    assert.doesNotMatch(s.errors(), /PHP (Warning|Notice|Deprecated|Fatal)/);
  });
});
