'use strict';
// Attacks on the Verify tab: honest draws with the nastiest names must verify, and altered ones must never get the green result.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

// Pieces of text that this page writes itself, or that mean something in Markdown, BBCode or HTML
const BITS = ['vs', 'vs.', '[1]', '[12]', '(a)', '@', '~BYE', 'match 1: ', 'Group A: ', 'Group B, round 2', 'Round 2', 'Group A (continued)', 'Sits out: ', '- ', '1. ', '2) ', '> ', '# ', '-# ', '**', '*', '`', '_', '\\', '[B]', '[/B]',
  '[/QUOTE]', '[*]', 'Fingerprint', 'Version: 2', 'Kept apart in round one: ABAB (the group of each player, in list order)', 'Withdrawals', 'Ranked by set points', 'Round: 1', 'Groups: 9', 'Unseeded players', 'Seeded players', 'Substitutes (priority order):', '~~', '(used)', '— Admitted (SHA-256)', 'Final player list',
  'Pairings', '|', ', ', '<b>', '&amp;', '日本', 'é', '🎮', 'Ann', 'x', 'Check it:', 'https://a.b/c_d', 'Pairings, part 1 of 2', 'drand quicknet round #1:', '\u200B', 'Unix timestamp 1700000000'];

describe('honest and altered draws with hostile names', () => {
  test('60 random draws: every honest one verifies, no altered one does', async () => {
    const rnd = H.mulberry32(20261228), pick = a => a[Math.floor(rnd() * a.length)];
    const name = () => { let s = ''; for (let k = 1 + Math.floor(rnd() * 3); k--;) s += pick(BITS) + pick(['', ' ', '', 'x']); return s.trim() || 'z'; };
    let honest = 0, altered = 0, apart = 0;
    for (let i = 0; i < 60; i++) {
      H.closeOld(3);
      const h = await boot(), n = 4 + Math.floor(rnd() * 12), all = Array.from({ length: n }, name), seeds = Math.floor(rnd() * 3);
      const setup = { ...(rnd() < 0.5 ? { format: 'rr', groups: n >= 6 ? pick([1, 2, 3]) : 1, groupMax: pick([3, 4, 20]) } : { pad: rnd() < 0.8, cap: pick(['half-minus-one', '0']) }),
        fcfs: pick([1, 0.625, 0]), fmt: pick(['md', 'bb']), seeded: all.slice(0, seeds).join('\n'), players: all.slice(seeds).join('\n') };
      // Some brackets keep players apart by group
      if (setup.format !== 'rr' && rnd() < 0.5) { const tidy = all.map(x => H.page(h).call('parsePlayers', x)[0] || ''), letters = all.map(() => 'ABCDEFGH-'[Math.floor(rnd() * 9)]).join(''); h.window.eval(`groupOf = groupsFrom(${JSON.stringify(tidy)}, ${JSON.stringify(letters)})`); apart++; }
      H.fillGenerate(h, setup);
      const P = H.page(h), list = id => P.call('parsePlayers', h.$(id).value);
      if (P.call('inputError', 'gen', true) || P.call('findDuplicateNames', list('gen-seeded'), list('gen-players'), true).length) continue;   // refused before anything is posted
      const d = await H.hostDraw(h, setup), v = await H.verifierFrom([d.listPost, d.resultsPost]), r = await H.runVerify(v);
      assert.match(r.banner, /VERIFIED — Exact Match/, `${r.banner}${r.toast} ${JSON.stringify(setup)}`);
      honest++;
      const lines = v.$('ver-claimed').value.split('\n'), a = Math.floor(rnd() * lines.length), b = Math.floor(rnd() * lines.length);
      const was = lines.join('\n'), how = pick(['swap', 'drop', 'repeat', 'time']);
      if (how === 'swap') [lines[a], lines[b]] = [lines[b], lines[a]];
      else if (how === 'drop') lines.splice(a, 1);
      else if (how === 'repeat') lines.splice(a, 0, lines[b]);
      else v.$('ver-timestamp').value = String(Number(H.TS) + 1);
      if (lines.join('\n') === was && how !== 'time') continue;
      v.$('ver-claimed').value = lines.join('\n');
      assert.doesNotMatch((await H.runVerify(v)).banner, /VERIFIED/, `${how} ${JSON.stringify(setup)}`);
      altered++;
    }
    assert.ok(honest > 40 && altered > 30, `${honest} honest, ${altered} altered`);
  });

  test('a player cannot make a draw look disputed with a name like "Unix timestamp 1700000000"', async () => {
    for (const fmt of ['md', 'bb']) {
      const d = await H.hostDraw(await boot(), { players: 'Ann\nUnix timestamp 1700000000\nCy\nDee', fmt });
      const v = await H.verifierFrom([d.listPost, d.resultsPost]);
      assert.equal(v.$('ver-timestamp').value, H.TS);
      assert.match((await H.runVerify(v)).banner, /VERIFIED/);
    }
  });

  test('"match 1: x" can be a name, and hosts can still number their lines', async () => {
    for (const extra of [{ format: 'rr' }, {}]) {
      const h = await boot(), d = await H.hostDraw(h, { players: 'match 1: x\nBob\nCy\nDee', ...extra });
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]))).banner, /VERIFIED/);
      h.$('opt-tags').checked = false; h.$('opt-tags').dispatchEvent(new h.window.Event('change'));   // no "[1]" in front of the name
      if (!extra.format) await H.waitFor(() => !/\[1\]/.test(h.$('plain-text-output').value));
      const bare = await H.copyThrough(h, 'btn-copy-results');
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, bare]))).banner, /VERIFIED/, 'without seed numbers');
      let n = 0;
      const numbered = await H.verifierFrom([d.listPost, bare], v => { v.$('ver-claimed').value = v.$('ver-claimed').value.replace(/^(?=.* vs )/gm, () => `Match ${++n}: `); });
      assert.match((await H.runVerify(numbered)).banner, /VERIFIED/, 'numbered');
    }
  });

  test('a player named like the substitutes heading does not start the substitute list', async () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const d = await H.hostDraw(await boot(), { format: 'rr', groupMax: 4, players: ['1.', 'Substitutes (priority order): x', `2. ${seed}`, seed, 'Late', 'Later'].join('\n') });
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]))).banner, /VERIFIED/, seed);
    }
  });

  test('a number is never taken off when that would turn one player into another', async () => {
    let tried = 0;
    for (const format of ['rr', 'bracket']) for (let k = 0; k < 10; k++) {
      H.closeOld(4);
      const h = await boot(), extra = Array.from({ length: k }, (_, i) => `E${i}`), setup = { format, players: ['x', 'match 1: x', 'Bob', 'Cy', ...extra].join('\n') };
      H.fillGenerate(h, setup);
      h.$('opt-tags').checked = false; h.$('opt-tags').dispatchEvent(new h.window.Event('change'));
      const d = await H.hostDraw(h, setup), v = await H.verifierFrom([d.listPost, d.resultsPost]);
      const text = v.$('ver-claimed').value, line = text.split('\n').find(l => /^x vs /.test(l));
      assert.match((await H.runVerify(v)).banner, /VERIFIED/);
      assert.equal(v.$('verify-claimed-out').textContent.split('\n\nSubstitutes')[0], text.split('\n').filter(Boolean).join('\n'), 'shown as it was posted');
      if (!line) continue;
      v.$('ver-claimed').value = text.replace(line, 'match 1: ' + line);
      assert.doesNotMatch((await H.runVerify(v)).banner, /VERIFIED/, line);
      tried++;
    }
    assert.ok(tried >= 4, `only ${tried} draws had such a line`);
  });

  test('a post with a version that does not exist is refused', async () => {
    const d = await H.hostDraw(await boot(), { players: 'Ann\nBob\nCy' });
    const v = await H.verifierFrom([d.listPost.replace(/(Version:\*\*) 2/, '$1 0')]);
    assert.match(H.toastText(v), /version 0, which does not exist/);
    assert.equal(v.$('ver-players').value, '');
  });

  test('a verify link stays amber until both fingerprints have been checked against the list post', async () => {
    const d = await H.hostDraw(await boot(), { players: 'Ann\nBob\nCy' });
    const v = await boot({ hash: d.resultsPost.match(/#v=[\w-]+/)[0] });
    await H.waitFor(() => H.resultVisible(v));
    v.$('ver-listhash').dispatchEvent(new v.window.Event('input', { bubbles: true }));
    assert.match((await H.runVerify(v)).banner, /Now Check The List Post/, 'one of the two is not enough');
  });
});
