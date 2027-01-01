'use strict';
// App tests: the real page in jsdom, driven like a host (generate + publish) and like a player (paste + verify).
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { SEED, TS, RELAYS, HTML_PATH, boot, closeAll, waitFor, plain, toastText, toastVisible, resultVisible,
  hostDraw, runVerify, verifierFrom, fillGenerate, fetchDrand, generate, copyThrough } = H;

afterEach(() => H.closeOld());
after(closeAll);

const EIGHT = 'A\nB\nC\nD\nE\nF\nG\nH';
const manyNames = (p, n) => Array.from({ length: n }, (_, i) => p + i).join('\n');
const OTHER = 'ee'.repeat(32);

// ---------------------------------------------------------------------------------------------
describe('host publishes, player verifies (full round trip)', () => {
  const cases = [
    ['8 players', { players: EIGHT }],
    ['2 seeds + odd count, 62.5% FCFS', { seeded: 'S1\nS2', players: 'A\nB\nC\nD\nE', fcfs: 0.625 }],
    ['10% bye limit, 20 players', { seeded: 'S1', players: manyNames('P', 19), cap: '0.10', fcfs: 0.625 }],
    ['0% bye limit with substitutes', { players: manyNames('N', 11), cap: '0', fcfs: 0 }],
    ['unpadded, odd count', { players: 'A\nB\nC\nD\nE', pad: false }],
    ['2 players', { players: 'A\nB' }],
    ['awkward names', { seeded: 'Sam vs Max', players: 'Bob\n@Al\nJo*e_x\n[B]oss\n1. Cy\n-dash\nZed (EU)\n[LIST]\n<b>bold</b>', fcfs: 0 }]
  ];
  for (const fmt of ['md', 'bb']) {
    for (const [label, setup] of cases) {
      test(`${fmt.toUpperCase()}: ${label}`, async () => {
        const host = await boot();
        const { listPost, resultsPost } = await hostDraw(host, { ...setup, fmt });
        const player = await verifierFrom([listPost, resultsPost]);
        assert.ok(player.$('ver-listhash').value && player.$('ver-policyhash').value, 'fingerprints were not filled in');
        const { banner } = await runVerify(player);
        assert.match(banner, /VERIFIED — Exact Match/);
      });
    }
  }

  test('the shareable #v= link checks on load, then asks for the list post before calling it verified', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: EIGHT });
    const link = resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0];
    const player = await boot({ hash: link });
    await waitFor(() => resultVisible(player), { message: 'auto-verify' });
    // The link carries the host's own numbers, so it cannot be a green pass by itself
    assert.match(player.$('verify-status-banner').textContent, /Now Check The List Post/);
    assert.doesNotMatch(player.$('verify-status-banner').textContent, /VERIFIED/);
    player.$('ver-paste').value = listPost;
    player.$('btn-fill-post').click();
    assert.match((await runVerify(player)).banner, /VERIFIED/);
  });

  test('a damaged #v= link shows an error instead of verifying', async () => {
    const player = await boot({ hash: '#v=bm90LWpzb24' });          // valid base64 for "not-json"
    await waitFor(() => toastVisible(player));
    assert.match(toastText(player), /damaged/i);
    assert.ok(!resultVisible(player));
  });

  test('a hash that is not a verify link is ignored', async () => {
    const player = await boot({ hash: '#v=!!!not-base64!!!' });
    await H.sleep(50);
    assert.ok(!toastVisible(player));
    assert.ok(!resultVisible(player));
    assert.equal(player.fetched.length, 0, 'no drand lookup was started');
    assert.ok(player.$('btn-verify') && !player.$('btn-verify').disabled, 'the page is still usable');
  });
});

// ---------------------------------------------------------------------------------------------
describe('verifier conveniences and wording variants', () => {
  test('an unpadded host post fills the verifier with padding switched off', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: 'A\nB\nC\nD\nE', pad: false });
    const player = await verifierFrom([listPost, resultsPost]);
    assert.equal(player.$('ver-pad').checked, false);
    assert.doesNotMatch(toastText(player), /Could not read/, 'unpadded posts have no bye limit or FCFS lines, so there is nothing to warn about');
    assert.match(toastText(player), /Filled in/);
    assert.match((await runVerify(player)).banner, /VERIFIED/);
  });

  test('"Test in Verify Tab" carries the draw over and it verifies', async () => {
    const host = await boot();
    await hostDraw(host, { seeded: 'S1', players: 'A\nB\nC\nD\nE', fcfs: 0.625 });
    host.$('btn-send-to-verify').click();
    assert.equal(host.$('ver-timestamp').value, TS);
    assert.equal(host.$('ver-seeded').value, 'S1');
    assert.equal(host.$('ver-players').value, 'A\nB\nC\nD\nE');
    assert.ok(host.$('ver-claimed').value.includes(' vs '));
    assert.match((await runVerify(host)).banner, /VERIFIED/);
  });

  test('Clear Fields resets everything, including the bye limit, FCFS and the policy rows hidden for unpadded posts', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: 'A\nB\nC\nD\nE', pad: false });
    const v = await verifierFrom([listPost, resultsPost]);
    assert.equal(v.$('ver-pad').checked, false);
    assert.ok(v.$('ver-pad-policy').classList.contains('hidden'));
    v.$('ver-bye-cap').value = '0.25';
    v.$('ver-fcfs').value = '0';
    v.$('btn-clear-verify').click();
    for (const id of ['ver-paste', 'ver-timestamp', 'ver-seeded', 'ver-players', 'ver-claimed', 'ver-listhash', 'ver-policyhash']) assert.equal(v.$(id).value, '', id);
    assert.equal(v.$('ver-pad').checked, true);
    assert.ok(!v.$('ver-pad-policy').classList.contains('hidden'), 'bye limit / FCFS rows are visible again');
    assert.equal(v.$('ver-bye-cap').value, 'half-minus-one');
    assert.equal(v.$('ver-fcfs').value, '1');
  });

  test('"Test in Verify Tab" shows or hides the bye limit and FCFS rows to match the draw', async () => {
    const c = await boot();
    c.$('ver-pad').checked = false;
    c.$('ver-pad').dispatchEvent(new c.window.Event('change'));
    assert.ok(c.$('ver-pad-policy').classList.contains('hidden'));
    await hostDraw(c, { players: EIGHT, pad: true });             // padded draw sent over an unpadded verifier
    c.$('btn-send-to-verify').click();
    assert.equal(c.$('ver-pad').checked, true);
    assert.ok(!c.$('ver-pad-policy').classList.contains('hidden'));
  });

  test('a standalone list post or a standalone pairings post both switch padding off for an unpadded draw', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: 'A\nB\nC\nD\nE', pad: false });
    for (const [label, post] of [['list post', listPost], ['pairings post', resultsPost]]) {
      const v = await verifierFrom([post]);
      assert.equal(v.$('ver-pad').checked, false, label);
      assert.ok(v.$('ver-pad-policy').classList.contains('hidden'), `${label}: policy rows hidden`);
      assert.match(toastText(v), /Filled in/, label);
    }
  });

  for (const [label, from, to] of [['upper-case VS', / vs /g, ' VS '], ['"vs." with a full stop', / vs /g, ' vs. '], ['mixed-case Vs.', / vs /g, ' Vs. ']]) {
    test(`pasted pairings written with ${label} still verify`, async () => {
      const host = await boot();
      const { listPost, resultsPost } = await hostDraw(host, { players: EIGHT });
      const player = await verifierFrom([listPost, resultsPost], v => { v.$('ver-claimed').value = v.$('ver-claimed').value.replace(from, to); });
      assert.match((await runVerify(player)).banner, /VERIFIED/);
    });
  }

  test('Fill from post says so when the bye limit and FCFS lines could not be read', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: EIGHT });
    const stripped = [listPost, resultsPost].join('\n\n').split('\n')
      .filter(l => !/bye percentage|(?:FCFS|First-Come-First-Serve) percentage/i.test(l)).join('\n');
    const player = await boot();
    player.$('ver-paste').value = stripped;
    player.$('btn-fill-post').click();
    assert.match(toastText(player), /Could not read the bye limit or First-Come-First-Serve percentage/);
    const intact = await boot();
    intact.$('ver-paste').value = [listPost, resultsPost].join('\n\n');
    intact.$('btn-fill-post').click();
    assert.match(toastText(intact), /Filled in/, 'the fill ran and reported what it filled');
    assert.doesNotMatch(toastText(intact), /Could not read/);
  });

  test('a policy that could not be read is called out, the draw then does not verify, and setting it by hand fixes it', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: manyNames('P', 11), cap: '0', fcfs: 0 });
    const stripped = [listPost, resultsPost].join('\n\n').split('\n').filter(l => !/bye percentage|(?:FCFS|First-Come-First-Serve) percentage/i.test(l)).join('\n');
    const player = await verifierFrom([stripped]);
    assert.match(toastText(player), /Could not read the bye limit or First-Come-First-Serve percentage/, 'the fill warned about it');
    assert.equal(player.$('ver-bye-cap').value, 'half-minus-one');      // the dropdown defaults, which are not what the host used
    assert.equal(player.$('ver-fcfs').value, '1');
    const wrong = await runVerify(player);
    assert.match(wrong.banner, /MISMATCH — Pairings Do Not Match/, 'defaults give different pairings');
    assert.doesNotMatch(wrong.banner, /VERIFIED/);
    player.$('ver-bye-cap').value = '0';                                // what the host really used
    player.$('ver-fcfs').value = '0';
    assert.match((await runVerify(player)).banner, /VERIFIED — Exact Match/, 'with the real policy entered it verifies');
  });
});

