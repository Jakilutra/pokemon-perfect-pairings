
        // ============================================================
        // TOURNAMENT SERIES: a preset for tournaments that come back, and their posts for Discord and the forum
        // ============================================================
        // A preset has everything that is different from series to series. These two come with the page. Hosts change them, and make others, in the preset builder (9-presets.js).
        // What is empty is left out of the posts. parts: what the tournament belongs to, as [name, address]. before: the addresses of the posts of earlier tournaments, by number.
        const FORUM_THREAD = 'https://www.pokemonperfect.com/forums/index.php?threads/', FORUM_BADGE = 'https://www.pokemonperfect.com/forums/data/assets/ozzmodz_badges_badge/';
        const SIGNUP_TEXT = 'Type your `PP Forums name` and `Smogon Forums Name` on a new line if different.\nIf you want to be de-prioritised for entering the initial bracket, type `in-out` on a new line and we will only put you in to make up numbers.';
        const SERIES = {
            'rby-tb-ou-master': {
                name: 'RBY TB OU Master Tournament', short: 'Master Tournament', community: 'Pokémon Perfect', tier: 'RBY TB OU', next: 4, bestOf: 5, signupText: SIGNUP_TEXT,
                battleFormat: '[Gen 1] Tradebacks OU', ranking: 'RBY OU', partOf: 'RBYT OU', invite: 'https://discord.gg/wHyWpysPn2', channel: '#rby-tb-seasons',
                banner: '[ATTACH type="full" width="976px" alt="Tradebacks Master Tournament.png"]1092[/ATTACH]',
                badges: ['MasterGoldT-25.png', 'MasterSilverT-25.png', 'MasterBronzeT-25.png'].map(f => FORUM_BADGE + f), medals: [':GoldLevel:', ':SilverLevel:', ':BronzeLevel:'],
                parts: { season: ['Season #1', `${FORUM_THREAD}rby-tb-ou-season-1.6593/`], rankings: ['Player Rankings #1', ''], year: ['Year #1', `${FORUM_THREAD}rby-tradebacks-ou-year-1-2026.6586/`], seeding: ['Player Rankings #21', `${FORUM_THREAD}rby-ou-player-rankings-21.6584/`] },
                before: {
                    1: { thread: `${FORUM_THREAD}rby-tb-ou-master-tournament-1.6578/` }, 2: { thread: `${FORUM_THREAD}rby-ou-tradebacks-ou-master-tournament-2.6590/` },
                    3: { thread: `${FORUM_THREAD}rby-tb-ou-master-tournament-3-12p.6592/`, stages: Object.fromEntries(Object.entries({ Signups: '1565399165029060679', 'Round 1': '1567417735485591694', 'Round 2': '1569963279957106750', Semifinals: '1572016281949835294', Finals: '1574352548511485972', Results: '1577352586028126220' }).map(([name, id]) => [name, `https://discord.com/channels/201445983186452480/1545414987038851114/${id}`])) }
                }
            },
            // next: 0, as this page does not know how many there were
            'rby-ou-master': {
                name: 'RBY OU Master Tournament', short: 'Master Tournament', community: 'Pokémon Perfect', tier: 'RBY OU', next: 0, bestOf: 5, signupText: SIGNUP_TEXT,
                battleFormat: '[Gen 1] OU', ranking: 'RBY OU', partOf: 'RBY OU', invite: 'https://discord.gg/wHyWpysPn2', medals: [':GoldLevel:', ':SilverLevel:', ':BronzeLevel:'],
                parts: { seeding: ['Player Rankings #21', `${FORUM_THREAD}rby-ou-player-rankings-21.6584/`] }
            }
        };
        // win: season points for a set that is won, and for a bye, or 0 for none. loser: one point for every battle won in a set that is lost.
        // day, time, weeks: when a round ends, and how many weeks it has. rules: others of the host, one per line
        const PRESET_PARTS = ['season', 'rankings', 'year', 'seeding'], PRESET_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const PRESET_TEXTS = { name: 120, short: 120, community: 200, tier: 60, battleFormat: 100, ranking: 100, partOf: 100, channel: 100, banner: 500 };
        const BLANK_PRESET = { ...Object.fromEntries(Object.keys(PRESET_TEXTS).map(k => [k, ''])), next: 1, bestOf: 5, third: true, win: 3, loser: true, day: 1, time: '06:00', weeks: 1, rules: '', signupText: '', invite: '', badges: ['', '', ''], medals: ['', '', ''], parts: Object.fromEntries(PRESET_PARTS.map(k => [k, ['', '']])) };
        const fullPreset = p => ({ ...BLANK_PRESET, ...p, parts: { ...BLANK_PRESET.parts, ...p.parts } });
        // A preset as it may be kept, or null without a name. It can come from a file or another device, so nothing is taken on trust.
        function cleanPreset(p) {
            if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
            const text = (v, max) => typeof v === 'string' ? cleanLabel(v).slice(0, max).trim() : '', lines = (v, max, most) => typeof v === 'string' ? v.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, most).join('\n').slice(0, max) : '';
            const whole = (v, low, high, or) => Number.isSafeInteger(v) && v >= low && v <= high ? v : or, B = BLANK_PRESET, name = text(p.name, 120);
            return !name ? null : { ...Object.fromEntries(Object.entries(PRESET_TEXTS).map(([k, max]) => [k, text(p[k], max)])), name, short: text(p.short, 120) || name, next: whole(p.next, 0, 9999, 1), bestOf: whole(p.bestOf, 1, 21, 5) | 1, third: p.third !== false, win: whole(p.win, 0, 99, B.win), loser: p.loser !== false,
                day: whole(p.day, 0, 6, B.day), time: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : B.time, weeks: whole(p.weeks, 1, 8, 1), rules: lines(p.rules, 3000, 20), signupText: lines(p.signupText, 1000, 10), invite: webAddress(p.invite),
                badges: [0, 1, 2].map(i => webAddress(p.badges?.[i])), medals: [0, 1, 2].map(i => text(p.medals?.[i], 60).replace(/\|\|/g, '')), parts: Object.fromEntries(PRESET_PARTS.map(k => [k, [text(p.parts?.[k]?.[0], 100), webAddress(p.parts?.[k]?.[1])]])), at: whole(p.at, 0, 8.64e15, 0) };
        }
        // The preset of a draw: the one it was made with, which it has with it unless that came with the page
        const isPresetKey = key => typeof key === 'string' && (Object.hasOwn(SERIES, key) || /^preset-[0-9a-f]{8}$/.test(key));
        const presetOf = s => ({ ...fullPreset(s.own || SERIES[s.preset]), before: SERIES[s.preset]?.before || {} });
        const seriesRules = p => [...(p.battleFormat ? [`Battle format: ${p.battleFormat} on Pokémon Showdown`] : []), 'Tied battles are played again', ...(p.ranking ? [`Seeding: ${p.ranking} Player Rankings`] : []),
            ...(p.win ? [`Season points: ${p.win} for a set that is won and for a bye${p.loser ? ', and 1 for every battle won in a set that is lost' : ''}${p.third ? '. The third-place match gives none' : ''}`] : []),
            'Late signups: they take the bye of the lowest seed who still has one', `Each round ${p.weeks > 1 ? `has ${p.weeks} weeks and ` : ''}ends on a ${PRESET_DAYS[p.day]} at ${p.time} UTC`, ...p.rules.split('\n').filter(Boolean)];

        const webAddress = v => typeof v === 'string' && /^https?:\/\/[^\s<>()\[\]"']{3,1000}$/i.test(v.trim()) ? v.trim() : '';
        const SERIES_LINKS = ['thread', 'brackets', 'results', 'previous'], STAGE_NAME = /^(?:Signups|Round \d{1,2}|Quarterfinals|Semifinals|Finals|Results)$/;
        // What a draw keeps of its series. Like everything in History it can come from a file, so nothing is taken on trust.
        function cleanSeries(s) {
            if (!s || typeof s !== 'object' || !isPresetKey(s.preset) || !Number.isSafeInteger(s.number) || s.number < 1 || s.number > 9999) return null;
            const text = (v, max) => typeof v === 'string' ? cleanLabel(v).slice(0, max) : '', own = cleanPreset(s.own);
            if (!own && !Object.hasOwn(SERIES, s.preset)) return null;
            const usual = presetOf({ preset: s.preset, own }).parts;
            return { preset: s.preset, number: s.number, ...(own ? { own } : {}), links: Object.fromEntries(SERIES_LINKS.map(k => [k, webAddress(s.links?.[k])])),
                stages: Object.fromEntries(Object.entries(s.stages && typeof s.stages === 'object' ? s.stages : {}).filter(([k]) => STAGE_NAME.test(k)).map(([k, v]) => [k, webAddress(v)]).filter(([, v]) => v)),
                parts: Object.fromEntries(Object.entries(usual).map(([k, was]) => [k, Array.isArray(s.parts?.[k]) ? [text(s.parts[k][0], 100), webAddress(s.parts[k][1])] : was])),
                signups: typeof s.signups === 'string' ? s.signups.slice(0, 1e5) : '', people: cleanPeople(s.people) };
        }

        // ---- who is who: the number of a player on the forum, and their name or number on Discord ----
        const personKey = name => String(name).normalize('NFC').trim().replace(/^@/, '').toLowerCase();
        const discordTag = v => { const t = String(v ?? '').trim(), id = t.match(/^<?@?!?(\d{15,21})>?$/); return id ? id[1] : /^@?[\w.]{2,32}$/.test(t) ? t.replace(/^@/, '') : ''; };
        function cleanPeople(raw) {
            const out = {};
            for (const [key, p] of Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).slice(0, 5000)) {
                const forum = Number.isSafeInteger(p?.forum) && p.forum > 0 ? p.forum : 0, discord = typeof p?.discord === 'string' ? discordTag(p.discord) : '';
                if (key && key.length <= 200 && key === personKey(key) && (forum || discord)) out[key] = { forum, discord };
            }
            return out;
        }
        // Reads names from a signup list that was copied as its source. On the forum a mention has the number and the name. On Discord it has only a number, so such a list
        // is matched by its order: signup 3 there is signup 3 here. Gives {people, forum, discord}: who was read, and how many of each.
        function readPeople(text, signups) {
            const people = {}, add = (name, what) => { const key = personKey(name); if (key) people[key] = { forum: 0, discord: '', ...people[key], ...what }; };
            let forum = 0, discord = 0, n = 0;
            for (const line of String(text).split(/\r?\n/)) {
                const users = [...line.matchAll(/\[USER=(\d{1,12})\]([^\[\]]+)\[\/USER\]/gi)], tag = line.match(/<@!?(\d{15,21})>|(?:^|[\s.)])@([\w.]{2,32})\b/);
                for (const [, id, name] of users) { add(name, { forum: Number(id) }); forum++; }
                if (!tag || /\bvs\b/i.test(line)) continue;
                const at = line.match(/^[>\s*]*(\d{1,4})[.,)]/), place = at ? Number(at[1]) : n + 1, name = users.length === 1 ? users[0][2] : signups[place - 1];
                n = place;
                if (name) { add(name, { discord: tag[1] || tag[2] }); discord++; }
            }
            return { people, forum: new Set(Object.keys(people).filter(k => people[k].forum)).size, discord };
        }

        // ---- the stages of a tournament, and when they end ----
        const stageName = title => title === 'Final' ? 'Finals' : title;
        // The stages as they are called in the posts. count: the players so far, as long as nothing is drawn
        function seriesStages(state, count) {
            const size = state ? state.rounds[0].length * 2 : Math.max(8, 2 ** Math.ceil(Math.log2(Math.max(2, count)))), rounds = Math.log2(size);
            return ['Signups', ...Array.from({ length: rounds }, (_, i) => stageName(bracketRoundName(i + 1, size >> (i + 1)))), 'Results'];
        }
        // The matches of a stage: the finals have the match for third place as well
        function stageMatches(state, name) {
            const list = state.rounds.filter(r => !isForThird(r)), i = list.findIndex(r => stageName(r[0].title) === name);
            return i < 0 ? [] : i === list.length - 1 ? [...list[i], ...state.rounds.filter(isForThird).flat()] : list[i];
        }
        // Every round ends on the same day of the week, such as a Monday at 06:00 UTC, the first one at least four days after the draw
        function seriesDeadlines(ts, rounds, third, { day, time, weeks } = BLANK_PRESET) {
            const DAY = 86400, least = ts + (7 * weeks - 3) * DAY, first = new Date(least * 1000), [h, m] = time.split(':').map(Number), then = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate() + (7 + day - first.getUTCDay()) % 7, h, m) / 1000, start = then < least ? then + 7 * DAY : then;
            return Object.fromEntries(Array.from({ length: rounds + (third ? 1 : 0) }, (_, i) => [i + 1, start + 7 * weeks * DAY * Math.min(i, rounds - 1)]));
        }
        const ordinal = n => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
        const weekday = ts => new Date(ts * 1000).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
        // "Monday November 9th at 06:00AM UTC"
        function longDate(ts) { const d = new Date(ts * 1000), h = d.getUTCHours(), two = n => String(n).padStart(2, '0'); return `${weekday(ts)} ${d.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })} ${ordinal(d.getUTCDate())} at ${two(h % 12 || 12)}:${two(d.getUTCMinutes())}${h < 12 ? 'AM' : 'PM'} UTC`; }

        // "[2.1]": how many others had finished before, and 1 if it was after the deadline. Matches that ended at the same moment share a number, and byes end at the deadline.
        function stagePrefixes(state, matches, now = Date.now() / 1000) {
            const due = state.deadlines[matches[0]?.round] || 0, at = m => m.bye ? due && now >= due ? due : 0 : m.result ? m.at : 0, times = [...new Set(matches.map(at).filter(Boolean))].sort((a, b) => a - b);
            return new Map(matches.filter(at).map(m => [m.key, `[${times.indexOf(at(m))}.${due && at(m) > due ? 1 : 0}]`]));
        }

        // ---- the results table ----
        const fought = r => (r?.a ?? 0) + (r?.b ?? 0) + (r?.t ?? 0);
        // What a match was for one of its sides, as in "Won 3-2 vs"
        function outcomeText(m, side) {
            const r = m.result, won = m.side === side, own = side ? r.b : r.a, other = side ? r.a : r.b, known = own !== null && other !== null, high = won ? own : other, low = won ? other : own, score = known && fought(r) ? [high, ...(r.t ? [r.t] : []), low].join('-') : '';
            const at = score ? ` at ${score}` : '';
            if (r.how === 'W') return won ? own && !other && !r.t ? `Won ${plural(own, 'battle')} and a walkover vs` : `Won a walkover${at} vs` : own && !r.t && !other ? `Won ${plural(own, 'battle')} and forfeited vs` : other && !own && !r.t ? `Lost ${plural(other, 'battle')} and forfeited vs` : `Forfeited${at} vs`;
            if (r.how === 'A') return `Adjudged to have ${won ? 'won' : 'lost'} by activity${at} vs`;
            if (r.how === 'F' || r.how === 'F2') return `${won ? 'Won' : 'Lost'} a ${r.how === 'F2' ? 'weighted ' : ''}coin flip${at} vs`;
            if (r.win === null) return `${won ? 'Went through' : 'Went out'} after a tie${at} vs`;
            return `${won ? 'Won' : 'Lost'}${score ? ` ${score}` : ''} vs`;
        }
        // Everybody in the order they finished: by the round they reached, then by season points. Whoever is level shares the place, as in "7th-8th".
        function seriesTable(state, { win, loser } = BLANK_PRESET) {
            const main = state.rounds.filter(r => !isForThird(r)), third = state.rounds.filter(isForThird).flat()[0] || null, last = main.length - 1;
            const short = r => r === last ? 'F' : ({ Semifinals: 'SF', Quarterfinals: 'QF' })[main[r][0].title] || `R${r + 1}`;
            const rows = state.holders.map(h => {
                const lines = []; let points = 0, out = last + 1;
                main.forEach((round, r) => {
                    const m = round.find(x => x.ids.includes(h.id)), side = m ? m.ids.indexOf(h.id) : -1;
                    if (!m) return;
                    if (m.bye) { points += win; lines.unshift([short(r), 'Bye', null]); return; }
                    if (!m.result || m.side < 0) return;
                    const won = m.side === side;
                    points += won ? win : win && loser ? (side ? m.result.b : m.result.a) ?? 0 : 0;
                    if (!won) out = r;
                    lines.unshift([short(r), outcomeText(m, side), m.sides[1 - side]]);
                });
                const side = third ? third.ids.indexOf(h.id) : -1;
                if (side >= 0 && third.side >= 0) lines.unshift(['F', outcomeText(third, side), third.sides[1 - side]]);
                return { name: h.name, points, lines, out, medal: side >= 0 && third.side >= 0 ? third.side === side ? 1 : 0 : 0 };
            });
            rows.sort((a, b) => b.out - a.out || b.medal - a.medal || b.points - a.points);
            const decided = !!third && third.side >= 0, level = (a, b) => a.out === b.out && (decided && a.out === last - 1 ? a.medal === b.medal : a.points === b.points);
            return rows.map((r, i) => { const from = rows.findIndex(x => level(x, r)), to = rows.findLastIndex(x => level(x, r)); return { ...r, from: from + 1, place: from === to ? ordinal(i + 1) : `${ordinal(from + 1)}-${ordinal(to + 1)}` }; });
        }
        // Battles that were played, out of all that a full tournament would have had. A set that ended early or was not played counts as the middle of what it could have taken: 4 for first to 3.
        function battlesCompleted(state) {
            let played = 0, all = 0, guessed = false;
            for (const m of state.rounds.flat().filter(x => !x.bye)) {
                const n = fought(m.result), need = battlesToWin(setOf(state, m).bestOf), whole = m.result && !m.result.how && m.result.a !== null && m.result.b !== null;
                played += n; all += whole ? n : Math.max(n, (3 * need - 1) / 2);
                if (!whole) guessed = true;
            }
            return { played, all, percent: all ? Math.round(100 * played / all) : 0, guessed };
        }
        const battlesText = b => `${b.guessed ? '~' : ''}${b.played}/${b.all} (${b.percent}%)`;

        // ---- the posts ----
        // x: {preset, series, title, state, entry, signups, people, draw: {ts, format, formatHash, listHash, policyHash}, check: the address that checks the draw, page, before, docs}
        const bbText = t => inlineOut([t], 'bb'), bbLink = (url, text) => url ? `[URL='${bbUrl(url)}'][U]${bbText(text)}[/U][/URL]` : `[U]${bbText(text)}[/U]`, mdQuiet = (url, text) => `[${text}](<${mdUrl(url)}>)`;
        const byeName = id => `~Bye ${id.match(/\d+/)[0]}`;
        const forumName = (x, name) => { const p = x.people[personKey(name)]; return p?.forum ? `[USER=${p.forum}]${name.replace(/^@/, '').replace(/[\[\]]/g, '')}[/USER]` : bbText(name.startsWith('@') ? name : `@${name}`); };
        const discordName = (x, name) => { const d = x.people[personKey(name)]?.discord; return d ? /^\d+$/.test(d) ? `<@${d}>` : `@${escMd(d)}` : escMd(name.startsWith('@') ? name : `@${name}`); };
        const lengthText = bestOf => `First-to-${battlesToWin(bestOf)}-win`, longLength = bestOf => `(~Best of ${bestOf})`;
        const MEDAL_MATCH = { Finals: 'Finals', third: 'Bronze' }, matchLabel = (stage, m) => stage === 'Finals' ? isForThird([m]) ? MEDAL_MATCH.third : MEDAL_MATCH.Finals : '';

        // What stands under a match: its replays, or why there are none.
        // Every finished set has as many numbers as a set can have battles, or how many there are would give away how it ended. The ones too many lead to the post itself.
        function replayText(x, m, fmt, stage) {
            const own = replaysOf(x.entry, m), { series, preset } = x, forum = series.links.brackets || series.links.thread, message = series.stages[stage] || '', here = (fmt === 'bb' ? forum || message : message || forum) || preset.invite;
            const most = setOf(x.state, m).bestOf, links = own.length && (m.result || own.length >= battlesToWin(most)) ? [...own, ...Array(Math.max(0, most - own.length)).fill(here)] : own, bold = t => fmt === 'bb' ? `[B]${t}[/B]` : t;
            if (m.bye) return `[${bold('Replays:')} N/A]`;
            if (links.length) return `[${bold('Replays:')} ${links.map((l, i) => !l ? i + 1 : fmt === 'bb' ? `[URL='${bbUrl(l)}']${i + 1}[/URL]` : mdQuiet(l, String(i + 1))).join(', ')}]`;
            return m.result && !fought(m.result) ? `[${bold('Match not played')}]` : `[${bold('Replays:')} none yet]`;
        }
        // The two sides of a match in one of the two kinds of post. A late player stands in brackets before the bye that is gone.
        // In the match for third place the better seed stands first, as in every other match
        const lastSeed = tag => Number(String(tag).split('→').pop());
        const turned = m => !isForThird([m]) || !(lastSeed(m.tags[1]) < lastSeed(m.tags[0])) ? m : { ...m, ids: [m.ids[1], m.ids[0]], sides: [m.sides[1], m.sides[0]], tags: [m.tags[1], m.tags[0]], side: m.side < 0 ? m.side : 1 - m.side,
            result: m.result && { ...m.result, a: m.result.b, b: m.result.a, win: m.result.win === null ? null : 1 - m.result.win, go: m.result.go === null ? null : 1 - m.result.go } };
        function sidesOf(x, match, fmt, { score = false, medals = null } = {}) {
            const m = turned(match);
            const [strike, bold] = fmt === 'bb' ? [t => `[S]${t}[/S]`, t => `[B]${t}[/B]`] : [t => `~~${t}~~`, t => `**${t}**`], name = fmt === 'bb' ? forumName : discordName, plain = fmt === 'bb' ? bbText : escMd;
            const tag = side => m.tags[side] ? fmt === 'bb' ? `[${m.tags[side]}]` : bold(`[${m.tags[side]}]`) : '', lost = side => score && !medals && m.side >= 0 && m.side !== side,   // the medals say it already
                won = side => score && m.side === side;
            const text = side => {
                const id = m.ids[side], who = m.sides[side];
                if (who === null) return 'to be decided';
                if (isBye(who)) return score ? strike(plain(byeName(who))) : plain(byeName(who));
                const shown = lost(side) ? strike(name(x, who)) : won(side) && fmt === 'bb' ? bold(name(x, who)) : name(x, who);
                return isBye(id) && m.round === 1 ? `(${shown}) ${strike('bye')}` : shown;
            };
            const medal = side => medals && m.side >= 0 ? medals[isForThird([m]) ? m.side === side ? 2 : 3 : m.side === side ? 0 : 1] || '' : '';
            return [tag(0), medal(0), text(0), score ? m.bye ? `*W-0` : scoreFor(m.result, 0, '-') : 'vs', text(1), medal(1), tag(1)];
        }
        const noteOf = m => m.result?.note ? ` (${m.result.note})` : '';
        const hasScore = m => m.bye || !!m.result && m.side >= 0;

        // "[Master Tournament #2] ← [ Signups | Round 1 | … | Results ] → Master Tournament #4", with a link to every post that is up
        function discordNav(x, stage) {
            const { series, preset } = x, link = (url, text) => url ? mdQuiet(url, text) : text, n = series.number, before = x.before(n - 1), after = x.before(n + 1);
            const first = before?.stages?.[stage] || series.links.previous || before?.stages?.Results || before?.stages?.Finals || before?.thread || '', next = after?.stages?.Signups || after?.thread || '';
            return `${n > 1 ? link(first, `**${preset.short} #${n - 1}**`) : '(None)'} ← [ ${x.stages.map(s => s === stage ? `**${s}**` : link(series.stages[s], s)).join(' | ')} ] → ${link(next, next ? `**${preset.short} #${n + 1}**` : `${preset.short} #${n + 1}`)}`;
        }
        // The post of one stage as Discord text, or '' if there is nothing for it yet
        function discordPost(x, stage) {
            const { series, state, draw } = x, thread = stage === 'Signups' ? series.links.thread : stage === 'Results' ? series.links.results || series.links.thread : series.links.brackets || series.links.thread;
            const head = [discordNav(x, stage), `## __${escMd(x.title)} (${stage === 'Signups' ? stage : `Brackets): ${stage}`}${stage === 'Signups' ? ')' : ''}__`, '', ...(thread ? ['**Tournament Information:**', thread, ''] : [])];
            if (stage === 'Signups') {
                // Without a thread that has the rules, they are in this post, just as the page announces a format. So whoever checks the draw can paste it.
                const rules = !thread && x.format ? ['', renderDoc(x.format, 'md')] : [];
                const proof = [...(draw.ts ? [`**Draw:** ${longDate(draw.ts)} (<t:${draw.ts}:F>)${x.page ? `, provably fair with ${mdQuiet(x.page, 'Pokémon Perfect Pairings')}` : ', provably fair with Pokémon Perfect Pairings'}`] : []), ...(draw.formatHash && !rules.length ? [`**Format fingerprint:** \`${draw.formatHash}\``] : []), ...(draw.policyHash ? [`**List fingerprint:** \`${draw.listHash}\``, `**Draw policy fingerprint:** \`${draw.policyHash}\``] : [])];
                return [...head, ...(x.preset.signupText ? [...x.preset.signupText.split('\n'), ''] : []),
                    ...(proof.length ? [...proof, ''] : []), '**__Signups__**', ...(x.signups.length ? x.signups.map((n, i) => `> ${i + 1}. ${discordName(x, n)}`) : ['> 1. ']), ...rules].join('\n');
            }
            if (!state) return '';
            if (stage === 'Results') return state.winner ? [...head, `# Congratulations to || ${discordName(x, state.winner)} ||!`].join('\n') : '';
            const matches = stageMatches(state, stage).filter(m => m.sides.some(n => n !== null)), due = state.deadlines[matches[0]?.round];
            if (!matches.length) return '';
            const label = m => matchLabel(stage, m), join = (m, parts) => { const [a, ...rest] = parts; return [label(m) ? `**${label(m)}: ${a.replace(/^\*\*/, '')}` : a, ...rest].filter(Boolean).join(' '); };
            const prefixes = stagePrefixes(state, matches), done = matches.filter(hasScore), { bestOf } = setOf(state, matches[0]);
            const scores = done.some(m => !m.bye) ? ['', '__Scores__', `||${done.map(m => {
                const parts = sidesOf(x, m, 'md', { score: true, medals: stage === 'Finals' ? x.preset.medals : null }), prefix = prefixes.get(m.key) || '', start = `${prefix}${label(m) ? `${prefix ? ' ' : ''}${label(m)}: ` : ''}`;
                const [tag, medal, a, score, ...rest] = parts;
                return `> **${start}${tag.replace(/^\*\*/, '')} ${medal}${a} \`${score}\` ${rest.filter(Boolean).join(' ')}${escMd(noteOf(m))}`;
            }).join('\n')}||`] : [];
            const dayBefore = due ? weekday(due - (new Date(due * 1000).getUTCHours() < 12 ? 86400 : 0)) : '';
            return [...head, 'Please use this channel to schedule with your opponent, including alerting them at the scheduled match time.', `Post replays of your ${lengthText(bestOf)} ${longLength(bestOf)} set here please.`,
                ...(stage === x.stages[1] && x.check ? ['', `**Provably fair draw:** ${mdQuiet(x.check, 'check it here')}`] : []),
                ...(due ? [`## ${stage}–Deadline: ${longDate(due)} (<t:${due}:F>)`] : []), '', '__Matches__', ...matches.flatMap(m => [`> ${join(m, sidesOf(x, m, 'md'))}`, `> ${replayText(x, m, 'md', stage)}`]), ...scores,
                ...(due ? [`TLDR: End of ${dayBefore} deadline to play, do the scheduling here.`] : [])].join('\n');
        }

        // The whole thread of the tournament for the forum, for how far it has come
        function forumPost(x) {
            const { preset, series, state } = x, n = series.number, spoiler = (title, lines) => [`[SPOILER=${title}]`, ...lines, '[/SPOILER]'], heading = t => `[HEADING=2][U]${t}[/U][/HEADING]`;
            const near = (k, other) => k < 1 ? '(None)' : bbLink(x.before(k)?.thread || (k < n ? other : ''), `${preset.short} #${k}`), { season, rankings, year, seeding } = series.parts, parts = [season, rankings, year].filter(([name]) => name).map(([name, url]) => bbLink(url, name));
            const bestOf = state?.bestOf || x.bestOf, out = [`[CENTER]${near(n - 1, series.links.previous)} ← ${parts.length || preset.partOf ? `[ ${parts.length ? 'Part of ' : ''}${[bbText(preset.partOf), parts.join(' & ')].filter(Boolean).join(' ')} ] ` : ''}→ ${near(n + 1)}[/CENTER]`, ...(preset.banner ? [`[HEADING=2]${preset.banner}[/HEADING]`] : []), heading('Tournament Format'), '[LIST]',
                ...(preset.battleFormat ? [`[*]It will be played in the ${preset.battleFormat} battle format on [URL='https://play.pokemonshowdown.com/']Pokémon Showdown![/URL]`] : []), '[*]Single elimination.', `[*]First-to-${battlesToWin(bestOf)}-wins (~Best of ${bestOf}, repeat any ties).`,
                ...(seeding[0] ? [`[*]Seeding will be based on the ${preset.ranking ? `${bbText(preset.ranking)} ` : ''}${seeding[1] ? `[URL='${bbUrl(seeding[1])}']${bbText(seeding[0])}[/URL]` : bbText(seeding[0])}.`] : []),
                ...(preset.win ? [`[*]Set winners will be awarded ${plural(preset.win, 'point')}${preset.loser ? ' and set losers will be awarded a point each for every battle they won' : ''}. A bye is worth ${plural(preset.win, 'point')} too.`] : []), '[*]A late signup takes the bye of the lowest seed who still has one.', ...preset.rules.split('\n').filter(Boolean).map(t => `[*]${bbText(t)}`), '[/LIST]'];
            const late = state ? state.log.filter(e => isBye(e.out) && e.in).map(e => e.in) : [], names = [...x.signups.filter(s => !late.some(l => personKey(l) === personKey(s))).map(s => forumName(x, s)), ...late.map(l => `${forumName(x, l)} (substitute)`)];
            out.push(...spoiler('Signups', names.length ? names.map((t, i) => `${i + 1}. ${t}`) : ['Nobody yet']), ...(preset.invite ? [`[B]Signup on [/B][URL='${bbUrl(preset.invite)}'][B]Discord[/B][/URL]`] : []));
            const docs = x.docs();
            if (docs.length) out.push('', ...spoiler('Provably Fair Draw', [`This draw is made with ${x.page ? `[URL='${bbUrl(x.page)}']Pokémon Perfect Pairings[/URL]` : 'Pokémon Perfect Pairings'}. Nobody can choose its result, and everybody can check it.${x.check ? ` [URL='${bbUrl(x.check)}']Check this draw[/URL].` : ''}`, '', docs.map(d => renderDoc(d, 'bb')).join('\n\n')]));
            if (state) {
                out.push('', heading('The Brackets'));
                for (const stage of x.stages.slice(1, -1)) {
                    const matches = stageMatches(state, stage).filter(m => m.sides.some(s => s !== null)), due = state.deadlines[matches[0]?.round], prefixes = stagePrefixes(state, matches), done = matches.filter(hasScore);
                    if (!matches.length) continue;
                    const label = m => matchLabel(stage, m), big = m => label(m) === MEDAL_MATCH.Finals;
                    out.push(...spoiler(`${stage} Matchups/Replays`, [...matches.flatMap(m => { const line = sidesOf(x, m, 'bb').filter(Boolean).join(' '), links = replayText(x, m, 'bb', stage); return [...(big(m) ? [`[SIZE=5][B]${label(m)}: [/B]${line}`, `${links}[/SIZE]`] : [`${label(m) ? `[B]${label(m)}: [/B]` : ''}${line}`, links]), '']; }),
                        ...(due ? [`[B][COLOR=rgb(41, 105, 176)]${stage}–Deadline: ${longDate(due)} ([DATE]${due}[/DATE])[/COLOR][/B]`] : [])]));
                    if (done.some(m => !m.bye)) out.push(...spoiler(`${stage} Scores`, done.map(m => { const [tag, , a, score, b, , end] = sidesOf(x, m, 'bb', { score: true }), start = [prefixes.get(m.key), label(m) && `${label(m)}:`].filter(Boolean).join(' '); return `${start ? `[B]${start}[/B] ` : ''}${tag} ${a} [ICODE]${score}[/ICODE] ${b} ${end}${bbText(noteOf(m))}`; })));
                }
                const { bestOf } = state;
                out.push('', `Please use ${(t => preset.invite ? `[URL='${bbUrl(preset.invite)}']${t}[/URL]` : t)(preset.channel ? bbText(preset.channel) : 'Discord').replace(/^/, preset.channel ? 'the ' : '')}${preset.channel ? ' channel' : ''} to schedule with your opponent, including alerting them at the scheduled match time.`, `Post replays of your ${lengthText(bestOf)} ${longLength(bestOf)} set there please.`);
            }
            if (state?.winner) {
                const cell = (tag, text) => `[${tag}][CENTER]${text}[/CENTER][/${tag}]`, paid = !!preset.win, awards = paid || preset.badges.some(Boolean), badge = r => r.from <= 3 && !r.place.includes('-') && preset.badges[r.from - 1] ? `[IMG size="32x32"]${preset.badges[r.from - 1]}[/IMG]` : '';
                out.push('', heading('The Results'), ...spoiler('Results Table', ['[TABLE width="100%"]', '[TR]', ...['Final Position', ...(awards ? ['Awarded'] : []), 'Player', 'Results'].map(t => cell('th', t)), '[/TR]',
                    ...seriesTable(state, preset).flatMap(r => ['[TR]', cell('td', r.place), ...(awards ? [cell('td', `${badge(r)}${paid ? `${r.place === '3rd' && badge(r) ? '(no extra points)\n' : ''}[B]${r.points}[/B] Season Point${r.points === 1 ? '' : 's'}` : ''}`)] : []), cell('td', forumName(x, r.name)), cell('td', r.lines.map(([round, text, who]) => `[B]${round}: [/B]${text}${who ? ` ${forumName(x, who)}` : ''}`).join('\n')), '[/TR]']), '[/TABLE]']),
                    `[CENTER][B]Battles Completed: [/B]${battlesText(battlesCompleted(state))}[/CENTER]`);
            }
            return out.join('\n');
        }

        // ---- a long post as several Discord messages ----
        // It is divided between its parts, and inside one only between two matches, so the replays stay with their match. A hidden part stays hidden in every message.
        function splitDiscord(text, limit) {
            if (text.length <= limit) return [text];
            const units = text.split(/\n(?=\n|__Scores__|## )/).flatMap(block => {
                if (block.length <= limit) return [block];
                const lines = block.split('\n').reduce((all, l) => { if (/^> \[/.test(l) && all.length) all[all.length - 1] += `\n${l}`; else all.push(l); return all; }, []), out = [];
                let now = '', hidden = false;
                for (const line of lines) {
                    if (now && now.length + line.length + 5 > limit) { out.push(hidden ? `${now}||` : now); now = hidden ? '||' : ''; } else if (now) now += '\n';
                    now += line;
                    if ((line.replace(/\\\|/g, '').match(/\|\|/g) || []).length % 2) hidden = !hidden;
                }
                return [...out, now];
            }), parts = [];
            for (const u of units) if (parts.length && parts.at(-1).length + 1 + u.length <= limit) parts[parts.length - 1] += `\n${u}`; else parts.push(u.replace(/^\n+/, ''));
            return parts;
        }
