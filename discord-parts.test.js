'use strict';
// Long posts are split into Discord messages. Every part must fit, and pasting the parts back must verify like the whole post.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const names = (n, p = 'Player ') => Array.from({ length: n }, (_, i) => p + (i + 1));
const change = (c, el) => el.dispatchEvent(new c.window.Event('change'));
const nitro = (c, on) => { const box = c.document.querySelector('.nitro-check'); box.checked = on; change(c, box); };
const partButtons = (c, box) => [...c.$(box).querySelectorAll('[data-part]')];
async function copyParts(c, box) {
  const out = [];
  for (let i = 0; i < partButtons(c, box).length; i++) {
    const before = c.copied.length;
    partButtons(c, box)[i].click();
    await H.waitFor(() => c.copied.length > before, { message: `part ${i + 1}` });
    out.push(c.copied.at(-1));
  }
  return out;
}
// Drawn the way a host would, but with every long post copied in parts
async function drawInParts(setup, hasNitro = false) {
  const c = await boot();
  H.fillGenerate(c, setup);
  nitro(c, hasNitro);
  await H.fetchDrand(c);
  await H.waitFor(() => /Final player list/.test(c.$('list-preview').textContent));
  const list = partButtons(c, 'list-parts').length ? await copyParts(c, 'list-parts') : [await H.copyThrough(c, 'btn-copy-listpost')];
  await H.generate(c);
  const results = partButtons(c, 'res-parts').length ? await copyParts(c, 'res-parts') : [await H.copyThrough(c, 'btn-copy-results')];
  return { c, list, results };
}

const SETUPS = {
  '16 groups of 4': { format: 'rr', groups: 16, players: names(64).join('\n') },
  'one group of 20, longer than a message': { format: 'rr', players: names(20, 'Somebody With A Long Name ').join('\n') },
  'seeds, uneven groups and many substitutes': { format: 'rr', groups: 3, groupMax: 5, fcfs: 0.625, seeded: names(5, 'Seed ').join('\n'), players: names(150).join('\n') },
  'a bracket with 150 players': { players: names(150).join('\n'), cap: '0', fcfs: 0.625 },
  '200 seeded players': { seeded: names(200, 'Seed ').join('\n'), players: 'Zed' },
  'awkward names': { players: ['Team vs. Me', '-# small', '-# Pairings, part 1 of 9', '# hash', '> quote', 'Player list, part 2 of 2', '**bold**', '1. one', 'Unseeded players', ...names(60, 'x_y ')].join('\n') }
};

