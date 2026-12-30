        // ============================================================
        // BRACKETS AFTER A GROUP STAGE: players who come from the same group are kept apart in round one
        // ============================================================
        // "apart" holds one letter per player, seeds first and then the signups in list order: the group they come from, or "-" for none.
        // It is part of the draw policy fingerprint. Every bracket without such a first-round match is equally likely.
        const APART_TRIES = 1e6;   // the hardest group stage that this page can make needs about 55,000 on average, and usual ones about 6
        const rivals = (a, b) => a === b && a !== '-' && a !== undefined;
        const cleanApart = v => { const s = String(v ?? '').replace(/\s+/g, '').toUpperCase(); return /^[A-P-]+$/.test(s) ? s : ''; };
        // The letters a draw is made with, or nothing if it keeps nobody apart. Version 1, round robins and Bo3 brackets never do.
        const apartOf = opts => isSwiss(opts) || isBo3(opts) || isGauntlet(opts) || isTeamDiv(opts) || versionOf(opts) < 2 ? '' : cleanApart(opts.apart);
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
            if (isRR(opts)) return groupsApartProblem([...apartOf(opts)], seeded, unseeded, opts);
            let plan;
            try { plan = opts.pad === false ? { admitted: unseeded, bracketSize: seeded + unseeded + (seeded + unseeded) % 2 } : planOf(seeded, unseeded, opts); } catch (e) { return ''; }
            if (plan.admitted < unseeded) return 'With these settings not everyone from the groups gets in. Choose the bye limit 50% [-1].';
            const letters = [...apartOf(opts)], order = opts.pad === false ? generateFoldOrder(plan.bracketSize) : generateBracketOrder(plan.bracketSize, endOf(opts));
            return apartWays(letters.slice(0, seeded), letters.slice(seeded), order) ? '' : 'Players from the same group cannot be kept apart in round one with this list.';
        }

        // ---- in the groups of a second stage ----
        // Players from the same group go to different new groups. With more of them than there are groups, they are spread as evenly as that allows.
        // The groups are drawn like any others, and drawn again whenever they break this, so every way to do it is as likely as in an ordinary draw that happens to fit.
        const GROUP_TRIES = 1e5;
        // The most players of one letter that a new group may have
        const mostOf = (letters, groups) => { const n = {}; letters.forEach(l => { if (l !== '-') n[l] = (n[l] || 0) + 1; }); return Object.fromEntries(Object.entries(n).map(([l, k]) => [l, Math.ceil(k / groups)])); };
        // Puts one more row into the groups. false: somebody is in a group with too many of their own
        function fitsRow(row, counts, most) {
            return row.every((l, g) => l === '-' || (counts[g][l] = (counts[g][l] || 0) + 1) <= most[l]);
        }
        // Whether such groups come up often enough to be drawn like that, by trying it out. No draw depends on this, so it uses numbers of its own.
        let lastTried = {};
        function groupsApartProblem(letters, seeded, unseeded, opts) {
            let plan; try { plan = groupPlan(seeded, unseeded, opts); } catch (e) { return ''; }
            if (plan.admitted < unseeded) return 'With these settings not everyone gets in. Choose more or larger groups.';
            const key = [letters.join(''), seeded, plan.groups].join('|');
            if (lastTried.key !== key) {
                let x = 1, found = 0; const G = plan.groups, most = mostOf(letters, G), pick = m => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor(x / 2 ** 32 * m); };
                const mix = list => { for (let i = list.length - 1; i > 0; i--) { const j = pick(i + 1); [list[i], list[j]] = [list[j], list[i]]; } return list; };
                for (let t = 0; t < 4000 && found < 3; t++) {
                    const line = [...letters.slice(0, seeded), ...mix(letters.slice(seeded))], counts = Array.from({ length: G }, () => ({}));
                    let ok = true;
                    for (let i = 0; ok && i < line.length; i += G) ok = fitsRow(mix(line.slice(i, i + G)), counts, most);
                    if (ok) found++;
                }
                lastTried = { key, found };
            }
            return lastTried.found >= 3 ? '' : 'With this many players from each group, hardly any draw keeps them apart. Choose another number of groups, or do not keep them apart.';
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