// ---------------------------------------------------------------------------------------------
describe('player list post format (Markdown / BBCode)', () => {
  const MD_ONLY = /\*\*|^> |^#/m;
  const BB_ONLY = /\[(?:QUOTE|B|LIST|HEADING)[\]=]/i;
  const choose = (c, fmt) => {
    const sel = c.$('list-fmt-select');
    sel.value = fmt;
    sel.dispatchEvent(new c.window.Event('change', { bubbles: true }));
  };
  const prepared = async fmt => {
    const c = await boot(fmt ? { storage: {} } : undefined);
    c.$('gen-timestamp').value = TS;
    c.$('gen-seeded').value = 'S1';
    c.$('gen-players').value = 'A\nB\nC\nD\nE';
    await fetchDrand(c);
    return c;
  };

  test('the list post is copied as Markdown or BBCode depending on the selector', async () => {
    const c = await prepared();
    c.$('gen-timestamp').value = String(Math.floor(Date.now() / 1000) + 86400);   // a future draw time gives the plain success message
    choose(c, 'md');
    const md = await copyThrough(c, 'btn-copy-listpost');
    assert.match(md, MD_ONLY);
    assert.doesNotMatch(md, BB_ONLY);
    assert.match(toastText(c), /as Markdown/);
    choose(c, 'bb');                                            // still possible after the inputs are locked
    const bb = await copyThrough(c, 'btn-copy-listpost');
    assert.match(bb, BB_ONLY);
    assert.doesNotMatch(bb, MD_ONLY);
    assert.match(toastText(c), /as BBCode/);
  });

  test('both formats carry the same commitment', async () => {
    const c = await prepared();
    choose(c, 'md');
    const md = await copyThrough(c, 'btn-copy-listpost');
    choose(c, 'bb');
    const bb = await copyThrough(c, 'btn-copy-listpost');
    const pm = plain(c.window.eval('parsePost')(md)), pb = plain(c.window.eval('parsePost')(bb));
    assert.deepEqual(pb, pm);
    assert.equal(pm.hash.length, 64);
    assert.equal(pm.policyHash.length, 64);
    assert.deepEqual(pm.unseeded, ['A', 'B', 'C', 'D', 'E']);
  });

  test('changing it also switches the announcement and results selectors, and is remembered', async () => {
    const c = await prepared();
    choose(c, 'bb');
    assert.ok([...c.document.querySelectorAll('.fmt-select')].length >= 3);
    for (const sel of c.document.querySelectorAll('.fmt-select')) assert.equal(sel.value, 'bb');
    assert.equal(c.window.localStorage.getItem('pp-copy-format'), 'bb');
    const next = await boot({ storage: { 'pp-copy-format': 'bb' } });
    assert.equal(next.$('list-fmt-select').value, 'bb');
    const dflt = await boot();
    assert.equal(dflt.$('list-fmt-select').value, 'md');
  });

  test('a list post copied in either format fills the verifier and verifies', async () => {
    for (const fmt of ['md', 'bb']) {
      const c = await prepared();
      choose(c, fmt);
      const listPost = await copyThrough(c, 'btn-copy-listpost');
      await generate(c);
      const resultsPost = await copyThrough(c, 'btn-copy-results');
      const player = await verifierFrom([listPost, resultsPost]);
      assert.match((await runVerify(player)).banner, /VERIFIED/, fmt);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe('player list post preview', () => {
  const FUTURE = () => String(Math.floor(Date.now() / 1000) + 86400);
  const previewText = c => c.$('list-preview').textContent.replace(/\s+/g, ' ').trim();
  const typeInto = (c, id, value) => { c.$(id).value = value; c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); };
  const fill = async (c, { ts = FUTURE(), seeded = 'S1', players = 'A\nB\nC\nD' } = {}) => {
    typeInto(c, 'gen-timestamp', ts);
    typeInto(c, 'gen-seeded', seeded);
    typeInto(c, 'gen-players', players);
    await waitFor(() => c.$('list-fingerprint').textContent.length === 64, { message: 'fingerprint' });
  };
  const toggleSource = c => c.document.querySelector('[data-source-toggle="list-preview"]').click();

  test('starts with a hint instead of a post', async () => {
    const c = await boot();
    assert.match(previewText(c), /preview the player list post/);
  });

  test('shows the post as soon as the draw time and players are valid', async () => {
    const c = await boot();
    await fill(c);
    await waitFor(() => /Final player list/.test(previewText(c)), { message: 'preview' });
    const t = previewText(c);
    for (const n of ['S1', 'A', 'B', 'C', 'D']) assert.ok(t.includes(n), n);
    assert.ok(t.includes(c.$('list-fingerprint').textContent), 'list fingerprint is in the preview');
    assert.ok(t.includes(c.$('policy-fingerprint').textContent), 'policy fingerprint is in the preview');
    assert.match(t, /Seeded players/);
    assert.match(t, /Unseeded players/);
    assert.match(t, /Maximum bye percentage/);
  });

  for (const fmt of ['md', 'bb']) {
    test(`${fmt.toUpperCase()}: "Show source" is exactly what the copy button copies`, async () => {
      const c = await boot();
      await fill(c);
      await waitFor(() => /Final player list/.test(previewText(c)));
      const sel = c.$('list-fmt-select');
      sel.value = fmt;
      sel.dispatchEvent(new c.window.Event('change', { bubbles: true }));
      toggleSource(c);
      const shown = c.$('list-preview').textContent;
      assert.equal(c.document.querySelector('[data-source-toggle="list-preview"]').textContent, 'Show preview');
      const copied = await copyThrough(c, 'btn-copy-listpost');
      assert.equal(shown, copied);
    });
  }

  test('switching format re-renders the source view', async () => {
    const c = await boot();
    await fill(c);
    await waitFor(() => /Final player list/.test(previewText(c)));
    toggleSource(c);
    const sel = c.$('list-fmt-select');
    sel.value = 'md'; sel.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    const md = c.$('list-preview').textContent;
    sel.value = 'bb'; sel.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    const bb = c.$('list-preview').textContent;
    assert.notEqual(md, bb);
    assert.match(bb, /\[B\]|\[QUOTE\]|\[LIST/i);
    assert.doesNotMatch(bb, /\*\*/);
  });

  test('follows edits to the players, the timestamp and the draw policy', async () => {
    const c = await boot();
    await fill(c);
    await waitFor(() => /Final player list/.test(previewText(c)));
    const fp0 = c.$('list-fingerprint').textContent;
    typeInto(c, 'gen-players', 'A\nB\nC\nD\nNew Entrant');
    await waitFor(() => /New Entrant/.test(previewText(c)), { message: 'player edit' });
    assert.ok(previewText(c).includes(c.$('list-fingerprint').textContent));
    assert.notEqual(c.$('list-fingerprint').textContent, fp0);

    const policy0 = c.$('policy-fingerprint').textContent;
    c.$('opt-bye-cap').value = '0';
    c.$('opt-bye-cap').dispatchEvent(new c.window.Event('change', { bubbles: true }));
    await waitFor(() => c.$('policy-fingerprint').textContent !== policy0 && previewText(c).includes(c.$('policy-fingerprint').textContent), { message: 'policy edit' });
    assert.match(previewText(c), /Maximum bye percentage: 0%/);

    c.$('opt-pad').checked = false;
    c.$('opt-pad').dispatchEvent(new c.window.Event('change', { bubbles: true }));
    await waitFor(() => /not padded/.test(previewText(c)), { message: 'padding switched off' });
    assert.doesNotMatch(previewText(c), /Maximum bye percentage/);

    const ts0 = c.$('list-fingerprint').textContent;
    typeInto(c, 'gen-timestamp', String(Number(FUTURE()) + 3600));
    await waitFor(() => c.$('list-fingerprint').textContent !== ts0 && previewText(c).includes(c.$('list-fingerprint').textContent), { message: 'timestamp edit' });
  });

  test('goes back to the hint when the post could not be copied', async () => {
    const c = await boot();
    await fill(c);
    await waitFor(() => /Final player list/.test(previewText(c)));
    for (const [id, value] of [['gen-players', 'Alice\nalice'], ['gen-players', 'OnlyOne'], ['gen-players', 'A\n~BYE 1'], ['gen-timestamp', '0123']]) {
      await fill(c, { seeded: '' });
      await waitFor(() => /Final player list/.test(previewText(c)));
      typeInto(c, id, value);
      await waitFor(() => /preview the player list post/.test(previewText(c)), { message: `hint after ${id} = ${value}` });
    }
    typeInto(c, 'gen-players', '');
    typeInto(c, 'gen-seeded', '');
    await waitFor(() => /preview the player list post/.test(previewText(c)));
  });

  test('player names appear as text, never as markup', async () => {
    const c = await boot();
    const evil = ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', '<b>bold</b>'];
    const imgs = c.document.querySelectorAll('img').length, scripts = c.document.querySelectorAll('script').length;
    await fill(c, { players: evil.join('\n') + '\nPlain' });
    await waitFor(() => /Final player list/.test(previewText(c)));
    assert.equal(c.document.querySelectorAll('img').length, imgs);
    assert.equal(c.document.querySelectorAll('script').length, scripts);
    const benign = await boot();
    await fill(benign, { players: 'X\nY\nZ\nPlain' });
    await waitFor(() => /Final player list/.test(previewText(benign)));
    const shape = el => [...el.querySelectorAll('*')].map(n => n.tagName).join(',');
    assert.equal(shape(c.$('list-preview')), shape(benign.$('list-preview')), 'names must not add any elements');
    for (const n of evil) assert.ok(c.$('list-preview').textContent.includes(n), n);
  });

  test('stays in step with the form after starting a new commitment (which keeps the lists for editing)', async () => {
    const c = await boot();
    await fill(c);
    await waitFor(() => /Final player list/.test(previewText(c)));
    c.$('btn-copy-listpost').click();
    await waitFor(() => !c.$('btn-new-commitment').classList.contains('hidden'));
    c.$('btn-new-commitment').click();
    c.$('btn-new-commitment').click();
    assert.equal(c.$('gen-players').disabled, false);
    assert.match(previewText(c), /Final player list/);
    typeInto(c, 'gen-players', 'A\nB\nAfter Reset');
    await waitFor(() => /After Reset/.test(previewText(c)), { message: 'preview after edit' });
  });

  test('"Load Sample" fills the form and the preview', async () => {
    const c = await boot();
    c.$('btn-load-sample').click();
    await waitFor(() => /Final player list/.test(previewText(c)), { message: 'preview after sample' });
  });
});

// ---------------------------------------------------------------------------------------------
describe('bye limit labels are display only', () => {
  test('the labels are display only: posts still say plain 25% / 10% and still verify', async () => {
    for (const [cap, text] of [['0.25', 'Maximum bye percentage:** 25%'], ['0.10', 'Maximum bye percentage:** 10%']]) {
      const host = await boot();
      const { listPost, resultsPost } = await hostDraw(host, { seeded: 'S1', players: manyNames('P', 19), cap, fcfs: 0.625 });
      assert.ok(listPost.includes(text), `${cap}: list post should contain "${text}"`);
      assert.ok(!/Smogon/.test(listPost + resultsPost), 'the label must not leak into the published posts');
      const player = await verifierFrom([listPost, resultsPost]);
      assert.equal(player.$('ver-bye-cap').value, cap);
      assert.match((await runVerify(player)).banner, /VERIFIED/);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe('First-Come-First-Serve is written out', () => {
  const FCFS = /FCFS/;
  test('nothing the page shows (text, tooltips, placeholders) uses the abbreviation', async () => {
    const c = await boot();
    const shown = c.document.body.cloneNode(true);
    shown.querySelectorAll('script, style').forEach(n => n.remove());          // code comments in the script may still use the short form
    assert.match(shown.textContent, /First-Come-First-Serve/, 'the full wording is on the page');
    assert.equal(FCFS.test(shown.textContent), false, 'visible text still contains FCFS');
    for (const el of c.document.querySelectorAll('[title],[placeholder],[aria-label]'))
      for (const attr of ['title', 'placeholder', 'aria-label']) assert.doesNotMatch(el.getAttribute(attr) || '', FCFS, `${el.id || el.tagName} ${attr}`);
  });

  for (const fmt of ['md', 'bb']) {
    test(`${fmt.toUpperCase()}: the published posts spell it out`, async () => {
      const host = await boot();
      const { listPost, resultsPost } = await hostDraw(host, { seeded: 'S1', players: manyNames('P', 19), fcfs: 0.625, cap: '0.25', fmt });
      for (const post of [listPost, resultsPost]) {
        assert.match(post, /First-Come-First-Serve percentage/);
        assert.doesNotMatch(post, FCFS);
      }
      assert.match(resultsPost, /First-Come-First-Serve admissions/);
    });
  }

  test('the proof table statuses spell it out', async () => {
    const host = await boot();
    await hostDraw(host, { players: manyNames('P', 19), fcfs: 0.625, cap: '0.25' });
    const statuses = [...host.document.querySelectorAll('#proof-table-body tr td:nth-child(5)')].map(td => td.textContent);
    assert.ok(statuses.includes('Admitted (First-Come-First-Serve)'));
    assert.ok(statuses.includes('Admitted (SHA-256)'));
    for (const st of statuses) assert.doesNotMatch(st, FCFS);
  });

  test('verifier messages spell it out', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: EIGHT });
    const v = await verifierFrom([listPost, resultsPost], x => { x.$('ver-fcfs').value = '0'; });
    const { banner } = await runVerify(v);
    assert.match(banner, /Policy Fingerprint Does Not Match/);
    assert.doesNotMatch(banner, FCFS);
  });

  test('posts published with the old abbreviation still fill the verifier and verify', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { seeded: 'S1', players: manyNames('P', 19), fcfs: 0.625, cap: '0.10' });
    const old = [listPost, resultsPost].map(p => p.replaceAll('First-Come-First-Serve percentage', 'FCFS percentage'));
    assert.ok(old.every(p => /FCFS percentage/.test(p)));
    const v = await verifierFrom(old);
    assert.equal(v.$('ver-fcfs').value, '0.625');
    assert.equal(v.$('ver-bye-cap').value, '0.10');
    assert.match(toastText(v), /Filled in/);
    assert.doesNotMatch(toastText(v), /Could not read/);
    assert.match((await runVerify(v)).banner, /VERIFIED/);
  });

  test('the form says the unseeded list is in signup order', async () => {
    const c = await boot();
    assert.match(c.document.querySelector('label[for="gen-players"]').textContent, /in signup order/);
  });
});

// ---------------------------------------------------------------------------------------------
describe('how-to text and the calculation guide', () => {
  const labelOf = el => el.textContent.replace(/\s+/g, ' ').trim();
  const howTo = c => c.$('hash-guide').closest('.space-y-2');

  test('every tab and button the how-to steps mention really exists with that name', async () => {
    const c = await boot();
    const steps = [...c.$('guide-steps').querySelectorAll('ol > li')];
    assert.ok(steps.length >= 3, 'the steps are there');
    const tabs = [...c.document.querySelectorAll('#tabbar button')].map(labelOf);
    const buttons = [...c.document.querySelectorAll('button')].map(labelOf);
    let mentioned = 0;
    for (const li of steps) {
      const [title, ...actions] = [...li.querySelectorAll('strong')].map(labelOf);
      const tab = title.match(/^(.+?) tab:/);
      if (tab) assert.ok(tabs.includes(tab[1]), `step title names a tab that does not exist: "${tab[1]}"`);
      for (const action of actions) {
        assert.ok(buttons.includes(action) || tabs.includes(action), `the steps mention "${action}" but no such button exists`);
        mentioned++;
      }
    }
    assert.ok(mentioned >= 6, 'the steps name the buttons to press');
  });

  test('the guide starts closed and the "How every hash is calculated" links open it', async () => {
    const c = await boot();
    const guide = c.$('hash-guide');
    assert.equal(guide.open, false);
    const links = [...c.document.querySelectorAll('[data-open-guide]')];
    assert.ok(links.length >= 2);
    assert.ok(links.some(l => c.$('panel-generate').contains(l)), 'a link on the Generate tab');
    assert.ok(links.some(l => c.$('panel-verify').contains(l)), 'a link on the Verify tab');
    for (const link of links) {
      guide.open = false;
      link.click();
      assert.equal(guide.open, true);
    }
  });

  test('the fingerprint labels carry a tooltip describing what is hashed', async () => {
    const c = await boot();
    for (const id of ['list-fingerprint', 'policy-fingerprint']) {
      const label = c.$(id).parentElement.querySelector('[title]');
      assert.match(label.getAttribute('title'), /SHA-256/);
    }
  });

  test('"Copy calculation guide" copies exactly the text that is shown', async () => {
    const c = await boot();
    const text = await copyThrough(c, 'btn-copy-guide');
    assert.equal(text, c.$('hash-guide-text').textContent);
    assert.ok(text.startsWith('HOW EVERY HASH IN THIS TOOL IS CALCULATED'));
    assert.ok(text.length > 3000);
    await waitFor(() => /Calculation guide copied/.test(toastText(c)), { message: 'confirmation' });
  });

  test('the guide is plain text a chatbot can use: no HTML tags leaked into it', async () => {
    const c = await boot();
    const text = c.$('hash-guide-text').textContent;
    assert.doesNotMatch(text, /<\/?(?:div|span|strong|code|br)\b/i);
    assert.ok(text.includes('<Unix timestamp>'), 'placeholders such as <Unix timestamp> are shown literally');
  });
});

// ---------------------------------------------------------------------------------------------
describe('the calculation guide is formatted, and still copies as plain text', () => {
  // Turn the formatted sections back into text: headings, paragraphs, and code lines indented by two spaces
  const flatten = body => [...body.children].flatMap(el => {
    if (el.tagName === 'PRE') return el.textContent.split('\n').map(l => '  ' + l);
    return [el.textContent];
  });
  const sourceLines = c => c.$('hash-guide-text').textContent.split('\n').slice(1).filter(l => l.trim() !== '');

  test('the formatted guide shows exactly the words of the plain-text source (nothing lost, nothing added)', async () => {
    const c = await boot();
    assert.deepEqual(flatten(c.$('hash-guide-body')), sourceLines(c));
  });

  test('it has the seventeen numbered headings, code blocks for formats and examples, and a tip callout', async () => {
    const c = await boot();
    const body = c.$('hash-guide-body');
    const heads = [...body.querySelectorAll('h3')].map(h => h.textContent);
    assert.equal(heads.length, 17);
    heads.forEach((h, i) => assert.match(h, new RegExp(`^${i + 1}\\. \\S`)));
    assert.ok(body.querySelectorAll('pre').length >= 12, 'formats and examples are code blocks');
    const tip = [...body.querySelectorAll('p')].find(p => p.textContent.startsWith('Tip for checking with a chatbot'));
    assert.ok(tip && /\bborder\b/.test(tip.className) && /\bbg-/.test(tip.className), 'tip is a callout');
    assert.ok([...body.querySelectorAll('p')].some(p => p.textContent.startsWith('Example') && /\bborder-l/.test(p.className)), 'examples are marked');
  });

  test('the important formats are in code blocks, so they cannot be misread', async () => {
    const c = await boot();
    const code = [...c.$('hash-guide-body').querySelectorAll('pre')].map(p => p.textContent);
    const has = piece => assert.ok(code.some(t => t.includes(piece)), piece);
    has('hash = SHA-256( randomness + "|" + name )');
    has('ts <Unix timestamp>');
    has('seeded <number of seeded players>');
    has('pad=<1 if the bracket is padded');
    has('round = ceil((T - 1692803367) / 3) + 1');
    has('50% [-1]  ->  B/2 - 1');
    has('1 v 8,  4 v 5,  2 v 7,  3 v 6');
  });

  test('angle-bracket placeholders are shown as text and never turn into elements', async () => {
    const c = await boot();
    const body = c.$('hash-guide-body');
    assert.ok(body.textContent.includes('<Unix timestamp>'));
    assert.ok(body.textContent.includes('<round>'));
    assert.equal(body.querySelector('unix, round'), null);
    assert.deepEqual([...new Set([...body.querySelectorAll('*')].map(e => e.tagName))].sort(), ['H3', 'P', 'PRE']);
  });

  test('the copy button still copies the plain source, not the formatted version', async () => {
    const c = await boot();
    const copied = await copyThrough(c, 'btn-copy-guide');
    assert.equal(copied, c.$('hash-guide-text').textContent);
    assert.ok(copied.startsWith('HOW EVERY HASH IN THIS TOOL IS CALCULATED'));
    assert.ok(copied.includes('  hash = SHA-256( randomness + "|" + name )'), 'code lines keep their indentation');
    assert.doesNotMatch(copied, /<\/?(?:h4|pre|p|div)\b/i);
  });

  test('the tabs and buttons the guide mentions really exist', async () => {
    const c = await boot();
    const tabs = [...c.document.querySelectorAll('#tabbar button')].map(b => b.textContent.replace(/\s+/g, ' ').trim());
    const buttons = [...c.document.querySelectorAll('button')].map(b => b.textContent.replace(/\s+/g, ' ').trim());
    const where = [...c.$('hash-guide-body').querySelectorAll('p')].map(p => p.textContent).find(t => t.startsWith('Generate Pairings tab'));
    assert.ok(where, 'the last section mentions the Generate Pairings tab');
    assert.ok(tabs.includes('Generate Pairings'));
    assert.ok(tabs.includes('Verify Pairings'));
    assert.ok(buttons.some(b => b.startsWith('Show Proof / Hash Table')), '"Show Proof / Hash Table" is a real button');
  });

  test('the guide does not use the abbreviation either', async () => {
    const c = await boot();
    assert.ok(c.$('hash-guide-body').textContent.length > 1000, 'the guide is rendered');
    assert.match(c.$('hash-guide-body').textContent, /First-Come-First-Serve/);
    assert.doesNotMatch(c.$('hash-guide-body').textContent, /FCFS/);
  });
});

// ---------------------------------------------------------------------------------------------
describe('safety of everything the page renders', () => {
  // The only tags the document renderer (renderDoc, HTML output) may ever produce, and the only attributes, on links only.
  const ALLOWED_TAGS = new Set(['A', 'BLOCKQUOTE', 'BR', 'CODE', 'EM', 'H2', 'LI', 'OL', 'P', 'STRONG', 'UL']);
  const HOSTILE = ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', '<svg onload=alert(1)>', 'javascript:alert(1)',
    '<a href="javascript:alert(1)">x</a>', '[URL=javascript:alert(1)]x[/URL]', '</p><h1>big</h1>', '<iframe src=//evil.test></iframe>',
    "'; DROP TABLE players;--", '&lt;b&gt;', '<style>*{display:none}</style>', '<form action=//evil.test><input name=x></form>'];
  const DANGEROUS = 'img, iframe, object, embed, form, input[type=hidden], video, audio, script, style, link[rel=stylesheet]';
  const counts = c => Object.fromEntries(DANGEROUS.split(', ').map(sel => [sel, c.document.querySelectorAll(sel).length]));

  const inspect = (c, root, label) => {
    for (const el of root.querySelectorAll('*')) {
      assert.ok(ALLOWED_TAGS.has(el.tagName), `${label}: unexpected <${el.tagName.toLowerCase()}>`);
      for (const attr of el.getAttributeNames()) {
        assert.ok(el.tagName === 'A' && ['href', 'rel', 'target'].includes(attr), `${label}: <${el.tagName.toLowerCase()} ${attr}>`);
      }
      if (el.tagName === 'A') assert.match(el.getAttribute('href'), /^https?:\/\//, `${label}: link target`);
    }
  };

  test('hostile player names only ever produce harmless markup in every preview, table and the verifier', async () => {
    const host = await boot();
    const before = counts(host);
    const players = [...HOSTILE, 'Plain One', 'Plain Two'].join('\n');
    const { listPost, resultsPost } = await hostDraw(host, { seeded: HOSTILE[0] + ' seed', players, cap: '0.25', fcfs: 0.625 });
    await waitFor(() => /Final player list/.test(host.$('list-preview').textContent));
    assert.deepEqual(counts(host), before, 'no dangerous elements appeared on the host page');

    inspect(host, host.$('list-preview'), 'player list preview');
    inspect(host, host.$('res-preview'), 'pairings post preview');
    for (const el of host.$('proof-table-body').querySelectorAll('*')) assert.ok(['TR', 'TD'].includes(el.tagName), `proof table: <${el.tagName}>`);
    for (const id of ['list-preview', 'res-preview']) {             // source view is text only
      host.document.querySelector(`[data-source-toggle="${id}"]`).click();
      assert.equal(host.$(id).children.length, 0, `${id} source view has no elements`);
    }
    const anchors = [...host.document.querySelectorAll('a[href]')];
    assert.ok(anchors.length >= 3, 'the page has links to check');
    for (const a of anchors) {                                                      // web links, #anchors and plain relative file links only
      const href = a.getAttribute('href').trim();
      if (/^[a-z][a-z0-9+.\-]*:/i.test(href)) assert.match(href, /^https?:\/\//i, `scheme not allowed: ${href}`);
      assert.doesNotMatch(href, /^\s*(?:javascript|data|vbscript):/i, 'no javascript: or data: links anywhere');
    }

    const player = await verifierFrom([listPost, resultsPost]);
    const beforeV = counts(player);
    const { banner } = await runVerify(player);
    assert.match(banner, /VERIFIED/);
    assert.deepEqual(counts(player), beforeV, 'no dangerous elements appeared on the verifier page');
    for (const el of player.$('verify-result-container').querySelectorAll('*')) assert.ok(!/^(IMG|IFRAME|OBJECT|EMBED|FORM|SCRIPT|STYLE)$/.test(el.tagName), `verifier: <${el.tagName}>`);
  });

  test('the announcement preview only uses allowed markup too', async () => {
    const c = await boot();
    inspect(c, c.$('tp-preview'), 'announcement preview');
  });

  test('the same hostile names survive a Markdown and BBCode round trip', async () => {
    for (const fmt of ['md', 'bb']) {
      const host = await boot();
      const { listPost, resultsPost } = await hostDraw(host, { players: [...HOSTILE, 'Plain One'].join('\n'), cap: '0.25', fcfs: 0, fmt });
      const player = await verifierFrom([listPost, resultsPost]);
      assert.match((await runVerify(player)).banner, /VERIFIED/, fmt);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe('what the page talks to', () => {
  const fs = require('node:fs');

  test('a full draw and verification only contact the drand relays, and never send a player name', async () => {
    const names = ['Zorblax Quux', 'Mellifluous Pelican', 'Q', 'Ünïcödé Ñame'];
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { seeded: 'Seed Person', players: names.join('\n'), cap: '0.25' });
    const player = await verifierFrom([listPost, resultsPost]);
    await runVerify(player);
    for (const c of [host, player]) {
      assert.ok(c.fetched.length >= 3, 'asked the relays');
      for (const f of c.fetched) {
        assert.ok(RELAYS.includes(f.relay), f.relay);
        assert.match(String(f.round), /^\d+$/);
        for (const n of [...names, 'Seed Person']) assert.ok(!JSON.stringify(f).includes(n), `${n} was sent`);
      }
    }
    // (the test harness makes fetch() throw for any address that is not a drand relay, so any other request would also have failed above)
  });

  test('the page has no other way of sending data out', () => {
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    assert.doesNotMatch(html, /sendBeacon|XMLHttpRequest|WebSocket|EventSource|<form\b[^>]*\baction=/i);
    // One image is allowed: the bracket PNG is drawn from a data: URL built inside the page, which contacts nobody.
    assert.equal((html.match(/new Image\(/g) || []).length, 1);
    assert.match(html, /new Image\(\);\s*img\.src = 'data:image\/svg\+xml/);
    // Two places only: the drand lookup, and the tournament list, which is always on the page's own site. publish.test.js checks that a draw goes there only after pressing Publish.
    assert.equal((html.match(/\bfetch\(/g) || []).length, 2, 'exactly two fetch() calls, the drand lookup and the tournament list');
    assert.equal(html.split('await fetch(`${LIST_SERVER}?do=').length, 2); assert.match(html, /const LIST_SERVER = 'tournaments-api\.php'/);
  });

  // Update the list below on purpose if you ever self-host the font, or add a CDN. It exists so that nothing
  // new can start loading from another server without somebody deciding that it should.
  test('the only third-party hosts are the known ones (a deliberate tripwire: add a new one only on purpose)', () => {
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    const loads = [...html.matchAll(/<(?:script|link|img|iframe|source|video|audio)\b[^>]*\b(?:src|href)="(https?:\/\/[^"]+)"/gi)].map(m => new URL(m[1]).host);
    assert.deepEqual([...new Set(loads)].sort(), ['fonts.googleapis.com', 'fonts.gstatic.com']);
    const relays = [...html.matchAll(/'(https:\/\/[a-z0-9.\-]+)'/g)].map(m => m[1]).filter(u => /drand/.test(u));
    assert.deepEqual([...new Set(relays)].sort(), [...RELAYS].sort());
  });

  test('the footer states what does leave the browser', async () => {
    const c = await boot();
    const text = c.document.querySelector('footer').textContent.replace(/\s+/g, ' ');
    assert.match(text, /No player data is sent anywhere.*saved only in this browser/);
    assert.match(text, /public CDN/);
    assert.match(text, /drand servers/);
    assert.ok(c.document.querySelector('footer a[href="https://github.com/Jakilutra/pokemon-perfect-pairings"][rel~="noopener"]'), 'GitHub link');
    assert.match(text, /Your player lists stay in this browser/);
  });
});

// ---------------------------------------------------------------------------------------------
describe('draw time range', () => {
  const typeInto = (c, id, value) => { c.$(id).value = value; c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); };
  const previewText = c => c.$('list-preview').textContent.replace(/\s+/g, ' ').trim();

  test('an impossible draw time shows the hint, and copying and generating are refused with the same message', async () => {
    for (const ts of ['1000000000', '1692803366', '1765985580000', '4102444801', '99999999999999999999']) {
      const c = await boot();
      typeInto(c, 'gen-timestamp', ts);
      typeInto(c, 'gen-players', 'A\nB\nC\nD');
      await waitFor(() => /preview the player list post/.test(previewText(c)), { message: `hint for ${ts}` });
      for (const button of ['btn-copy-listpost', 'btn-generate']) {
        c.$('toast').classList.add('hidden');
        c.$(button).click();
        await waitFor(() => toastVisible(c), { message: `${button} refusal for ${ts}` });
        assert.match(toastText(c), /between 1692803367 .* 4102444800/, `${button} ${ts}`);
      }
      assert.equal(c.$('gen-players').disabled, false, `nothing locked for ${ts}`);
      assert.equal(c.copied.length, 0, `nothing copied for ${ts}`);
      assert.ok(c.$('gen-results-container').classList.contains('hidden'));
    }
  });

  test('the first and last allowed seconds are accepted, and the preview shows them', async () => {
    for (const ts of ['1692803367', '4102444800']) {
      const c = await boot();
      typeInto(c, 'gen-timestamp', ts);
      typeInto(c, 'gen-players', 'A\nB\nC\nD');
      await waitFor(() => /Final player list/.test(previewText(c)), { message: `preview for ${ts}` });
    }
  });

  test('the verifier refuses an out-of-range timestamp too', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: EIGHT });
    const v = await verifierFrom([listPost, resultsPost], x => { x.$('ver-timestamp').value = '1765985580000'; });
    const { banner, toast } = await runVerify(v);
    assert.equal(banner, '');
    assert.match(toast, /between 1692803367/);
  });
});

// ---------------------------------------------------------------------------------------------
describe('every theme is readable (checked from the real colour variables)', () => {
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const vars = block => Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*([0-9 ]+?)\s*(?:;|$)/g)].map(m => [m[1], m[2].trim().split(/\s+/).map(Number)]));
  const WHITE = [255, 255, 255];

  test('text, links, buttons and button hovers are readable in all seven themes (at least 4.5:1)', async () => {
    const c = await boot();
    const css = [...c.document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    const root = vars(css.match(/:root\s*\{([^}]*)\}/)[1]);
    const themes = plain(c.window.eval('PP_THEMES'));
    assert.equal(themes.length, 7);
    for (const t of themes) {
      const own = t.id === 'light' || t.id === 'dark' ? {} : vars(css.match(new RegExp(`html\\[data-theme="${t.id}"\\]\\s*\\{([^}]*)\\}`))[1]);
      const v = { ...root, ...own };
      const checks = t.dark ? [
        ['body text', v['slate-100'], v['slate-950']], ['body text on cards', v['slate-100'], v['slate-900']], ['text in inputs', v['slate-100'], v['slate-800']],
        ['secondary text', v['slate-300'], v['slate-900']], ['muted text', v['slate-400'], v['slate-900']], ['muted text in inputs', v['slate-400'], v['slate-800']],
        ['link', v['blue-300'], v['slate-900']], ['link in inputs', v['blue-300'], v['slate-800']], ['small link', v['blue-400'], v['slate-900']],
        ['tinted badge', v['blue-300'], v['blue-950']]
      ] : [
        ['body text', v['slate-800'], v['white']], ['body text on page', v['slate-800'], v['pp-cream']], ['text in inputs', v['slate-800'], v['slate-50']],
        ['secondary text', v['slate-600'], v['white']], ['muted text', v['slate-500'], v['white']], ['muted text in inputs', v['slate-500'], v['slate-50']],
        ['link', v['pp-blue'], v['white']], ['link in inputs', v['pp-blue'], v['slate-50']], ['tinted badge', v['pp-blue'], v['pp-blue-light']]
      ];
      checks.push(['white text on the accent button', WHITE, v['pp-blue']], ['white text on the red button', WHITE, v['pp-red']],
        ['white text on the hovered button', WHITE, v['blue-800']]);
      for (const [what, fg, bg] of checks) assert.ok(ratio(fg, bg) >= 4.5, `${t.id}: ${what} is only ${ratio(fg, bg).toFixed(2)}:1`);
      assert.ok(ratio(WHITE, v['blue-800']) >= ratio(WHITE, v['pp-blue']) + 0.3, `${t.id}: a hovered button should look darker than a resting one`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe('line-number gutters on the player lists', () => {
  const IDS = ['gen-seeded', 'gen-players', 'ver-seeded', 'ver-players', 'names-forum', 'names-discord'];
  const gutterOf = (c, id) => c.$(id).parentElement.querySelector('.line-gutter');
  const numbers = (c, id) => gutterOf(c, id).textContent.split('\n').map(Number);
  const expectedCount = (c, id) => Math.max(c.$(id).rows, c.$(id).value.split('\n').length);
  const inStep = (c, id, note = '') => assert.deepEqual(numbers(c, id), Array.from({ length: expectedCount(c, id) }, (_, i) => i + 1), `${id} ${note}`);
  const lines = n => Array.from({ length: n }, (_, i) => 'P' + (i + 1)).join('\n');
  // what typing does: the browser changes the value itself and fires "input" (this bypasses the page's own setter)
  const typeLikeAUser = (c, id, text) => {
    Object.getOwnPropertyDescriptor(c.window.HTMLTextAreaElement.prototype, 'value').set.call(c.$(id), text);
    c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true }));
  };

  test('every player list has a hidden gutter that starts at 1 and covers at least the visible rows', async () => {
    const c = await boot();
    for (const id of IDS) {
      const gutter = gutterOf(c, id);
      assert.ok(gutter, `${id} has a gutter`);
      assert.equal(gutter.getAttribute('aria-hidden'), 'true', 'screen readers skip the numbers');
      inStep(c, id, 'on load');
      assert.equal(numbers(c, id)[0], 1);
    }
  });

  test('typing keeps the numbers in step, from one line to forty', async () => {
    const c = await boot();
    for (const id of IDS) {
      for (const n of [1, 2, 7, 40, 3, 1]) {
        typeLikeAUser(c, id, lines(n));
        inStep(c, id, `after typing ${n} lines`);
      }
      typeLikeAUser(c, id, 'A\n\n\nB\n\n');                      // each name shows its seed or signup number, so blank lines have none
      const shown = gutterOf(c, id).textContent.split('\n');
      if (id.startsWith('names-')) inStep(c, id, 'with blank lines');   // the converter pairs its boxes line by line
      else assert.deepEqual(shown.slice(0, 5), ['1', '', '', '2', '3'], id);
    }
  });

  test('filling a list from script updates the numbers too (Load Sample, Fill from post, Test in Verify Tab, Clear Fields)', async () => {
    const host = await boot();
    host.$('btn-load-sample').click();
    for (const id of ['gen-seeded', 'gen-players']) inStep(host, id, 'after Load Sample');

    const { listPost, resultsPost } = await hostDraw(host, { seeded: 'S1\nS2', players: lines(30) });
    assert.equal(numbers(host, 'gen-players').length, 30, 'thirty players, thirty numbers');
    host.$('btn-send-to-verify').click();
    for (const id of ['ver-seeded', 'ver-players']) inStep(host, id, 'after Test in Verify Tab');
    assert.equal(numbers(host, 'ver-players').length, 30);

    const v = await verifierFrom([listPost, resultsPost]);
    for (const id of ['ver-seeded', 'ver-players']) inStep(v, id, 'after Fill from post');
    assert.equal(numbers(v, 'ver-players').length, 30);
    v.$('btn-clear-verify').click();
    for (const id of ['ver-seeded', 'ver-players']) inStep(v, id, 'after Clear Fields');
    assert.equal(numbers(v, 'ver-players').length, v.$('ver-players').rows, 'back to the minimum');
  });

  test('scrolling a list scrolls its numbers with it', async () => {
    const c = await boot();
    for (const id of IDS) {
      let written = null;
      Object.defineProperty(c.$(id), 'scrollTop', { configurable: true, get: () => 120 });
      Object.defineProperty(gutterOf(c, id), 'scrollTop', { configurable: true, get: () => written, set: v => { written = v; } });
      c.$(id).dispatchEvent(new c.window.Event('scroll'));
      assert.equal(written, 120, id);
    }
  });

  test('long names are never wrapped onto a second row, which would put every later number out of step', async () => {
    const c = await boot();
    for (const id of IDS) assert.equal(c.$(id).getAttribute('wrap'), 'off', id);
  });

  test('with a ResizeObserver the page watches every list and re-numbers when one is resized', async () => {
    class FakeResizeObserver {
      constructor(callback) { this.callback = callback; this.observed = []; FakeResizeObserver.all.push(this); }
      observe(el) { this.observed.push(el); }
      unobserve() {} disconnect() {}
    }
    FakeResizeObserver.all = [];
    const c = await boot({ resizeObserver: FakeResizeObserver });
    assert.equal(FakeResizeObserver.all.length, 6);
    assert.deepEqual(FakeResizeObserver.all.map(o => o.observed[0].id).sort(), [...IDS].sort());
    const gen = FakeResizeObserver.all.find(o => o.observed[0].id === 'gen-players');
    c.$('gen-players').rows = 12;                                  // the box became taller
    gen.callback();
    assert.equal(numbers(c, 'gen-players').length, 12);
    inStep(c, 'gen-players', 'after a resize');
  });

  test('without a ResizeObserver (older browsers, jsdom) the page still works', async () => {
    const c = await boot();
    assert.equal(typeof c.window.ResizeObserver, 'undefined');
    for (const id of IDS) inStep(c, id);
  });
});

// ---------------------------------------------------------------------------------------------
describe('keyboard and screen-reader support', () => {
  const ORDER = ['timestamp', 'generate', 'verify', 'play', 'names'];
  const tab = (c, k) => c.$('tab-' + k), panel = (c, k) => c.$('panel-' + k);
  const press = (c, el, key) => el.dispatchEvent(new c.window.KeyboardEvent('keydown', { key, bubbles: true }));
  const selected = c => ORDER.filter(k => tab(c, k).getAttribute('aria-selected') === 'true');

  test('the tab bar is a proper tablist: roles, links to panels, exactly one selected', async () => {
    const c = await boot();
    const list = c.$('tabbar');
    assert.equal(list.getAttribute('role'), 'tablist');
    assert.ok(list.getAttribute('aria-label'));
    for (const k of ORDER) {
      assert.equal(tab(c, k).getAttribute('role'), 'tab', k);
      assert.equal(tab(c, k).getAttribute('aria-controls'), panel(c, k).id, k);
      assert.equal(panel(c, k).getAttribute('role'), 'tabpanel', k);
      assert.equal(panel(c, k).getAttribute('aria-labelledby'), tab(c, k).id, k);
    }
    assert.equal(selected(c).length, 1);
  });

  test('choosing a tab selects it, shows only its panel and deselects the others', async () => {
    const c = await boot();
    for (const k of [...ORDER, 'verify', 'timestamp', 'generate']) {
      tab(c, k).click();
      assert.deepEqual(selected(c), [k]);
      for (const other of ORDER) assert.equal(panel(c, other).classList.contains('hidden'), other !== k, `${other} panel while ${k} is open`);
    }
  });

  test('the arrow keys move between tabs, wrapping round, and move focus with them', async () => {
    const c = await boot();
    tab(c, 'timestamp').click(); tab(c, 'timestamp').focus();
    press(c, tab(c, 'timestamp'), 'ArrowRight');
    assert.deepEqual(selected(c), ['generate']); assert.equal(c.document.activeElement, tab(c, 'generate'));
    press(c, tab(c, 'generate'), 'ArrowRight');
    assert.deepEqual(selected(c), ['verify']); assert.equal(c.document.activeElement, tab(c, 'verify'));
    press(c, tab(c, 'verify'), 'ArrowRight');
    assert.deepEqual(selected(c), ['play']);
    press(c, tab(c, 'play'), 'ArrowRight');
    assert.equal(tab(c, 'challenge').getAttribute('aria-selected'), 'true'); assert.equal(c.document.activeElement, tab(c, 'challenge'));
    press(c, tab(c, 'challenge'), 'ArrowRight');
    assert.deepEqual(selected(c), ['names']);
    press(c, tab(c, 'names'), 'ArrowRight');
    assert.deepEqual(selected(c), ['timestamp'], 'wraps to the first tab'); assert.equal(c.document.activeElement, tab(c, 'timestamp'));
    press(c, tab(c, 'timestamp'), 'ArrowLeft');
    assert.deepEqual(selected(c), ['names'], 'wraps to the last tab'); assert.equal(c.document.activeElement, tab(c, 'names'));
  });

  test('other keys, or arrows pressed when no tab has focus, do nothing', async () => {
    const c = await boot();
    tab(c, 'generate').click(); tab(c, 'generate').focus();
    press(c, tab(c, 'generate'), 'Enter'); press(c, tab(c, 'generate'), 'ArrowDown');
    assert.deepEqual(selected(c), ['generate']);
    c.$('gen-players').focus();
    press(c, c.$('tabbar'), 'ArrowRight');
    assert.deepEqual(selected(c), ['generate'], 'focus was not on a tab');
  });

  test('the theme menu is announced as a menu of radio items, with exactly one checked', async () => {
    const c = await boot();
    const btn = c.$('btn-theme-toggle'), menu = c.$('theme-menu');
    assert.equal(btn.getAttribute('aria-haspopup'), 'menu');
    assert.equal(btn.getAttribute('aria-controls'), menu.id);
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.equal(menu.getAttribute('role'), 'menu');
    assert.ok(menu.getAttribute('aria-label'));
    const items = () => [...menu.querySelectorAll('[data-theme]')];
    assert.equal(items().length, 7);
    for (const it of items()) assert.equal(it.getAttribute('role'), 'menuitemradio', it.dataset.theme);
    const checked = () => items().filter(i => i.getAttribute('aria-checked') === 'true').map(i => i.dataset.theme);
    assert.deepEqual(checked(), ['light']);
    for (const id of ['forest', 'rose', 'dark']) {
      btn.click(); assert.equal(btn.getAttribute('aria-expanded'), 'true');
      menu.querySelector(`[data-theme="${id}"]`).click();
      assert.deepEqual(checked(), [id], `after choosing ${id}`);
      assert.equal(btn.getAttribute('aria-expanded'), 'false');
    }
  });

  test('theme menu keyboard: it opens on the current theme, arrows wrap round, Escape returns focus to the button', async () => {
    const c = await boot({ storage: { 'pp-theme': 'rose' } });
    const btn = c.$('btn-theme-toggle'), menu = c.$('theme-menu');
    const items = [...menu.querySelectorAll('[data-theme]')];
    btn.click();
    assert.equal(c.document.activeElement.dataset.theme, 'rose', 'focus starts on the checked theme');
    press(c, menu, 'ArrowDown');
    assert.equal(c.document.activeElement, items[items.findIndex(i => i.dataset.theme === 'rose') + 1]);
    items[items.length - 1].focus(); press(c, menu, 'ArrowDown');
    assert.equal(c.document.activeElement, items[0], 'wraps from the last to the first');
    press(c, menu, 'ArrowUp');
    assert.equal(c.document.activeElement, items[items.length - 1], 'wraps from the first to the last');
    press(c, menu, 'Escape');
    assert.ok(menu.classList.contains('hidden'));
    assert.equal(c.document.activeElement, btn);
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
  });

  test('messages shown in the toast are also announced to screen readers through the live region', async () => {
    const c = await boot();
    const live = c.document.querySelector('[aria-live]');
    assert.equal(live.getAttribute('role'), 'status');
    assert.equal(live.getAttribute('aria-live'), 'polite');
    assert.match(live.className, /\bsr-only\b/, 'visually hidden');
    fillGenerate(c, { players: 'OnlyOne' });                       // not enough players: an error message
    c.$('btn-generate').click();
    await waitFor(() => toastVisible(c));
    const shown = toastText(c);
    assert.ok(shown.length > 5);
    await waitFor(() => live.textContent === shown, { message: 'the same text in the live region' });
  });
});

// ---------------------------------------------------------------------------------------------
describe('verification catches tampering', () => {
  let posts;
  const baseline = async () => {
    if (!posts) {
      const host = await boot();
      const d = await hostDraw(host, { players: EIGHT });
      posts = Object.freeze([d.listPost, d.resultsPost]);
    }
    return posts;
  };
  const verifyWith = async mutate => runVerify(await verifierFrom(await baseline(), mutate));

  test('untouched posts verify', async () => assert.match((await verifyWith()).banner, /VERIFIED/));

  test('two players swapped between matches', async () => {
    const { banner } = await verifyWith(v => {
      const L = v.$('ver-claimed').value.split('\n');
      [L[0], L[1]] = [L[1], L[0]];
      v.$('ver-claimed').value = L.join('\n');
    });
    assert.match(banner, /MISMATCH/);
  });

  test('a different player in one match', async () => {
    const { banner } = await verifyWith(v => {
      const t = v.$('ver-claimed');
      const first = t.value.match(/\] (\w) vs/)[1];
      t.value = t.value.replace(/\] \w vs/, `] ${first === 'A' ? 'B' : 'A'} vs`);
    });
    assert.match(banner, /MISMATCH/);
  });

  test('a player removed from the list after the commitment is refused', async () => {
    const { toast, banner } = await verifyWith(v => { v.$('ver-players').value = v.$('ver-players').value.replace('H', 'Z'); });
    assert.equal(banner, '');
    assert.match(toast, /line \d/);
  });

  test('a changed timestamp breaks the list fingerprint', async () => {
    const { banner } = await verifyWith(v => { v.$('ver-timestamp').value = String(Number(TS) + 1); });
    assert.match(banner, /Fingerprints Do Not Match/);
  });

  test('a changed policy breaks the policy fingerprint', async () => {
    const { banner } = await verifyWith(v => { v.$('ver-fcfs').value = '0'; });
    assert.match(banner, /Policy Fingerprint Does Not Match/);
  });

  test('a changed bye limit that changes nothing visible (full bracket) is caught by the policy fingerprint alone', async () => {
    for (const cap of ['0', '0.25', '0.10']) {
      const { banner } = await verifyWith(v => { v.$('ver-bye-cap').value = cap; });
      assert.match(banner, /PAIRINGS MATCH — Draw Policy Fingerprint Does Not Match/, `limit ${cap}`);
      assert.doesNotMatch(banner, /VERIFIED/);
      assert.doesNotMatch(banner, /Pairings Do Not Match/, 'the pairings themselves are identical for a full bracket');
    }
  });

  test('a changed bye limit that changes who plays is a full mismatch', async () => {
    const host = await boot();
    const { listPost, resultsPost } = await hostDraw(host, { players: manyNames('P', 11), cap: 'half-minus-one', fcfs: 1 });   // all 11 play, 5 byes
    const v = await verifierFrom([listPost, resultsPost], x => { x.$('ver-bye-cap').value = '0.25'; });                           // would only let 8 play
    const { banner } = await runVerify(v);
    assert.match(banner, /MISMATCH — Pairings Do Not Match/);
    assert.doesNotMatch(banner, /VERIFIED/);
  });
});

// ---------------------------------------------------------------------------------------------
describe('drand relays', () => {
  let posts;
  const baseline = async () => {
    if (!posts) { const d = await hostDraw(await boot(), { players: EIGHT }); posts = Object.freeze([d.listPost, d.resultsPost]); }
    return posts;
  };

  test('all three relays are asked, and agreement is reported', async () => {
    const v = await verifierFrom(await baseline());
    const { banner } = await runVerify(v);
    assert.match(banner, /3 relays agree/);
    assert.deepEqual(new Set(v.fetched.map(f => f.relay)), new Set(RELAYS));
    assert.equal(new Set(v.fetched.map(f => f.round)).size, 1);
    assert.equal(v.fetched[0].round, 24394072);
  });

  test('one relay answering is accepted but said out loud', async () => {
    const v = await verifierFrom(await baseline(), null,
      { drand: ({ relay }) => relay === RELAYS[0] ? SEED : new Error('network down') });
    const { banner } = await runVerify(v);
    assert.match(banner, /VERIFIED/);
    assert.match(banner, /only 1 relay answered/);
  });

  test('relays that disagree are rejected (verifier)', async () => {
    const v = await verifierFrom(await baseline(), null, { drand: ({ relay }) => relay === RELAYS[1] ? OTHER : SEED });
    const { banner, toast } = await runVerify(v);
    assert.equal(banner, '');
    assert.match(toast, /disagree/i);
  });

  test('relays that disagree are rejected (host)', async () => {
    const host = await boot({ drand: ({ relay }) => relay === RELAYS[2] ? OTHER : SEED });
    fillGenerate(host, { players: EIGHT });
    host.$('btn-fetch-drand').click();
    await waitFor(() => toastVisible(host));
    assert.match(toastText(host), /disagree/i);
    assert.equal(host.$('gen-drand-seed').value, '');
  });

  test('no relay answering is an error, not a result', async () => {
    const v = await verifierFrom(await baseline(), null, { drand: () => new Error('offline') });
    const { banner, toast } = await runVerify(v);
    assert.equal(banner, '');
    assert.match(toast, /Could not fetch/i);
  });

  test('malformed relay answers are ignored', async () => {
    const v = await verifierFrom(await baseline(), null,
      { drand: ({ relay }) => relay === RELAYS[0] ? 'not-hex' : SEED });
    const { banner } = await runVerify(v);
    assert.match(banner, /VERIFIED/);
    assert.match(banner, /2 relays agree/);
  });

  test('a draw time that has not happened yet says when the round is due', async () => {
    const host = await boot({ drand: () => null });   // HTTP 404 everywhere
    fillGenerate(host, { players: EIGHT, ts: String(Math.floor(Date.now() / 1000) + 7200) });
    host.$('btn-fetch-drand').click();
    await waitFor(() => toastVisible(host));
    assert.match(toastText(host), /isn't published yet/);
    assert.equal(host.$('gen-drand-seed').value, '');
  });

  test('Verify shows a working state, ignores double clicks, and restores itself', async () => {
    let release;
    const gate = new Promise(r => { release = r; });
    const v = await verifierFrom(await baseline(), null, { drand: async () => { await gate; return SEED; } });
    v.$('btn-verify').click();
    await waitFor(() => v.$('btn-verify').disabled, { message: 'busy state' });
    assert.equal(v.$('btn-verify-label').textContent, 'Verifying…');
    assert.equal(v.$('btn-verify').getAttribute('aria-busy'), 'true');
    assert.ok(!v.$('verify-busy').classList.contains('hidden'));
    assert.ok(!resultVisible(v), 'no stale result while checking');
    v.$('btn-verify').click();                                    // ignored: still just one lookup per relay
    await H.sleep(30);
    assert.equal(v.fetched.length, 3);
    release();
    await waitFor(() => resultVisible(v), { message: 'result' });
    assert.equal(v.$('btn-verify').disabled, false);
    assert.equal(v.$('btn-verify-label').textContent, 'Verify Fairness');
    assert.ok(v.$('verify-busy').classList.contains('hidden'));
    assert.match(v.$('verify-status-banner').textContent, /VERIFIED/);
  });
});

// ---------------------------------------------------------------------------------------------
describe('commitment locking', () => {
  const isLocked = c => c.$('gen-players').disabled;

  test('generating locks the draw inputs', async () => {
    const c = await boot();
    fillGenerate(c, { players: EIGHT });
    await fetchDrand(c);
    assert.equal(isLocked(c), false);
    await generate(c);
    assert.ok(isLocked(c));
    for (const id of ['gen-timestamp', 'gen-seeded', 'opt-pad', 'opt-bye-cap', 'opt-fcfs']) assert.ok(c.$(id).disabled, id);
    assert.ok(!c.$('btn-new-commitment').classList.contains('hidden'));
  });

  test('copying the list commitment locks the inputs too', async () => {
    const c = await boot();
    fillGenerate(c, { players: EIGHT });
    await fetchDrand(c);
    await copyThrough(c, 'btn-copy-listpost');
    assert.ok(isLocked(c));
  });

  test('a generate that fails leaves the form editable', async () => {
    const c = await boot();
    fillGenerate(c, { seeded: 'S1\nS2\nS3', players: '', cap: '0' });
    await fetchDrand(c);
    c.$('toast').classList.add('hidden');
    c.$('btn-generate').click();
    await waitFor(() => toastVisible(c));
    assert.match(toastText(c), /bye limit/i);
    assert.equal(isLocked(c), false);
    assert.ok(c.$('gen-results-container').classList.contains('hidden'));
  });

  test('a failed clipboard copy does not lock the inputs', async () => {
    const c = await boot({ clipboardFails: true });
    fillGenerate(c, { players: EIGHT });
    await fetchDrand(c);
    c.$('toast').classList.add('hidden');
    c.$('btn-copy-listpost').click();
    await waitFor(() => toastVisible(c));
    await waitFor(() => !isLocked(c), { message: 'the lock to be rolled back' });
  });

  // Records every error message the page shows, so a test can wait until both clicks have really finished failing
  const watchErrors = c => {
    const errors = [], original = c.window.showToast;
    c.window.showToast = (message, type) => { if (type === 'error') errors.push(message); return original(message, type); };
    return errors;
  };

  test('a rapid double-click on a failing "Copy player list post" does not leave the form locked', async () => {
    const c = await boot({ clipboardFails: true });
    const errors = watchErrors(c);
    fillGenerate(c, { players: EIGHT });
    c.$('btn-copy-listpost').click();
    c.$('btn-copy-listpost').click();
    await waitFor(() => errors.length >= 2, { message: 'both clicks to fail' });
    await waitFor(() => !isLocked(c), { message: 'the lock to be rolled back' });
    assert.equal(c.copied.length, 0);
  });

  test('a rapid double-click on a failing Generate does not leave the form locked', async () => {
    const c = await boot();
    fillGenerate(c, { seeded: 'S1\nS2\nS3', players: '', cap: '0' });
    await fetchDrand(c);
    const errors = watchErrors(c);
    c.$('btn-generate').click();
    c.$('btn-generate').click();
    await waitFor(() => errors.length >= 2, { message: 'both clicks to fail' });
    await waitFor(() => !isLocked(c), { message: 'the lock to be rolled back' });
    assert.ok(c.$('gen-results-container').classList.contains('hidden'));
  });

  test('a rapid double-click on a working "Copy player list post" locks once and copies the same post', async () => {
    const c = await boot();
    fillGenerate(c, { players: EIGHT });
    c.$('btn-copy-listpost').click();
    c.$('btn-copy-listpost').click();
    await waitFor(() => c.copied.length === 2, { message: 'both copies' });
    assert.equal(c.copied[0], c.copied[1]);
    assert.ok(isLocked(c));
  });

  test('a rapid double-click on a working Generate gives one consistent, locked result', async () => {
    const c = await boot();
    fillGenerate(c, { players: EIGHT });
    await fetchDrand(c);
    c.$('btn-generate').click();
    c.$('btn-generate').click();
    await waitFor(() => c.$('plain-text-output').value, { message: 'output' });
    await H.sleep(150);
    const out = c.$('plain-text-output').value;
    assert.equal(out.split('\n').length, 4);
    assert.ok(isLocked(c));
    const again = await H.runVerify(await verifierFrom([await copyThrough(c, 'btn-copy-listpost'), await copyThrough(c, 'btn-copy-results')]));
    assert.match(again.banner, /VERIFIED/);
  });

  test('starting a new commitment needs two clicks and then clears the draw', async () => {
    const c = await boot();
    fillGenerate(c, { players: EIGHT });
    await fetchDrand(c);
    await generate(c);
    const btn = c.$('btn-new-commitment');
    btn.click();
    assert.match(btn.textContent, /Click again/);
    assert.ok(isLocked(c), 'first click must not reset anything');
    btn.click();
    assert.equal(isLocked(c), false);
    assert.equal(c.$('gen-drand-seed').value, '');
    assert.ok(c.$('gen-results-container').classList.contains('hidden'));
  });

  test('output options re-render a draw without touching the commitment', async () => {
    const c = await boot();
    fillGenerate(c, { players: EIGHT });
    await fetchDrand(c);
    await generate(c);
    const before = c.$('plain-text-output').value;
    const policyBefore = c.$('gen-policy-hash') ? c.$('gen-policy-hash').textContent : '';
    c.$('opt-at').checked = true;
    c.$('opt-at').dispatchEvent(new c.window.Event('change'));
    await waitFor(() => c.$('plain-text-output').value !== before, { message: 're-render' });
    assert.match(c.$('plain-text-output').value, /@A|@B|@C/);
    assert.ok(isLocked(c));
    if (c.$('gen-policy-hash')) assert.equal(c.$('gen-policy-hash').textContent, policyBefore);
  });
});

// ---------------------------------------------------------------------------------------------
describe('input validation and safety', () => {
  const attempt = async (setup, boots) => {
    const c = await boot(boots);
    fillGenerate(c, setup);
    await fetchDrand(c);
    c.$('toast').classList.add('hidden');
    c.$('btn-generate').click();
    await waitFor(() => toastVisible(c));
    return c;
  };

  test('names that differ only by capitalization are rejected', async () => {
    const c = await attempt({ players: 'Alice\nalice\nBob' });
    assert.match(toastText(c), /duplicate/i);
    assert.ok(c.$('gen-results-container').classList.contains('hidden'));
  });
  test('names reserved for byes are rejected', async () => {
    const c = await attempt({ players: 'Alice\n~BYE 1\nBob' });
    assert.match(toastText(c), /reserved/i);
  });
  test('fewer than two players is rejected', async () => {
    const c = await attempt({ players: 'Alice' });
    assert.ok(c.$('gen-results-container').classList.contains('hidden'));
  });

  test('HTML in player names is shown as text and never becomes markup', async () => {
    const evil = ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', '<b>bold</b>', 'a&amp;b'];
    const host = await boot();
    const imgsBefore = host.document.querySelectorAll('img').length;
    const scriptsBefore = host.document.querySelectorAll('script').length;
    const { listPost, resultsPost } = await hostDraw(host, { players: evil.join('\n') + '\nPlain' });
    assert.equal(host.document.querySelectorAll('img').length, imgsBefore);
    assert.equal(host.document.querySelectorAll('script').length, scriptsBefore);
    assert.equal(host.document.querySelectorAll('#proof-table-body b, #res-preview b, #gen-preview b').length, 0);
    const rows = [...host.document.querySelectorAll('#proof-table-body tr td:nth-child(2)')].map(td => td.textContent);
    for (const n of evil) assert.ok(rows.includes(n), `${n} should appear as plain text`);
    const player = await verifierFrom([listPost, resultsPost]);
    const { banner } = await runVerify(player);
    assert.match(banner, /VERIFIED/);
    assert.equal(player.document.querySelectorAll('img').length, imgsBefore);
    assert.equal(player.document.querySelectorAll('script').length, scriptsBefore);
  });

  test('the sample button fills the form with something that generates', async () => {
    const c = await boot();
    c.$('btn-load-sample').click();
    assert.ok(c.$('gen-players').value.split('\n').length >= 4);
    await fetchDrand(c);
    await generate(c);
    assert.ok(c.$('plain-text-output').value.includes(' vs '));
  });
});

// ---------------------------------------------------------------------------------------------
describe('remembered options', () => {
  test('bye limit, FCFS share and output options are saved and restored', async () => {
    const a = await boot();
    a.$('opt-bye-cap').value = '0.10';
    a.$('opt-bye-cap').dispatchEvent(new a.window.Event('change'));
    a.$('opt-fcfs').value = '0.625';
    a.$('opt-fcfs').dispatchEvent(new a.window.Event('change'));
    a.$('opt-at').checked = true;
    a.$('opt-at').dispatchEvent(new a.window.Event('change'));
    const saved = JSON.parse(a.window.localStorage.getItem('pp-options'));
    assert.equal(saved.byeCap, '0.10');
    assert.equal(saved.fcfs, 0.625);
    assert.equal(saved.at, true);

    const b = await boot({ storage: { 'pp-options': a.window.localStorage.getItem('pp-options') } });
    assert.equal(b.$('opt-bye-cap').value, '0.10');
    assert.equal(b.$('opt-fcfs').value, '0.625');
    assert.equal(b.$('opt-at').checked, true);
  });

  test('saved values that are not real options are ignored', async () => {
    const c = await boot({ storage: { 'pp-options': JSON.stringify({ byeCap: 'bogus', fcfs: 5, pad: 'yes' }) } });
    assert.equal(c.$('opt-bye-cap').value, 'half-minus-one');
    assert.equal(c.$('opt-fcfs').value, '1');
    assert.equal(c.$('opt-pad').checked, true);
  });

  test('corrupt or blocked storage does not stop the page loading', async () => {
    assert.ok((await boot({ storage: { 'pp-options': '{not json' } })).$('btn-generate'));
    assert.ok((await boot({ storageBlocked: true })).$('btn-generate'));
  });
});

// ---------------------------------------------------------------------------------------------
describe('themes', () => {
  const rootOf = c => c.document.documentElement;
  const IDS = ['light', 'dark', 'ember', 'glacier', 'rose', 'forest', 'violet'];
  const DARK = new Set(['dark', 'ember', 'forest', 'violet']);
  const pick = (c, id) => { c.$('btn-theme-toggle').click(); c.$('theme-menu').querySelector(`[data-theme="${id}"]`).click(); };

  test('seven themes are offered', async () => {
    const c = await boot();
    assert.deepEqual([...c.document.querySelectorAll('#theme-menu [data-theme]')].map(b => b.dataset.theme), IDS);
  });

  test('each theme sets the right classes and is remembered', async () => {
    const c = await boot();
    for (const id of IDS) {
      pick(c, id);
      assert.equal(rootOf(c).classList.contains('dark'), DARK.has(id), `${id} dark flag`);
      assert.equal(rootOf(c).getAttribute('data-theme'), id === 'light' || id === 'dark' ? null : id, `${id} attribute`);
      assert.equal(c.window.localStorage.getItem('pp-theme'), id);
      assert.ok(c.$('theme-menu').classList.contains('hidden'), 'menu closes after a pick');
    }
  });

  test('the saved theme is applied on load, including old light/dark values', async () => {
    for (const id of IDS) {
      const c = await boot({ storage: { 'pp-theme': id } });
      assert.equal(rootOf(c).classList.contains('dark'), DARK.has(id), id);
    }
    assert.equal(rootOf(await boot({ storage: { 'pp-theme': 'nonsense' } })).classList.contains('dark'), false);
  });

  test('every colour theme defines the full palette', async () => {
    const html = require('node:fs').readFileSync(H.HTML_PATH, 'utf8');
    const need = ['--white', '--pp-cream', '--pp-border', '--pp-blue', '--pp-red', '--pp-red-dark', '--pp-blue-light',
      ...[50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].flatMap(n => [`--slate-${n}`, `--blue-${n}`])];
    for (const id of IDS.slice(2)) {
      const block = html.match(new RegExp(`html\\[data-theme="${id}"\\]\\s*\\{([^}]*)\\}`))?.[1] || '';
      for (const v of need) assert.ok(block.includes(v + ':'), `${id} is missing ${v}`);
    }
  });

  test('the menu opens, closes on Escape and outside clicks, and moves with the arrow keys', async () => {
    const c = await boot();
    const btn = c.$('btn-theme-toggle'), menu = c.$('theme-menu');
    btn.click();
    assert.equal(btn.getAttribute('aria-expanded'), 'true');
    assert.ok(!menu.classList.contains('hidden'));
    const items = [...menu.querySelectorAll('[data-theme]')];
    items[0].focus();
    menu.dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    assert.equal(c.document.activeElement, items[1]);
    menu.dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.ok(menu.classList.contains('hidden'));
    btn.click();
    c.document.body.click();
    assert.ok(menu.classList.contains('hidden'));
  });
});

// ---------------------------------------------------------------------------------------------
describe('announcement helper', () => {
  const setPicker = (c, date, hour = '12', minute = '30') => {
    for (const [id, v] of [['tp-date', date], ['tp-hour', hour], ['tp-minute', minute]]) {
      c.$(id).value = v;
      c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true }));
      c.$(id).dispatchEvent(new c.window.Event('change', { bubbles: true }));
    }
  };
  test('a chosen date becomes the matching UTC timestamp', async () => {
    const c = await boot();
    setPicker(c, '2030-01-01');
    assert.equal(c.$('tp-output').textContent, String(Date.UTC(2030, 0, 1, 12, 30) / 1000));
  });
  test('a date from before drand existed is treated as invalid and does not throw', async () => {
    const c = await boot();
    const errors = [];
    c.window.addEventListener('error', e => errors.push(e.message));
    setPicker(c, '1999-01-01');
    assert.equal(c.$('tp-output').textContent, '—');
    assert.deepEqual(errors, []);
  });
  test('the default draw time is the next full hour, at least 10 minutes away, and moves on until it is used', async () => {
    const hour = Date.UTC(2030, 0, 1, 12) , shown = c => Number(c.$('tp-output').textContent) * 1000, clock = (c, ms) => c.window.eval(`Date.now = () => ${ms}`), tick = () => new Promise(r => setTimeout(r, 1100));
    const c0 = await boot(), t = shown(c0); assert.equal(t % 3600e3, 0); assert.ok(t - Date.now() > 9 * 60e3 && t - Date.now() <= 70 * 60e3, new Date(t).toUTCString());
    const fresh = async ms => { const c = await boot(); clock(c, ms); await tick(); await H.newDraw(c); return c; };
    for (const [minute, ahead] of [[0, 1], [1, 1], [49, 1], [50, 1], [51, 2], [59, 2]]) { const c = await fresh(hour + minute * 60e3); assert.equal(shown(c), hour + ahead * 3600e3, `at ${minute} past`); }
    // Left open, it moves on
    const c = await fresh(hour + 5 * 60e3); clock(c, hour + 52 * 60e3); await tick(); assert.equal(shown(c), hour + 2 * 3600e3);
    // Once it was copied, used or chosen, it stays
    for (const use of [x => x.$('btn-tp-use').click(), x => x.$('btn-copy-announcement').click(), x => x.$('btn-copy-timestamp').click(), x => setPicker(x, '2030-01-01', '13', '0')]) {
      const x = await fresh(hour + 5 * 60e3); use(x); clock(x, hour + 52 * 60e3); await tick(); assert.equal(shown(x), hour + 3600e3, String(use));
    }
  });
});

describe('substitutes, awkward names and lookalikes', () => {
  const { boot, hostDraw, runVerify, verifierFrom, page } = H;
  const ten = 'A1\nB2\nC3\nD4\nE5\nF6\nG7\nH8\nI9\nJ10';
  const hosted = async (setup) => hostDraw(await boot(), setup);
  const verify = async (posts, mutate) => runVerify(await verifierFrom(posts, mutate));

  test('an altered or reordered substitute list is a mismatch; a missing one is not VERIFIED', async () => {
    const d = await hosted({ players: ten, cap: '0' });
    assert.match((await verify([d.listPost, d.resultsPost])).banner, /VERIFIED/);
    for (const bad of [d.resultsPost.replace('1\\. I9', '1\\. Mallory'), d.resultsPost.replace('1\\. I9', '1\\. J10').replace('2\\. J10', '2\\. I9')]) {
      assert.notEqual(bad, d.resultsPost);
      assert.match((await verify([d.listPost, bad])).banner, /MISMATCH/);
    }
    const none = await verify([d.listPost, d.resultsPost], v => { v.$('ver-subs').value = ''; });
    assert.match(none.banner, /Substitutes Not Checked/);
  });

  for (const fmt of ['md', 'bb']) {
    test(`${fmt}: awkward names, playing or substitute, verify`, async () => {
      for (const name of ['Red vs Blue', 'The Fingerprint', '`tick`', '**Star**']) {
        for (const players of [`A\nB\nC\n${name}`, `A\nB\nC\nD\n${name}`]) {
          const d = await hosted({ players, cap: '0', fmt });
          const r = await verify([d.listPost, d.resultsPost]);
          assert.match(r.banner, /VERIFIED/, `${players} ${r.toast}`);
        }
      }
    });
  }

  test('lookalike names count as duplicates', async () => {
    const c = await boot();
    for (const pair of [['Bob', 'Bob\u2060'], ['Zo\u00eb', 'Zoe\u0308']])
      assert.equal(page(c).call('findDuplicateNames', [], pair).length, 1);
  });

  test('a verified result still tells the player to check when the list was posted', async () => {
    const d = await hosted({ players: ten });
    assert.match((await verify([d.listPost, d.resultsPost])).banner, /posted before the draw time/);
  });
});

describe('queued actions, bracketed names and Generate tab wording', () => {
  test('a failing list-post copy cannot unlock results generated while it was pending', async () => {
    const c = await H.boot();
    H.fillGenerate(c, { players: 'A\nB\nC\nD' });
    await H.fetchDrand(c);
    let n = 0;
    c.window.navigator.clipboard.writeText = async () => { if (n++ === 0) { await H.sleep(200); throw new Error('denied'); } };
    c.$('btn-copy-listpost').click();
    await H.sleep(20);
    await H.generate(c);
    await H.sleep(300);
    assert.equal(c.$('btn-new-commitment').classList.contains('hidden'), false, 'inputs stay locked');
  });

  test('names in round brackets verify', async () => {
    for (const name of ['(Cy)', '(@Cy)', '@(Cy)']) {
      const d = await H.hostDraw(await H.boot(), { players: `A\nB\nC\n${name}` });
      const r = await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]));
      assert.match(r.banner, /VERIFIED/, `${name} ${r.toast}`);
    }
  });

  test('the two player counters are worded alike and the seeded hint fits in short lines', async () => {
    const c = await H.boot();
    assert.equal(c.$('seeded-count-badge').textContent, '0 seeded');
    assert.equal(c.$('player-count-badge').textContent, '0 unseeded');
    for (const line of c.$('gen-seeded').placeholder.split('\n')) assert.ok(line.length <= 32, line);
  });
});

describe('substitutes marked as used', () => {
  test('a host marking a used substitute on the post does not break verification', async () => {
    const d = await H.hostDraw(await H.boot(), { players: 'A1\nB2\nC3\nD4\nE5\nF6\nG7\nH8\nI9\nJ10', cap: '0' });
    assert.match(d.resultsPost, /Mark the substitute as used on the post/);
    for (const [from, to] of [['1\\. I9', '1\\. ~~I9~~'], ['1\\. I9', '1\\. I9 (used)'], ['1\\. I9', '~~1\\. I9~~'], ['1\\. I9', '1\\. ~~I9 (used)~~'], ['1\\. I9', '1\\. ~~I9~~ (used)'], ['1\\. I9', '1\\. I9 (substituted in)'], ['1\\. I9', '1\\. ~~I9~~ (Subbed In)']]) {
      const edited = d.resultsPost.replace(from, to);
      assert.notEqual(edited, d.resultsPost);
      const r = await H.runVerify(await H.verifierFrom([d.listPost, edited]));
      assert.match(r.banner, /VERIFIED/, `${to} ${r.toast}`);
    }
  });

  test('BBCode strikethrough marks verify too', async () => {
    const d = await H.hostDraw(await H.boot(), { players: 'A1\nB2\nC3\nD4\nE5\nF6\nG7\nH8\nI9\nJ10', cap: '0', fmt: 'bb' });
    for (const to of ['1. [s]I9[/s]', '[s]1. I9[/s]', '1. [s]I9[/s] (used)']) {
      const edited = d.resultsPost.replace('1. I9', to);
      assert.notEqual(edited, d.resultsPost);
      const r = await H.runVerify(await H.verifierFrom([d.listPost, edited]));
      assert.match(r.banner, /VERIFIED/, `${to} ${r.toast}`);
    }
  });
});

describe('event names and name converter', () => {
  test('community and tournament names appear in both posts and still verify', async () => {
    for (const fmt of ['md', 'bb']) {
      const c = await H.boot();
      c.$('gen-community').value = 'Perfect';
      c.$('gen-tournament').value = 'Red vs Blue Cup';
      const d = await H.hostDraw(c, { players: 'A\nB\nC\nD', fmt });
      for (const post of [d.listPost, d.resultsPost]) assert.match(post, /Red vs Blue Cup/);
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]))).banner, /VERIFIED/);
    }
  });

  test('a post changes format both ways, still verifies, and the four optional fields show in it', async () => {
    for (const fmt of ['md', 'bb']) {
      const c = await H.boot();
      const fields = { community: 'Perfect', tournament: 'Winter Cup', round: '3', author: 'Jak_il' };
      for (const [k, v] of Object.entries(fields)) c.$('gen-' + k).value = v;
      const d = await H.hostDraw(c, { players: 'A_1\nB*2\n[b]C\nD', fmt });
      for (const post of [d.listPost, d.resultsPost]) for (const label of ['Community', 'Tournament', 'Round', 'Author']) assert.ok(post.includes(label + ':'), label);
      const convert = H.page(c).get('convertPost');
      const posts = [d.listPost, d.resultsPost].map(p => convert(p, [], []).text);
      assert.match(posts[1], fmt === 'md' ? /\[QUOTE\]/ : /^> /m);
      const r = await H.runVerify(await H.verifierFrom(posts));
      assert.match(r.banner, /VERIFIED/, `${fmt} ${r.toast}\n${posts.join('\n')}`);
    }
  });
});

