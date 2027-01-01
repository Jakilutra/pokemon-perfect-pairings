
        // ============================================================
        // DRAWING AN ORDER: a list in a random order, such as a draft order or a giveaway. No matches, but the same posts and checks as any other draw.
        // ============================================================
        const isOrder = opts => opts?.format === 'order';
        const isBare = opts => isGauntlet(opts) || isOrder(opts);   // the list says everything, so there are no settings
        const MAX_ORDER = 2000;
        const orderProblem = (seeded, n) => seeded ? 'An order has no seeds. Put everyone in the list of unseeded players.' : n > MAX_ORDER ? `An order can have up to ${MAX_ORDER.toLocaleString('en-GB')} names.` : '';
        // By a hash of their own, lowest first
        async function computeOrder(seed, seededPlayers, names, opts) {
            const problem = orderProblem(seededPlayers.length, names.length);
            if (problem) throw new Error(problem);
            const placed = (await Promise.all(names.map(async name => { const input = `order|${seed}|${name}`; return { name, input, hash: await sha256Hex(input) }; }))).sort(byHash);
            return { pairs: [], order: placed.map(p => p.name), matches: placed.map((p, i) => orderLine(p.name, i, opts.at && 'post')), proof: [], streams: placed.map((p, i) => ({ ...p, status: `Number ${i + 1}` })), substitutes: [], admittedUnseeded: placed.map(p => p.name), bracketSize: names.length };
        }
        const orderLine = (name, i, at) => `${i + 1}. ${atSign(name, at)}${name}`;
        // Any way a host may write a line, with or without the number and "@"
        const orderVariants = (name, i) => [true, 'post', false].flatMap(at => [`${i + 1}. `, `${i + 1}) `, ''].map(number => canon(`${number}${atSign(name, at)}${name}`)));

        // ============================================================
        // A TIER FOR EVERY ROUND, such as RBY, GSC, ADV: in the order of the list, or in an order that is drawn
        // ============================================================
        // The list is committed with the draw. After its last tier it starts again with the first.
        const MAX_TIERS = 30, cleanTiers = raw => cleanLabels(raw, MAX_TIERS);
        const canHaveTiers = opts => !hasTeams(opts) && !isOrder(opts);   // the players of a team can have a tier each, see "Positions"
        const hasTiers = opts => canHaveTiers(opts) && cleanTiers(opts?.tiers).length > 0;
        const tierLines = opts => hasTiers(opts) ? [`tiers=${cleanTiers(opts.tiers).join(', ')}`, ...(opts.tierDraw ? ['tierOrder=drawn'] : [])] : [];
        const TIERS_SET = 'one for each round, in this order', TIERS_DRAWN = 'one for each round, in an order that is drawn', ONE_TIER = 'every round';
        const oneTier = opts => cleanTiers(opts.tiers).length === 1 && !opts.tierDraw, tierLabel = opts => oneTier(opts) ? 'Tier' : 'Tiers';
        const tiersText = opts => `${cleanTiers(opts.tiers).join(', ')} (${oneTier(opts) ? ONE_TIER : opts.tierDraw ? TIERS_DRAWN : TIERS_SET})`;
        // The order they are played in, and the row for the table of hashes if it was drawn
        async function drawTiers(seed, opts) {
            const list = cleanTiers(opts.tiers);
            if (!opts.tierDraw) return { tiers: list, rows: [] };
            const input = streamText(seed, 'order', 0, 'tiers');
            return { tiers: await shuffled(list, randomStream(seed, 'order', 'tiers')), rows: [{ name: '(tiers)', input, hash: await sha256Hex(input), status: 'Random numbers: the order of the tiers' }] };
        }
        // Which tier a round of a bracket has, counted from 0. The third-place match has the one of the final, and whatever is played again keeps its own.
        function tierIndex(kind, rounds, m) {
            const final = k => rounds.findIndex(k);
            if (isBo3Kind(kind) && isThreeKind(kind) && m.title.startsWith(THREE_FINAL)) return final(r => r[0].part === 'R') / 2;   // every round before it is two in the list
            if (isBo3Kind(kind)) return Math.ceil(m.round / 2) - 1 - (m.forThird ? 1 : 0);
            if (m.part === 'P') return m.round - 2;
            if (m.part === 'S') return final(r => r[0].part === 'F');
            return isThreeKind(kind) && m.title.startsWith(THREE_FINAL) ? final(r => r[0].title.startsWith(THREE_FINAL)) : m.round - 1;
        }
        // With one tier for everything there is nothing to tell apart, so it stands once with the draw and not at every round
        const tierNumber = (tiers, i) => tiers?.length > 1 ? tiers[i % tiers.length] : '';
        const onlyTier = d => hasTiers(d) && oneTier(d) ? cleanTiers(d.tiers)[0] : '';
        const withTier = (text, tier) => tier ? `${text}, ${tier}` : text;
        // The tier of a match on the Results tab
        const tierOf = (state, m) => !lastDraw?.tierOrder?.length ? '' : tierNumber(lastDraw.tierOrder, state.groups ? m.round - 1 : state.knockout ? tierIndex(state.knockout, state.rounds, m) : 0);
