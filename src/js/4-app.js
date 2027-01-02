        document.addEventListener('DOMContentLoaded', () => {
            // Add synchronized line-number gutters to the editable player lists.
            ['gen-seeded', 'gen-players', 'ver-seeded', 'ver-players', 'names-forum', 'names-discord'].forEach(id => {
                const textarea = document.getElementById(id);
                if (!textarea) return;
                const wrapper = document.createElement('div');
                wrapper.className = 'numbered-list-input';
                textarea.parentNode.insertBefore(wrapper, textarea);
                wrapper.appendChild(textarea);
                const gutter = document.createElement('div');
                gutter.className = 'line-gutter';
                gutter.setAttribute('aria-hidden', 'true');
                wrapper.appendChild(gutter);
                const update = () => {
                    const lines = textarea.value.split('\n');
                    const filled = lines.map(l => l.replace(/\u200B/g, '').trim() !== '');
                    const last = filled.lastIndexOf(true);
                    // A blank line between names is not a player, so it gets no number and the numbers stay the seed or signup order.
                    // The converter's two boxes pair up by line, so there every line counts.
                    const skipBlank = !id.startsWith('names-');
                    let n = 0;
                    gutter.textContent = Array.from({ length: Math.max(textarea.rows || 1, lines.length) },
                        (_, i) => skipBlank && i < last && !filled[i] ? '' : ++n).join('\n');
                    gutter.style.lineHeight = getComputedStyle(textarea).lineHeight;
                    gutter.style.paddingTop = getComputedStyle(textarea).paddingTop;
                    // Room to scroll at least as far as the text can (its bottom padding and sideways scrollbar add height)
                    gutter.style.paddingBottom = '3rem';
                    gutter.scrollTop = textarea.scrollTop;
                };
                // One name per line, one number per line: never wrap a long name onto a second row, or every number below it would be off
                textarea.setAttribute('wrap', 'off');
                // Typing fires "input", but code that fills the box (Load Sample, Fill from post, Test in Verify Tab, Clear Fields) does not,
                // so also refresh whenever the value is set from script.
                const nativeValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
                Object.defineProperty(textarea, 'value', {
                    configurable: true,
                    get() { return nativeValue.get.call(this); },
                    set(v) { nativeValue.set.call(this, v); update(); }
                });
                textarea.addEventListener('input', update);
                textarea.addEventListener('scroll', () => { gutter.scrollTop = textarea.scrollTop; });
                if (window.ResizeObserver) new ResizeObserver(update).observe(textarea);
                update();
            });

            // Calculation guide: the plain text in #hash-guide-text is the single source. It is copied as it is (for chatbots)
            // and shown here as formatted sections: "N. Title" lines become headings, indented lines become code blocks.
            (function renderGuide() {
                const body = document.getElementById('hash-guide-body');
                const blocks = [];
                let current = null;
                document.getElementById('hash-guide-text').textContent.split('\n').slice(1).forEach(line => {   // line 1 is the title, which the section heading already shows
                    if (!line.trim()) { current = null; return; }
                    const type = line.startsWith('  ') ? 'code' : /^\d+\. \S/.test(line) ? 'head' : 'para';
                    if (!current || current.type !== type || type === 'head') { current = { type, lines: [] }; blocks.push(current); }
                    current.lines.push(line);
                });
                blocks.forEach(block => {
                    const el = document.createElement(block.type === 'head' ? 'h3' : block.type === 'code' ? 'pre' : 'p');
                    if (block.type === 'head') {
                        el.className = 'pt-3 text-xs sm:text-sm font-bold text-slate-900 dark:text-white';
                        el.textContent = block.lines[0];
                    } else if (block.type === 'code') {
                        el.className = 'px-3 py-2 text-xs font-mono leading-relaxed whitespace-pre overflow-x-auto text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg';
                        el.textContent = block.lines.map(l => l.slice(2)).join('\n');
                    } else {
                        const text = block.lines.join(' ');
                        el.className = 'text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300';
                        if (text.startsWith('Tip ')) el.className += ' rounded-lg border border-pp-blue/30 bg-pp-blueLight/70 dark:bg-blue-950/40 px-3 py-2 text-slate-700 dark:text-slate-200';
                        else if (text.startsWith('Example')) el.className += ' border-l-2 border-pp-blue pl-3';
                        el.textContent = text;
                    }
                    body.append(el);
                });
            })();

            // Calculation guide: opened from the "How every hash is calculated" links, and copyable for pasting into a chatbot
            document.querySelectorAll('[data-open-guide]').forEach(btn => btn.addEventListener('click', () => {
                const guide = document.getElementById('hash-guide');
                guide.open = true;
                if (guide.scrollIntoView) guide.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }));
            document.getElementById('btn-copy-guide').addEventListener('click', async () => {
                await copyText(document.getElementById('hash-guide-text').textContent,
                    'Calculation guide copied. Paste it into a chatbot together with the posts you want checked.');
            });

            // Theme picker
            const themeBtn = document.getElementById('btn-theme-toggle');
            const themeMenu = document.getElementById('theme-menu');
            const themeSwatchCss = t => `linear-gradient(135deg, ${t.sw[0]} 50%, ${t.sw[1]} 50%)`;
            let currentTheme = window.PP_THEMES.find(t => t.id === (document.documentElement.getAttribute('data-theme') || (document.documentElement.classList.contains('dark') ? 'dark' : 'light'))) || window.PP_THEMES[0];
            function renderThemeMenu() {
                document.getElementById('theme-current-swatch').style.background = themeSwatchCss(currentTheme);
                themeMenu.replaceChildren(...window.PP_THEMES.map((t, i) => {
                    const item = document.createElement('button');
                    const active = t.id === currentTheme.id;
                    item.type = 'button';
                    item.setAttribute('role', 'menuitemradio');
                    item.setAttribute('aria-checked', String(active));
                    item.dataset.theme = t.id;
                    item.className = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus:bg-slate-100 dark:focus:bg-slate-800' + (active ? ' font-semibold' : '') + (i === 2 ? ' mt-1 border-t border-pp-border dark:border-slate-700 rounded-t-none pt-2.5' : '');
                    const dot = document.createElement('span');
                    dot.className = 'w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 shrink-0';
                    dot.style.background = themeSwatchCss(t);
                    const name = document.createElement('span');
                    name.className = 'flex-1';
                    name.textContent = t.name;
                    item.append(dot, name);
                    if (active) {
                        const check = document.createElement('span');
                        check.className = 'text-xs text-pp-blue dark:text-blue-300';
                        check.textContent = '\u2713';
                        item.append(check);
                    }
                    return item;
                }));
            }
            function setThemeMenu(open, focusButton = false) {
                themeMenu.classList.toggle('hidden', !open);
                themeBtn.setAttribute('aria-expanded', String(open));
                if (open) themeMenu.querySelector('[aria-checked="true"]')?.focus();
                else if (focusButton) themeBtn.focus();
            }
            renderThemeMenu();
            themeBtn.addEventListener('click', () => setThemeMenu(themeMenu.classList.contains('hidden')));
            themeMenu.addEventListener('click', e => {
                const item = e.target.closest('[data-theme]');
                if (!item) return;
                currentTheme = window.ppApplyTheme(item.dataset.theme);
                try { localStorage.setItem('pp-theme', currentTheme.id); } catch (err) {}
                renderThemeMenu();
                setThemeMenu(false, true);
            });
            themeMenu.addEventListener('keydown', e => {
                const items = [...themeMenu.querySelectorAll('[data-theme]')];
                const at = items.indexOf(document.activeElement);
                if (e.key === 'ArrowDown') { e.preventDefault(); items[(at + 1) % items.length].focus(); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); items[(at - 1 + items.length) % items.length].focus(); }
                else if (e.key === 'Escape') { e.preventDefault(); setThemeMenu(false, true); }
                else if (e.key === 'Tab') setThemeMenu(false);
            });
            document.addEventListener('click', e => { if (!e.target.closest('#theme-picker')) setThemeMenu(false); });

            // Copy format (Markdown / BBCode) and preview source toggles
            try { copyFormat = localStorage.getItem('pp-copy-format') === 'bb' ? 'bb' : 'md'; } catch (e) {}
            document.querySelectorAll('.fmt-select').forEach(sel => {
                sel.value = copyFormat;
                sel.addEventListener('change', () => {
                    copyFormat = sel.value;
                    try { localStorage.setItem('pp-copy-format', copyFormat); } catch (e) {}
                    document.querySelectorAll('.fmt-select').forEach(o => o.value = copyFormat);
                    refreshPreviews();
                });
            });
            try { hasNitro = localStorage.getItem('pp-nitro') === '1'; } catch (e) {}
            document.querySelectorAll('.nitro-check').forEach(box => {
                box.checked = hasNitro;
                box.addEventListener('change', () => {
                    hasNitro = box.checked;
                    try { localStorage.setItem('pp-nitro', hasNitro ? '1' : '0'); } catch (e) {}
                    document.querySelectorAll('.nitro-check').forEach(o => { o.checked = hasNitro; });
                    Object.keys(PART_BOXES).forEach(showParts);
                });
            });
            refreshPreviews(); // draws the empty-state hint in each preview panel
            document.querySelectorAll('[data-source-toggle]').forEach(btn => btn.addEventListener('click', () => {
                const el = document.getElementById(btn.dataset.sourceToggle);
                el.dataset.source = el.dataset.source === '1' ? '0' : '1';
                btn.textContent = el.dataset.source === '1' ? 'Show preview' : 'Show source';
                renderPreview(el);
            }));

            // Output options: remembered, and applied straight away to a draw that is already on screen
            const optIds = { pad: 'opt-pad', reset: 'opt-reset', three: 'opt-three', playoff: 'opt-playoff', at: 'opt-at', tags: 'opt-tags' };
            const saveOptions = () => { try { localStorage.setItem('pp-options', JSON.stringify({ ...getOptions(), pad: document.getElementById('opt-pad').checked, three: document.getElementById('opt-three').checked, left: undefined, tiers: undefined, tierDraw: undefined, apart: undefined, rules: undefined, rulesHash: undefined, swiss: undefined, perTeam: document.getElementById('opt-team-size').value, rounds: document.getElementById('opt-rounds').value })); } catch (e) {} };
            restoreOptions = () => { try {
                const saved = JSON.parse(localStorage.getItem('pp-options') || '{}');
                Object.entries(optIds).forEach(([k, id]) => { if (typeof saved[k] === 'boolean') document.getElementById(id).checked = saved[k]; }); setThree(document.getElementById('opt-three').checked);
                // Only restore a select value that really is one of its options
                const restoreSelect = (id, value) => {
                    const sel = document.getElementById(id);
                    if (value !== undefined && [...sel.options].some(o => o.value === String(value))) sel.value = String(value);
                };
                restoreSelect('opt-bye-cap', saved.byeCap);
                restoreSelect('opt-fcfs', saved.fcfs);
                restoreSelect('opt-format', saved.format); restoreSelect('opt-team-size', saved.perTeam); forgetTeamSize('opt');
                restoreSelect('opt-groups', saved.groups);
                restoreSelect('opt-group-max', saved.groupMax);
                restoreSelect('opt-rounds', saved.rounds);
            } catch (e) {} };
            for (const tab of ['opt', 'ver']) {
                for (let n = 1; n <= MAX_GROUPS; n++) document.getElementById(`${tab}-groups`).add(new Option(String(n), n));
                for (let n = 3; n <= MAX_GROUP_SIZE; n++) document.getElementById(`${tab}-group-max`).add(new Option(String(n), n, n === MAX_GROUP_SIZE, n === MAX_GROUP_SIZE));
            }
            setupTeamMenus();
            document.getElementById('opt-rounds').replaceChildren(...lengthOptions());
            document.getElementById('opt-rounds').value = '5';
            optionDefaults = readOptions();
            restoreOptions();
            const onOptionChange = () => {
                saveOptions();
                updateFingerprint();
                if (lastDraw && !document.getElementById('gen-results-container').classList.contains('hidden')) {
                    regenQuiet = true;
                    document.getElementById('btn-generate').click();
                    regenQuiet = false;
                }
            };
            document.getElementById('opt-tiers').addEventListener('input', updatePlayerCounts);
            [...Object.values(optIds), 'opt-left', 'opt-tiers', 'opt-tier-draw', 'opt-bye-cap', 'opt-fcfs', 'opt-format', 'opt-groups', 'opt-group-max', 'opt-rounds'].forEach(id => document.getElementById(id).addEventListener('change', onOptionChange));
            // Teams can be typed or pasted with their players under them
            const tidy = () => {
                if (generateLocked() || !hasTeams({ format: document.getElementById('opt-format').value })) return;
                for (const id of ['gen-seeded', 'gen-players']) { const box = document.getElementById(id), text = tidyTeams(box.value); if (text !== box.value) { box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); } }
            };
            ['gen-seeded', 'gen-players', 'opt-format'].forEach(id => document.getElementById(id).addEventListener('change', tidy));
            // Do not restore a lock without restoring the exact committed inputs too.
            setPolicyLock(false);
            document.getElementById('btn-new-commitment').addEventListener('click', startNewCommitment);

            // Tabs
            document.getElementById('tab-generate').addEventListener('click', () => switchTab('generate'));
            ['tab-draw', 'btn-to-draw'].forEach(id => document.getElementById(id).addEventListener('click', () => switchTab('draw')));
            document.getElementById('btn-test-draw').addEventListener('click', () => { setGenTimestamp(Math.floor(Date.now() / 1000) - 6, true); switchTab('generate'); });   // a round that is certainly published
            document.querySelectorAll('.picture-copy').forEach(b => b.addEventListener('click', copyPicture));
            document.querySelectorAll('.picture-download').forEach(b => b.addEventListener('click', downloadPicture));
            setupIntro();
            setupFolds();
            setupPlay();
            setupExtras();
            setupReminders();
            setupChallenge();
            document.getElementById('tab-names').addEventListener('click', () => switchTab('names'));
            ['tab-play', 'btn-to-play'].forEach(id => document.getElementById(id).addEventListener('click', () => switchTab('play')));

            const el = id => document.getElementById(id);
            const saved = { 'gen-community': 'pp-community', 'gen-author': 'pp-author', 'names-forum': 'pp-names-forum', 'names-discord': 'pp-names-discord' };
            Object.entries(saved).forEach(([id, key]) => {
                try { el(id).value = localStorage.getItem(key) || ''; } catch (e) { /* storage blocked */ }
                el(id).addEventListener('input', () => { try { localStorage.setItem(key, el(id).value); } catch (e) { /* storage blocked */ } });
            });
            ['gen-community', 'gen-tournament', 'gen-round', 'gen-author'].forEach(id => el(id).addEventListener('input', () => {
                updateFingerprint();
                if (!el('gen-results-container').classList.contains('hidden')) setPreview('res-preview', resultsDoc());
            }));
            const lineList = id => el(id).value.split('\n').map(n => n.replace(/\s+/g, ' ').trim());
            const convert = (fromId, toId) => {
                const from = lineList(fromId), to = lineList(toId);
                const unpaired = from.filter((n, i) => !n !== !to[i]).length + to.slice(from.length).filter(Boolean).length;
                const repeated = from.filter((n, i) => n && from.indexOf(n) !== i);
                el('names-output').value = '';
                if (repeated.length) { el('names-status').textContent = `Listed twice: ${repeated[0]}`; return; }
                const r = convertPost(el('names-input').value, from, to);
                el('names-output').value = r.text;
                el('names-status').textContent = `${r.count} name${r.count === 1 ? '' : 's'} converted.` + (unpaired ? ` ${unpaired} line(s) have no partner.` : '');
            };
            const badge = text => { el('names-direction').textContent = text; el('names-direction').classList.toggle('hidden', !text); };
            const setBox = (id, v) => { el(id).value = v; el(id).dispatchEvent(new Event('input', { bubbles: true })); };
            const autoConvert = () => {
                if (!el('names-input').value.trim()) { el('names-output').value = ''; el('names-status').textContent = ''; badge(''); return; }
                const bb = isBBCode(el('names-input').value);
                badge(bb ? 'Forum → Discord' : 'Discord → Forum');
                if (bb) convert('names-forum', 'names-discord');
                else convert('names-discord', 'names-forum');
            };
            ['names-input', 'names-forum', 'names-discord'].forEach(id => el(id).addEventListener('input', autoConvert));
            el('btn-post-clear').addEventListener('click', () => setBox('names-input', ''));
            // The name lists are saved between visits, so clearing them takes two clicks and the sample never overwrites them
            let armed = null;
            const disarm = () => { clearTimeout(armed); armed = null; el('btn-names-clear').textContent = 'Clear Names'; };
            el('btn-names-clear').addEventListener('click', () => {
                if (!armed) { el('btn-names-clear').textContent = 'Click again to clear'; armed = setTimeout(disarm, 4000); return; }
                disarm(); setBox('names-discord', ''); setBox('names-forum', '');
            });
            el('btn-names-sample').addEventListener('click', () => {
                if (['names-discord', 'names-forum', 'names-input'].some(id => el(id).value.trim())) { el('names-status').textContent = 'Clear the boxes before loading the sample.'; return; }
                setBox('names-discord', 'ash\nmisty\nbrock\ngary');
                setBox('names-forum', 'AshKetchum\nMistyWater\nBrockRock\nGaryOak');
                setBox('names-input', '## Round 1\n\n> ash vs gary  \n> misty vs brock');
            });
            el('btn-copy-converted').addEventListener('click', async () => {
                const ok = el('names-output').value && await copyText(el('names-output').value);
                el('names-status').textContent = ok ? 'Copied.' : 'Nothing was copied.';
            });
            document.getElementById('tab-verify').addEventListener('click', () => switchTab('verify'));
            document.getElementById('tab-timestamp').addEventListener('click', () => switchTab('timestamp'));

            // Player count badges
            document.getElementById('gen-seeded').addEventListener('input', updatePlayerCounts);
            for (const tab of ['opt', 'ver']) {
                for (const id of ['pad', 'format', 'three', ...(tab === 'ver' ? ['version'] : ['left'])]) document.getElementById(`${tab}-${id}`).addEventListener('change', () => showFormat(tab));
                showFormat(tab);
            }
            document.getElementById('opt-three').addEventListener('change', e => setThree(e.target.checked));
            document.getElementById('gen-players').addEventListener('input', updatePlayerCounts);

            // Timestamp input helpers
            const genTsInput = document.getElementById('gen-timestamp');
            genTsInput.addEventListener('input', () => {
                updateTimestampPreview();
                clearDrand();
                document.getElementById('testing-note').classList.add('hidden');
            });

            document.getElementById('btn-current-time').addEventListener('click', () => {
                setGenTimestamp(Math.floor(Date.now() / 1000), true);
            });

            // Fetch drand quicknet randomness. Gives whether it got the number for the draw time on the form.
            const runFetchDrand = async () => {
                const tsRaw = genTsInput.value.trim();
                const infoEl = document.getElementById('drand-round-info');
                if (!/^\d+$/.test(tsRaw)) {
                    showToast('Enter a valid Unix timestamp first.', 'error');
                    return;
                }
                const ts = Number(tsRaw);
                let round;
                try {
                    round = roundFor(ts).round;
                } catch (err) {
                    infoEl.textContent = err.message;
                    showToast(err.message, 'error');
                    return;
                }
                const roundTime = DRAND_GENESIS + (round - 1) * DRAND_PERIOD;

                let got = false;
                clearDrand();
                infoEl.textContent = `Fetching drand round #${round}...`;
                try {
                    let fetched;
                    try {
                        fetched = await fetchDrand(round);
                    } catch (e) {
                        const waitSec = Math.max(0, roundTime - Math.floor(Date.now() / 1000));
                        throw new Error(waitSec > 0 ? `Round #${round} isn't published yet (due in ${formatDuration(waitSec)}).` : e.message);
                    }
                    if (genTsInput.value.trim() !== tsRaw) return; // timestamp changed while fetching
                    document.getElementById('gen-drand-seed').value = fetched.randomness;
                    got = true;
                    infoEl.textContent = `drand quicknet round #${round} (${new Date(roundTime * 1000).toUTCString()}) · ${relayNote(fetched.relays)}`;
                    showToast(`Fetched drand round #${round}!`, 'success');
                } catch (err) {
                    if (genTsInput.value.trim() !== tsRaw) return; // timestamp changed while fetching
                    infoEl.textContent = err.message;
                    showToast(err.message, 'error');
                }
                return got;
            };
            document.getElementById('btn-fetch-drand').addEventListener('click', runFetchDrand);

            // Load sample players
            document.getElementById('btn-load-sample').addEventListener('click', () => {
                const size = Number(document.getElementById('opt-team-size').value), team = (name, two) => `Team ${name}: ${size === 2 ? two : Array.from({ length: size }, (_, i) => `${name} ${i + 1}`).join(', ')}`;
                const sample = hasTeams({ format: document.getElementById('opt-format').value }) ? { 'gen-seeded': team('Alpha', 'Alice, Bob'), 'gen-players': [team('Beta', 'Charlie, Diana'), team('Gamma', 'Eve, Frank'), team('Delta', 'Grace, Heidi')].join('\n') }
                    : { 'gen-seeded': 'Alice\nBob', 'gen-players': 'Charlie\nDiana\nEve\nFrank\nGrace' };
                if (Object.entries(sample).some(([id, names]) => { const v = document.getElementById(id).value.trim(); return v && v !== names; })) {
                    showToast('Clear both player boxes before loading the sample, so your own list is not lost.', 'error');
                    return;
                }
                Object.entries(sample).forEach(([id, names]) => { document.getElementById(id).value = names; });
                updatePlayerCounts();
                if (!genTsInput.value.trim()) setGenTimestamp(Math.floor(Date.now() / 1000), true);
                showToast('Loaded sample players!', 'info');
            });

            // Generate Pairings
            // Click handlers that lock the form must not overlap: a second click would read the lock the first one just set
            // and then "restore" it after a failure. Queued clicks run one at a time, each seeing the state the previous one left.
            // One queue for both buttons, so a copy that fails late cannot undo the lock a Generate set
            let queue = Promise.resolve();
            const inOrder = handler => {
                return (...args) => { queue = queue.then(() => handler(...args)).catch(err => {
                    console.error(err);
                    showToast('Something went wrong, so that did not finish. Reload the page and try again.', 'error');
                }); return queue; };
            };
            // What History keeps about the draw on this tab
            const drawInputs = opts => ({ ts: genTsInput.value.trim(), event: opts.event, author: document.getElementById('gen-author').value,
                seeded: document.getElementById('gen-seeded').value, players: document.getElementById('gen-players').value,
                pad: opts.pad, reset: opts.reset, three: opts.three, left: opts.left, playoff: opts.playoff, byeCap: opts.byeCap, fcfs: opts.fcfs, at: opts.at, tags: opts.tags, format: opts.format, groups: opts.groups, groupMax: opts.groupMax, version: versionOf(opts), apart: opts.apart, rules: opts.rules, rulesHash: opts.rulesHash, swiss: opts.swiss, tiers: opts.tiers, tierDraw: opts.tierDraw });
            const runGenerate = async quiet => {
                const validationError = inputError('gen', false);
                if (validationError) {
                    showToast(validationError, 'error');
                    return;
                }
                const opts = getOptions();
                const seed = document.getElementById('gen-drand-seed').value.trim();
                const seeded = parsePlayers(document.getElementById('gen-seeded').value);
                const unseeded = parsePlayers(document.getElementById('gen-players').value);
                const dupes = findDuplicateNames(seeded, unseeded, true);
                if (dupes.length > 0) {
                    showToast(`Duplicate player name(s) rejected: ${dupes.join(', ')}`, 'error');
                    return;
                }

                // Freeze the exact inputs before any asynchronous hashing/pairing work begins.
                // This prevents edits during generation from changing the committed draw.
                const wasLockedBefore = !document.getElementById('btn-new-commitment').classList.contains('hidden');
                setPolicyLock(true);
                const event = eventFrom('gen');
                try {
                    const { matches, pairs, second, posted, proof, substitutes, admittedUnseeded, bracketSize, groups, plan, entrants, order, tiers, streams = [], bye, rematches } = await computeDeterministicPairings(seed, seeded, unseeded, opts);
                    const tsVal = genTsInput.value.trim();
                    const fingerprint = await listHash(seeded, unseeded, tsVal, event, versionOf(opts));
                    const policyFingerprint = await drawPolicyHash(seeded, unseeded, { ...opts, event }, tsVal);
                    // In a round robin, an empty line sets the groups apart
                    document.getElementById('plain-text-output').value = groups
                        ? groups.map(g => groupLines(g).map(l => rrLine(l, true, opts.at && 'post')).join('\n')).join('\n\n') : second && !isTeamBo3(opts) ? [matches.slice(0, pairs.length), matches.slice(pairs.length)].map(set => set.join('\n')).join('\n\n') : isTeamBracket(opts) || isTeamSwiss(opts) || isTeamGauntlet(opts) ? [...byTeamMatch(matches.slice(0, posted.length), posted), ...(matches.length > posted.length ? [matches.slice(posted.length)] : [])].map(l => l.join('\n')).join('\n\n') : matches.join('\n');
                    document.getElementById('results-title').textContent = order ? 'The Order' : 'Pairings'; document.getElementById('plain-title').textContent = order ? 'Order' : 'Pairings';
                    showGroups(groups || [], tiers);
                    showBoxes(posted || pairs, { ...opts, bye, rematches, order, tiers });
                    ['pair-boxes', 'pair-note'].forEach(id => document.getElementById(id).classList.toggle('hidden', !!groups));
                    ['group-view', 'group-tools'].forEach(id => document.getElementById(id).classList.toggle('hidden', !groups));
                    const subWrap = document.getElementById('substitute-output');
                    const subList = document.getElementById('substitute-list');
                    subList.replaceChildren(...substitutes.map(name => { const li = document.createElement('li'); li.textContent = name; return li; }));
                    subWrap.classList.toggle('hidden', substitutes.length === 0);
                    document.getElementById('results-match-count').textContent = order ? plural(order.length, 'name') : plural(plan ? plan.matches : pairs.length + (second?.length || 0), 'match', 'matches');
                    document.getElementById('results-ts-display').textContent = seed;
                    lastDraw = { event, ts: genTsInput.value.trim(), seed, hash: fingerprint, policyHash: policyFingerprint, pad: opts.pad, reset: opts.reset, three: opts.three, left: opts.left, playoff: opts.playoff, byeCap: opts.byeCap, fcfs: opts.fcfs,
                        version: versionOf(opts), apart: opts.apart, rules: opts.rules, rulesHash: opts.rulesHash, format: opts.format, groups: opts.groups, groupMax: opts.groupMax, swiss: opts.swiss, tiers: opts.tiers, tierDraw: opts.tierDraw, tierOrder: tiers, order, bye, plan, entrants, drawn: isSwiss(opts) ? [swissGroup(opts.swiss, { pairs, bye }, unseeded)] : groups, pairs, second, posted, teamSize: hasTeams(opts) ? teamSizeOf([...seeded, ...unseeded]) : 0, tags: opts.tags, at: opts.at,
                        seeded: document.getElementById('gen-seeded').value,
                        players: document.getElementById('gen-players').value, substitutes, proof, admittedUnseeded, bracketSize,
                        seededCount: seeded.length, admissionRecords: proof.filter(x => x.status) };
                    setPreview('res-preview', resultsDoc());
                    renderBracket(pairs, { ...opts, tierOrder: tiers }, event, pictureCaption(lastDraw));
                    document.getElementById('results-draw-info').textContent =
                        `Draw time: ${new Date(Number(lastDraw.ts) * 1000).toUTCString()} · drand quicknet round #${roundFor(Number(lastDraw.ts)).round}`;

                    const tbody = document.getElementById('proof-table-body');
                    tbody.replaceChildren(...[...proof, ...streams].map((row, idx) => {
                        const tr = document.createElement('tr');
                        tr.className = 'hover:bg-slate-50 dark:hover:bg-slate-800/40';
                        [
                            [idx + 1, 'text-slate-500 dark:text-slate-400'],
                            [row.name, 'font-semibold text-slate-800 dark:text-slate-100'],
                            [row.input, 'text-slate-600 dark:text-slate-300 break-all'],
                            [row.hash, 'text-pp-blue dark:text-blue-400 break-all'],
                            [row.status || (row.input === '(seeded)' ? 'Seeded' : 'Admitted (SHA-256)'), 'text-slate-600 dark:text-slate-300']
                        ].forEach(([text, cls]) => {
                            const td = document.createElement('td');
                            td.className = 'py-2.5 px-4 ' + cls;
                            td.textContent = String(text);
                            tr.append(td);
                        });
                        return tr;
                    }));

                    document.getElementById('gen-results-container').classList.remove('hidden');
                    saveDraw(policyFingerprint, { ...drawInputs({ ...opts, event }), seed, unchecked: false });
                    if (!quiet) showToast('Pairings generated and draw inputs locked. Copy the player-list commitment to publish the fingerprints.', 'success');
                } catch (err) {
                    setPolicyLock(wasLockedBefore);
                    showToast('Error generating pairings: ' + err.message, 'error');
                }
            };
            const queueGenerate = inOrder(runGenerate);
            document.getElementById('btn-generate').addEventListener('click', () => {
                const quiet = regenQuiet; // set when an output option was flipped on an existing draw
                regenQuiet = false;
                queueGenerate(quiet);
            });

            // Copy Plain Text
            const copyPairings = async () => {
                const post = buildResultsPost();
                return markPosted(await copyText(post, copiedMessage(post)));
            };
            document.getElementById('btn-copy-results').addEventListener('click', copyPairings);

            document.getElementById('btn-copy-timestamp').addEventListener('click', () => {
                if (!/^\d+$/.test(tpOutput.textContent)) {
                    showToast('Pick a valid date and time first.', 'error');
                    return;
                }
                keepTime();
                copyText(tpOutput.textContent);
            });

            document.getElementById('btn-fill-post').addEventListener('click', fillVerifyFromPost);

            // part: which Discord message to copy, or nothing for the whole post
            const runCopyListPost = async part => {
                const error = inputError('gen', true);
                if (error) { showToast(error, 'error'); return false; }
                const seededRaw = document.getElementById('gen-seeded').value;
                const playersRaw = document.getElementById('gen-players').value;
                const seeded = parsePlayers(seededRaw);
                const unseeded = parsePlayers(playersRaw);
                const dupes = findDuplicateNames(seeded, unseeded, true);
                if (dupes.length) { showToast(`Duplicate player name(s) rejected: ${dupes.join(', ')}`, 'error'); return false; }
                const tsRaw = genTsInput.value.trim();
                const opts = { ...getOptions(), event: eventFrom('gen') };
                const wasLocked = !document.getElementById('btn-new-commitment').classList.contains('hidden');
                setPolicyLock(true);
                let copied = false;
                try {
                    const canon = canonicalList(seeded, unseeded, tsRaw, opts.event, versionOf(opts));
                    const hash = fpCache && fpCache.canon === canon ? fpCache.hash : await sha256Hex(canon);
                    const policyFingerprint = await drawPolicyHash(seeded, unseeded, opts, tsRaw);
                    const ts = Number(tsRaw);
                    const doc = listPostDoc(ts, seeded, unseeded, hash, policyFingerprint, opts);
                    const post = part === undefined ? renderDoc(doc, copyFormat) : splitPost(doc, discordLimit(), PART_BOXES['list-preview'].name)[part];
                    copied = await copyText(post);
                    if (!copied) {
                        setPolicyLock(wasLocked);
                        return false;
                    }
                    saveDraw(policyFingerprint, { ...drawInputs(opts), listed: true, listedAt: Date.now() });
                    if (part !== undefined) partCopied('list-preview', part);
                    if (ts * 1000 <= Date.now()) showToast('Copied and locked, but the draw time has already passed. The list must be posted before it.', 'error');
                    else if (part !== undefined) showToast(`Part ${part + 1} copied. Timestamp, player lists and draw policy are now locked.`, 'success');
                    else showToast(copiedMessage(post, `Player list commitment copied as ${copyFormat === 'bb' ? 'BBCode' : 'Markdown'}. Timestamp, player lists and draw policy are now locked.`), 'success');
                } catch (err) {
                    setPolicyLock(wasLocked);
                    showToast('Failed to copy player list commitment: ' + err.message, 'error');
                    return false;
                }
                return copied;
            };
            const queueCopyListPost = inOrder(runCopyListPost);
            document.getElementById('btn-copy-listpost').addEventListener('click', () => queueCopyListPost());
            document.getElementById('list-parts').addEventListener('click', e => { const b = e.target.closest('[data-part]'); if (b) queueCopyListPost(Number(b.dataset.part)); });
            document.getElementById('res-parts').addEventListener('click', async e => {
                const b = e.target.closest('[data-part]'), i = Number(b?.dataset.part);
                if (b && await copyText(postParts('res-preview')[i], `Part ${i + 1} copied.`)) { partCopied('res-preview', i); markPosted(); }
            });

            document.getElementById('btn-copy-pairings').addEventListener('click', () => {
                copyText(document.getElementById('plain-text-output').value);
            });

            const announce = () => {
                if (!/^\d+$/.test(tpOutput.textContent)) {
                    showToast('Pick a valid date and time first.', 'error');
                    return false;
                }
                return copyAnnouncement();
            };
            document.getElementById('btn-copy-announcement').addEventListener('click', announce);
            // part: which Discord message to copy, or nothing for the whole post. Gives whether it is copied and saved.
            const copyAnnouncement = async part => {
                keepTime();
                await renderAnnouncement();   // the fingerprint of what is on the form now
                const ts = Number(tpOutput.textContent), blocks = document.getElementById('tp-preview')._blocks, format = formOn() ? { ...shownFormat, event: formNames() } : null;
                if (!blocks) return false;
                const post = part === undefined ? renderDoc(blocks, copyFormat) : postParts('tp-preview')[part], name = part === undefined ? format ? 'Format announcement' : 'Announcement' : `Part ${part + 1}`;
                if (!await copyText(post)) return false;
                const moved = moveAnnouncement(ts, format), saved = moved || saveAnnouncement(ts, format);
                if (moved) setGenTimestamp(String(ts));   // the time it had is over
                if (format) keepForm(false);
                if (part !== undefined) partCopied('tp-preview', part);
                if (saved) showToast(copiedMessage(post, `${name} copied, and saved in History.`), 'success');
                if (ts * 1000 <= Date.now()) showToast('Copied, but that time has already passed. Announce a future time.', 'error');
                return saved;
            };
            document.getElementById('ann-parts').addEventListener('click', e => { const b = e.target.closest('[data-part]'); if (b) copyAnnouncement(Number(b.dataset.part)); });

            // Send to Verify Tab
            document.getElementById('btn-send-to-verify').addEventListener('click', () => {
                if (!lastDraw) return;
                resetVerifyContext();
                invalidateVerifyResult();
                document.getElementById('ver-timestamp').value = lastDraw.ts;
                document.getElementById('ver-paste').value = '';
                document.getElementById('ver-seeded').value = lastDraw.seeded;
                document.getElementById('ver-players').value = lastDraw.players;
                document.getElementById('ver-listhash').value = lastDraw.hash;
                document.getElementById('ver-policyhash').value = lastDraw.policyHash || '';
                document.getElementById('ver-claimed').value = document.getElementById('plain-text-output').value;
                document.getElementById('ver-pad').checked = lastDraw.pad !== false;
                document.getElementById('ver-reset').checked = lastDraw.reset !== false;
                document.getElementById('ver-three').checked = isThree(lastDraw);
                document.getElementById('ver-tiers').value = lastDraw.tiers || ''; document.getElementById('ver-tier-draw').checked = !!lastDraw.tierDraw; document.getElementById('ver-tier-order').value = lastDraw.tierDraw ? lastDraw.tierOrder.join(', ') : '';
                document.getElementById('ver-left').value = isLeft(lastDraw) ? String(lastDraw.left) : '';
                document.getElementById('ver-subs').value = lastDraw.substitutes.join('\n');
                ['community', 'tournament', 'round'].forEach(k => { document.getElementById(`ver-${k}`).value = lastDraw.event[k]; });
                document.getElementById('ver-bye-cap').value = lastDraw.byeCap || 'half-minus-one';
                document.getElementById('ver-fcfs').value = String(lastDraw.fcfs ?? 0);
                document.getElementById('ver-format').value = lastDraw.format;
                document.getElementById('ver-version').value = String(lastDraw.version);
                document.getElementById('ver-apart').value = lastDraw.apart ? apartText(lastDraw.apart, lastDraw.seededCount) : '';
                document.getElementById('ver-rules').value = lastDraw.rulesHash;
                if (lastDraw.rulesHash) verifyContext.format = { text: lastDraw.rules, stated: lastDraw.rulesHash };
                setSwissFields(lastDraw.swiss);
                document.getElementById('ver-groups').value = String(lastDraw.groups);
                document.getElementById('ver-group-max').value = String(lastDraw.groupMax);
                document.getElementById('ver-pad').dispatchEvent(new Event('change'));
                switchTab('verify');
                showToast('The draw is filled in. Press Verify Fairness.', 'info');
            });

            // Toggle Proof Table
            document.getElementById('btn-toggle-proof').addEventListener('click', () => {
                const wrapper = document.getElementById('proof-table-wrapper');
                const chevron = document.getElementById('proof-chevron');
                wrapper.classList.toggle('hidden');
                chevron.classList.toggle('rotate-180');
            });

            // Verify Pairings
            const runVerify = async () => {
                const epoch = verifyEpoch;
                const ts = document.getElementById('ver-timestamp').value.trim();
                const seeded = parsePlayers(document.getElementById('ver-seeded').value);
                const unseeded = parsePlayers(document.getElementById('ver-players').value);
                const claimedLines = normalizeClaimedPairings(document.getElementById('ver-claimed').value, hasTeams({ format: document.getElementById('ver-format').value }) ? teamNames([...seeded, ...unseeded]) : [...seeded, ...unseeded]);

                
                if (seeded.length + unseeded.length < 2) {
                    showToast('Please enter at least 2 players total.', 'error');
                    return;
                }
                const dupes = findDuplicateNames(seeded, unseeded);
                if (dupes.length > 0) {
                    showToast(`Duplicate player name(s) rejected: ${dupes.join(', ')}`, 'error');
                    return;
                }
                if (claimedLines.length === 0) {
                    showToast('Please paste the host\'s claimed pairings.', 'error');
                    return;
                }

                const tsNum = Number(ts);
                if (!Number.isSafeInteger(tsNum) || tsNum <= 0) {
                    showToast('Enter a valid Unix timestamp.', 'error');
                    return;
                }

                let seed, round, relays;
                try {
                    round = roundFor(tsNum).round;
                    ({ randomness: seed, relays } = await fetchDrand(round));
                } catch (err) {
                    document.getElementById('verify-result-container').classList.add('hidden');
                    showToast(/disagree|genesis/.test(err.message) ? err.message : 'Could not fetch that drand round. The time may not have passed yet, or drand is unreachable.', 'error');
                    return;
                }

                const verifyOpts = { version: Number(document.getElementById('ver-version').value), apart: cleanApart(document.getElementById('ver-apart').value), format: document.getElementById('ver-format').value, groups: Number(document.getElementById('ver-groups').value), groupMax: Number(document.getElementById('ver-group-max').value),
                    pad: PADDED.includes(document.getElementById('ver-format').value) || document.getElementById('ver-pad').checked, reset: document.getElementById('ver-reset').checked, three: document.getElementById('ver-three').checked, left: leftOf(document.getElementById('ver-left').value), byeCap: document.getElementById('ver-bye-cap').value, fcfs: Number(document.getElementById('ver-fcfs').value),
                    swiss: swissFields(), tiers: document.getElementById('ver-tiers').value, tierDraw: document.getElementById('ver-tier-draw').checked, rulesHash: document.getElementById('ver-rules').value.trim().toLowerCase(), event: eventFrom('ver') };
                const rr = isRR(verifyOpts), swiss = isSwiss(verifyOpts);
                if (!swiss && versionOf(verifyOpts) > 1 && !verifyOpts.apart && document.getElementById('ver-apart').value.trim()) { showToast('The kept-apart groups can only hold the letters A to P and hyphens. Copy them from the host\'s post.', 'error'); return; }
                let matches, pairs, posted, substitutes, proof, admittedUnseeded, bracketSize, lines, singleLines, plan, order, tiers;
                try { ({ matches, pairs, posted, substitutes, proof, admittedUnseeded, bracketSize, lines, singleLines, plan, order, tiers } = await computeDeterministicPairings(seed, seeded, unseeded, verifyOpts)); }
                catch (err) { showToast(err.message, 'error'); return; }
                // Round robins used to be posted with every round of an odd group on its own. That is the same draw.
                if (singleLines?.length === claimedLines.length) { lines = singleLines; matches = lines.map(l => rrLine(l)); }
                pairs = posted || pairs;   // one for every line in the post
                const computedText = matches.join('\n');
                const claimedText = claimedLines.join('\n');
                // Seed numbers, round brackets and @ are optional in the host's lines, but seed numbers must be right if present
                const variants = order ? order.map(orderVariants) : rr || swiss ? lines.map(rrVariants) : pairs.map(([p1, p2, r1, r2]) => {
                    const out = [];
                    for (const t of [true, false]) for (const w of [true, false]) for (const a of [true, 'post', false]) out.push(canon(formatMatch(p1, p2, r1, r2, t, w, a)));
                    return out;
                });
                const swappedVariants = order || rr || swiss ? variants : pairs.map(([p1, p2, r1, r2]) => {
                    const out = [];
                    for (const t of [true, false]) for (const w of [true, false]) for (const a of [true, 'post', false]) out.push(canon(formatMatch(p2, p1, r2, r1, t, w, a)));
                    return out;
                });
                // A host may strike through a used substitute or add "(used)", "(substituted in)" or "(subbed in)", in either order
                const isListedAs = (text, name) => {
                    for (;;) {
                        if (text === name) return true;
                        const bare = text.replace(/\s*\((?:used|substituted in|subbed in)\)$/i, '').replace(/^~~(.*)~~$/, '$1').replace(/^\[s\](.*)\[\/s\]$/i, '$1');
                        if (bare === text) return false;
                        text = bare;
                    }
                };
                const claimedSubs = parsePlayers(document.getElementById('ver-subs').value);
                const subsUnchecked = !claimedSubs.length && substitutes.length > 0;
                const subsMismatch = claimedSubs.length > 0 && (claimedSubs.length !== substitutes.length || !substitutes.every((n, k) => isListedAs(claimedSubs[k], n)));
                const pairsMatch = claimedLines.length === matches.length && claimedLines.every((l, i) => {
                    const c = canon(l);
                    return variants[i].includes(c) || swappedVariants[i].includes(c);
                });

                const isMatch = pairsMatch && !subsMismatch;

                const roundTime = DRAND_GENESIS + (round - 1) * DRAND_PERIOD;
                const roundNote = `<p class="text-xs mt-2 break-all">drand quicknet round #${round} (${new Date(roundTime * 1000).toUTCString()}) · ${relayNote(relays)} · <a href="${drandUrl(round)}" target="_blank" rel="noopener noreferrer" class="font-bold text-pp-blue dark:text-blue-300">check it on drand</a><br>${seed}</p><p class="text-xs mt-2 font-semibold">The community, tournament and round entered here are part of both fingerprints. This tool cannot tell when the host posted. Check that the player list and fingerprints were posted before the draw time above and have not been edited since.</p>`;
                const fp = await listHash(seeded, unseeded, ts, verifyOpts.event, versionOf(verifyOpts));
                const policyFp = await drawPolicyHash(seeded, unseeded, verifyOpts, ts);
                const format = await checkFormat(verifyOpts.rulesHash, { ...verifyOpts, teamSize: hasTeams(verifyOpts) ? teamSizeOf([...seeded, ...unseeded]) : 0, counts: [seeded.length, unseeded.length] });
                if (epoch !== verifyEpoch) { showToast('The form changed while checking, so that result was dropped.', 'info'); return; }
                const published = document.getElementById('ver-listhash').value.trim().toLowerCase();
                const publishedPolicy = document.getElementById('ver-policyhash').value.trim().toLowerCase();
                const hasFingerprint = published.length > 0;
                const hasPolicyFingerprint = publishedPolicy.length > 0;
                const fingerprintMatches = hasFingerprint && published === fp;
                const fingerprintMismatch = hasFingerprint && !fingerprintMatches;
                const policyMatches = hasPolicyFingerprint && publishedPolicy === policyFp;
                const policyMismatch = hasPolicyFingerprint && !policyMatches;
                const commitmentsMatch = fingerprintMatches && policyMatches;
                const fpNote = `${!hasFingerprint
                    ? `<p class="text-xs mt-2 break-all">No published list fingerprint was supplied. Computed list fingerprint: ${fp}</p>`
                    : fingerprintMatches
                        ? `<p class="text-xs mt-2 break-all">✅ List fingerprint matches.<br>${fp}</p>`
                        : `<p class="text-xs mt-2 break-all font-semibold">⚠️ List fingerprint mismatch.<br>Computed: ${fp}<br>Published: ${escapeHtml(published)}</p>`}
                    ${!hasPolicyFingerprint
                    ? `<p class="text-xs mt-2 break-all">No published draw policy fingerprint was supplied. Computed policy fingerprint: ${policyFp}</p>`
                    : policyMatches
                        ? `<p class="text-xs mt-2 break-all">✅ Draw policy fingerprint matches.<br>${policyFp}</p>`
                        : `<p class="text-xs mt-2 break-all font-semibold">⚠️ Draw policy fingerprint mismatch. The ${isBare(verifyOpts) ? 'format' : swiss ? 'round, points, opponents' : rr ? 'group' : apartOf(verifyOpts) ? 'bracket, bye-limit, kept-apart' : 'bracket, bye-limit'}${isBare(verifyOpts) ? ' or format fingerprint differs' : `${swiss ? ' or byes' : ' and First-Come-First-Serve settings'} differ`} from the published commitment.<br>Computed: ${policyFp}<br>Published: ${escapeHtml(publishedPolicy)}</p>`}${format.note}${verifyContext.source}`;
                const banner = document.getElementById('verify-status-banner');
                // Fingerprints only cover one set of event names, so posts that disagree never earn a green pass
                const conflicts = [...new Set([...(parsePost(document.getElementById('ver-paste').value).conflicts || []), ...verifyContext.conflicts])];
                const claimedTiers = cleanTiers(document.getElementById('ver-tier-order').value), tierProblem = tiers && verifyOpts.tierDraw && claimedTiers.length && claimedTiers.join() !== tiers.join() ? `The host's order of the tiers is not the one that was drawn, which is ${tiers.join(', ')}.` : '';
                // The fingerprints cover the list, and that its order is drawn, but not which order the host says that was
                const tiersUnchecked = !!tiers && verifyOpts.tierDraw && !claimedTiers.length, tiersNote = tiers && verifyOpts.tierDraw ? `<p class="text-xs mt-2 font-semibold">The order of the tiers that was drawn: ${escapeHtml(tiers.join(', '))}.</p>` : '';
                const conflictText = [conflicts.length && `The host's posts give a different ${listed(conflicts.map(k => COMMITTED[k]))}.`, tierProblem, format.problem].filter(Boolean).join(' ');
                const conflictNote = conflictText ? `<p class="text-xs mt-2 font-semibold">⚠️ ${conflictText}</p>` : '';
                if (isMatch && conflictText && !fingerprintMismatch && !policyMismatch) {
                    banner.className = 'p-5 rounded-2xl border bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-4';
                    banner.innerHTML = `
                        <div class="text-2xl leading-none">⚠️</div>
                        <div>
                            <h3 class="font-bold text-base">PAIRINGS MATCH — ${conflicts.length ? 'Posts Disagree' : tierProblem ? 'The Order Of The Tiers Does Not' : 'Check The Format Announcement'}</h3>
                            <p class="text-xs sm:text-sm mt-1">${conflictText} Ask the host which is right before relying on this draw.</p>
                            ${roundNote}${fpNote}
                        </div>
                    `;
                } else if (isMatch && subsUnchecked && !fingerprintMismatch && !policyMismatch) {
                    banner.className = 'p-5 rounded-2xl border bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-4';
                    banner.innerHTML = `
                        <div class="text-2xl leading-none">⚠️</div>
                        <div>
                            <h3 class="font-bold text-base">PAIRINGS MATCH — Substitutes Not Checked</h3>
                            <p class="text-xs sm:text-sm mt-1">This draw has substitutes but no published list was supplied. Paste the host's results post, or enter their substitute list.</p>
                            ${roundNote}${fpNote}
                        </div>
                    `;
                } else if (isMatch && tiersUnchecked && !fingerprintMismatch && !policyMismatch) {
                    banner.className = 'p-5 rounded-2xl border bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-4';
                    banner.innerHTML = `
                        <div class="text-2xl leading-none">⚠️</div>
                        <div>
                            <h3 class="font-bold text-base">PAIRINGS MATCH — Order Of The Tiers Not Checked</h3>
                            <p class="text-xs sm:text-sm mt-1">The order of the tiers was drawn, but the host's posts do not say what came out. Paste the whole pairings post, or compare the order below with the one that is played.</p>
                            ${tiersNote}${roundNote}${fpNote}
                        </div>
                    `;
                } else if (isMatch && commitmentsMatch && verifyContext.unconfirmed.size) {
                    banner.className = 'p-5 rounded-2xl border bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-4';
                    banner.innerHTML = `
                        <div class="text-2xl leading-none">⚠️</div>
                        <div>
                            <h3 class="font-bold text-base">PAIRINGS MATCH — Now Check The List Post</h3>
                            <p class="text-xs sm:text-sm mt-1">These fingerprints came from the host's pairings post or verify link, which are written after the draw, so they cannot show that nothing was changed. Paste the player list post published before the draw time into the box at the top, press Fill fields from post, then Verify Fairness.</p>
                            ${roundNote}${fpNote}
                        </div>
                    `;
                } else if (isMatch && commitmentsMatch) {
                    markVerified(policyFp);
                    banner.className = 'p-5 sm:p-6 rounded-2xl border-2 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-700 dark:border-emerald-600 text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row items-start gap-4 sm:gap-6';
                    banner.innerHTML = `
                        ${sealSvg()}
                        <div class="min-w-0">
                            <h3 class="font-title font-normal text-4xl sm:text-5xl leading-none text-emerald-800 dark:text-emerald-200">VERIFIED <span class="sr-only">— </span><span class="block font-sans font-bold text-base mt-1">Exact Match!</span></h3>
                            <p class="text-xs sm:text-sm mt-1">The pairings, player-list fingerprint and draw-policy fingerprint all match. ${order ? 'The order is the one that the randomness gives for this list.' : isGauntlet(verifyOpts) ? 'The format is committed: a gauntlet, with the seeds first.' : swiss ? 'The round is committed, with the points, opponents and byes it was paired from. Compare those with the results of the earlier rounds.' : `${rr ? 'The number of groups, the largest group size' : `The selected bracket, bye limit${apartOf(verifyOpts) ? ', groups kept apart' : ''}`} and First-Come-First-Serve policy are committed.`}</p>
                            ${tiersNote}${roundNote}${fpNote}
                        </div>
                    `;
                } else if (isMatch && !fingerprintMismatch && !policyMismatch && (!hasFingerprint || !hasPolicyFingerprint)) {
                    banner.className = 'p-5 rounded-2xl border bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-4';
                    banner.innerHTML = `
                        <div class="text-2xl leading-none">⚠️</div>
                        <div>
                            <h3 class="font-bold text-base">PAIRINGS MATCH — Commitment Incomplete</h3>
                            <p class="text-xs sm:text-sm mt-1">The pairings reproduce, but one or both published fingerprints are missing. Confirm the timestamp and fingerprints against the host's pre-signup post.</p>
                            ${roundNote}${fpNote}
                        </div>
                    `;
                } else if (isMatch && (fingerprintMismatch || policyMismatch)) {
                    const heading = fingerprintMismatch && policyMismatch
                        ? 'PAIRINGS MATCH — List & Policy Fingerprints Do Not Match'
                        : fingerprintMismatch
                            ? 'PAIRINGS MATCH — List Fingerprint Does Not Match'
                            : 'PAIRINGS MATCH — Draw Policy Fingerprint Does Not Match';
                    const detail = fingerprintMismatch && policyMismatch
                        ? 'The pairings reproduce from drand, but neither the supplied list fingerprint nor the draw policy fingerprint matches this timestamp, player list, and settings.'
                        : fingerprintMismatch
                            ? 'The pairings reproduce from drand, but the supplied list fingerprint does not match this timestamp and player list.'
                            : `The pairings reproduce from drand, but the supplied draw policy fingerprint does not match the timestamp, player list, and selected ${isBare(verifyOpts) ? 'format' : swiss ? 'round, points, opponents and byes' : rr ? 'groups' : `bracket padding, bye limit${apartOf(verifyOpts) ? ', groups kept apart' : ''}`}${swiss || isBare(verifyOpts) ? '' : ' and First-Come-First-Serve settings'}.`;
                    banner.className = 'p-5 rounded-2xl border bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-4';
                    banner.innerHTML = `
                        <div class="text-2xl leading-none">⚠️</div>
                        <div>
                            <h3 class="font-bold text-base">${heading}</h3>
                            <p class="text-xs sm:text-sm mt-1">${detail}</p>
                            ${conflictNote}${roundNote}${fpNote}
                        </div>
                    `;
                } else {
                    banner.className = 'p-5 rounded-2xl border bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200 flex items-start gap-4';
                    banner.innerHTML = `
                        <div class="text-2xl leading-none">❌</div>
                        <div>
                            <h3 class="font-bold text-base">MISMATCH — ${pairsMatch ? 'Substitute List Does Not Match' : 'Pairings Do Not Match'}</h3>
                            <p class="text-xs sm:text-sm mt-1">Compare the two outputs below. Double-check the announced timestamp, exact spelling/capitalization of player names, seed order and published draw settings.</p>
                            ${conflictNote}${roundNote}${fpNote}
                        </div>
                    `;
                }

                const admittedRows = proof.filter(x => x.status && x.status.startsWith('Admitted'));
                const auditText = swiss || order ? '' : `\n\nDRAW AUDIT SUMMARY\n${rr ? `Group sizes: ${groupSizesText(plan.sizes)}\nPlayers entering: ${plan.places}\nRounds: ${plan.rounds}\nMatches: ${plan.matches}` : `Bracket slots: ${bracketSize}\nPlayers entering: ${seeded.length + admittedUnseeded.length}\nByes: ${bracketSize - seeded.length - admittedUnseeded.length}`}\nSeeded entrants: ${seeded.length}\nUnseeded entrants: ${admittedUnseeded.length}\nFirst-Come-First-Serve admissions: ${!rr && verifyOpts.pad === false ? 'N/A' : admittedRows.filter(x => x.status === 'Admitted (First-Come-First-Serve)').length}\nSHA-256 admissions: ${!rr && verifyOpts.pad === false ? 'N/A' : admittedRows.filter(x => x.status === 'Admitted (SHA-256)').length}\nSubstitutes: ${substitutes.length}`;
                const admissionText = proof.some(x => x.status) ? `\n\nUNSEEDED ADMISSION AUDIT\n${proof.filter(x => x.status).map(x => `${x.name} — ${x.status}`).join('\n')}` : '';
                const substituteText = substitutes.length ? `\n\nSubstitutes (priority order):\n${substitutes.map((n, i) => `${i + 1}. ${n}`).join('\n')}\nReplacement procedure: before the tournament begins, the highest-priority available substitute replaces a withdrawing entrant. Mark the substitute as used on the post.` : '';
                document.getElementById('verify-computed-out').textContent = computedText + auditText + admissionText + substituteText;
                document.getElementById('verify-claimed-out').textContent = claimedText + (claimedSubs.length ? `\n\nSubstitutes (priority order):\n${claimedSubs.map((n, i) => `${i + 1}. ${n}`).join('\n')}` : '');
                document.getElementById('verify-result-container').classList.remove('hidden');
            };
            // Wraps the check so the button shows it is working (the drand lookup can take several seconds) and cannot be double-fired
            let verifyBusy = false;
            document.getElementById('btn-verify').addEventListener('click', async () => {
                if (verifyBusy) return;
                verifyBusy = true;
                const btn = document.getElementById('btn-verify');
                const label = document.getElementById('btn-verify-label');
                const busy = document.getElementById('verify-busy');
                btn.disabled = true;
                btn.setAttribute('aria-busy', 'true');
                label.textContent = 'Verifying…';
                busy.classList.remove('hidden');
                document.getElementById('verify-result-container').classList.add('hidden'); // never leave an old result on screen while checking
                try { await runVerify(); }
                finally {
                    verifyBusy = false;
                    btn.disabled = false;
                    btn.removeAttribute('aria-busy');
                    label.textContent = 'Verify Fairness';
                    busy.classList.add('hidden');
                }
            });

            document.getElementById('btn-clear-verify').addEventListener('click', () => {
                ['ver-paste', 'ver-timestamp', 'ver-seeded', 'ver-players', 'ver-claimed', 'ver-subs', 'ver-listhash', 'ver-policyhash', 'ver-community', 'ver-tournament', 'ver-round', 'ver-apart', 'ver-rules', 'ver-tiers', 'ver-tier-order'].forEach(id => document.getElementById(id).value = '');
                document.getElementById('ver-tier-draw').checked = false;
                document.getElementById('ver-pad').checked = true;
                document.getElementById('ver-reset').checked = true;
                document.getElementById('ver-three').checked = false;
                document.getElementById('ver-left').value = '';
                document.getElementById('ver-format').value = 'bracket';
                document.getElementById('ver-version').value = String(VERSION);
                document.getElementById('ver-groups').value = '1';
                document.getElementById('ver-group-max').value = String(MAX_GROUP_SIZE);
                setSwissFields();
                document.getElementById('ver-pad').dispatchEvent(new Event('change'));   // re-shows the bye limit / First-Come-First-Serve rows
                document.getElementById('ver-bye-cap').selectedIndex = 0;                 // first option is the default in both
                document.getElementById('ver-fcfs').selectedIndex = 0;
                resetVerifyContext();
                invalidateVerifyResult();
            });

            // A result describes the form as it was checked, so any edit takes it down
            document.getElementById('panel-verify').addEventListener('input', e => {
                if (['ver-listhash', 'ver-policyhash'].includes(e.target.id)) verifyContext.source = '';
                verifyContext.unconfirmed.delete(e.target.id); // a fingerprint typed in by the person checking counts
                invalidateVerifyResult();
            });
            // Menus and the tick box as well. Not text boxes: their "change" can arrive late, when you tap away, and hide a fresh result
            document.getElementById('panel-verify').addEventListener('change', e => {
                if (e.target.matches('select, input[type="checkbox"]')) { verifyContext.waiting = ''; invalidateVerifyResult(); }   // the settings are set by hand now
            });

            setupFormat();

            // Timestamp picker (UTC)
            const tpDate = document.getElementById('tp-date');
            const tpHour = document.getElementById('tp-hour');
            const tpMinute = document.getElementById('tp-minute');
            const tpOutput = document.getElementById('tp-output');
            for (let h = 0; h < 24; h++) tpHour.add(new Option(String(h).padStart(2, '0'), h));
            for (let m = 0; m < 60; m++) tpMinute.add(new Option(String(m).padStart(2, '0'), m));
            // default: the next full hour, or the one after if that is less than 10 minutes away. Until it is used, it moves on while the page stays open.
            let defaultTime = 0;
            const SOON = 600e3, nextHour = () => Math.ceil((Date.now() + SOON) / 3600e3) * 3600, keepTime = () => { defaultTime = 0; };
            function setPicker(ts) {
                defaultTime = ts ? 0 : nextHour();
                ts ||= defaultTime;
                const at = new Date(ts * 1000);
                tpDate.value = at.toISOString().slice(0, 10);
                tpHour.value = String(at.getUTCHours());
                tpMinute.value = String(at.getUTCMinutes());
                showPicked(ts * 1000);   // the exact time, as a draw time can have seconds and the boxes cannot
            }
            function updatePicker() {
                keepTime();
                showPicked(Date.parse(`${tpDate.value}T${tpHour.value.padStart(2, '0')}:${tpMinute.value.padStart(2, '0')}:00Z`));
            }
            function showPicked(rawMs) {
                const ms = rawMs / 1000 >= DRAND_GENESIS ? rawMs : NaN; // earlier than drand quicknet is not a usable draw time
                tpOutput.textContent = isNaN(ms) ? '—' : String(ms / 1000);
                document.getElementById('tp-utc-preview').textContent = isNaN(ms) ? '' : new Date(ms).toUTCString();
                renderAnnouncement();
                updateCountdowns();
            }
            tpDate.addEventListener('input', updatePicker);
            tpHour.addEventListener('change', updatePicker);
            tpMinute.addEventListener('change', updatePicker);
            setPicker();
            document.getElementById('btn-tp-use').addEventListener('click', () => {
                keepTime();
                if (!/^\d+$/.test(tpOutput.textContent)) {
                    showToast('Pick a valid date and time first.', 'error');
                    return;
                }
                setGenTimestamp(tpOutput.textContent);
                switchTab('generate');
                if (formOn() && !generateLocked() && shownFormat.hash !== announced.hash) showToast('This format is not part of the draw yet. Go back to Announce and copy the post first.', 'error');
            });

            showTab('timestamp');

            // Arrow keys move between the steps
            document.getElementById('tabbar').addEventListener('keydown', e => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                const order = STEP_TABS.filter(k => !document.getElementById('tab-' + k).classList.contains('hidden'));
                const current = order.findIndex(k => document.getElementById('tab-' + k) === document.activeElement);
                if (current < 0) return;
                e.preventDefault();   // the arrows would also scroll a page that is wider than the screen
                const next = order[(current + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
                switchTab(next);
                document.getElementById('tab-' + next).focus();
            });

            updateCountdowns();
            setInterval(() => { if (defaultTime && tpOutput.textContent === String(defaultTime) && defaultTime * 1000 - Date.now() < SOON) setPicker(); updateCountdowns(); }, 1000);
            document.getElementById('panel-timestamp').addEventListener('copy', keepTime);   // copied by hand
            renderProgress();

            // Format checks run before Generate / Verify; bad input stops here
            document.addEventListener('click', e => {
                const btn = e.target.closest('#btn-generate, #btn-verify');
                if (!btn) return;
                const gen = btn.id === 'btn-generate';
                if (!gen) readPaste();
                const error = inputError(gen ? 'gen' : 'ver');
                if (!error) return;
                e.stopImmediatePropagation();
                document.getElementById(gen ? 'gen-results-container' : 'verify-result-container').classList.add('hidden');
                showToast(error, 'error');
            }, true);

            hostActions = { announce, list: () => queueCopyListPost(), pairings: copyPairings, results: () => copyResults(), setPicker, pickedTime: () => defaultTime ? '' : tpOutput.textContent.replace(/\D/g, ''), keepOptions: saveOptions,
                draw: inOrder(async () => {
                    switchTab('draw');
                    if (!document.getElementById('gen-drand-seed').value && !await runFetchDrand()) return;
                    await runGenerate(false);
                }) };
            setupHistory({ inOrder, runGenerate, setPicker });
            setupHost();
            setupPublish();
            syncNames();   // the community that was filled in above, on the Announcement tab as well
            startPage();
            loadVerifyFromHash();
            window.addEventListener('hashchange', loadVerifyFromHash);
        });

        // Round brackets mark names that could be mistaken for the separator
        const needsWrap = name => /(^| )vs\.?( |$)/i.test(name);
        function label(name) {
            return needsWrap(name) ? `(${name})` : name;
        }

        const isBye = name => /^~BYE \d+$/.test(name);

        // Output options (Generate tab). pad changes the draw itself; at and tags only change how lines are written.
