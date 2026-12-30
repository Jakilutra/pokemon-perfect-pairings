'use strict';
// Contact deadlines, the warnings from 24 hours before a deadline, the reminder post and the calendar file.
const { describe, test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { boot, page, plain } = H;
after(H.closeAll);
afterEach(() => H.closeOld(4));

const stored = c => JSON.parse(c.window.localStorage.getItem('pp-history') || '[]'), visible = (c, id) => !c.$(id).classList.contains('hidden'), state = c => c.window.eval('playState')();
const fire = (c, el, e) => el.dispatchEvent(new c.window.Event(e, { bubbles: true, cancelable: true })), change = (c, id, v) => { const e = c.$(id); if (typeof v === 'boolean') e.checked = v; else { e.value = v; assert.equal(e.value, v); } fire(c, e, 'input'); fire(c, e, 'change'); };
const win = (c, m, w = 0) => c.window.eval('setResult')(m.key, { win: w, go: null, a: w ? 0 : 2, b: w ? 2 : 0, t: 0, how: '', at: 0, note: '' });
const HOUR = 3600, now = () => Math.floor(Date.now() / 1000), dates = (c, d) => c.window.eval('saveResults')(() => d), due = c => [...c.document.querySelectorAll('#due-soon > div')].map(d => d.firstChild.textContent);
const start = async d => { const c = await boot(); await H.hostDraw(c, d); c.$('tab-play').click(); return c; }, four = { players: 'Ash\nBrock\nMisty\nGary' }, source = (c, fmt = 'md') => { const b = c.$('remind-preview')._blocks; return b ? c.window.eval('renderDoc')(b, fmt) : null; };

describe('deadlines and warnings', () => {
  test('a round has a contact deadline and a battle deadline, which are kept apart', async () => {
    const c = await start(four), field = (k, r) => c.document.querySelector(`#deadline-list [data-${k}="${r}"]`), type = (f, v) => { f.value = v; fire(c, f, 'change'); }; assert.equal(c.document.querySelectorAll('#deadline-list input').length, 4);
    type(field('contact', 1), '2027-01-02T12:00'); type(field('round', 1), '2027-01-05T12:00'); const at = t => Math.floor(new Date(t).getTime() / 1000); assert.deepEqual(stored(c)[0].contacts, { 1: at('2027-01-02T12:00') }); assert.deepEqual(stored(c)[0].deadlines, { 1: at('2027-01-05T12:00') }); assert.match(c.$('deadline-text').textContent, /1 of 2 rounds set, 1 with a contact deadline/); assert.equal(c.$('deadline-problem').textContent, '');
    win(c, state(c).matches[0]); assert.match(c.window.eval(`renderDoc(playDoc(playState()), 'md')`), /\*\*Contact deadline for semifinals:\*\* Sat, 02 Jan 2027[\s\S]*\*\*Deadline for semifinals:\*\* Tue, 05 Jan 2027/); type(field('contact', 1), '2027-01-06T12:00'); assert.match(c.$('deadline-problem').textContent, /Semifinals: the contact deadline is not before/); type(field('contact', 1), ''); assert.deepEqual(stored(c)[0].contacts, {}); assert.ok(stored(c)[0].deadlines[1]);
  });
  test('the warning starts 24 hours before, and is only there while matches are open', async () => {
    const c = await start(four), T = now(), check = (d, t) => plain(c.window.eval('dueSoon')(state(c), t)).map(x => `${x.round}${x.kind}${x.open}`); dates(c, { contacts: { 1: T + 30 * HOUR }, deadlines: { 1: T + 60 * HOUR, 2: T + 61 * HOUR } });
    assert.deepEqual(check(0, T), []); assert.deepEqual(check(0, T + 6 * HOUR - 1), []); assert.deepEqual(check(0, T + 6 * HOUR), ['1contact2']); assert.deepEqual(check(0, T + 30 * HOUR), [], 'once it has passed there is nothing left to do for it'); assert.deepEqual(check(0, T + 36 * HOUR), ['1battle2']); assert.deepEqual(check(0, T + 99 * HOUR), ['1battle2'], 'overdue, and the final has no players yet');
    dates(c, { contacts: { 1: T + 5 * HOUR + 60 }, deadlines: { 1: T - 2 * HOUR - 60 } }); assert.deepEqual(due(c), ['Semifinals: battle deadline passed 2 hours ago, 2 matches still to be played.', 'Semifinals: contact deadline in 5 hours, 2 matches still to be played.']); const [m1, m2] = [...state(c).matches]; win(c, m1); assert.match(due(c)[0], /1 match still/); win(c, m2); assert.deepEqual(due(c), []);
  });
  test('coming back to the page shows at once what is due by then', async () => {
    const c = await start(four), T = now(); dates(c, { deadlines: { 1: T + 25 * HOUR } }); assert.deepEqual(due(c), []); c.window.eval(`Date.now = () => ${(T + 2 * HOUR) * 1000}`); fire(c, c.document, 'visibilitychange'); assert.deepEqual(due(c), ['Semifinals: battle deadline in 23 hours, 2 matches still to be played.']);
  });
  test('how long that is from now is never more than it is', async () => {
    const P = page(await boot()), f = s => P.call('fromNow', 1e9 + s, 1e9); assert.deepEqual([30, 60, 119, 3599, 3600, 24 * HOUR, 48 * HOUR - 1, 48 * HOUR, 80 * HOUR, -59, -7200].map(f), ['in less than a minute', 'in 1 minute', 'in 1 minute', 'in 59 minutes', 'in 1 hour', 'in 24 hours', 'in 47 hours', 'in 2 days', 'in 3 days', 'less than a minute ago', '2 hours ago']);
  });
  test('they are kept in History, go on to the next Swiss round, and damaged ones are dropped', async () => {
    const c = await start({ ...four, format: 'swiss' }), T = now(); dates(c, { contacts: { 1: T + 3 * HOUR + 30, 2: T + 90 * HOUR } }); c.$('btn-history').click(); assert.match(c.$('history-list').textContent, /contact deadline in 3 hours/); c.$('btn-history-close').click();
    for (const m of [...state(c).matches]) win(c, m); c.$('btn-next-round').click(); await H.sleep(60); c.$('gen-timestamp').value = H.TS; fire(c, c.$('gen-timestamp'), 'input'); await H.fetchDrand(c); await H.generate(c); assert.deepEqual(stored(c).find(d => d.swiss?.round === 2).contacts, { 1: T + 3 * HOUR + 30, 2: T + 90 * HOUR });
    const d = stored(c)[0], P = page(c); assert.deepEqual(plain(P.call('cleanDraw', { ...d, contacts: { 1: 'x', 0: 5, 3: -1, 4: 77 } })).contacts, { 4: 77 }); assert.deepEqual(plain(P.call('cleanDraw', { ...d, contacts: undefined })).contacts, {});
    const other = await boot(); await other.window.eval('importHistory')(JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws: stored(c) })); assert.deepEqual(stored(other)[0].contacts, stored(c)[0].contacts);
  });
});

