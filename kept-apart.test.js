'use strict';
// Version 2 brackets after a group stage can keep players from the same group apart in round one.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32, SEED } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
// A host whose players come from groups: letters for the seeds first, then the signups
async function host(letters, seeds = 0, setup = {}) {
  const c = await boot(), all = setup.names || names(letters.length);
  c.window.eval(`groupOf = groupsFrom(${JSON.stringify(all)}, ${JSON.stringify(letters)})`);
  return { c, all, d: await H.hostDraw(c, { ...setup, seeded: all.slice(0, seeds).join('\n'), players: all.slice(seeds).join('\n') }) };
}

describe('groups kept apart in round one', () => {
  test('GOLDEN: a fixed draw never changes (if this fails, published brackets stop verifying)', async () => {
    const P = page(await boot()), opts = { version: 2, apart: 'ABCDABCDABCD', fcfs: 1 };
    const d = await P.plain('computeDeterministicPairings', SEED, ['P1', 'P2', 'P3', 'P4'], names(12).slice(4), opts);
    assert.deepEqual(d.pairs.map(p => p.slice(0, 2).join(' v ')), GOLDEN.pairs);
    assert.equal(await P.call('drawPolicyHash', ['P1', 'P2', 'P3', 'P4'], names(12).slice(4), opts, H.TS), GOLDEN.policy);
  });

  test('nobody meets a player from their own group in round one, and every such bracket is equally likely', async () => {
    const P = page(await boot()), order = [1, 8, 4, 5, 2, 7, 3, 6], letters = ['A', 'B', 'A', 'B', 'A', 'B'], seen = new Map(), runs = 7200;
    for (let i = 0; i < runs; i++) { const k = plain(await P.call('placeApart', sha('u' + i), ['A', 'B'], letters.map((letter, n) => ({ name: 'p' + n, letter })), order)).map(x => x.name).join(); seen.set(k, (seen.get(k) || 0) + 1); }
    const ways = Number(P.call('apartWays', ['A', 'B'], letters, order));
    assert.equal(ways, 144);
    assert.equal(seen.size, ways, 'all of them come up');
    const chi = [...seen.values()].reduce((s, n) => s + (n - runs / ways) ** 2 / (runs / ways), 0);
    assert.ok(chi < 143 + 5 * Math.sqrt(2 * 143), `too uneven: ${chi}`);
  });

  test('the number of such brackets is counted exactly (compared with trying every one)', async () => {
    const P = page(await boot()), rnd = mulberry32(33), all = a => a.length < 2 ? [a] : a.flatMap((x, i) => all([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
    for (let t = 0; t < 60; t++) {
      const n = 2 + Math.floor(rnd() * 6), S = Math.floor(rnd() * Math.min(n, 4)), L = Array.from({ length: n }, () => 'ABC-'[Math.floor(rnd() * 4)]);
      let B = 2; while (B < n) B *= 2;
      const order = plain(P.call('generateBracketOrder', B));
      const count = all([...Array(n - S).keys()].map(i => i + S)).filter(p => { const s = [...Array(S).keys(), ...p]; return !order.some((a, i) => i % 2 === 0 && a <= n && order[i + 1] <= n && L[s[a - 1]] !== '-' && L[s[a - 1]] === L[s[order[i + 1] - 1]]); }).length;
      assert.equal(Number(P.call('countApart', L.slice(0, S), L.slice(S), order)), count, `${L.join('')} ${S}`);
    }
  });

  test('if they cannot be kept apart, everyone still gets a place', async () => {
    const P = page(await boot()), d = await P.plain('computeDeterministicPairings', SEED, [], names(4), { version: 2, apart: 'AAAB', fcfs: 1 });
    assert.deepEqual(d.pairs.flatMap(p => p.slice(0, 2)).sort(), names(4));
    await assert.rejects(P.call('computeDeterministicPairings', SEED, [], names(4), { version: 2, apart: 'AB', fcfs: 1 }), /one group letter for every player/);
  });

  test('the host is told before posting when the rule cannot be kept', async () => {
    const c = await boot();
    c.window.eval(`groupOf = groupsFrom(['P1','P2','P3','P4'], 'AAAB')`);
    H.fillGenerate(c, { players: names(4).join('\n') });
    assert.match(page(c).call('inputError', 'gen', true), /cannot be kept apart/);
    c.window.eval(`groupOf = groupsFrom(['P1','P2','P3','P4','P5'], 'ABABC')`);
    H.fillGenerate(c, { players: names(5).join('\n'), cap: '0' });
    assert.match(page(c).call('inputError', 'gen', true), /not everyone from the groups gets in/);
  });

  for (const fmt of ['md', 'bb']) test(`posts say so and verify, also by link (${fmt})`, async () => {
    const { c, all, d } = await host('ABCDBADC-', 4, { fmt });
    assert.match(d.listPost, /Version:(?:\*\*|\[\/B\]) 2/);
    assert.match(d.listPost, /Kept apart in round one:(?:\*\*|\[\/B\]) ABCD BADC- \(the group of each player, in list order\)/);
    assert.match(d.resultsPost, /Kept apart in round one:/);
    const v = await H.verifierFrom([d.listPost, d.resultsPost]), r = await H.runVerify(v);
    assert.match(r.banner, /VERIFIED/, r.banner + r.toast);
    assert.equal(v.$('ver-apart-field').classList.contains('hidden'), false);
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] });
    await H.waitFor(() => H.resultVisible(link));
    assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/);
    c.$('btn-send-to-verify').click();
    assert.match((await H.runVerify(c)).banner, /VERIFIED/);
    assert.match(c.$('proof-table-body').textContent, /kept apart\|[0-9a-f]{64}\|slots\|0/);
    assert.equal(all.length, 9);
  });

  test('other letters, another version or a missing line never give a green pass', async () => {
    const { d } = await host('ABCDBADC', 4);
    const changed = d.listPost.replace('ABCD BADC', 'ABCD BACD'), check = async (posts, change) => (await H.runVerify(await H.verifierFrom(posts, change))).banner;
    assert.doesNotMatch(await check([changed, d.resultsPost]), /VERIFIED/);
    assert.match(await check([d.listPost, d.resultsPost.replace('ABCD BADC', 'ABCD BACD')]), /Posts Disagree|different list of kept-apart groups/);
    assert.doesNotMatch(await check([d.listPost, d.resultsPost], v => { v.$('ver-version').value = '1'; }), /VERIFIED/);
    const v = await H.verifierFrom([d.listPost.replace(/.*Kept apart in round one.*\n/, '')]);
    assert.match(v.$('toast').textContent, /Could not read the list of kept-apart groups/);
  });

  test('a host who posts one set of groups and draws with another is caught, however the posts are combined', async () => {
    const a = await host('ABCDBADC', 4), b = await host('ABCDDCBA', 4), hashes = a.d.listPost.match(/\b[0-9a-f]{64}\b/g);
    // Both posts
    assert.match((await H.runVerify(await H.verifierFrom([a.d.listPost, b.d.resultsPost]))).banner, /MISMATCH/);
    // Only the second draw's posts, with the fingerprints of the first list post typed in: the pairings reproduce, the settings were not what was promised
    const v = await H.verifierFrom([b.d.listPost, b.d.resultsPost], x => { x.$('ver-listhash').value = hashes[0]; x.$('ver-policyhash').value = hashes[1]; }), r = await H.runVerify(v);
    assert.match(r.banner, /PAIRINGS MATCH — .*Do(?:es)? Not Match/);
    assert.match(r.banner, /groups kept apart/);
    assert.doesNotMatch(r.banner, /VERIFIED/);
  });

  test('the letters are only spaced once the number of seeds is known, and read the same in any order', async () => {
    const { d } = await host('ABCDDCBA', 4), only = await H.verifierFrom([d.resultsPost]);
    assert.equal(only.$('ver-apart').value, 'ABCDDCBA');
    const settings = d.listPost.split('\n').filter(l => /Version|Kept apart/.test(l)).join('\n');
    for (const posts of [[d.resultsPost, d.listPost], [d.listPost, d.resultsPost], [settings, d.listPost, d.resultsPost]]) {
      const v = await H.verifierFrom(posts);
      assert.equal(v.$('ver-apart').value, 'ABCD DCBA');
      assert.match((await H.runVerify(v)).banner, /VERIFIED/);
    }
  });

  test('it opens again from History, survives an export, and damaged letters are refused', async () => {
    const { c, d } = await host('ABCDBADC', 4), saved = JSON.parse(c.window.localStorage.getItem('pp-history'));
    assert.deepEqual([saved[0].version, saved[0].apart], [2, 'ABCDBADC']);
    const later = await boot({ storage: { 'pp-history': JSON.stringify(saved) } });
    later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => later.$('plain-text-output').value, { message: 'the saved draw' });
    assert.equal(later.$('plain-text-output').value, c.$('plain-text-output').value);
    assert.match(d.resultsPost, /Version/);
    const file = apart => JSON.stringify({ app: 'pokemon-perfect-pairings', draws: [{ ...saved[0], apart }] }), empty = await boot();
    assert.deepEqual(plain(await empty.window.eval('importHistory')(file('ABCDABCD'))), { added: 0, known: 0, bad: 1 });
    assert.deepEqual(plain(await empty.window.eval('importHistory')(file('ABCDBADC'))), { added: 1, known: 0, bad: 0 });
  });

  test('a draw that has nobody to keep apart is an ordinary bracket, and so is a new draw afterwards', async () => {
    const { c } = await host('ABCD', 0);
    assert.equal(c.window.eval('lastDraw.apart'), '');
    c.window.eval(`groupOf = groupsFrom(['P1','P2','P3','P4'], 'AABB')`);
    assert.equal(c.window.eval('getOptions().apart'), 'AABB');
    c.$('btn-history').click(); c.$('btn-history-new').click(); if (/again/.test(c.$('btn-history-new').textContent)) c.$('btn-history-new').click();
    await H.waitFor(() => /New draw started/.test(H.toastText(c)));
    H.fillGenerate(c, { players: names(4).join('\n') });
    assert.equal(c.window.eval('getOptions().apart'), '');
  });

  test('a post that hides or invents the groups never gives a green pass', async () => {
    const { d } = await host('ABCDBADC', 4), bare = d.listPost.replace(/.*Kept apart in round one.*\n/, '').replace(', the groups kept apart', '');
    const check = async (posts, change) => (await H.runVerify(await H.verifierFrom(posts, change))).banner;
    assert.doesNotMatch(await check([bare]), /VERIFIED/);
    for (const posts of [[bare, d.resultsPost], [d.resultsPost, bare]]) assert.match(await check(posts), /Posts Disagree|different list of kept-apart groups/);
    // Pasted one after the other it is the same
    const apart = await H.verifierFrom([bare]);
    apart.$('ver-paste').value = d.resultsPost; apart.$('btn-fill-post').click();
    assert.match((await H.runVerify(apart)).banner, /Posts Disagree|different list of kept-apart groups/);
    assert.doesNotMatch(await check([d.listPost, d.resultsPost], v => { v.$('ver-apart').value = ''; }), /VERIFIED/);
    const v = await H.verifierFrom([d.listPost, d.resultsPost], x => { x.$('ver-apart').value = 'ABC 123'; });
    v.$('btn-verify').click();
    await H.waitFor(() => /can only hold the letters A to P/.test(H.toastText(v)));
  });

  test('an ordinary version 2 bracket is drawn and committed as before', async () => {
    const P = page(await boot()), base = { version: 2, fcfs: 1 };
    for (const apart of [undefined, '']) {
      const d = await P.plain('computeDeterministicPairings', SEED, ['P1', 'P2', 'P3', 'P4'], names(12).slice(4), { ...base, apart });
      assert.deepEqual(d.pairs.map(p => p.slice(0, 2).join(' v ')), GOLDEN.ordinary);
      assert.equal(await P.call('drawPolicyHash', ['P1', 'P2', 'P3', 'P4'], names(12).slice(4), { ...base, apart }, H.TS), GOLDEN.ordinaryPolicy);
    }
  });

  test('version 3, which existed for a few hours, is refused with the reason', async () => {
    const { c, d } = await host('ABCDBADC', 4), v = await boot();
    v.$('ver-paste').value = d.listPost.replace(/(Version:\*\*) 2/, '$1 3'); v.$('btn-fill-post').click();
    assert.match(H.toastText(v), /part of version 2 now/);
    const hash = d.resultsPost.match(/#v=([A-Za-z0-9_-]+)/)[1], old = JSON.parse(Buffer.from(hash, 'base64url')), link = await boot({ hash: '#v=' + Buffer.from(JSON.stringify({ ...old, v: 3 })).toString('base64url') });
    assert.match(H.toastText(link), /part of version 2 now/);
    // A saved draw of version 3 is not opened, as its posts cannot be made again
    const saved = JSON.parse(c.window.localStorage.getItem('pp-history'))[0], id = await page(c).call('drawId', saved, 3);
    const later = await boot({ storage: { 'pp-history': JSON.stringify([{ ...saved, version: 3, id }]) } });
    later.$('btn-history').click(); later.document.querySelector('#history-list [data-action="open"]').click();
    await H.waitFor(() => /saved as version 3/.test(H.toastText(later)));
  });

  test('the possible draws count only brackets that keep them apart, and still multiply to the total', async () => {
    const P = page(await boot()), d = P.call('bracketCounts', 2, 6, { version: 2, apart: 'ABABABAB', fcfs: 1 });
    assert.equal(String(d.total), '144');
    assert.equal(d.steps.reduce((x, s) => x * s.ways, d.total / d.total), d.total);
  });
});

const GOLDEN = {
  pairs: ['P1 v ~BYE 1', 'P6 v P5', 'P4 v ~BYE 4', 'P10 v P12', 'P2 v ~BYE 2', 'P11 v P8', 'P3 v ~BYE 3', 'P7 v P9'],
  policy: 'f7c03209288bbea0dbefcc226703220f5097853a6330b146ce771777f6fa6aa6',
  // An ordinary version 2 bracket with the same players, taken from the page as it was before groups could be kept apart under version 2
  ordinary: ['P1 v ~BYE 1', 'P11 v P12', 'P4 v ~BYE 4', 'P9 v P7', 'P2 v ~BYE 2', 'P8 v P6', 'P3 v ~BYE 3', 'P5 v P10'],
  ordinaryPolicy: '331c43e49ebe058339d5946061a73d0030580ec5a892a3340ab1fa6f54ffdc71'
};
