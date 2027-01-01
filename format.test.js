'use strict';
// The format announcement: rules published while signups are open, committed with the draw, and checked afterwards.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain, mulberry32 } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const sha = t => require('node:crypto').createHash('sha256').update(t).digest('hex');
const names = (n, p = 'P') => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]');
const visible = (c, id) => !c.$(id).classList.contains('hidden');
const settle = () => H.sleep(40);
const FP = /Format fingerprint: (?:`|\[ICODE\])([0-9a-f]{64})/;

function fill(c, values) {
  const set = (id, v) => { const el = c.$(`ann-${id}`); if (el.type === 'checkbox') el.checked = v; else el.value = String(v); el.dispatchEvent(new c.window.Event(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', { bubbles: true })); };
  if (values.format === 'rr+') values = { ...values, format: 'rr', 'next-kind': values.kind || 'bracket' };
  for (const [id, v] of Object.entries({ on: true, community: 'PP', tournament: 'Winter Cup', ...values })) if (id !== 'kind') set(id, v);
}
// Copies the announcement for a draw in the future, or for the time that the helpers use
async function announce(c, values = {}, ts) {
  fill(c, values);
  if (ts) { c.$('tp-output').textContent = ts; await c.window.eval('renderAnnouncement()'); }
  await settle();
  return H.copyThrough(c, 'btn-copy-announcement').then(async post => { await settle(); return post; });
}
const format = c => c.document.querySelectorAll('.fmt-select');
const useFormat = (c, fmt) => { const s = format(c)[0]; s.value = fmt; s.dispatchEvent(new c.window.Event('change')); };
// A tournament that is announced with its format, posted and drawn. The clock of the page stands before the draw time.
async function host(values, draw, { fmt = 'md', change } = {}) {
  const c = await boot();
  c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 - 3600e3}`);
  useFormat(c, fmt);
  const post = await announce(c, values, H.TS);
  c.$('btn-tp-use').click();
  c.$('gen-seeded').value = draw.seeded || ''; c.$('gen-players').value = draw.players;
  c.$('gen-players').dispatchEvent(new c.window.Event('input'));
  if (change) change(c);
  await settle();
  c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 + 60e3}`);
  await H.fetchDrand(c);
  const listPost = await H.copyThrough(c, 'btn-copy-listpost');
  await H.generate(c);
  return { c, post, listPost, resultsPost: await H.copyThrough(c, 'btn-copy-results') };
}
const check = async (posts, change) => { const v = await H.verifierFrom(posts, change), r = await H.runVerify(v); return { v, ...r }; };

const rnd = mulberry32(2912), pick = a => a[Math.floor(rnd() * a.length)];
const WORDS = ['Gen 9 OU', '**bold**', 'https://a.b/c_d(e)_f', 'see https://pp.org/x?y=1&z=[2].', 'https://a.b/[/B]c', 'https://a.b/[/URL]', 'https://a.b/\\_x\\*', '- dash', '1. first', '> quote', '# head', '`code`', '[B]x[/B]', '[*]', '\\', '__u__', '~~', 'Pairings', 'Version: 2', 'Final player list', 'Other rules', 'Format: bracket', 'Groups: 9', 'é 日本 🎮', '\u200B', 'a  b', '@Ann', '<b>', '&amp;', '-# small', '+', 'Draw time: now', 'Unix timestamp 1700000000', 'Substitutes (priority order):', '* x', '•'];
const randomRules = () => Array.from({ length: Math.floor(rnd() * 5) }, () => Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => pick(WORDS)).join(pick([' ', ', ', ' '])));
const randomForm = P => { const ids = plain(P.get('DEFAULT_RANKING')).map(r => r.id); for (let i = ids.length - 1; i; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return { format: pick(['bracket', 'double', 'rr', 'rr']), next: pick(['', 'bracket', 'double', 'double1']), reset: rnd() < 0.5, pad: rnd() < 0.7, byeCap: pick(['half-minus-one', '0.25', '0.10', '0']), groups: Math.floor(rnd() * 17), groupMax: 3 + Math.floor(rnd() * 18), fcfs: pick([1, 0.625, 0]), bestOf: pick([1, 3, 5, 7, 9, 21]), playAll: pick([0, 0, 2, 3, 10]),
    ranking: ids.map(id => ({ id, on: rnd() < 0.5 })), diagonal: rnd() < 0.5, through: 1 + Math.floor(rnd() * 5), mode: pick(['full', 'part', 'fixed']), apart: rnd() < 0.5, nextBestOf: pick([1, 3, 5]) }; };

describe('the text of a format', () => {
  test('GOLDEN: the text and its fingerprint never change (if this fails, published formats can no longer be checked)', async () => {
    const c = await boot(), post = await announce(c, { format: 'rr+', groups: 4, 'group-max': 5, sets: 3, diagonal: true, through: 2, mode: 'part', apart: true, 'next-sets': 5, other: 'Gen 9 OU\n- One week per round' });
    const text = ['Community: PP', 'Tournament: Winter Cup', 'Format: round robin, then single elimination', 'Groups: 4', 'Maximum group size: 5', 'First-Come-First-Serve percentage: 100%', 'Sets: First-to-2-wins (~best of 3)',
      'Ranking: set points, then battle points, then head-to-head, then set win ratio, then battle win ratio, then battle difference', 'Walkovers and adjudged wins: 0.7 of the points for whatever was not played', 'Going through from each group: 2',
      'Places in the bracket: part-drawn, only the group winners are seeded, players from the same group are kept apart in round one', 'Sets in the bracket: First-to-3-wins (~best of 5)', 'Other rules', 'Gen 9 OU', 'One week per round'].join('\n');
    assert.equal(stored(c)[0].rules, text);
    assert.equal(post.match(FP)[1], sha(text));
    assert.equal(sha(text), '6594488fd44316fcd0b2009bedea4a3d9d2893895e287987a845b56b4f8ccd8a');
  });

  test('every combination of settings can be read back from its text', async () => {
    const P = page(await boot());
    for (let i = 0; i < 600; i++) {
      const f = { ...randomForm(P), other: plain(P.call('ownRules', randomRules().join('\n'))) }, text = P.call('formatText', f, { community: pick(['', 'PP', 'A: B']), tournament: pick(['', 'Cup']) }), g = P.call('readFormat', text);
      assert.ok(g, text);
      assert.deepEqual(plain(P.call('formatRules', g)), plain(P.call('formatRules', f)));
      assert.deepEqual(plain(g.other), f.other);
    }
    // Announced when it was still called a bracket: the settings are the same
    for (const t of ['bracket', 'rr']) { const f = { ...randomForm(P), format: t, next: 'bracket', other: ['Format: bracket'] }, now = P.call('formatText', f, {}), old = now.replace(/single elimination/, t === 'rr' ? 'a bracket' : 'bracket'); assert.notEqual(old, now); assert.deepEqual(plain(P.call('readFormat', old)), plain(P.call('readFormat', now))); }
    for (const bad of ['', 'x', 'Format: bracket', 'Format: chess\nSets: 1']) assert.equal(P.call('readFormat', bad), null, bad);
  });

  test('the post gives the same text when it is pasted: both formats, from the screen, in parts, and between other posts', async () => {
    const c = await boot(), P = page(c); let parts = 0;
    for (let i = 0; i < 400; i++) {
      const rules = randomRules(), many = i % 8 === 0 ? names(60, 'A rule with quite a few words in it, number ') : [];
      const f = { ...randomForm(P), other: plain(P.call('ownRules', [...rules, ...many].join('\n'))) }, text = P.call('formatText', f, { community: pick(['', 'P_P *x*']), tournament: 'Cup' });
      const doc = P.call('formatDoc', Number(H.TS), text, sha(text), pick(['', 'Lutra']));
      const read = (post, extra = []) => { const r = plain(P.call('parsePost', post)), { extra: also, ...a } = r.announcement; assert.deepEqual([...new Set(also)], extra, 'nothing honest is pointed out'); return a; }, list = '## Final player list\n\n**Version:** 2\n\n**Draw time:** x (Unix timestamp `1765985580`)';
      for (const fmt of ['md', 'bb']) assert.deepEqual(read(P.call('renderDoc', doc, fmt)), { text, stated: sha(text) }, fmt);
      const md = P.call('renderDoc', doc, 'md');
      assert.deepEqual([md + '\n\n' + list, list + '\n\n' + md].map(p => { const r = plain(P.call('parsePost', p)); return [r.announcement?.text, r.listPost, r.ts, r.groups]; }), Array(2).fill([text, true, '1765985580', undefined]));
      const split = P.call('splitPost', doc, 2000, 'Format announcement');
      if (split.length > 1) {
        parts++;
        assert.ok([...split].every(m => m.length <= 2000));
        assert.deepEqual(read([...split].join('\n\nLutra — Today at 16:00\n\n'), ['Lutra — Today at 16:00']), { text, stated: sha(text) }, 'in parts');
        assert.match(plain(P.call('parsePost', split[0])).missingParts.join(), /part 2|parts 2/);
      }
      // As shown on the page: no markup left
      const div = c.document.createElement('div'); div.innerHTML = P.call('renderDoc', doc, 'html');
      const screen = [...div.querySelectorAll('h2, p, li, blockquote')].map(e => e.innerHTML.split('<br>').map(h => { const x = c.document.createElement('i'); x.innerHTML = h; return x.textContent; }).join('\n')).join('\n');
      if (!f.other.some(l => l.startsWith('> ') || l === 'Version: 2')) assert.equal(read(screen).text, text, screen);   // the screen does not tell such a line from a quote box or the start of another post; it is then reported as changed
    }
    assert.ok(parts > 20);
  });

  test('a changed word, number or order gives another fingerprint', async () => {
    const c = await boot(), post = await announce(c, { format: 'rr', other: 'Gen 9 OU\nOne week per round' }), P = page(c);
    for (const [from, to] of [['Gen 9', 'Gen 8'], ['100%', '0%'], ['set points, then battle points', 'battle points, then set points'], ['- One week per round', ''], ['Winter Cup', 'Summer Cup'], ['**Sets:**', '**Prize:** none  \n**Sets:**']]) {
      assert.ok(post.includes(from), from);
      const r = plain(P.call('parsePost', post.replace(from, to))).announcement;
      assert.notEqual(sha(r.text), r.stated, from);
    }
  });
});

describe('announcing a format', () => {
  test('it is optional: without it the announcement, the posts and the draw policy are as before', async () => {
    const c = await boot(), post = await H.copyThrough(c, 'btn-copy-announcement');
    assert.match(post, /^## Pairings announcement/);
    assert.doesNotMatch(post, /Format/);
    assert.equal(visible(c, 'ann-fields'), false);
    const d = await H.hostDraw(c, { players: names(6).join('\n') });
    assert.doesNotMatch(d.listPost + d.resultsPost, /Format fingerprint|format announcement/);
    assert.equal(visible(c, 'format-note'), false);
    const P = page(c), list = ['v'];
    assert.equal(await P.call('drawPolicyHash', list, [], { version: 2, rulesHash: '' }, H.TS), await P.call('drawPolicyHash', list, [], { version: 2 }, H.TS));
  });

  test('only the fields that matter are shown, and the names are those of the Generate tab', async () => {
    const c = await boot();
    fill(c, { format: 'bracket' }); await settle();
    assert.deepEqual(['groups-field', 'ranking-field', 'next', 'bye-cap-field', 'fcfs-field'].map(x => visible(c, 'ann-' + x)), [false, false, false, true, true]);
    fill(c, { pad: false }); assert.deepEqual(['bye-cap-field', 'fcfs-field'].map(x => visible(c, 'ann-' + x)), [false, false]);
    fill(c, { format: 'rr+', mode: 'fixed' }); assert.deepEqual(['groups-field', 'ranking-field', 'next', 'apart-field'].map(x => visible(c, 'ann-' + x)), [true, true, true, false]);
    assert.equal(c.$('gen-tournament').value, 'Winter Cup');
    c.$('gen-tournament').value = 'Spring Cup'; c.$('gen-tournament').dispatchEvent(new c.window.Event('input')); await settle();
    assert.equal(c.$('ann-tournament').value, 'Spring Cup');
    assert.match(c.$('tp-preview').textContent, /Tournament: Spring Cup/);
  });

  test('the form is remembered, and opening the draw again shows the format as it was posted', async () => {
    const c = await boot();
    await announce(c, { format: 'rr', groups: 3, 'group-max': 6, sets: 'all 3', other: 'Gen 9 OU' });
    const [saved] = stored(c), storage = Object.fromEntries(Object.entries(c.window.localStorage));
    const later = await boot({ storage }); await settle();
    assert.deepEqual(['on', 'format', 'groups', 'sets', 'other'].map(id => id === 'on' ? later.$('ann-on').checked : later.$('ann-' + id).value), [true, 'rr', '3', 'all 3', 'Gen 9 OU']);
    const clean = await boot({ storage: { 'pp-history': storage['pp-history'] } });
    await clean.window.eval('openSavedDraw')(saved.id); await settle();
    assert.equal(clean.$('ann-sets').value, 'all 3');
    assert.ok(clean.$('tp-preview').textContent.includes(saved.rulesHash));
    assert.deepEqual([clean.$('opt-format').value, clean.$('opt-groups').value, clean.$('opt-group-max').value], ['rr', '3', '6'], 'the draw settings are filled in');
    assert.match(clean.$('format-note').textContent, /This is the format you announced/);
    // Another format for the same tournament is a correction
    fill(clean, { sets: 5 }); await settle();
    assert.match(clean.$('ann-note').textContent, /post it as a correction/);
  });

  test('continuing without copying the format says that it is not part of the draw', async () => {
    const c = await boot(); fill(c, { other: 'x' }); await settle(); c.$('btn-tp-use').click();
    assert.match(H.toastText(c), /not part of the draw yet/); assert.equal(c.window.eval('getOptions().rulesHash'), '');
    c.$('tab-timestamp').click(); await announce(c, { other: 'x' }); H.toastText(c); c.$('toast').textContent = ''; c.$('btn-tp-use').click(); assert.equal(H.toastText(c), '');
  });

  test('damaged saved settings and texts are refused or repaired', async () => {
    for (const bad of ['null', '[]', '{"settings":{"format":"x","ranking":"y","other":5,"sets":{}},"on":1}', '{"settings":null,"on":true}', '{{']) { const c = await boot({ storage: { 'pp-format': bad } }); fill(c, {}); await settle(); assert.match(c.$('tp-preview').textContent, FP.source.includes('x') ? FP : /Format fingerprint: [0-9a-f]{64}/, bad); }
    const c = await boot(); await announce(c, { other: 'Gen 9 OU' });
    const [d] = stored(c), empty = await boot(), file = x => JSON.stringify({ app: 'pokemon-perfect-pairings', draws: [{ ...d, ...x }] });
    assert.deepEqual(plain(await empty.window.eval('importHistory')(file({ rules: d.rules.replace('9', '8') }))), { added: 0, known: 0, bad: 1 });
    assert.deepEqual(plain(await empty.window.eval('importHistory')(file({}))), { added: 1, known: 0, bad: 0 });
  });

  test('a long format is copied in parts, and saved', async () => {
    const c = await boot(); fill(c, { other: names(80, 'A rule that takes up some room in the post, number ').join('\n') }); await settle();
    assert.equal(visible(c, 'ann-parts'), true);
    const buttons = [...c.document.querySelectorAll('#ann-parts [data-part]')]; assert.ok(buttons.length > 1);
    buttons[1].click(); await H.waitFor(() => c.copied.length); await settle();
    assert.match(c.copied[0], /Format announcement, part 2 of/);
    assert.equal(stored(c).length, 1);
  });

  test('while another draw is locked on the Generate tab, a format can be announced for a different tournament', async () => {
    const c = await boot(); await H.hostDraw(c, { players: names(4).join('\n') });
    const before = c.$('gen-tournament').value;
    await announce(c, { tournament: 'Next Cup', other: 'x' });
    assert.equal(c.$('gen-tournament').value, before);
    const entry = stored(c).find(d => /^announced/.test(d.id));
    assert.equal(entry.event.tournament, 'Next Cup'); assert.match(entry.rules, /Tournament: Next Cup/);
    assert.equal(c.window.eval('lastDraw.rulesHash'), '', 'the locked draw is not touched');
  });
});

describe('a draw under an announced format', () => {
  for (const fmt of ['md', 'bb']) test(`commits it, and all posts together verify (${fmt})`, async () => {
    const { c, post, listPost, resultsPost } = await host({ format: 'rr', groups: 2, 'group-max': 4, other: 'Gen 9 OU\nhttps://pp.org/a_b' }, { players: names(8).join('\n') }, { fmt }), hash = post.match(FP)[1];
    assert.ok(listPost.includes(hash) && resultsPost.includes(hash));
    assert.doesNotMatch(listPost, /Changed from the announced/);
    const [d] = stored(c); assert.equal(stored(c).length, 1); assert.equal(d.rulesHash, hash);
    for (const posts of [[post, listPost, resultsPost], [resultsPost, listPost, post]]) {
      const r = await check(posts); assert.match(r.banner, /VERIFIED/, r.banner + r.toast); assert.match(r.banner, /The format announcement is the one committed with this draw/); assert.doesNotMatch(r.banner, /⚠️/);
    }
    // The settings are only in the announcement, so without it there is nothing to check yet, whatever is pasted first
    for (const p of [listPost, resultsPost]) { assert.match(p, /Settings:(?:\*\*|\[\/B\]) as in the format announcement/); assert.doesNotMatch(p, /Maximum group size|First-Come-First-Serve percentage/); }
    const without = await check([listPost, resultsPost]); assert.equal(without.banner, ''); assert.match(without.toast, /settings of this draw are in its format announcement. Paste that post here too/);
    for (const order of [[listPost, post, resultsPost], [listPost, resultsPost, post], [resultsPost, listPost, post], [resultsPost, post, listPost]]) {
      const w = await H.verifierFrom([order[0]]); assert.match(H.toastText(w), /Paste that post here too/);
      for (const p of order.slice(1)) { w.$('ver-paste').value = p; w.$('btn-fill-post').click(); }
      const r = await H.runVerify(w); assert.match(r.banner, /VERIFIED.*the one committed/, r.banner + r.toast); assert.doesNotMatch(r.banner, /⚠️/);
    }
    // Somebody who then checks another draw is not held up by the first one
    const plainDraw = await H.hostDraw(await boot(), { players: names(5).join('\n') }), next = await H.verifierFrom([listPost]);
    for (const p of [plainDraw.listPost, plainDraw.resultsPost]) { next.$('ver-paste').value = p; next.$('btn-fill-post').click(); } assert.match((await H.runVerify(next)).banner, /VERIFIED/);
    // One post after the other
    const v = await H.verifierFrom([post]); for (const p of [listPost, resultsPost]) { v.$('ver-paste').value = p; v.$('btn-fill-post').click(); }
    assert.match((await H.runVerify(v)).banner, /VERIFIED.*the one committed/);
    const link = await boot({ hash: resultsPost.match(/#v=[A-Za-z0-9_-]+/)[0] }); await H.waitFor(() => H.resultVisible(link));
    assert.match(link.$('verify-status-banner').textContent, /PAIRINGS MATCH/); assert.equal(link.$('ver-rules').value, hash);
    c.$('btn-send-to-verify').click(); assert.match((await H.runVerify(c)).banner, /VERIFIED.*the one committed/);
  });

  test('changed rules never get a green pass', async () => {
    const A = await host({ format: 'bracket', other: 'Gen 9 OU' }, { players: names(8).join('\n') }), B = await host({ format: 'bracket', other: 'Gen 8 OU' }, { players: names(8).join('\n') });
    const edited = await check([A.post.replace('Gen 9', 'Gen 8'), A.listPost, A.resultsPost]); assert.doesNotMatch(edited.banner, /VERIFIED/); assert.match(edited.banner, /does not match its own fingerprint/);
    const other = await check([B.post, A.listPost, A.resultsPost]); assert.doesNotMatch(other.banner, /VERIFIED/); assert.match(other.banner, /not the format announcement that the host committed to/);
    const cut = await check([A.post.split('> Format fingerprint')[0], A.listPost, A.resultsPost]); assert.doesNotMatch(cut.banner, /VERIFIED/);
    const [a, b] = [A.post, B.post].map(p => p.match(FP)[1]);
    for (const posts of [[A.listPost.replace(a, b), A.resultsPost], [A.listPost, A.resultsPost.replaceAll(a, b)], [A.listPost.replace(/> Format fingerprint.*/, ''), A.resultsPost]]) assert.doesNotMatch((await check(posts)).banner, /VERIFIED/);
    assert.doesNotMatch((await check([A.listPost.replaceAll(a, b), A.resultsPost.replaceAll(a, b)])).banner, /VERIFIED/, 'the draw policy covers it');
    assert.doesNotMatch((await check([A.listPost, A.resultsPost], v => { v.$('ver-rules').value = ''; })).banner, /VERIFIED/);
  });

  test('a rule that somebody adds to the post is never passed over in silence', async () => {
    const { post, listPost, resultsPost } = await host({ format: 'bracket', other: 'Gen 9 OU\nOne week per round' }, { players: names(8).join('\n') }), at = '- One week', swap = (a, b) => { assert.ok(post.includes(a)); return post.replace(a, b); };
    for (const p of [swap(at, `- No legendaries\n${at}`), swap(at, `> No legendaries\n${at}`), swap(at, `No legendaries\n${at}`), swap('**Format:**', '**Prize:** none  \n**Format:**'), swap('**Format:**', '> Prize: none\n\n**Format:**'), swap('**Format:**', '**Draw time:** never  \n**Format:**').replace('**Tournament:**', '**Draw time:** x  \n**Tournament:**')]) {
      const r = await check([p, listPost, resultsPost]); assert.ok(!/VERIFIED/.test(r.banner) || p.includes('Draw time:** never'), r.banner);
    }
    // Where names and times of Discord can stand, and below the fingerprint, it is shown
    for (const p of [swap(at, `Format announcement, part 1 of 1\nNo legendaries\n${at}`), swap('**Format:**', 'Format announcement, part 1 of 1\nNo legendaries\n**Format:**'), `${post}\n\nNo legendaries`]) {
      const r = await check([p, listPost, resultsPost]); assert.match(r.banner, /lines that its fingerprint does not cover, so they are not part of the rules: “No legendaries”\./);
    }
    assert.doesNotMatch((await check([post, listPost, resultsPost])).banner, /does not cover/);
  });

  test('a rule that is too long is cut, and the host is told', async () => {
    const c = await boot(); fill(c, { other: `${'x'.repeat(495)} https://a.b/(c)` }); await settle(); assert.match(c.$('ann-note').textContent, /up to 500 characters/);
    fill(c, { other: 'short' }); await settle(); assert.equal(c.$('ann-note').textContent, '');
  });

  test('other settings than announced are said on the page, in the list post and to whoever checks', async () => {
    const { c, post, listPost, resultsPost } = await host({ format: 'rr', groups: 2, 'group-max': 4 }, { players: names(9).join('\n') }, { change: x => { x.$('opt-groups').value = '3'; x.$('opt-groups').dispatchEvent(new x.window.Event('change')); } });
    assert.match(c.$('format-note').textContent, /Different from the format you announced. Groups: 3 \(announced: 2\)/);
    assert.match(listPost, /\*\*Changed from the announced format:\*\* Groups: 3 \(announced: 2\)/);
    const r = await check([post, listPost, resultsPost]); assert.match(r.banner, /VERIFIED/); assert.match(r.banner, /⚠️ The draw is different from the format announcement. Groups: 3 \(announced: 2\)/);
  });

  test('a number of groups that signups decide is never a change', async () => {
    const { listPost } = await host({ format: 'rr', groups: 0, 'group-max': 4 }, { players: names(9).join('\n') }, { change: x => { x.$('opt-groups').value = '3'; x.$('opt-groups').dispatchEvent(new x.window.Event('change')); } });
    assert.doesNotMatch(listPost, /Changed from/);
  });

  test('it can be left out, and a list post that does not mention it is pointed out', async () => {
    const { post, listPost, resultsPost } = await host({ format: 'bracket' }, { players: names(8).join('\n') }, { change: x => x.$('btn-format-drop').click() });
    assert.doesNotMatch(listPost + resultsPost, /Format fingerprint/);
    const r = await check([post, listPost, resultsPost]); assert.match(r.banner, /VERIFIED/); assert.match(r.banner, /does not mention this format announcement/);
  });

  test('a new commitment keeps the format, another tournament does not, and a moved draw time finds it again', async () => {
    const { c } = await host({ format: 'bracket' }, { players: names(8).join('\n') }), hash = stored(c)[0].rulesHash;
    c.$('btn-new-commitment').click(); c.$('btn-new-commitment').click(); await settle();
    assert.equal(c.window.eval('getOptions().rulesHash'), hash);
    await H.newDraw(c); await settle();
    assert.equal(c.window.eval('getOptions().rulesHash'), '');
    const m = await boot(); await announce(m, { format: 'bracket' });
    m.$('gen-timestamp').value = H.TS; m.$('gen-timestamp').dispatchEvent(new m.window.Event('input')); await settle();
    assert.equal(m.window.eval('getOptions().rulesHash'), stored(m)[0].rulesHash);
    m.$('gen-tournament').value = 'Other'; m.$('gen-tournament').dispatchEvent(new m.window.Event('input')); await settle();
    assert.equal(m.window.eval('getOptions().rulesHash'), '');
  });

  test('it opens again from History with the same posts, also in another browser', async () => {
    const { c, resultsPost } = await host({ format: 'rr', groups: 2, 'group-max': 4 }, { players: names(8).join('\n') }), other = await boot();
    assert.deepEqual(plain(await other.window.eval('importHistory')(JSON.stringify({ app: 'pokemon-perfect-pairings', draws: stored(c) }))), { added: 1, known: 0, bad: 0 });
    await other.window.eval('openSavedDraw')(stored(c)[0].id); await H.waitFor(() => other.$('plain-text-output').value); await settle();
    assert.equal(other.window.eval('buildResultsPost()'), resultsPost.replace(/\n\n\*\*Verify:.*$/s, m => m));
    assert.equal(other.$('policy-fingerprint').textContent, stored(c)[0].id);
  });

  test('60 random formats and draws: every honest set of posts verifies', async () => {
    let n = 0;
    for (let i = 0; i < 60; i++) {
      H.closeOld(3);
      const kind = pick(['bracket', 'double', 'rr', 'rr+']), size = 6 + Math.floor(rnd() * 8), other = randomRules().join('\n');
      const h = await host({ format: kind, groups: pick([0, 1, 2]), 'group-max': 7, pad: rnd() < 0.7, fcfs: pick([1, 0.625, 0]), sets: pick([1, 3, 5]), other }, { seeded: 'Seed', players: names(size).join('\n') }, { fmt: pick(['md', 'bb']) });
      const r = await check([h.post, h.listPost, h.resultsPost]);
      assert.match(r.banner, /VERIFIED/, r.banner + r.toast + JSON.stringify(other)); assert.match(r.banner, /the one committed/); assert.doesNotMatch(r.banner, /⚠️/); n++;
    }
    assert.equal(n, 60);
  });
});

