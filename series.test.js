// The presets for a tournament series: its posts are compared with the ones that Lutra wrote for RBY TB OU Master Tournament 1 and 3
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
after(H.closeAll);
const settle = () => H.sleep(60), P = c => H.page(c);
const won = (win, a, b, more = {}) => ({ win, go: null, a, b, t: 0, how: '', at: 0, note: '', ...more });

// A tournament that was made from the preset, with the players in a fixed order of seeds
async function master(number, seeded, { ts = H.TS, people = '', order = seeded } = {}) {
  const c = await H.boot(); await c.window.eval('hostDraws').fresh(null, c.window.eval('nextSeries')('rby-tb-ou-master', number));
  c.$('opt-bye-cap').value = 'half-minus-one'; c.$('gen-timestamp').value = ts; c.$('gen-seeded').value = seeded.join('\n'); c.window.eval('changeSeries')({ signups: order.join('\n') });
  if (people) { c.$('people-paste').value = people; c.$('btn-people-read').click(); }
  await H.fetchDrand(c); await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); c.$('tab-play').click(); await settle();
  return c;
}
const post = (c, stage) => c.window.eval(`(s => { const x = seriesContext(); return seriesPost(x, s); })`)(stage);
const find = (c, a, b) => { const m = c.window.eval('playState()').matches.find(x => x.known && x.sides.includes(a) && x.sides.includes(b)); return { key: m.key, flip: m.sides[0] !== a }; };
// The result of a against b
const score = (c, a, b, r) => { const { key, flip } = find(c, a, b); c.window.eval('setResult')(key, flip ? { ...r, a: r.b, b: r.a, win: r.win === null ? null : 1 - r.win } : r); return key; };

const ONE = ['Lutra', 'Ortheore', 'Soda', 'Goosekhan', 'PhOS', 'Bandito', 'Ryzzantheguy'];
const IDS = '1. [USER=1]Lutra[/USER]\n2. [USER=18862]Bandito[/USER]\n3. [USER=35988]Ryzzantheguy[/USER]\n4. [USER=23049]Soda[/USER]\n5. [USER=13698]Ortheore[/USER]\n6. [USER=36004]PhOS[/USER]\n7. [USER=36005]Goosekhan[/USER]\n8. [USER=30823]Kanha Greninja[/USER] (substitute)';
async function first() {
  const c = await master(1, ONE, { people: IDS, order: ['Lutra', 'Bandito', 'Ryzzantheguy', 'Soda', 'Ortheore', 'PhOS', 'Goosekhan'] });
  c.$('wd-late').click(); c.$('late-name').value = 'Kanha Greninja'; c.$('late-save').click(); await settle();
  const due = [1789970400, 1790575200, 1791180000]; c.window.eval('saveResults')(() => ({ deadlines: { 1: due[0], 2: due[1], 3: due[2], 4: due[2] } }));
  score(c, 'Lutra', 'Kanha Greninja', won(1, 2, 3, { t: 1, at: due[0] - 4e5 })); score(c, 'Ortheore', 'Ryzzantheguy', won(0, 2, 0, { how: 'W', at: due[0] - 3e5 })); score(c, 'Soda', 'Bandito', won(0, 3, 1, { at: due[0] - 2e5 })); score(c, 'Goosekhan', 'PhOS', won(1, 0, 3, { at: due[0] - 1e5 }));
  score(c, 'Kanha Greninja', 'PhOS', won(1, 0, 3, { at: due[1] - 1e5 })); score(c, 'Ortheore', 'Soda', won(0, 3, 0, { at: due[1] + 100 }));
  score(c, 'PhOS', 'Ortheore', won(1, 2, 3, { at: due[2] - 100 })); score(c, 'Soda', 'Kanha Greninja', won(0, 0, 0, { how: 'A', at: due[2] + 100, note: 'Kanha Greninja stopped replying' }));
  return c;
}

// Tournament 3: the players by seed, with their numbers on Discord, and the order in which they signed up
const THREE = { Melbelle: '1167741598445097023', Blue: '1549590541254131752', Red: '137817611470635008', Ortheore: '191046243584180225', PHB11677: '754519721331916820', Green: '1104880519520469114', 'Kanha Greninja': '1173579229238149212', Goosekhan: '120309378862678016', Yellow: '1113613809559539712', Bandito: '690428725426126858', Eniu: '1174827316132712518', Ryzzan: '1098489068981059625' };
const ORDER = ['Red', 'Bandito', 'Kanha Greninja', 'Green', 'PHB11677', 'Eniu', 'Melbelle', 'Ortheore', 'Yellow', 'Blue', 'Goosekhan', 'Ryzzan'];
const SIGNED = ORDER.map((n, i) => `> ${i + 1}${i === 8 ? ',' : '.'} <@${THREE[n]}>`).join('\n');
async function third() {
  const c = await master(3, Object.keys(THREE), { people: SIGNED, order: ORDER }), due = [1794204000, 1794808800, 1795413600, 1796018400]; c.window.eval('saveResults')(() => ({ deadlines: { 1: due[0], 2: due[1], 3: due[2], 4: due[3], 5: due[3] } }));
  score(c, 'Green', 'Eniu', won(1, 1, 3, { at: due[0] - 2e5 })); score(c, 'Goosekhan', 'Yellow', won(0, 3, 2, { at: due[0] - 1e5 }));
  score(c, 'PHB11677', 'Ryzzan', won(0, 0, 0, { how: 'F2', at: due[0] + 60, note: "PHB11677 won a weighted flip after Ryzzan didn't get back to them about their availability" })); score(c, 'Kanha Greninja', 'Bandito', won(0, 0, 0, { how: 'F2', at: due[0] + 60 }));
  score(c, 'Melbelle', 'Goosekhan', won(1, 1, 3, { at: due[1] - 9 })); score(c, 'Ortheore', 'PHB11677', won(0, 3, 0, { at: due[1] - 8 })); score(c, 'Blue', 'Kanha Greninja', won(0, 3, 0, { at: due[1] - 7 })); score(c, 'Red', 'Eniu', won(1, 0, 3, { at: due[1] - 6 }));
  score(c, 'Goosekhan', 'Ortheore', won(1, 1, 3, { at: due[2] - 9 })); score(c, 'Blue', 'Eniu', won(1, 1, 3, { at: due[2] - 8 }));
  score(c, 'Blue', 'Goosekhan', won(1, 0, 0, { how: 'W', at: due[3] - 9, note: 'mel left the server' })); score(c, 'Ortheore', 'Eniu', won(0, 3, 0, { at: due[3] - 8 }));
  return c;
}

