        // The tick box asks for a three-way final if it means fewer byes. always: one that is in the draw or the format already
        const setThree = (on, always = false) => { const box = document.getElementById('opt-three'); box.checked = on; box.dataset.always = on && always ? '1' : ''; };
        const alwaysThree = () => document.getElementById('opt-three').dataset.always === '1';
        function getOptions() {
            const format = document.getElementById('opt-format').value, pad = PADDED.includes(format) || document.getElementById('opt-pad').checked, apart = ['swiss', 'teamswiss', 'bo3', 'teambo3', 'gauntlet', 'teamgauntlet', 'teamdiv', 'order'].includes(format) ? '' : apartLetters(),
                wish = isThree({ format, pad, three: document.getElementById('opt-three').checked }), byeCap = document.getElementById('opt-bye-cap').value, fcfs = Number(document.getElementById('opt-fcfs').value),
                // It is only used if it means fewer byes, except in a draw that was posted or announced as one (setThree)
                three = wish && (alwaysThree() || threeFits(...['gen-seeded', 'gen-players'].map(id => parsePlayers(document.getElementById(id).value).length), { byeCap, fcfs })),
                left = !wish && isLeft({ format, pad, left: document.getElementById('opt-left').value }) ? leftOf(document.getElementById('opt-left').value) : 0,
                swiss = isSwiss({ format }) ? swissOptions(parsePlayers(document.getElementById('gen-players').value), swissLength(document.getElementById('opt-rounds').value), isTeamSwiss({ format })) : undefined;
            return {
                version: apart || three || left || hasTiers({ format, tiers: document.getElementById('opt-tiers').value }) || PADDED.includes(format) ? VERSION : drawVersion, swiss,
                apart, format, teamSize: hasTeams({ format }) ? teamSizeOf(['gen-seeded', 'gen-players'].flatMap(id => parsePlayers(document.getElementById(id).value))) : 0, rules: announced.text, rulesHash: announced.hash,
                groups: Number(document.getElementById('opt-groups').value),
                groupMax: Number(document.getElementById('opt-group-max').value),
                pad,
                reset: document.getElementById('opt-reset').checked,   // double elimination: a second set in the grand final if the player from the losers bracket wins the first
                three,   // the last three players play a round robin instead of a semifinal and a final
                left,   // the bracket stops when this many players are left
                playoff: isTeamLeague({ format }) && document.getElementById('opt-playoff').checked,   // what a level match between two teams leads to; it changes nothing about the draw
                byeCap, fcfs,
                tiers: canHaveTiers({ format }) ? cleanTiers(document.getElementById('opt-tiers').value).join(', ') : '', tierDraw: canHaveTiers({ format }) && document.getElementById('opt-tier-draw').checked && cleanTiers(document.getElementById('opt-tiers').value).length > 1,   // a tier for every round
                at: document.getElementById('opt-at').checked,
                tags: document.getElementById('opt-tags').checked
            };
        }
        let regenQuiet = false;

        // "[1] Adam vs Derrick [4]": the first player's slot number goes before the name, the second's after it.
        // Optional "@" goes before player names (never byes), inside the round brackets: (@Sam vs Max)
        // In a post ('post'), names that would turn into Discord's @everyone or @here go without it
        const PINGS_ALL = /^(?:everyone|here)\b/i;
        const atSign = (name, at) => at && !isBye(name) && !name.startsWith('@') && !(at === 'post' && PINGS_ALL.test(name)) ? '@' : '';
        function formatMatch(p1, p2, r1, r2, tags = true, wrap = true, at = false) {
            const open = !!r1 && !r2;   // in a gauntlet: the winner of the match before
            const nm = n => {
                const a = open && n === p2 ? '' : atSign(n, at);
                return wrap && !(open && n === p2) && needsWrap(n) ? `(${a}${n})` : `${a}${n}`;
            };
            tags = tags && !!r1;   // the players of two teams have no slots of their own
            return `${tags ? `[${r1}] ` : ''}${nm(p1)} vs ${nm(p2)}${tags && r2 ? ` [${r2}]` : ''}`;
        }

        function canon(line) {
            return line.replace(/ vs\.? /gi, ' vs ');
        }

        // Two halves meeting at the final. Drawn with its own dark colours so it looks the same on screen and as a PNG.
        function renderBracket(pairs, opts, event = {}, caption = []) {
            const view = document.getElementById('bracket-view');
            const show = !isRanked(opts) && opts.pad !== false && pairs.length > 0;
            document.getElementById('bracket-section').classList.toggle('hidden', !show);
            view.replaceChildren(...(show ? [bracketPicture(pairs, opts, event, caption).svg] : []));
        }

        // Without results only byes are known in advance: whoever has one is already in round two. Also returns where each match is, to click on.
        function bracketPicture(pairs, opts, event, caption, results = {}, log = []) {
            const kind = bracketKind(opts) || true, two = isTwoLives(kind), third = hasThird(kind) && pairs.length > 1, three = isBo3Kind(kind), teams = isTeamKind(kind), played = bracketRounds(pairs, results, kind, log, opts.lineups), solo = opts.solo ? { ...bracketSolo(played, results, log), early: !!opts.title } : null, title = opts.title ? bracketTitle(played, solo, opts.title, results, log, opts.lineups) : null, hits = [];
            const scoreOf = (m, side) => m.result ? scorePart(m.result, side) : '', scores = [...played.flat(), ...(solo ? [solo] : []), ...(title ? title.matches : [])].flatMap(m => [scoreOf(m, 0), scoreOf(m, 1)]).filter(Boolean);
            const scoreRoom = scores.length ? Math.ceil(Math.max(14, ...scores.map(t => textWidth(t, 14, 700)))) + 10 : 0;
            const line = kind === 'gauntlet', open = isLeftKind(kind), trio = isThreeKind(kind) || open, size = pairs.length * 2, rounds = Math.round(Math.log2(trio ? size / endOfKind(kind) : size)), cols = trio ? played.length + (open ? 1 : 0) : rounds * 2 - 1;
            const slot = (name, rank) => ({ name: atSign(name, opts.at && 'post') + name,
                rank: opts.tags !== false && !isBye(name) ? rank : null, bye: isBye(name) });
            const slots = new Map(pairs.flatMap(([a, b, ra, rb]) => teams ? [a, b].flatMap(l => isBye(l) ? [[l, slot(l, null)]] : teamMembers(l).map(n => [n, slot(n, null)])) : [[a, slot(a, ra)], [b, slot(b, rb)]]));
            // A long way through a losers bracket would leave no room for the names. The post has all of it.
            const shortTag = t => { const all = t.split('→'); return all.length > 4 ? `${all[0]}→…→${all.at(-1)}` : t; };
            const teamRow = l => ({ name: teamName(l), rank: null });
            // The two sides of a match, with the score of each if it has a result
            const entriesOf = m => m.ids.map((id, side) => id === null ? null : { ...(slots.get(id) || slot(id, null)), ...(m.sides[side] === id ? {} : slot(m.sides[side], slots.get(id)?.rank ?? null)), ...(m.tags && (slots.get(id)?.rank || isBye(id) && m.sides[side] !== id && opts.tags !== false) ? { rank: shortTag(m.tags[side]) } : {}), ...(m.result ? { won: m.side === side, score: scoreOf(m, side) } : {}) });
            const tagRoom = opts.tags === false ? 0 : Math.max(...(teams ? played.flat().flatMap(m => m.duel.ranks.map(t => shortTag(String(t)))) : played.flat().flatMap(m => m.tags.map(shortTag))).map(t => textWidth(`[${t}]`, 10))) + 8;
            const W = Math.ceil(Math.min(240, Math.max(128, ...[...slots.values(), ...(teams ? pairs.flatMap(p => p.slice(0, 2)).map(teamRow) : []), ...(teams ? played.flat().flatMap(m => m.sides).filter(Boolean).map(n => slot(n, null)) : []), ...(title ? [...title.matches.flatMap(m => m.sides), ...(title.duel?.names || [])].filter(Boolean).map(n => slot(n, null)) : []), ...log.filter(e => e.in).map(e => teams ? teamRow(e.in) : slot(e.in, null))].map(x => textWidth(x.name, 13, 600) + tagRoom + scoreRoom + 20), ...(teams ? played.flat().flatMap(m => m.duel.names).filter(Boolean).map(n => textWidth(n, 17, 400, TITLE_FONT) + tagRoom + 26 + 20) : [])))), G = 28, H = 24, unit = 62, M = 16, top = 62 + caption.length * 15 + 28;
            const half = Math.max(1, size / 4) * unit, columns = two && played.at(-1)[0].part === 'S' ? cols + 1 : cols, gap = 58;   // gap: between the two brackets of a double elimination
            const labels = teams && opts.labels || [], tierW = labels.length ? Math.ceil(Math.min(130, Math.max(...labels.map(t => textWidth(t, 11, 600))))) + 10 : 0;   // a column for what each position is for
            const bands = three ? bo3Bands() : teams ? teamBands() : null;
            const step = Math.min(44, 560 / Math.max(1, pairs.length - 1)), rise = 2 * H + 22;   // of the stairs of a gauntlet
            const width = line ? Math.max(460, 2 * M + W + (pairs.length - 1) * step) : bands ? bands.width : Math.max(460, M * 2 + columns * W + (columns - 1) * G), height = line ? top + 24 + (pairs.length - 1) * rise + 2 * H + 24 : bands ? bands.height : trio ? top + Math.max(pairs.length * unit, open ? 0 : 330) + M : two ? top + size * unit * 0.75 + gap + M : top + Math.max(half, unit * 2, third ? 224 : 0) + M;
            const mid = top + (height - top - M) / 2, left = (width - columns * W - (columns - 1) * G) / 2;
            // Under everything else: the winner against the reigning champion
            const titleCards = title?.duel ? { duel: title.duel, boards: title.matches.filter(m => m.part === 'M'), ties: title.matches.filter(m => m.part === 'T' && m.known) } : null, titleRoom = title ? (titleCards ? cardHeight(titleCards) : 2 * H + 6) + 108 : 0;
            const { svg, add } = startPicture(width, height + titleRoom, line ? `Gauntlet of ${plural(pairs.length + 1, 'player')}` : `Bracket for ${size} slots`, eventTitle(event, 'Bracket'), caption);
            // Each quarter of the bracket has a colour, so a path to the final is easy to follow
            const quarter = (side, r, i) => rounds > 2 && r < rounds - 2 ? GROUP_COLOURS[side * 2 + (i >= (size >> (r + 3)) ? 1 : 0)][0] : '#64748b';
            const label = r => bracketRoundName(r + 1, size >> (r + 1));
            const box = (x, y, entry, colour = '#475569') => {   // y is the middle of the slot
                add('rect', { x, y: y - H / 2, width: W, height: H, rx: 4, fill: entry && !entry.bye ? '#1e293b' : '#0f172a', stroke: colour });
                if (entry && !entry.bye) add('rect', { x, y: y - H / 2, width: 4, height: H, rx: 2, fill: colour });
                if (!entry) return;
                add('text', { x: x + 11, y: y + 4, 'font-size': 13, 'font-weight': entry.bye ? 400 : 600, fill: entry.bye || entry.won === false ? '#94a3b8' : '#f1f5f9' }, shorten(entry.name, W - 19 - (entry.rank ? tagRoom : 0) - scoreRoom, 13, 600)).append(
                    Object.assign(document.createElementNS(SVG_NS, 'title'), { textContent: entry.name }));
                if (entry.rank) add('text', { x: x + W - 8 - scoreRoom, y: y + 4, 'font-size': 10, 'text-anchor': 'end', fill: '#94a3b8' }, `[${entry.rank}]`);
                if (entry.score) add('text', { x: x + W - 8, y: y + 5, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'end', fill: entry.won ? '#fde047' : '#94a3b8' }, entry.score);
            };
            const champion = (x, y, name, room) => { if (name) add('text', { x, y, 'font-size': 26, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#F6C927' }, shorten(name, room, 26, 400, TITLE_FONT)); };
            const link = (x1, y1, x2, y2, stroke) => add('path', { d: `M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`, fill: 'none', stroke, 'stroke-width': 1.5 });
            const colX = c => left + c * (W + G);
            const tierIn = r => tierNumber(opts.tierOrder, tierIndex(kind, played, played[r][0]));
            const head = (c, text) => add('text', { x: colX(c) + W / 2, y: top - 12, 'font-size': 18, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#e2e8f0' }, text);
            if (title) drawTitle();
            if (line) { drawGauntlet(); return { svg, hits }; }
            if (trio && !teams && !three) { drawTrio(); return { svg, hits }; }
            if (three) { drawBo3(); return { svg, hits }; }
            if (teams) { drawTeams(); return { svg, hits }; }
            if (two) { drawTwoBrackets(); return { svg, hits }; }
            const centre = (r, i) => mid - half / 2 + (i + 0.5) * unit * 2 ** r;
            for (const side of [0, 1]) {
                for (let r = 0; r < rounds - 1; r++) {
                    const col = side ? cols - 1 - r : r, count = size >> (r + 2);
                    head(col, withTier(label(r), tierIn(r)));
                    for (let i = 0; i < count; i++) {
                        const n = side * count + i, y = centre(r, i);
                        const m = played[r][n], entries = entriesOf(m);
                        hits.push({ m, x: colX(col), y: y - H, width: W, height: H * 2 });
                        const colour = quarter(side, r, i);
                        box(colX(col), y - H / 2, entries[0], colour);
                        box(colX(col), y + H / 2, entries[1], colour);
                        const last = r === rounds - 2;
                        const py = last ? mid + (side ? H / 2 : -H / 2) : centre(r + 1, i >> 1) + (i % 2 ? H / 2 : -H / 2);
                        const next = side ? col - 1 : col + 1;
                        link(colX(col) + (side ? 0 : W), y, colX(next) + (side ? W : 0), py, colour);
                    }
                }
            }
            const c = rounds - 1;
            head(c, withTier('Final', tierIn(rounds - 1)));
            const final = played[rounds - 1][0], finalists = entriesOf(final);
            hits.push({ m: final, x: colX(c), y: mid - H, width: W, height: H * 2 });
            box(colX(c), mid - H / 2, finalists[0], '#F6C927');
            box(colX(c), mid + H / 2, finalists[1], '#F6C927');
            champion(colX(c) + W / 2, mid - H - 12, final.winner, W + G * 2);
            if (third) {
                const m = played.at(-1)[0], y = mid + 84;
                add('text', { x: colX(c) + W / 2, y: y - H - 10, 'font-size': 18, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#e2e8f0' }, withTier('Third place', tierIn(rounds)));
                hits.push({ m, x: colX(c), y: y - H, width: W, height: H * 2 });
                entriesOf(m).forEach((entry, side) => box(colX(c), y + (side ? H / 2 : -H / 2), entry, '#cd7f32'));
            }
            return { svg, hits };

            function drawTitle() {
                const y = height + 14, x = width / 2 - W - 2;
                add('line', { x1: M, x2: width - M, y1: height - 4, y2: height - 4, stroke: '#334155' });
                add('text', { x: width / 2, y: y + 14, 'font-size': 22, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#F6C927' }, TITLE_MATCH);
                ['The winner', REIGNING].forEach((text, side) => add('text', { x: width / 2 + (side ? 1 : -1) * (W / 2 + 2) + (titleCards ? tierW / 2 : 0), y: y + 34, 'font-size': 12, 'font-weight': 600, 'text-anchor': 'middle', fill: '#94a3b8' }, text));
                let low = y + 40;
                if (titleCards) { drawCard(titleCards, width / 2 - bands.cardW / 2, low, '#F6C927'); low += cardHeight(titleCards); }
                else {
                    const [m] = title.matches;
                    add('rect', { x: x - 8, y: low, width: 2 * W + 20, height: H + 16, rx: 8, fill: 'none', stroke: '#F6C927', 'stroke-opacity': 0.6 });
                    entriesOf(m).forEach((entry, side) => box(x + side * (W + 4), low + 8 + H / 2, entry && { ...entry, rank: null }, '#F6C927'));   // the seeds are over
                    hits.push({ m, x, y: low + 8, width: 2 * W + 4, height: H });
                    low += H + 16;
                }
                champion(width / 2, low + 34, title.winner, width - 2 * M);
            }

            // A gauntlet: stairs, from the first match at the bottom to the last at the top
            function drawGauntlet() {
                const low = top + 24 + (pairs.length - 1) * rise;
                played.forEach(([m], k) => {
                    const x = M + k * step, y = low - k * rise, last = k === pairs.length - 1, colour = last ? '#F6C927' : '#64748b';
                    if (!last) add('path', { d: `M${x + W - 14} ${y}V${y - 22}`, fill: 'none', stroke: colour, 'stroke-width': 1.5 });
                    hits.push({ m, x, y, width: W, height: H * 2 });
                    if (tierIn(k)) add('text', { x: x + 2, y: y - 5, 'font-size': 11, fill: '#94a3b8' }, shorten(tierIn(k), W - 24, 11));
                    entriesOf(m).forEach((entry, side) => box(x, y + (side + 0.5) * H, entry, colour));
                });
                champion(Math.min(Math.max(M + (pairs.length - 1) * step + W / 2, width * 0.3), width * 0.7), top + 8, bracketWinner(played), width * 0.6);
            }

            // Down to three players from left to right, and then every round robin they play
            function drawTrio() {
                const at = (r, i) => mid - pairs.length * unit / 2 + (i + 0.5) * unit * 2 ** r, FY = i => mid + (i - 1) * unit;
                if (open) {
                    head(rounds, `${endOfKind(kind)} left`);
                    played.at(-1).forEach((m, i) => box(colX(rounds), at(rounds - 1, i), m.through === null ? null : { ...slot(m.winner, shortTag(m.after[0].tag)) }, GROUP_COLOURS[Math.floor(i * 3 / played.at(-1).length)][0]));
                }
                played.forEach((list, r) => {
                    const final = r >= rounds, x = colX(r);
                    if (final) add('text', { x: x + W / 2, y: FY(0) - H - 18, 'font-size': 18, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#F6C927' }, r === rounds ? withTier(THREE_FINAL, tierIn(r)) : `Replay ${r - rounds}`); else head(r, withTier(bracketRoundName(r + 1, list.length), tierIn(r)));
                    if (final) add('rect', { x: x - 8, y: FY(0) - H - 8, width: W + 16, height: 2 * unit + 2 * H + 16, rx: 8, fill: 'none', stroke: '#F6C927', 'stroke-opacity': 0.6 });
                    list.forEach((m, i) => {
                        const y = final ? FY(i) : at(r, i), colour = final ? '#F6C927' : GROUP_COLOURS[Math.floor(i * 3 / list.length)][0];
                        hits.push({ m, x, y: y - H, width: W, height: H * 2 });
                        entriesOf(m).forEach((entry, side) => box(x, y + (side ? H / 2 : -H / 2), m.skip ? { name: 'Not needed', bye: true } : entry, colour));
                        if (r < rounds) link(x + W, y, r === rounds - 1 && !open ? colX(r + 1) - 8 : colX(r + 1), r === rounds - 1 ? open ? y : FY(i) : at(r + 1, i >> 1) + (i % 2 ? H / 2 : -H / 2), colour);
                    });
                    if (final && list.some(m => m.result)) [...list[0].points].sort((a, b) => b[1] - a[1]).forEach(([name, n], i) => {
                        const y = FY(2) + H + 28 + i * 18;
                        add('text', { x: x + 2, y, 'font-size': 13, 'font-weight': 600, fill: '#e2e8f0' }, shorten(name, W - 60, 13, 600));
                        add('text', { x: x + W - 2, y, 'font-size': 13, 'text-anchor': 'end', fill: '#94a3b8' }, plural(n, 'point'));
                    });
                });
                if (!open) champion(colX(played.length - 1) + W / 2, FY(0) - H - 44, bracketWinner(played), W + G);
            }

            // Teams: one band for every round, with a card for every match between two teams: the teams with their score, and below them the matches of their players.
            // Double elimination has a band for every round of both brackets, in the order of play, and a Bo3 bracket one for the tiebreakers once they are known.
            function cardHeight(c) { return c.duel.bye ? 46 : 50 + c.boards.length * 29 + (c.ties.length ? 22 + c.ties.length * 29 : 0); }
            function teamBands() {
                const bo3 = /^teams-bo3/.test(kind), across = kind === 'teams-gauntlet' ? 1 : Math.max(1, Math.min(size / 2, Math.ceil(size / (bo3 ? 4 : 8)))), cardW = 2 * W + 20 + tierW, list = [], byRound = new Map();
                played.flat().forEach(m => byRound.set(Math.ceil(m.round / 2), [...(byRound.get(Math.ceil(m.round / 2)) || []), m]));
                let y = top - 28, crownY = 0;
                const room = solo ? 134 : 0;   // the players of the winning team, under its name
                for (const all of byRound.values()) {
                    let cards = [];
                    for (const m of all) if (m.part === 'M') { if (cards.at(-1)?.duel !== m.duel) cards.push({ duel: m.duel, boards: [], ties: [] }); cards.at(-1).boards.push(m); }
                    for (const m of all) if (m.part === 'T' && m.known) cards.find(c => c.duel === m.duel).ties.push(m);
                    // Two byes against each other, and what is not needed or not known to be: a tiebreaker, or the second set of a grand final that is settled
                    cards = cards.filter(({ duel, boards }) => !(duel.teams.every(id => id !== null && isBye(id)) || bo3 && 'fate' in duel && !duel.set && duel.teams.includes(null) || boards[0].phase === 'Grand final, second set' && duel.teams.includes(null) && bracketWinner(played)));
                    if (!cards.length) continue;
                    if (all[0].forThird && !crownY) { crownY = y; y += 50 + room; }   // the champion comes between the final and the match for third place
                    const cols = Math.min(across, cards.length), rows = Array.from({ length: Math.ceil(cards.length / cols) }, (_, i) => Math.max(...cards.slice(i * cols, (i + 1) * cols).map(cardHeight)));
                    list.push({ cards, cols, y, rows });
                    y += 36 + rows.reduce((sum, h) => sum + h + G / 2, 0) + 14;
                }
                return { list, cardW, crownY: crownY || y, width: Math.max(460, M * 2 + across * cardW + (across - 1) * G), height: y + (crownY || open ? 0 : 44 + room) };
            }
            // One match between two teams: the teams with their score, and below them the matches of their players
            function drawCard(card, x, cy, colour) {
                const { duel, boards, ties } = card, { cardW } = bands, cardH = cardHeight(card);
                add('rect', { x, y: cy, width: cardW, height: cardH, rx: 8, fill: 'none', stroke: colour, 'stroke-opacity': 0.6 });
                const sign = duel.set ? `Set ${duel.set}` : duel.number ? String(duel.number) : '';
                if (sign) add('text', { x: x + 8, y: cy - 3, 'font-size': 10, 'font-weight': 600, fill: '#94a3b8' }, sign);
                [0, 1].forEach(side => {
                    const name = duel.names[side], bx = x + 8 + tierW + side * (W + 4), rank = opts.tags !== false && name && !isBye(name) && duel.ranks[side] ? `[${shortTag(String(duel.ranks[side]))}]` : '', room = duel.started ? 26 : 0;
                    add('rect', { x: bx, y: cy + 8, width: W, height: 30, rx: 4, fill: name && !isBye(name) ? '#334155' : '#0f172a', stroke: colour });
                    if (name) add('text', { x: bx + 10, y: cy + 29, 'font-size': 17, 'font-family': TITLE_FONT, fill: isBye(name) || duel.side === 1 - side ? '#94a3b8' : '#ffffff' }, shorten(name, W - 20 - room - (rank ? textWidth(rank, 10) + 6 : 0), 17, 400, TITLE_FONT)).append(Object.assign(document.createElementNS(SVG_NS, 'title'), { textContent: name }));
                    else if (duel.comes?.[side]) add('text', { x: bx + 10, y: cy + 27, 'font-size': 12, 'font-style': 'italic', fill: '#94a3b8' }, duel.comes[side]);
                    if (rank) add('text', { x: bx + W - 8 - room, y: cy + 27, 'font-size': 10, 'text-anchor': 'end', fill: '#94a3b8' }, rank);
                    if (duel.started) add('text', { x: bx + W - 9, y: cy + 29, 'font-size': 16, 'font-weight': 700, 'text-anchor': 'end', fill: duel.side === side ? '#fde047' : '#94a3b8' }, String(duel.score[side]));
                });
                if (duel.bye) return;
                let at = cy + 48 + H / 2;
                const row = m => {
                    entriesOf(m).forEach((entry, side) => box(x + 8 + tierW + side * (W + 4), at, entry || (m.skip && duel.side >= 0 ? { name: 'Not needed', bye: true } : null), colour));
                    if (tierW && m.part === 'M' && labels[m.place]) add('text', { x: x + 8, y: at + 4, 'font-size': 11, 'font-weight': 600, fill: '#cbd5e1' }, shorten(labels[m.place], tierW - 6, 11, 600));
                    hits.push({ m, x: x + 8 + tierW, y: at - H / 2, width: 2 * W + 4, height: H });
                    at += 29;
                };
                boards.forEach(row);
                if (ties.length) { add('text', { x: x + cardW / 2, y: at + 4, 'font-size': 12, 'font-weight': 600, 'text-anchor': 'middle', fill: '#94a3b8' }, 'fate' in duel ? 'Winners against each other' : ties.length > 1 ? 'Tiebreakers' : 'Tiebreaker'); at += 22; ties.forEach(row); }
            }
            function drawTeams() {
                const { list, cardW } = bands;
                list.forEach(({ cards, cols, y, rows }) => {
                    const { duel: { final }, boards: [{ phase, forThird }] } = cards[0], x0 = (width - cols * cardW - (cols - 1) * G) / 2;
                    add('text', { x: width / 2, y: y + 18, 'font-size': 22, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: final ? '#F6C927' : '#e2e8f0' }, phase.replace(THIRD_PLACE, 'Third place'));
                    cards.forEach((card, i) => {
                        const x = x0 + (i % cols) * (cardW + G), cy = y + 34 + rows.slice(0, Math.floor(i / cols)).reduce((sum, h) => sum + h + G / 2, 0);
                        const colour = final ? '#F6C927' : forThird ? '#cd7f32' : cards.length > 1 ? GROUP_COLOURS[i % GROUP_COLOURS.length][0] : '#64748b';
                        drawCard(card, x, cy, colour);
                    });
                });
                if (!open) champion(width / 2, bands.crownY + 20, bracketWinner(played), width - 2 * M);
                if (!solo) return;
                const y = bands.crownY + 60, x = width / 2 - W - 2;
                add('text', { x: width / 2, y, 'font-size': 22, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#F6C927' }, SOLO_MATCH);
                add('rect', { x: x - 8, y: y + 16, width: 2 * W + 20, height: H + 16, rx: 8, fill: 'none', stroke: '#F6C927', 'stroke-opacity': 0.6 });
                entriesOf(solo).forEach((entry, side) => box(x + side * (W + 4), y + 24 + H / 2, entry, '#F6C927'));
                hits.push({ m: solo, x, y: y + 24, width: 2 * W + 4, height: H });
                champion(width / 2, y + 88, solo.winner, width - 2 * M);
            }

            // A Bo3 bracket: one band for every round, with a card for every group of four: set 1, set 2 and the tiebreaker next to each other.
            // A round has at most four cards on top of each other, so that a large bracket gets wider instead of endlessly long.
            function bo3Bands() {
                const pad = 10, gapX = 12, cardW = 3 * W + 2 * gapX + 2 * pad, across = Math.max(1, Math.ceil(size / 16)), list = [];
                let y = top - 28;
                for (let r = 0; r < rounds + (third && !trio ? 1 : 0); r++) {
                    if (r === rounds) y += 50;
                    const six = trio && r === rounds - 1, blocks = six ? 1 : Math.max(1, (size >> r) / 4), inBlock = six ? 3 : r >= rounds - 1 ? 1 : 2, cols = Math.min(across, blocks), rows = Math.ceil(blocks / cols), cardH = inBlock * unit + 12;
                    list.push({ blocks, inBlock, cols, y, cardH });
                    y += 50 + rows * (cardH + G / 2) + 14;
                }
                // A three-way final has its three matches next to each other, once for every time it is played, and the points below them
                const finals = trio ? played.slice(2 * rounds).map(matches => { const at = y; y += 126 + (matches.some(m => m.result) ? 20 : 0); return { matches, y: at }; }) : [];
                return { list, finals, pad, gapX, cardW, width: Math.max(460, M * 2 + across * cardW + (across - 1) * G), height: y + (third && !trio ? 0 : 44) };
            }
            function drawBo3() {
                const { list, finals, pad, gapX, cardW } = bands;
                list.forEach(({ blocks, inBlock, cols, y, cardH }, r) => {
                    const sets = played[2 * r], ties = played[2 * r + 1], last = !trio && r === rounds - 1, x0 = (width - cols * cardW - (cols - 1) * G) / 2;
                    add('text', { x: width / 2, y: y + 18, 'font-size': 22, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: last ? '#F6C927' : '#e2e8f0' }, withTier(r === rounds ? 'Third place' : sets[0].phase, tierNumber(opts.tierOrder, r - (r === rounds ? 1 : 0))));
                    for (let c = 0; c < cols; c++) ['Set 1', 'Set 2', 'Tiebreaker'].forEach((text, n) => add('text', { x: x0 + c * (cardW + G) + pad + n * (W + gapX) + W / 2, y: y + 40, 'font-size': 12, 'font-weight': 600, 'text-anchor': 'middle', fill: '#94a3b8' }, text));
                    for (let block = 0; block < blocks; block++) {
                        const x = x0 + (block % cols) * (cardW + G), cy = y + 50 + Math.floor(block / cols) * (cardH + G / 2);
                        const colour = last ? '#F6C927' : r === rounds ? '#cd7f32' : blocks > 1 ? GROUP_COLOURS[block % GROUP_COLOURS.length][0] : '#64748b';
                        add('rect', { x, y: cy, width: cardW, height: cardH, rx: 8, fill: 'none', stroke: colour, 'stroke-opacity': 0.6 });
                        const put = (m, col, mid) => {
                            const left = x + pad + col * (W + gapX);
                            entriesOf(m).forEach((entry, side) => box(left, mid + (side ? H / 2 : -H / 2), entry ? { ...entry, rank: entry.rank && shortTag(m.tags[side]) } : m.needless ? { name: 'Not needed', bye: true } : null, colour));
                            hits.push({ m, x: left, y: mid - H, width: W, height: H * 2 });
                        };
                        const row = n => cy + 6 + (n + 0.5) * unit, middle = cy + cardH / 2;
                        for (const [col, part] of [[0, 'A'], [1, 'B']]) sets.filter(m => m.part === part && m.block === block).sort((a, b) => a.seeds[0] - b.seeds[0]).forEach((m, n) => put(m, col, row(n)));
                        const own = ties.filter(m => m.block === block), needed = own.filter(m => !m.skip);
                        if (needed.length > 1) needed.forEach((m, n) => put(m, 2, row(n + (inBlock - needed.length) / 2))); else put(needed[0] || own[0], 2, middle);
                    }
                });
                finals.forEach(({ matches, y }) => {
                    const x = (width - cardW) / 2, done = matches.some(m => m.result);
                    add('text', { x: width / 2, y: y + 18, 'font-size': 22, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#F6C927' }, withTier(matches[0].title, tierNumber(opts.tierOrder, rounds)));
                    add('rect', { x, y: y + 34, width: cardW, height: unit + 12 + (done ? 20 : 0), rx: 8, fill: 'none', stroke: '#F6C927', 'stroke-opacity': 0.6 });
                    matches.forEach((m, col) => {
                        const left = x + pad + col * (W + gapX), mid = y + 40 + unit / 2;
                        entriesOf(m).forEach((entry, side) => box(left, mid + (side ? H / 2 : -H / 2), m.skip ? { name: 'Not needed', bye: true } : entry, '#F6C927'));
                        hits.push({ m, x: left, y: mid - H, width: W, height: H * 2 });
                    });
                    if (done) add('text', { x: width / 2, y: y + 34 + unit + 20, 'font-size': 13, 'text-anchor': 'middle', fill: '#e2e8f0' }, shorten(`Set points: ${[...matches[0].points].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(', ')}`, cardW - 2 * pad, 13));
                });
                champion(width / 2, (third && !trio ? list.at(-1).y - 50 : height - 44) + 20, bracketWinner(played), width - 2 * M);
            }

            // Double elimination: the winners bracket above the losers bracket, both from left to right, and then the grand final. Matches are numbered in the order of play,
            // so that a place in the losers bracket can say whose loser comes there.
            function drawTwoBrackets() {
                const number = new Map(played.flat().filter(m => !m.bye).map((m, i) => [m.key, i + 1])), low = top + size / 2 * unit + gap;
                const empty = m => m.ids.every(id => id !== null && isBye(id));
                // Follows a place back past the byes, to the match that decides who comes there
                const comes = ([r, i, lost]) => { const m = played[r][i]; return m.bye ? comes(m.sources[isBye(m.ids[0] ?? '') ? 1 : 0]) : lost ? `Loser of ${number.get(m.key)}` : ''; };
                const where = m => {
                    const r = m.round - 1, i = Number(m.key.split('.')[1]) - 1, before = played.slice(0, r).filter(x => x[0].part === m.part).length, last = 2 * (rounds - 1);
                    if (m.part === 'W') return { col: Math.max(0, 2 * before - 1), y: top + (i + 0.5) * unit * 2 ** before };
                    if (m.part === 'L') return { col: before, y: low + (i + 0.5) * unit * 2 ** (before >> 1) };
                    return { col: last + (m.part === 'S' ? 1 : 0), y: (top + low + size / 4 * unit + size / 4 * unit) / 2 };
                };
                for (const matches of played) {
                    const { col } = where(matches[0]), { part } = matches[0], up = part === 'W' ? top : part === 'L' ? low : where(matches[0]).y - H;
                    if (matches.every(empty)) continue;
                    add('text', { x: colX(col) + W / 2, y: up - (part === 'W' || part === 'L' ? 12 : 16), 'font-size': 18, 'font-family': TITLE_FONT, 'text-anchor': 'middle', fill: '#e2e8f0' }, part === 'S' ? 'Second set' : withTier(matches[0].title, tierNumber(opts.tierOrder, tierIndex(kind, played, matches[0]))));
                    matches.forEach((m, i) => {
                        if (empty(m)) return;
                        const { y } = where(m), x = colX(col), final = part === 'F' || part === 'S', colour = final ? '#F6C927' : part === 'W' && matches.length >= 4 ? GROUP_COLOURS[Math.floor(i * 4 / matches.length)][0] : '#64748b';
                        const unneeded = part === 'S' && m.skip && played.at(-2)[0].side === 0;   // the first set settled it
                        entriesOf(m).forEach((entry, side) => box(x, y + (side ? H / 2 : -H / 2), entry ? entry.bye && part === 'L' ? { name: 'bye', bye: true } : entry : m.sources && part !== 'S' && comes(m.sources[side]) ? { name: comes(m.sources[side]), bye: true } : unneeded ? { name: 'Not needed', bye: true } : null, colour));
                        if (number.has(m.key)) add('text', { x: x + 1, y: y - H - 4, 'font-size': 10, fill: '#94a3b8' }, String(number.get(m.key)));
                        hits.push({ m, x, y: y - H, width: W, height: H * 2 });
                        // Lines from the matches whose winner comes here
                        (part === 'S' ? [] : m.sources || []).forEach(([r, n, lost], side) => {
                            const from = played[r][n];
                            if (lost || empty(from)) return;
                            const at = where(from), end = y + (side ? H / 2 : -H / 2);
                            link(colX(at.col) + W, at.y, x, end, from.part === 'W' && played[r].length >= 4 ? GROUP_COLOURS[Math.floor(n * 4 / played[r].length)][0] : '#64748b');
                        });
                    });
                }
                const last = where(played.at(-1)[0]);
                champion(colX(last.col) + W / 2 - (played.at(-1)[0].part === 'S' ? (W + G) / 2 : 0), last.y + H + 34, bracketWinner(played), W * 2);
            }
        }

        function showBoxes(pairs, opts = {}) {
            const tags = opts.tags !== false && !isSwiss(opts), pad = opts.pad !== false;
            const wrap = document.getElementById('pair-boxes');
            const half = isBo3(opts) ? pairs.length / 2 : 0, teams = isTeamBracket(opts) || isTeamSwiss(opts) || isTeamGauntlet(opts);
            let count = 0;
            if (opts.order) { document.getElementById('pair-note').textContent = 'This is the whole result. The first name comes first.'; const list = document.createElement('ol'); list.className = 'list-decimal pl-10 space-y-1 text-sm font-semibold'; list.style.gridColumn = '1 / -1'; list.append(...opts.order.map(n => { const li = document.createElement('li'); li.className = 'break-words'; li.textContent = n; return li; })); wrap.replaceChildren(list); return; }
            wrap.replaceChildren(...pairs.flatMap(([p1, p2, r1, r2], idx) => {
                const row = document.createElement('div');
                row.className = 'contents text-sm';
                const num = document.createElement('span');
                num.className = 'text-xs text-slate-500 dark:text-slate-400 text-right';
                if (idx === half) count = 0;   // the second set of a Bo3 bracket
                num.textContent = teams ? r1 ? ++count : '' : (half ? idx % half : idx) + 1;
                row.append(num);
                [[p1, r1], [p2, r2]].forEach(([name, rank], i) => {
                    if (i) {
                        const vs = document.createElement('span');
                        vs.className = 'text-slate-500 dark:text-slate-400';
                        vs.textContent = 'vs';
                        row.append(vs);
                    }
                    const box = document.createElement('span');
                    box.className = 'min-w-0 flex items-baseline gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800';
                    const text = document.createElement('span');
                    text.className = 'font-semibold break-words min-w-0';
                    text.textContent = name;
                    if (teams && !r1) { box.classList.replace('py-2', 'py-1'); box.classList.add(i ? 'mr-4' : 'ml-4'); text.classList.replace('font-semibold', 'font-normal'); }   // the players, under their teams
                    if (tags && rank) {
                        const seed = document.createElement('span');
                        seed.className = 'text-xs text-slate-500 dark:text-slate-400 shrink-0' + (i ? ' ml-auto' : '');
                        seed.textContent = `[${rank}]`;
                        if (i) box.append(text, seed); else box.append(seed, text);
                    } else {
                        box.append(text);
                    }
                    row.append(box);
                });
                if (!half || idx % half) return [row];
                const head = document.createElement('p');
                head.className = 'text-sm font-bold text-slate-800 dark:text-slate-100' + (idx ? ' mt-3' : '');
                head.style.gridColumn = '1 / -1';
                head.textContent = `Set ${idx ? 2 : 1}`;
                return [head, row];
            }));
            document.getElementById('pair-note').textContent = isTeamBracket(opts) ? `Numbered rows are matches between two teams${tags ? ', and [n] is the slot in the bracket' : ''}. Below each are the matches between their players: ${teamsText(opts.teamSize, isTeams(opts))}.${isBo3(opts) ? ' Every team plays both sets, against different opponents, and whoever wins one of the two plays a tiebreaker.' + (isThree(opts) ? ' The last three teams play a round robin, repeated until one of them wins both matches in a round.' : '') : isDouble(opts) ? ' A team that loses goes on in the losers bracket, and is out after losing there.' : isThree(opts) ? ' The last three teams play a round robin, repeated until one of them wins both matches in a round.' : isLeft(opts) ? ` It stops when ${opts.left} teams are left. Then set up the next stage under Results.` : ''} Enter the results under Results.` : isBo3(opts) ? 'Everyone plays both sets, against different opponents. ' + (tags ? '[n] is the seed. ' : '') + 'Whoever wins one of the two plays a tiebreaker. Enter the results under Results, which fills in the tiebreakers and the next rounds.' : isSwiss(opts) ? `Listed from the most points down.${isTeamSwiss(opts) ? ' Below each match between two teams are the matches of their players.' : ''}${opts.bye ? ` ${isTeamSwiss(opts) ? teamName(opts.bye) : opts.bye} has the bye, which counts as a win.` : ''}${opts.rematches ? ` ${plural(opts.rematches, 'rematch', 'rematches')} could not be avoided.` : ''} Enter the results under Results, and set up the next round from there.` : isGauntlet(opts) ? `${isTeamGauntlet(opts) ? `When two teams meet, ${teamsText(opts.teamSize)}. ` : ''}Row 1 is played first. Its winner meets the player in row 2, and so on, up to the ${tags ? 'top seed. [n] is the place, where [1] comes in last' : 'last row'}. Enter the results under Results.` : 'Row numbers are matches. ' + (tags ? '[n] is the slot in the seed order, where [1] is the top seed. ' : '') +
                (pad ? `${isThree(opts) && pairs.length === 3 ? 'The three winners' : `Winners of rows 1 and 2 meet, then rows 3 and 4, and so on.${isThree(opts) ? ' The last three' : ''}`}${isThree(opts) ? ' play a round robin, repeated until one of them wins both matches in a round.' : isLeft(opts) ? ` It stops when ${opts.left} players are left. Then set up the next stage under Results.` : ''}${isDouble(opts) ? ' Whoever loses goes on in the losers bracket, and is out after losing there.' : ''}`
                     : 'Players are paired first against last, second against second-last, and so on. There is no bracket beyond this round.');
        }

        let lastDraw = null;
        const drandUrl = round => `https://api.drand.sh/${DRAND_CHAIN}/public/${round}`;
        const pageUrl = () => location.protocol.startsWith('http') ? location.origin + location.pathname : '';