describe('posts split for Discord', () => {
  for (const [label, setup] of Object.entries(SETUPS)) for (const withNitro of [false, true]) {
    test(`${label}${withNitro ? ', with Nitro' : ''}: every part fits, and together they verify`, async () => {
      const { list, results } = await drawInParts(setup, withNitro), all = [...list, ...results];
      assert.ok(results.length > 1 || withNitro);
      all.forEach((p, i) => assert.ok(p.length <= (withNitro ? 4000 : 2000), `part ${i + 1} has ${p.length} characters`));
      if (results.length > 1) results.forEach((p, i) => assert.ok(p.endsWith(`\n\n-# Pairings, part ${i + 1} of ${results.length}`)));
      const r = await H.runVerify(await H.verifierFrom(all));
      assert.match(r.banner, /VERIFIED — Exact Match/, r.banner + r.toast);
    });
  }

  test('copied out of Discord, with the author and time between the messages, they still verify', async () => {
    const { list, results } = await drawInParts({ ...SETUPS['seeds, uneven groups and many substitutes'] });
    const pasted = [...list, ...results].map(p => `Lutra — Today at 21:41\n${p}`).join('\n');
    const r = await H.runVerify(await H.verifierFrom([pasted]));
    assert.match(r.banner, /VERIFIED/, r.banner + r.toast);
    // As shown on the screen: no markup at all
    const shown = pasted.split('\n').map(l => l.replace(/^(?:> |## |-# )/, '').replace(/^(?:- |\d+\. (?=Seed ))/, '').replace(/\*\*|`/g, '').replace(/\\([\W_])/g, '$1').replace(/ {2}$/, '')).join('\n');
    assert.match((await H.runVerify(await H.verifierFrom([shown]))).banner, /VERIFIED/, 'without markup');
  });

  test('the admission audit is only posted when somebody missed out', async () => {
    const full = await H.hostDraw(await boot(), { players: names(16).join('\n') });
    assert.doesNotMatch(full.resultsPost, /admission audit|— Admitted/);
    assert.match((await H.runVerify(await H.verifierFrom([full.listPost, full.resultsPost]))).banner, /VERIFIED/);
    const short = await H.hostDraw(await boot(), { players: names(17).join('\n'), cap: '0', fcfs: 0.625 });
    assert.match(short.resultsPost, /## Unseeded admission audit[\s\S]*— Admitted \(SHA-256\)[\s\S]*— Substitute/);
    assert.ok((await drawInParts(SETUPS['16 groups of 4'])).results.length <= 4, '16 groups of 4 fit in four messages');
  });

  test('a group is never divided when it fits in a message', async () => {
    const { results } = await drawInParts(SETUPS['16 groups of 4']);
    for (const letter of 'ABCDEFGHIJKLMNOP') assert.equal(results.filter(p => p.includes(`**Group ${letter}`)).length, 1, `group ${letter}`);
  });

  test('a longer group is divided between two rounds, and headings stay with what they head', async () => {
    const { list, results } = await drawInParts(SETUPS['one group of 20, longer than a message']);
    const holding = results.filter(p => /\*\*Group A/.test(p));
    assert.ok(holding.length > 1);
    holding.slice(1).forEach(p => assert.match(p, /^> \*\*Group A \(continued\)\*\* *\n> \*\*Round \d+\*\*/));
    for (const p of [...list, ...results]) {
      const lines = p.split('\n').filter(Boolean);
      assert.doesNotMatch(lines.at(-2), /^## |Round \d+\*\*|\(continued\)|players(?: \(.*\))?\*\*$/, 'a heading left alone at the end of a part');
    }
  });

  test('a list that runs over repeats its title and carries on its numbers', async () => {
    const { list } = await drawInParts(SETUPS['200 seeded players']);
    assert.match(list[1], /^\*\*Seeded players \(in seed order\) \(continued\)\*\*\n\n(\d+)\. Seed \1$/m);
  });

  test('a missing part is pointed out', async () => {
    const { list, results } = await drawInParts(SETUPS['16 groups of 4']);
    const v = await H.verifierFrom([...list, ...results.filter((_, i) => i !== 1 && i !== 2)]);
    assert.match(H.toastText(v), /Missing: parts 2 and 3 of the pairings post\. Paste all the parts together/);
    assert.doesNotMatch((await H.runVerify(v)).banner, /VERIFIED/);
    assert.doesNotMatch(H.toastText(await H.verifierFrom([...list, ...results])), /Missing/);
  });
});

describe('the part buttons', () => {
  test('appear only for a long Markdown post, follow the Nitro box, and are remembered', async () => {
    const c = await boot(), hidden = id => c.$(id).classList.contains('hidden');
    H.fillGenerate(c, { players: names(9).join('\n') });
    await H.waitFor(() => /Final player list/.test(c.$('list-preview').textContent));
    assert.ok(hidden('list-parts'), 'a short list needs no parts');
    H.fillGenerate(c, { players: names(20).join('\n') });
    await H.fetchDrand(c); await H.generate(c);
    assert.equal(hidden('res-parts'), false);
    assert.ok(partButtons(c, 'res-parts').length > 1);
    nitro(c, true);
    assert.equal(partButtons(c, 'res-parts').length, 0);
    assert.match(c.$('res-parts').textContent, /fits in one Discord message with Nitro/);
    assert.ok([...c.document.querySelectorAll('.nitro-check')].every(b => b.checked), 'both boxes agree');
    assert.equal(c.window.localStorage.getItem('pp-nitro'), '1');
    c.document.querySelectorAll('.fmt-select')[0].value = 'bb'; change(c, c.document.querySelectorAll('.fmt-select')[0]);
    assert.ok(hidden('res-parts'), 'forums have no such limit');
    const again = await boot({ storage: { 'pp-nitro': '1' } });
    assert.ok(again.document.querySelector('.nitro-check').checked);
  });

  test('show which parts were copied, and copying a list part locks and saves the draw', async () => {
    const c = await boot();
    H.fillGenerate(c, { players: names(150).join('\n') });
    await H.waitFor(() => partButtons(c, 'list-parts').length > 1);
    partButtons(c, 'list-parts')[0].click();
    await H.waitFor(() => /✓ Part 1 copied/.test(c.$('list-parts').textContent));
    assert.match(partButtons(c, 'list-parts')[1].textContent, /^Copy part 2$/);
    assert.ok(c.$('gen-players').disabled);
    assert.equal(JSON.parse(c.window.localStorage.getItem('pp-history')).length, 1);
  });

  test('a failed copy neither ticks the part nor locks the form', async () => {
    const c = await boot({ clipboardFails: true });
    H.fillGenerate(c, { players: names(150).join('\n') });
    await H.waitFor(() => partButtons(c, 'list-parts').length > 1);
    partButtons(c, 'list-parts')[0].click();
    await H.waitFor(() => /Failed to copy/.test(H.toastText(c)));
    assert.equal(c.$('gen-players').disabled, false);
    assert.doesNotMatch(c.$('list-parts').textContent, /✓/);
  });

  test('the converter turns a part into a forum post without the Discord-only marks', async () => {
    const { c, results } = await drawInParts(SETUPS['16 groups of 4']);
    const r = H.page(c).call('convertPost', results[1], ['Player 1', 'part'], ['One', 'X']);
    assert.match(r.text, new RegExp(`\nPairings, part 2 of ${results.length}(\n|$)`));
    assert.doesNotMatch(r.text, /-#/);
  });
});
