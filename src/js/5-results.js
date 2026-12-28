        function getOptions() {
            return {
                version: drawVersion,
                format: document.getElementById('opt-format').value,
                groups: Number(document.getElementById('opt-groups').value),
                groupMax: Number(document.getElementById('opt-group-max').value),
                pad: document.getElementById('opt-pad').checked,
                byeCap: document.getElementById('opt-bye-cap').value,
                fcfs: Number(document.getElementById('opt-fcfs').value),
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
            const nm = n => {
                const a = atSign(n, at);
                return wrap && needsWrap(n) ? `(${a}${n})` : `${a}${n}`;
            };
            return `${tags ? `[${r1}] ` : ''}${nm(p1)} vs ${nm(p2)}${tags ? ` [${r2}]` : ''}`;
        }

        function canon(line) {
            return line.replace(/ vs\.? /gi, ' vs ');
        }

        // Two halves meeting at the final. Drawn with its own dark colours so it looks the same on screen and as a PNG.
        function renderBracket(pairs, opts, event = {}, caption = '') {
            const view = document.getElementById('bracket-view');
            const show = !isRR(opts) && opts.pad !== false && pairs.length > 0;
            document.getElementById('bracket-section').classList.toggle('hidden', !show);
            view.replaceChildren();
            if (!show) return;
            const size = pairs.length * 2, rounds = Math.round(Math.log2(size)), cols = rounds * 2 - 1;
            const wide = t => [...t].reduce((n, c) => n + (c.codePointAt(0) > 0x2E7F ? 2 : 1), 0);
            const slot = (name, rank) => ({ name: atSign(name, opts.at && 'post') + name,
                rank: opts.tags !== false && !isBye(name) ? rank : null, bye: isBye(name) });
            const first = pairs.map(([a, b, ra, rb]) => [slot(a, ra), slot(b, rb)]);
            const chars = Math.min(28, Math.max(14, ...first.flat().map(x => wide(x.name) + 5)));
            const W = chars * 8 + 16, G = 28, H = 24, unit = 62, M = 16, top = 76;
            const half = Math.max(1, size / 4) * unit;
            const width = M * 2 + cols * W + (cols - 1) * G, height = top + Math.max(half, unit * 2) + M;
            const mid = top + (height - top - M) / 2;
            const NS = 'http://www.w3.org/2000/svg';
            const add = (tag, attrs, text) => {
                const el = document.createElementNS(NS, tag);
                Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
                if (text !== undefined) el.textContent = text;
                svg.append(el);
                return el;
            };
            const svg = document.createElementNS(NS, 'svg');
            Object.entries({ xmlns: NS, width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `Bracket for ${size} slots`,
                'font-family': 'system-ui, sans-serif' }).forEach(([k, v]) => svg.setAttribute(k, v));
            add('rect', { width, height, fill: '#0f172a' });
            const title = [event.community, event.tournament, event.round && `Round ${event.round}`].filter(Boolean).join(' · ') || 'Bracket';
            add('text', { x: M, y: 24, 'font-size': 16, 'font-weight': 700, fill: '#f1f5f9' }, title);
            add('text', { x: M, y: 42, 'font-size': 11, fill: '#94a3b8' }, caption);
            const label = r => r === rounds - 1 ? 'Final' : r === rounds - 2 ? 'Semifinals' : r === rounds - 3 ? 'Quarterfinals' : `Round of ${size >> r}`;
            const box = (x, y, entry) => {   // y is the middle of the slot
                add('rect', { x, y: y - H / 2, width: W, height: H, rx: 4, fill: entry && !entry.bye ? '#1e293b' : '#0f172a', stroke: '#475569' });
                if (!entry) return;
                let name = entry.name;
                const room = chars - (entry.rank ? 5 : 0);
                if (wide(name) > room) { const c = [...name]; while (wide(c.join('')) > room - 1) c.pop(); name = c.join('') + '…'; }
                add('text', { x: x + 8, y: y + 4, 'font-size': 13, fill: entry.bye ? '#64748b' : '#f1f5f9' }, name).append(
                    Object.assign(document.createElementNS(NS, 'title'), { textContent: entry.name }));
                if (entry.rank) add('text', { x: x + W - 8, y: y + 4, 'font-size': 10, 'text-anchor': 'end', fill: '#94a3b8' }, `[${entry.rank}]`);
            };
            const line = (x1, y1, x2, y2) => add('path', { d: `M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`, fill: 'none', stroke: '#64748b' });
            const colX = c => M + c * (W + G);
            // Only byes are known in advance: whoever has one is already in round two
            const through = m => m && (m[0].bye ? m[1] : m[1].bye ? m[0] : null);
            const centre = (r, i) => mid - half / 2 + (i + 0.5) * unit * 2 ** r;
            for (const side of [0, 1]) {
                for (let r = 0; r < rounds - 1; r++) {
                    const col = side ? cols - 1 - r : r, count = size >> (r + 2);
                    add('text', { x: colX(col) + W / 2, y: 64, 'font-size': 11, 'font-weight': 700, 'text-anchor': 'middle', fill: '#cbd5e1' }, label(r));
                    for (let i = 0; i < count; i++) {
                        const n = side * count + i, y = centre(r, i);
                        const entries = r === 0 ? first[n] : r === 1 ? [through(first[2 * n]), through(first[2 * n + 1])] : [null, null];
                        box(colX(col), y - H / 2, entries[0]);
                        box(colX(col), y + H / 2, entries[1]);
                        const last = r === rounds - 2;
                        const py = last ? mid + (side ? H / 2 : -H / 2) : centre(r + 1, i >> 1) + (i % 2 ? H / 2 : -H / 2);
                        const next = side ? col - 1 : col + 1;
                        line(colX(col) + (side ? 0 : W), y, colX(next) + (side ? W : 0), py);
                    }
                }
            }
            const c = rounds - 1;
            add('text', { x: colX(c) + W / 2, y: 64, 'font-size': 11, 'font-weight': 700, 'text-anchor': 'middle', fill: '#cbd5e1' }, 'Final');
            const finalists = rounds === 1 ? first[0] : rounds === 2 ? [through(first[0]), through(first[1])] : [null, null];
            box(colX(c), mid - H / 2, finalists[0]);
            box(colX(c), mid + H / 2, finalists[1]);
            view.append(svg);
        }

        async function downloadBracket() {
            const svg = document.querySelector('#bracket-view svg');
            if (!svg) return;
            try {
                const img = new Image();
                img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
                await img.decode();
                const w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height'));
                const scale = Math.min(2, Math.sqrt(16e6 / (w * h)), 8192 / Math.max(w, h));   // Safari limits canvas size
                const canvas = document.createElement('canvas');
                canvas.width = Math.floor(w * scale); canvas.height = Math.floor(h * scale);
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
                const link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = (svg.querySelector('text').textContent.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'bracket') + '.png';
                document.body.append(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            } catch (e) {
                showToast('Could not create the image in this browser.', 'error');
            }
        }

        function showBoxes(pairs, opts = {}) {
            const tags = opts.tags !== false, pad = opts.pad !== false;
            const wrap = document.getElementById('pair-boxes');
            wrap.replaceChildren(...pairs.map(([p1, p2, r1, r2], idx) => {
                const row = document.createElement('div');
                row.className = 'contents text-sm';
                const num = document.createElement('span');
                num.className = 'text-xs text-slate-500 dark:text-slate-400 text-right';
                num.textContent = idx + 1;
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
                    if (tags) {
                        const seed = document.createElement('span');
                        seed.className = 'text-xs text-slate-500 dark:text-slate-400 shrink-0' + (i ? ' ml-auto' : '');
                        seed.textContent = `[${rank}]`;
                        if (i) box.append(text, seed); else box.append(seed, text);
                    } else {
                        box.append(text);
                    }
                    row.append(box);
                });
                return row;
            }));
            document.getElementById('pair-note').textContent = 'Row numbers are matches. ' + (tags ? '[n] is the slot in the seed order, where [1] is the top seed. ' : '') +
                (pad ? 'Winners of rows 1 and 2 meet, then rows 3 and 4, and so on.'
                     : 'Players are paired first against last, second against second-last, and so on. There is no bracket beyond this round.');
        }

        let lastDraw = null;
        const drandUrl = round => `https://api.drand.sh/${DRAND_CHAIN}/public/${round}`;
        const pageUrl = () => location.protocol.startsWith('http') ? location.origin + location.pathname : '';