describe('results under an announced format', () => {
  const rr = { format: 'rr+', groups: 2, 'group-max': 4, sets: 'all 2', diagonal: true, through: 2, mode: 'full', apart: true, 'next-sets': 7 };
  test('sets and ranking start as announced, changes are pointed out, and one click undoes them', async () => {
    const { c } = await host(rr, { players: names(8).join('\n') }); c.$('btn-to-play').click();
    assert.equal(c.$('play-best-of').value, 'all 2'); assert.equal(c.$('ranking-diagonal').checked, true);
    assert.match(c.$('play-format').textContent, /Played and ranked by the format you announced/); assert.equal(visible(c, 'btn-play-format'), false);
    c.$('play-best-of').value = '5'; c.$('play-best-of').dispatchEvent(new c.window.Event('change'));
    c.$('ranking-diagonal').checked = false; c.$('ranking-diagonal').dispatchEvent(new c.window.Event('change', { bubbles: true }));
    assert.match(c.$('play-format').textContent, /Sets: First-to-3-wins \(~best of 5\) \(announced: All 2 battles played\)\. Walkovers and adjudged wins: full points/);
    c.window.eval(`setResult('A.1.1', { win: 0, go: null, a: 3, b: 0, t: 0, how: '', at: 0, note: '' })`);
    assert.match(c.$('play-preview').textContent, /Format fingerprint: [0-9a-f]{64}Changed from the announced format: Sets:/);
    c.$('btn-play-format').click();
    assert.equal(c.$('play-best-of').value, 'all 2'); assert.equal(visible(c, 'btn-play-format'), false); assert.equal(stored(c)[0].results['A.1.1'].a, 3);
  });

  test('the bracket after the groups starts as announced, commits the same format, and verifies with it', async () => {
    const { c, post } = await host(rr, { players: names(8).join('\n') }), parent = stored(c)[0]; c.$('btn-to-play').click();
    assert.deepEqual([c.$('stage-count').value, c.$('stage-mode').value, c.$('stage-apart').checked], ['2', 'full', true]);
    assert.match(c.$('stage-format').textContent, /This is the bracket that you announced/);
    c.$('stage-mode').value = 'fixed'; c.$('stage-mode').dispatchEvent(new c.window.Event('change')); assert.match(c.$('stage-format').textContent, /Places in the bracket: fixed by the groups/);
    c.$('stage-mode').value = 'full'; c.$('stage-mode').dispatchEvent(new c.window.Event('change')); c.$('stage-apart').checked = true; c.$('stage-apart').dispatchEvent(new c.window.Event('change'));
    // The lower number in a group wins everything
    c.window.eval(`for (const m of playState().matches) { const n = x => Number(m.sides[x].slice(1)); setResult(m.key, { win: n(0) < n(1) ? 0 : 1, go: null, a: n(0) < n(1) ? 2 : 0, b: n(0) < n(1) ? 0 : 2, t: 0, how: '', at: 0, note: '' }); }`);
    c.$('btn-stage').click(); await H.waitFor(() => c.$('gen-players').value.split('\n').length === 4); await settle();
    assert.equal(c.$('ann-on').checked, false);
    assert.ok(c.$('tp-preview').textContent.includes(parent.rulesHash), 'the announcement of the bracket refers to it');
    assert.match(c.$('format-note').textContent, /belongs to the format you announced for the groups/);
    c.$('btn-copy-announcement').click(); await settle();
    const waiting = stored(c).find(d => /^announced/.test(d.id)); assert.equal(waiting.rulesHash, parent.rulesHash);
    const later = await boot({ storage: Object.fromEntries(Object.entries(c.window.localStorage)) }); await later.window.eval('openSavedDraw')(waiting.id); await settle();
    assert.equal(later.window.eval('getOptions().rulesHash'), parent.rulesHash); assert.equal(later.$('ann-on').checked, false); assert.equal(later.$('opt-format').value, 'bracket');
    later.$('gen-timestamp').value = H.TS; later.$('gen-timestamp').dispatchEvent(new later.window.Event('input')); await settle();
    assert.equal(later.window.eval('getOptions().rulesHash'), parent.rulesHash, 'a moved draw time keeps it');
    c.$('gen-timestamp').value = H.TS; c.$('gen-timestamp').dispatchEvent(new c.window.Event('input')); await settle();
    await H.fetchDrand(c); const list = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); const results = await H.copyThrough(c, 'btn-copy-results');
    assert.ok(list.includes(parent.rulesHash)); assert.doesNotMatch(list, /Changed from/);
    const r = await check([post, list, results]); assert.match(r.banner, /VERIFIED/, r.banner + r.toast); assert.match(r.banner, /the one committed/); assert.doesNotMatch(r.banner, /⚠️/);
    c.$('btn-to-play').click(); assert.equal(c.$('play-best-of').value, '7');
  });
});