describe('name converter tab', () => {
  test('converts as you type, swaps format and names, lists the changes and numbers the name boxes', async () => {
    const c = await H.boot();
    const type = (id, v) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); };
    type('names-forum', 'Ann\nBob'); type('names-discord', 'annie\nbobby');
    type('names-input', '> annie vs Cy\n\n- annie');
    assert.equal(c.$('names-output').value, '[QUOTE]\nAnn vs Cy\n[/QUOTE]\n\n[LIST]\n[*]Ann\n[/LIST]\n\n[B]Name conversions:[/B]\n\n[LIST]\n[*]annie → Ann\n[/LIST]');
    assert.match(c.$('names-status').textContent, /^1 name converted\./);
    type('names-input', '[B]Ann[/B] vs Bob');
    assert.equal(c.$('names-output').value, '**annie** vs bobby\n\n**Name conversions:**\n\n- Ann → annie\n- Bob → bobby');
    assert.match(c.$('names-status').textContent, /^2 names converted\./);
    for (const id of ['names-forum', 'names-discord']) assert.ok(c.$(id).parentNode.querySelector('.line-gutter'), id);
  });
});

describe('name change list', () => {
  test('is alphabetical by the name on the left, not by order of mention', async () => {
    const f = H.page(await H.boot()).get('convertPost');
    const out = f('zed vs Bob\namy10 vs amy2', ['zed', 'Bob', 'amy10', 'amy2'], ['Z', 'B', 'A10', 'A2']).text;
    assert.deepEqual([...out.matchAll(/\[\*\](\S+) →/g)].map(m => m[1]), ['amy2', 'amy10', 'Bob', 'zed']);
  });
});

