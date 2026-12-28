'use strict';
// Version 2 brackets place players by a hash of their own. Version 1 used the hash that also decided who got in, which put players who got in
// by a low hash ahead of early signups. Draws and posts made under version 1 must keep working exactly as they did.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex'), SEED, TS } = H;
const OLD = require('./version1-posts.json');   // made by the page as it was before version 2
after(H.closeAll);
afterEach(() => H.closeOld(4));

const names = n => Array.from({ length: n }, (_, i) => `P${i + 1}`);

describe('version 2 brackets', () => {
  test('GOLDEN: fixed draws never change (if this fails, published brackets stop verifying)', async () => {
    const P = page(await boot());
    const draw = (s, u, o) => P.plain('computeDeterministicPairings', SEED, s, u, { version: 2, ...o });
    const a = await draw(['S1', 'S2'], 'ABCDEFGHIJKLMNOPQR'.split(''), { byeCap: '0.25', fcfs: 0.625 });
    assert.deepEqual([a.matches, a.substitutes], GOLDEN.padded);
    assert.deepEqual((await draw([], 'ABCDE'.split(''), { pad: false })).matches, GOLDEN.unpadded);
  });

  test('how a player got in does not change their chance of meeting a seed', async () => {
    const P = page(await boot()), seeds = Array.from({ length: 8 }, (_, i) => `S${i + 1}`);
    const chance = async version => {
      const got = { early: 0, hash: 0 }, met = { early: 0, hash: 0 };
      for (let i = 0; i < 1500; i++) {
        const d = await P.plain('computeDeterministicPairings', sha('v' + i), seeds, names(32), { version, byeCap: '0.25', fcfs: 0.625 });
        const how = Object.fromEntries(d.proof.map(p => [p.name, /First-Come/.test(p.status) ? 'early' : 'hash']));
        d.admittedUnseeded.forEach(n => got[how[n]]++);
        d.pairs.forEach(([a, b]) => { if (seeds.includes(a) !== seeds.includes(b)) met[how[seeds.includes(a) ? b : a]]++; });
      }
      return [met.early / got.early, met.hash / got.hash];
    };
    for (const c of await chance(2)) assert.ok(Math.abs(c - 1 / 3) < 0.02, `should be 33%: ${c}`);
    const [early, hash] = await chance(1);
    assert.ok(early - hash > 0.3, 'version 1 had the problem this fixes, so the test can see it');
  });

  test('new draws are version 2, verify, and show both hashes in the proof table', async () => {
    const h = await boot();
    const d = await H.hostDraw(h, { seeded: 'Alice', players: names(20).join('\n'), cap: '0', fcfs: 0.625 });
    assert.match(d.listPost, /Version:\*\* 2/);
    assert.match(d.resultsPost, /Version:\*\* 2/);
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]))).banner, /VERIFIED/);
    const row = [...h.$('proof-table-body').children].map(r => r.textContent).find(t => t.includes(`bracket|${SEED}|`));
    assert.match(row, /Placed in slot 2$/);
    const link = await boot({ hash: d.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] });
    await H.waitFor(() => H.resultVisible(link));
    assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH — Now Check The List Post/);
  });

  test('checking under the wrong version, or posts of different versions, is never a green pass', async () => {
    const d = await H.hostDraw(await boot(), { players: names(9).join('\n') });
    const wrong = await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost], v => { v.$('ver-version').value = '1'; }));
    assert.match(wrong.banner, /MISMATCH/);
    const mixed = await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost.replace(/(Version:\*\*) 2/, '$1 1')]));
    assert.match(mixed.banner, /Posts Disagree/);
    assert.match(mixed.banner, /different version/);
  });
});

describe('version 1 keeps working', () => {
  for (const old of OLD) test(`posts from the old page verify: ${old.name}`, async () => {
    const v = await H.verifierFrom([old.listPost, old.resultsPost]);
    assert.equal(v.$('ver-version').value, '1');
    assert.match((await H.runVerify(v)).banner, /VERIFIED — Exact Match/);
    const link = await boot({ hash: old.resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] });
    await H.waitFor(() => H.resultVisible(link));
    assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH — Now Check The List Post/, 'its link too');
  });

  test('a draw committed before version 2 is still drawn as its list post says, and the next one is version 2', async () => {
    const P = page(await boot()), old = OLD[1], players = names(21).map((_, i) => `P${i}`);
    const opts = { pad: true, byeCap: '0', fcfs: 0.625, event: {} };
    // What the old page saved when the list post was copied: no version, no format, not drawn yet
    const entry = { id: await P.call('drawPolicyHash', [], players, opts, TS), ts: TS, seeded: '', players: players.join('\n'), pad: true, byeCap: '0', fcfs: 0.625, seed: '', event: {}, created: 1, updated: 1 };
    assert.ok(old.listPost.includes(entry.id), 'the fingerprint in the old list post');
    const c = await boot({ storage: { 'pp-history': JSON.stringify([entry]) } });
    c.$('btn-history').click();
    c.document.querySelector(`[data-id="${entry.id}"] [data-action="open"]`).click();
    await H.waitFor(() => c.$('policy-fingerprint').textContent === entry.id, { message: 'the committed fingerprint' });
    await H.fetchDrand(c);
    await H.generate(c);
    assert.equal(c.$('plain-text-output').value, old.plain);
    assert.equal(await H.copyThrough(c, 'btn-copy-results'), old.resultsPost);
    c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click();
    await H.waitFor(() => c.$('policy-fingerprint').textContent !== entry.id);
    assert.match(await H.copyThrough(c, 'btn-copy-listpost'), /Version:\*\* 2/);
  });
});

const GOLDEN = {
  padded: [['[1] S1 vs H [16]', '[8] C vs F [9]', '[4] R vs K [13]', '[5] J vs I [12]', '[2] S2 vs B [15]', '[7] E vs Q [10]', '[3] A vs N [14]', '[6] G vs D [11]'],
    ['P', 'L', 'O', 'M']],
  unpadded: ['[1] A vs ~BYE 1 [6]', '[2] E vs B [5]', '[3] C vs D [4]']
};
