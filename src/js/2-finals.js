
        // ============================================================
        // GAUNTLET, AND A FINAL OF THREE
        // ============================================================
        // Gauntlet: the players of the last two places meet, and the winner meets the next one up, until somebody has met the first place. The seeds have the first places, in order,
        // and the others are drawn for the rest. Everybody plays, so there are no byes and no substitutes.
        const isGauntlet = opts => opts?.format === 'gauntlet' || isTeamGauntlet(opts);
        const MAX_GAUNTLET = 100, MAX_TEAM_GAUNTLET = 40;   // it has one round less than players, and with teams each can have winners' matches after it
        const GAUNTLET_ORDER = 'the last two places meet first, and the winner meets the next one up. Seeds have the first places, and the others are drawn';
        const gauntletProblem = (names, teams = false) => names.length > (teams ? MAX_TEAM_GAUNTLET : MAX_GAUNTLET) ? `A ${teams ? 'team ' : ''}gauntlet can have up to ${teams ? `${MAX_TEAM_GAUNTLET} teams` : `${MAX_GAUNTLET} players`}.`
            : names.some(n => /^@?winner of match \d+$/i.test(teams ? teamName(n) : n)) ? 'Names like "Winner of match 1" are reserved in a gauntlet.' : '';
        // Three-way final: single elimination, or a Bo3 bracket, down to three players instead of two. It has 6, 12, 24 or another 3 x 2^n slots. The last three play a round robin, again and again until one of them
        // has more set points than the others: a set always has a winner here, so either somebody wins both of theirs, or everybody has won one.
        const isSingle = opts => (opts?.format || 'bracket') === 'bracket' || isTeams(opts);   // single elimination, of players or teams
        const canThree = opts => isSingle(opts) || isBo3(opts);   // the brackets that can end in one
        const isThree = opts => !!opts?.three && canThree(opts) && opts.pad !== false;
        // A bracket that stops when a number of players are left, who go on to a stage of its own: 8 left means 16, 32 or another 8 x 2^n slots.
        const MAX_LEFT = 128, leftOf = v => Number.isInteger(Number(v)) && Number(v) >= 2 && Number(v) <= MAX_LEFT ? Number(v) : 0;
        const isLeft = opts => !!leftOf(opts?.left) && isSingle(opts) && opts.pad !== false && !opts.three;
        const ofTeams = (text, opts) => hasTeams(opts) ? text.replace(/\bplayers\b/g, 'teams') : text;   // the same rule for teams
        const leftText = opts => ofTeams(`${leftOf(opts.left)} players left, who go on to the next stage`, opts);
        // How many are left at the end of the slots that a bracket grows from: 2 for the final
        const endOf = opts => isThree(opts) ? 3 : isLeft(opts) ? leftOf(opts.left) : 2;
        const THREE_FINAL = 'Three-way final', THREE_RULE = 'three-way. The last 3 players play a round robin, repeated until one of them wins both matches in a round';
        const THREE_RULE_FIRST = 'three-way. The last 3 players play a round robin, and play it again until somebody has the most set points';   // how the first announcements put it
        // A format announcement can leave it open until signups close: three is 'maybe' in its settings then, and this decides it
        const THREE_MAYBE = 'three-way if that means fewer byes than one final match. The last 3 players then play a round robin, repeated until one of them wins both matches in a round';
        function threeFits(seeded, unseeded, opts) {
            const plan = three => { try { const p = planOf(seeded, unseeded, { ...opts, format: 'bracket', pad: true, three, left: 0 }); return [unseeded - p.admitted, p.bracketSize - seeded - p.admitted]; } catch (e) { return null; } }, a = plan(true), b = plan(false);
            return !!a && (!b || a[0] < b[0] || a[0] === b[0] && a[1] < b[1]);   // fewer players left out, or fewer byes
        }
        const slotsText = opts => opts.three === 'maybe' ? 'padded to a power of 2, or to 3 times a power of 2 for a three-way final' : isThree(opts) ? 'padded to 3 times a power of 2' : isLeft(opts) ? `padded to ${leftOf(opts.left)} times a power of 2` : 'padded to a power of 2';

        // Places are given like the slots of a bracket: by the placement hash, lowest first. One pair for every match: the first two, and then whoever comes in, with nobody yet as the opponent.
        // posted is the same with what the post says for that opponent.
        async function computeGauntlet(seed, seededPlayers, unseededPlayers, opts) {
            const names = [...seededPlayers, ...unseededPlayers], problem = names.length < 2 ? 'A gauntlet needs at least 2 players.' : gauntletProblem(names, isTeamGauntlet(opts)) || (isTeamGauntlet(opts) ? teamsProblem(names) : '');
            if (problem) throw new Error(problem);
            const placed = (await Promise.all(unseededPlayers.map(async name => { const input = `bracket|${seed}|${name}`; return { name, input, hash: await sha256Hex(input) }; }))).sort(byHash);
            const order = [...seededPlayers, ...placed.map(p => p.name)], n = order.length;
            const pairs = Array.from({ length: n - 1 }, (_, i) => i ? [order[n - 2 - i], `~BYE ${i}`, n - 1 - i, 0] : [order[n - 2], order[n - 1], n - 1, n]);
            const next = pairs.map(([a, b, x, y], i) => [isTeamGauntlet(opts) ? teamName(a) : a, i ? `Winner of match ${i}` : b, x, y]).slice(1), posted = [...(isTeamGauntlet(opts) ? teamPairs(pairs.slice(0, 1)) : pairs.slice(0, 1)), ...next];
            return { pairs, posted, matches: posted.map(([a, b, x, y]) => formatMatch(a, b, x, y, opts.tags !== false, true, opts.at && !(isTeamGauntlet(opts) && x) && 'post')), proof: seededPlayers.map(name => ({ name, input: '(seeded)', hash: '— (fixed seed order)' })),
                streams: placed.map((p, i) => ({ ...p, status: `Placed in slot ${seededPlayers.length + i + 1}` })), substitutes: [], admittedUnseeded: placed.map(p => p.name), bracketSize: n };
        }

        // third: whoever has won it still leaves the other two to play each other, for third place. Without that, their match is not needed any more.
        // The rounds of a three-way final. meet: plays a match in another way, see teamThreeRounds. three: who is in it, as {id, at, seat}, in the order of their seeds. first: the number of its first round
        function threeWayRounds(three, first, results, log, third = false, meet = null) {
            const rounds = [], names = three.map(x => x.id);
            for (let n = 0; ; n++) {
                const title = n ? `${THREE_FINAL}, replay ${n}` : THREE_FINAL, at = Math.max(...(n ? rounds[n - 1].map(m => m.since) : [0]));
                const list = [[1, 2], [0, 2], [0, 1]].map(([a, b], i) => {
                    const two = [three[a], three[b]], seats = two.map(x => x.id === null ? null : x.seat);
                    return { ...(meet ? meet(first + n, i, two, { phase: title, since: at }) : playedMatch(`${first + n}.${i + 1}`, two.map(x => x.id), Math.max(at, ...two.map(x => x.at)), results, log, true)), round: first + n, title, part: 'R', sources: null, seats, after: seats, tags: seats.map(s => s ? s.tag : ''), out: false, skip: false };
                });
                rounds.push(list);
                const wins = names.map(id => id === null ? 0 : list.filter(m => m.through === id).length), best = wins.indexOf(2), done = list.every(m => m.side >= 0);
                if (best >= 0 && !third) list.filter(m => !m.result).forEach(m => { m.skip = true; m.known = false; });
                const called = id => { const m = list.findLast(m => m.ids.includes(id)); return m.sides[m.ids.indexOf(id)]; };
                list[0].points = names.flatMap((id, i) => id === null ? [] : [[called(id), 2 * wins[i]]]);   // two of them can already play while the third is not known
                Object.assign(list[0], best < 0 ? { champion: null } : { champion: called(names[best]), championId: names[best] }, { last: done && best >= 0 ? called(names[wins.indexOf(0)]) : null });
                if (best >= 0 || !done) return rounds;
            }
        }