describe('name converter layout helpers', () => {
  test('shows the direction, never overwrites saved names with the sample, and clears them only on a second click', async () => {
    const c = await H.boot();
    const click = id => c.$(id).click();
    click('btn-names-sample');
    assert.equal(c.$('names-direction').textContent, 'Discord → Forum');
    assert.match(c.$('names-output').value, /AshKetchum vs GaryOak/);
    c.$('names-forum').value = 'Mine';
    click('btn-names-sample');
    assert.equal(c.$('names-forum').value, 'Mine');
    click('btn-names-clear');
    assert.equal(c.$('names-forum').value, 'Mine');
    click('btn-names-clear');
    assert.equal(c.$('names-forum').value, '');
    click('btn-post-clear');
    assert.equal(c.$('names-output').value, '');
    assert.ok(c.$('names-direction').classList.contains('hidden'));
  });
});

describe('converter boundaries and parser edge cases', () => {
  test('a name inside a longer username is left alone, but sentence punctuation is fine', async () => {
    const f = H.page(await H.boot()).get('convertPost');
    const out = f('Ann_99 vs Ann-Marie, Ann.b, x.Ann and Ann.', ['Ann'], ['Zed']).text.split('\n')[0];
    assert.equal(out, 'Ann_99 vs Ann-Marie, Ann.b, x.Ann and Zed.');
  });

  test('text after [/QUOTE] on the same line stays outside the quote', async () => {
    const f = H.page(await H.boot()).get('convertPost');
    assert.equal(f('[QUOTE]\nA vs B[/QUOTE] good luck\n[B]after[/B]', [], []).text, '> A vs B\n good luck  \n**after**');
  });

  test('untagged pairings are kept when a name starts like a label', async () => {
    const P = H.page(await H.boot());
    const lines = ['List King vs Cy', 'Check Mate vs Bob', 'The Final Boss vs Dee'];
    assert.deepEqual(H.plain(P.call('parsePost', ['Pairings', ...lines].join('\n')).pairings), lines);
  });
});

