        // ============================================================
        // BRACKETS AFTER A GROUP STAGE: players who come from the same group are kept apart in round one
        // ============================================================
        // "apart" holds one letter per player, seeds first and then the signups in list order: the group they come from, or "-" for none.
        // It is part of the draw policy fingerprint. Every bracket without such a first-round match is equally likely.
        const APART_TRIES = 1e6;   // the hardest group stage that this page can make needs about 55,000 on average, and usual ones about 6
        const rivals = (a, b) => a === b && a !== '-' && a !== undefined;
        const cleanApart = v => { const s = String(v ?? '').replace(/\s+/g, '').toUpperCase(); return /^[A-P-]+$/.test(s) ? s : ''; };
        // The letters a draw is made with, or nothing if it keeps nobody apart. Version 1, round robins and Bo3 brackets never do.
        const apartOf = opts => isRanked(opts) || isBo3(opts) || isGauntlet(opts) || versionOf(opts) < 2 ? '' : cleanApart(opts.apart);
        // Written in fives, so it can be counted: "ABCD BCDAD A"
        const apartText = (apart, seeded) => [apart.slice(0, seeded), ...(apart.slice(seeded).match(/.{1,5}/g) || [])].filter(Boolean).join(' ');

        // First-round matches between two entrants, as pairs of slots, and the slots that have a bye. Both from the top of the bracket down.
        function firstRound(entrants, slotOrder) {
            const matches = [], byes = [];
            for (let i = 0; i < slotOrder.length; i += 2) {
                const both = [slotOrder[i], slotOrder[i + 1]], real = both.filter(s => s <= entrants);
                if (real.length === 2) matches.push(both); else byes.push(...real);
            }
            return { matches, byes };
        }

        // In how many ways the players can be put into the open slots so that no two of a group meet in round one. Counts all ways, takes off those with
        // one such match, adds back those with two, and so on (inclusion and exclusion).
        let lastWays = {};   // the page asks for the same count several times in a row
        function apartWays(seededLetters, letters, slotOrder) {
            const key = [seededLetters.join(''), letters.join(''), slotOrder.join()].join('|');
            if (lastWays.key !== key) lastWays = { key, ways: countApart(seededLetters, letters, slotOrder) };
            return lastWays.ways;
        }
        function countApart(seededLetters, letters, slotOrder) {
            const S = seededLetters.length, N = letters.length, { matches } = firstRound(S + N, slotOrder), bySeed = {}, size = {};
            let open = 0;   // matches between two players who are not seeded
            for (const pair of matches) {
                const [a, b] = [...pair].sort((x, y) => x - y);
                if (b <= S) { if (rivals(seededLetters[a - 1], seededLetters[b - 1])) return 0n; }
                else if (a <= S) bySeed[seededLetters[a - 1]] = (bySeed[seededLetters[a - 1]] || 0) + 1;
                else open++;
            }
            letters.forEach(l => { if (l !== '-') size[l] = (size[l] || 0) + 1; });
            const falling = (n, k) => { let f = 1n; for (let i = 0; i < k; i++) f *= BigInt(n - i); return f; };
            let ways = new Map([['0,0', 1n]]);   // [rivals against a seed, rivals against each other] so far
            for (const [l, n] of Object.entries(size)) {
                const next = new Map(), seeds = bySeed[l] || 0;
                for (const [key, w] of ways) {
                    const [a, b] = key.split(',').map(Number);
                    for (let x = 0; x <= Math.min(seeds, n); x++) for (let y = 0; x + 2 * y <= n && b + y <= open; y++) {
                        const k = `${a + x},${b + y}`;
                        next.set(k, (next.get(k) || 0n) + w * choose(seeds, x) * falling(n, x + 2 * y) * choose(b + y, y));
                    }
                }
                ways = next;
            }
            let total = 0n;
            for (const [key, w] of ways) { const [a, b] = key.split(',').map(Number); total += ((a + b) % 2 ? -1n : 1n) * w * choose(open, b) * factorial(N - a - 2 * b); }
            return total;
        }

        // Whether the settings on the Generate tab leave no way to keep the groups apart
        function apartProblem(opts, seeded, unseeded) {
            if (!apartOf(opts)) return '';
            let plan;
            try { plan = opts.pad === false ? { admitted: unseeded, bracketSize: seeded + unseeded + (seeded + unseeded) % 2 } : bracketPlan(seeded, unseeded, opts.byeCap, isThree(opts)); } catch (e) { return ''; }
            if (plan.admitted < unseeded) return 'With these settings not everyone from the groups gets in. Choose the bye limit 50% [-1].';
            const letters = [...apartOf(opts)], order = opts.pad === false ? generateFoldOrder(plan.bracketSize) : generateBracketOrder(plan.bracketSize);
            return apartWays(letters.slice(0, seeded), letters.slice(seeded), order) ? '' : 'Players from the same group cannot be kept apart in round one with this list.';
        }

        // Fills the first-round matches from the top down, each open slot with a random player of those left. As soon as two players of one group are in the same match,
        // it starts again. Returns the players in slot order. If it cannot be done, the players are placed without this rule.
        async function placeApart(randomness, seededLetters, players, slotOrder) {
            const S = seededLetters.length, { matches, byes } = firstRound(S + players.length, slotOrder), pick = randomStream(randomness, 'slots', 'kept apart');
            const possible = apartWays(seededLetters, players.map(p => p.letter), slotOrder) > 0n;
            for (let tries = 1; ; tries++) {
                const rest = [...players], at = [], strict = possible && tries <= APART_TRIES;
                const fill = async slot => { if (slot > S) at[slot - S - 1] = rest.splice(await pick(rest.length), 1)[0]; return slot > S ? at[slot - S - 1].letter : seededLetters[slot - 1]; };
                let met = false;
                for (const [a, b] of matches) if (rivals(await fill(a), await fill(b)) && strict) { met = true; break; }
                if (met) continue;
                for (const slot of byes) await fill(slot);
                return at;
            }
        }
