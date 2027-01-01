
        // ============================================================
        // GROUP COLOURS AND PICTURES
        // ============================================================
        // One colour per group, after the 18 Pokémon types (in every theme and picture): [background, text on it]
        const GROUP_COLOURS = [['#C2410C', '#ffffff'], ['#1D68C4', '#ffffff'], ['#2E7D32', '#ffffff'], ['#F6C927', '#1b1b1f'], ['#CC2A69', '#ffffff'], ['#7ED6DB', '#1b1b1f'], ['#8636A6', '#ffffff'], ['#CF9445', '#1b1b1f'],
            ['#F2A2C6', '#1b1b1f'], ['#4A3CC0', '#ffffff'], ['#A6BE2A', '#1b1b1f'], ['#76603A', '#ffffff'], ['#9FB7F0', '#1b1b1f'], ['#971D30', '#ffffff'], ['#55707F', '#ffffff'], ['#4B4075', '#ffffff']];
        const groupColour = letter => GROUP_COLOURS[letter.charCodeAt(letter.length - 1) - 65];

        // The round in which two players of a group meet, as a table: meets[a][b], by their place in the group's list
        function groupGrid(g) {
            const at = new Map(g.players.map((n, i) => [n, i])), meets = g.players.map(() => []);
            g.rounds.forEach((r, i) => r.matches.forEach(([a, b], k) => { meets[at.get(a)][at.get(b)] = meets[at.get(b)][at.get(a)] = shownRound(g, i, k); }));
            return meets;
        }

        // The lines of a group's table: without standings in the order of the list with the rounds, otherwise ranked, with the scores
        function groupRows(g, ranked) {
            if (g.swiss) return swissRows(g, ranked);
            if (g.pooled) return divisionRows(g, ranked);
            const meets = groupGrid(g), at = new Map(g.players.map((n, i) => [n, i]));
            if (!ranked) return g.players.map((name, a) => ({ name, pos: a + 1, cells: g.players.map((_, b) => ({ text: a === b ? '' : String(meets[a][b]) })) }));
            const results = new Map(ranked.matches.filter(m => m.result || m.off).flatMap(m => m.ids.map((id, side) => [`${at.get(id)}|${at.get(m.ids[1 - side])}`, m.off ? { text: '–' } : { text: scoreFor(m.shown || m.result, side), state: m.result.win === null ? 'tied' : m.result.win === side ? 'won' : 'lost' }])));
            return ranked.table.map(row => ({ ...row, cells: ranked.table.map(other => row === other ? { text: '' }
                : results.get(`${at.get(row.id)}|${at.get(other.id)}`) || { text: `R${meets[at.get(row.id)][at.get(other.id)]}` }) }));
        }

        // The same for Swiss, with one box per round: the score, and the opponent by their place in this table
        function swissRows(g, ranked) {
            const place = new Map(ranked.table.map((r, i) => [r.id, i + 1]));
            const matches = new Map(ranked.matches.flatMap(m => m.ids.map((id, side) => [`${m.round}|${id}`, { m, side }])));
            return ranked.table.map(row => ({ ...row, cells: g.rounds.map((r, i) => {
                const { m, side } = matches.get(`${i + 1}|${row.id}`) || {};
                if (!m) return r.rest === row.id ? { text: 'bye', state: 'won' } : { text: '' };
                const other = ` #${place.get(m.ids[1 - side])}`;
                return m.off ? { text: '–' } : m.result ? { text: scoreFor(m.shown || m.result, side) + other, state: m.result.win === null ? 'tied' : m.result.win === side ? 'won' : 'lost' } : { text: `vs${other}` };
            }) }));
        }

        const SVG_NS = 'http://www.w3.org/2000/svg', TITLE_FONT = "'Jersey 15', system-ui, sans-serif";
        const eventTitle = (event, otherwise) => [event.community, event.tournament, event.round && (/^\d+$/.test(event.round) ? `Round ${event.round}` : event.round)].filter(Boolean).join(' · ') || otherwise;
        // How wide a text is in pixels. Names differ a lot ("WWWW" and "illi"), so it is measured where the browser can.
        let ruler;
        function textWidth(text, size, weight = 400, family = 'system-ui, sans-serif') {
            ruler ??= typeof CanvasRenderingContext2D === 'function' && document.createElement('canvas').getContext('2d');
            if (!ruler) return [...text].reduce((n, c) => n + (c.codePointAt(0) > 0x2E7F ? 2 : 1), 0) * size * 0.58;
            ruler.font = `${weight} ${size}px ${family}`;
            return ruler.measureText(text).width;
        }
        function shorten(text, room, ...font) {
            if (textWidth(text, ...font) <= room) return text;
            const c = [...text];
            while (c.length && textWidth(c.join('') + '…', ...font) > room) c.pop();
            return c.join('') + '…';
        }

        // Text in lines that fit
        function wrapText(text, room, ...font) {
            const lines = [''];
            for (const word of text.split(' ')) {
                const longer = [lines[lines.length - 1], word].filter(Boolean).join(' ');
                if (textWidth(longer, ...font) <= room) lines[lines.length - 1] = longer; else lines.push(word);
            }
            return lines;
        }

        // An empty picture with a title. It keeps its own dark colours, so it looks the same on the page, in every theme and as a PNG.
        function startPicture(width, height, label, title, caption) {
            const svg = document.createElementNS(SVG_NS, 'svg');
            Object.entries({ xmlns: SVG_NS, width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': label, 'font-family': 'system-ui, sans-serif' }).forEach(([k, v]) => svg.setAttribute(k, v));
            const add = (tag, attrs, text) => {
                const el = document.createElementNS(SVG_NS, tag);
                Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
                if (text !== undefined) el.textContent = text;
                svg.append(el);
                return el;
            };
            add('rect', { width, height, fill: '#0f172a' });
            GROUP_COLOURS.forEach(([fill], i) => add('rect', { x: width / 16 * i, y: 0, width: width / 16 + 1, height: 6, fill }));
            add('text', { x: 16, y: 42, 'font-size': 30, 'font-family': TITLE_FONT, fill: '#ffffff' }, shorten(title, width - 32, 30, 400, TITLE_FONT));
            caption.forEach((line, i) => add('text', { x: 16, y: 62 + i * 15, 'font-size': 11, fill: '#94a3b8' }, shorten(line, width - 32, 11)));
            return { svg, add, top: 62 + caption.length * 15 };
        }

        // How wide the column of names wants to be, for the tables on the page
        const nameColumn = (grid, names) => grid.style.setProperty('--name', `${Math.ceil(Math.max(...names.map(n => textWidth(n, 13, 600)))) + 52}px`);
        const hasTies = ranked => ranked.table.some(r => r.tied);
        const recordText = (r, ties) => ties ? `${r.won + (r.byes || 0)}–${r.tied}–${r.lost}` : `${r.won + (r.byes || 0)}–${r.lost}`;   // ties in the middle, as in a score

        // Every group with its grid, laid out as close to a wide screen's shape as the number of groups allows
        // With results (one entry of standings() per group) the players are in order, and the boxes hold the scores.
        function groupsPicture(groups, event, caption, tables = null, ranking = DEFAULT_RANKING, diagonal = false) {
            const pool = groups[0].pooled && groups[0], teams = !pool && !!groups[0].rosters, columns = tables ? rankingColumns(ranking).map(id => ({ id, ...rankingRule(id, teams) })) : [], widthOf = c => Math.max(40, Math.ceil(textWidth(c.short, 12)) + 14);
            const swiss = !!groups[0].swiss || !!pool, lines = groups.map((g, k) => groupRows(g, tables?.[k])), most = pool ? pool.divisions : swiss ? groups[0].rounds.length : Math.max(...groups.map(g => g.players.length)), tallest = Math.max(...lines.map(l => l.length)), S = tables ? Math.max(32, Math.ceil(Math.max(...lines.flat().flatMap(r => r.cells.map(c => textWidth(c.text, 12, 600))))) + 8) : 26, R = tables ? 32 : 26, M = 16, GAP = 14;
            const room = Math.ceil(Math.min(190, Math.max(64, ...(tables ? tables.flatMap(t => t.table.map(r => r.name)) : groups.flatMap(g => g.players)).map(n => textWidth(n, 14, 600))))), nameW = room + 14, recordW = tables && tables.some(hasTies) ? 58 : 40, extra = tables ? 8 + recordW + columns.reduce((n, c) => n + widthOf(c), 0) : 0, W = Math.max(150, 30 + nameW + most * S + 10 + extra), H = 34 + R + tallest * R + 10;
            // Rows that are not full look unfinished, so they count against a layout
            const shape = c => { const r = Math.ceil(groups.length / c); return Math.abs(Math.log((c * (W + GAP)) / (r * (H + GAP) + 90) / 1.5)) + (r * c - groups.length) / groups.length; };
            let cols = 1;
            for (let c = 2; c <= groups.length; c++) if (shape(c) < shape(cols)) cols = c;
            const rows = Math.ceil(groups.length / cols), width = Math.max(460, M * 2 + cols * W + (cols - 1) * GAP);
            const left = (width - cols * W - (cols - 1) * GAP) / 2, head = 62 + caption.length * 15;
            const foot = wrapText(tables ? `${rankingText(ranking, diagonal, teams, swiss && !pool)} ${pool ? `Each box is a division: the sets that player has won and lost.${pool.due ? ' Some teams have more matches than others, so points are compared per match.' : ''}` : teams && !swiss ? 'Each box has the player matches that the team on that line won and lost. R1, R2 and so on: still to be played, in that round.' : swiss ? 'Each box is a round: the score of the player on that line, and the opponent\'s place in this table.' + (groups[0].until ? ` ${groups[0].until} wins: through (green name). ${groups[0].until} losses: out (grey name).` : '') : 'Each box is the score of the player on that line. R1, R2 and so on: still to be played, in that round.'}${columns.map(c => ` ${c.short}: ${c.name.toLowerCase()}.`).join('')}`
                : `The number in a box is the round in which those two ${teams ? 'teams' : 'players'} meet.`, width - M * 2, 11);
            const { svg, add } = startPicture(width, head + rows * H + (rows - 1) * GAP + M + 4 + foot.length * 14, `Groups and rounds of ${plural(groups.length, 'group')}`, eventTitle(event, pool ? 'Team round robin' : swiss ? 'Swiss' : 'Groups'), caption);
            groups.forEach((g, k) => {
                const x = left + k % cols * (W + GAP), y = head + Math.floor(k / cols) * (H + GAP), [fill, ink] = groupColour(g.letter), rows = lines[k];
                add('rect', { x, y, width: W, height: H, rx: 8, fill: '#1e293b' });
                add('path', { d: `M${x} ${y + 30}V${y + 8}a8 8 0 0 1 8 -8H${x + W - 8}a8 8 0 0 1 8 8V${y + 30}Z`, fill });
                add('text', { x: x + 12, y: y + 23, 'font-size': 24, 'font-family': TITLE_FONT, fill: ink }, pool ? 'Teams' : g.swiss ? `Standings, round ${roundOf({ round: g.rounds.length, rounds: g.total, until: g.until })}` : `Group ${g.letter}`);
                const gx = x + 30 + nameW, gy = y + 34 + R, dim = { fill: '#94a3b8' }, ties = recordW > 40;   // boxes are S wide and R high
                const cell = (cx, cy, t, more, w = S) => add('text', { x: cx + w / 2, y: cy + R / 2 + 4, 'font-size': 12, 'text-anchor': 'middle', fill: '#cbd5e1', ...more }, t);
                const colour = { won: '#86efac', lost: '#fca5a5', tied: '#fde68a' };
                rows.forEach((row, a) => {
                    const top = gy + a * R;
                    if (a % 2 === 0) add('rect', { x: x + 6, y: top, width: W - 12, height: R, fill: '#27364d' });
                    if (!swiss) cell(gx + a * S, gy - R, a + 1, dim);
                    cell(x + 4, top, row.gone ? '–' : row.pos, dim, 32);
                    add('text', { x: x + 32, y: top + R / 2 + 5, 'font-size': 14, 'font-weight': 600, ...(row.gone ? { ...dim, 'text-decoration': 'line-through' } : { fill: { through: '#86efac', out: '#94a3b8' }[row.fate] || '#f1f5f9' }) }, shorten(row.name, room, 14, 600));
                    row.cells.forEach((box, b) => {
                        if (swiss && a === 0) cell(gx + b * S, gy - R, pool ? b + 1 : `R${b + 1}`, dim);
                        if (!swiss && a === b) add('rect', { x: gx + a * S + 2, y: top + 2, width: S - 4, height: R - 4, rx: 3, fill });
                        else cell(gx + b * S, top, box.text, box.state ? { fill: colour[box.state], 'font-weight': 600 } : tables ? { ...dim, 'font-size': 11 } : {});
                    });
                    if (!tables) return;
                    let at = gx + most * S + 8;
                    const column = (width, title, value, more) => { if (a === 0) cell(at, gy - R, title, dim, width); cell(at, top, value, more, width); at += width; };
                    column(recordW, ties ? 'W–T–L' : 'W–L', recordText(row, ties), { 'font-weight': 700, fill: '#f1f5f9' });
                    for (const c of columns) column(widthOf(c), c.short, c.show(c.value(row)));
                });
            });
            foot.forEach((line, i) => add('text', { x: M, y: Number(svg.getAttribute('height')) - 12 - (foot.length - 1 - i) * 14, 'font-size': 11, fill: '#94a3b8' }, line));
            return svg;
        }

        function pictureWithFont(svg) {
            const copy = svg.cloneNode(true), style = document.createElementNS(SVG_NS, 'style');
            // A picture cannot use the page's fonts, so it takes the title font with it
            style.textContent = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch (e) { return []; } }).filter(r => /^@font-face/.test(r.cssText) && /Jersey/.test(r.cssText)).map(r => r.cssText).join('');
            copy.prepend(style);
            return copy;
        }
        async function picturePng(svg) {
            const img = new Image();
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(pictureWithFont(svg)));
            await img.decode();
            const w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height'));
            const scale = Math.min(2, Math.sqrt(16e6 / (w * h)), 8192 / Math.max(w, h));   // Safari limits canvas size
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(w * scale); canvas.height = Math.floor(h * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            return new Promise((done, fail) => canvas.toBlob(b => b ? done(b) : fail(new Error('No picture')), 'image/png'));
        }

        // The picture of the draw on the Generate tab
        function currentPicture() {
            if (activeTab === 'challenge') { const d = openChallengeEntry(); return d && challengePicture(d); }
            if (activeTab === 'play') return playPicture();
            if (lastDraw?.drawn) return groupsPicture(lastDraw.drawn, lastDraw.event, pictureCaption(lastDraw));
            return document.querySelector('#bracket-view svg');
        }
        // The same with the results so far
        function playPicture() {
            const state = playState();
            if (!state) return null;
            if (state.pool) return groupsPicture([state.pool.g], lastDraw.event, pictureCaption(lastDraw), [state.pool], state.ranking, state.diagonal);
            if (state.groups) return groupsPicture(lastDraw.drawn, lastDraw.event, pictureCaption(lastDraw), state.groups, state.ranking, state.diagonal);
            return state.knockout ? bracketPicture(lastDraw.pairs, state.draw, lastDraw.event, pictureCaption(lastDraw), state.results, state.log).svg : null;
        }
        const pictureCaption = d => [...(onlyTier(d) ? [`Tier: ${onlyTier(d)}`] : []), d.admittedUnseeded.length || d.drawn ? `Drawn from drand quicknet round #${roundFor(Number(d.ts)).round}, ${new Date(Number(d.ts) * 1000).toUTCString()}`
            : 'Every player is seeded, so nothing was left to a draw.', `List fingerprint ${d.hash}`];

        async function downloadPicture() {
            const svg = currentPicture();
            if (!svg) return;
            try {
                const link = document.createElement('a');
                link.href = URL.createObjectURL(await picturePng(svg));
                link.download = (svg.querySelector('text').textContent.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'draw') + '.png';
                document.body.append(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            } catch (e) {
                showToast('Could not create the image in this browser.', 'error');
            }
        }

        async function copyPicture() {
            const svg = currentPicture();
            if (!svg) return;
            if (!navigator.clipboard?.write || !window.ClipboardItem) { showToast('This browser cannot copy pictures. Use Download PNG instead.', 'error'); return; }
            try {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': picturePng(svg) })]);   // Safari wants the promise, not the finished picture
                markPosted();
                showToast('Picture copied. Paste it into Discord.', 'success');
            } catch (e) {
                showToast('Could not copy the picture. Use Download PNG instead.', 'error');
            }
        }

        // A round seal, ringed with the group colours. Only a draw that passed every check gets it.
        const sealSvg = () => `<svg class="shrink-0 w-24 h-24 sm:w-28 sm:h-28" viewBox="0 0 120 120" aria-hidden="true">
            ${GROUP_COLOURS.map(([fill], i) => `<circle cx="60" cy="60" r="52" fill="none" stroke="${fill}" stroke-width="12" stroke-dasharray="${2 * Math.PI * 52 / 16} 999" transform="rotate(${i * 22.5 - 90} 60 60)"/>`).join('')}
            <circle cx="60" cy="60" r="43" fill="#047857" stroke="#fff" stroke-width="4"/>
            <path class="seal-check" d="M40 61l14 14 27-29" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