describe('event names and version', () => {
  const fields = { community: 'Per*fect `x`', tournament: 'Winter [B]Cup', round: '1' };
  const hosted = async fmt => {
    const c = await H.boot();
    for (const [k, v] of Object.entries(fields)) c.$('gen-' + k).value = v;
    return { c, d: await H.hostDraw(c, { players: 'A\nB\nC\nD', fmt }) };
  };
  const verify = async (posts, mutate) => H.runVerify(await H.verifierFrom(posts, mutate));

  test('event names are fingerprinted, read back from both formats, and locked with the draw', async () => {
    for (const fmt of ['md', 'bb']) {
      const { c, d } = await hosted(fmt);
      for (const k of Object.keys(fields)) assert.equal(c.$('gen-' + k).disabled, true, k);
      const v = await H.verifierFrom([d.listPost, d.resultsPost]);
      for (const [k, want] of Object.entries(fields)) assert.equal(v.$('ver-' + k).value, want, `${fmt} ${k}`);
      assert.match((await H.runVerify(v)).banner, /VERIFIED/);
      for (const k of Object.keys(fields)) {
        const r = await verify([d.listPost, d.resultsPost], x => { x.$('ver-' + k).value = 'changed'; });
        assert.doesNotMatch(r.banner, /VERIFIED/, `${fmt} changed ${k}`);
      }
    }
  });

  test('a results post relabelled after the list post is flagged', async () => {
    const { d } = await hosted('md');
    const v = await H.verifierFrom([d.listPost, d.resultsPost.replace(/(Round:\*\*) 1/, '$1 2')]);
    assert.match(v.$('toast').textContent, /different round/);
  });

  test('a post from newer version is refused rather than reported as a mismatch', async () => {
    const { d } = await hosted('md');
    const v = await H.verifierFrom([d.listPost.replace(/(Version:\*\*) 2/, '$1 3')]);
    assert.match(v.$('toast').textContent, /newer version/);
  });
});