describe('the format in the rest of the page', () => {
  test('the guide explains the fingerprint, and its example is right', async () => {
    const c = await boot(), guide = c.$('hash-guide-text').textContent, P = page(c);
    const lines = guide.match(/a format announcement with these ten lines:\n((?:  .*\n)+)/)[1].trimEnd().split('\n').map(l => l.slice(2)), hash = sha(lines.join('\n'));
    assert.equal(lines.length, 10);
    assert.ok(P.call('readFormat', lines.join('\n')), 'the page writes it like that');
    assert.ok(guide.includes(`Its format fingerprint is:\n  ${hash}`));
    const policy = await P.call('drawPolicyHash', ['Ash'], ['Alice', 'Bob', 'Cara'], { version: 2, pad: true, byeCap: 'half-minus-one', fcfs: 1, rulesHash: hash, event: { community: 'Perfect', tournament: 'Winter Cup', round: '1' } }, '1765985580');
    assert.ok(guide.includes(`give this policy fingerprint:\n  ${policy}`));
    const own = sha(`version 2\ncommunity \ntournament \nround \nts 5\nseeded 0\nunseeded 2\nA\nB\nformat=round-robin\ngroups=1\ngroupMax=20\nfcfs=1\nrules=${hash}`);
    assert.equal(await P.call('drawPolicyHash', [], ['A', 'B'], { version: 2, format: 'rr', groups: 1, groupMax: 20, fcfs: 1, rulesHash: hash }, 5), own, 'round robins too');
  });

  test('nothing typed into the rules can become part of the page', async () => {
    const c = await boot(); fill(c, { tournament: '<img src=x onerror=alert(1)>', other: '<script>alert(1)</script>\nhttps://a.b/"onclick="x\n[x](javascript:alert(1))\nhttps://a.b/<b>' }); await settle();
    const tags = new Set([...c.$('tp-preview').querySelectorAll('*')].map(e => e.tagName));
    for (const t of tags) assert.ok(['H2', 'P', 'BR', 'STRONG', 'CODE', 'A', 'UL', 'LI', 'BLOCKQUOTE'].includes(t), t);
    for (const a of c.$('tp-preview').querySelectorAll('a')) { assert.match(a.getAttribute('href'), /^https:\/\//); assert.deepEqual([...a.attributes].map(x => x.name).sort(), ['href', 'rel', 'target']); }
  });

  test('the Name Converter turns the post into the other format without changing its fingerprint', async () => {
    const c = await boot(), post = await announce(c, { format: 'rr+', other: 'Gen 9 OU, best of luck\nhttps://pp.org/a_b' }), P = page(c), out = P.call('convertPost', post, ['Sets', 'Ranking', 'Format', 'Bracket', 'May'], ['a', 'b', 'c', 'd', 'e']).text;
    assert.match(out, /\[HEADING=2\]Format announcement/);
    const r = plain(P.call('parsePost', out)).announcement; assert.equal(sha(r.text), r.stated);
  });

  test('without browser storage it still works', async () => {
    const c = await boot({ storageBlocked: true }); await announce(c, { other: 'x' });
    assert.match(c.copied[0], FP); assert.match(c.$('btn-copy-announcement').textContent, /Copy format announcement/);
  });
});

describe('a damaged or swapped format fingerprint', () => {
  test('a format fingerprint in the list post that is missing, changed or cut short never gives a green pass', async () => {
    const real = await host({ format: 'bracket', other: 'Gen 9 OU' }, { players: names(6).join('\n') });
    const other = await host({ format: 'bracket', other: 'Gen 8 OU' }, { players: names(6).join('\n') });
    const fp = real.post.match(FP)[1], wrong = other.post.match(FP)[1], line = /> Format fingerprint.*\n?/;
    assert.match((await check([real.post, real.listPost, real.resultsPost])).banner, /VERIFIED/);
    const damaged = {
      'line removed': real.listPost.replace(line, ''), 'label changed': real.listPost.replace('Format fingerprint:', 'Format finger-print:'),
      'cut short': real.listPost.replace(fp, fp.slice(0, 50)), 'left empty': real.listPost.replace(fp, ''), 'of another format': real.listPost.replace(fp, wrong)
    };
    for (const [what, listPost] of Object.entries(damaged)) {
      assert.notEqual(listPost, real.listPost, what);
      for (const posts of [[real.post, listPost, real.resultsPost], [listPost, real.resultsPost], [other.post, listPost, real.resultsPost]]) {
        const { banner, toast } = await check(posts);
        assert.ok(!banner.includes('VERIFIED'), `${what}: ${banner.slice(0, 120)}`);
        if (posts.length < 3) assert.match(toast, /Paste that post here too/, what); else assert.match(banner, /different format fingerprint/, what);
      }
    }
  });

  test('changing the format fingerprint by hand after the posts were read never gives a green pass', async () => {
    const real = await host({ format: 'bracket', other: 'Gen 9 OU' }, { players: names(6).join('\n') });
    const other = await host({ format: 'bracket', other: 'Gen 8 OU' }, { players: names(6).join('\n') }), wrong = other.post.match(FP)[1];
    for (const [posts, value] of [[[real.post, real.listPost, real.resultsPost], wrong], [[other.post, real.listPost, real.resultsPost], wrong], [[real.post, real.listPost, real.resultsPost], '']]) {
      const { banner } = await check(posts, v => { v.$('ver-rules').value = value; });
      assert.match(banner, /Draw Policy Fingerprint Does Not Match/);
    }
  });

  test('a problem with the format announcement is said once', async () => {
    const real = await host({ format: 'bracket', other: 'Gen 9 OU' }, { players: names(6).join('\n') });
    const { banner } = await check([real.post.replace('Gen 9 OU', 'Gen 8 OU'), real.listPost, real.resultsPost]);
    assert.equal(banner.split('does not match its own fingerprint').length, 2);
  });
});

describe('several tournaments and rounds', () => {
  const at = Number(H.TS), early = c => c.window.eval(`Date.now = () => ${at * 1000 - 3600e3}`);
  const type = (c, id, v) => { c.$(id).value = String(v); c.$(id).dispatchEvent(new c.window.Event('input', { bubbles: true })); };
  const note = c => visible(c, 'format-note') ? c.$('format-note').firstElementChild.textContent : '';
  const attached = c => c.window.eval('announced.hash');
  const ruleHash = (c, name) => stored(c).find(d => d.event.tournament === name)?.rulesHash;
  async function two() {
    const c = await boot(); early(c);
    await announce(c, { tournament: 'Cup A', format: 'rr', other: 'A rules' }, String(at));
    await announce(c, { tournament: 'Cup B', format: 'double', other: 'B rules' }, String(at + 600));
    return c;
  }

  test('announcing the next tournament does not rename the one before', async () => {
    const c = await two(), saved = stored(c);
    assert.deepEqual(saved.map(d => d.event.tournament).sort(), ['Cup A', 'Cup B']);
    for (const d of saved) assert.ok(d.rules.includes(`Tournament: ${d.event.tournament}`), 'the entry has the names that its rules have');
    type(c, 'gen-tournament', 'Cup C'); await settle();
    assert.deepEqual(stored(c).map(d => d.event.tournament).sort(), ['Cup A', 'Cup B']);
    assert.equal(attached(c), '', 'a tournament without a format does not get the rules of another one');
    // An announcement of only a draw time still takes its name from the Generate tab
    fill(c, { on: false, tournament: '' }); c.$('tp-output').textContent = String(at + 900); await c.window.eval('renderAnnouncement()');
    await H.copyThrough(c, 'btn-copy-announcement'); await settle();
    type(c, 'gen-tournament', 'Cup D'); await settle();
    assert.deepEqual(stored(c).map(d => d.event.tournament).sort(), ['Cup A', 'Cup B', 'Cup D']);
  });

  test('leaving a format out is only about that format', async () => {
    const c = await two(), a = ruleHash(c, 'Cup A'), b = ruleHash(c, 'Cup B');
    const go = async (name, ts) => { type(c, 'gen-tournament', name); type(c, 'gen-timestamp', ts); await settle(); };
    await go('Cup A', at); assert.equal(attached(c), a);
    c.$('btn-format-drop').click(); await settle();
    assert.equal(attached(c), ''); assert.match(note(c), /left out/);
    type(c, 'gen-players', 'x\ny'); await settle();
    assert.equal(attached(c), '', 'it stays left out while the form is filled in');
    await go('Cup C', at + 900);
    assert.equal(note(c), '', 'nothing to use again for a tournament without a format');
    await go('Cup A', at); assert.equal(attached(c), ''); assert.match(note(c), /left out/);
    await go('Cup B', at + 600); assert.equal(attached(c), b); assert.equal(c.$('opt-format').value, 'double');
    c.$('btn-format-drop').click(); await settle(); assert.equal(attached(c), '');
    c.$('btn-format-drop').click(); await settle(); assert.equal(attached(c), b, 'using it again brings back its own format');
  });

  test('a format announced without a round is found when the round is typed, and its entry becomes the draw', async () => {
    const first = await boot(); early(first);
    await announce(first, { tournament: 'Cup A', format: 'bracket', other: 'A rules' }, String(at));
    const saved = first.window.localStorage.getItem('pp-history'), hash = ruleHash(first, 'Cup A');
    for (const ts of [at, at + 600]) for (const name of ['Cup A', 'Cup B']) {
      const c = await boot(); early(c); c.window.localStorage.setItem('pp-history', saved);
      type(c, 'gen-timestamp', ts); type(c, 'gen-community', 'PP'); type(c, 'gen-tournament', name); type(c, 'gen-round', '1'); await settle();
      assert.equal(attached(c), name === 'Cup A' ? hash : '', `${name} at ${ts}`);
      if (ts !== at) continue;
      type(c, 'gen-players', names(4).join('\n')); await settle();
      await H.copyThrough(c, 'btn-copy-listpost'); await settle();
      assert.deepEqual(stored(c).map(d => d.event.tournament).sort(), name === 'Cup A' ? ['Cup A'] : ['Cup A', 'Cup B']);
      assert.equal(stored(c).find(d => d.event.round === '1').rulesHash, name === 'Cup A' ? hash : '');
    }
  });

  test('an edit in the instant after clicking copy is copied and saved whole', async () => {
    const c = await boot(); early(c);
    fill(c, { tournament: 'Cup D', other: 'D rules' }); c.$('tp-output').textContent = String(at); await c.window.eval('renderAnnouncement()');
    c.window.eval('copyText = async t => { window.copiedPost = t; return true; }');
    fill(c, { other: 'D rules 2' });
    c.$('btn-copy-announcement').click();
    fill(c, { tournament: 'Cup E', other: 'E rules' });
    await H.sleep(150);
    const [d] = stored(c), post = c.window.copiedPost;
    assert.ok(post.includes('E rules') && post.includes('Cup E') && !post.includes('Cup D'));
    assert.equal(d.event.tournament, 'Cup E'); assert.ok(d.rules.includes('Tournament: Cup E')); assert.equal(post.match(FP)[1], d.rulesHash);
  });

  test('results saved in another tab meanwhile are kept', async () => {
    const { c } = await host({ format: 'bracket' }, { players: names(4).join('\n') });
    // The other tab saves a result while this one is open
    const other = { ...stored(c)[0], results: { '1.1': [0, 2, 0] } }, kept = plain(c.window.eval('cleanResults')(other.results));
    assert.equal(Object.keys(kept).length, 1);
    c.window.localStorage.setItem('pp-history', JSON.stringify([other]));
    type(c, 'gen-author', 'Someone'); await settle();
    assert.equal(stored(c)[0].author, 'Someone'); assert.deepEqual(stored(c)[0].results, kept);
  });
});

describe('what an announcement takes over from the one before', () => {
  const TITLE = { defence: true, reigning: 'Old Champ', 'defence-sets': '5' }, ticked = c => [c.$('ann-defence').checked, c.$('ann-reigning').value, c.$('ann-defence-sets').value], text = c => c.window.eval('shownFormat.text');
  const put = (c, v, how = 'change') => { c.$('ann-other').value = v; c.$('ann-other').dispatchEvent(new c.window.InputEvent('input', { bubbles: true, inputType: how === 'paste' ? 'insertFromPaste' : 'insertText' })); if (how === 'change') c.$('ann-other').dispatchEvent(new c.window.Event('change', { bubbles: true })); };

  test('a title match is for one tournament: a new draw and a new visit start without it, and everything else stays', async () => {
    const c = await boot(); await announce(c, { ...TITLE, sets: '5', other: 'Gen 9 OU' }); assert.match(text(c), /Title match: /); assert.deepEqual(ticked(c), [true, 'Old Champ', '5'], 'it stays on the form of its own announcement');
    const later = await boot({ storage: { 'pp-format': c.window.localStorage.getItem('pp-format') } }); assert.deepEqual(ticked(later), [false, '', '']); assert.equal(later.$('ann-sets').value, '5'); assert.equal(later.$('ann-other').value, 'Gen 9 OU');
    await H.newDraw(c, true); await settle(); assert.deepEqual(ticked(c), [false, '', '']); assert.doesNotMatch(text(c), /Title match/); assert.equal(c.$('ann-sets').value, '5'); assert.equal(c.$('ann-other').value, 'Gen 9 OU');
    // Opened from History it is there again, as it was posted
    c.document.querySelector('#history-list [data-action="open"]').click(); await settle(); await settle(); assert.deepEqual(ticked(c), [true, 'Old Champ', '5']); assert.equal(sha(text(c)), stored(c)[0].rulesHash);
  });
  test('it is not lost by reloading before the announcement is copied', async () => {
    const c = await boot(); fill(c, TITLE); await settle(); assert.deepEqual(ticked(await boot({ storage: { 'pp-format': c.window.localStorage.getItem('pp-format') } })), [true, 'Old Champ', '5']);
  });

  test('a whole format in the box for other rules is not written twice', async () => {
    const first = await boot(), post = await announce(first, { ...TITLE, other: 'Gen 9 OU\nFinal: streamed on Twitch' }), rules = text(first);
    for (const [name, pasted] of [['the text', rules], ['as the forum has it', await (async () => { useFormat(first, 'bb'); return H.copyThrough(first, 'btn-copy-announcement'); })()], ['with bullets', rules.split('\n').map(l => `* ${l}`).join('\n')], ['the whole post', post]]) for (const how of ['paste', 'change']) {
      const c = await boot(); fill(c, {}); put(c, `My own rule\n${pasted}`, how); await settle();
      assert.equal(text(c).match(/^Format: /gm).length, 1, name); assert.doesNotMatch(text(c), /Title match|Reigning/, name); assert.match(text(c), /\nOther rules\nMy own rule\nGen 9 OU$/, `${name}: ${text(c)}`); assert.match(c.$('toast').textContent, /already writes from the fields above/);
    }
    // One that this browser kept from before
    const c = await boot({ storage: { 'pp-format': JSON.stringify({ on: true, settings: { ...plain(first.window.eval('readForm()')), defence: false, other: rules.split('\n') } }) } }); assert.equal(c.$('ann-other').value, 'Gen 9 OU');
  });
  test('a host\'s own rules are left alone, also if they are called like one of the page\'s', async () => {
    const own = 'Final: streamed on Twitch\nFormat: Gen 9 OU\nSets: sleep clause\nRanking: see the ladder thread', c = await boot(); fill(c, {}); put(c, own); await settle(); assert.equal(c.$('ann-other').value, own); assert.ok(text(c).endsWith(`Other rules\n${own}`));
  });
  test('an announcement that was posted with its rules twice still opens and checks as it was', async () => {
    const c = await boot(); fill(c, { tournament: '' }); await settle(); const once = text(c), twice = `${once}\nOther rules\n${once}`, read = c.window.eval('readFormat')(twice); assert.ok(read); assert.equal(c.window.eval('formatText')(read, { community: 'PP' }), twice);
  });

  test('every rule that the page writes is known by its name, also in a part of a split post', async () => {
    const c = await boot(), labels = c.window.eval('FORMAT_LABELS'), seen = new Set(), rand = mulberry32(5), pick = a => a[Math.floor(rand() * a.length)];
    for (let i = 0; i < 1500; i++) {
      Object.entries({ format: pick(['bracket', 'double', 'bo3', 'gauntlet', 'rr', 'swiss', 'teams', 'teamdouble', 'teambo3', 'teamrr', 'teamdiv', 'teamswiss', 'teamgauntlet']), pad: rand() < 0.8, third: rand() < 0.5, solo: true, defence: true, reigning: 'X', 'defence-sets': '5', tiers: 'OU, UU', labels: 'OU, UU', swaps: 'subs', extra: pick(['0', '1']) }).forEach(([id, v]) => { const e = c.$(`ann-${id}`); if (e.type === 'checkbox') e.checked = v; else e.value = v; }); c.window.eval('showFormFields()');   // without the events, which would work out 1500 fingerprints
      for (const id of ['next-kind', 'then-kind', 'three', 'team-size', 'left']) { const e = c.$(`ann-${id}`), o = [...(e.options || [])].filter(x => !x.hidden && !x.disabled); if (o.length) { e.value = pick(o).value; } }
      c.window.eval('showFormFields()'); c.window.eval('formatRules(readForm())').forEach(([k]) => seen.add(k));
    }
    assert.ok(seen.size > 25, `only ${seen.size}`); for (const k of ['Title match', 'Reigning champion', 'Sets in the title match', 'Partner match']) assert.ok(seen.has(k), k);
    assert.deepEqual([...seen].filter(k => !labels.test(`${k}: x`)), []);
  });
});
