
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

        // Every round of a bracket. A side is a name, a bye, or null while it is not known yet.
        function bracketRounds(pairs, results = {}, knockout = true) {
            const rounds = [];
            let sides = pairs.map(([a, b]) => [a, b]);
            for (let r = 1; sides.length; r++) {
                const matches = sides.map((pair, i) => {
                    const key = `${r}.${i + 1}`, bye = pair.some(n => n !== null && isBye(n)), known = !bye && pair.every(n => n !== null);
                    const result = known && results[key] ? results[key] : null;
                    return { key, round: r, sides: pair, bye, known, result, winner: bye ? pair.find(n => !isBye(n)) ?? null : result ? pair[result[0]] : null };
                });
                rounds.push(matches);
                sides = knockout && matches.length > 1 ? matches.filter((_, i) => i % 2 === 0).map((m, i) => [m.winner, matches[2 * i + 1].winner]) : [];
            }
            return rounds;
        }
        // Changes one result of a bracket (null takes it away). If someone else goes through, the later matches on that path no longer happened.
        function changeBracket(pairs, results, key, result, knockout = true) {
            const winner = all => bracketRounds(pairs, all, knockout).flat().find(m => m.key === key)?.winner, next = { ...results }, cleared = [];
            if (result) next[key] = result; else delete next[key];
            if (winner(results) !== winner(next)) {
                let [r, i] = key.split('.').map(Number);
                for (r++, i = Math.ceil(i / 2); r <= Math.log2(pairs.length) + 1; r++, i = Math.ceil(i / 2)) if (next[`${r}.${i}`]) { cleared.push(`${r}.${i}`); delete next[`${r}.${i}`]; }
            }
            return { results: next, cleared };
        }
        const bracketRoundName = (r, count) => count === 1 ? 'Final' : count === 2 ? 'Semifinals' : count === 4 ? 'Quarterfinals' : `Round of ${count * 2}`;

        const groupMatches = (g, results = {}) => g.rounds.flatMap((round, r) => round.matches.map((sides, i) => {
            const key = `${g.letter}.${r + 1}.${i + 1}`, result = results[key] || null;
            return { key, round: r + 1, sides, known: true, result, winner: result ? sides[result[0]] : null };
        }));

        // Wins first. Then, between players with the same wins: wins in the matches among them, then game difference in all matches.
        // Whenever that separates some of them, the ones still level are compared again among themselves.
        function standings(g, results = {}, order = []) {
            const matches = groupMatches(g, results), rows = new Map(g.players.map(name => [name, { name, played: 0, won: 0, lost: 0, diff: 0, beat: new Set() }]));
            for (const { sides, result } of matches) if (result) {
                const [w, l] = [rows.get(sides[result[0]]), rows.get(sides[1 - result[0]])], by = result.length > 1 ? Math.abs(result[1] - result[2]) : 0;
                w.played++; l.played++; w.won++; l.lost++; w.diff += by; l.diff -= by; w.beat.add(l.name);
            }
            const split = (list, value) => {
                const sets = new Map();
                list.forEach(x => { const v = value(x); sets.set(v, [...(sets.get(v) || []), x]); });
                return [...sets].sort((a, b) => b[0] - a[0]).map(s => s[1]);
            };
            const separate = list => {
                if (list.length < 2) return [list];
                for (const value of [x => list.filter(y => x.beat.has(y.name)).length, x => x.diff]) { const sets = split(list, value); if (sets.length > 1) return sets.flatMap(separate); }
                return [list];
            };
            const table = [];
            for (const set of split([...rows.values()], x => x.won).flatMap(separate)) {
                const decided = set.length > 1 && set.every(x => order.includes(x.name));
                if (decided) set.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
                const pos = table.length + 1;
                set.forEach((x, i) => table.push({ ...x, pos: decided ? pos + i : pos, level: set.length > 1 && !decided, decided, set: pos }));
            }
            return { table, matches, played: matches.filter(m => m.result).length, total: matches.length, complete: matches.every(m => m.result) };
        }

        // Where everything stands: the open draw with its saved results
        function playState() {
            const entry = lastDraw && lastSavedDraw();
            if (!lastDraw) return null;
            const results = entry?.results || {}, order = entry?.order || {}, bestOf = entry?.bestOf || 3;
            if (lastDraw.drawn) {
                const groups = lastDraw.drawn.map(g => ({ g, ...standings(g, results, order[g.letter]) })), total = groups.reduce((n, x) => n + x.total, 0), played = groups.reduce((n, x) => n + x.played, 0);
                const top = groups.length === 1 && groups[0].complete && !groups[0].table[0].level ? groups[0].table[0].name : null;
                return { entry, results, order, bestOf, groups, matches: lastDraw.drawn.flatMap(g => groupMatches(g, results)), total, played, complete: played === total, winner: top };
            }
            const knockout = lastDraw.pad !== false, rounds = bracketRounds(lastDraw.pairs, results, knockout), matches = rounds.flat().filter(m => !m.bye), played = matches.filter(m => m.result).length;
            return { entry, results, order, bestOf, rounds, knockout, matches, total: matches.length, played, complete: played === matches.length, winner: knockout ? rounds[rounds.length - 1][0].winner : null };
        }

        // "2–1", from the side of the first or second player. Without a score: "W" or "L".
        const scoreFor = (result, side) => result.length > 1 ? `${result[1 + side]}–${result[2 - side]}` : result[0] === side ? 'W' : 'L';
        const signed = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
        const resultText = m => m.result ? `${m.winner} beat ${m.sides[1 - m.result[0]]}${m.result.length > 1 ? ' ' + scoreFor(m.result, m.result[0]) : ''}` : `${m.sides[0]} vs ${m.sides[1]}, no result yet`;

        // ---- From groups to a bracket ----
        // The best of each group, in tiers: all winners, then all runners-up, and so on. Inside a tier the best record comes first
        // (share of matches won, then game difference per match), then the group letter.
        function qualifiers(groups, count) {
            return Array.from({ length: count }, (_, t) => groups.map(({ g, table }) => ({ ...table[t], letter: g.letter, place: t + 1 }))
                .sort((a, b) => (b.won / (b.played || 1)) - (a.won / (a.played || 1)) || (b.diff / (b.played || 1)) - (a.diff / (a.played || 1)) || (a.letter < b.letter ? -1 : 1)));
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