describe('bracket picture', () => {
  const draw = async setup => { const c = await H.boot(); await H.hostDraw(c, setup); return c; };
  const texts = c => [...c.$('bracket-view').querySelectorAll('svg > text')].map(t => t.firstChild.textContent);

  test('shows every entrant, carries byes into round two and keeps hostile names as text', async () => {
    const c = await draw({ players: 'A\nB\nC\nD\n<img src=x>\nF' });
    const all = texts(c);
    assert.equal(c.$('bracket-section').classList.contains('hidden'), false);
    assert.equal(all.filter(t => t === '~BYE 1' || t === '~BYE 2').length, 2);
    assert.equal(all.filter(t => ['A', 'B', 'C', 'D', '<img src=x>', 'F'].includes(t)).length, 8, 'six entrants, two of them shown again in round two');
    assert.equal(c.$('bracket-view').querySelector('img'), null);
    assert.ok(all.includes('Round 1') && all.includes('Round 2') && all.includes('Final'));
  });

  test('works for two players and is hidden for a bracket that is not padded', async () => {
    assert.ok(texts(await draw({ players: 'A\nB' })).includes('Final'));
    const c = await draw({ players: 'A\nB\nC', pad: false });
    assert.ok(c.$('bracket-section').classList.contains('hidden'));
  });
});

describe('disagreeing posts and unexpected errors', () => {
  test('a relabelled results post never gets a green VERIFIED', async () => {
    const c = await H.boot();
    c.$('gen-round').value = '1';
    const d = await H.hostDraw(c, { players: 'A\nB\nC\nD' });
    const edited = d.resultsPost.replace(/(Round:\*\*) 1/, '$1 2');
    assert.notEqual(edited, d.resultsPost);
    const r = await H.runVerify(await H.verifierFrom([d.listPost, edited]));
    assert.match(r.banner, /Posts Disagree/);
    assert.doesNotMatch(r.banner, /VERIFIED/);
  });

  test('an unexpected error while copying is reported, not swallowed', async () => {
    const c = await H.boot();
    H.fillGenerate(c, { players: 'A\nB\nC\nD' });
    await H.fetchDrand(c);
    const logged = [];
    c.window.console.error = e => logged.push(e);
    c.window.eval("parsePlayers = () => { throw new Error('boom'); }");
    c.$('btn-copy-listpost').click();
    await H.waitFor(() => /Something went wrong/.test(H.toastText(c)), { message: 'error toast' });
    assert.equal(logged.length, 1);
  });
});

describe('decorative icons', () => {
  test('every inline icon is hidden from screen readers', async () => {
    const c = await H.boot();
    for (const svg of c.document.querySelectorAll('svg')) assert.equal(svg.getAttribute('aria-hidden'), 'true', svg.outerHTML.slice(0, 80));
  });
});

describe('fingerprint order', () => {
  test('the list fingerprint is never read from the policy line, whichever comes first', async () => {
    const P = H.page(await H.boot()), a = 'a'.repeat(64), b = 'b'.repeat(64);
    const lines = [`Draw policy fingerprint: ${b}`, `List fingerprint: ${a}`];
    for (const post of [lines, [...lines].reverse()]) {
      const r = P.call('parsePost', post.join('\n'));
      assert.equal(r.hash, a);
      assert.equal(r.policyHash, b);
    }
    assert.ok(!P.call('parsePost', lines[0]).hash, 'a policy line alone gives no list fingerprint');
  });
});

describe('device language and copy messages', () => {
  test('the draw is the same whatever the device language sorts like', async () => {
    const c = await H.boot(), names = Array.from({ length: 128 }, (_, i) => 'P' + i);
    const draws = async () => {
      const all = [];
      for (const d of '0123456789') all.push(await H.page(c).plain('computeDeterministicPairings', d.repeat(64), [], names, { pad: true, byeCap: 'half-minus-one', fcfs: 0.625 }));
      for (const d of '0123456789') all.push(await H.page(c).plain('computeDeterministicPairings', d.repeat(64), [], names, { pad: false }));
      return JSON.stringify(all.map(r => r.pairs));
    };
    const before = await draws();
    // Danish sorts "aa" after "z"
    c.window.eval("{ const da = new Intl.Collator('da-DK'); String.prototype.localeCompare = function (o) { return da.compare(String(this), String(o)); }; }");
    assert.equal(await draws(), before);
  });

  test('copying the guide shows one message', async () => {
    const c = await H.boot(), seen = [];
    const show = c.window.showToast;
    c.window.showToast = (m, t) => { seen.push(m); show(m, t); };
    c.$('btn-copy-guide').click();
    await H.waitFor(() => seen.length, { message: 'toast' });
    await H.sleep(30);
    assert.equal(seen.length, 1, seen.join(' | '));
    assert.match(seen[0], /Calculation guide copied/);
  });
});

describe('the player list post is the commitment', () => {
  const drand = ({ round }) => require('node:crypto').createHash('sha256').update('r' + round).digest('hex');
  const draw = async extra => H.hostDraw(await H.boot({ drand }), { players: 'Ann\nBo\nCy\nDee\nEve', cap: '0', ...extra });
  const reader = posts => H.verifierFrom(posts, null, { drand });
  const check = async v => (await H.runVerify(v)).banner;
  const fill = (v, text) => { v.$('ver-paste').value = text; v.$('btn-fill-post').click(); };

  test('a draw redone after the list was posted never verifies, in either paste order', async () => {
    const first = await draw({});
    for (const extra of [{ ts: String(Number(H.TS) + 30) }, { cap: 'half-minus-one' }]) {
      const redone = await draw(extra);
      for (const posts of [[first.listPost, redone.resultsPost], [redone.resultsPost, first.listPost]]) {
        const banner = await check(await reader(posts));
        assert.match(banner, /MISMATCH/, JSON.stringify(extra));
      }
    }
  });

  test('a setting that differs between the posts is never green, even when the pairings come out the same', async () => {
    const d = await draw({});
    const edited = d.resultsPost.replace(/(First-Come-First-Serve percentage:\*\*) 100%/, '$1 0%');
    assert.notEqual(edited, d.resultsPost);
    for (const posts of [[d.listPost, edited], [edited, d.listPost]]) {
      const banner = await check(await reader(posts));
      assert.match(banner, /Posts Disagree/);
      assert.doesNotMatch(banner, /VERIFIED/);
    }
  });

  test('a pairings post filled after the list post is checked against it, not over it', async () => {
    const first = await draw({});
    const redone = await draw({ ts: String(Number(H.TS) + 30) });
    const v = await reader([first.listPost]);
    fill(v, redone.resultsPost);
    assert.equal(v.$('ver-timestamp').value, H.TS);
    assert.match(H.toastText(v), /values were kept/);
    assert.match(await check(v), /MISMATCH/);
    fill(v, first.resultsPost);
    assert.match(await check(v), /VERIFIED/, 'the honest pairings post still passes');
  });

  test('a lone pairings post is not a green pass', async () => {
    const d = await draw({});
    const v = await reader([]);
    v.$('ver-players').value = 'Ann\nBo\nCy\nDee\nEve';
    fill(v, d.resultsPost);
    const banner = await check(v);
    assert.match(banner, /Now Check The List Post/);
    assert.doesNotMatch(banner, /VERIFIED/);
  });

  test('typing both fingerprints from the list post by hand also counts', async () => {
    const d = await draw({});
    const v = await reader([]);
    v.$('ver-players').value = 'Ann\nBo\nCy\nDee\nEve';
    fill(v, d.resultsPost);
    for (const id of ['ver-listhash', 'ver-policyhash']) {
      assert.match(await check(v), /Now Check The List Post/, 'one typed fingerprint is not enough');
      v.$(id).dispatchEvent(new v.window.Event('input', { bubbles: true }));
    }
    assert.match(await check(v), /VERIFIED/);
  });

  test('a later draw pasted whole is not compared with an earlier one', async () => {
    const one = await draw({});
    const two = await draw({ ts: String(Number(H.TS) + 30) });
    const v = await reader([]);
    fill(v, one.resultsPost);
    fill(v, one.listPost);
    fill(v, [two.listPost, two.resultsPost].join('\n\n'));
    assert.doesNotMatch(H.toastText(v), /different/);
    assert.match(await check(v), /VERIFIED/);
  });

  test('the fingerprint box of a list post, pasted alone, does not block the rest of the pairings post', async () => {
    const d = await draw({});
    const box = d.listPost.split('\n').filter(l => /fingerprint of this list|^> Draw policy fingerprint/i.test(l)).join('\n');
    const v = await reader([]);
    v.$('ver-players').value = 'Ann\nBo\nCy\nDee\nEve';
    fill(v, box);
    fill(v, d.resultsPost);
    assert.equal(v.$('ver-timestamp').value, H.TS);
    assert.match(await check(v), /VERIFIED/);
  });

  test('a list post with a note under its heading is still the list post', async () => {
    const d = await draw({});
    const noted = d.listPost.replace('## Final player list\n', '## Final player list\n\nGood luck everyone!\n');
    assert.notEqual(noted, d.listPost);
    assert.match(await check(await reader([noted, d.resultsPost])), /VERIFIED/);
  });
});