describe('the reminder', () => {
  test('it has the open matches of a round with both deadlines, and says when they are overdue', async () => {
    const c = await start({ ...four, }), T = now(); c.window.eval('lastDraw').event.tournament = 'Cup'; dates(c, { contacts: { 1: T + 5 * HOUR }, deadlines: { 1: T + 50 * HOUR } }); const [m1, m2] = [...state(c).matches], vs = m => `- @${m.sides[0]} vs @${m.sides[1]}`;
    assert.match(source(c), /^## Reminder: Semifinals\n\n\*\*Tournament:\*\* Cup  \n\*\*Contact deadline:\*\* .* UTC \(<t:\d+:R>\)  \n\*\*Battle deadline:\*\* .* UTC \(<t:\d+:R>\)\n\nContact your opponent before the contact deadline, and play before the battle deadline\.\n\n\*\*Still to be played\*\*\n\n/); assert.ok(source(c).endsWith(`${vs(m1)}\n${vs(m2)}`)); assert.doesNotMatch(source(c, 'bb'), /<t:/); assert.match(source(c, 'bb'), /\[B\]Battle deadline:\[\/B\] .* UTC\n/); assert.doesNotMatch(c.$('remind-preview').textContent, /<t:/);
    win(c, m1); assert.ok(!source(c).includes(vs(m1)) && source(c).includes(vs(m2))); change(c, 'remind-at', false); assert.ok(source(c).includes(`- ${m2.sides.join(' vs ')}`)); dates(c, { deadlines: { 1: T - 5 } }); assert.match(source(c), /\*\*Overdue\*\*/); assert.doesNotMatch(source(c), /Still to be played/);
    assert.equal(c.$('remind-round').value, '1'); win(c, m2); assert.equal(c.$('remind-round').value, '2', 'on to the round that has open matches'); win(c, state(c).matches[2]); assert.equal(source(c), null); c.$('btn-copy-remind').click(); assert.match(H.toastText(c), /No match of this round/);
  });
  test('from a warning it is copied for that round', async () => {
    const c = await start({ ...four, format: 'rr' }), T = now(); dates(c, { deadlines: { 1: T + 90 * HOUR, 2: T + 4 * HOUR } }); assert.equal(due(c).length, 1); const post = await (async () => { const n = c.copied.length; c.document.querySelector('[data-remind="2"]').click(); await H.waitFor(() => c.copied.length > n); return c.copied.at(-1); })(); assert.match(post, /^## Reminder: Round 2/); assert.equal(c.$('remind-round').value, '2'); assert.equal((post.match(/^- @/gm) || []).length, 2);
  });
  test('groups, teams with positions, substitutes, byes and withdrawals', async () => {
    let c = await start({ format: 'rr', groups: 2, players: 'A\nB\nC\nD\nE\nF' }); assert.match(source(c), /Group A\n\n- @[\s\S]*Group B\n\n- @/); c = await start({ format: 'teamrr', players: 'Rocket: Jessie, James\nAqua: Archie, Shelly\nMagma: Maxie, Tabitha' }); change(c, 'play-labels', 'RBY OU, GSC OU'); assert.match(source(c), /\w+ vs \w+\n\n- RBY OU: @\w+ vs @\w+\n- GSC OU: @\w+ vs @\w+/);
    c = await start({ players: 'A\nB\nC' }); assert.equal((source(c).match(/^- /gm) || []).length, 1, 'no byes'); assert.doesNotMatch(source(c), /BYE/); const m = state(c).matches[0]; c.window.eval('saveResults')(() => ({ log: [{ at: 5, id: m.ids[0], out: m.ids[0], in: 'Zoe', kept: [], void: false, late: false, note: '' }] })); assert.ok(source(c).includes('@Zoe') && !source(c).includes(`@${m.ids[0]} `));
    c.window.eval('saveResults')(() => ({ log: [{ at: 5, id: m.ids[0], out: m.ids[0], in: '', kept: [], void: false, late: false, note: '' }] })); assert.ok(!source(c) || !source(c).includes(m.ids[1] + ' vs') || state(c).matches.some(x => !x.result), 'a walkover is not waiting');
  });
  test('names cannot notify a whole server, odd names stay whole, and a long one is copied in parts', async () => {
    const P = page(await boot()); assert.equal(P.call('atSign', 'everyone', 'post'), ''); let c = await start({ players: '**x**\n<b>y</b>\n[b]z\n@w' }); assert.ok(source(c).includes('@\\*\\*x\\*\\*') && !source(c).includes('@@w')); assert.equal(c.$('remind-preview').querySelector('b'), null);
    c = await start({ format: 'rr', groups: 16, players: Array.from({ length: 256 }, (_, i) => `Player with a long name ${i}`).join('\n') }); assert.equal(visible(c, 'remind-parts'), true); const parts = [...c.window.eval('postParts')('remind-preview')]; assert.ok(parts.length > 2 && parts.every(p => p.length <= 2000)); assert.equal(parts.join('\n').match(/^- @/gm).length, 128); const n = c.copied.length; c.document.querySelector('#remind-parts [data-part="1"]').click(); await H.waitFor(() => c.copied.length > n); assert.equal(c.copied.at(-1), parts[1]);
  });
});

describe('the calendar file', () => {
  // Read as RFC 5545 says: long lines are joined again, and text has \, \; and \\
  const read = t => { assert.ok(t.endsWith('\r\n') && !/[^\r]\n/.test(t)); const lines = t.split('\r\n').slice(0, -1); lines.forEach(l => assert.ok(Buffer.byteLength(l) <= 75, l)); const all = t.replace(/\r\n /g, '').split('\r\n').slice(0, -1), events = []; for (const l of all) { if (l === 'BEGIN:VEVENT') events.push({}); const [, k, v] = l.match(/^([A-Z]+):(.*)$/) || []; if (events.length && k && !(k in events.at(-1)) && k !== 'BEGIN') events.at(-1)[k] = v; } return { all, events }; };
  test('every deadline still to come, at the right time, with an alarm 24 hours before', async () => {
    const c = await start(four), T = now(); assert.equal(c.$('btn-calendar').disabled, true); c.window.eval('lastDraw').event.tournament = 'Cup; the 1st, with a very long name — Pokémon Perfect é'.repeat(2); dates(c, { contacts: { 1: T + 30 * HOUR }, deadlines: { 1: T - HOUR, 2: T + 60 * HOUR } }); assert.equal(c.$('btn-calendar').disabled, false);
    const text = c.window.eval('deadlineCalendar')(state(c)), { all, events } = read(text), at = v => Date.UTC(v.slice(0, 4), v.slice(4, 6) - 1, v.slice(6, 8), v.slice(9, 11), v.slice(11, 13), v.slice(13, 15)) / 1000; assert.equal(all[0], 'BEGIN:VCALENDAR'); assert.equal(all.at(-1), 'END:VCALENDAR'); assert.deepEqual(events.map(e => at(e.DTSTART)), [T + 30 * HOUR, T + 60 * HOUR]); assert.ok(events.every(e => e.TRIGGER === '-P1D' && /Z$/.test(e.DTSTART)));
    assert.match(events[0].SUMMARY, /^Cup\\; the 1st\\, with .*: contact deadline for semifinals$/); assert.match(events[1].SUMMARY, /battle deadline for final$/); assert.equal(new Set(events.map(e => e.UID)).size, 2); const uid = events[1].UID; dates(c, { deadlines: { 2: T + 80 * HOUR } }); assert.equal(read(c.window.eval('deadlineCalendar')(state(c))).events.at(-1).UID, uid, 'the same event when it moves'); const seq = t => Number(read(c.window.eval('deadlineCalendar')(state(c), t)).events[0].SEQUENCE); assert.ok(seq(T + 1) > seq(T) && seq(T) > 29977175 && T + 1e8 - 1.7e9 < 2 ** 31, 'and newer than any earlier file');
  });
});