describe('names', () => {
  test('a pasted signup list gives the numbers of the forum, and by their order those of Discord', async () => {
    const c = await H.boot(), read = (t, n = []) => H.plain(P(c).call('readPeople', t, n));
    assert.deepEqual(read(IDS).people['kanha greninja'], { forum: 30823, discord: '' }); assert.equal(read(IDS).forum, 8);
    const d = read(SIGNED, ORDER); assert.equal(d.discord, 12); for (const n of ORDER) assert.equal(d.people[n.toLowerCase()].discord, THREE[n], n);
    assert.equal(read('> 2. @eniu_14246', ['A', 'B']).people.b.discord, 'eniu_14246'); assert.equal(read('hello there').discord, 0);
    for (const [typed, tag] of [['<@137817611470635008>', '137817611470635008'], ['137817611470635008', '137817611470635008'], ['@ortheore', 'ortheore'], ['ortheore', 'ortheore'], ['two words', ''], ['<b>', '']]) assert.equal(P(c).call('discordTag', typed), tag);
  });
});

describe('the forum post', () => {
  test('tournament 1: brackets, scores and results as in the thread, with the two slips put right', async () => {
    const c = await first(), t = post(c, 'Forum post');
    const lines = t.split('\n'), has = l => assert.ok(lines.includes(l), l);
    has('[1] [USER=1]Lutra[/USER] vs ([USER=30823]Kanha Greninja[/USER]) [S]bye[/S] [8]');
    has('[B][0.0][/B] [1] [S][USER=1]Lutra[/USER][/S] [ICODE]2-1-3[/ICODE] ([B][USER=30823]Kanha Greninja[/USER][/B]) [S]bye[/S] [8]');
    has('[B][1.0][/B] [2] [B][USER=13698]Ortheore[/USER][/B] [ICODE]*W2-0[/ICODE] [S][USER=35988]Ryzzantheguy[/USER][/S] [7]');
    has('[B][2.0][/B] [3] [B][USER=23049]Soda[/USER][/B] [ICODE]3-1[/ICODE] [S][USER=18862]Bandito[/USER][/S] [6]');
    has('[B][3.0][/B] [4] [S][USER=36005]Goosekhan[/USER][/S] [ICODE]0-3[/ICODE] [B][USER=36004]PhOS[/USER][/B] [5]');
    has('[B][COLOR=rgb(41, 105, 176)]Round 1–Deadline: Monday September 21st at 06:00AM UTC ([DATE]1789970400[/DATE])[/COLOR][/B]');
    has('[8→1] [USER=30823]Kanha Greninja[/USER] vs [USER=36004]PhOS[/USER] [5→4]'); has('[B][1.1][/B] [2] [B][USER=13698]Ortheore[/USER][/B] [ICODE]3-0[/ICODE] [S][USER=23049]Soda[/USER][/S] [3]');
    has('[SIZE=5][B]Finals: [/B][5→4→1] [USER=36004]PhOS[/USER] vs [USER=13698]Ortheore[/USER] [2]'); has('[B]Bronze: [/B][3] [USER=23049]Soda[/USER] vs [USER=30823]Kanha Greninja[/USER] [8→1→4]'); has('[[B]Match not played[/B]]');
    has('[B][1.1] Bronze:[/B] [3] [B][USER=23049]Soda[/USER][/B] [ICODE]*A-0[/ICODE] [S][USER=30823]Kanha Greninja[/USER][/S] [8→1→4] (Kanha Greninja stopped replying)');
    // The table: place, points and every set, as Lutra worked them out
    const table = P(c).call('seriesTable', P(c).get('playState()')).map(r => [r.place, r.name, r.points, r.lines.map(([a, b, n]) => `${a}: ${b} ${n}`).join('; ')]);
    assert.deepEqual(H.plain(table), [['1st', 'Ortheore', 9, 'F: Won 3-2 vs PhOS; R2: Won 3-0 vs Soda; R1: Won 2 battles and a walkover vs Ryzzantheguy'], ['2nd', 'PhOS', 8, 'F: Lost 3-2 vs Ortheore; R2: Won 3-0 vs Kanha Greninja; R1: Won 3-0 vs Goosekhan'],
      ['3rd', 'Soda', 3, 'F: Adjudged to have won by activity vs Kanha Greninja; R2: Lost 3-0 vs Ortheore; R1: Won 3-1 vs Bandito'], ['4th', 'Kanha Greninja', 3, 'F: Adjudged to have lost by activity vs Soda; R2: Lost 3-0 vs PhOS; R1: Won 3-1-2 vs Lutra'],
      ['5th', 'Lutra', 2, 'R1: Lost 3-1-2 vs Kanha Greninja'], ['6th', 'Bandito', 1, 'R1: Lost 3-1 vs Soda'], ['7th-8th', 'Goosekhan', 0, 'R1: Lost 3-0 vs PhOS'], ['7th-8th', 'Ryzzantheguy', 0, 'R1: Lost 2 battles and forfeited vs Ortheore']]);
    has('8. [USER=30823]Kanha Greninja[/USER] (substitute)'); has('2. [USER=18862]Bandito[/USER]');
    has('[CENTER][B]Battles Completed: [/B]~26/32 (81%)[/CENTER]');
  });
});

