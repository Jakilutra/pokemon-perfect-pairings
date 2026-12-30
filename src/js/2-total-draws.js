
        // ============================================================
        // HOW MANY DRAWS ARE POSSIBLE, from combinations (order ignored) up to permutations (every line in order)
        // ============================================================
        // Ways to split all matches between n players into rounds, order of rounds ignored: the 1-factorizations of a complete graph (OEIS A000438).
        // Nobody has the exact numbers from 16 on. 16 and 18 are the published estimates (Dinitz, Garnick and McKay), 20 is our own by the same kind of sampling.
        const TIMETABLES = { 2: 1n, 4: 1n, 6: 6n, 8: 6240n, 10: 1225566720n, 12: 252282619805368320n, 14: 98758655816833727741338583040n,
            16: 148n * 10n ** 42n, 18: 152n * 10n ** 61n, 20: 176n * 10n ** 84n };
        const EXACT_TIMETABLES = 14;
        const factorial = n => { let f = 1n; for (let i = 2n; i <= BigInt(n); i++) f *= i; return f; };
        const choose = (n, k) => k < 0 || k > n ? 0n : factorial(n) / (factorial(k) * factorial(n - k));

        // Which signups get in, and the order of the waiting list. Both are fixed by signup order at 100% First-Come-First-Serve.
        function admissionCount(unseeded, admitted, share = 0) {
            const first = Math.floor(admitted * Number(share) + 1e-9), pool = unseeded - first, random = admitted - first;
            return Number(share) >= 1 ? { who: 1n, waiting: 1n } : { who: choose(pool, random), waiting: factorial(pool - random) };
        }

        function roundRobinCounts(seeded, unseeded, opts) {
            if (apartOf(opts)) throw new Error('Not counted when players are kept apart');
            if (isTeamDiv(opts)) throw new Error('Not counted: different numbers can give the same groups');
            const plan = groupPlan(seeded, unseeded, opts), { groups: G, sizes, places } = plan;
            const { who, waiting } = admissionCount(unseeded, plan.admitted, opts.fcfs);
            const base = Math.floor(places / G), big = places % G;             // "big" groups have base + 1 players
            const seedRows = Math.floor(seeded / G), extra = seeded % G;       // every group gets seedRows seeds, "extra" groups get one more
            let split = 0n;
            for (let j = Math.max(0, extra - (G - big)); j <= Math.min(big, extra); j++) {   // j of those extra seeds are in big groups
                if (seedRows >= base && j < extra) continue;                                 // no room for one in a small group
                const rest = (size, count) => count ? factorial(size) ** BigInt(count) : 1n;
                split += choose(big, j) * choose(G - big, extra - j) * factorial(extra) * factorial(plan.admitted)
                    / (rest(base - seedRows, j) * rest(base + 1 - seedRows, big - j) * rest(base - seedRows - 1, extra - j) * rest(base - seedRows, G - big - (extra - j)));
            }
            const lettered = split * factorial(G) ** BigInt(seedRows), letters = factorial(big) * factorial(G - big);
            const each = f => sizes.reduce((product, n) => product * f(n), 1n);
            const inRound = f => each(n => f(Math.floor(n / 2)) ** BigInt(plan.roundsIn(n)));   // for the matches of every round
            return countSteps([
                who > 1n && ['Who gets in', 'Which signups win the places that are not reserved.', who],
                ['Groups', 'Who is grouped with whom, before the groups get their letters.', lettered / letters, 'Combinations so far'],
                G > 1 && ['Group letters', 'Which group is A, B, C and so on.', letters],
                ['1-factorizations', 'Which matches are played in the same round.', each(n => TIMETABLES[n + n % 2]), null, sizes[0] > EXACT_TIMETABLES],
                ['Order of the rounds', `Which of those comes first, second and so on.${sizes.some(n => n % 2) ? ' In odd groups the rounds that are shown are made from these.' : ''}`, each(n => factorial(plan.roundsIn(n))), 'Different schedules so far'],
                ['Order of the matches', 'How each round is listed.', inRound(factorial)],
                ['Order of the names', 'Which player of each match is written first.', inRound(m => 2n ** BigInt(m))],
                waiting > 1n && ['Order of the substitutes', 'Who is first in line for a free place.', waiting]
            ]);
        }

        // Rows of [name, note, how many ways, what the running total is called at that point, whether the number is an estimate].
        // Every row is multiplied by the next, so together they give the permutations.
        function countSteps(rows) {
            let total = 1n, estimated = false;
            const steps = rows.filter(Boolean).map(([name, note, ways, milestone, guess]) => {
                total *= ways; estimated ||= !!guess;
                return { name, note, ways, guess: !!guess, total, estimated, milestone };
            });
            return { steps, total, estimated };
        }

        function bracketCounts(seeded, unseeded, opts) {
            // The last two places can be swapped without a change to the matches, unless a seed has one of them
            if (isOrder(opts)) return orderProblem(seeded, unseeded) ? null : countSteps([['The order', 'Every way to put the list in order.', factorial(unseeded)]]);
            if (isGauntlet(opts)) return countSteps([
                ['The order', 'Who starts, and who comes in after them.', factorial(unseeded) / (unseeded > 1 ? 2n : 1n), 'Different gauntlets so far'],
                unseeded > 1 && ['Order of the first two', 'Who is written first in the first match.', 2n]
            ]);
            const pad = opts.pad !== false;
            const { admitted, bracketSize } = pad ? planOf(seeded, unseeded, opts)
                : { admitted: unseeded, bracketSize: Math.max(2, seeded + unseeded + (seeded + unseeded) % 2) };
            const { who, waiting } = pad ? admissionCount(unseeded, admitted, opts.fcfs) : { who: 1n, waiting: 1n };
            const entrants = seeded + admitted, order = pad ? generateBracketOrder(bracketSize, endOf(opts)) : generateFoldOrder(bracketSize);
            const letters = apartOf(opts) ? [...apartOf(opts)] : null;
            if (letters && admitted < unseeded) throw new Error('It depends on who gets in');   // the groups of those who play are not known yet
            // The seed that somebody gets decides both opponents, and the way through the bracket
            if (isBo3(opts)) return countSteps([
                who > 1n && ['Who gets in', 'Which signups win the places that are not reserved.', who],
                ['Who gets which seed', 'A seed decides both opponents in the first round, and who can come after them.', factorial(admitted), 'Different brackets so far'],
                waiting > 1n && ['Order of the substitutes', 'Who is first in line for a free place.', waiting]
            ]);
            const all = letters ? apartWays(letters.slice(0, seeded), letters.slice(seeded), order) || factorial(admitted) : factorial(admitted);   // every way to fill the slots
            const kind = slot => slot <= seeded ? `seed ${slot}` : slot <= entrants ? 'player' : 'bye';
            // Swapping two halves that look alike gives the same bracket. "same" counts those swaps for a part of the bracket.
            const join = (a, b) => ({ shape: `(${[a.shape, b.shape].sort().join()})`, same: a.same * b.same * (a.shape === b.shape ? 2n : 1n) });
            let parts = order.map(slot => ({ shape: kind(slot), same: 1n }));
            const nextRound = list => list.filter((_, i) => i % 2 === 0).map((x, i) => join(x, list[2 * i + 1]));
            parts = nextRound(parts);
            const alike = {};
            parts.forEach(m => { alike[m.shape] = (alike[m.shape] || 0) + 1; });
            const matchSets = all / (parts.reduce((p, m) => p * m.same, 1n) * Object.values(alike).reduce((p, n) => p * factorial(n), 1n));
            const ends = isThree(opts) || isLeft(opts) ? endOf(opts) : 1;
            while (pad && parts.length > ends) parts = nextRound(parts);
            // The three parts of a three-way final can be swapped like halves, and so can those of a bracket that stops early
            const swaps = parts.reduce((p, x, i) => p * x.same * BigInt(parts.slice(0, i + 1).filter(y => y.shape === x.shape).length), 1n);
            const brackets = pad ? all / swaps : matchSets;
            return countSteps([
                who > 1n && ['Who gets in', 'Which signups win the places that are not reserved.', who],
                ['First-round matches', letters ? 'Who plays whom in round one, with nobody against a player from the same group.' : 'Who plays whom in round one, in any order.', matchSets, 'Combinations so far'],
                pad && bracketSize > 2 && ['Paths through the bracket', 'Which matches feed into which, and so who could meet later.', brackets / matchSets, 'Different brackets so far'],
                ['Order of the slots', 'Which half, and which side of each match, everyone is written on.', all / brackets],
                waiting > 1n && ['Order of the substitutes', 'Who is first in line for a free place.', waiting]
            ]);
        }

        // "105", "6,240" or "≈ 2.03 × 10^46"
        function bigText(n, estimated = false) {
            const digits = String(n);
            if (digits.length <= 15 && !estimated) return digits.replace(/\B(?=(\d{3})+$)/g, ',');
            let power = digits.length - 1, lead = (Number(digits.slice(0, 15)) / 10 ** (Math.min(15, digits.length) - 1)).toFixed(2);
            if (lead === '10.00') { lead = '1.00'; power++; }
            return `≈ ${lead} × 10^${power}`;
        }

        // Only for round 1. Later it depends on the points and on who already met.
        function swissCounts(seeded, count, opts) {
            if (seeded || opts.swiss.round > 1 || swissProblem(opts.swiss, count)) return null;
            let pairings = 1n;
            for (let n = count - count % 2 - 1; n > 1; n -= 2) pairings *= BigInt(n);
            const steps = [...(count % 2 ? [{ name: 'Who has the bye', note: 'One of all players.', ways: BigInt(count) }] : []), { name: 'Who meets whom', note: 'Every way to pair up the others.', ways: pairings }];
            return { steps, total: steps.reduce((x, s) => x * s.ways, 1n) };
        }

        function updateDrawCount(seeded, unseeded, opts) {
            const box = document.getElementById('draw-count');
            let counts = null;
            try { if (seeded + unseeded >= 2) counts = (isSwiss(opts) ? swissCounts : isRR(opts) ? roundRobinCounts : bracketCounts)(seeded, unseeded, opts); } catch (e) { /* these settings do not fit, which the form says elsewhere */ }
            box.classList.toggle('hidden', !counts);
            if (!counts) return;
            const make = (tag, cls, ...content) => { const el = document.createElement(tag); el.className = cls; el.append(...content); return el; };
            const number = (n, estimated) => {
                const [text, power] = bigText(n, estimated).split('^');
                return power ? make('span', 'whitespace-nowrap', text, make('sup', '', power)) : make('span', '', text);
            };
            const { steps, total, estimated } = counts;
            document.getElementById('draw-count-total').replaceChildren(number(total, estimated));
            const label = (name, note, cls = '') => make('dt', 'text-xs font-semibold text-slate-800 dark:text-slate-100 ' + cls, name, make('span', 'block font-normal text-slate-500 dark:text-slate-400', note));
            const value = 'text-sm font-semibold text-right text-pp-blue dark:text-blue-300 ', line = 'pt-2 border-t border-blue-200 dark:border-blue-900/60';
            document.getElementById('draw-count-steps').replaceChildren(...steps.flatMap((s, i) => [
                label(s.name, s.note), make('dd', value, i ? '× ' : '', number(s.ways, s.guess)),
                // The running total, where it has a name of its own
                ...(s.milestone ? [make('dd', 'col-span-2 text-xs text-right text-slate-600 dark:text-slate-300', `${s.milestone}: `, number(s.total, s.estimated))] : [])
            ]), label('Permutations', 'All the numbers above multiplied together.', line), make('dd', value + line, bigText(total, estimated).startsWith('≈') ? '' : '= ', number(total, estimated)));
            document.getElementById('draw-count-note').textContent = isSwiss(opts) ? 'All of these are equally likely.' : isRR(opts)
                ? 'Any of these can come up, and nobody is favoured: all players in a group are treated alike when its schedule is drawn.'
                    + (Math.max(...groupPlan(seeded, unseeded, opts).sizes) > 6 ? ' In groups of 7 or more, some patterns of timetable are more likely than others.' : '')
                    + (estimated ? ' Nobody knows the exact number of 1-factorizations for 15 or more players, so these use estimates.' : '')
                : '';
        }
