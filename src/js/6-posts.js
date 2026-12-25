        // ---- Rich posts: one document model, rendered as Markdown, BBCode or HTML ----
        const PREVIEW_BASE = 'text-xs sm:text-sm text-slate-800 dark:text-slate-100 break-words leading-relaxed bg-slate-50 dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700';
        let copyFormat = 'md'; // 'md' or 'bb'

        // ==== PURE ====
        function escMd(t, lineStart = false) {
            t = t.replace(/([\\`*_\[\]<>~])/g, '\\$1');
            if (lineStart) t = t.replace(/^([-+#])/, '\\$1').replace(/^(\d+)([.)])/, '$1\\$2');
            return t;
        }

        const mdUrl = u => u.replace(/[()\s]/g, c => ({ '(': '%28', ')': '%29', ' ': '%20' }[c]));

        // Inline parts: a string, {b}, {code} or {a: url, t: text}
        function inlineOut(parts, fmt) {
            return parts.map((x, i) => {
                if (typeof x === 'string') return fmt === 'html' ? escapeHtml(x) : fmt === 'md' ? escMd(x, i === 0) : x.replace(/\[(?=[A-Za-z\/*])/g, '[\u200B');
                if (x.b !== undefined) {
                    const t = inlineOut([x.b], fmt);
                    return fmt === 'html' ? `<strong>${t}</strong>` : fmt === 'md' ? `**${t}**` : `[B]${t}[/B]`;
                }
                if (x.code !== undefined) {
                    return fmt === 'html' ? `<code>${escapeHtml(x.code)}</code>` : fmt === 'md' ? '`' + x.code + '`' : `[ICODE]${x.code}[/ICODE]`;
                }
                if (fmt === 'html') return `<a href="${escapeHtml(x.a)}" target="_blank" rel="noopener noreferrer">${escapeHtml(x.t)}</a>`;
                return fmt === 'md' ? `[${escMd(x.t)}](${mdUrl(x.a)})` : `[URL=${x.a}]${x.t}[/URL]`;
            }).join('');
        }

        // Blocks: {h} heading, {lines} paragraph, {quote: true, lines} quote box, {list: 'ol'|'ul', items} list
        function renderDoc(blocks, fmt) {
            const out = blocks.map(b => {
                if (b.h !== undefined) {
                    return fmt === 'html' ? `<h2>${escapeHtml(b.h)}</h2>` : fmt === 'md' ? `## ${escMd(b.h)}` : `[HEADING=2]${b.h}[/HEADING]`;
                }
                if (b.list) {
                    const items = b.items.map(l => inlineOut(l, fmt));
                    if (fmt === 'html') return `<${b.list}>${items.map(i => `<li>${i}</li>`).join('')}</${b.list}>`;
                    if (fmt === 'md') return items.map((it, i) => (b.list === 'ol' ? `${i + 1}. ` : '- ') + it).join('\n');
                    return `[LIST${b.list === 'ol' ? '=1' : ''}]\n${items.map(i => '[*]' + i).join('\n')}\n[/LIST]`;
                }
                const lines = b.lines.map(l => inlineOut(l, fmt));
                if (b.quote) {
                    if (fmt === 'html') return `<blockquote>${lines.join('<br>')}</blockquote>`;
                    if (fmt === 'md') return lines.map((l, i) => '> ' + l + (i < lines.length - 1 ? '  ' : '')).join('\n');
                    return `[QUOTE]\n${lines.join('\n')}\n[/QUOTE]`;
                }
                if (fmt === 'html') return `<p>${lines.join('<br>')}</p>`;
                return lines.join(fmt === 'md' ? '  \n' : '\n');
            });
            return out.join(fmt === 'html' ? '' : '\n\n');
        }

        // Turn a pasted Markdown / BBCode / plain post back into plain lines, remembering which sit in a quote box
        function postLines(raw, bb) {
            let t = raw.replace(/\r/g, '');
            // BBCode tags are only interpreted in BBCode posts, so a Markdown post whose player name looks like a tag stays intact
            if (bb) t = t
                .replace(/\[(\/?)QUOTE(?:=[^\]]*)?\]/gi, (m, c) => `\n\u0001${c ? 'E' : 'S'}\n`)
                .replace(/\[\*\]\s*/g, '\n- ')
                .replace(/\[\/?(?:B|I|U|ICODE|CODE|HEADING(?:=\d)?|LIST(?:=[^\]]*)?|URL(?:=[^\]]*)?)\]/gi, '');
            let inQuote = false;
            const out = [];
            for (let line of t.split('\n')) {
                if (line === '\u0001S') { inQuote = true; continue; }
                if (line === '\u0001E') { inQuote = false; continue; }
                let quote = inQuote;
                const m = line.match(/^\s*>\s?(.*)$/);
                if (m) { quote = true; line = m[1]; }
                line = line.trim().replace(/^#{1,6}\s+/, '');
                if (!quote && !/^(?:[-*+]|\d+[.)])\s/.test(line) && !/^(?:\*\*)?(?:community|tournament|round):/i.test(line)) line = line.replace(/\*\*/g, '').replace(/`/g, '');
                if (!bb) line = line.replace(/\\([\\`*_\[\]<>~#+\-.)])/g, '$1');
                out.push({ text: line.replace(/\u200B/g, '').trim(), quote });
            }
            return out;
        }

        function parsePost(raw) {
            const bb = /(^|[^\\])\[(?:QUOTE|HEADING|LIST)/i.test(raw); // an escaped \[ in a Markdown post is a player name, not a BBCode tag
            const lines = postLines(raw, bb);
            const plain = lines.map(l => l.text).join('\n');
            const res = {};
            const tsMatches = [...plain.matchAll(/Unix timestamp\s*:?\s*(\d{9,})/gi)].map(m => m[1]);
            const uniqueTs = [...new Set(tsMatches)];
            if (uniqueTs.length) {
                res.ts = uniqueTs[0];
                res.timestamps = uniqueTs;
                res.ambiguousTs = uniqueTs.length > 1;
            }
            // The policy line also says "fingerprint", so take it out before looking for the list's
            const fp = plain.replace(/draw policy fingerprint[^\n]*/gi, '').match(/fingerprint[^\n]*?\b([0-9a-f]{64})\b/i);
            if (fp) res.hash = fp[1].toLowerCase();
            const policyFp = plain.match(/draw policy fingerprint[^\n]*?\b([0-9a-f]{64})\b/i);
            if (policyFp) res.policyHash = policyFp[1].toLowerCase();

            const versions = [...plain.matchAll(/^(?:\*\*)?Version:(?:\*\*)?\s*(\d+)/gim)].map(m => Number(m[1]));
            if (versions.length) res.rules = Math.max(...versions);
            for (const key of ['community', 'tournament', 'round']) {
                const re = new RegExp(`^(?:\\*\\*)?${key}:(?:\\*\\*)?\\s+(.*)$`, 'i');
                const found = [...new Set(lines.filter(l => !l.quote).map(l => l.text.match(re)?.[1].trim()).filter(Boolean))];
                if (found.length) res[key] = found[0];
                if (found.length > 1) (res.conflicts = res.conflicts || []).push(key);
            }

            const seeded = [], unseeded = [];
            let section = null, sawList = false;
            for (const { text, quote } of lines) {
                if (!text) continue;
                if (!quote && /^seeded players\b/i.test(text)) { section = 's'; sawList = true; continue; }
                if (!quote && /^unseeded players\b/i.test(text)) { section = 'u'; sawList = true; continue; }
                const item = text.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
                if (section && item && !quote) (section === 's' ? seeded : unseeded).push(item[1].trim());
                else section = null;
            }
            if (sawList) { res.seeded = seeded; res.unseeded = unseeded; }

            // The substitute quote box is read on its own, so its names are never mistaken for pairings
            const subs = [], subLines = new Set();
            let inSubs = false;
            for (const l of lines) {
                if (!l.text) continue;
                if (/^\**substitutes \(priority order\)/i.test(l.text)) { inSubs = true; continue; }
                const item = inSubs && l.text.replace(/^~~(.*)~~$/, '$1').replace(/^\[s\](.*)\[\/s\]$/i, '$1').match(/^\d+[.)]\s+(.+)$/);
                if (item) { subs.push(item[1].trim()); subLines.add(l); }
                else inSubs = false;
            }
            if (subs.length) res.substitutes = subs;

            const vs = / vs\.? /i;
            let pairs = lines.filter(l => l.quote && !subLines.has(l) && vs.test(l.text) && !/fingerprint[^\n]*[0-9a-f]{64}/i.test(l.text)).map(l => l.text);
            if (!pairs.length) {
                pairs = lines.filter(l => !l.quote && !subLines.has(l) && !/^(version|community|tournament|round|author):/i.test(l.text) && vs.test(l.text) && !/^(?:[-*+]|\d+[.)])\s/.test(l.text)
                    && !/^(?:(?:draw time|draw policy|check it|verify|drand|list fingerprint|bracket|randomness|unseeded)\b[^:]*:|check the result|the final player list)/i.test(l.text)).map(l => l.text);
            }
            if (pairs.length) res.pairings = pairs;
            if (/^bracket:\s*not padded/im.test(plain)) res.pad = false;
            const byeMatch = plain.match(/^maximum bye percentage:\s*(50% \[?-1\]?|25%|10%|0%)/im);
            if (byeMatch) res.byeCap = /50%/i.test(byeMatch[1]) ? 'half-minus-one' : ({ '25': '0.25', '10': '0.10', '0': '0' })[String(parseFloat(byeMatch[1]))];
            const fcfsMatch = plain.match(/^(?:fcfs|first-come-first-serve) percentage:\s*(100|62\.5|0)%/im);
            if (fcfsMatch) res.fcfs = String(parseFloat(fcfsMatch[1]) / 100);
            return res;
        }

        function b64urlEncode(str) {
            let bin = '';
            new TextEncoder().encode(str).forEach(b => { bin += String.fromCharCode(b); });
            return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        }

        function b64urlDecode(s) {
            s = s.replace(/-/g, '+').replace(/_/g, '/');
            while (s.length % 4) s += '=';
            return new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
        }
        // ==== END PURE ====

        const verifyUrl = payload => `${pageUrl()}#v=${b64urlEncode(JSON.stringify(payload))}`;

        function announcementDoc(ts) {
            const blocks = [
                { h: 'Pairings announcement' },
                { lines: [
                    [{ b: 'Draw time:' }, ` ${new Date(ts * 1000).toUTCString()} (Unix timestamp `, { code: String(ts) }, ')'],
                    [{ b: 'Randomness:' }, ` drand quicknet round #${roundFor(ts).round}`]
                ] },
                { lines: [['The final player list (including unseeded signup order), its SHA-256 fingerprint and the draw-policy fingerprint will be posted before this time.']] },
                { quote: true, lines: [['The published bye limit and First-Come-First-Serve percentage determine which unseeded players enter the bracket. First-Come-First-Serve places are reserved in signup order; remaining places and substitute priority are determined by ', { code: 'SHA-256(randomness + "|" + name)' }, '.']] }
            ];
            if (pageUrl()) blocks.push({ lines: [['Check the result at ', { a: pageUrl(), t: pageUrl() }]] });
            return blocks;
        }

        // Community, tournament, round and author: a heading for the posts. All but the author are in the fingerprints.
        function eventBlocks() {
            const lines = [['Community:', 'gen-community'], ['Tournament:', 'gen-tournament'], ['Round:', 'gen-round'], ['Author:', 'gen-author']]
                .map(([title, id]) => [title, document.getElementById(id).value.replace(/\s+/g, ' ').trim()])
                .filter(([, v]) => v).map(([title, v]) => [{ b: title }, ` ${v}`]);
            return [{ lines: [[{ b: 'Version:' }, ' 1'], ...lines] }];
        }

        function listPostDoc(ts, seeded, unseeded, hash, policyFingerprint, opts) {
            const blocks = [
                { h: 'Final player list' },
                ...eventBlocks(),
                { lines: [
                    [{ b: 'Draw time:' }, ` ${new Date(ts * 1000).toUTCString()} (Unix timestamp `, { code: String(ts) }, ')'],
                    [{ b: 'Bracket:' }, opts.pad === false ? ' not padded to a power of 2 (first plays last)' : ' padded to a power of 2'],
                    ...(opts.pad === false ? [] : [[{ b: 'Maximum bye percentage:' }, ` ${opts.byeCap === 'half-minus-one' ? '50% [-1]' : Number(opts.byeCap) * 100 + '%'}`], [{ b: 'First-Come-First-Serve percentage:' }, ` ${Number(opts.fcfs) * 100}%`]])
                ] }
            ];
            if (seeded.length) blocks.push({ lines: [[{ b: 'Seeded players (in seed order)' }]] }, { list: 'ol', items: seeded.map(n => [n]) });
            if (unseeded.length) blocks.push({ lines: [[{ b: 'Unseeded players' }]] }, { list: 'ul', items: unseeded.map(n => [n]) });
            blocks.push({ quote: true, lines: [['SHA-256 fingerprint of this list: ', { code: hash }], ['Draw policy fingerprint: ', { code: policyFingerprint }]] });
            blocks.push({ quote: true, lines: [['The draw policy is committed with this fingerprint. Changing bracket padding, the maximum bye percentage or the First-Come-First-Serve percentage changes the policy fingerprint. Publish a new commitment if any setting must change.']] });
            if (pageUrl()) blocks.push({ lines: [['Check the result at ', { a: pageUrl(), t: pageUrl() }]] });
            return blocks;
        }

        function resultsDoc() {
            if (!lastDraw || !/^\d+$/.test(lastDraw.ts)) return null;
            const ts = Number(lastDraw.ts);
            const { round } = roundFor(ts);
            const pairings = document.getElementById('plain-text-output').value.split(/\r?\n/).filter(Boolean);
            const blocks = [
                { h: 'Pairings' },
                ...eventBlocks(),
                { lines: [
                    [{ b: 'Draw time:' }, ` ${new Date(ts * 1000).toUTCString()} (Unix timestamp `, { code: lastDraw.ts }, ')'],
                    [{ b: `drand quicknet round #${round}:` }, ' ', { code: lastDraw.seed }],
                    [{ b: 'Check it:' }, ' ', { a: drandUrl(round), t: drandUrl(round) }],
                    [{ b: 'List fingerprint:' }, ' ', { code: lastDraw.hash }],
                    ...(lastDraw.pad === false ? [[{ b: 'Bracket:' }, ' not padded to a power of 2 (first plays last)']] : [[{ b: 'Maximum bye percentage:' }, ` ${lastDraw.byeCap === 'half-minus-one' ? '50% [-1]' : Number(lastDraw.byeCap) * 100 + '%'}`], [{ b: 'First-Come-First-Serve percentage:' }, ` ${Number(lastDraw.fcfs) * 100}%`]]),
                    [{ b: 'Draw policy fingerprint:' }, ' ', { code: lastDraw.policyHash }]
                ] },
                { h: 'Draw audit summary' },
                { lines: [
                    [{ b: 'Bracket slots:' }, ` ${lastDraw.bracketSize}`],
                    [{ b: 'Players entering:' }, ` ${lastDraw.seededCount + lastDraw.admittedUnseeded.length}`],
                    [{ b: 'Byes:' }, ` ${lastDraw.bracketSize - lastDraw.seededCount - lastDraw.admittedUnseeded.length}`],
                    [{ b: 'Seeded entrants:' }, ` ${lastDraw.seededCount}`],
                    [{ b: 'Unseeded entrants:' }, ` ${lastDraw.admittedUnseeded.length}`],
                    [{ b: 'First-Come-First-Serve admissions:' }, ` ${lastDraw.pad === false ? 'N/A' : lastDraw.admissionRecords.filter(x => x.status === 'Admitted (First-Come-First-Serve)').length}`],
                    [{ b: 'SHA-256 admissions:' }, ` ${lastDraw.pad === false ? 'N/A' : lastDraw.admissionRecords.filter(x => x.status === 'Admitted (SHA-256)').length}`],
                    [{ b: 'Substitutes:' }, ` ${lastDraw.substitutes.length}`]
                ] },
                ...(lastDraw.admissionRecords.length ? [{ h: 'Unseeded admission audit' }, { list: 'ul', items: lastDraw.admissionRecords.map(x => [`${x.name} — ${x.status}`]) }] : []),
                { quote: true, lines: pairings.map(l => [l]) },
                ...(lastDraw.substitutes?.length ? [{ quote: true, lines: [[{ b: 'Substitutes (priority order):' }], ...lastDraw.substitutes.map((n, i) => [`${i + 1}. ${n}`]), ['Replacement procedure: if an entrant withdraws before the tournament begins, the highest-priority available substitute takes that place. Mark the substitute as used on the post; for further withdrawals, take the next unused one.']] }] : [])
            ];
            if (pageUrl()) {
                const link = verifyUrl({ t: lastDraw.ts, s: lastDraw.seeded, u: lastDraw.players, c: pairings.join('\n'), h: lastDraw.hash, g: lastDraw.policyHash, cm: lastDraw.event.community, tn: lastDraw.event.tournament, rd: lastDraw.event.round, ...(lastDraw.pad === false ? { p: 0 } : {}), q: lastDraw.byeCap || 'half-minus-one', f: lastDraw.fcfs ?? 0, r: lastDraw.substitutes.join('\n') });
                blocks.push({ lines: [[{ b: 'Verify:' }, ' ', { a: link, t: 'check this draw in the verifier' }]] });
            }
            return blocks;
        }

        function buildResultsPost() {
            const doc = resultsDoc();
            return doc ? renderDoc(doc, copyFormat) : document.getElementById('plain-text-output').value;
        }

        function renderPreview(el) {
            const source = el.dataset.source === '1';
            const clip = el.dataset.clip ? ' ' + el.dataset.clip : '';   // e.g. a height limit with its own scrollbar
            if (!el._blocks) {
                el.className = PREVIEW_BASE + clip;
                el.textContent = el.dataset.empty || '';
                return;
            }
            el.className = PREVIEW_BASE + clip + (source ? ' font-mono whitespace-pre-wrap' : ' rich');
            if (source) el.textContent = renderDoc(el._blocks, copyFormat);
            else el.innerHTML = renderDoc(el._blocks, 'html'); // every piece is escaped in inlineOut / renderDoc
        }

        function setPreview(id, blocks) {
            const el = document.getElementById(id);
            el._blocks = blocks;
            renderPreview(el);
        }

