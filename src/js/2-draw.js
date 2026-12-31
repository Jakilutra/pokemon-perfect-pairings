        // Plain character order. localeCompare follows the device's language (Danish puts "aa" after "z"), which changed draws.
        const byHash = (a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0);

        function parsePlayers(raw) {
            return raw.split(/\r?\n/).map(s => s.replace(/\u200B/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
        }

        // ignoreAt: treat "@Bob" and "Bob" as one player. Only when making a draw, so the Verify tab accepts whatever was published
        function findDuplicateNames(seeded, unseeded, ignoreAt = false) {
            const seen = new Set();
            const dupes = new Set();
            for (const name of [...seeded, ...unseeded]) {
                // Invisible characters and alternative Unicode spellings do not make a second player. Hashes still use the name as typed.
                const key = name.normalize('NFC').replace(/[\u00AD\u180E\u200B-\u200F\u2060-\u2064\uFEFF]/g, '').toLowerCase().replace(ignoreAt ? /^@\s*/ : /^$/, '');
                if (seen.has(key)) dupes.add(name);
                else seen.add(key);
            }
            return Array.from(dupes);
        }

        function generateBracketOrder(bracketSize, end = bracketSize % 3 ? 2 : 3) {
            let order = Array.from({ length: end }, (_, i) => i + 1);   // a bracket that stops with more players has that many x 2^n slots
            while (order.length < bracketSize) {
                const nextSize = order.length * 2;
                const next = [];
                for (const seed of order) {
                    next.push(seed);
                    next.push(nextSize + 1 - seed);
                }
                order = next;
            }
            return order;
        }

        // Not padded: 1 plays last, 2 plays second-last, and so on
        function generateFoldOrder(size) {
            const order = [];
            for (let i = 1; i <= size / 2; i++) order.push(i, size + 1 - i);
            return order;
        }

        // Some hosts number their lines ("Match 1: Ann vs Bob"). The number goes, unless it is part of a player's name ("match 1: x"):
        // then taking it off could turn one player into another.
        function normalizeClaimedPairings(raw, names = []) {
            const plain = t => canon(t.toLowerCase()), numbered = names.filter(n => /^match ?\d+ ?:/i.test(n)).map(n => plain(n) + ' vs ');
            return raw
                .split(/\r?\n/)
                .map(line => line.replace(/\u200B/g, '').replace(/\s+/g, ' ').trim())
                .filter(Boolean)
                .map(line => numbered.some(n => plain(line).startsWith(n)) ? line : line.replace(/^match ?\d+ ?: ?/i, ''));
        }

        async function sha256Hex(message) {
            const data = new TextEncoder().encode(message);
            const hashBuffer = await crypto.subtle.digest('SHA-256', data);
            return Array.from(new Uint8Array(hashBuffer))
                .map(b => b.toString(16).padStart(2, '0'))
                .join('');
        }

        // Who gets in when there are "count" places: the First-Come-First-Serve share in signup order, then the lowest hashes. Shared by both formats.
        async function hashUnseeded(seed, unseededPlayers) {
            const hashed = await Promise.all(unseededPlayers.map(async (name, index) => {
                const input = `${seed}|${name}`;
                return { name, index, input, hash: await sha256Hex(input) };
            }));
            return hashed.sort(byHash);
        }
        function admitUnseeded(unseededHashed, count, share) {
            const fcfs = Math.max(0, Math.min(1, Number(share ?? 0)));
            const fcfsCount = Math.floor(count * fcfs + 1e-9);
            const byInput = [...unseededHashed].sort((a, b) => a.index - b.index);
            const guaranteed = byInput.slice(0, fcfsCount);
            const remainingSlots = count - guaranteed.length;
            const randomPool = byInput.slice(fcfsCount).sort((a, b) => byHash(a, b));
            const randomSelected = randomPool.slice(0, remainingSlots);
            const admitted = [...guaranteed, ...randomSelected];
            const admittedSet = new Set(admitted.map(p => p.name));
            const substitutePool = fcfs >= 1
                ? byInput.slice(fcfsCount) // With 100% FCFS, the waiting list also follows signup order.
                : randomPool.slice(remainingSlots); // Otherwise, non-FCFS substitutes follow their hash ranking.
            const substituteSet = new Set(substitutePool.map(p => p.name));
            // Proof rows are listed in hash order; the status column shows how each player was admitted.
            const proof = unseededHashed.map(p => ({ name: p.name, input: p.input, hash: p.hash,
                status: admittedSet.has(p.name) ? (guaranteed.includes(p) ? 'Admitted (First-Come-First-Serve)' : 'Admitted (SHA-256)')
                    : substituteSet.has(p.name) ? (fcfs >= 1 ? 'Substitute (First-Come-First-Serve priority)' : 'Substitute (SHA-256 priority)') : 'Substitute' }));
            return { admitted, substitutes: substitutePool.map(p => p.name), proof };
        }

        // How many unseeded players fit in a padded bracket without going over the bye limit
        // end: how many players are left at the end, 2 for a bracket with a final. least: the fewest slots it can have
        function bracketPlan(seededCount, unseededCount, cap = 'half-minus-one', end = 2, least = 2) {
            const maxAllowedByes = size => cap === 'half-minus-one'
                ? Math.floor(size / 2) - 1
                : Math.floor(size * Number(cap) + 1e-9);
            for (let count = unseededCount; count >= 0; count--) {
                const entrants = seededCount + count;
                let size = least;
                while (size < entrants) size *= 2;
                if (size - entrants <= maxAllowedByes(size)) return { admitted: count, bracketSize: size };
            }
            if (least > 2 && end !== 3) throw new Error(`A bracket that stops with ${end} players left has ${2 * end}, ${4 * end} or another ${end} × 2ⁿ slots, and the selected bye limit leaves too few byes for this list. Choose a higher bye limit. It needs at least ${end + 1} players.`);
            if (end === 3) throw new Error('A three-way final has 6, 12, 24 or another 3 × 2ⁿ slots, and the selected bye limit leaves too few byes for this list. Choose a higher bye limit. It needs at least 4 players.');
            throw new Error('The selected bye limit cannot be met with the current seeded players. Reduce the number of seeds or choose a higher bye limit.');
        }

        const planOf = (seeded, unseeded, opts) => bracketPlan(seeded, unseeded, opts.byeCap, endOf(opts), isThree(opts) || isLeft(opts) ? 2 * endOf(opts) : 2);

        async function computeDeterministicPairings(seed, seededPlayers, unseededPlayers, opts = {}) {
            const draw = await computeDraw(seed, seededPlayers, unseededPlayers, opts);
            if (!hasTiers(opts)) return draw;
            const { tiers, rows } = await drawTiers(seed, opts);
            return { ...draw, tiers, streams: [...(draw.streams || []), ...rows] };
        }
        async function computeDraw(seed, seededPlayers, unseededPlayers, opts) {
            if (isOrder(opts)) return computeOrder(seed, seededPlayers, unseededPlayers, opts);
            if (isSwiss(opts)) return computeSwiss(seed, seededPlayers, unseededPlayers, opts);
            if (isGauntlet(opts)) return computeGauntlet(seed, seededPlayers, unseededPlayers, opts);
            if (isRR(opts)) return computeRoundRobin(seed, seededPlayers, unseededPlayers, opts);
            const pad = opts.pad !== false || isDouble(opts) || isBo3(opts) || isTeams(opts), at = !!opts.at, tags = opts.tags !== false;
            if (isTeamBracket(opts)) { const problem = teamsProblem([...seededPlayers, ...unseededPlayers]); if (problem) throw new Error(problem); }
            const proof = [];
            seededPlayers.forEach(name => proof.push({ name, input: '(seeded)', hash: '— (fixed seed order)' }));

            const unseededHashed = await hashUnseeded(seed, unseededPlayers);

            // Version 1 placed players by the hash that also decided who got in. With some places reserved for early signups and others won by a low hash,
            // the winners were then placed ahead of the early signups. Version 2 places by a second hash, so how a player got in says nothing about their slot.
            const apart = apartOf(opts);
            if (apart && apart.length !== seededPlayers.length + unseededPlayers.length) throw new Error(`Keeping groups apart needs one group letter for every player: ${seededPlayers.length + unseededPlayers.length}, not ${apart.length}.`);
            const placement = versionOf(opts) < 2 || apart ? null : new Map(await Promise.all(unseededPlayers.map(async name => {
                const input = `bracket|${seed}|${name}`;
                return [name, { name, input, hash: await sha256Hex(input) }];
            })));
            const place = players => players.sort((a, b) => placement ? byHash(placement.get(a.name), placement.get(b.name)) : byHash(a, b));

            let admitted = [...unseededHashed];
            let substitutes = [];
            let bracketSize = 2;
            if (pad) {
                const plan = planOf(seededPlayers.length, unseededPlayers.length, opts);
                bracketSize = plan.bracketSize;
                const entry = admitUnseeded(unseededHashed, plan.admitted, opts.fcfs);
                admitted = place(entry.admitted);
                substitutes = entry.substitutes;
                proof.push(...entry.proof);
            } else {
                admitted = place([...unseededHashed]);
                proof.push(...unseededHashed.map(p => ({ name: p.name, input: p.input, hash: p.hash })));
            }

            const totalPlayers = seededPlayers.length + admitted.length;
            if (isDouble(opts) && totalPlayers < 3) throw new Error(`Double elimination needs at least 3 ${isTeamDouble(opts) ? 'teams' : 'players'} who get in.`);
            if (!pad) bracketSize = Math.max(2, totalPlayers + (totalPlayers % 2));
            const slotOrder = pad ? generateBracketOrder(bracketSize, endOf(opts)) : generateFoldOrder(bracketSize);
            // Keeping groups apart starts from signup order, and draws the slots from random numbers like those of a round robin
            if (apart) admitted = await placeApart(seed, [...apart.slice(0, seededPlayers.length)],
                admitted.sort((a, b) => a.index - b.index).map(p => ({ ...p, letter: apart[seededPlayers.length + p.index] })), slotOrder);
            const orderedPlayers = [...seededPlayers, ...admitted.map(p => p.name)];
            const padded = [...orderedPlayers];
            while (padded.length < bracketSize) padded.push(`~BYE ${bracketSize - padded.length}`);

            const matches = [], pairs = [];
            for (let i = 0; i < slotOrder.length; i += 2) {
                const p1 = padded[slotOrder[i] - 1], p2 = padded[slotOrder[i + 1] - 1];
                matches.push(formatMatch(p1, p2, slotOrder[i], slotOrder[i + 1], tags, true, at && 'post'));
                pairs.push([p1, p2, slotOrder[i], slotOrder[i + 1]]);
            }
            // Everyone's second opponent, in the same order as the first
            const second = isBo3(opts) ? pairs.map(([p1, , r1]) => { const r2 = secondOpponent(r1, bracketSize); return [p1, padded[r2 - 1], r1, r2]; }) : null;
            if (second) matches.push(...second.map(([p1, p2, r1, r2]) => formatMatch(p1, p2, r1, r2, tags, true, at && 'post')));
            const both = second ? [...pairs, ...second] : pairs, posted = isTeamBracket(opts) ? teamPairs(both) : both;   // what the lines in the post stand for
            if (isTeamBracket(opts)) matches.splice(0, matches.length, ...posted.map(([p1, p2, r1, r2]) => formatMatch(p1, p2, r1, r2, tags, true, !r1 && at && 'post')));
            // Shown under the proof table: the second hash of everyone who plays, in slot order
            const streams = placement ? admitted.map((p, i) => ({ ...placement.get(p.name), status: `Placed in slot ${seededPlayers.length + i + 1}` })) : [];
            if (apart) { const input = streamText(seed, 'slots', 0, 'kept apart'); streams.push({ name: '(everyone who is not seeded)', input, hash: await sha256Hex(input), status: 'Random numbers: who goes in which slot' }); }
            return { matches, pairs, second, posted, proof, streams, substitutes, admittedUnseeded: admitted.map(p => p.name), bracketSize };
        }

