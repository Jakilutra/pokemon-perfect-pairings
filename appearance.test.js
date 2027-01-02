'use strict';
// Appearance tests: wording, classes and layout details that were chosen on purpose but may change whenever you restyle.
//
// These pin exact labels, headings, section order and a few Tailwind classes, so they WILL need updating when you
// redesign something. That is fine: a failure here means "the look changed", not "the draw is no longer fair".
// Everything that protects fairness, verification and behaviour lives in unit.test.js, spec.test.js and app.test.js.
const { describe, test, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { TS, boot, closeAll, waitFor, hostDraw, copyThrough } = H;

after(closeAll);

const manyNames = (p, n) => Array.from({ length: n }, (_, i) => p + i).join('\n');
const EIGHT = 'A\nB\nC\nD\nE\nF\nG\nH';

// ---------------------------------------------------------------------------------------------
describe('footer', () => {
  test('the full footer text is three blocks as wide as the page content, wrapped in balance so there is no stray short last line', async () => {
    const c = await boot();
    const blocks = [...c.document.querySelectorAll('#footer-text > div')];
    assert.equal(blocks.length, 3, 'privacy note, test-suite link, credits');
    for (const block of blocks) {
      assert.match(block.className, /\btext-balance\b/, 'balanced wrapping');
      assert.doesNotMatch(block.className, /\bmax-w-/, 'no narrower than the rest of the page');
    }
    // whatever width, centring and side padding the main content uses, the footer must use the same (so changing the page width keeps them together)
    const layoutClasses = el => [...el.classList].filter(k => /^(?:(?:sm|md|lg|xl):)?(?:max-w-|px-|mx-)/.test(k)).sort();
    const inner = c.document.querySelector('footer > div');
    assert.ok(layoutClasses(inner).length >= 3, 'the footer container sets a width, centring and padding');
    assert.deepEqual(layoutClasses(inner), layoutClasses(c.document.querySelector('main')), 'the footer uses the same width and side padding as the main content');
    const text = c.document.querySelector('footer').textContent;
    assert.match(text, /\S\u00A0Lutra/, 'a non-breaking space keeps the credit name from being left alone on a line');
    const nowrap = [...c.document.querySelectorAll('footer .whitespace-nowrap')].map(e => e.textContent);
    assert.deepEqual(nowrap, ['(pairings-source.zip)'], 'the file name is never split across lines');
  });

  test('the footer is a slim bar that stays in view on larger screens and opens to the full text', async () => {
    const c = await boot(), more = c.$('footer-more');
    assert.equal(more.open, false);
    assert.equal(more.querySelector('summary').textContent, 'Your player lists stay in this browser');
    assert.deepEqual([...c.document.querySelectorAll('footer > div > div a')].map(a => a.textContent), ['Source', 'GitHub', 'Lutra'], 'the main links need no opening');
    const css = [...c.document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    assert.match(css, /@media \(min-width: 768px\) and \(min-height: 600px\) \{\s*#footer \{ position: sticky; bottom: 0;/);
  });

  test('there is a download link for the test suite, as a plain file next to the page', async () => {
    const c = await boot();
    const link = [...c.document.querySelectorAll('footer a')].find(a => /test suite/i.test(a.textContent));
    assert.ok(link, 'footer link to the test suite');
    assert.equal(link.getAttribute('href'), 'pairings-source.zip');
    assert.equal(link.hasAttribute('download'), true);
    assert.doesNotMatch(link.getAttribute('href'), /^[a-z]+:/i, 'same-site file, not an external address');
  });
});

// ---------------------------------------------------------------------------------------------
describe('readable and reachable', () => {
  test('no faint text or unlabelled boxes come back, and scrolling areas can be reached with the keyboard', async () => {
    const c = await boot();
    const visible = [...c.document.querySelectorAll('main *, #history-drawer *')];
    // slate-400 on a light background and slate-500 on a dark one are too faint for words (placeholders may use them)
    assert.deepEqual(visible.filter(e => e.classList.contains('text-slate-400') || e.classList.contains('dark:text-slate-500')).map(e => e.textContent.trim().slice(0, 40)), []);
    for (const box of c.document.querySelectorAll('textarea, select, input:not([type="file"])')) assert.ok(box.labels.length || box.getAttribute('aria-label'), `no label: ${box.id || box.className}`);
    for (const id of ['hash-guide-body', 'bracket-view', 'group-view']) assert.ok(c.$(id).tabIndex === 0 && c.$(id).getAttribute('aria-label'), id);
  });
});

describe('Generate tab controls', () => {
  const options = (c, id) => [...c.$(id).options].map(o => [o.value, o.textContent.trim()]);
  const EXPECTED = [['half-minus-one', '50% [-1]'], ['0.25', '25% [Smogon (New)]'], ['0.10', '10% [Smogon (Old)]'], ['0', '0%']];
  test('the "Copy as" selector sits above the preview, in its header, and not in the button row', async () => {
    const c = await boot();
    const sel = c.$('list-fmt-select'), preview = c.$('list-preview'), btn = c.$('btn-copy-listpost');
    assert.ok(sel.compareDocumentPosition(preview) & c.window.Node.DOCUMENT_POSITION_FOLLOWING, 'selector comes before the preview');
    assert.ok(preview.compareDocumentPosition(btn) & c.window.Node.DOCUMENT_POSITION_FOLLOWING, 'preview comes before the copy button');
    assert.ok(!btn.parentElement.contains(sel), 'selector is no longer in the button row');
    const header = sel.closest('.flex-wrap');
    assert.ok(header.querySelector('[data-source-toggle="list-preview"]'), 'selector shares the header with "Show source"');
    assert.deepEqual([...sel.options].map(o => o.value), ['md', 'bb']);
  });
  test('the "Copy player list post" button is coloured, like the other main actions', async () => {
    const c = await boot();
    const cls = c.$('btn-copy-listpost').className;
    assert.match(cls, /\bbg-(?!white\b|slate)/, 'a filled colour, not the plain white button');
    assert.ok(c.$('btn-copy-listpost').querySelector('svg'), 'has the copy icon');
  });
  test('both dropdowns label the 25% and 10% options after Smogon, with the same values as before', async () => {
    const c = await boot();
    assert.deepEqual(options(c, 'opt-bye-cap'), EXPECTED);
    assert.deepEqual(options(c, 'ver-bye-cap'), EXPECTED);
  });
});

// ---------------------------------------------------------------------------------------------
describe('previews on the Generate tab are height-limited and scroll', () => {
  const CLIPPED = /^(?=.*\bmax-h-\S)(?=.*\boverflow-y-(?:auto|scroll)\b)/;   // any height limit with its own scrollbar
  const typeInto = (c, id, value) => { c.$(id).value = value; c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); };
  const long = Array.from({ length: 80 }, (_, i) => 'Player ' + (i + 1)).join('\n');

  test('the player list preview is clipped when empty, filled, long, and in source view', async () => {
    const c = await boot();
    const el = c.$('list-preview');
    assert.match(el.className, CLIPPED, 'empty');
    typeInto(c, 'gen-timestamp', String(Math.floor(Date.now() / 1000) + 86400));
    typeInto(c, 'gen-players', long);
    await waitFor(() => /Final player list/.test(el.textContent), { message: 'long preview' });
    assert.match(el.className, CLIPPED, 'filled with 80 players');
    assert.match(el.className, /\brich\b/);
    c.document.querySelector('[data-source-toggle="list-preview"]').click();
    assert.match(el.className, CLIPPED, 'source view');
    assert.match(el.className, /font-mono/);
    const sel = c.$('list-fmt-select');
    sel.value = 'bb'; sel.dispatchEvent(new c.window.Event('change', { bubbles: true }));
    assert.match(el.className, CLIPPED, 'after switching format');
    assert.ok(el.textContent.includes('Player 80'), 'clipping must not drop content, only hide it behind the scrollbar');
  });

  test('the results post preview is clipped before and after a draw, in both views', async () => {
    const c = await boot();
    const el = c.$('res-preview');
    assert.match(el.className, CLIPPED, 'before a draw');
    await hostDraw(c, { players: long });
    await waitFor(() => el.textContent.length > 100, { message: 'results preview' });
    assert.match(el.className, CLIPPED, 'after a draw with 80 players');
    c.document.querySelector('[data-source-toggle="res-preview"]').click();
    assert.match(el.className, CLIPPED, 'source view');
    assert.ok(el.textContent.includes('Player 80') || el.textContent.includes('Player 1'), 'content is still there');
  });

  test('the announcement preview on the other tab is not clipped', async () => {
    const c = await boot();
    assert.doesNotMatch(c.$('tp-preview').className, /max-h-/);
  });
});

// ---------------------------------------------------------------------------------------------
describe('wording of the copy buttons on the Generate tab', () => {
  const label = el => el.textContent.replace(/\s+/g, ' ').trim();
  test('each copy button and post preview says what it copies', async () => {
    const c = await boot();
    assert.equal(label(c.$('btn-copy-listpost')), 'Copy player list post');
    assert.equal(label(c.$('btn-copy-results')), 'Copy pairings post');
    assert.equal(label(c.$('btn-copy-pairings')), 'Copy plain text');
    const headings = [...c.document.querySelectorAll('main div')].filter(d => !d.children.length).map(label);
    assert.ok(headings.includes('Player list post preview'));
    assert.ok(headings.includes('Pairings post preview'));
    assert.ok(!headings.includes('Post preview'), 'the old, vaguer heading is gone');
  });
  test('the pairings post preview sits directly above the button that copies it', async () => {
    const c = await boot();
    const heading = [...c.document.querySelectorAll('main div')].find(el => label(el) === 'Pairings post preview');
    const wrap = c.$('res-preview-wrap');
    assert.ok(wrap.contains(heading) && wrap.contains(c.$('res-preview')) && wrap.contains(c.$('btn-copy-results')));
  });
  test('the "Copy as" tooltip names the pairings post', async () => {
    const c = await boot();
    for (const sel of c.document.querySelectorAll('.fmt-select')) {
      const title = sel.closest('label').getAttribute('title') || '';
      if (title) assert.match(title, /pairings post/);
      assert.doesNotMatch(title, /results post/);
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe('the introduction: short summary, then click-to-open sections', () => {
  test('each step names its actions in the order the tool is used', async () => {
    const c = await boot();
    const [s1, s2, s3, s4] = [...c.$('guide-steps').querySelectorAll('ol > li')].map((el => el.textContent.replace(/\s+/g, ' ').trim()));
    const inOrder = (text, ...parts) => parts.reduce((prev, p) => { const i = text.indexOf(p, prev); assert.ok(i >= prev, `"${p}" should follow in: ${text.slice(0, 60)}…`); return i; }, 0);
    inOrder(s1, '1. Announce', 'Copy announcement');
    inOrder(s2, '2. Players', 'seeded players', 'unseeded players', 'bye limit', 'Copy player list post');
    inOrder(s3, '3. Draw', 'Copy pairings post');
    inOrder(s4, '4. Results', 'results post');
    inOrder(c.$('guide-steps').querySelector('ol + p').textContent, 'Anyone can check', 'Verify Fairness');
  });

  const clean = el => el.textContent.replace(/\s+/g, ' ').trim();
  const JARGON = [/SHA/i, /hash/i, /drand/i, /fingerprint/i, /bye limit/i, /First-Come/i, /seed/i, /beacon/i];
  const intro = async () => {
    const c = await boot();
    const card = c.$('hash-guide').closest('.space-y-2');
    return { c, card, kids: [...card.children], section: id => c.$(id) };
  };

  test('the card is a heading, a short summary, and five sections in reading order', async () => {
    const { kids } = await intro();
    assert.deepEqual(kids.map(k => k.tagName), ['H2', 'P', 'DETAILS', 'DETAILS', 'DETAILS', 'DETAILS', 'DETAILS']);
    assert.deepEqual(kids.slice(2).map(k => k.id), ['guide-why', 'guide-steps', 'guide-formats', 'guide-inside', 'hash-guide']);
    assert.deepEqual(kids.slice(2).map(k => clean(k.querySelector('summary'))), [
      'Why this tool exists',
      'How to use it, step by step',
      'The formats, and what each of them can do',
      'What happens inside the draw',
      'Exactly how every hash is calculated (to check by hand or with a chatbot)']);
    assert.equal(clean(kids[0]), 'How provably fair pairings work');
  });

  test('every section starts closed, and opening one leaves the others alone', async () => {
    const { kids } = await intro();
    const sections = kids.slice(2);
    assert.ok(sections.every(d => d.open === false), 'all closed by default');
    sections[1].open = true;
    assert.deepEqual(sections.map(d => d.open), [false, true, false, false, false]);
    sections[1].open = false;
  });

  test('only the heading, one short summary line and the section titles show while everything is closed', async () => {
    const { kids } = await intro();
    const shown = clean(kids[0]) + ' ' + clean(kids[1]) + ' ' + kids.slice(2).map(d => clean(d.querySelector('summary'))).join(' ');
    assert.ok(shown.length < 700, `${shown.length} characters are visible before anything is opened`);
  });

  test('the summary line is in plain words with no technical terms', async () => {
    const { kids } = await intro();
    const text = clean(kids[1]);
    assert.match(text, /commits to the player list and the rules first/);
    assert.match(text, /anyone can re-run the draw/);
    for (const jargon of JARGON) assert.doesNotMatch(text, jargon, `summary line should not use ${jargon}`);
  });

  test('"Why this tool exists" starts with the motivation in plain words, then the three ideas', async () => {
    const { c } = await intro();
    const why = c.$('guide-why');
    const [motivation, lead] = [...why.querySelectorAll('p')].map(clean);
    assert.match(motivation, /take their word/);
    for (const jargon of JARGON) assert.doesNotMatch(motivation, jargon, `motivation should not use ${jargon}`);
    assert.match(lead, /three simple ideas/);
    const ideas = [...why.querySelectorAll('li')].map(clean);
    assert.equal(ideas.length, 3);
    assert.match(ideas[0], /^Commit first\./);
    assert.match(ideas[1], /^A random number nobody controls\./);
    assert.match(ideas[2], /^Anyone can check\./);
    assert.match(ideas[0], /fingerprint.*short code/i, 'fingerprint is explained in the first idea');
    assert.match(ideas[1], /drand.*public randomness service/i, 'drand is explained in the second idea');
  });

  test('the old awkward lead-in is gone, and the steps are four list items', async () => {
    const { c, card } = await intro();
    assert.doesNotMatch(clean(card), /looks like this/i);
    assert.equal(c.$('guide-steps').querySelectorAll('ol > li').length, 4);
  });

  test('each step points back to its idea', async () => {
    const { c } = await intro();
    const [s1, s2, s3, s4] = [...c.$('guide-steps').querySelectorAll('li')].map(clean);
    assert.match(s1, /moment the random number will come from/);
    assert.match(s2, /commitment/);
    assert.match(s3, /random number/);
    assert.match(s4, /result/); assert.match(clean(c.$('guide-steps').querySelector('ol + p')), /anyone can check/i);
  });

  test('the formula appears only in "What happens inside the draw" and the guide, and hash is explained first', async () => {
    const { c } = await intro();
    assert.doesNotMatch(clean(c.$('guide-why')), /SHA-256/);
    assert.doesNotMatch(clean(c.$('guide-steps')), /SHA-256/);
    const inside = clean(c.$('guide-inside'));
    assert.match(inside, /SHA-256\(randomness \+ "\|" \+ playerName\)/);
    assert.match(inside, /hash, a scrambled code/i);
  });

  test('every section has the turning-arrow style', async () => {
    const { c, kids } = await intro();
    assert.ok(kids.slice(2).every(d => /\bpp-details\b/.test(d.className)));
    const css = [...c.document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    assert.match(css, /details\.pp-details\[open\][^{]*summary::before\s*\{[^}]*rotate\(/, 'the arrow turns when a section is open');
  });
});

// ---------------------------------------------------------------------------------------------
describe('date, hour and minute row (iPad layout)', () => {
  test('every column can shrink, so the date field cannot spill into the hour field', async () => {
    const c = await boot();
    const date = c.$('tp-date'), hour = c.$('tp-hour'), minute = c.$('tp-minute');
    for (const el of [date, hour, minute]) {
      assert.match(el.className, /\bmin-w-0\b/, `${el.id} can shrink`);
      assert.match(el.className, /\bw-full\b/);
      assert.match(el.parentElement.className, /\bmin-w-0\b/, `${el.id} column can shrink`);
    }
    const grid = date.parentElement.parentElement;
    assert.match(grid.className, /minmax\(0,/, 'columns that are allowed to shrink');
  });

  test('date inputs have a rule that lets them shrink, plus Safari-specific handling', async () => {
    const css = [...(await boot()).document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    const rules = [...css.matchAll(/([^{}]*input\[type="date"\][^{}]*)\{([^}]*)\}/g)].map(m => ({ selector: m[1], body: m[2] }));
    assert.ok(rules.length >= 1, 'a rule targets date inputs');
    assert.ok(rules.some(r => /min-width\s*:/.test(r.body) && /\bwidth\s*:|max-width\s*:/.test(r.body)), 'it limits how wide the field can grow');
    assert.ok(rules.some(r => /-webkit-/.test(r.selector + r.body)) || /@supports[^{]*-webkit-/.test(css), 'something is specific to WebKit/Safari');
  });
});
