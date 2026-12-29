
        // ============================================================
        // GROUP COLOURS AND PICTURES
        // ============================================================
        // One colour per group, after the 18 Pokémon types (in every theme and picture): [background, text on it]
        const GROUP_COLOURS = [['#C2410C', '#ffffff'], ['#1D68C4', '#ffffff'], ['#2E7D32', '#ffffff'], ['#F6C927', '#1b1b1f'], ['#CC2A69', '#ffffff'], ['#7ED6DB', '#1b1b1f'], ['#8636A6', '#ffffff'], ['#CF9445', '#1b1b1f'],
            ['#F2A2C6', '#1b1b1f'], ['#4A3CC0', '#ffffff'], ['#A6BE2A', '#1b1b1f'], ['#76603A', '#ffffff'], ['#9FB7F0', '#1b1b1f'], ['#971D30', '#ffffff'], ['#55707F', '#ffffff'], ['#4B4075', '#ffffff']];
        const groupColour = letter => GROUP_COLOURS[letter.charCodeAt(0) - 65];

        // The round in which two players of a group meet, as a table: meets[a][b], by their place in the group's list
        function groupGrid(g) {
            const at = new Map(g.players.map((n, i) => [n, i])), meets = g.players.map(() => []);
            g.rounds.forEach((r, i) => r.matches.forEach(([a, b]) => { meets[at.get(a)][at.get(b)] = meets[at.get(b)][at.get(a)] = i + 1; }));
            return meets;
        }

        // The lines of a group's table: without standings in the order of the list with the rounds, otherwise ranked, with the scores
        function groupRows(g, ranked) {
            const meets = groupGrid(g), at = new Map(g.players.map((n, i) => [n, i]));
            if (!ranked) return g.players.map((name, a) => ({ name, pos: a + 1, cells: g.players.map((_, b) => ({ text: a === b ? '' : String(meets[a][b]) })) }));
            const results = new Map(ranked.matches.filter(m => m.result).flatMap(m => m.sides.map((name, side) => [`${at.get(name)}|${at.get(m.sides[1 - side])}`, { text: scoreFor(m.result, side), state: m.result[0] === side ? 'won' : 'lost' }])));
            return ranked.table.map(row => ({ ...row, cells: ranked.table.map(other => row === other ? { text: '' }
                : results.get(`${at.get(row.name)}|${at.get(other.name)}`) || { text: `R${meets[at.get(row.name)][at.get(other.name)]}` }) }));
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

        // Every group with its grid, laid out as close to a wide screen's shape as the number of groups allows
        // With results (one entry of standings() per group) the players are in order, and the boxes hold the scores.
        function groupsPicture(groups, event, caption, tables = null) {
            const most = Math.max(...groups.map(g => g.players.length)), S = tables ? 32 : 26, M = 16, GAP = 14;
            const room = Math.ceil(Math.min(190, Math.max(64, ...groups.flatMap(g => g.players.map(n => textWidth(n, 14, 600)))))), nameW = room + 14, extra = tables ? 88 : 0, W = Math.max(150, 30 + nameW + most * S + 10 + extra), H = 34 + S + most * S + 10;
            // Rows that are not full look unfinished, so they count against a layout
            const shape = c => { const r = Math.ceil(groups.length / c); return Math.abs(Math.log((c * (W + GAP)) / (r * (H + GAP) + 90) / 1.5)) + (r * c - groups.length) / groups.length; };
            let cols = 1;
            for (let c = 2; c <= groups.length; c++) if (shape(c) < shape(cols)) cols = c;
            const rows = Math.ceil(groups.length / cols), width = Math.max(460, M * 2 + cols * W + (cols - 1) * GAP);
            const left = (width - cols * W - (cols - 1) * GAP) / 2, head = 62 + caption.length * 15;
            const { svg, add } = startPicture(width, head + rows * H + (rows - 1) * GAP + M + 18, `Groups and rounds of ${plural(groups.length, 'group')}`, eventTitle(event, 'Groups'), caption);
            groups.forEach((g, k) => {
                const x = left + k % cols * (W + GAP), y = head + Math.floor(k / cols) * (H + GAP), [fill, ink] = groupColour(g.letter), rows = groupRows(g, tables?.[k]);
                add('rect', { x, y, width: W, height: H, rx: 8, fill: '#1e293b' });
                add('path', { d: `M${x} ${y + 30}V${y + 8}a8 8 0 0 1 8 -8H${x + W - 8}a8 8 0 0 1 8 8V${y + 30}Z`, fill });
                add('text', { x: x + 12, y: y + 23, 'font-size': 24, 'font-family': TITLE_FONT, fill: ink }, `Group ${g.letter}`);
                const gx = x + 30 + nameW, gy = y + 34 + S, cell = (cx, cy, t, more) => add('text', { x: cx + S / 2, y: cy + S / 2 + 4, 'font-size': 12, 'text-anchor': 'middle', fill: '#cbd5e1', ...more }, t);
                const colour = { won: '#86efac', lost: '#fca5a5' };
                rows.forEach((row, a) => {
                    if (a % 2 === 0) add('rect', { x: x + 6, y: gy + a * S, width: W - 12, height: S, fill: '#27364d' });
                    cell(gx + a * S, gy - S, a + 1, { fill: '#94a3b8' });
                    cell(x + 4, gy + a * S, row.pos, { fill: '#94a3b8' });
                    add('text', { x: x + 32, y: gy + a * S + S / 2 + 5, 'font-size': 14, 'font-weight': 600, fill: '#f1f5f9' }, shorten(row.name, room, 14, 600));
                    row.cells.forEach((box, b) => {
                        if (a === b) add('rect', { x: gx + a * S + 2, y: gy + a * S + 2, width: S - 4, height: S - 4, rx: 3, fill });
                        else cell(gx + b * S, gy + a * S, box.text, box.state ? { fill: colour[box.state], 'font-weight': 600 } : tables ? { fill: '#94a3b8', 'font-size': 11 } : {});
                    });
                    if (!tables) return;
                    const end = gx + most * S;
                    if (a === 0) { cell(end + 8, gy - S, 'W–L', { fill: '#94a3b8' }); cell(end + 48, gy - S, 'Diff', { fill: '#94a3b8' }); }
                    cell(end + 8, gy + a * S, `${row.won}–${row.lost}`, { 'font-weight': 700, fill: '#f1f5f9' });
                    cell(end + 48, gy + a * S, signed(row.diff));
                });
            });
            add('text', { x: M, y: Number(svg.getAttribute('height')) - 12, 'font-size': 11, fill: '#94a3b8' }, tables ? 'Each box is the score of the player on that line. R1, R2 and so on: still to be played, in that round. Diff: game difference.'
                : 'The number in a box is the round in which those two players meet.');
            return svg;
        }

        async function picturePng(svg) {
            const copy = svg.cloneNode(true), style = document.createElementNS(SVG_NS, 'style');
            // A picture cannot use the page's fonts, so it takes the title font with it
            style.textContent = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch (e) { return []; } }).filter(r => /^@font-face/.test(r.cssText) && /Jersey/.test(r.cssText)).map(r => r.cssText).join('');
            copy.prepend(style);
            const img = new Image();
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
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
            if (activeTab === 'play') return playPicture();
            if (lastDraw?.drawn) return groupsPicture(lastDraw.drawn, lastDraw.event, pictureCaption(lastDraw));
            return document.querySelector('#bracket-view svg');
        }
        // The same with the results so far
        function playPicture() {
            const state = playState();
            if (!state) return null;
            if (state.groups) return groupsPicture(lastDraw.drawn, lastDraw.event, pictureCaption(lastDraw), state.groups);
            return state.knockout ? bracketPicture(lastDraw.pairs, lastDraw, lastDraw.event, pictureCaption(lastDraw), state.results).svg : null;
        }
        const pictureCaption = d => [d.admittedUnseeded.length || d.drawn ? `Drawn from drand quicknet round #${roundFor(Number(d.ts)).round}, ${new Date(Number(d.ts) * 1000).toUTCString()}`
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
