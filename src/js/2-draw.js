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

        function generateBracketOrder(bracketSize) {
            let order = [1, 2];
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

        function normalizeClaimedPairings(raw) {
            return raw
                .split(/\r?\n/)
                .map(line => line.replace(/\u200B/g, '').trim())
                .filter(Boolean)
                .map(line => line.replace(/\s+/g, ' ')
                    .replace(/^match ?\d+ ?: ?/i, ''));
        }

        async function sha256Hex(message) {
            const data = new TextEncoder().encode(message);
            const hashBuffer = await crypto.subtle.digest('SHA-256', data);
            return Array.from(new Uint8Array(hashBuffer))
                .map(b => b.toString(16).padStart(2, '0'))
                .join('');
        }

        async function computeDeterministicPairings(seed, seededPlayers, unseededPlayers, opts = {}) {
            const pad = opts.pad !== false, at = !!opts.at, tags = opts.tags !== false;
            const proof = [];
            seededPlayers.forEach(name => proof.push({ name, input: '(seeded)', hash: '— (fixed seed order)' }));

            const unseededHashed = await Promise.all(unseededPlayers.map(async (name, index) => {
                const input = `${seed}|${name}`;
                return { name, index, input, hash: await sha256Hex(input) };
            }));
            unseededHashed.sort((a, b) => byHash(a, b));

            let admitted = [...unseededHashed];
            let substitutes = [];
            let bracketSize = 2;
            if (pad) {
                const cap = opts.byeCap ?? 'half-minus-one';
                const maxAllowedByes = size => cap === 'half-minus-one'
                    ? Math.floor(size / 2) - 1
                    : Math.floor(size * Number(cap) + 1e-9);
                let selectedCount = -1;
                for (let count = unseededPlayers.length; count >= 0; count--) {
                    const entrants = seededPlayers.length + count;
                    let size = 2;
                    while (size < entrants) size *= 2;
                    if (size - entrants <= maxAllowedByes(size)) { selectedCount = count; bracketSize = size; break; }
                }
                if (selectedCount < 0) throw new Error('The selected bye limit cannot be met with the current seeded players. Reduce the number of seeds or choose a higher bye limit.');

                const fcfs = Math.max(0, Math.min(1, Number(opts.fcfs ?? 0)));
                const fcfsCount = Math.floor(selectedCount * fcfs + 1e-9);
                const byInput = [...unseededHashed].sort((a, b) => a.index - b.index);
                const guaranteed = byInput.slice(0, fcfsCount);
                const remainingSlots = selectedCount - guaranteed.length;
                const randomPool = byInput.slice(fcfsCount).sort((a, b) => byHash(a, b));
                const randomSelected = randomPool.slice(0, remainingSlots);
                admitted = [...guaranteed, ...randomSelected];
                // FCFS / hash decide who gets in; bracket placement is then decided by hash alone,
                // so signup order never buys a better slot or a bye.
                admitted.sort((a, b) => byHash(a, b));
                const admittedSet = new Set(admitted.map(p => p.name));
                const substitutePool = fcfs >= 1
                    ? byInput.slice(fcfsCount) // With 100% FCFS, the waiting list also follows signup order.
                    : randomPool.slice(remainingSlots); // Otherwise, non-FCFS substitutes follow their hash ranking.
                substitutes = substitutePool.map(p => p.name);
                const substituteSet = new Set(substitutePool.map(p => p.name));
                // Proof rows are listed in hash order; the status column shows how each player was admitted.
                proof.push(...unseededHashed.map(p => ({ name: p.name, input: p.input, hash: p.hash,
                    status: admittedSet.has(p.name) ? (guaranteed.includes(p) ? 'Admitted (First-Come-First-Serve)' : 'Admitted (SHA-256)')
                        : substituteSet.has(p.name) ? (fcfs >= 1 ? 'Substitute (First-Come-First-Serve priority)' : 'Substitute (SHA-256 priority)') : 'Substitute' })));
            } else {
                admitted = [...unseededHashed];
                proof.push(...unseededHashed.map(p => ({ name: p.name, input: p.input, hash: p.hash })));
            }

            const orderedPlayers = [...seededPlayers, ...admitted.map(p => p.name)];
            const totalPlayers = orderedPlayers.length;
            if (!pad) bracketSize = Math.max(2, totalPlayers + (totalPlayers % 2));
            const padded = [...orderedPlayers];
            while (padded.length < bracketSize) padded.push(`~BYE ${bracketSize - padded.length}`);

            const slotOrder = pad ? generateBracketOrder(bracketSize) : generateFoldOrder(bracketSize);
            const matches = [], pairs = [];
            for (let i = 0; i < slotOrder.length; i += 2) {
                const p1 = padded[slotOrder[i] - 1], p2 = padded[slotOrder[i + 1] - 1];
                matches.push(formatMatch(p1, p2, slotOrder[i], slotOrder[i + 1], tags, true, at && 'post'));
                pairs.push([p1, p2, slotOrder[i], slotOrder[i + 1]]);
            }
            return { matches, pairs, proof, substitutes, admittedUnseeded: admitted.map(p => p.name), bracketSize };
        }