describe('the Discord posts', () => {
  test('tournament 3: round 1, the finals and the results as they were posted', async () => {
    const c = await third(), T = THREE, has = (stage, ...lines) => { const all = post(c, stage).split('\n'); for (const l of lines) assert.ok(all.includes(l), `${stage}: ${l}\n${all.join('\n')}`); };
    has('Signups', '## __RBY TB OU Master Tournament 3 (Signups)__', '**__Signups__**', `> 1. <@${T.Red}>`, `> 9. <@${T.Yellow}>`, `> 12. <@${T.Ryzzan}>`);
    has('Round 1', '## __RBY TB OU Master Tournament 3 (Brackets): Round 1__', '## Round 1–Deadline: Monday November 9th at 06:00AM UTC (<t:1794204000:F>)', 'Post replays of your First-to-3-win (~Best of 5) set here please.',
      `> **[1]** <@${T.Melbelle}> vs \\~Bye 1 **[16]**`, `> **[8]** <@${T.Goosekhan}> vs <@${T.Yellow}> **[9]**`, '> [Replays: N/A]', '> [Match not played]', 'TLDR: End of Sunday deadline to play, do the scheduling here.',
      `||> **[2.0][1]** <@${T.Melbelle}> \`*W-0\` ~~\\~Bye 1~~ **[16]**`, `> **[1.0][8]** <@${T.Goosekhan}> \`3-2\` ~~<@${T.Yellow}>~~ **[9]**`, `> **[2.0][4]** <@${T.Ortheore}> \`*W-0\` ~~\\~Bye 4~~ **[13]**`,
      `> **[3.1][5]** <@${T.PHB11677}> \`*F²-0\` ~~<@${T.Ryzzan}>~~ **[12]** (PHB11677 won a weighted flip after Ryzzan didn't get back to them about their availability)`, `> **[0.0][6]** ~~<@${T.Green}>~~ \`1-3\` <@${T.Eniu}> **[11]**||`);
    has('Finals', '## Finals–Deadline: Monday November 30th at 06:00AM UTC (<t:1796018400:F>)', `> **Finals: [4→1]** <@${T.Ortheore}> vs <@${T.Eniu}> **[11→6→3→2]**`, `> **Bronze: [2→3]** <@${T.Blue}> vs <@${T.Goosekhan}> **[8→1→4]**`,
      `||> **[1.0] Finals: [4→1]** :GoldLevel:<@${T.Ortheore}> \`3-0\` <@${T.Eniu}> :SilverLevel: **[11→6→3→2]**`, `> **[0.0] Bronze: [2→3]** <@${T.Blue}> \`0-*W\` <@${T.Goosekhan}> :BronzeLevel: **[8→1→4]** (mel left the server)||`);
    has('Results', `# Congratulations to || <@${T.Ortheore}> ||!`);
    // A bye is worth as much as a set that is won
    const points = Object.fromEntries(P(c).call('seriesTable', P(c).get('playState()')).map(r => [r.name, r.points])); assert.equal(points.Ortheore, 12); assert.equal(points.Melbelle, 3 + 1); assert.equal(points.Yellow, 2); assert.equal(points.Green, 1);
  });

  test('the line at the top links every post that is up, and the tournaments around it', async () => {
    const c = await master(4, ONE), nav = s => post(c, s).split('\n')[0], url = n => `https://discord.com/channels/1/2/${n}`;
    assert.match(nav('Signups'), /^\[\*\*Master Tournament #3\*\*\]\(<https:\/\/discord\.com\/channels\/201445983186452480\/1545414987038851114\/1565399165029060679>\) ← \[ \*\*Signups\*\* \| Round 1 \| Round 2 \| Finals \| Results \] → Master Tournament #5$/);
    assert.match(nav('Round 2'), /1569963279957106750>\) ← /, 'the same stage of the one before');
    c.document.querySelector('[data-stage="Round 1"]').click(); c.$('series-link').value = url(7); c.$('series-link').dispatchEvent(new c.window.Event('change', { bubbles: true }));
    assert.match(nav('Round 2'), /\[ Signups \| \[Round 1\]\(<https:\/\/discord\.com\/channels\/1\/2\/7>\) \| \*\*Round 2\*\* \|/); assert.equal(c.document.querySelector('[data-stage="Round 1"]').textContent, '✓ Round 1');
    c.$('series-link').value = 'not a link'; c.$('series-link').dispatchEvent(new c.window.Event('change', { bubbles: true })); assert.match(c.$('series-link-note').textContent, /not a web address/); assert.match(nav('Round 2'), /1\/2\/7/);
    // The next one knows it
    await c.window.eval('hostDraws').fresh(null, c.window.eval('nextSeries')('rby-tb-ou-master')); assert.equal(c.$('gen-tournament').value, 'RBY TB OU Master Tournament 5'); assert.match(post(c, 'Signups').split('\n')[0], /Master Tournament #4\*?\*? ← /);
  });

  test('a bigger tournament has more rounds, each with its own post and deadline', async () => {
    for (const [n, stages] of [[4, ['Round 1', 'Finals']], [8, ['Round 1', 'Round 2', 'Finals']], [12, ['Round 1', 'Round 2', 'Semifinals', 'Finals']], [20, ['Round 1', 'Round 2', 'Quarterfinals', 'Semifinals', 'Finals']], [40, ['Round 1', 'Round 2', 'Round 3', 'Quarterfinals', 'Semifinals', 'Finals']]]) {
      const c = await master(4, Array.from({ length: n }, (_, i) => `P${i + 1}`)); assert.deepEqual([...c.document.querySelectorAll('#series-tabs button')].map(b => b.dataset.stage), ['Signups', ...stages, 'Results', 'Forum post']);
      for (let m; (m = c.window.eval('playState()').matches.find(x => x.known && !x.result));) c.window.eval('setResult')(m.key, won(0, 3, 1));
      const forum = post(c, 'Forum post'), due = s => Number(post(c, s).match(/<t:(\d+):F>/)[1]); stages.forEach((s, i) => { assert.ok(post(c, s).includes(`(Brackets): ${s}__`)); assert.ok(forum.includes(`[SPOILER=${s} Scores]`), s); if (i) assert.equal(due(s) - due(stages[i - 1]), 7 * 86400, s); });
      assert.equal((forum.match(/Season Points?\[/g) || []).length, n); assert.match(forum, /Battles Completed: \[\/B\]\d+\/\d+ \(100%\)/);
    }
  });

  test('a long post is divided between matches, and what is hidden stays hidden', async () => {
    const c = await third(), links = Array.from({ length: 5 }, (_, i) => `https://replay.pokemonshowdown.com/gen1tradebacksou-271106565${i}-oil7rt5ned133jf04p7b8u16okg3y7cpw`);
    for (const m of P(c).get('playState()').matches.filter(m => m.round === 1)) c.window.eval('saveResults')(d => ({ replays: { ...d.replays, [m.key]: { who: m.ids.join('\n'), links } } }));
    const text = post(c, 'Round 1');
    for (const limit of [2000, 4000, 1000]) {
      const parts = P(c).call('splitDiscord', text, limit); assert.ok(parts.length > 1 || text.length <= limit);
      for (const p of parts) { assert.ok(p.length <= limit, `${p.length} of ${limit}`); assert.equal((p.match(/\|\|/g) || []).length % 2, 0, p); assert.ok(!/^> \[/.test(p), 'replays stay under their match'); }
      assert.equal(parts.join('\n').replace(/\|\||\s/g, ''), text.replace(/\|\||\s/g, ''), 'nothing is lost');
    }
  });
});

describe('hosting with the preset', () => {
  const past = { storage: {} };
  test('from the start screen to the draw: every step is saved, and copying the signups post announces it', async () => {
    const c = await H.boot(past); c.$('btn-start-host').click(); c.$('new-from-rby-tb-ou-master').click(); assert.equal(c.$('new-number').value, '4'); assert.equal(c.$('new-number-note').textContent, 'The one before it was #3.'); c.$('btn-new-start').click(); await H.waitFor(() => c.document.querySelector('main').dataset.view === 'work'); await settle();
    assert.equal(c.$('ann-tournament').value, 'RBY TB OU Master Tournament 4'); assert.equal(c.$('ann-community').value, 'Pokémon Perfect'); assert.equal(c.$('ann-sets').value, '5'); assert.ok(c.$('ann-third').checked); assert.equal(c.$('ann-tiers').value, 'RBY TB OU'); assert.equal(c.$('ann-on').checked, true);
    assert.ok(c.$('panel-timestamp').contains(c.$('series'))); assert.ok(!c.$('series').classList.contains('hidden'));
    c.$('series-signups').value = 'Ann\nBob'; c.$('series-signups').dispatchEvent(new c.window.Event('input', { bubbles: true }));
    const text = await (async () => { c.$('series-copy').querySelector('button').click(); await H.waitFor(() => c.copied.length); return c.copied.at(-1); })(); await settle();
    const [d] = c.window.eval('loadHistory()'); assert.match(d.id, /^announced-/); assert.equal(d.series.number, 4); assert.equal(d.series.signups, 'Ann\nBob'); assert.ok(text.includes(`> Format fingerprint: \`${d.rulesHash}\``)); assert.ok(text.includes(`<t:${d.ts}:F>`)); assert.match(d.rules, /Season points: 3 for a set that is won and for a bye/);
    // What the rules say is read back as it was written
    const f = P(c).call('readFormat', d.rules); assert.deepEqual([f.bestOf, f.third, f.tiers, f.other.length], [5, true, 'RBY TB OU', 6]);
    c.$('btn-series-players').click(); assert.deepEqual(c.$('gen-players').value.split('\n'), ['Ann', 'Bob']);
    // Another visit
    const again = await H.boot({ storage: Object.fromEntries(Object.keys(c.window.localStorage).map(k => [k, c.window.localStorage.getItem(k)])) }); await again.window.eval('openSavedDraw')(d.id); await settle();
    assert.equal(again.$('series-title').textContent, 'Posts for RBY TB OU Master Tournament 4'); assert.match(again.$('series-preview').textContent, /Ann/);
  });

  test('a draft keeps the series, and a draw without one has no box', async () => {
    const c = await H.boot(past); await c.window.eval('hostDraws').fresh(null, c.window.eval('nextSeries')('rby-tb-ou-master', 9)); c.window.eval('changeSeries')({ signups: 'Zoe' }); const [d] = c.window.eval('loadDrafts()'); assert.equal(d.form.series.number, 9);
    await c.window.eval('hostDraws').fresh(null); assert.ok(c.$('series').classList.contains('hidden')); assert.ok(!c.document.querySelector('main').hasAttribute('data-series')); await c.window.eval('hostDraws').openDraft(d.id); c.$('tab-timestamp').click(); assert.ok(!c.$('series').classList.contains('hidden')); assert.match(c.$('series-preview').textContent, /Zoe/);
  });

  test('rounds end on Mondays at 06:00 UTC, the first at least four days after the draw', async () => {
    const c = await H.boot();
    for (let t = 1788220800; t < 1788220800 + 21 * 86400; t += 7211) {
      const d = P(c).call('seriesDeadlines', t, 4, true), first = d[1]; assert.equal(new Date(first * 1000).getUTCDay(), 1); assert.equal(first % 86400, 6 * 3600); assert.ok(first - t >= 4 * 86400 && first - t < 11 * 86400); assert.deepEqual([d[2] - first, d[4] - first, d[5] - d[4]], [7 * 86400, 21 * 86400, 0]);
    }
    // As it was for tournament 3
    assert.equal(P(c).call('seriesDeadlines', 1793771882, 4, true)[1], 1794204000); const m = await master(4, ONE); assert.equal(Object.keys(P(m).get('playState()').deadlines).length, 4);
  });

  test('anyone who pastes the whole forum post can check the draw', async () => {
    const c = await first(), v = await H.boot(); v.$('tab-verify').click(); v.$('ver-paste').value = post(c, 'Forum post'); assert.match((await H.runVerify(v)).banner, /VERIFIED/);
  });

  test('without a forum thread the signups post has the whole format, and it is enough to check the draw with the other posts', async () => {
    const c = await H.boot(), now = s => c.window.eval(`Date.now = () => ${Number(H.TS) * 1000 + s * 1000}`); now(-3600); await c.window.eval('hostDraws').fresh(null, c.window.eval('nextSeries')('rby-ou-master', 2)); c.window.eval('changeSeries')({ signups: 'Ann\nBob\nCy\nDee\nEve' });
    c.$('tp-output').textContent = H.TS; await c.window.eval('renderAnnouncement()'); c.window.eval('renderSeries()'); await settle(); assert.ok(!c.$('series-format-note').classList.contains('hidden')); const copied = () => { const n = c.copied.length; c.$('series-copy').querySelector('button').click(); return H.waitFor(() => c.copied.length > n).then(() => c.copied.at(-1)); };
    c.document.querySelectorAll('.nitro-check').forEach(b => { b.checked = true; b.dispatchEvent(new c.window.Event('change', { bubbles: true })); }); const signups = await copied(); await settle(); c.document.querySelectorAll('.nitro-check').forEach(b => { b.checked = false; b.dispatchEvent(new c.window.Event('change', { bubbles: true })); }); assert.ok(c.$('series-copy').querySelectorAll('[data-part]').length > 1); assert.match(signups, /> 5\. @Eve\n\n## Format announcement\n/); assert.equal((signups.match(/Format fingerprint/g) || []).length, 1); assert.equal(c.window.eval('loadHistory()')[0].ts, H.TS); assert.ok(P(c).call('splitDiscord', signups, 2000).every(p => p.length <= 2000));
    const buttons = () => [...c.$('series-copy').querySelectorAll('[data-part]')]; if (buttons().length > 1) { const n = c.copied.length; for (const i of [0, 1]) { buttons()[i].click(); await H.waitFor(() => c.copied.length > n + i); await settle(); } assert.equal(c.copied.slice(n).join('\n').replace(/\s+/g, ' '), post(c, 'Signups').replace(/\s+/g, ' ')); } assert.equal(c.window.eval('loadHistory()').length, 1);
    c.$('btn-tp-use').click(); c.$('gen-seeded').value = 'Ann\nBob'; c.$('gen-players').value = 'Cy\nDee\nEve'; c.$('gen-players').dispatchEvent(new c.window.Event('input', { bubbles: true })); await settle(); now(60); await H.fetchDrand(c); const list = await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); const pairings = await H.copyThrough(c, 'btn-copy-results'), later = post(c, 'Signups');
    for (const posts of [[signups, list, pairings], [later, list, pairings], [...P(c).call('splitDiscord', signups, 2000), list, pairings]]) { const r = await H.runVerify(await H.verifierFrom(posts)); assert.match(r.banner, /VERIFIED/, r.banner); }
    const without = await H.verifierFrom([list, pairings]); assert.doesNotMatch((await H.runVerify(without).catch(() => ({ banner: '' }))).banner, /^.?\s*VERIFIED/, 'it is needed');
    // With the address of the thread it is short again
    c.window.eval('changeSeries')({ links: { thread: 'https://forum.test/1' } }); const short = post(c, 'Signups'); assert.ok(!/Format announcement/.test(short)); assert.match(short, /\*\*Tournament Information:\*\*\nhttps:\/\/forum\.test\/1/); assert.match(short, /\*\*Format fingerprint:\*\* `[0-9a-f]{64}`/); assert.ok(c.$('series-format-note').classList.contains('hidden'));
  });

  test('names never act as HTML, and a saved file cannot bring in anything else', async () => {
    const odd = ['<img src=x onerror=alert(1)>', '[URL=javascript:alert(1)]x[/URL]', '||hidden||', '**bold**', '<@1>', '[/SPOILER]', '@everyone2'], c = await master(4, odd);
    for (const s of ['Round 1', 'Forum post', 'Signups']) { c.document.querySelector(`[data-stage="${s}"]`).click(); const box = c.$('series-preview'); assert.equal(box.querySelectorAll('img, script, iframe').length, 0); assert.ok([...box.querySelectorAll('a')].every(a => !a.hasAttribute('href') || /^https?:/.test(a.getAttribute('href')))); assert.ok(box.textContent.includes('<img src=x onerror=alert(1)>')); }
    const clean = P(c).call('cleanSeries', { preset: 'rby-tb-ou-master', number: 4, links: { thread: 'javascript:alert(1)', results: 'https://ok.test/a' }, stages: { 'Round 1': 'https://ok.test/"x', Other: 'https://ok.test/b' }, people: { ann: { forum: '5', discord: '<@123456789012345678>' }, Bad: { forum: 5 } }, signups: 5 });
    assert.deepEqual([clean.links.thread, clean.links.results, Object.keys(clean.stages).length, clean.people.ann.discord, clean.people.Bad, clean.signups], ['', 'https://ok.test/a', 0, '123456789012345678', undefined, '']); for (const bad of [null, {}, { preset: 'constructor', number: 1 }, { preset: 'rby-tb-ou-master', number: 0 }]) assert.equal(P(c).call('cleanSeries', bad), null);
  });
});

describe('a late player', () => {
  const late = async (c, name) => { c.$('wd-late').click(); c.$('late-name').value = name; c.$('late-save').click(); await settle(); };
  test('takes the bye of the lowest seed who still has one, and the draw stays as it was', async () => {
    const c = await H.boot(), names = Array.from({ length: 5 }, (_, i) => `P${i + 1}`), d = await H.hostDraw(c, { seeded: names.join('\n'), players: '' }); c.$('tab-play').click(); await settle(); const before = JSON.stringify(c.window.eval('lastDraw.pairs'));
    c.$('wd-late').click(); assert.match(c.$('late-about').textContent, /the bye of P3 \(seed 3\)/); c.$('late-name').value = 'p2'; c.$('late-save').click(); assert.match(c.$('late-problem').textContent, /already in the draw/); c.$('late-cancel').click();
    await late(c, 'Zoe'); assert.ok(find(c, 'P3', 'Zoe')); await late(c, 'Yan'); assert.ok(find(c, 'P2', 'Yan'));
    score(c, 'P3', 'Zoe', won(1, 0, 2)); score(c, 'P2', 'Yan', won(0, 2, 1)); assert.ok(find(c, 'P2', 'Zoe')); score(c, 'P4', 'P5', won(0, 2, 0)); score(c, 'P1', 'P4', won(0, 2, 0));
    assert.ok(c.$('wd-late').classList.contains('hidden'), 'P1 has played since, so that bye is gone'); assert.equal(JSON.stringify(c.window.eval('lastDraw.pairs')), before);
    score(c, 'P2', 'Zoe', won(1, 0, 2)); score(c, 'P1', 'Zoe', won(1, 1, 2)); assert.equal(c.window.eval('playState()').winner, 'Zoe'); assert.match(c.$('play-preview').textContent, /Zoe signed up late and took the place of ~BYE \d/); assert.match(c.$('play-view').textContent, /Zoe/);
    assert.match((await H.runVerify(await H.verifierFrom([d.listPost, d.resultsPost]))).banner, /VERIFIED/);
  });
  test('can drop out again, and a mistake can be undone', async () => {
    const c = await H.boot(); await H.hostDraw(c, { seeded: 'A\nB\nC', players: '' }); c.$('tab-play').click(); await settle(); await late(c, 'Zoe'); assert.ok(c.window.eval('playState()').leavers.includes('Zoe'));
    c.$('wd-open').click(); c.$('wd-out').value = 'Zoe'; c.$('wd-in').value = 'none'; c.$('wd-save').click(); await settle(); const m = c.window.eval('playState()').matches.find(x => x.sides.includes('Zoe')); assert.ok(m.walkover); assert.equal(m.winner, 'A');
    for (let i = 0; i < 2; i++) { c.$('wd-undo').click(); c.$('wd-undo').click(); } assert.equal(c.window.eval('playState()').log.length, 0); assert.ok(!c.$('wd-late').classList.contains('hidden'));
  });
  test('is only for single elimination, where it changes nobody else\'s matches', async () => {
    for (const format of ['double', 'bo3', 'rr']) { const c = await H.boot(); await H.hostDraw(c, { seeded: 'A\nB\nC', players: 'D\nE', format }); c.$('tab-play').click(); await settle(); assert.ok(c.$('wd-late').classList.contains('hidden'), format); }
  });
});

describe('spoilers', () => {
  test('every finished set has five replay numbers, so that nobody can see how it ended, and no score stands outside a hidden part', async () => {
    const c = await third(), thread = 'https://forum.test/thread', message = 'https://discord.com/channels/1/2/3', add = (a, b, n) => { const { key } = find(c, a, b), m = c.window.eval('playState()').matches.find(x => x.key === key); c.window.eval('saveResults')(d => ({ replays: { ...d.replays, [key]: { who: m.ids.join('\n'), links: Array.from({ length: n }, (_, i) => `https://replay.test/${key}-${i + 1}`) } } })); return key; };
    c.window.eval('changeSeries')({ links: { thread }, stages: { 'Round 2': message } });
    const key = add('Ortheore', 'PHB11677', 3), long = add('Melbelle', 'Goosekhan', 6), md = post(c, 'Round 2'), bb = post(c, 'Forum post');
    assert.ok(md.includes(`> [Replays: [1](<https://replay.test/${key}-1>), [2](<https://replay.test/${key}-2>), [3](<https://replay.test/${key}-3>), [4](<${message}>), [5](<${message}>)]`), md);
    assert.ok(bb.includes(`[URL='https://replay.test/${key}-3']3[/URL], [URL='${thread}']4[/URL], [URL='${thread}']5[/URL]]`)); assert.ok(md.includes(`[6](<https://replay.test/${long}-6>)]`), 'with ties there can be more');
    for (const stage of ['Round 1', 'Round 2', 'Semifinals', 'Finals']) { const open = post(c, stage).replace(/<https?:[^>]*>/g, '').split('||').filter((_, i) => i % 2 === 0).join(''); assert.doesNotMatch(open, /\d-\d|~~|Level:/, stage); }
    assert.doesNotMatch(post(c, 'Results').split('||').filter((_, i) => i % 2 === 0).join(''), new RegExp(THREE.Ortheore));
    const open = bb.replace(/\[SPOILER=[^\]]*Scores\][^]*?\[\/SPOILER\]/g, '').replace(/\[SPOILER=Results Table\][^]*?\[\/SPOILER\]/, '').replace(/\[SPOILER=Provably[^]*?\[\/SPOILER\]/, ''); assert.doesNotMatch(open, /ICODE|\[S\]|Season Points/);
  });
  test('a set that is still being played shows the replays there are, and a walkover after two battles shows five', async () => {
    const c = await master(4, ONE), m = c.window.eval('playState()').matches.find(x => x.known), put = n => c.window.eval('saveResults')(() => ({ replays: { [m.key]: { who: m.ids.join('\n'), links: Array.from({ length: n }, (_, i) => `https://replay.test/${i}`) } } })), count = () => (post(c, 'Round 1').match(/\[\d\]\(</g) || []).length;
    put(2); assert.equal(count(), 2); c.window.eval('setResult')(m.key, won(0, 2, 0, { how: 'W' })); assert.equal(count(), 5);
  });
});

describe('replays', () => {
  test('are entered with a result or by themselves, and stand in every post', async () => {
    const c = await H.boot(); await H.hostDraw(c, { players: 'A\nB\nC\nD' }); c.$('tab-play').click(); await settle(); const open = key => c.document.querySelector(`#play-view [data-match="${key}"]`).dispatchEvent(new c.window.MouseEvent('click', { bubbles: true })), kept = () => c.window.eval('loadHistory()')[0].replays;
    open('1.1'); c.$('match-replays').value = 'https://replay.test/1\nhello https://replay.test/2\nhttps://replay.test/1\njavascript:alert(1)'; c.$('match-replays').dispatchEvent(new c.window.Event('input', { bubbles: true })); assert.match(c.$('match-replays-note').textContent, /3 entries are not a new web address/); c.$('match-replays-save').click();
    assert.deepEqual(H.plain(kept()['1.1'].links), ['https://replay.test/1', 'https://replay.test/2']); assert.equal(Object.keys(c.window.eval('loadHistory()')[0].results).length, 0);
    open('1.1'); assert.equal(c.$('match-replays').value.split('\n').length, 2); c.$('match-replays').value += '\nhttps://replay.test/3'; c.$('match-sides').querySelector('button').click(); await settle();
    const md = P(c).call('renderDoc', c.$('play-preview')._blocks, 'md'), bb = P(c).call('renderDoc', c.$('play-preview')._blocks, 'bb'); assert.ok(md.includes('(replays: [1](<https://replay.test/1>), [2](<https://replay.test/2>), [3](<https://replay.test/3>))'), md); assert.ok(bb.includes('[URL=https://replay.test/3]3[/URL]')); assert.equal(c.$('play-preview').querySelectorAll('a[href^="https://replay.test"]').length, 3);
  });
  test('belong to the two players of that match, and go with them', async () => {
    const c = await H.boot(); await H.hostDraw(c, { players: 'A\nB\nC\nD' }); c.$('tab-play').click(); await settle(); const at = key => c.window.eval('playState()').matches.find(m => m.key === key), of = key => P(c).call('replaysOf', c.window.eval('playState()').entry, at(key)).length;
    c.window.eval('setResult')('1.1', won(0, 2, 0)); c.window.eval('setResult')('1.2', won(0, 2, 0)); c.window.eval('saveResults')(() => ({ replays: { '2.1': { who: at('2.1').ids.join('\n'), links: ['https://replay.test/1'] } } })); assert.equal(of('2.1'), 1); c.window.eval('setResult')('1.1', won(1, 0, 2)); assert.equal(of('2.1'), 0);
  });
});

describe('the preset builder', () => {
  const type = (c, path, v) => { const el = c.document.querySelector(`#preset-form [data-path="${path}"]`); if (typeof v === 'boolean') { if (el.checked !== v) el.click(); } else { el.value = v; el.dispatchEvent(new c.window.Event('input', { bubbles: true })); } return el; }, names = c => [...c.document.querySelectorAll('#new-presets b')].map(b => b.textContent), view = c => c.document.querySelector('main').dataset.view, field = (c, path) => c.document.querySelector(`#preset-form [data-path="${path}"]`).value;
  const save = c => { c.$('btn-preset-save').click(); return c.$('preset-problem').textContent; }, copyOf = (c, key) => { c.$('preset-copy').value = key; c.$('preset-copy').dispatchEvent(new c.window.Event('change', { bubbles: true })); }, storage = c => ({ storage: Object.fromEntries(Object.keys(c.window.localStorage).map(k => [k, c.window.localStorage.getItem(k)])) });
  const open = async (...args) => { const c = await H.boot(...args); c.$('btn-start-host').click(); return c; }, choose = async (c, key, number) => { c.$(`new-from-${key}`).click(); if (number) { c.$('new-number').value = number; } c.$('btn-new-start').click(); await H.waitFor(() => view(c) === 'work'); await settle(); };
  const mine = c => [...c.document.querySelectorAll('#new-presets input')].map(i => i.value).filter(k => /^preset-/.test(k));

  test('RBY OU is the same as RBY TB OU with its own names, asks for its number, and leaves out what is not known', async () => {
    const c = await open(); assert.deepEqual(names(c), ['RBY TB OU Master Tournament', 'RBY OU Master Tournament']); c.$('new-from-rby-ou-master').click(); assert.equal(c.$('new-number').value, ''); assert.equal(c.$('new-number-note').textContent, 'Which one is it?'); c.$('btn-new-start').click(); assert.equal(c.$('new-number-note').textContent, 'Enter its number first.'); assert.equal(view(c), 'new');
    await choose(c, 'rby-ou-master', '30'); assert.equal(c.$('gen-tournament').value, 'RBY OU Master Tournament 30'); assert.equal(c.$('ann-tiers').value, 'RBY OU'); const forum = post(c, 'Forum post'), rules = P(c).call('seriesRules', P(c).call('presetOf', { preset: 'rby-ou-master' })), tb = P(c).call('seriesRules', P(c).call('presetOf', { preset: 'rby-tb-ou-master' }));
    assert.deepEqual([...rules].map((r, i) => r === tb[i]), [false, true, true, true, true, true]); assert.match(rules[0], /^Battle format: \[Gen 1\] OU on/); assert.match(forum, /^\[CENTER\]\[U\]Master Tournament #29\[\/U\] ← \[ RBY OU \] → \[U\]Master Tournament #31\[\/U\]\[\/CENTER\]\n\[HEADING=2\]\[U\]Tournament Format/); assert.ok(!/undefined|\[URL=''\]|\[IMG|rby-tb/.test(forum), forum);
  });

  test('a copy of a preset is changed, saved, and used from the first draw to the results', async () => {
    const c = await open(); c.$('btn-preset-new').click(); assert.equal(view(c), 'preset'); assert.match(save(c), /Give the preset a name/); copyOf(c, 'rby-tb-ou-master'); assert.equal(field(c, 'name'), 'RBY TB OU Master Tournament (copy)'); assert.equal(field(c, 'next'), '1'); assert.equal(field(c, 'channel'), '#rby-tb-seasons');
    type(c, 'name', 'RBY TB OU Master Tournament'); assert.match(save(c), /a preset called "RBY TB OU Master Tournament" already/); type(c, 'name', 'GSC OU Cup'); type(c, 'short', 'Cup'); type(c, 'tier', 'GSC OU'); type(c, 'bestOf', '3'); type(c, 'third', false); type(c, 'win', '5'); type(c, 'loser', false); type(c, 'day', '0'); type(c, 'time', '18:30'); type(c, 'weeks', '2'); type(c, 'rules', 'No Mew\n\n Be kind '); type(c, 'channel', '#gsc'); type(c, 'badges.0', 'ftp://x'); assert.match(save(c), /has to start with https/); type(c, 'badges.0', 'https://ok.test/Gold.png');
    assert.match(c.$('preset-preview').textContent, /GSC OU Cup 1 \(Signups\).*Ann/s); c.document.querySelector('#preset-show [data-preview="Forum post"]').click(); assert.match(c.$('preset-preview').textContent, /First-to-2-wins.*awarded 5 points\. A bye.*No Mew/s); assert.equal(save(c), ''); assert.equal(view(c), 'new');
    assert.deepEqual(names(c), ['RBY TB OU Master Tournament', 'RBY OU Master Tournament', 'GSC OU Cup']); const [key] = mine(c); assert.ok(c.$(`new-from-${key}`).checked); assert.equal(c.$('new-number').value, '1'); await choose(c, key); assert.equal(c.$('gen-tournament').value, 'GSC OU Cup 1'); assert.equal(c.$('ann-sets').value, '3'); assert.equal(c.$('ann-third').checked, false); assert.deepEqual(c.$('ann-other').value.split('\n').slice(-3), ['Each round has 2 weeks and ends on a Sunday at 18:30 UTC', 'No Mew', 'Be kind']);
    c.$('gen-timestamp').value = H.TS; c.$('gen-seeded').value = 'Ann\nBob\nCy\nDee'; await H.fetchDrand(c); await H.copyThrough(c, 'btn-copy-listpost'); await H.generate(c); c.$('tab-play').click(); await settle(); const due = Object.values(P(c).get('playState()').deadlines); assert.equal(due[1] - due[0], 14 * 86400); assert.equal(new Date(due[0] * 1000).getUTCDay(), 0); assert.equal(due[0] % 86400, 18.5 * 3600); assert.ok(due[0] - H.TS >= 11 * 86400 && due[0] - H.TS < 18 * 86400);
    for (let m; (m = c.window.eval('playState()').matches.find(x => x.known && !x.result));) c.window.eval('setResult')(m.key, won(0, 2, 1)); const forum = post(c, 'Forum post'); assert.match(forum, /\[IMG size="32x32"\]https:\/\/ok\.test\/Gold\.png\[\/IMG\]\[B\]10\[\/B\] Season Points/); assert.match(forum, /\[B\]0\[\/B\] Season Points/); assert.ok(!/Bronze/.test(forum)); assert.match(forum, /#gsc\[\/URL\] channel/);
    c.$('btn-start-new') && c.$('btn-all-draws').click(); c.$('btn-start-host').click(); c.document.querySelector(`[data-copy="${key}"]`).click(); assert.equal(field(c, 'name'), 'GSC OU Cup (copy)'); assert.equal(field(c, 'day'), '0'); assert.equal(c.$('preset-copy').value, key); c.$('btn-preset-cancel').click(); assert.equal(names(c).length, 3);
    // The next one, and another device that only has the draw
    await c.window.eval('hostDraws').fresh(null, c.window.eval('nextSeries')(key)); assert.equal(c.$('gen-tournament').value, 'GSC OU Cup 2'); const all = storage(c); delete all.storage['pp-presets']; const other = await open(all); assert.deepEqual(names(other), ['RBY TB OU Master Tournament', 'RBY OU Master Tournament', 'GSC OU Cup']); assert.match(other.window.eval('nextSeries')(key).own.channel, /#gsc/);
  });

  test('changing a preset from a draw changes the look of its posts, and not its format or points', async () => {
    const c = await master(4, ONE), before = post(c, 'Forum post'); c.$('btn-series-preset').click(); assert.equal(view(c), 'preset'); assert.ok(c.$('preset-copy-row').classList.contains('hidden')); type(c, 'channel', '#new-channel'); type(c, 'win', '9'); type(c, 'parts.season.0', 'Season #2'); assert.equal(save(c), ''); assert.equal(view(c), 'work'); await settle();
    const after = post(c, 'Forum post'); assert.equal(after, before.replaceAll('#rby-tb-seasons', '#new-channel').replace('Season #1', 'Season #2')); assert.ok(after !== before); const next = c.window.eval('nextSeries')('rby-tb-ou-master'); assert.deepEqual([next.number, next.own.win, next.own.channel, next.parts.season[0]], [5, 9, '#new-channel', 'Season #2']);
    // Back to how it came, for the next ones
    c.$('btn-series-preset').click(); c.$('btn-preset-remove').click(); assert.match(c.$('btn-preset-remove').textContent, /again/); c.$('btn-preset-remove').click(); assert.equal(post(c, 'Forum post'), after);
  });

  test('a preset can be removed, and its draws keep it', async () => {
    const c = await open(); c.$('btn-preset-new').click(); type(c, 'name', 'Tiny Cup'); assert.equal(save(c), ''); const [key] = mine(c); await choose(c, key); c.window.eval('changeSeries')({ signups: 'Ann' }); assert.match(post(c, 'Signups'), /Tiny Cup 1 \(Signups\)/); assert.match(post(c, 'Forum post'), /Please use Discord to schedule|^\[CENTER\]\(None\) ← →/);
    c.$('btn-all-draws').click(); c.$('btn-start-host').click(); c.document.querySelector(`[data-edit="${key}"]`).click(); c.$('btn-preset-remove').click(); c.$('btn-preset-remove').click(); assert.equal(view(c), 'new'); assert.deepEqual(names(c), ['RBY TB OU Master Tournament', 'RBY OU Master Tournament']); const [d] = c.window.eval('loadDrafts()'); await c.window.eval('hostDraws').openDraft(d.id); await settle(); assert.match(post(c, 'Signups'), /Tiny Cup 1 \(Signups\)/);
  });

  test('a preset from a file brings in nothing that it should not', async () => {
    const c = await H.boot(), clean = p => P(c).call('cleanPreset', p); for (const bad of [null, [], 'x', {}, { name: '  ' }]) assert.equal(clean(bad), null);
    const p = clean({ name: ' A\nB ', bestOf: 4, win: -1, day: 9, time: '25:00', weeks: 0, next: 1.5, invite: 'javascript:alert(1)', badges: ['https://ok.test/a b', 'https://ok.test/a', 5], medals: ['||x||'], parts: { season: ['S', "https://ok.test/'x"], other: ['x', 'y'] }, rules: Array(50).fill('r').join('\n'), constructor: 1, extra: 2 });
    assert.deepEqual([p.name, p.short, p.bestOf, p.win, p.day, p.time, p.weeks, p.next, p.invite, [...p.badges].join(), p.medals[0], [...p.parts.season].join(), Object.keys(p.parts).join(), p.rules.split('\n').length, 'extra' in p], ['A B', 'A B', 5, 3, 1, '06:00', 1, 1, '', ',https://ok.test/a,', 'x', 'S,', 'season,rankings,year,seeding', 20, false]); assert.equal(P(c).call('cleanSeries', { preset: 'preset-12345678', number: 1 }), null); assert.equal(P(c).call('cleanSeries', { preset: 'preset-12345678', number: 1, own: { name: 'X' } }).own.name, 'X');
    const odd = await open({ storage: { 'pp-presets': '{"rby-tb-ou-master":5,"preset-00000001":{"name":"<img src=x onerror=alert(1)>"},"__proto__":{"name":"x"}}' } }); assert.equal(odd.$('new-presets').querySelectorAll('img').length, 0); assert.equal(names(odd).at(-1), '<img src=x onerror=alert(1)>'); assert.equal(names(odd).length, 3);
  });
});