describe('posts copied as they appear on screen', () => {
  // What selecting a rendered post gives: no markdown, and no bullets or numbers on list entries
  const rendered = md => md.split('\n').map(l => l.replace(/^> ?/, '').replace(/ {2,}$/, '').replace(/^#+ /, '').replace(/^(?:- |\d+\. )/, '')
    .replace(/\*\*/g, '').replace(/`/g, '').replace(/\[([^\]\\]*)\]\([^)]*\)/g, '$1').replace(/\\([\\`*_\[\]<>~#+\-.)])/g, '$1')).join('\n');

  test('fill both lists and verify, including a name containing "vs" and a substitute', async () => {
    const d = await H.hostDraw(await H.boot(), { seeded: 'Alice\nBob', players: 'Charlie\nRed vs Blue\nEve', cap: '0' });
    const v = await H.verifierFrom([rendered(d.listPost), rendered(d.resultsPost)]);
    assert.equal(v.$('ver-seeded').value, 'Alice\nBob');
    assert.equal(v.$('ver-players').value, 'Charlie\nRed vs Blue\nEve');
    assert.match((await H.runVerify(v)).banner, /VERIFIED/);
  });

  test('bullets that some browsers add when copying a list are not part of the names', async () => {
    const d = await H.hostDraw(await H.boot(), { seeded: 'Alice\nBob', players: 'Charlie\nDiana\nEve' });
    const bulleted = d.listPost.split('\n').map(l => l.replace(/^(?:- |\d+\. )/, '\t\u2022\t')).join('\n');
    const v = await H.verifierFrom([rendered(bulleted), rendered(d.resultsPost)]);
    assert.equal(v.$('ver-seeded').value, 'Alice\nBob');
    assert.equal(v.$('ver-players').value, 'Charlie\nDiana\nEve');
    assert.match((await H.runVerify(v)).banner, /VERIFIED/);
  });

  test('a list that cannot be read is reported and leaves the boxes alone', async () => {
    const v = await H.boot();
    v.$('ver-players').value = 'Keep\nThese';
    v.$('ver-paste').value = `Seeded players (in seed order)\n\nUnseeded players\n\nSHA-256 fingerprint of this list: ${'a'.repeat(64)}`;
    v.$('btn-fill-post').click();
    assert.equal(v.$('ver-players').value, 'Keep\nThese');
    assert.match(H.toastText(v), /player names/);
  });
});

describe('the lock and old results', () => {
  test('the Announcement tab cannot change a locked draw time', async () => {
    const c = await H.boot();
    H.fillGenerate(c, { players: 'A\nB\nC\nD' });
    await H.copyThrough(c, 'btn-copy-listpost');
    c.$('btn-tp-use').click();
    assert.equal(c.$('gen-timestamp').value, H.TS);
    assert.match(H.toastText(c), /locked/);
  });

  test('a result is cleared as soon as the form changes, even mid-check', async () => {
    const d = await H.hostDraw(await H.boot(), { players: 'A\nB\nC\nD' });
    let wait = 0;
    const v = await H.verifierFrom([d.listPost, d.resultsPost], null, { drand: async () => { await H.sleep(wait); return H.SEED; } });
    const changes = {
      'filling another post': () => v.$('btn-fill-post').click(),
      'typing pairings': () => v.$('ver-claimed').dispatchEvent(new v.window.Event('input', { bubbles: true })),
      'changing a setting': () => v.$('ver-fcfs').dispatchEvent(new v.window.Event('change', { bubbles: true }))
    };
    for (const [what, change] of Object.entries(changes)) {
      await H.runVerify(v);
      assert.ok(H.resultVisible(v), what);
      change();
      assert.ok(!H.resultVisible(v), what);
    }
    wait = 200;
    v.$('btn-verify').click();
    await H.sleep(40);
    v.$('btn-clear-verify').click();
    await H.waitFor(() => !v.$('btn-verify').disabled, { message: 'verify to finish' });
    assert.ok(!H.resultVisible(v), 'no result for a form that was cleared while checking');
  });
});

describe('names that would ping a whole Discord server', () => {
  const players = 'everyone\nHere\nhere we go\nHereticKing\nBob\nAnn';
  const tickAt = c => { c.$('opt-at').checked = true; c.$('opt-at').dispatchEvent(new c.window.Event('change')); };

  test('the @ option skips them, keeps every other @, and both old and new posts verify', async () => {
    for (const fmt of ['md', 'bb']) {
      const c = await H.boot();
      tickAt(c);
      const d = await H.hostDraw(c, { players, fmt });
      const lines = c.$('plain-text-output').value;
      assert.doesNotMatch(d.listPost + d.resultsPost + lines, /@(everyone|here)\b/i);
      for (const name of ['@HereticKing', '@Bob', '@Ann']) assert.ok(lines.includes(name), name);
      assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]))).banner, /VERIFIED/, fmt);
      const old = lines.replace(/(^|\] | vs )(everyone|here)\b/gim, '$1@$2');
      assert.match(old, /@everyone/);
      const v = await H.verifierFrom([d.listPost, d.resultsPost], x => { x.$('ver-claimed').value = old; });
      assert.match((await H.runVerify(v)).banner, /VERIFIED/, fmt + ' old post');
    }
  });

  test('a name typed with the @ is refused before the list can be posted, but the Verify tab still takes it', async () => {
    for (const name of ['@everyone', '@Here', 'hi @here now']) {
      const c = await H.boot();
      H.fillGenerate(c, { players: `Bob\n${name}` });
      c.$('btn-copy-listpost').click();
      await H.sleep(50);
      assert.match(H.toastText(c), /whole Discord server/, name);
      assert.equal(c.copied.length, 0, name);
      assert.equal(c.$('gen-players').disabled, false, 'not locked');
    }
    const c = await H.boot();
    H.fillGenerate(c, { players: 'Bob\n@hereford' });
    assert.ok(await H.copyThrough(c, 'btn-copy-listpost'));
    c.$('ver-timestamp').value = H.TS;
    c.$('ver-players').value = 'Bob\n@everyone';
    c.$('ver-claimed').value = 'Bob vs @everyone';
    assert.equal(H.page(c).call('inputError', 'ver'), '');
  });
});

