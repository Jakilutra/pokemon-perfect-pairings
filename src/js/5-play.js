
        // ============================================================
        // RESULTS: who won each match, brackets that fill in, and group standings. Kept apart from the draw, so nothing here can change it.
        // ============================================================
        // A result is [who won: 0 or 1, score of the first player, score of the second], or only [who won]. "First" is the name the draw lists first.
        // Its key is the round and match in a bracket ("2.1"), with the group in front in a round robin ("A.2.1").
        const BEST_OF = [1, 3, 5, 7], MAX_SCORE = 99;
        function cleanResults(raw) {
            const out = {};
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [key, r] of Object.entries(raw).slice(0, 1e5)) {
                if (!/^(?:[A-P]\.)?[1-9]\d?\.[1-9]\d{0,5}$/.test(key) || !Array.isArray(r) || (r[0] !== 0 && r[0] !== 1)) continue;
                const scored = [r[1], r[2]].every(n => Number.isInteger(n) && n >= 0 && n <= MAX_SCORE) && (r[1] > r[2] ? 0 : 1) === r[0] && r[1] !== r[2];
                if (scored) out[key] = [r[0], r[1], r[2]]; else if (r.length === 1) out[key] = [r[0]];
            }
            return out;
        }
        // The order that the host chose for players who are level on everything, per group
        function cleanOrder(raw) {
            const out = {};
            if (raw && typeof raw === 'object') for (const [letter, names] of Object.entries(raw))
                if (/^[A-P]$/.test(letter) && Array.isArray(names) && names.length <= MAX_GROUP_SIZE && names.every(n => typeof n === 'string')) out[letter] = [...names];
            return out;
        }

        // ---- The withdrawal log ----
        // One entry: {at: Unix time, id: the place, out: who left, in: who came in for them or "", kept: the matches already played in that place, void: true if its matches no longer count,
        // late: true if the place was empty until then}.
        // A place is known by the player who was drawn there. The log says who is in it now, so an entry never touches the draw itself.
        const cleanLog = raw => (Array.isArray(raw) ? raw : []).slice(0, 1000).filter(e => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.out === 'string' && cleanLabel(e.out) && Number.isSafeInteger(e.at) && e.at > 0 && e.at < 8e12)
            .map(e => ({ ...e, in: typeof e.in === 'string' ? cleanLabel(e.in).slice(0, 200) : '' })).map(e => ({ at: e.at, id: e.id, out: cleanLabel(e.out).slice(0, 200), in: e.in,
                kept: (Array.isArray(e.kept) ? e.kept : []).slice(0, 1000).filter(k => typeof k === 'string' && k.length < 12), void: e.void === true && !e.in, late: e.late === true && !!e.in }));
        // Who holds a place: the name now or, with a match key, the name in that match. "gone" is the entry of someone who left without a substitute.
        function holder(log, drawn, key) {
            let name = drawn, gone = null;
            for (const e of log) if (e.id === drawn) {
                if (e.kept.includes(key)) break;
                if (e.in) { name = e.in; gone = null; } else gone = e;
            }
            return { name, gone };
        }

        // Every round of a bracket. A side is a name, a bye, or null while it is not known yet. "ids" are the places: the names as they were drawn.
        function bracketRounds(pairs, results = {}, knockout = true, log = []) {
            const rounds = [];
            let places = pairs.map(([a, b]) => [a, b]);
            for (let r = 1; places.length; r++) {
                const matches = places.map((ids, i) => {
                    const key = `${r}.${i + 1}`, bye = ids.some(n => n !== null && isBye(n)), known = !bye && ids.every(n => n !== null);
                    const now = ids.map(n => n === null || isBye(n) ? { name: n, gone: null } : holder(log, n, key));
                    const given = known && results[key] ? results[key] : null, gone = known && !given ? now.map(x => !!x.gone) : [false, false];
                    // Without a result, whoever is still there goes through. If both left, the first place goes on and loses its next match the same way.
                    const walkover = gone[0] !== gone[1] ? [gone[0] ? 1 : 0] : null, empty = gone[0] && gone[1];
                    const result = given || walkover, side = bye ? (isBye(ids[0] ?? '') ? 1 : 0) : result ? result[0] : empty ? 0 : -1;
                    return { key, round: r, ids, sides: now.map(x => x.name), bye, known, result, walkover: !!walkover, empty, through: side < 0 ? null : ids[side], winner: side < 0 || empty ? null : now[side].name };
                });
                rounds.push(matches);
                places = knockout && matches.length > 1 ? matches.filter((_, i) => i % 2 === 0).map((m, i) => [m.through, matches[2 * i + 1].through]) : [];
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
        // Results of matches that are no longer reached, after an entry is taken out of the log
        function reachedResults(pairs, results, knockout, log) {
            const known = new Set(bracketRounds(pairs, results, knockout, log).flat().filter(m => m.known).map(m => m.key));
            return Object.fromEntries(Object.entries(results).filter(([key]) => known.has(key)));
        }
        const bracketRoundName = (r, count) => count === 1 ? 'Final' : count === 2 ? 'Semifinals' : count === 4 ? 'Quarterfinals' : `Round of ${count * 2}`;

        const groupMatches = (g, results = {}, log = []) => g.rounds.flatMap((round, r) => round.matches.map((ids, i) => {
            const key = `${g.letter}.${r + 1}.${i + 1}`, now = ids.map(n => holder(log, n, key)), off = now.some(x => x.gone?.void), given = off ? null : results[key] || null;
            const gone = given || off ? [false, false] : now.map(x => !!x.gone), walkover = gone[0] !== gone[1] ? [gone[0] ? 1 : 0] : null, result = given || walkover;
            // "off": it does not count, because of a withdrawal or because neither player is left
            return { key, round: r + 1, ids, sides: now.map(x => x.name), off: off || gone[0] && gone[1], known: !off, result, walkover: !!walkover, winner: result ? now[result[0]].name : null };
        }));

        // ---- Ranking a group ----
        // The host puts these in order and ticks the ones that apply. Each one only separates players who are level on everything above it.
        const RANKINGS = {
            setPoints: { name: 'Set points', note: 'One for every set won.', value: x => x.won },
            headToHead: { name: 'Head-to-head', note: 'Sets won against the players you are still level with.' },
            battleDiff: { name: 'Battle difference', note: 'Battles won minus battles lost.', value: x => x.battlesWon - x.battlesLost, short: 'Diff', show: n => signed(n), perSet: true },
            battlePoints: { name: 'Battle points', note: 'One for every battle won.', value: x => x.battlesWon, short: 'BP', show: String, perSet: true },
            setRatio: { name: 'Set win ratio', note: 'Sets won out of sets played.', value: x => x.played ? x.won / x.played : 0, short: 'Set %', show: n => percent(n) },
            battleRatio: { name: 'Battle win ratio', note: 'Battles won out of battles played.', value: x => x.battlesWon + x.battlesLost ? x.battlesWon / (x.battlesWon + x.battlesLost) : 0, short: 'Battle %', show: n => percent(n) },
            setDiff: { name: 'Set difference', note: 'Sets won minus sets lost.', value: x => x.won - x.lost, short: 'Set diff', show: n => signed(n), perSet: true }
        };
        const percent = n => `${Math.round(n * 1000) / 10}%`;
        const DEFAULT_RANKING = Object.keys(RANKINGS).map((id, i) => ({ id, on: i < 3 }));
        // Every rule exactly once, whatever was stored. null: nothing usable.
        function cleanRanking(raw) {
            if (!Array.isArray(raw)) return null;
            const seen = new Set(), list = raw.filter(r => r && Object.hasOwn(RANKINGS, r.id) && !seen.has(r.id) && seen.add(r.id)).map(r => ({ id: r.id, on: r.on === true }));
            return list.length ? [...list, ...DEFAULT_RANKING.filter(r => !seen.has(r.id)).map(r => ({ id: r.id, on: false }))] : null;
        }
        const activeRules = ranking => ranking.filter(r => r.on).map(r => r.id);
        const rankingText = ranking => { const names = activeRules(ranking).map(id => RANKINGS[id].name.toLowerCase()); return names.length ? `Ranked by ${names.join(', then ')}.` : 'Ranked by the host.'; };
        // The columns next to won and lost. Set points are the wins, and head-to-head can be read in the table.
        const rankingColumns = ranking => activeRules(ranking).filter(id => RANKINGS[id].show);

        // Goes down the list of rules. Whenever one separates some players, those still level are compared again from the top among themselves.
        function standings(g, results = {}, order = [], ranking = DEFAULT_RANKING, log = []) {
            const matches = groupMatches(g, results, log), rules = activeRules(ranking);
            const rows = new Map(g.players.map(id => [id, { id, ...holder(log, id), played: 0, won: 0, lost: 0, battlesWon: 0, battlesLost: 0, beat: new Set() }]));
            for (const { ids, result } of matches) if (result) {
                const [w, l] = [rows.get(ids[result[0]]), rows.get(ids[1 - result[0]])], [up, down] = result.length > 1 ? [result[1 + result[0]], result[2 - result[0]]] : [0, 0];
                w.played++; l.played++; w.won++; l.lost++; w.beat.add(l.id);
                w.battlesWon += up; w.battlesLost += down; l.battlesWon += down; l.battlesLost += up;
            }
            const separate = list => {
                if (list.length < 2) return list.length ? [list] : [];
                for (const rule of rules) {
                    const sets = new Map();
                    list.forEach(x => { const v = rule === 'headToHead' ? list.filter(y => x.beat.has(y.id)).length : RANKINGS[rule].value(x); sets.set(v, [...(sets.get(v) || []), x]); });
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
            const results = entry?.results || {}, order = entry?.order || {}, bestOf = entry?.bestOf || 3, log = entry?.log || [];
            const ranking = entry?.ranking || (Object.keys(results).length ? DEFAULT_RANKING : usualRanking());
            if (lastDraw.drawn) {
                const groups = lastDraw.drawn.map(g => ({ g, ...standings(g, results, order[g.letter], ranking, log) })), total = groups.reduce((n, x) => n + x.total, 0), played = groups.reduce((n, x) => n + x.played, 0);
                const top = groups.length === 1 && groups[0].complete && !groups[0].table[0].level && !groups[0].table[0].gone ? groups[0].table[0].name : null;
                return { entry, results, order, bestOf, log, ranking, groups, matches: groups.flatMap(x => x.matches), total, played, complete: played === total, winner: top,
                    holders: groups.flatMap(x => x.table), empty: groups.flatMap(x => x.table).filter(x => x.gone).map(x => x.name), leavers: groups.flatMap(x => x.table).filter(x => !x.gone).map(x => x.name) };
            }
            const knockout = lastDraw.pad !== false, rounds = bracketRounds(lastDraw.pairs, results, knockout, log), all = rounds.flat(), matches = all.filter(m => !m.bye && !m.empty), played = matches.filter(m => m.result).length;
            const winner = knockout ? rounds[rounds.length - 1][0].winner : null, holders = lastDraw.pairs.flatMap(p => p.slice(0, 2)).filter(n => !isBye(n)).map(id => ({ id, ...holder(log, id) }));
            const out = new Set(all.filter(m => m.result).map(m => m.ids[1 - m.result[0]]));   // whoever lost has no more matches to drop out of
            // An empty place can still be filled, unless the player who went on without playing has already played on
            const wentOn = id => all.some(m => m.walkover && m.ids[1 - m.result[0]] === id && all.some(x => x.round > m.round && x.result && !x.walkover && x.ids.includes(m.through)));
            const done = new Set(knockout ? [] : matches.filter(m => m.result).flatMap(m => m.ids));
            return { entry, results, order, bestOf, log, ranking, rounds, knockout, matches, total: matches.length, played, complete: played === matches.length, winner,
                holders, empty: winner ? [] : holders.filter(x => x.gone && !wentOn(x.id)).map(x => x.name), leavers: winner ? [] : holders.filter(x => !x.gone && !out.has(x.id) && !done.has(x.id)).map(x => x.name) };
        }

        // "2–1", from the side of the first or second player. Without a score: "W" or "L".
        const scoreFor = (result, side) => result.length > 1 ? `${result[1 + side]}–${result[2 - side]}` : result[0] === side ? 'W' : 'L';
        const signed = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
        const resultText = m => m.walkover ? `${m.winner} goes on without playing, because ${m.sides[1 - m.result[0]]} withdrew` : m.off ? `${m.sides[0]} vs ${m.sides[1]}, does not count` : m.result ? `${m.winner} beat ${m.sides[1 - m.result[0]]}${m.result.length > 1 ? ' ' + scoreFor(m.result, m.result[0]) : ''}` : `${m.sides[0]} vs ${m.sides[1]}, no result yet`;

        // ---- From groups to a bracket ----
        // The best of each group, in tiers: all winners, then all runners-up, and so on. Inside a tier players from different groups are compared by the same rules,
        // without head-to-head and per set played, because groups can differ in size. Then the group letter.
        function qualifiers(groups, count, ranking = DEFAULT_RANKING) {
            const rules = activeRules(ranking).filter(id => id !== 'headToHead').map(id => id === 'setPoints' || id === 'setDiff' ? 'setRatio' : id);
            const value = (x, id) => RANKINGS[id].value(x) / (RANKINGS[id].perSet ? x.played || 1 : 1);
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
