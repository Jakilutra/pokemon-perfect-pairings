
        // ============================================================
        // RESULTS: who won each match, brackets that fill in, and group standings. Kept apart from the draw, so nothing here can change it.
        // ============================================================
        // A result, kept under the round and match in a bracket ("2.1"), with the group in front in a round robin ("A.2.1"):
        //   win   who won: 0 for the player the draw lists first, 1 for the other, null for a tie
        //   go    in a bracket, who goes through after a tie
        //   a, b  battles won by each, null if that is not known; t  tied battles
        //   how   '' if the battles decided it, or why not: A adjudged, F coin flip, F2 weighted coin flip, W walkover, D dead (a tie that nothing had to decide)
        //   at    when it finished (Unix time, 0 if not known); note  a short explanation
        // A set is first to x wins. It is stored as the most battles that can take without ties: 2x - 1, the usual "best of".
        const BEST_OF = [1, 3, 5, 7, 9], MAX_SCORE = 99;
        const HOW = { A: { mark: '*A', name: 'Adjudged by the host' }, F: { mark: '*F', name: 'Coin flip' }, F2: { mark: '*F²', name: 'Weighted coin flip, 75% to 25%' }, W: { mark: '*W', name: 'Walkover: the opponent withdrew' }, D: { mark: '*D', name: 'Dead: a tie, nothing had to be decided' } };
        const battlesToWin = bestOf => (bestOf + 1) / 2, firstTo = bestOf => `First-to-${battlesToWin(bestOf)}-win${bestOf > 1 ? 's' : ''} (~best of ${bestOf})`;
        // In a group a set can also be a fixed number of battles that are all played, so with an even number it can be a tie. 0: first to x wins.
        const PLAY_ALL = [2, 3, 4, 5, 6, 7, 8, 9, 10], setLength = ({ bestOf, playAll }) => playAll ? `All ${playAll} battles played` : firstTo(bestOf);
        // The battles that count as won for whoever is given the set: those still needed, or all that are left
        const missingBattles = (own, played, bestOf, playAll) => Math.max(0, playAll ? playAll - played : battlesToWin(bestOf) - own);
        const isSide = v => v === 0 || v === 1, unixTime = v => Number.isSafeInteger(v) && v > 0 && v < 8e12 ? v : 0;
        function cleanResult(r) {
            const count = n => Number.isInteger(n) && n >= 0 && n <= MAX_SCORE;
            // How the first version of this page kept them: [who won] or [who won, score, score]
            if (Array.isArray(r)) {
                if (!isSide(r[0])) return null;
                const scored = count(r[1]) && count(r[2]) && r[1] !== r[2] && (r[1] > r[2] ? 0 : 1) === r[0];
                return scored || r.length === 1 ? { win: r[0], go: null, a: scored ? r[1] : null, b: scored ? r[2] : null, t: 0, how: '', at: 0, note: '' } : null;
            }
            if (!r || typeof r !== 'object' || (r.how && !Object.hasOwn(HOW, r.how))) return null;
            const battles = v => v === null || v === undefined ? null : count(v) ? v : NaN, [a, b, t] = [battles(r.a), battles(r.b), battles(r.t) ?? 0], how = r.how || '';
            if ([a, b, t].some(Number.isNaN)) return null;
            const win = how === 'D' ? null : how || a === null || b === null ? r.win : a > b ? 0 : a < b ? 1 : null;
            if (how !== 'D' && !isSide(win) && !(win === null && !how && a !== null && b !== null)) return null;
            return { win, go: win === null && isSide(r.go) ? r.go : null, a, b, t, how, at: unixTime(r.at), note: typeof r.note === 'string' ? cleanLabel(r.note).slice(0, 300) : '' };
        }
        function cleanResults(raw) {
            const out = {};
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [key, value] of Object.entries(raw).slice(0, 1e5)) {
                const r = /^(?:[A-P]\.)?[1-9]\d?\.[1-9]\d{0,5}$/.test(key) && cleanResult(value);
                if (r) out[key] = r;
            }
            return out;
        }
        // The deadline of each round, by its number
        const cleanDeadlines = raw => Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).filter(([r, at]) => /^[1-9]\d?$/.test(r) && unixTime(at)));
        const walkoverFor = (side, at) => ({ win: side, go: null, a: 0, b: 0, t: 0, how: 'W', at, note: '' });
        const goesOn = r => r ? r.win ?? r.go : null;   // the side that goes through
        // The order that the host chose for players who are level on everything, per group
        function cleanOrder(raw) {
            const out = {};
            if (raw && typeof raw === 'object') for (const [letter, names] of Object.entries(raw))
                if (/^[A-P]$/.test(letter) && Array.isArray(names) && names.length <= MAX_GROUP_SIZE && names.every(n => typeof n === 'string')) out[letter] = [...names];
            return out;
        }

        // ---- The withdrawal log ----
        // One entry: {at: Unix time, id: the place, out: who left, in: who came in for them or "", kept: the matches already played in that place, void: true if its matches no longer count,
        // late: true if the place was empty until then, note: why}.
        // A place is known by the player who was drawn there. The log says who is in it now, so an entry never touches the draw itself.
        const cleanLog = raw => (Array.isArray(raw) ? raw : []).slice(0, 1000).filter(e => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.out === 'string' && cleanLabel(e.out) && Number.isSafeInteger(e.at) && e.at > 0 && e.at < 8e12)
            .map(e => ({ ...e, in: typeof e.in === 'string' ? cleanLabel(e.in).slice(0, 200) : '' })).map(e => ({ at: e.at, id: e.id, out: cleanLabel(e.out).slice(0, 200), in: e.in,
                kept: (Array.isArray(e.kept) ? e.kept : []).slice(0, 1000).filter(k => typeof k === 'string' && k.length < 12), void: e.void === true && !e.in, late: e.late === true && !!e.in, note: typeof e.note === 'string' ? cleanLabel(e.note).slice(0, 300) : '' }));
        // Who holds a place: the name now or, with a match key, the name in that match. "gone" is the entry of someone who left without a substitute.
        function holder(log, drawn, key) {
            let name = drawn, gone = null;
            for (const e of log) if (e.id === drawn) {
                if (e.kept.includes(key)) break;
                if (e.in) { name = e.in; gone = null; } else gone = e;
            }
            return { name, gone };
        }

        // The walkover in a match without a result, if someone has left. If both have, the first to leave gave it away, and the other had won it by then.
        // since: when it was known who plays
        function walkoverIn(now, log, since = 0) {
            const left = now.map(x => x.gone ? log.indexOf(x.gone) : Infinity);
            if (left[0] === left[1]) return null;
            const side = left[0] < left[1] ? 0 : 1;
            return walkoverFor(1 - side, Math.max(since, now[side].gone.at));
        }

        // Every round of a bracket. A side is a name, a bye, or null while it is not known yet. "ids" are the places: the names as they were drawn.
        function bracketRounds(pairs, results = {}, knockout = true, log = []) {
            const rounds = [];
            let places = pairs.map(([a, b]) => [{ id: a, at: 0 }, { id: b, at: 0 }]);   // and since when it is known who that is
            for (let r = 1; places.length; r++) {
                const matches = places.map((pair, i) => {
                    const ids = pair.map(x => x.id), since = Math.max(...pair.map(x => x.at));
                    const key = `${r}.${i + 1}`, bye = ids.some(n => n !== null && isBye(n)), known = !bye && ids.every(n => n !== null);
                    const now = ids.map(n => n === null || isBye(n) ? { name: n, gone: null } : holder(log, n, key));
                    const stored = known ? cleanResult(results[key]) : null, given = stored && (!knockout || goesOn(stored) !== null) ? stored : null;
                    const walkover = known && !given ? walkoverIn(now, log, since) : null;
                    const result = given || walkover, side = bye ? (isBye(ids[0] ?? '') ? 1 : 0) : goesOn(result) ?? -1;
                    return { key, round: r, ids, sides: now.map(x => x.name), bye, known, result, walkover: !!walkover, at: result?.at || 0, since: result?.at || since, side, through: side < 0 ? null : ids[side], winner: side < 0 ? null : now[side].name };
                });
                rounds.push(matches);
                places = knockout && matches.length > 1 ? matches.filter((_, i) => i % 2 === 0).map((m, i) => [m, matches[2 * i + 1]].map(x => ({ id: x.through, at: x.since }))) : [];
            }
            return rounds;
        }
        // Changes one result of a bracket (null takes it away). If someone else goes through, the later matches on that path no longer happened.
        function changeBracket(pairs, results, key, result, knockout = true, log = []) {
            const through = all => bracketRounds(pairs, all, knockout, log).flat().find(m => m.key === key)?.through, next = { ...results }, cleared = [];
            if (result) next[key] = result; else delete next[key];
            if (through(results) !== through(next)) {
                let [r, i] = key.split('.').map(Number);
                for (r++, i = Math.ceil(i / 2); r <= Math.log2(pairs.length) + 1; r++, i = Math.ceil(i / 2)) if (next[`${r}.${i}`]) { cleared.push(`${r}.${i}`); delete next[`${r}.${i}`]; }
            }
            return { results: next, cleared };
        }
        // Results that still belong to the same two places after the log changes from one version to another. The others fall away, and with them whatever came after.
        function unaffectedResults(pairs, results, knockout, before, after) {
            const matches = (all, log) => new Map(bracketRounds(pairs, all, knockout, log).flat().filter(m => m.known).map(m => [m.key, m.ids.join('\n')])), entered = matches(results, before);
            for (let kept = results; ;) {
                const now = matches(kept, after), next = Object.fromEntries(Object.entries(kept).filter(([key]) => now.has(key) && now.get(key) === entered.get(key)));
                if (Object.keys(next).length === Object.keys(kept).length) return next;
                kept = next;
            }
        }
        const bracketRoundName = (r, count) => count === 1 ? 'Final' : count === 2 ? 'Semifinals' : count === 4 ? 'Quarterfinals' : `Round of ${count * 2}`;

        const groupMatches = (g, results = {}, log = []) => g.rounds.flatMap((round, r) => round.matches.map((ids, i) => {
            const key = `${g.letter}.${r + 1}.${i + 1}`, now = ids.map(n => holder(log, n, key)), off = now.some(x => x.gone?.void), given = off ? null : cleanResult(results[key]);
const walkover = given || off ? null : walkoverIn(now, log), result = given || walkover;
            // "off": it does not count, because none of the matches of someone who withdrew do
            return { key, round: r + 1, ids, sides: now.map(x => x.name), off, known: !off, result, walkover: !!walkover, at: result?.at || 0, side: goesOn(result) ?? -1, winner: isSide(result?.win) ? now[result.win].name : null };
        }));

        // ---- Ranking a group ----
        // The host puts these in order and ticks the ones that apply. Each one only separates players who are level on everything above it.
        // A win is worth 2 points and a tie 1, for sets and for battles. A walkover or an adjudged win gives the full points of a won set: the battles still needed count as won.
        // With diagonal points, whatever such a win gives without being played is worth 0.7 of that (about cos 45°): the set, and the battles still needed.
        // Points are added up in tenths, so that equal totals are exactly equal. "cut" is what the diagonal takes off.
        const DIAGONAL = 0.7;
        const RANKINGS = {
            setPoints: { name: 'Set points', note: '2 for a set won, 1 for a tie.', value: x => (20 * x.won + 10 * x.tied - (x.setCut || 0)) / 10, short: 'SP', show: String, perSet: true },
            battlePoints: { name: 'Battle points', note: '2 for a battle won, 1 for a tie. After a walkover or an adjudged win, the missing battles count as won.', value: x => (20 * (x.battlesWon + x.battlesGiven) + 10 * x.battlesTied - (x.battleCut || 0)) / 10, short: 'BP', show: String, perSet: true },
            headToHead: { name: 'Head-to-head', note: 'Set points from the matches between players who are still level.' },
            setRatio: { name: 'Set win ratio', note: 'Sets won out of sets played. A tie counts as half.', value: x => x.played ? (x.won + x.tied / 2) / x.played : 0, short: 'Set %', show: n => percent(n) },
            battleRatio: { name: 'Battle win ratio', note: 'Battles won out of battles played. A tie counts as half.', value: x => { const all = x.battlesWon + x.battlesTied + x.battlesLost; return all ? (x.battlesWon + x.battlesTied / 2) / all : 0; }, short: 'Battle %', show: n => percent(n) },
            battleDiff: { name: 'Battle difference', note: 'Battles won minus battles lost.', value: x => x.battlesWon - x.battlesLost, short: 'Diff', show: n => signed(n), perSet: true },
            setDiff: { name: 'Set difference', note: 'Sets won minus sets lost.', value: x => x.won - x.lost, short: 'Set diff', show: n => signed(n), perSet: true }
        };
        const percent = n => `${Math.round(n * 1000) / 10}%`;
        const DEFAULT_RANKING = Object.keys(RANKINGS).map(id => ({ id, on: id !== 'setDiff' }));
        // Group stages that were under way before the rules could be chosen were ranked like this
        const FIRST_RANKING = ['setPoints', 'headToHead', 'battleDiff', 'battlePoints', 'setRatio', 'battleRatio', 'setDiff'].map((id, i) => ({ id, on: i < 3 }));
        // Every rule exactly once, whatever was stored. null: nothing usable.
        function cleanRanking(raw) {
            if (!Array.isArray(raw)) return null;
            const seen = new Set(), list = raw.filter(r => r && Object.hasOwn(RANKINGS, r.id) && !seen.has(r.id) && seen.add(r.id)).map(r => ({ id: r.id, on: r.on === true }));
            return list.length ? [...list, ...DEFAULT_RANKING.filter(r => !seen.has(r.id)).map(r => ({ id: r.id, on: false }))] : null;
        }
        const activeRules = ranking => ranking.filter(r => r.on).map(r => r.id);
        const rankingText = (ranking, diagonal) => { const names = activeRules(ranking).map(id => RANKINGS[id].name.toLowerCase()); return (names.length ? `Ranked by ${names.join(', then ')}.` : 'Ranked by the host.') + (diagonal ? ` Walkovers and adjudged wins are worth ${DIAGONAL} of the points.` : ''); };
        // The columns next to won and lost. Head-to-head can be read in the table.
        const rankingColumns = ranking => activeRules(ranking).filter(id => RANKINGS[id].show);

        // Goes down the list of rules. Whenever one separates some players, those still level are compared again from the top among themselves.
        function standings(g, results = {}, order = [], ranking = DEFAULT_RANKING, log = [], bestOf = 3, diagonal = false, playAll = 0) {
            const matches = groupMatches(g, results, log), rules = activeRules(ranking);
            const rows = new Map(g.players.map(id => [id, { id, ...holder(log, id), played: 0, won: 0, tied: 0, lost: 0, battlesWon: 0, battlesTied: 0, battlesLost: 0, battlesGiven: 0, setCut: 0, battleCut: 0, from: new Map() }]));
            for (const { ids, result } of matches) if (result) ids.forEach((id, side) => {
                const x = rows.get(id), [own, other] = side ? [result.b ?? 0, result.a ?? 0] : [result.a ?? 0, result.b ?? 0], won = result.win === side, tied = result.win === null;
                x.played++; x[won ? 'won' : tied ? 'tied' : 'lost']++;
                x.battlesWon += own; x.battlesTied += result.t; x.battlesLost += other;
                const awarded = won && (result.how === 'W' || result.how === 'A'), given = awarded ? missingBattles(own, own + other + result.t, bestOf, playAll) : 0, cut = awarded && diagonal ? Math.round(20 * (1 - DIAGONAL)) : 0;
                x.battlesGiven += given; x.setCut += cut; x.battleCut += given * cut;
                x.from.set(ids[1 - side], (won ? 20 : tied ? 10 : 0) - cut);
            });
            const separate = list => {
                if (list.length < 2) return list.length ? [list] : [];
                for (const rule of rules) {
                    const sets = new Map();
                    list.forEach(x => { const v = rule === 'headToHead' ? list.reduce((n, y) => n + (x.from.get(y.id) || 0), 0) : RANKINGS[rule].value(x); sets.set(v, [...(sets.get(v) || []), x]); });
                    if (sets.size > 1) return [...sets].sort((a, b) => b[0] - a[0]).flatMap(s => separate(s[1]));
                }
                return [list];
            };
            const table = [], all = [...rows.values()];
            // Someone who left without a substitute cannot go through, so they come after everyone who is still there
            for (const set of [...separate(all.filter(x => !x.gone)), ...separate(all.filter(x => x.gone))]) {
                const gone = !!set[0].gone, decided = set.length > 1 && !gone && set.every(x => order.includes(x.id));
                if (decided) set.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
                const pos = table.length + 1;
                set.forEach((x, i) => table.push({ ...x, pos: decided ? pos + i : pos, level: set.length > 1 && !decided && !gone, decided, set: pos }));
            }
            const counted = matches.filter(m => !m.off);
            return { table, matches, played: counted.filter(m => m.result).length, total: counted.length, complete: counted.every(m => m.result) };
        }

        // Where everything stands: the open draw with its saved results
        function playState() {
            const entry = lastDraw && lastSavedDraw();
            if (!lastDraw) return null;
            const results = entry?.results || {}, order = entry?.order || {}, bestOf = entry?.bestOf || 3, playAll = lastDraw.drawn && entry?.playAll || 0, log = entry?.log || [], deadlines = entry?.deadlines || {};
            const diagonal = entry?.diagonal ?? (!Object.keys(results).length && usualDiagonal());
            const ranking = entry?.ranking || (Object.keys(results).length ? FIRST_RANKING : usualRanking());
            if (lastDraw.drawn) {
                const groups = lastDraw.drawn.map(g => ({ g, ...standings(g, results, order[g.letter], ranking, log, bestOf, diagonal, playAll) })), total = groups.reduce((n, x) => n + x.total, 0), played = groups.reduce((n, x) => n + x.played, 0);
                const top = groups.length === 1 && groups[0].complete && !groups[0].table[0].level && !groups[0].table[0].gone ? groups[0].table[0].name : null;
                return { entry, results, order, bestOf, playAll, log, ranking, diagonal, deadlines, groups, matches: groups.flatMap(x => x.matches), prefixes: completionPrefixes(groups.flatMap(x => x.matches), deadlines), total, played, complete: played === total, winner: top,
                    holders: groups.flatMap(x => x.table), empty: groups.flatMap(x => x.table).filter(x => x.gone).map(x => x.name), leavers: groups.flatMap(x => x.table).filter(x => !x.gone).map(x => x.name) };
            }
            const knockout = lastDraw.pad !== false, rounds = bracketRounds(lastDraw.pairs, results, knockout, log), all = rounds.flat(), matches = all.filter(m => !m.bye), played = matches.filter(m => m.result).length;
            const winner = knockout ? rounds[rounds.length - 1][0].winner : null, holders = lastDraw.pairs.flatMap(p => p.slice(0, 2)).filter(n => !isBye(n)).map(id => ({ id, ...holder(log, id) }));
            const loser = m => m.ids[1 - m.side], out = new Set(all.filter(m => m.result && m.side >= 0).map(loser));   // whoever lost has no more matches to drop out of
            // An empty place can still be filled, unless that would undo results that were entered since
            const fillable = id => { const kept = matches.filter(m => m.ids.includes(id) && m.result && !m.walkover).map(m => m.key); return Object.keys(unaffectedResults(lastDraw.pairs, results, knockout, log, [...log, { id, in: '?', kept }])).length === Object.keys(results).length; };
            const done = new Set(knockout ? [] : matches.filter(m => m.result).flatMap(m => m.ids));
            return { entry, results, order, bestOf, playAll, log, ranking, deadlines, rounds, knockout, matches, all, prefixes: completionPrefixes(all, deadlines), total: matches.length, played, complete: played === matches.length, winner,
                holders, empty: winner ? [] : holders.filter(x => x.gone && fillable(x.id)).map(x => x.name), leavers: winner ? [] : holders.filter(x => !x.gone && !out.has(x.id) && !done.has(x.id)).map(x => x.name) };
        }

        const signed = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
        const incomplete = m => !!m.result?.how;   // not played to the end, whatever the reason

        // One player's part of a score: the battles won with the symbol, such as "*W1". A symbol on its own means no battles, and U that nobody knows.
        // There is one "*" in the score of every match that was not completed, so they can be counted. A dead match has its "*" with the player written first.
        function scorePart(result, side, first = side === 0) {
            const n = side ? result.b : result.a, mark = result.how === 'D' ? (first ? '*D' : 'D') : result.how && result.win === side ? HOW[result.how].mark : '';
            return mark && n === 0 ? mark : `${mark}${n ?? 'U'}`;
        }
        // The score from the side of one player, with tied battles in the middle: "3–1–2"
        const scoreFor = (result, side, line = '–') => [scorePart(result, side, true), ...(result.t ? [result.t] : []), scorePart(result, 1 - side, false)].join(line);

        // Bold: won. Italic: tied. Underlined: goes through although the score alone does not say so, or came in as a substitute. Struck through: out.
        function sideMarkup(m, side, knockout) {
            const r = m.result, tied = !!r && r.win === null;
            return { b: !!r && r.win === side, i: tied, u: tied && r.go === side || m.sides[side] !== m.ids[side],
                s: knockout ? !!r && m.side >= 0 && m.side !== side : !!m.walkover && r.win !== side };
        }

        // "[0.1] ": the first match (0) of its round to finish, after the deadline (1). A match whose time is not known has none.
        function completionPrefixes(matches, deadlines = {}) {
            const rounds = new Map(), out = new Map();
            matches.filter(m => m.at).forEach(m => rounds.set(m.round, [...(rounds.get(m.round) || []), m]));
            for (const [round, list] of rounds) list.sort((a, b) => a.at - b.at).forEach((m, i) => out.set(m.key, `[${i}.${deadlines[round] && m.at > deadlines[round] ? 1 : 0}]`));
            return out;
        }

        function resultText(m) {
            const r = m.result, [a, b] = m.sides;
            if (m.off) return `${a} vs ${b}, does not count`;
            if (!r) return `${a} vs ${b}, no result yet`;
            const lost = m.sides[1 - r.win], how = r.how ? `, ${HOW[r.how].name.toLowerCase()}` : '';
            if (m.walkover) return `${m.winner} goes on without playing, because ${lost} withdrew`;
            if (r.win === null) return `${a} and ${b} tied ${scoreFor(r, 0)}${how}${r.go === null ? '' : `, ${m.sides[r.go]} goes through`}`;
            return `${m.sides[r.win]} beat ${lost}${r.a === null && r.b === null ? ', battles not known' : ` ${scoreFor(r, r.win)}`}${how}`;
        }

        // ---- From groups to a bracket ----
        // The best of each group, in tiers: all winners, then all runners-up, and so on. Inside a tier players from different groups are compared by the same rules,
        // without head-to-head and per set played, because groups can differ in size. Then the group letter.
        function qualifiers(groups, count, ranking = DEFAULT_RANKING) {
            const rules = activeRules(ranking).filter(id => id !== 'headToHead');
            // Rounded, so that 3 x 1.4 points in 3 sets is level with 1.4 in 1
            const value = (x, id) => Math.round(RANKINGS[id].value(x) / (RANKINGS[id].perSet ? x.played || 1 : 1) * 1e9);
            return Array.from({ length: count }, (_, t) => groups.map(({ g, table }) => ({ ...table[t], letter: g.letter, place: t + 1 }))
                .sort((a, b) => rules.reduce((d, id) => d || value(b, id) - value(a, id), 0) || (a.letter < b.letter ? -1 : 1)));
        }
        // Fixed places: the tiers in order, then players of one tier swap places until those from the same group meet as late as possible
        function fixedSeeds(tiers) {
            const seeds = tiers.flat(), size = 2 ** Math.max(1, Math.ceil(Math.log2(seeds.length))), slots = generateBracketOrder(size), at = [];
            slots.forEach((seed, i) => { at[seed - 1] = i; });
            const meet = (a, b) => 32 - Math.clz32(at[a] ^ at[b]);   // the round in which two seeds can meet
            const cost = list => { let sum = 0; for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (list[a].letter === list[b].letter) sum += 64 ** -meet(a, b); return sum; };
            let best = cost(seeds);
            for (let better = true; better;) {
                better = false;
                let swap = null;
                for (let t = 1, from = tiers[0].length; t < tiers.length; from += tiers[t++].length)
                    for (let a = from; a < from + tiers[t].length; a++) for (let b = a + 1; b < from + tiers[t].length; b++) {
                        [seeds[a], seeds[b]] = [seeds[b], seeds[a]];
                        const c = cost(seeds);
                        [seeds[a], seeds[b]] = [seeds[b], seeds[a]];
                        if (c < best * (1 - 1e-9)) { best = c; swap = [a, b]; }
                    }
                if (swap) { const [a, b] = swap; [seeds[a], seeds[b]] = [seeds[b], seeds[a]]; better = true; }
            }
            return seeds;
        }