describe('smaller fixes', () => {
  test('seeded players are listed as seeded in the proof table', async () => {
    const c = await H.boot();
    await H.hostDraw(c, { seeded: 'Alice\nBob', players: 'Cy\nDee' });
    const rows = [...c.document.querySelectorAll('#proof-table-body tr')].map(r => [r.children[1].textContent, r.children[4].textContent]);
    assert.deepEqual(rows.filter(r => r[1] === 'Seeded').map(r => r[0]), ['Alice', 'Bob']);
    assert.equal(rows.length, 6, 'four players, then the placement hash of the two unseeded ones');
  });

  test('announcing a time in the past warns, and the warning stays', async () => {
    const c = await H.boot();
    c.$('tp-date').value = '2024-01-01';
    c.$('tp-date').dispatchEvent(new c.window.Event('input'));
    c.$('btn-copy-announcement').click();
    await H.sleep(50);
    assert.equal(c.copied.length, 1);
    assert.match(H.toastText(c), /already passed/);
  });

  test('Load Sample never replaces a typed list', async () => {
    for (const id of ['gen-seeded', 'gen-players']) {
      const c = await H.boot();
      c.$(id).value = 'My Player';
      c.$('btn-load-sample').click();
      assert.equal(c.$(id).value, 'My Player');
      assert.match(H.toastText(c), /Clear both player boxes/);
    }
  });

  test('"Bob" and "@Bob" cannot both enter, but the Verify tab still accepts a published pair', async () => {
    const c = await H.boot();
    H.fillGenerate(c, { seeded: 'Bob', players: '@bob\nCy' });
    c.$('btn-copy-listpost').click();
    await H.sleep(50);
    assert.match(H.toastText(c), /Duplicate/);
    assert.equal(c.copied.length, 0);
    assert.equal(H.page(c).call('findDuplicateNames', ['Bob'], ['@Bob']).length, 0);
  });

  test('boxes for names switch off autocorrect and automatic capitals', async () => {
    const c = await H.boot();
    for (const id of ['gen-seeded', 'gen-players', 'gen-author', 'ver-seeded', 'ver-players', 'ver-claimed', 'ver-subs', 'names-discord', 'names-forum'])
      for (const a of ['autocorrect', 'autocapitalize']) assert.equal(c.$(id).getAttribute(a), 'off', `${id} ${a}`);
    for (const id of ['gen-community', 'gen-tournament', 'gen-round']) assert.equal(c.$(id).getAttribute('autocorrect'), 'off', id);
  });

  test('copying a post that is too long for Discord says so, and BBCode does not mention Discord', async () => {
    for (const [fmt, count] of [['md', 60], ['bb', 60], ['md', 4]]) {
      const c = await H.boot();
      await H.hostDraw(c, { players: Array.from({ length: count }, (_, i) => 'Player Number ' + i).join('\n'), fmt });
      c.$('btn-copy-results').click();
      await H.sleep(50);
      const long = fmt === 'md' && c.copied.at(-1).length > 2000;
      if (count === 60) assert.ok(c.copied.at(-1).length > 2000);
      assert.equal(/Discord allows 2,000/.test(H.toastText(c)), long, `${fmt} ${count}`);
    }
  });

  test('web addresses are written plainly in Markdown and survive conversion both ways', async () => {
    const c = await H.boot();
    const d = await H.hostDraw(c, { players: 'A\nB\nC\nD' });
    assert.doesNotMatch(d.listPost + d.resultsPost, /\[https?:/);
    const convert = H.page(c).get('convertPost');
    const bb = convert('See https://a.test/ash_x/. ash', ['ash'], ['Red']).text;
    assert.ok(bb.startsWith('See [URL=https://a.test/ash_x/]https://a.test/ash_x/[/URL]. Red'), bb);
    assert.ok(convert('[B]x[/B] https://a.test/ash_x/ ash', ['ash'], ['Red']).text.startsWith('**x** https://a.test/ash_x/ Red'));
    assert.equal(convert(convert(d.resultsPost, [], []).text, [], []).text, d.resultsPost);
  });
});

describe('the name converter leaves ordinary words alone', () => {
  const from = ['May', 'Bracket', 'Draw', 'First', 'Players', 'Final', 'Cup', 'ash'], to = from.map(n => n + 'Water');

  test('in posts from this page only the player names change', async () => {
    for (const fmt of ['md', 'bb']) {
      const c = await H.boot();
      c.$('gen-tournament').value = 'May Cup';
      c.$('gen-author').value = 'ash';
      const d = await H.hostDraw(c, { ts: '1778580000', seeded: 'May', players: 'Bracket\nDraw\nFirst\nPlayers', cap: '0', fmt });
      const convert = H.page(c).get('convertPost');
      const [list, results] = [d.listPost, d.resultsPost].map(p => convert(p, from, to).text);
      for (const post of [list, results]) {
        const clean = post.replace(/\*\*|\[\/?B\]/g, '');
        for (const line of [/ May 2026 /, /^Draw time:/m, /^Tournament: May Cup *$/m, /^Author: ashWater/m, /^First-Come-First-Serve percentage:/m]) assert.match(clean, line, fmt);
      }
      assert.match(list, /Final player list/);
      assert.match(list, /(1\.|\[\*\]) ?MayWater/);
      assert.match(results, /BracketWater — Admitted|BracketWater — Substitute/);
      assert.match(results, /Bracket slots:/);
      assert.match(results, /— Admitted \(First-Come-First-Serve\)/);
      assert.match(results, /MayWater vs|vs MayWater/);
      // Swapping back gives a post that still verifies
      const bare = p => p.split(/\n+(?:\*\*|\[B\])?Name conversions/)[0];
      const v = await H.verifierFrom([list, results].map(p => convert(bare(p), to, from).text).map(bare));
      assert.match((await H.runVerify(v)).banner, /VERIFIED/, fmt);
    }
  });

  test('dates in ordinary text stay, while the player still changes', async () => {
    const convert = H.page(await H.boot()).get('convertPost');
    const go = t => convert(t, ['May'], ['MayWater']).text.split('\n')[0];
    assert.equal(go('Signups close on 12 May 2027'), 'Signups close on 12 May 2027');
    assert.equal(go('Signups close on May 12th'), 'Signups close on May 12th');
    assert.equal(go('Well played May, see you'), 'Well played MayWater, see you');
    assert.equal(go('Match 1 May vs Bob'), 'Match 1 MayWater vs Bob');
  });
});

describe('posts with awkward names and split posts', () => {
  const verify = async parts => {
    const v = await H.boot();
    for (const part of parts) { v.$('ver-paste').value = part; v.$('btn-fill-post').click(); }
    return { v, ...(await H.runVerify(v)) };
  };

  test('names with "vs.", "[1]", "#" and ">" verify in both formats', async () => {
    const players = ['Red vs. Blue', '[1] Clan', '# hash', '> quote', 'Version: 2', 'Ann'].join('\n');
    for (const fmt of ['md', 'bb']) {
      const c = await H.boot();
      c.$('opt-tags').checked = false;
      c.$('opt-tags').dispatchEvent(new c.window.Event('change'));
      const d = await H.hostDraw(c, { players, fmt });
      const { v, banner, toast } = await verify([d.listPost + '\n\n' + d.resultsPost]);
      assert.equal(v.$('ver-players').value, players, fmt);
      assert.match(banner, /VERIFIED/, `${fmt} ${toast}`);
    }
  });

  test('a tournament name containing "vs" is not mistaken for a pairing when the list post is filled last', async () => {
    for (const fmt of ['md', 'bb']) {
      const c = await H.boot();
      c.$('gen-tournament').value = 'Red vs Blue Cup';
      const d = await H.hostDraw(c, { players: 'A\nB\nC\nD', fmt });
      assert.match((await verify([d.resultsPost, d.listPost])).banner, /VERIFIED/, fmt);
    }
  });

  test('a pairings post split into several messages verifies, pasted together or one at a time', async () => {
    const d = await H.hostDraw(await H.boot(), { players: 'A\nB\nC\nD\nE', cap: '0' });
    const at = d.resultsPost.indexOf('\n> '), head = d.resultsPost.slice(0, at), rest = d.resultsPost.slice(at);
    for (const parts of [[[d.listPost, head, rest].join('\n')], [d.listPost, head, rest], [head, rest, d.listPost]])
      assert.match((await verify(parts)).banner, /VERIFIED/);
  });

  test('symbols in names survive copying a post off the screen', async () => {
    const c = await H.boot(), players = '**Star**\n`tick`\nA_B\nback\\_slash\n# one';
    const d = await H.hostDraw(c, { players });
    // The lines a browser copies: the text of each paragraph, heading, list entry and quote line
    const shown = md => { const el = c.document.createElement('div'); el.innerHTML = md.replace(/<br>|<\/(?:li|p|h2|blockquote)>/g, '\n'); return el.textContent; };
    const doc = id => shown(H.page(c).call('renderDoc', c.$(id)._blocks, 'html'));
    const { v, banner, toast } = await verify([doc('list-preview') + '\n\n' + doc('res-preview')]);
    assert.equal(v.$('ver-players').value, players);
    assert.match(banner, /VERIFIED/, toast);
  });

  test('a clan tag like [S] does not make a Discord post look like BBCode', async () => {
    const convert = H.page(await H.boot()).get('convertPost');
    assert.equal(convert('## Round 1\n> [S]Ash vs Gary', ['Gary'], ['Oak']).text.split('\n\n')[0], '[HEADING=2]Round 1[/HEADING]\n[QUOTE]\n[\u200BS]Ash vs Oak\n[/QUOTE]');
    for (const bb of ['[B]Ash[/B] vs Gary', '[QUOTE]\nAsh vs Gary\n[/QUOTE]', '[*]Ash']) assert.equal(convert(bb, [], []).format, 'md', bb);
  });

  test('an address with an underscore converts without a stray backslash', async () => {
    const convert = H.page(await H.boot()).get('convertPost');
    assert.equal(convert('see https://a.test/x\\_y', [], []).text, 'see [URL=https://a.test/x_y]https://a.test/x_y[/URL]');
  });
});

describe('draw history', () => {
  const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]');
  const rows = c => [...c.document.querySelectorAll('#history-list > li')];
  const act = (row, action) => row.querySelector(`[data-action="${action}"]`);
  const reopen = (c, opts) => H.boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history') }, ...opts });
  const idle = () => H.sleep(80);
  const hosted = async (setup, before) => { const c = await H.boot(); before?.(c); return { c, d: await H.hostDraw(c, setup) }; };

  test('copying the list post saves the draw, and generating updates the same entry', async () => {
    const c = await H.boot();
    H.fillGenerate(c, { seeded: 'Alice', players: 'Bob\nCy\nDee' });
    await H.copyThrough(c, 'btn-copy-listpost');
    assert.equal(stored(c).length, 1);
    assert.equal(stored(c)[0].seed, '');
    await H.fetchDrand(c);
    await H.generate(c);
    assert.equal(stored(c).length, 1);
    assert.equal(stored(c)[0].seed, H.SEED);
    await H.copyThrough(c, 'btn-copy-listpost');
    assert.equal(stored(c)[0].seed, H.SEED, 'copying the list again keeps the result');
  });

  test('a draw reopened after the page was closed gives exactly the same posts, locked', async () => {
    for (const setup of [{ seeded: 'Alice\nBob', players: 'Cy\nDee\nEve\nFay', cap: '0.25', fcfs: 0.625 }, { players: 'A\nB\nC', pad: false, fmt: 'bb' }]) {
      const { c, d } = await hosted(setup, x => { x.$('gen-tournament').value = 'Winter Cup'; x.$('gen-round').value = '2'; x.$('gen-author').value = 'Lutra'; });
      const n = await reopen(c, { drand: () => { throw new Error('no network needed'); } });
      n.$('btn-history').click();
      assert.match(rows(n)[0].textContent, /Winter Cup—Round 2.*Drawn/);
      act(rows(n)[0], 'open').click();
      await H.waitFor(() => n.$('plain-text-output').value, { message: 'reopened draw' });
      await idle();
      assert.equal(n.$('plain-text-output').value, d.plain);
      assert.ok(n.$('gen-players').disabled);
      assert.ok(n.$('history-drawer').classList.contains('hidden'));
      n.document.querySelector('.fmt-select').value = setup.fmt || 'md';
      n.document.querySelector('.fmt-select').dispatchEvent(new n.window.Event('change'));
      assert.equal(await H.copyThrough(n, 'btn-copy-listpost'), d.listPost);
      assert.equal(await H.copyThrough(n, 'btn-copy-results'), d.resultsPost);
      assert.equal(stored(n).length, 1);
    }
  });

  test('a draw still waiting for its time reopens ready to be drawn', async () => {
    const c = await H.boot();
    H.fillGenerate(c, { players: 'A\nB\nC\nD' });
    const listPost = await H.copyThrough(c, 'btn-copy-listpost');
    const n = await reopen(c);
    act(rows(n)[0], 'open').click();
    await idle();
    assert.ok(n.$('gen-timestamp').disabled);
    assert.match(H.toastText(n), /ready: click Fetch drand/);
    await H.fetchDrand(n);
    await H.generate(n);
    const results = await H.copyThrough(n, 'btn-copy-results');
    assert.match((await H.runVerify(await H.verifierFrom([listPost, results]))).banner, /VERIFIED/);
  });

  test('New draw clears the form and keeps the old draw, and a typed list is kept as a draft, or asked about if it cannot be', async () => {
    const { c } = await hosted({ players: 'A\nB\nC\nD' });
    await H.newDraw(c);
    assert.ok(!c.$('panel-timestamp').classList.contains('hidden'), 'a new draw starts at step 1');
    for (const id of ['gen-timestamp', 'gen-seeded', 'gen-players', 'gen-drand-seed']) assert.equal(c.$(id).value, '', id);
    assert.ok(!c.$('gen-players').disabled);
    assert.ok(c.$('gen-results-container').classList.contains('hidden'));
    assert.equal(stored(c).length, 1);
    const typed = 'Typed\nBy hand', drafts = () => JSON.parse(c.window.localStorage.getItem('pp-drafts') || '[]'); c.$('gen-players').value = typed;
    act(rows(c)[0], 'open').click(); await H.waitFor(() => c.$('gen-players').value === 'A\nB\nC\nD', { message: 'it opens at once' });
    assert.equal(drafts()[0].form['gen-players'], typed);
    // Without room to keep it, both ask first
    await H.newDraw(c); c.$('gen-players').value = 'Lost\nOtherwise'; c.window.eval('storeDrafts = () => false');
    for (const btn of [c.$('btn-history-new'), act(rows(c)[0], 'open')]) {
      btn.click(); await idle();
      assert.equal(c.$('gen-players').value, 'Lost\nOtherwise'); assert.match(btn.textContent, /Click again/);
    }
    act(rows(c)[0], 'open').click(); await H.waitFor(() => c.$('gen-players').value === 'A\nB\nC\nD', { message: 'second click opens it' });
  });

  test('opening an old draw does not change the remembered settings', async () => {
    const { c } = await hosted({ players: 'A\nB\nC\nD\nE', cap: '0', fcfs: 0 });
    const options = JSON.stringify({ pad: true, byeCap: '0.25', fcfs: 0.625, at: false, tags: true });
    const n = await H.boot({ storage: { 'pp-history': c.window.localStorage.getItem('pp-history'), 'pp-options': options, 'pp-community': 'Mine' } });
    act(rows(n)[0], 'open').click();
    await H.waitFor(() => n.$('plain-text-output').value, { message: 'opened' });
    await idle();
    assert.equal(n.$('opt-bye-cap').value, '0');
    assert.equal(n.window.localStorage.getItem('pp-options'), options);
    await H.newDraw(n); assert.equal(n.$('opt-bye-cap').value, 'half-minus-one', 'from nothing');
    await H.newDraw(n, true); assert.equal(n.$('opt-bye-cap').value, '0', 'from the last draw');
    assert.equal(n.$('gen-community').value, 'Mine');
  });

  test('draws can be renamed, searched by player, and deleted with two clicks', async () => {
    const { c } = await hosted({ players: 'Pikachu\nB\nC\nD' });
    await H.newDraw(c);
    await H.hostDraw(c, { players: 'Eevee\nB\nC\nD' });
    act(rows(c)[0], 'rename').click();
    rows(c)[0].querySelector('input').value = '  Eevee <b>Cup</b> ';
    rows(c)[0].querySelector('form').dispatchEvent(new c.window.Event('submit', { cancelable: true }));
    assert.match(rows(c)[0].textContent, /Eevee <b>Cup<\/b>/);
    assert.equal(c.document.querySelector('#history-list b'), null);
    c.$('history-search').value = 'pika';
    c.$('history-search').dispatchEvent(new c.window.Event('input'));
    assert.equal(rows(c).length, 1);
    act(rows(c)[0], 'delete').click();
    assert.equal(stored(c).length, 2);
    act(rows(c)[0], 'delete').click();
    assert.deepEqual(stored(c).map(d => d.name), ['Eevee <b>Cup</b>']);
  });

  test('an export imports into another browser, without duplicates, and altered draws are refused', async () => {
    const { c } = await hosted({ players: 'A\nB\nC\nD' });
    const draws = stored(c), file = x => JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: x });
    const n = await H.boot();
    const imp = t => H.page(n).plain('importHistory', t);
    const altered = { ...draws[0], players: 'A\nB\nC\nZ' };
    assert.deepEqual(await imp(file([...draws, altered, null, { id: 'x' }])), { added: 1, known: 0, bad: 3 });
    assert.deepEqual(await imp(file(draws)), { added: 0, known: 1, bad: 0 });
    assert.equal(rows(n).length, 1);
    for (const bad of ['', 'not json', '[]', '{"draws":[]}', 'null']) assert.equal(await H.page(n).get('importHistory')(bad), null, bad);
    // An entry still waiting here takes the result from the file, and keeps its own name
    n.window.localStorage.setItem('pp-history', JSON.stringify([{ ...draws[0], seed: '', name: 'Kept' }]));
    await imp(file(draws));
    assert.equal(stored(n)[0].seed, H.SEED);
    assert.equal(stored(n)[0].name, 'Kept');
  });

  const setTime = (c, date, hour, minute) => {
    for (const [id, v] of [['tp-date', date], ['tp-hour', hour], ['tp-minute', minute]]) {
      c.$(id).value = v;
      c.$(id).dispatchEvent(new c.window.Event(id === 'tp-date' ? 'input' : 'change'));
    }
  };
  const announce = async c => { c.$('btn-copy-announcement').click(); await idle(); };

  test('a random number from an imported file is checked with drand before anything is drawn from it', async () => {
    const h = await H.boot(), d = await H.hostDraw(h, { players: 'Ann\nBob\nCy\nDee\nEve\nFay' });
    const entry = JSON.parse(h.window.localStorage.getItem('pp-history'))[0];
    const open = async (seed, bootOpts = {}) => {
      const c = await H.boot(bootOpts);
      await H.page(c).call('importHistory', JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: [{ ...entry, seed, unchecked: false }] }));
      c.$('btn-history').click();
      c.document.querySelector('#history-list [data-action="open"]').click();
      await H.waitFor(() => /^Opened/.test(H.toastText(c)), { message: 'opened' });
      return c;
    };
    const good = await open(H.SEED);
    assert.equal(good.$('plain-text-output').value, d.plain);
    assert.equal(good.fetched.length, 3, 'drand was asked');
    assert.doesNotMatch(H.toastText(good), /different|could not/);
    const asked = good.fetched.length;
    good.$('btn-new-commitment').click(); good.$('btn-new-commitment').click();
    good.document.querySelector('#history-list [data-action="open"]').click();
    if (!good.$('plain-text-output').value) { good.document.querySelector('#history-list [data-action="open"]').click(); }
    await H.waitFor(() => good.$('plain-text-output').value === d.plain);
    assert.equal(good.fetched.length, asked, 'once is enough');

    const forged = await open('ab'.repeat(32));
    assert.match(H.toastText(forged), /different random number than drand published/);
    assert.equal(forged.$('plain-text-output').value, d.plain, 'the real number is used');
    assert.equal(JSON.parse(forged.window.localStorage.getItem('pp-history'))[0].seed, H.SEED);

    const offline = await open('ab'.repeat(32), { drand: () => new Error('offline') });
    assert.match(H.toastText(offline), /could not be checked with drand/);
    assert.equal(offline.$('plain-text-output').value, '');
    assert.equal(offline.$('gen-drand-seed').value, '');
  });

  test('malformed entries, from a file or already stored, are refused or cleaned and never stop the page', async () => {
    const h = await H.boot();
    await H.hostDraw(h, { players: 'Ann\nBob\nCy' });
    const [good] = JSON.parse(h.window.localStorage.getItem('pp-history'));
    const wrong = [null, [], 'x', { ...good, id: [good.id] }, { ...good, players: null }, { ...good, ts: Number(good.ts) }, { ...good, groups: '<b>' }, { ...good, groupMax: 99 }, { ...good, fcfs: '1' },
      { ...good, byeCap: '__proto__' }, { ...good, version: 1 }, { ...good, players: good.players + '\nMallory' }];
    const r = await H.page(h).plain('importHistory', JSON.stringify({ app: 'pokemon-perfect-pairings', draws: wrong }));
    assert.deepEqual(r, { added: 0, known: 0, bad: wrong.length });
    const odd = { ...good, seed: [good.seed], name: { a: 1 }, created: 'soon', event: { community: '', tournament: '', round: '', extra: 1 } };
    const c = await H.boot({ storage: { 'pp-history': JSON.stringify([...wrong, odd]) } });
    assert.equal(c.document.querySelector('main').dataset.view, 'start', 'the page started');
    const kept = H.page(c).call('loadHistory').find(d => typeof d.id === 'string' && d.id === good.id && d.players === good.players && d.version === 2);
    assert.deepEqual([kept.seed, kept.name, typeof kept.created], ['', '', 'number']);
    for (const raw of ['null', '{}', '[1,[]]', '{bad']) assert.ok((await H.boot({ storage: { 'pp-history': raw } })).document.querySelector('#next-head').textContent, raw);
  });

  test('while an imported number is being checked, the form is locked, and a new commitment is not overwritten', async () => {
    const h = await H.boot(), d = await H.hostDraw(h, { players: 'Ann\nBob\nCy' });
    const file = JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: JSON.parse(h.window.localStorage.getItem('pp-history')) });
    for (const restart of [false, true]) {
      let answer;
      const c = await H.boot({ drand: () => new Promise(r => { const before = answer; answer = () => { before?.(); r(H.SEED); }; }) });
      await H.page(c).call('importHistory', file);
      c.$('btn-history').click();
      c.document.querySelector('#history-list [data-action="open"]').click();
      await H.waitFor(() => c.fetched.length === 3);
      assert.ok(c.$('gen-players').disabled, 'nothing can be typed that would be lost');
      if (restart) { c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click(); c.$('gen-players').value = 'My\nOwn\nList'; }
      answer();
      if (restart) await H.sleep(100); else await H.waitFor(() => c.$('plain-text-output').value === d.plain);
      assert.equal(c.$('gen-players').value, restart ? 'My\nOwn\nList' : 'Ann\nBob\nCy');
      assert.equal(c.$('gen-players').disabled, !restart);
    }
  });

  test('an announcement starts the entry, which reopens and becomes the draw when its list is posted', async () => {
    const c = await H.boot();
    c.$('gen-tournament').value = 'Winter Cup';
    setTime(c, '2090-01-02', '18', '45');
    await announce(c);
    await announce(c);
    const ts = String(Date.UTC(2090, 0, 2, 18, 45) / 1000);
    assert.equal(c.copied.length, 2);
    assert.deepEqual(stored(c).map(d => d.ts), [ts]);
    act(rows(c)[0], 'rename').click();
    rows(c)[0].querySelector('input').value = 'My cup';
    rows(c)[0].querySelector('form').dispatchEvent(new c.window.Event('submit', { cancelable: true }));

    const n = await reopen(c);
    assert.match(rows(n)[0].textContent, /My cup.*list not posted yet/);
    act(rows(n)[0], 'open').click();
    await idle();
    assert.ok(!n.$('panel-timestamp').classList.contains('hidden'));
    assert.deepEqual(['tp-date', 'tp-hour', 'tp-minute', 'gen-tournament', 'gen-timestamp'].map(id => n.$(id).value), ['2090-01-02', '18', '45', 'Winter Cup', ts]);
    assert.ok(!n.$('gen-players').disabled);
    await announce(n);
    assert.equal(n.copied[0], c.copied[0]);
    n.$('gen-players').value = 'A\nB\nC';
    act(rows(n)[0], 'open').click();
    await idle();
    assert.equal(n.$('gen-players').value, 'A\nB\nC', 'opening it again keeps the list being typed');
    await H.copyThrough(n, 'btn-copy-listpost');
    assert.equal(stored(n).length, 1);
    assert.match(stored(n)[0].id, /^[0-9a-f]{64}$/);
    assert.equal(stored(n)[0].name, 'My cup');
    await announce(n);
    assert.equal(stored(n).length, 1, 'a reminder for a posted list adds nothing');
  });

  test('opening a draw sets the Announcement tab to its exact time, and New draw resets it', async () => {
    const { c } = await hosted({ players: 'A\nB\nC\nD', ts: String(Number(H.TS) + 7) });
    act(rows(c)[0], 'open').click();
    await idle();
    assert.equal(c.$('tp-output').textContent, String(Number(H.TS) + 7), 'seconds are kept');
    await H.newDraw(c);
    assert.ok(Number(c.$('tp-output').textContent) > Date.now() / 1000 + 9 * 60);
  });

  test('names read like "Pokémon Perfect: Winter Cup—Round 1", leaving out what is missing', async () => {
    const title = H.page(await H.boot()).get('drawTitle');
    const name = (community, tournament, round) => title({ name: '', event: { community, tournament, round }, seeded: '', players: 'A\nB\nC\nD' });
    assert.equal(name('Pokémon Perfect', 'Winter Cup', '1'), 'Pokémon Perfect: Winter Cup—Round 1');
    assert.equal(name('Pokémon Perfect', 'Winter Cup', 'Semi-final'), 'Pokémon Perfect: Winter Cup—Semi-final');
    assert.equal(name('Pokémon Perfect', '', '1'), 'Pokémon Perfect: Round 1');
    assert.equal(name('Pokémon Perfect', '', ''), 'Pokémon Perfect');
    assert.equal(name('', 'Winter Cup', '1'), 'Winter Cup—Round 1');
    assert.equal(name('', '', ''), 'A, B, C…');
  });

  test('an announced draw is named as its details are typed, until its list is posted', async () => {
    const type = (c, id, v) => { c.$(id).value = v; c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); };
    const titles = c => rows(c).map(r => act(r, 'open').firstChild.textContent);
    const c = await H.boot();
    setTime(c, '2090-01-02', '18', '0');
    await announce(c);
    assert.deepEqual(titles(c), ['Announced draw']);
    c.$('btn-tp-use').click();
    type(c, 'gen-community', 'Pokémon Perfect');
    type(c, 'gen-tournament', 'Winter Cup');
    type(c, 'gen-round', '1');
    assert.deepEqual(titles(c), ['Pokémon Perfect: Winter Cup—Round 1']);
    // Details for a different draw time do not touch it
    const ts = c.$('gen-timestamp').value;
    c.$('gen-timestamp').value = H.TS;
    type(c, 'gen-round', '9');
    assert.deepEqual(titles(c), ['Pokémon Perfect: Winter Cup—Round 1']);
    // A name chosen by hand stays
    c.$('gen-timestamp').value = ts;
    act(rows(c)[0], 'rename').click();
    rows(c)[0].querySelector('input').value = 'Mine';
    rows(c)[0].querySelector('form').dispatchEvent(new c.window.Event('submit', { cancelable: true }));
    type(c, 'gen-round', '2');
    assert.deepEqual(titles(c), ['Mine']);
  });

  test('announcing the next round while a draw is open leaves that draw alone', async () => {
    const { c, d } = await hosted({ players: 'A\nB\nC\nD' }, x => { x.$('gen-community').value = 'PP'; x.$('gen-round').value = '1'; });
    setTime(c, '2090-01-02', '18', '0');
    await announce(c);
    assert.equal(c.$('plain-text-output').value, d.plain);
    assert.equal(stored(c).length, 2);
    assert.deepEqual(stored(c).find(x => /^announced/.test(x.id)).event, { community: 'PP', tournament: '', round: '' });
    assert.match(c.document.querySelector('#history-list [aria-current]').textContent, /Drawn/);
    setTime(c, '2024-01-02', '18', '0');
    await announce(c);
    assert.equal(stored(c).length, 2, 'a time that has passed is not saved');
    const n = await H.boot(), file = JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: stored(c) });
    assert.deepEqual(await H.page(n).plain('importHistory', file), { added: 2, known: 0, bad: 0 });
  });

  test('damaged or blocked storage never stops a draw', async () => {
    const c = await H.boot({ storage: { 'pp-history': '{oops' } });
    await H.hostDraw(c, { players: 'A\nB\nC\nD' });
    assert.equal(stored(c).length, 1);
    const b = await H.boot({ storageBlocked: true });
    await H.hostDraw(b, { players: 'A\nB\nC\nD' });
    assert.equal(rows(b).length, 1, 'kept until the page closes, so it can be exported');
  });

  test('the panel works from the keyboard', async () => {
    const c = await H.boot();
    assert.equal(c.document.querySelector('header button').id, 'btn-history', 'on the left, the side its panel opens from');
    assert.equal(c.$('btn-history').getAttribute('aria-label'), 'History', 'small screens show only the icon');
    c.$('btn-history').click();
    assert.equal(c.document.activeElement.id, 'btn-history-new');
    assert.equal(c.$('btn-history').getAttribute('aria-expanded'), 'true');
    c.$('btn-history-new').dispatchEvent(new c.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.ok(c.$('history-drawer').classList.contains('hidden'));
    assert.equal(c.document.activeElement.id, 'btn-history');
  });
});
