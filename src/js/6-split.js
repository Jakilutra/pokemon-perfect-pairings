
        // ============================================================
        // SPLITTING A POST INTO DISCORD MESSAGES
        // ============================================================
        let hasNitro = false;
        const discordLimit = () => hasNitro ? DISCORD_NITRO_LIMIT : DISCORD_LIMIT;

        // The Markdown messages for a post, each within the limit. A group, list or box is only divided when it would not fit in a message by itself:
        // a group between two rounds, anything else between two lines.
        function splitPost(blocks, limit, name) {
            const whole = renderDoc(blocks, 'md');
            if (whole.length <= limit) return [whole];
            const room = limit - 50;   // for the "part 1 of 3" line
            const fits = list => renderDoc(list, 'md').length <= room;
            const messages = [];
            let current = [];
            const send = () => { if (current.length) messages.push(current); current = []; };
            for (let i = 0; i < blocks.length; i++) {
                // A heading, or the title of a list, stays with what follows it
                const unit = [blocks[i]];
                while (i + 1 < blocks.length && (blocks[i].h !== undefined || (blocks[i].lines && !blocks[i].quote && blocks[i + 1].list))) unit.push(blocks[++i]);
                if (fits([...current, ...unit])) { current.push(...unit); continue; }
                if (fits(unit)) { send(); current = unit; continue; }
                const big = unit[unit.length - 1];
                if (big.optional) continue;   // a verify link longer than a message
                splitUnit(unit.slice(0, -1), big);
            }
            send();

            function splitUnit(lead, big) {
                const isRound = line => /^Round (?!1$)\d+$/.test(line[0]?.b ?? '');
                let atoms = [];
                for (const line of big.list ? big.items : big.lines) {
                    if (big.quote && big.rounds && atoms.length && !isRound(line)) atoms[atoms.length - 1].push(line); else atoms.push([line]);
                }
                // What a continued part starts with, so it can still be told whose names these are: the list's title, or the box's first line
                const again = lead.filter(b => b.lines).map(b => ({ lines: [[{ b: `${b.lines[0][0].b} (continued)` }]] }));
                let done = 0, part = [];
                const make = lines => done === 0 ? [...lead, big.list ? { ...big, items: lines } : { ...big, lines }]
                    : big.list ? [...again, { ...big, items: lines, start: done + 1 }] : [{ ...big, lines: [...(big.again ? [big.again] : []), ...lines] }];
                atoms = atoms.flatMap(a => fits(make(a)) ? [a] : a.map(line => [line]));   // a round longer than a message
                for (const atom of atoms) {
                    if (!fits([...current, ...make([...part, ...atom])])) {
                        if (part.length) { current.push(...make(part)); done += part.length; part = []; }
                        send();
                    }
                    part.push(...atom);
                }
                current.push(...make(part));
            }
            return messages.map((m, i) => `${renderDoc(m, 'md')}\n\n-# ${name}, part ${i + 1} of ${messages.length}`);
        }

        // "Player list, part 2 of 3": which parts of a split post are missing from a paste
        const PART_LINE = /^(Player list|Pairings|Format announcement), part (\d+) of (\d+)$/i;
        function missingParts(lines) {
            const posts = new Map();
            for (const l of lines) {
                const m = !l.quote && l.text.match(PART_LINE);
                if (!m) continue;
                const name = m[1].toLowerCase(), total = Math.min(Number(m[3]), 500);
                const missing = posts.get(name) || posts.set(name, new Set(Array.from({ length: total }, (_, i) => i + 1))).get(name);
                missing.delete(Number(m[2]));
            }
            return [...posts].filter(([, missing]) => missing.size).map(([name, missing]) => `${missing.size === 1 ? 'part' : 'parts'} ${listed([...missing])} of the ${name}${name === 'format announcement' ? '' : ' post'}`);
        }

        // The part buttons under the long posts
        const PART_BOXES = { 'list-preview': { box: 'list-parts', name: 'Player list' }, 'res-preview': { box: 'res-parts', name: 'Pairings' },
            'play-preview': { box: 'play-parts', name: 'Results' }, 'tp-preview': { box: 'ann-parts', name: 'Format announcement' }, 'ch-preview': { box: 'ch-parts', name: 'Challenge' }, 'remind-preview': { box: 'remind-parts', name: 'Reminder' }, 'ch-remind-preview': { box: 'ch-remind-parts', name: 'Reminder' } };
        const postParts = id => splitPost(document.getElementById(id)._blocks, discordLimit(), PART_BOXES[id].name);
        function showParts(id) {
            const { box: boxId } = PART_BOXES[id], box = document.getElementById(boxId), blocks = document.getElementById(id)._blocks;
            const length = blocks && copyFormat === 'md' ? renderDoc(blocks, 'md').length : 0;
            box.classList.toggle('hidden', length <= DISCORD_LIMIT);
            if (length <= DISCORD_LIMIT) { box.dataset.parts = ''; return; }
            const parts = postParts(id), key = parts.join('\u0000');
            if (box.dataset.parts === key) return;   // unchanged, so the ticks of the parts already copied stay
            box.dataset.parts = key;
            const fitsOne = parts.length === 1;
            box.querySelector('[data-parts-text]').textContent = fitsOne ? `${length.toLocaleString('en-GB')} characters: fits in one Discord message with Nitro.`
                : `${length.toLocaleString('en-GB')} characters is too long for one Discord message. Copy and post these ${parts.length} parts in order:`;
            box.querySelector('[data-parts-buttons]').replaceChildren(...(fitsOne ? [] : parts.map((_, i) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.dataset.part = i;
                b.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition active:scale-95';
                b.textContent = `Copy part ${i + 1}`;
                return b;
            })));
        }
        function partCopied(id, i) {
            const b = document.querySelector(`#${PART_BOXES[id].box} [data-part="${i}"]`);
            if (b) b.textContent = `✓ Part ${i + 1} copied`;
        }
