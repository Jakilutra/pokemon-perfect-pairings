
        // ============================================================
        // GAUNTLET, AND A FINAL OF THREE
        // ============================================================
        // Gauntlet: the players of the last two places meet, and the winner meets the next one up, until somebody has met the first place. The seeds have the first places, in order,
        // and the others are drawn for the rest. Everybody plays, so there are no byes and no substitutes.
        const isGauntlet = opts => opts?.format === 'gauntlet';
        const MAX_GAUNTLET = 100;   // it has one round less than players
        const GAUNTLET_ORDER = 'the last two places meet first, and the winner meets the next one up. Seeds have the first places, and the others are drawn';
        const gauntletProblem = names => names.length > MAX_GAUNTLET ? `A gauntlet can have up to ${MAX_GAUNTLET} players.`
            : names.some(n => /^@?winner of match \d+$/i.test(n)) ? 'Names like "Winner of match 1" are reserved in a gauntlet.' : '';
        // Three-way final: single elimination down to three players instead of two. It has 6, 12, 24 or another 3 x 2^n slots. The last three play a round robin, again and again until one of them
        // has more set points than the others: a set always has a winner here, so either somebody wins both of theirs, or everybody has won one.
        const isThree = opts => !!opts?.three && (opts.format || 'bracket') === 'bracket' && opts.pad !== false;
        const THREE_FINAL = 'Three-way final', THREE_RULE = 'three-way. The last 3 players play a round robin, repeated until one of them wins both matches in a round';
        const THREE_RULE_FIRST = 'three-way. The last 3 players play a round robin, and play it again until somebody has the most set points';   // how the first announcements put it
        const slotsText = opts => isThree(opts) ? 'padded to 3 times a power of 2' : 'padded to a power of 2';

        // Places are given like the slots of a bracket: by the placement hash, lowest first. One pair for every match: the first two, and then whoever comes in, with nobody yet as the opponent.
        // posted is the same with what the post says for that opponent.
        async function computeGauntlet(seed, seededPlayers, unseededPlayers, opts) {
            const names = [...seededPlayers, ...unseededPlayers], problem = names.length < 2 ? 'A gauntlet needs at least 2 players.' : gauntletProblem(names);
            if (problem) throw new Error(problem);
            const placed = (await Promise.all(unseededPlayers.map(async name => { const input = `bracket|${seed}|${name}`; return { name, input, hash: await sha256Hex(input) }; }))).sort(byHash);
            const order = [...seededPlayers, ...placed.map(p => p.name)], n = order.length;
            const pairs = Array.from({ length: n - 1 }, (_, i) => i ? [order[n - 2 - i], `~BYE ${i}`, n - 1 - i, 0] : [order[n - 2], order[n - 1], n - 1, n]);
            const posted = pairs.map(([a, b, x, y], i) => [a, i ? `Winner of match ${i}` : b, x, y]);
            return { pairs, posted, matches: posted.map(([a, b, x, y]) => formatMatch(a, b, x, y, opts.tags !== false, true, opts.at && 'post')), proof: seededPlayers.map(name => ({ name, input: '(seeded)', hash: '— (fixed seed order)' })),
                streams: placed.map((p, i) => ({ ...p, status: `Placed in slot ${seededPlayers.length + i + 1}` })), substitutes: [], admittedUnseeded: placed.map(p => p.name), bracketSize: n };
        }

        // The rounds of a three-way final. three: who is in it, as {id, at, seat}, in the order of their seeds. first: the number of its first round
        function threeWayRounds(three, first, results, log) {
            const rounds = [], names = three.map(x => x.id);
            for (let n = 0; ; n++) {
                const title = n ? `${THREE_FINAL}, replay ${n}` : THREE_FINAL, at = Math.max(...(n ? rounds[n - 1].map(m => m.since) : [0]));
                const list = [[1, 2], [0, 2], [0, 1]].map(([a, b], i) => {
                    const two = [three[a], three[b]], seats = two.map(x => x.id === null ? null : x.seat);
                    return { ...playedMatch(`${first + n}.${i + 1}`, two.map(x => x.id), Math.max(at, ...two.map(x => x.at)), results, log, true), round: first + n, title, part: 'R', sources: null, seats, after: seats, tags: seats.map(s => s ? s.tag : ''), out: false, skip: false };
                });
                rounds.push(list);
                const wins = names.map(id => id === null ? 0 : list.filter(m => m.through === id).length), best = wins.indexOf(2), done = list.every(m => m.side >= 0);
                const called = id => { const m = list.findLast(m => m.ids.includes(id)); return m.sides[m.ids.indexOf(id)]; };
                list[0].points = names.map((id, i) => [id === null ? null : called(id), 2 * wins[i]]);
                Object.assign(list[0], best < 0 ? { champion: null } : { champion: called(names[best]), championId: names[best] }, { last: done && best >= 0 ? called(names[wins.indexOf(0)]) : null });
                if (best >= 0 || !done) return rounds;
            }
        }
