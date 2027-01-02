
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
        const BEST_OF = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21], MAX_SCORE = 99;
        const HOW = { A: { mark: '*A', name: 'Adjudged by the host' }, F: { mark: '*F', name: 'Coin flip' }, F2: { mark: '*F²', name: 'Weighted coin flip, 75% to 25%' }, W: { mark: '*W', name: 'Walkover: the opponent withdrew' }, D: { mark: '*D', name: 'Dead: a tie, nothing had to be decided' } };
        const battlesToWin = bestOf => (bestOf + 1) / 2, firstTo = bestOf => `First-to-${battlesToWin(bestOf)}-win${bestOf > 1 ? 's' : ''} (~best of ${bestOf})`;
        // In a group a set can also be a fixed number of battles that are all played, so with an even number it can be a tie. 0: first to x wins.
        const PLAY_ALL = [2, 3, 4, 5, 6, 7, 8, 9, 10], setLength = ({ bestOf, playAll }) => playAll ? `All ${playAll} battles played` : firstTo(bestOf);
        // The battles that count as won for whoever is given the set: those still needed, or all that are left
        const missingBattles = (own, played, bestOf, playAll) => Math.max(0, playAll ? playAll - played : battlesToWin(bestOf) - own);
        // Whether a score can happen in a set of that length. Only for sets that their battles decided; the host settled the others.
        function scoreFits(r, bestOf, playAll) {
            if (!r || r.how || r.a === null || r.b === null) return true;
            const need = battlesToWin(bestOf), high = Math.max(r.a, r.b), low = Math.min(r.a, r.b);
            return playAll ? r.a + r.b + r.t === playAll : low < need && (r.win === null || high === need);
        }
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
                const r = /^(?:(?:[1-9]|1[0-2])?[A-P]\.)?(?:[1-9]\d?|10[123])\.[1-9]\d{0,5}$/.test(key) && cleanResult(value);
                if (r) out[key] = r;
            }
            return out;
        }
        // The deadline of each round, by its number: by when its matches are to be played, or by when the players are to have contacted each other
        const cleanDeadlines = raw => Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).filter(([r, at]) => /^(?:[1-9]\d?|10[123])$/.test(r) && unixTime(at)));
        // What the players of a match have arranged: {who: the two of them, as it no longer applies once somebody else plays it, at: when they will play, 0 if they have only been in touch}
        const cleanArranged = a => a && typeof a === 'object' && typeof a.who === 'string' && a.who.length < 500 && a.who.includes('\n') ? { who: a.who, at: unixTime(a.at) } : null;
        const cleanAllArranged = raw => Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).slice(0, 1e5).filter(([key]) => /^(?:(?:[1-9]|1[0-2])?[A-P]\.)?(?:[1-9]\d?|10[123])\.[1-9]\d{0,5}$/.test(key)).map(([key, a]) => [key, cleanArranged(a)]).filter(([, a]) => a));
        // Links to the replays of a match: {who: the two places, as the links no longer belong to it once others meet there, links: in the order of the battles}
        const MAX_REPLAYS = 50, replayLinks = text => [...new Set(String(text).split(/\s+/).filter(l => /^https?:\/\/[^\s<>()\[\]"']{3,500}$/i.test(l)))].slice(0, MAX_REPLAYS);
        const cleanReplays = raw => Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).slice(0, 1e5).filter(([key, r]) => /^(?:(?:[1-9]|1[0-2])?[A-P]\.)?(?:[1-9]\d?|10[123])\.[1-9]\d{0,5}$/.test(key) && r && typeof r.who === 'string' && r.who.length < 5000 && Array.isArray(r.links)).map(([key, r]) => [key, { who: r.who, links: replayLinks(r.links.filter(l => typeof l === 'string').join('\n')) }]).filter(([, r]) => r.links.length));
        const replaysOf = (entry, m) => { const r = entry?.replays?.[m.key]; return r && r.who === m.ids.join('\n') ? r.links : []; };
        const arrangedFor = (a, sides) => a && a.who === sides.join('\n') ? a : null;
        const walkoverFor = (side, at) => ({ win: side, go: null, a: 0, b: 0, t: 0, how: 'W', at, note: '' });
        const goesOn = r => r ? r.win ?? r.go : null;   // the side that goes through
        // The order that the host chose for players who are level on everything, per group
        function cleanOrder(raw) {
            const out = {};
            if (raw && typeof raw === 'object') for (const [letter, names] of Object.entries(raw))
                if (/^[A-PX]$/.test(letter) && Array.isArray(names) && names.length <= 5000 && names.every(n => typeof n === 'string')) out[letter] = [...names];
            return out;
        }

        // ---- The withdrawal log ----
        // One entry: {at: Unix time, id: the place, out: who left, in: who came in for them or "", kept: the matches already played in that place, void: true if its matches no longer count,
        // late: true if the place was empty until then, note: why, more: true if it belongs to the entry before it, as when a whole team is replaced}.
        // A place is known by the player who was drawn there. The log says who is in it now, so an entry never touches the draw itself.
        const cleanLog = raw => (Array.isArray(raw) ? raw : []).slice(0, 1000).filter(e => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.out === 'string' && cleanLabel(e.out) && Number.isSafeInteger(e.at) && e.at > 0 && e.at < 8e12)
            .map(e => ({ ...e, in: typeof e.in === 'string' ? cleanLabel(e.in).slice(0, 1000) : '' })).map(e => ({ at: e.at, id: e.id, out: cleanLabel(e.out).slice(0, 1000), in: e.in,
                kept: (Array.isArray(e.kept) ? e.kept : []).slice(0, 1000).filter(k => typeof k === 'string' && k.length < 12), void: e.void === true && !e.in, late: e.late === true && !!e.in, note: typeof e.note === 'string' ? cleanLabel(e.note).slice(0, 300) : '', ...(e.more === true ? { more: true } : {}) }));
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

        // ---- The matches of a bracket ----
        // What kind of bracket a draw is: false (one round only) or true (single elimination).
        // 'third' if the losers of the semifinals play for third place. For double elimination:
        // 'reset' if the player from the losers bracket has to win two sets in the grand final, 'double' if there is only one. Or 'bo3', see bo3Rounds, or 'teams', see teamRounds.
        // 'gauntlet', or 'three' if the last three players play a round robin, see 2-finals.js.
        // A Bo3 bracket with a three-way final is 'bo3-three'. For teams also 'teams-double', 'teams-reset', 'teams-bo3', 'teams-gauntlet', 'teams-three' and 'teams-left 8'.
        // With a match for third place it is 'bo3-third', 'teams-third' or 'three-third'. In a three-way final that is the match between the two who did not win it.
        const bracketKind = draw => isBo3(draw) ? `${isTeamBo3(draw) ? 'teams-' : ''}bo3${isThree(draw) ? '-three' : ''}${draw.third ? '-third' : ''}` : isTeamDouble(draw) ? draw.reset === false ? 'teams-double' : 'teams-reset' : isTeams(draw) ? isThree(draw) ? draw.third ? 'teams-three-third' : 'teams-three' : isLeft(draw) ? `teams-left ${leftOf(draw.left)}` : draw.third ? 'teams-third' : 'teams' : isDouble(draw) ? draw.reset === false ? 'double' : 'reset' : isTeamGauntlet(draw) ? 'teams-gauntlet' : isGauntlet(draw) ? 'gauntlet' : isThree(draw) ? draw.third ? 'three-third' : 'three' : isLeft(draw) ? `left ${leftOf(draw.left)}` : draw.pad !== false && (draw.third ? 'third' : true);
        const THIRD_PLACE = 'Third-place match';
        const hasThird = kind => /third$/.test(kind), isBo3Kind = kind => /^bo3/.test(kind), isTeamKind = kind => /^teams/.test(kind), isThreeKind = kind => /^(teams-)?(bo3-)?three/.test(kind);
        const canHaveThird = draw => !isRanked(draw) && hasThird(bracketKind({ ...draw, third: true }));
        const isLeftKind = kind => /^(teams-)?left/.test(kind), endOfKind = kind => isThreeKind(kind) ? 3 : Number(String(kind).split(' ')[1]);   // 'left 8': it stops when 8 are left
        const isTwoLives = kind => kind === 'double' || kind === 'reset';
        // r counts from 1, and count is the number of matches in the round. The first two rounds are always called Round 1 and Round 2, unless one of them is the final.
        // After those, the last ones are the quarterfinals and semifinals: with 16 players it is Round 1, Round 2, Semifinals, Final.
        const bracketRoundName = (r, count) => count === 1 ? 'Final' : r <= 2 ? `Round ${r}` : count === 2 ? 'Semifinals' : count === 4 ? 'Quarterfinals' : `Round ${r}`;

        // Double elimination: whoever loses match i of round r of the winners bracket (i from 0) comes into the losers bracket at place i XOR n, where n is dropPlaces(size)[r].
        // n is chosen round by round, so that players who already met seldom meet again, and late. For each n it adds up, over the opponents that such a player
        // has beaten, the chance of a rematch if all matches were coin flips, and takes the n with the lowest sum (the smallest if several are level).
        const dropCache = new Map();
        function dropPlaces(size) {
            if (dropCache.has(size)) return dropCache.get(size);
            const k = Math.log2(size), drops = [0, 0], bits = n => n ? 32 - Math.clz32(n) : 0;
            for (let r = 2; r <= k; r++) {
                let best = Infinity;
                for (let n = 0; n < 2 ** (k - r); n++) {
                    let sum = 0;
                    for (let t = 1; t < r; t++) {   // the opponent beaten in round t is that many halvings of the losers bracket away
                        const away = bits(n ^ (drops[t] >> (r - t))), meet = away ? 2 * (r + away) - 3 : 2 * r - 2;
                        sum += 2 ** -((meet - Math.max(1, 2 * t - 2)) + (meet - (2 * r - 2)));
                    }
                    if (sum < best - 1e-12) { best = sum; drops[r] = n; }
                }
            }
            dropCache.set(size, drops);
            return drops;
        }

        // The rounds of a bracket in the order in which they can be played: {title, part, from}. from has the two sources of every match: [round, match] for whoever won it,
        // [round, match, true] for whoever lost it, [pair] for a player who comes in now, and nothing in the first round. Rounds count from 0 here.
        // part: W winners bracket, L losers bracket, F grand final, S its second set, P the match for third place, which comes after the final
        function bracketShape(size, kind) {
            const k = Math.log2(size), all = n => Array.from({ length: n }, (_, i) => i), rounds = [];
            const add = (title, part, from) => rounds.push({ title, part, from }) - 1;
            if (kind === 'gauntlet') {
                for (let r = 1; r <= size / 2; r++) add(r === size / 2 ? 'Final' : `Match ${r}`, 'W', [r === 1 ? null : [[r - 1], [r - 2, 0]]]);
                return rounds;
            }
            if (isThreeKind(kind) || isLeftKind(kind)) {
                for (let r = 1; size >> r >= endOfKind(kind); r++) add(`Round ${r}`, 'W', all(size >> r).map(i => r === 1 ? null : [[r - 2, 2 * i], [r - 2, 2 * i + 1]]));
                return rounds;   // and then the three-way final, for as many rounds as it takes
            }
            if (!isTwoLives(kind)) {
                for (let r = 1; r <= (kind ? k : 1); r++) add(kind ? bracketRoundName(r, size >> r) : 'Matches', 'W', all(kind ? size >> r : size / 2).map(i => r === 1 ? null : [[r - 2, 2 * i], [r - 2, 2 * i + 1]]));
                if (kind === 'third' && k > 1) add(THIRD_PLACE, 'P', [[[k - 2, 0, true], [k - 2, 1, true]]]);
                return rounds;
            }
            const drops = dropPlaces(size), name = count => { const n = bracketRoundName(k - Math.log2(count), count); return `Winners ${n[0].toLowerCase()}${n.slice(1)}`; };
            let winners = add(name(size / 2), 'W', all(size / 2).map(() => null)), losers = -1;
            for (let r = 2; r <= k; r++) {
                const count = size >> r, before = r === 2 ? winners : losers;
                winners = add(name(count), 'W', all(count).map(i => [[winners, 2 * i], [winners, 2 * i + 1]]));
                const left = add(`Losers round ${2 * r - 3}`, 'L', all(count).map(i => [[before, 2 * i, r === 2], [before, 2 * i + 1, r === 2]]));
                losers = add(r === k ? 'Losers final' : `Losers round ${2 * r - 2}`, 'L', all(count).map(i => [[left, i], [winners, i ^ drops[r], true]]));
            }
            const final = add('Grand final', 'F', [[[winners, 0], [losers, 0]]]);
            if (kind === 'reset') add('Grand final, second set', 'S', [[[final, 0], [final, 0, true]]]);
            return rounds;
        }

        // A player who signs up late can take a bye: an entry in the log for the place of that bye, like a substitute who comes in for somebody
        const byeTaken = (log, id) => isBye(id) && log.some(e => e.id === id && e.in);
        // The bye that is next for that: the one of the lowest seed who still has one, and has not played since. Only in single elimination, where it changes nobody else's matches.
        function freeBye(state) {
            if (!state || state.groups || ![true, 'third'].includes(state.knockout)) return null;
            const byes = lastDraw.pairs.flatMap(([a, b, ra, rb]) => isBye(a) === isBye(b) ? [] : [isBye(b) ? { id: b, player: a, seed: ra } : { id: a, player: b, seed: rb }]).filter(x => !byeTaken(state.log, x.id) && !holder(state.log, x.player).gone).sort((x, y) => y.seed - x.seed);
            const free = byes.find(x => Object.keys(unaffectedResults(lastDraw.pairs, state.results, state.kind, state.log, [...state.log, { id: x.id, in: '?', kept: [] }])).length === Object.keys(state.results).length);
            return free ? { ...free, player: holder(state.log, free.player).name } : null;
        }
        // One match between two places, with its result, or the walkover if somebody has left. decided: a tie only counts once somebody goes through.
        function playedMatch(key, ids, since, results, log, decided, seats = null) {   // seats: who is in it, if that does not follow from the places
            const bye = ids.some(n => n !== null && isBye(n) && !byeTaken(log, n)), known = !bye && ids.every(n => n !== null);
            const now = seats || ids.map(n => n === null || isBye(n) && !byeTaken(log, n) ? { name: n, gone: null } : holder(log, n, key));
            const stored = known ? cleanResult(results[key]) : null, given = stored && (!decided || goesOn(stored) !== null) ? stored : null;
            const walkover = known && !given ? walkoverIn(now, log, since) : null;
            const result = given || walkover, side = bye ? (isBye(ids[0] ?? '') ? 1 : 0) : goesOn(result) ?? -1;
            return { key, ids, sides: now.map(x => x.name), bye, known, result, walkover: !!walkover, at: result?.at || 0, since: result?.at || since, side,
                through: side < 0 ? null : ids[side], dropped: side < 0 ? null : ids[1 - side], winner: side < 0 ? null : now[side].name };
        }

        // A Bo3 bracket. In every round the seeds i, i + 1 and their usual opponents S + 1 - i, S - i (i is odd, S the players in the round) are a group of four.
        // Each of the two better seeds plays both of the others: first the usual opponent, then the other one. Two wins go through, two losses are out, and whoever is at 1-1 plays a tiebreaker:
        // the best seed of them against the worst. That always leaves two of the four. They take over the seeds i and i + 1: whoever needed no tiebreaker first, then the better seed.
        // In the final the same two play both sets, and the tiebreaker if it is needed.
        // three: it ends in a three-way final. Then the round before that has six players, who are one group: each of the seeds 1 to 3 plays two of the seeds 4 to 6. The number of players at 1-1 is always even,
        // and as many have two wins as two losses, so with the winners of the tiebreakers (best against worst, and so on) there are always three left.
        // Both sets of a round belong together (one deadline, one order of finishing), and the tiebreakers are a round after them.
        // The losers of the semifinals can play for third place in the same way as the final, after it. The better placed of them is the one who fell in the tiebreaker, then the better seed.
        // Their matches have a few things more: tags: the seeds of both sides, as "10→8", block: the group of four, fate: what it means for each side: 'through', 'out', 'level' (1-1), or nothing yet
        // meet: plays a match in another way, see teamBo3Rounds
        function bo3Rounds(pairs, results, log, third = false, meet = null, three = false) {
            const rounds = [], thirds = [];
            let size = pairs.length * 2, seats = [];
            for (const [a, b, ra, rb] of pairs) { seats[ra] = { id: a, tag: String(ra), at: 0 }; seats[rb] = { id: b, tag: String(rb), at: 0 }; }
            const last = Math.round(Math.log2(three ? size / 3 : size)), forTwo = third;   // forTwo: the last match of a three-way final is played too
            third = third && size > 2 && !three;
            for (let r = 0; r < last + (third ? 1 : 0); r++, size = Math.max(2, size / 2)) {
                const forThird = r === last, name = forThird ? THIRD_PLACE : three ? `Round ${r + 1}` : bracketRoundName(r + 1, size / 2), one = size === 2 || size === 6, tops = generateBracketOrder(size).filter((_, i) => i % 2 === 0), blockOf = seed => one ? 0 : (Math.min(seed, size + 1 - seed) - 1) >> 1;
                const match = (round, i, part, title, a, b, since = 0) => {
                    const phase = part === 'T' ? `${name}, tiebreakers` : name;
                    const m = meet ? meet(round, i, [seats[a], seats[b]], { title: `${name}, ${title}`, phase, since, forThird }) : playedMatch(`${round}.${i + 1}`, [seats[a].id, seats[b].id], Math.max(seats[a].at, seats[b].at), results, log, true);
                    return { ...m, round, part, title: `${name}, ${title}`, phase, sources: null, seeds: [a, b], tags: [seats[a].tag, seats[b].tag], block: blockOf(a), fate: [null, null], out: false, skip: false, forThird };
                };
                if (forThird) seats = thirds;
                const usual = seed => size + 1 - seed, sets = [usual, seed => secondOpponent(seed, size)].map((other, n) => tops.map((seed, i) => match(2 * r + 1, n * tops.length + i, n ? 'B' : 'A', `set ${n + 1}`, seed, other(seed))));
                const deciders = [], next = [];
                for (let block = 0; block < (one ? 1 : size / 4); block++) {
                    const top = 2 * block + 1, four = one ? Array.from({ length: size }, (_, i) => i + 1) : [top, top + 1, size - top, size + 1 - top];
                    const own = seed => sets.map(list => list.find(m => m.seeds.includes(seed))), wins = seed => own(seed).filter(m => m.seeds[m.side] === seed).length;
                    const all = sets.flat().filter(m => m.block === block), played = seed => own(seed).every(m => m.side >= 0), done = all.every(m => m.side >= 0);
                    for (const seed of four) if (played(seed)) {
                        const m = own(seed).findLast(x => !x.bye) || own(seed)[1];
                        m.fate[m.seeds.indexOf(seed)] = ['out', 'level', 'through'][wins(seed)];
                    }
                    const goesOut = !(third && size === 4);   // the losers of the semifinals still have a match to play
                    all.forEach(m => { m.out = goesOut && m.side >= 0 && m.fate[1 - m.side] === 'out'; });
                    const since = Math.max(...all.map(m => m.since)), level = done ? four.filter(seed => wins(seed) === 1) : [];
                    const ties = Array.from({ length: four.length / 2 }, (_, n) => {
                        const two = n < level.length / 2 ? [level[n], level.at(-1 - n)] : null, i = 2 * block + n;
                        const m = two ? match(2 * r + 2, i, 'T', 'tiebreaker', ...two, since) : { key: `${2 * r + 2}.${i + 1}`, ids: [null, null], sides: [null, null], bye: false, known: false, result: null, walkover: false, at: 0, since: 0, side: -1, through: null, dropped: null, winner: null,
                            ...(meet ? { teams: meet(2 * r + 2, i, [{ id: null, at: 0 }, { id: null, at: 0 }], { title: `${name}, tiebreaker`, phase: `${name}, tiebreakers`, forThird, later: true }).teams } : {}),
                            round: 2 * r + 2, part: 'T', title: `${name}, tiebreaker`, phase: `${name}, tiebreakers`, sources: null, seeds: [0, 0], tags: ['', ''], block, fate: [null, null], out: false, skip: true, forThird };
                        if (two && !m.result) m.since = Math.max(m.since, since);
                        if (m.side >= 0) { m.fate = m.side ? ['out', 'through'] : ['through', 'out']; m.out = goesOut; }
                        m.needless = done && !two;
                        return m;
                    });
                    deciders.push(...ties);
                    const through = done && ties.every(m => m.skip || m.side >= 0) ? [...four.filter(seed => wins(seed) === 2), ...ties.filter(m => !m.skip).map(m => m.seeds[m.side]).sort((a, b) => a - b)] : [];
                    const from = Math.max(since, ...ties.map(m => m.since));
                    if (third && size === 4) {
                        const lost = through.length ? [...ties.filter(m => !m.skip).map(m => m.seeds[1 - m.side]).sort((a, b) => a - b), ...four.filter(seed => wins(seed) === 0)] : [];
                        [3, 4].forEach((seed, n) => { const old = lost[n]; thirds[n + 1] = old ? { id: seats[old].id, tag: old === seed ? seats[old].tag : `${seats[old].tag}→${seed}`, at: from } : { id: null, tag: '', at: from }; });
                    }
                    four.slice(0, four.length / 2).forEach((seed, n) => {
                        const old = through[n];
                        next[seed] = old ? { id: seats[old].id, tag: old === seed ? seats[old].tag : `${seats[old].tag}→${seed}`, at: from } : { id: null, tag: '', at: from };
                    });
                }
                rounds.push(sets.flat(), deciders);
                if (size === 2 && next[1].id !== null) Object.assign(deciders[0], { championId: next[1].id, champion: [deciders[0], ...sets.flat().reverse()].find(m => m.through === next[1].id).winner });
                seats = next;
            }
            if (three) rounds.push(...threeWayRounds([1, 2, 3].map(seed => ({ ...seats[seed], seat: { seed, tag: seats[seed].tag } })), 2 * last + 1, results, log, forTwo, meet));
            return rounds;
        }

        // Whoever wins takes over the better seed of the two, and whoever loses is left with the other one, which counts in the losers bracket and for third place. So no two players ever have the same seed.
        // It does not change who meets whom: the winner of a match already has the place of the better seed. A seat is {seed: the one they have now, tag: with the ones they had before, as "10→7"}.
        const takeSeed = (seat, seed) => seat.seed === seed ? seat : { seed, tag: `${seat.tag}→${seed}` };
        const seatsAfter = (seats, side) => side < 0 || seats.some(s => !s) ? [null, null] : [takeSeed(seats[side], Math.min(seats[0].seed, seats[1].seed)), takeSeed(seats[1 - side], Math.max(seats[0].seed, seats[1].seed))];
        // Every round of a bracket with its matches. A side is a name, a bye, or null while it is not known yet. "ids" are the places: the names as they were drawn.
        // out: whoever loses this match is out. skip: a second set of the grand final that is not needed, or not yet
        function bracketRounds(pairs, results = {}, kind = true, log = [], lineups = {}) {
            if (String(kind).includes(TITLE_KIND)) return roundsWithTitle(pairs, results, kind, log, lineups);
            if (String(kind).endsWith(SOLO_KIND)) { const rounds = bracketRounds(pairs, results, kind.slice(0, -SOLO_KIND.length), log, lineups); return [...rounds, [bracketSolo(rounds, results, log)]]; }   // to see which results still belong to the same players
            if (isBo3Kind(kind)) return bo3Rounds(pairs, results, log, hasThird(kind), null, isThreeKind(kind));
            if (/^teams-(double|reset)$/.test(kind)) return teamDoubleRounds(pairs, results, log, lineups, kind.slice(6));
            if (/^teams-bo3/.test(kind)) return teamBo3Rounds(pairs, results, log, lineups, hasThird(kind), isThreeKind(kind));
            if (isTeamKind(kind) && isThreeKind(kind)) return teamThreeRounds(pairs, results, log, lineups, hasThird(kind));
            if (isTeamKind(kind)) return teamRounds(pairs, results, log, lineups, hasThird(kind), kind === 'teams-gauntlet', isLeftKind(kind) ? endOfKind(kind) : 1);
            const rounds = [], newcomer = ([id, , seed]) => ({ id, at: 0, seat: { seed, tag: String(seed) } });
            for (const [r, { title, part, from }] of bracketShape(pairs.length * 2, kind).entries()) {
                rounds.push(from.map((sources, i) => {
                    // Who comes from where, and since when that is known
                    const pair = !sources ? pairs[i].slice(0, 2).map((id, s) => ({ id, at: 0, seat: { seed: pairs[i][2 + s], tag: String(pairs[i][2 + s]) } })) : sources.map(([round, match, lost]) => { if (match === undefined) return newcomer(pairs[round]); const m = rounds[round][match]; return { id: lost ? m.dropped : m.through, at: m.since, seat: m.after[lost ? 1 : 0] }; });
                    if (part === 'S') { const first = rounds[r - 1][0]; pair.forEach((x, s) => { x.seat = first.side < 0 ? null : first.seats[s ? 1 - first.side : first.side]; }); if (first.side === 1) pair.reverse(); else pair.forEach(x => { x.id = null; }); }   // only if the player from the losers bracket won, and each keeps their side
                    const ids = pair.map(x => x.id), since = Math.max(...pair.map(x => x.at));
                    const m = playedMatch(`${r + 1}.${i + 1}`, ids, since, results, log, !!kind);
                    const seats = pair.map(x => x.id === null ? null : x.seat);
                    return { ...m, round: r + 1, title, part, sources, seats, after: seatsAfter(seats, m.side), tags: seats.map(s => s ? s.tag : ''),
                        out: !!kind && !(isTwoLives(kind) && (part === 'W' || (part === 'F' && kind === 'reset' && m.side === 1))) && !(kind === 'third' && r === Math.log2(pairs.length) - 1), skip: part === 'S' && !m.known };
                }));
            }
            if (isThreeKind(kind)) rounds.push(...threeWayRounds(rounds.at(-1).map(m => ({ id: m.through, at: m.since, seat: m.after[0] })), rounds.length + 1, results, log, hasThird(kind)));
            return rounds;
        }
        // The places that are left after the last round, by the seeds they have now
        const lastStanding = rounds => (rounds[0][0].duel ? lastDuels(rounds).map(d => d.next).filter(x => x.id !== null) : rounds.at(-1).filter(m => m.through !== null).map(m => ({ id: m.through, seat: m.after[0] }))).sort((a, b) => a.seat.seed - b.seat.seed).map(x => x.id);
        // The one who won the bracket, or null. The rounds for third place come after the others.
        const isForThird = round => round[0].part === 'P' || !!round[0].forThird;
        const bracketWinner = rounds => lastWinner(rounds.filter(r => !isForThird(r))), thirdPlace = rounds => lastWinner(rounds.filter(isForThird));
        function lastWinner(rounds) {
            if (!rounds.length) return null;
            const last = rounds.at(-1)[0];
            if ('champion' in last || last.part === 'T') return last.champion ?? null;
            return last.part === 'S' && rounds.at(-2)[0].side === 0 ? rounds.at(-2)[0].winner : last.winner;
        }
        // Who meets whom in every match that is known so far
        const meetings = (pairs, results, kind, log, lineups) => new Map(bracketRounds(pairs, results, kind, log, lineups).flat().filter(m => m.known).map(m => [m.key, m.ids.join('\n')]));
        // Results that still belong to the same two places as before. The others fall away, and with them whatever came after.
        function sameMeetings(pairs, results, kind, log, before, lineups) {
            for (let kept = results; ;) {
                const now = meetings(pairs, kept, kind, log, lineups), next = Object.fromEntries(Object.entries(kept).filter(([key]) => now.has(key) && now.get(key) === before.get(key)));
                if (Object.keys(next).length === Object.keys(kept).length) return next;
                kept = next;
            }
        }
        // Changes one result of a bracket (null takes it away). If someone else goes through, or drops into the losers bracket, the later matches on that path no longer happened.
        function changeBracket(pairs, results, key, result, kind = true, log = [], lineups = {}) {
            const next = { ...results };
            if (result) next[key] = result; else delete next[key];
            const kept = sameMeetings(pairs, next, kind, log, meetings(pairs, results, kind, log, lineups), lineups);
            return { results: kept, cleared: Object.keys(next).filter(k => !(k in kept)) };
        }
        // The same after the log changes from one version to another
        const unaffectedResults = (pairs, results, kind, before, after, lineups = {}) => sameMeetings(pairs, results, kind, after, meetings(pairs, results, kind, before, lineups), lineups);

        const groupMatches = (g, results = {}, log = []) => g.rounds.flatMap((round, r) => round.matches.map((ids, i) => {
            const key = `${g.letter}.${r + 1}.${i + 1}`, now = ids.map(n => holder(log, n, key)), off = now.some(x => x.gone?.void), given = off ? null : cleanResult(results[key]);
const walkover = given || off ? null : walkoverIn(now, log), result = given || walkover;
            // "off": it does not count, because none of the matches of someone who withdrew do
            return { key, round: shownRound(g, r, i), ids, sides: now.map(x => x.name), off, known: !off, result, walkover: !!walkover, at: result?.at || 0, side: goesOn(result) ?? -1, winner: isSide(result?.win) ? now[result.win].name : null };
        }));

        // ---- Ranking a group ----
        // The host puts these in order and ticks the ones that apply. Each one only separates players who are level on everything above it.
        // A win is worth 2 points and a tie 1, for sets and for battles. A walkover or an adjudged win gives the full points of a won set: the battles still needed count as won.
        // With diagonal points, whatever such a win gives without being played is worth 0.7 of that (about cos 45°): the set, and the battles still needed.
        // Points are added up in tenths, so that equal totals are exactly equal. "cut" is what the diagonal takes off.
        const DIAGONAL = 0.7;
        const RANKINGS = {
            setPoints: { name: 'Set points', note: '2 for a set won, 1 for a tie.', value: x => (20 * (x.won + (x.byes || 0)) + 10 * x.tied - (x.setCut || 0)) / 10, short: 'SP', show: String, perSet: true },
            battlePoints: { name: 'Battle points', note: '2 for a battle won, 1 for a tie. After a walkover or an adjudged win, the missing battles count as won.', value: x => (20 * (x.battlesWon + x.battlesGiven) + 10 * x.battlesTied - (x.battleCut || 0)) / 10, short: 'BP', show: String, perSet: true },
            headToHead: { name: 'Head-to-head', note: 'Set points from the matches between players who are still level.' },
            setRatio: { name: 'Set win ratio', note: 'Sets won out of sets played. A tie counts as half.', value: x => x.played ? (x.won + x.tied / 2) / x.played : 0, short: 'Set %', show: n => percent(n) },
            battleRatio: { name: 'Battle win ratio', note: 'Battles won out of battles played. A tie counts as half.', value: x => { const all = x.battlesWon + x.battlesTied + x.battlesLost; return all ? (x.battlesWon + x.battlesTied / 2) / all : 0; }, short: 'Battle %', show: n => percent(n) },
            battleDiff: { name: 'Battle difference', note: 'Battles won minus battles lost.', value: x => x.battlesWon - x.battlesLost, short: 'Diff', show: n => signed(n), perSet: true },
            setDiff: { name: 'Set difference', note: 'Sets won minus sets lost.', value: x => x.won - x.lost, short: 'Set diff', show: n => signed(n), perSet: true },
            // Only for Swiss, where not everyone meets the same players
            opponents: { name: 'Opponents\' points', note: 'The set points of everyone this player has met, added up. A bye adds nothing.', value: x => x.opponents || 0, short: 'Opp', show: String, swiss: true }
        };
        // In a team round robin a set is a match between two teams, and a battle is a match between two of their players
        const TEAM_RANKINGS = {
            setPoints: { name: 'Team points', note: '2 for a match won by the team, 1 for a level one.', short: 'TP' }, battlePoints: { name: 'Player points', note: '2 for every match won by a player, 1 for a tie.', short: 'PP' },
            headToHead: { name: 'Head-to-head', note: 'Team points from the matches between teams who are still level.' },
            setRatio: { name: 'Team win ratio', note: 'Matches won by the team out of those it played. A level one counts as half.', short: 'Team %' }, battleRatio: { name: 'Player win ratio', note: 'Matches won by its players out of those they played. A tie counts as half.', short: 'Player %' },
            battleDiff: { name: 'Player difference', note: 'Matches won by its players minus matches lost.', short: 'Diff' }, setDiff: { name: 'Team difference', note: 'Matches won by the team minus matches lost.', short: 'Team diff' }
        };
        const rankingRule = (id, teams = false) => ({ ...RANKINGS[id], ...(teams ? TEAM_RANKINGS[id] : {}) });
        const percent = n => `${Math.round(n * 1000) / 10}%`;
        const DEFAULT_RANKING = Object.keys(RANKINGS).map(id => ({ id, on: !['setDiff', 'opponents'].includes(id) }));
        const SWISS_RANKING = ['setPoints', 'opponents', 'battlePoints', 'headToHead', 'battleRatio', 'battleDiff', 'setRatio', 'setDiff'].map(id => ({ id, on: !['setRatio', 'setDiff'].includes(id) }));
        // Group stages that were under way before the rules could be chosen were ranked like this
        const FIRST_RANKING = ['setPoints', 'headToHead', 'battleDiff', 'battlePoints', 'setRatio', 'battleRatio', 'setDiff'].map((id, i) => ({ id, on: i < 3 }));
        // Every rule exactly once, whatever was stored. null: nothing usable.
        function cleanRanking(raw) {
            if (!Array.isArray(raw)) return null;
            const seen = new Set(), list = raw.filter(r => r && Object.hasOwn(RANKINGS, r.id) && !seen.has(r.id) && seen.add(r.id)).map(r => ({ id: r.id, on: r.on === true }));
            return list.length ? [...list, ...DEFAULT_RANKING.filter(r => !seen.has(r.id)).map(r => ({ id: r.id, on: false }))] : null;
        }
        const activeRules = ranking => ranking.filter(r => r.on).map(r => r.id);
        const rankingText = (ranking, diagonal, teams = false, swiss = false) => { const names = activeRules(ranking).filter(id => !teams || swiss || !RANKINGS[id].swiss).map(id => rankingRule(id, teams).name.toLowerCase()); return (names.length ? `Ranked by ${names.join(', then ')}.` : 'Ranked by the host.') + (diagonal ? ` Walkovers and adjudged wins are worth ${DIAGONAL} of the points.` : ''); };
        // The columns next to won and lost. Head-to-head can be read in the table.
        const rankingColumns = ranking => activeRules(ranking).filter(id => RANKINGS[id].show);

        // Who holds the place of a team. It has left if it was taken out as a whole, or if all its players left one by one.
        function teamHolder(log, line) {
            const { name, gone } = holder(log, line), players = teamMembers(line).map(n => holder(log, n));
            return { line, name: teamName(name), gone: gone || (players.every(p => p.gone) ? { ...players[0].gone, void: false } : null) };
        }
        // The order the host chose for level players: first the ones who were picked, then an empty text, and then the others who were level with them. In lists without it, all were picked.
        // It only counts while everyone who is level now is in the list, so a choice between two says nothing about a third.
        const pickedOf = (list = []) => { const at = list.indexOf(''); return at < 0 ? list : list.slice(0, at); };
        const pickedIn = (list = [], ids) => ids.length > 1 && ids.every(id => list.includes(id)) ? pickedOf(list).filter(id => ids.includes(id)) : [];
        const pickNext = (list = [], id, others) => { const picked = [...pickedOf(list).filter(n => n !== id), id]; return [...picked, '', ...new Set([...list.slice(pickedOf(list).length + 1), ...others])].filter((n, i) => i <= picked.length || !picked.includes(n)); };
        // Goes down the list of rules. Whenever one separates some players, those still level are compared again from the top among themselves.
        function standings(g, results = {}, order = [], ranking = DEFAULT_RANKING, log = [], bestOf = 3, diagonal = false, playAll = 0, lineups = {}, playoff = false) {
            const matches = g.pooled ? g.pooled : g.rosters ? teamMatches(g, results, log, lineups, playoff) : groupMatches(g, results, log), rules = activeRules(ranking);
            const rows = new Map(g.players.map(id => [id, { id, ...(g.rosters ? teamHolder(log, g.rosters[id]) : holder(log, id)), played: 0, won: 0, tied: 0, lost: 0, battlesWon: 0, battlesTied: 0, battlesLost: 0, battlesGiven: 0, setCut: 0, battleCut: 0, byes: 0, from: new Map() }]));
            for (const { ids, result, given: awards, owed } of matches) if (result) ids.forEach((id, side) => {
                const x = rows.get(id), [own, other] = side ? [result.b ?? 0, result.a ?? 0] : [result.a ?? 0, result.b ?? 0], won = result.win === side, tied = result.win === null;
                x.played++; x[won ? 'won' : tied ? 'tied' : 'lost']++;
                if (awards) {
                    // What was awarded counts for points, but not as played. A team that only won because of it gets the points of an awarded set.
                    const mine = awards[side], theirs = awards[1 - side], tenth = diagonal ? Math.round(20 * (1 - DIAGONAL)) : 0, cut = won && (owed ?? own - mine <= other) ? tenth : 0;
                    x.battlesWon += own - mine; x.battlesTied += result.t; x.battlesLost += other - theirs; x.battlesGiven += mine; x.battleCut += mine * tenth; x.setCut += cut;
                    x.from.set(ids[1 - side], (x.from.get(ids[1 - side]) || 0) + (won ? 20 : tied ? 10 : 0) - cut);
                    return;
                }
                x.battlesWon += own; x.battlesTied += result.t; x.battlesLost += other;
                const awarded = won && (result.how === 'W' || result.how === 'A'), given = awarded ? missingBattles(own, own + other + result.t, bestOf, playAll) : 0, cut = awarded && diagonal ? Math.round(20 * (1 - DIAGONAL)) : 0;
                x.battlesGiven += given; x.setCut += cut; x.battleCut += given * cut;
                x.from.set(ids[1 - side], (x.from.get(ids[1 - side]) || 0) + (won ? 20 : tied ? 10 : 0) - cut);
            });
            if (g.swiss) {
                // A bye counts as a set won, with the battles that takes. For a team it is every match of its players, as all of those are played.
                for (const { rest } of g.rounds) if (rest !== null) { const x = rows.get(rest); x.byes++; x.battlesGiven += g.rosters ? teamMembers(g.rosters[rest]).length : missingBattles(0, 0, bestOf, playAll); }
                for (const { ids, result } of matches) if (result) ids.forEach((id, side) => { const x = rows.get(id); x.opponents = Math.round(((x.opponents || 0) + RANKINGS.setPoints.value(rows.get(ids[1 - side]))) * 10) / 10; });
            }
            const separate = list => {
                if (list.length < 2) return list.length ? [list] : [];
                for (const rule of rules) {
                    if (rule === 'headToHead' && (g.swiss || g.pooled) && !list.every(x => list.every(y => x === y || x.from.has(y.id)))) continue;   // only if they have all met each other
                    const sets = new Map();
                    list.forEach(x => { const v = rule === 'headToHead' ? list.reduce((n, y) => n + (x.from.get(y.id) || 0), 0) : g.due && RANKINGS[rule].perSet ? Math.round(RANKINGS[rule].value(x) / g.due.get(x.id) * 1e9) : RANKINGS[rule].value(x); sets.set(v, [...(sets.get(v) || []), x]); });
                    if (sets.size > 1) return [...sets].sort((a, b) => b[0] - a[0]).flatMap(s => separate(s[1]));
                }
                return [list];
            };
            const table = [], all = [...rows.values()];
            // In a Swiss tournament that ends at a number of wins or losses: who is through, and who is out. If only one player is still undecided, they are through.
            if (g.until) {
                all.forEach(x => { x.fate = swissFate(x, g.until); });
                const open = all.filter(x => !x.gone && !x.fate);
                if (open.length === 1 && matches.every(m => m.off || m.result)) open[0].fate = 'through';
            }
            // Those are ranked by that first, and by wins against losses
            const byFate = list => { if (!g.until) return separate(list); const sets = new Map(), worth = x => ({ through: 1e4, out: -1e4 }[x.fate] || 0) + x.won + (x.byes || 0) - x.lost; list.forEach(x => sets.set(worth(x), [...(sets.get(worth(x)) || []), x])); return [...sets].sort((a, b) => b[0] - a[0]).flatMap(s => separate(s[1])); };
            // Someone who left without a substitute cannot go through, so they come after everyone who is still there
            for (const set of [...byFate(all.filter(x => !x.gone)), ...separate(all.filter(x => x.gone))]) {
                // The host picks them one by one. Whoever is picked comes first, and the others are still level until one is left.
                const gone = !!set[0].gone, picked = gone ? [] : pickedIn(order, set.map(x => x.id)).map(id => set.find(x => x.id === id)), rest = set.filter(x => !picked.includes(x));
                if (picked.length && rest.length === 1) picked.push(rest.pop());
                picked.forEach(x => table.push({ ...x, pos: table.length + 1, level: false, decided: true, set: table.length + 1 }));
                const pos = table.length + 1;
                rest.forEach(x => table.push({ ...x, pos, level: rest.length > 1 && !gone, decided: false, set: pos }));
            }
            const counted = (g.rosters && !g.pooled ? matches.flatMap(m => [...m.boards, ...m.ties]) : matches).filter(m => !m.off);
            return { table, matches, played: counted.filter(m => m.result).length, total: counted.length, complete: counted.every(m => m.result) };
        }

        // Where everything stands: the open draw with its saved results
        function playState(saved = null) {
            const entry = lastDraw && (saved || lastSavedDraw());
            if (!lastDraw || isOrder(lastDraw)) return null;
            const results = entry?.results || {}, order = entry?.order || {}, bestOf = entry?.bestOf || 3, playAll = lastDraw.drawn && entry?.playAll || 0, log = entry?.log || [], deadlines = entry?.deadlines || {}, contacts = entry?.contacts || {}, arranged = entry?.arranged || {}, lengths = entry?.lengths || {}, labels = lastDraw.teamSize ? cleanLabels(entry?.labels || [], lastDraw.teamSize) : [], lineups = entry?.lineups || {}, playoff = !!entry?.playoff && isTeamLeague(lastDraw), swaps = lastDraw.teamSize ? entry?.swaps || '' : '', solo = !!entry?.solo && canSolo(lastDraw);
            const plan = titlePlan(entry, solo), titleSets = plan ? entry.titleSets || 0 : 0, reigning = plan ? plan.text : '', reigningIssue = plan ? plan.problem : '';
            const draw = { ...lastDraw, third: !!entry?.third, solo, title: plan?.title || null, labels, lineups };   // with what the results add to it
            const diagonal = entry?.diagonal ?? (!Object.keys(results).length && usualDiagonal());
            const swiss = lastDraw.drawn?.[0].swiss ? { round: lastDraw.drawn[0].rounds.length, rounds: lastDraw.drawn[0].total, until: lastDraw.drawn[0].until } : null;
            const ranking = entry?.ranking || (Object.keys(results).length && !swiss ? FIRST_RANKING : usualRanking(!!swiss));
            if (lastDraw.drawn) {
                const groups = lastDraw.drawn.map(g => ({ g, ...standings(g, results, order[g.letter], ranking, log, bestOf, diagonal, playAll, lineups, playoff) })), total = groups.reduce((n, x) => n + x.total, 0), played = groups.reduce((n, x) => n + x.played, 0);
                const over = !swiss || swiss.round >= swiss.rounds || !!swiss.until && played === total && !groups[0].table.some(r => !r.gone && !r.fate);   // no round is still to be drawn
                // In a team round robin results are entered for the players, and they are who can drop out
                const pool = lastDraw.entrants && isTeamDiv(lastDraw) ? teamTable(lastDraw.entrants, groups, order.A, ranking, log, bestOf, diagonal, playAll) : null, tables = pool ? [pool] : groups;   // tables: what decides who goes through
                const people = lastDraw.teamSize && !pool ? lastDraw.drawn.flatMap(g => g.players.flatMap(n => teamMembers(g.rosters[n]))).map(id => ({ id, ...holder(log, id) })) : null, boards = groups.flatMap(x => people ? x.matches.flatMap(m => [...m.boards, ...m.ties]) : x.matches);
                const teams = people && { teams: true, playoff, holders: people, empty: people.filter(x => x.gone).map(x => x.name), leavers: people.filter(x => !x.gone).map(x => x.name) };   // and the reigning champion, below
                const top = tables.length === 1 && over && !swiss?.until && tables[0].complete && !tables[0].table[0].level && !tables[0].table[0].gone ? tables[0].table[0].name : null;
                // Which team that is has to be known before its players can meet
                const since = Math.max(0, ...boards.map(m => m.at)), first = top ? tables[0].table[0].id : null, line = first !== null && lastDraw.teamSize ? tables[0].g.rosters[first] : first;
                const decider = solo && top ? { ...soloMatch(line, since, results, log), early: !!plan } : null, title = plan ? titleOf({ ...plan.title, who: solo ? decider?.through ?? null : line, since: decider ? decider.since : since }, results, log, lineups) : null;
                const after = top ? [...(decider ? [decider] : []), ...(title ? title.matches.filter(m => !m.skip) : [])] : [], matches = [...boards, ...after.filter(m => m.known)], all = total + after.length, done = played + after.filter(m => m.result).length;
                const rivals = titleRivals(title, log), stay = title && title.side < 0 ? rivals.filter(x => !x.gone).map(x => x.name) : [], left = title && title.side >= 0 ? [] : rivals.filter(x => x.gone).map(x => x.name);
                const state = { entry, draw, solo, decider, title, titleSets, reigning, reigningIssue, champion: title ? title.winner && keptText(title) : decider?.winner ?? null, labels, swaps, swiss, over, results, order, bestOf, playAll, log, ranking, diagonal, deadlines, contacts, arranged, groups, pool, tables, ...(teams ? teams : {}), matches, prefixes: completionPrefixes(matches, deadlines), total: all, played: done, complete: done === all && over, winner: top, ...(teams ? {} : {
                    holders: groups.flatMap(x => x.table), empty: groups.flatMap(x => x.table).filter(x => x.gone).map(x => x.name), leavers: groups.flatMap(x => x.table).filter(x => !x.gone).map(x => x.name) }) };
                return { ...state, holders: [...state.holders, ...rivals], empty: [...state.empty, ...left], leavers: [...state.leavers, ...stay] };
            }
            const knockout = bracketKind(draw), rounds = bracketRounds(lastDraw.pairs, results, knockout, log, lineups), decider = solo ? { ...bracketSolo(rounds, results, log), early: !!plan } : null, title = plan ? bracketTitle(rounds, decider, plan.title, results, log, lineups) : null, all = [...rounds.flat(), ...(decider ? [decider] : []), ...(title ? title.matches : [])], kind = solo || plan ? withAfter(knockout, solo, plan?.title) : knockout, matches = all.filter(m => !m.bye && !m.skip), played = matches.filter(m => m.result).length;
            const winner = isLeftKind(knockout) ? null : knockout ? bracketWinner(rounds) : lastDraw.pairs.length === 1 ? rounds[0][0].winner : null, holders = lastDraw.pairs.flatMap(p => p.slice(0, 2)).filter(n => !isBye(n) || byeTaken(log, n)).flatMap(l => isTeamKind(knockout) ? teamMembers(l) : [l]).map(id => ({ id, ...holder(log, id) })).concat(titleRivals(title, log));
            const loser = m => m.ids[1 - m.side], out = new Set(isTeamKind(knockout) ? rounds.flat().flatMap(m => m.duel.gone) : all.filter(m => m.result && m.side >= 0 && (m.out || !knockout)).map(loser));   // whoever is out has no more matches to drop out of
            const third = hasThird(knockout) && lastDraw.pairs.length > 1, trio = isThreeKind(knockout), thirdWinner = trio ? rounds.at(-1)[0].last : third ? thirdPlace(rounds) : null;
            // Whoever won has nothing left to play, although third place is still open, unless there is a match between the two partners or for the title
            const place = winner ? winnersPlace(rounds) : null, own = place === null ? [] : isTeamKind(knockout) ? teamMembers(place) : [place], rivals = title?.known ? titleRivals(title, log).map(x => x.id) : [];
            const live = place === null ? [] : decider && decider.side < 0 ? own : title && title.side < 0 ? [...(decider ? [decider.through] : own), ...rivals] : [];
            [...own, ...rivals].filter(id => !live.includes(id)).forEach(id => out.add(id));
            // An empty place can still be filled, unless that would undo results that were entered since
            const fillable = id => { const kept = matches.filter(m => m.ids.includes(id) && m.result && !m.walkover).map(m => m.key); return Object.keys(unaffectedResults(lastDraw.pairs, results, kind, log, [...log, { id, in: '?', kept }], lineups)).length === Object.keys(results).length; };
            // Who goes on, if the bracket stops before there is a winner: the places, by the seeds they have now
            const goOn = !isLeftKind(knockout) ? null : lastStanding(rounds);
            const settled = !!winner && !live.length && (trio ? played === matches.length : !third || !!thirdWinner);   // nobody has anything left to play
            const done = new Set(knockout ? [] : matches.filter(m => m.result).flatMap(m => m.ids).filter(id => !live.includes(id)));
            return { entry, draw, solo, decider, title, titleSets, reigning, reigningIssue, champion: title ? title.winner && keptText(title) : decider?.winner ?? null, kind, labels, swaps, lengths, goOn, third: thirdWinner, results, order, bestOf, playAll, log, ranking, deadlines, contacts, arranged, rounds, knockout, matches, all, prefixes: completionPrefixes(all, deadlines), total: matches.length, played, complete: played === matches.length, winner,
                holders, empty: settled ? [] : holders.filter(x => x.gone && fillable(x.id)).map(x => x.name), leavers: settled ? [] : holders.filter(x => !x.gone && !out.has(x.id) && !done.has(x.id)).map(x => x.name) };
        }

        // The reigning champion, or the players of the team that is, once they have somebody to play
        const titleRivals = (title, log) => !title?.known ? [] : (title.duel ? teamMembers(title.places[1]) : [title.places[1]]).map(id => ({ id, ...holder(log, id) }));
        const signed = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
        // What became of the matches. processed: it has an outcome. played: at least one battle was fought, as far as anybody knows. completed: the battles decided it, so there is no "*" in its score.
        // length: the length of a set in a group, where a score that stops short of it is not completed either. In a bracket single rounds can have another length, so there it is not compared.
        function matchCounts(results, length = null) {
            const done = results.filter(Boolean), fought = r => r.a === null || r.b === null || r.a + r.b + r.t > 0;
            const whole = r => !r.how && fought(r) && (!length || r.a === null || r.b === null || (length.playAll ? r.a + r.b + r.t >= length.playAll : Math.max(r.a, r.b) >= battlesToWin(length.bestOf)));
            return { processed: done.length, played: done.filter(fought).length, completed: done.filter(whole).length };
        }
        // The matches of a draw. The title match can have a length of its own, so in groups it is counted apart.
        function countsOf(state) {
            if (!state.groups) return matchCounts(state.matches.map(m => m.result));
            const of = (list, length) => matchCounts(list.map(m => m.result), length), { bestOf, playAll } = state, own = state.matches.find(m => m.titled), all = of(state.matches.filter(m => !m.titled), { bestOf, playAll }), more = of(state.matches.filter(m => m.titled), own && setOf(state, own));
            return Object.fromEntries(Object.keys(all).map(k => [k, all[k] + more[k]]));
        }
        const countsText = ({ processed, played, completed }, total = null) => `${total === null ? plural(processed, 'match', 'matches') : `${processed} of ${plural(total, 'match', 'matches')}`} processed${processed ? `: ${played} played, ${completed} completed` : ''}`;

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
            return { b: !!r && r.win === side, i: tied || m.fate?.[side] === 'level', u: tied && r.go === side || m.fate?.[side] === 'through' || m.sides[side] !== m.ids[side] || !!m.subs?.[side],
                s: knockout ? !!r && m.out && m.side >= 0 && m.side !== side : !!m.walkover && r.win !== side };
        }

        // "[0.1] ": the first match (0) of its round to finish, after the deadline (1). A match whose time is not known has none.
        function completionPrefixes(matches, deadlines = {}) {
            const rounds = new Map(), out = new Map();
            matches.filter(m => m.at).forEach(m => rounds.set(m.round, [...(rounds.get(m.round) || []), m]));
            for (const [round, list] of rounds) list.sort((a, b) => a.at - b.at).forEach((m, i) => out.set(m.key, `[${i}.${deadlines[round] && m.at > deadlines[round] ? 1 : 0}]`));
            return out;
        }

        const through = m => m.part === 'C' && !m.early ? 'is the champion' : 'goes through';   // early: a partner match with the title match after it
        function resultText(m) {
            const r = m.result, [a, b] = m.sides;
            if (m.off) return `${a} vs ${b}, does not count`;
            if (!r) return `${a} vs ${b}, no result yet`;
            const lost = m.sides[1 - r.win], how = r.how ? `, ${HOW[r.how].name.toLowerCase()}` : '';
            if (m.walkover) return `${m.winner} ${m.part === 'C' ? through(m).replace('goes through', 'goes on') : m.titled ? 'wins' : 'goes on'} without playing, because ${lost} withdrew`;
            if (r.win === null) return `${a} and ${b} tied ${scoreFor(r, 0)}${how}${r.go === null ? '' : `, ${m.sides[r.go]} ${through(m)}`}`;
            return `${m.sides[r.win]} beat ${lost}${r.a === null && r.b === null ? ', battles not known' : ` ${scoreFor(r, r.win)}`}${how}`;
        }

        // ---- From groups to a bracket ----
        // The best of each group, in tiers: all winners, then all runners-up, and so on. Inside a tier players from different groups are compared by the same rules,
        // without head-to-head and per set played, because groups can differ in size. Then the group letter.
        const acrossGroups = ranking => activeRules(ranking).filter(id => id !== 'headToHead');
        // Rounded, so that 3 x 1.4 points in 3 sets is level with 1.4 in 1
        const perMatch = (x, id) => Math.round(RANKINGS[id].value(x) / (RANKINGS[id].perSet ? x.played || 1 : 1) * 1e9);
        // The best "extra" of one place, such as the best thirds. level: who is exactly level around the last of these places, until the host has picked enough of them (picked: the list with those)
        function bestOfPlace(groups, place, extra, ranking = DEFAULT_RANKING, picked = []) {
            const rules = acrossGroups(ranking), all = groups.map(({ g, table }) => table[place - 1] && !table[place - 1].gone ? { ...table[place - 1], letter: g.letter, place } : null).filter(Boolean);
            all.sort((a, b) => rules.reduce((d, id) => d || perMatch(b, id) - perMatch(a, id), 0) || (a.letter < b.letter ? -1 : 1));
            const same = (a, b) => rules.every(id => perMatch(a, id) === perMatch(b, id)), last = all[extra - 1], next = all[extra];
            if (!last || !next || !same(last, next)) return { through: all.slice(0, extra), level: [], tied: [], places: 0, chosen: false };
            const tied = all.filter(x => same(x, last)), first = all.indexOf(tied[0]), places = extra - first, chosen = pickedIn(picked, tied.map(x => x.id)).map(id => tied.find(x => x.id === id));
            return { through: [...all.slice(0, first), ...chosen, ...tied.filter(x => !chosen.includes(x))].slice(0, extra), level: chosen.length >= places ? [] : tied.filter(x => !chosen.includes(x)), tied: tied.map(x => x.id), places: places - chosen.length, chosen: chosen.length > 0 };
        }
        function qualifiers(groups, count, ranking = DEFAULT_RANKING) {
            const rules = acrossGroups(ranking), value = perMatch;
            return Array.from({ length: count }, (_, t) => groups.map(({ g, table }) => ({ ...table[t], letter: g.letter, place: t + 1 }))
                .sort((a, b) => rules.reduce((d, id) => d || value(b, id) - value(a, id), 0) || (a.letter < b.letter ? -1 : 1)));
        }
        // Fixed places: the tiers in order, then players of one tier swap places until those from the same group meet as late as possible
        function fixedSeeds(tiers, bo3 = false, three = false) {
            const seeds = tiers.flat(), size = three ? 3 * 2 ** Math.max(1, Math.ceil(Math.log2(seeds.length / 3))) : 2 ** Math.max(1, Math.ceil(Math.log2(seeds.length))), slots = generateBracketOrder(size), at = [];
            slots.forEach((seed, i) => { at[seed - 1] = i; });
            // The round in which two seeds can meet. In a Bo3 bracket that is where they are in the same group of four, if everybody keeps to their seed.
            const meet = bo3 ? (a, b) => { let r = 1; for (let s = size, x = a, y = b; s > (three ? 3 : 2); s /= 2, r++) { [x, y] = [x, y].map(k => Math.min(k, s - 1 - k)); if (s === 6 || x >> 1 === y >> 1) break; } return r; } : (a, b) => Math.min(32 - Math.clz32(at[a] ^ at[b]), three ? Math.log2(size / 3) + 1 : 32);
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
