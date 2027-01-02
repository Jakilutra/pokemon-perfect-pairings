
        // ============================================================
        // THE POSTS OF A TOURNAMENT SERIES: one box with a post for every stage, in each step of the draw
        // ============================================================
        // The series that the draw on the form belongs to, or null. It is kept with the draft, and then with the draw.
        let openSeries = null, seriesStage = '', seriesStageFor = '', seriesSource = false;
        const PEOPLE_KEY = 'pp-people';
        let peopleMemory = {};
        function loadPeople() { try { return cleanPeople(JSON.parse(localStorage.getItem(PEOPLE_KEY) || '{}')); } catch (e) { return peopleMemory; } }
        function storePeople(people) { peopleMemory = people; try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(people)); } catch (e) { /* only until the page is closed */ } }

        const FORUM_STAGE = 'Forum post';
        // Another tournament of the series: its thread and posts, from a draw on this device or from the preset
        const seriesDraws = preset => loadHistory().filter(d => d.series?.preset === preset);
        function nextSeries(preset, number = 0) {
            const last = seriesDraws(preset).sort((a, b) => b.series.number - a.series.number)[0]?.series;
            const p = presetFor(preset);
            // Without a preset of the host's own, the links of the last one are used again
            return p && cleanSeries({ preset, number: number || Math.max(last ? last.number + 1 : 0, p.next), ...(p.at || !Object.hasOwn(SERIES, preset) ? { own: p, parts: p.parts } : { parts: last?.parts }) });
        }
        const seriesTitle = s => `${presetOf(s).name} ${s.number}`;
        const seriesFormat = s => { const p = presetOf(s); return { ...blankFormat(), bestOf: p.bestOf, third: p.third, tiers: p.tier, other: seriesRules(p) }; };

        // Changes what is kept of the series, in the draw if there is one and else in the draft
        function changeSeries(change) {
            if (!openSeries) return;
            openSeries = cleanSeries({ ...openSeries, ...change });
            const draws = loadHistory();
            if (openDrawId && draws.some(d => d.id === openDrawId)) storeHistory(draws.map(d => d.id === openDrawId ? { ...d, series: openSeries } : d));
            else { draftTouched = true; saveDraft(); }
            renderSeries();
        }

        // Everything that the posts are made of
        function seriesContext() {
            const el = id => document.getElementById(id), series = openSeries, preset = presetOf(series), state = lastDraw ? playState() : null, seeded = parsePlayers(el('gen-seeded').value), unseeded = parsePlayers(el('gen-players').value), entry = loadHistory().find(d => d.id === openDrawId) || null;
            const typed = parsePlayers(series.signups).filter(Boolean), players = [...seeded, ...unseeded], signups = [...typed, ...players.filter(n => !typed.some(t => personKey(t) === personKey(n)))];
            const committed = entry && !isAnnounced(entry), format = activeTab === 'timestamp' && !committed && !generateLocked() ? formOn() ? shownFormat : NO_FORMAT : announced, ts = Number(entry ? entry.ts : activeTab === 'timestamp' ? el('tp-output').textContent : el('gen-timestamp').value) || 0;
            const page = pageUrl(), check = !lastDraw || !page ? '' : entry?.pub ? `${page}#t=${entry.pub.t}.${entry.pub.id}` : drawLink(), all = seriesDraws(series.preset);
            const list = !committed ? null : lastDraw ? listPostDoc(ts, parsePlayers(lastDraw.seeded), parsePlayers(lastDraw.players), lastDraw.hash, lastDraw.policyHash, lastDraw) : fpCache?.policyHash === entry.id ? el('list-preview')._blocks : null;
            return { preset, series, state: state?.rounds ? state : null, entry, signups, people: { ...series.people, ...loadPeople() }, title: cleanLabel(el('gen-tournament').value) || seriesTitle(series), bestOf: preset.bestOf, page, check,
                draw: { ts, formatHash: format.hash, listHash: committed ? lastDraw?.hash || fpCache?.hash || '' : '', policyHash: committed ? entry.id : '' },
                stages: seriesStages(state?.rounds ? state : null, signups.length),
                before: n => { const d = all.find(x => x.series.number === n && x.id !== openDrawId)?.series, known = preset.before[n]; return !d && !known ? null : { thread: d?.links.thread || known?.thread || '', stages: { ...known?.stages, ...d?.stages } }; },
                format: format.hash && ts ? formatDoc(ts, format.text, format.hash, cleanLabel(el('gen-author').value)) : null,
                docs: () => [...(format.hash && ts ? [formatDoc(ts, format.text, format.hash, cleanLabel(el('gen-author').value))] : []), ...(list ? [list] : []), ...(lastDraw ? [resultsDoc()] : [])].filter(Boolean) };
        }
        const seriesPost = (x, stage) => stage === FORUM_STAGE ? forumPost(x) : discordPost(x, stage);

        // The stage that is being played now: the first one with a match still open, or the results
        function stageInPlay(x) {
            if (!x.state) return 'Signups';
            if (x.state.winner && x.state.complete) return 'Results';
            return x.stages.slice(1, -1).find(s => stageMatches(x.state, s).some(m => !m.bye && !m.result)) || 'Results';
        }

        // ---- previews: the text that is copied, as Discord and the forum show it. Made element by element, so no name can act as HTML. ----
        function markedUp(text, next, TAGS) {
            const top = element('span', ''), stack = [{ el: top, mark: '' }], here = () => stack[stack.length - 1].el;
            for (let i = 0; i < text.length;) {
                const t = next(text.slice(i));
                if (t.text !== undefined) here().append(t.text);
                else if (t.node) here().append(t.node);
                else if (t.close) { const at = stack.findLastIndex(s => s.mark === t.close); if (at > 0) stack.length = at; }
                else if (t.open) { const el = TAGS[t.open](t); here().append(el); stack.push({ el, mark: t.open }); }
                i += t.length;
            }
            return [...top.childNodes];
        }
        const previewLink = (url, text) => { const a = element('a', 'font-semibold text-pp-blue dark:text-blue-400', text); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
        const mention = name => element('span', 'rounded px-1 font-semibold bg-blue-100 dark:bg-blue-900 text-blue-900 dark:text-blue-100', `@${name.replace(/^@/, '')}`);
        function discordPreview(text, x) {
            const named = new Map(Object.entries(x.people).filter(([, p]) => p.discord).map(([key, p]) => [p.discord, [...x.signups, ...(x.state?.holders || []).map(h => h.name)].find(n => personKey(n) === key) || key])), open = new Set();
            const TAGS = { '**': () => element('strong', ''), '__': () => element('u', ''), '~~': () => element('s', ''), '||': () => element('span', 'rounded bg-slate-200 dark:bg-slate-700') };
            let hidden = false;
            const line = l => markedUp(l, rest => {
                let m;
                if ((m = rest.match(/^\\([^\sA-Za-z0-9])/))) return { text: m[1], length: 2 };
                if ((m = rest.match(/^`([^`]*)`/))) return { node: element('code', '', m[1]), length: m[0].length };
                if ((m = rest.match(/^\[((?:\\.|[^\]\\])*)\]\(<(https?:[^\s>]+)>\)/))) return { node: previewLink(m[2], m[1].replace(/\*\*/g, '')), length: m[0].length };
                if ((m = rest.match(/^<@(\d+)>/))) return { node: mention(named.get(m[1]) || m[1]), length: m[0].length };
                if ((m = rest.match(/^<t:(\d+):F>/))) return { text: new Date(m[1] * 1000).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }), length: m[0].length };
                if ((m = rest.match(/^https?:\/\/\S+/))) return { node: previewLink(m[0], m[0]), length: m[0].length };
                if ((m = rest.match(/^(\*\*|__|~~)/))) { const mark = m[1]; if (open.has(mark)) { open.delete(mark); return { close: mark, length: 2 }; } open.add(mark); return { open: mark, length: 2 }; }
                if (rest.startsWith('||')) { hidden = !hidden; return { text: '', length: 2 }; }
                m = rest.match(/^[^\\`[<h*_~|]+|^[^]/); return { text: m[0], length: m[0].length };
            }, TAGS);
            return text.split('\n').map(l => {
                open.clear();
                const was = hidden, m = l.match(/^(\|\|)?(# |## |> )?([^]*)$/);
                if (m[1]) hidden = true;
                const body = line(m[3]), cls = { '# ': 'text-xl font-bold', '## ': 'pt-2 text-base font-bold', '> ': 'pl-3 border-l-4 border-slate-300 dark:border-slate-600' }[m[2]] || 'min-h-[1em]';
                return element('div', `break-words ${cls}${was || m[1] ? ' bg-slate-200 dark:bg-slate-700' : ''}`, ...body);
            });
        }
        function forumPreview(text) {
            const box = (cls, tag = 'div') => () => element(tag, cls), BLOCKS = 'SPOILER|HEADING|CENTER|LIST|TABLE|TR|QUOTE';
            const TAGS = { B: box('', 'strong'), U: box('', 'u'), S: box('', 's'), I: box('', 'em'), ICODE: box('', 'code'), HEADING: box('pt-3 text-lg font-bold'), CENTER: box('text-center'), LIST: box('pl-5 list-disc', 'ul'), QUOTE: box('pl-3 border-l-4 border-slate-300 dark:border-slate-600'), '*': box('', 'li'), SIZE: box('text-base', 'span'), COLOR: box('text-pp-blue dark:text-blue-300', 'span'), DATE: box('', 'span'),
                TABLE: box('w-full border-collapse', 'table'), TR: box('border-b border-slate-300 dark:border-slate-700', 'tr'), TH: box('p-2 font-bold', 'th'), TD: box('p-2 align-top', 'td'), URL: t => previewLink(t.value, ''), USER: () => element('span', 'font-semibold text-pp-blue dark:text-blue-300'),
                SPOILER: t => { const d = element('details', 'my-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700', element('summary', 'font-semibold cursor-pointer', t.value)); d.open = seriesOpen.has(t.value); d.addEventListener('toggle', () => { if (d.open) seriesOpen.add(t.value); else seriesOpen.delete(t.value); }); return d; } };
            const body = text.replace(new RegExp(`(\\[/?(?:${BLOCKS})(?:=[^\\]]*)?(?: [^\\]]*)?\\]|\\[/T[DH]\\])\n`, 'g'), '$1').replace(/\n(?=\[\/(?:LIST|SPOILER)\]|\[\*\])/g, '');
            let item = false;
            const nodes = markedUp(body, rest => {
                let m;
                if (rest[0] === '\n') return { node: document.createElement('br'), length: 1 };
                if ((m = rest.match(/^\[ATTACH[^\]]*alt="([^"]*)"[^\]]*\]\d+\[\/ATTACH\]/))) return { node: element('span', 'block p-4 rounded-lg text-center text-sm font-normal bg-slate-200 dark:bg-slate-700', `Banner: ${m[1]}`), length: m[0].length };
                if ((m = rest.match(/^\[IMG[^\]]*\]([^[]+)\[\/IMG\]/))) return { node: element('span', 'mr-1 rounded px-1 text-xs bg-slate-200 dark:bg-slate-700', /Gold/.test(m[1]) ? 'Gold badge' : /Silver/.test(m[1]) ? 'Silver badge' : /Bronze/.test(m[1]) ? 'Bronze badge' : 'Picture'), length: m[0].length };
                if (rest.startsWith('[*]')) { if (item) { item = false; return { close: '*', length: 0 }; } item = true; return { open: '*', length: 3 }; }
                if ((m = rest.match(/^\[\/(B|U|S|I|ICODE|HEADING|CENTER|LIST|QUOTE|SIZE|COLOR|DATE|TABLE|TR|TH|TD|URL|USER|SPOILER)\]/i))) { if (m[1] === 'LIST') item = false; return { close: m[1].toUpperCase(), length: m[0].length }; }
                if ((m = rest.match(/^\[(B|U|S|I|ICODE|HEADING|CENTER|LIST|QUOTE|SIZE|COLOR|DATE|TABLE|TR|TH|TD|URL|USER|SPOILER)(?:=([^\]]*)| [^\]]*)?\]/i))) return { open: m[1].toUpperCase(), value: (m[2] || '').replace(/^'|'$/g, ''), length: m[0].length };
                m = rest.match(/^[^[\n]+|^[^]/); return { text: m[0], length: m[0].length };
            }, TAGS);
            nodes.forEach(n => n.querySelectorAll?.('a').forEach(a => { if (!/^https?:/.test(a.getAttribute('href') || '')) a.removeAttribute('href'); }));
            return nodes;
        }
        const seriesOpen = new Set(['Signups', 'Results Table']);

        // ---- the box ----
        const SERIES_HOME = { timestamp: () => document.getElementById('panel-timestamp'), generate: () => document.getElementById('panel-generate'), draw: () => document.getElementById('panel-generate'), play: () => document.getElementById('play-body') };
        const seriesBusy = () => { const a = document.activeElement; return a && a.matches('input, textarea') && document.getElementById('series').contains(a) ? a : null; };
        function renderSeries() {
            const get = id => document.getElementById(id), box = get('series'), home = SERIES_HOME[activeTab]?.();
            box.classList.toggle('hidden', !openSeries || !home); document.querySelector('main').toggleAttribute('data-series', !!openSeries);
            if (!openSeries || !home) return;
            if (box.parentElement !== home) { if (activeTab === 'play') home.firstElementChild.after(box); else home.append(box); }
            const x = seriesContext(), stages = [...x.stages, FORUM_STAGE], now = stageInPlay(x), key = `${openDrawId || draftId} ${now}`;
            // It follows the tournament. What the host picks stays until the next stage begins.
            if (seriesStageFor !== key || !stages.includes(seriesStage)) { seriesStageFor = key; seriesStage = now; }
            const text = seriesPost(x, seriesStage), forum = seriesStage === FORUM_STAGE, parts = forum || !text ? [text] : splitDiscord(text, discordLimit()), busy = seriesBusy();
            get('series-title').textContent = `Posts for ${x.title}`;
            get('series-tabs').replaceChildren(...stages.map(s => { const b = element('button', 'series-tab', ...(s === FORUM_STAGE || !x.series.stages[s] ? [] : [element('span', '', '✓ ')]), s); b.type = 'button'; b.dataset.stage = s; b.setAttribute('aria-pressed', String(s === seriesStage)); return b; }));
            get('series-signups-field').classList.toggle('hidden', seriesStage !== 'Signups' || generateLocked());
            if (busy !== get('series-signups')) get('series-signups').value = openSeries.signups;
            const missing = parsePlayers(openSeries.signups).filter(n => ![...parsePlayers(get('gen-seeded').value), ...parsePlayers(get('gen-players').value)].some(p => personKey(p) === personKey(n)));
            get('btn-series-players').classList.toggle('hidden', !missing.length); get('btn-series-players').textContent = `Add ${missing.length === 1 ? 'this signup' : `these ${missing.length} signups`} to the players`;
            const preview = get('series-preview'), shown = `${seriesStage}\n${seriesSource}\n${text}\n${JSON.stringify(x.people)}`;
            if (preview.dataset.shown !== shown) {
                preview.dataset.shown = shown;
                preview.className = `${PREVIEW_BASE} ${preview.dataset.clip}`;
                preview.replaceChildren(...(!text ? [element('p', '', x.state ? 'This stage has no matches yet.' : 'This post is made once the draw is.')] : seriesSource ? [element('pre', 'whitespace-pre-wrap break-words font-mono text-xs', text)] : forum ? forumPreview(text) : discordPreview(text, x)));
            }
            get('series-format-note').classList.toggle('hidden', seriesStage !== 'Signups' || !x.format || !!x.series.links.thread);
            get('btn-series-source').textContent = seriesSource ? 'Show preview' : 'Show source'; get('btn-series-source').classList.toggle('hidden', !text);
            get('series-parts').classList.toggle('hidden', forum || !text || text.length <= DISCORD_LIMIT);
            get('series-parts-text').textContent = `${text.length.toLocaleString('en-GB')} characters${parts.length > 1 ? `: too long for one Discord message. Copy and post these ${parts.length} messages in order.` : ': fits in one Discord message with Nitro.'}`;
            // A connected host can publish with it, as with every other post
            const host = !!listServer?.host && parts.length === 1, blue = 'w-full sm:w-auto px-5 py-2.5 bg-pp-blue hover:bg-blue-800 text-white text-sm font-semibold rounded-xl shadow-sm transition active:scale-95', button = (label, i, publish, cls = blue) => { const b = element('button', cls, label); b.type = 'button'; b.dataset.part = i; if (publish) b.dataset.publish = '1'; b.disabled = publish && publishBusy; return b; };
            get('series-copy').replaceChildren(...(!text ? [] : [...(host ? [button(publishBusy ? 'Publishing…' : 'Copy post and publish', 0, true)] : []), ...parts.map((_, i) => button(host ? 'Only copy' : parts.length > 1 ? `Copy message ${i + 1}` : forum ? 'Copy forum post' : `Copy ${seriesStage.toLowerCase()} post`, i, false, host ? `${blue} only-copy` : blue))]));
            const next = { timestamp: ['Next: add the players →', x.entry], draw: ['Next: enter the results →', x.entry?.postedAt] }[activeTab === 'draw' && !lastDraw ? '' : activeTab];
            get('btn-series-next').classList.toggle('hidden', !next); get('btn-series-next').classList.toggle('ready', !!next?.[1]); get('btn-series-next').textContent = next?.[0] || '';
            // The address of this post, for the line with links at the top of the others
            const link = get('series-link'), address = forum ? openSeries.links.thread : openSeries.stages[seriesStage] || '';
            get('series-link-text').textContent = forum ? 'Address of the thread, once it is up' : 'Link to this message, once it is up';
            if (busy !== link) { link.value = address; get('series-link-note').textContent = forum ? 'The Discord posts link to it, and so do the spare replay numbers that hide how long a set was.' : x.stages.indexOf(seriesStage) % (x.stages.length - 1) ? 'The other posts link to it, and so do the spare replay numbers that hide how long a set was. Copy the posts again to update them.' : 'The other posts link to it. Copy them again to update them.'; }
            renderPeople(x, busy); renderSeriesLinks(busy);
        }
        function renderPeople(x, busy) {
            const list = document.getElementById('people-list'), names = [...new Map([...x.signups, ...(x.state?.holders || []).map(h => h.name)].filter(n => !isBye(n)).map(n => [personKey(n), n])).values()], known = n => x.people[personKey(n)] || { forum: 0, discord: '' };
            const both = names.filter(n => known(n).forum && known(n).discord).length;
            document.getElementById('people-text').textContent = names.length ? `Names on the forum and Discord: ${both} of ${names.length} complete` : 'Names on the forum and Discord';
            if (busy && list.contains(busy)) return;
            const input = (name, kind, label, value, hint) => { const i = element('input', 'block w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-800 dark:text-slate-100'); i.type = 'text'; i.value = value; i.placeholder = hint; i.dataset.person = name; i.dataset.kind = kind; i.setAttribute('aria-label', `${label} of ${name}`); i.autocomplete = 'off'; i.spellcheck = false; return i; };
            list.replaceChildren(...(names.length ? [element('div', 'people-row people-head', element('span', '', 'Player'), element('span', '', 'Forum number'), element('span', '', 'Discord name or number'))] : []), ...names.map(n => element('div', 'people-row', element('span', 'min-w-0 break-words font-semibold', n), input(n, 'forum', 'Forum number', known(n).forum || '', '13698'), input(n, 'discord', 'Discord name or number', known(n).discord, 'ortheore'))));
        }
        const PART_NAMES = { season: 'Season', rankings: 'Player rankings', year: 'Year', seeding: 'Rankings for the seeds' }, LINK_NAMES = { brackets: 'Forum post with the brackets, if it is another one than the thread', results: 'Forum post with the results, if it is another one', previous: 'Previous tournament, if its link is missing' };
        function renderSeriesLinks(busy) {
            const box = document.getElementById('series-links');
            if (busy && box.contains(busy)) return;
            const input = (label, value, data, hint = '') => { const i = element('input', 'mt-1 block w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-normal text-slate-800 dark:text-slate-100'); i.type = 'text'; i.value = value; i.placeholder = hint; Object.assign(i.dataset, data); i.autocomplete = 'off'; return element('label', 'block min-w-0 text-xs font-semibold text-slate-700 dark:text-slate-200', label, i); };
            box.replaceChildren(...Object.entries(openSeries.parts).map(([k, [name, url]]) => element('div', 'grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]', input(PART_NAMES[k], name, { series: 'part', key: k, at: 0 }), input('Its address', url, { series: 'part', key: k, at: 1 }, 'https://'))),
                ...Object.entries(LINK_NAMES).map(([k, label]) => input(label, openSeries.links[k], { series: 'link', key: k }, 'https://')));
        }

        // Before the draw is announced, copying one of its posts announces it. They all have the draw time and the format in them.
        async function copySeries(part) {
            const post = () => { const x = seriesContext(), text = seriesPost(x, seriesStage); return seriesStage === FORUM_STAGE ? text : splitDiscord(text, discordLimit())[part] || ''; }, name = `${seriesStage === FORUM_STAGE ? seriesStage : `${seriesStage} post`}`;
            if (activeTab === 'timestamp' && !generateLocked() && !stageFrom && Number(document.getElementById('tp-output').textContent) * 1000 > Date.now()) return hostActions.announce(post, name);
            const text = post(), copied = !!text && await copyText(text, seriesStage === FORUM_STAGE ? `${name} copied. Paste it into the editor as BBCode.` : copiedMessage(text, `${name} copied.`));
            return lastDraw ? markPosted(copied) : copied;
        }

        function setupSeries() {
            document.getElementById('btn-series-preset').addEventListener('click', () => editPreset(openSeries.preset, 'work'));
            const get = id => document.getElementById(id), box = get('series');
            // What is typed here is kept by itself, and is not a change to the draw
            for (const type of ['input', 'change']) box.addEventListener(type, e => e.stopPropagation());
            get('series-tabs').addEventListener('click', e => { const b = e.target.closest('[data-stage]'); if (!b) return; seriesStage = b.dataset.stage; renderSeries(); get('series-tabs').querySelector('[aria-pressed="true"]').focus(); });
            get('series-copy').addEventListener('click', e => { const b = e.target.closest('[data-part]'); if (b) copySeries(Number(b.dataset.part)).then(done => done && b.dataset.publish ? publishAfterCopy() : null); });
            get('btn-series-next').addEventListener('click', () => get(activeTab === 'timestamp' ? 'btn-tp-use' : 'btn-to-play').click());
            get('btn-series-source').addEventListener('click', () => { seriesSource = !seriesSource; renderSeries(); });
            document.querySelectorAll('.nitro-check').forEach(b => b.addEventListener('change', () => renderSeries()));
            get('series-signups').addEventListener('input', () => changeSeries({ signups: get('series-signups').value }));
            get('btn-series-players').addEventListener('click', () => {
                const list = get('gen-players'), have = [...parsePlayers(get('gen-seeded').value), ...parsePlayers(list.value)].map(personKey), more = parsePlayers(openSeries.signups).filter(n => !have.includes(personKey(n)));
                list.value = [...parsePlayers(list.value), ...more].join('\n'); list.dispatchEvent(new Event('input', { bubbles: true }));
                renderSeries(); showToast(`${plural(more.length, 'player')} added. Move the seeded ones up in "2. Players".`, 'success');
            });
            get('series-link').addEventListener('change', () => {
                const typed = get('series-link').value.trim(), url = webAddress(typed), stage = seriesStage;
                if (typed && !url) { get('series-link-note').textContent = 'This is not a web address. On Discord: right-click the message, then "Copy Message Link".'; return; }
                changeSeries(stage === FORUM_STAGE ? { links: { ...openSeries.links, thread: url } } : { stages: { ...openSeries.stages, [stage]: url } });
            });
            get('series-links').addEventListener('change', e => {
                const { series, key, at } = e.target.dataset, value = e.target.value.trim();
                if (series === 'part') { const part = [...openSeries.parts[key]]; part[at] = value; changeSeries({ parts: { ...openSeries.parts, [key]: part } }); keepParts(); } else if (series === 'link') changeSeries({ links: { ...openSeries.links, [key]: value } });
                if (value && (series === 'link' || at === '1') && !webAddress(value)) showToast('That is not a web address, so it was not kept.', 'error');
            });
            const keep = people => { const all = { ...loadPeople() }; for (const [key, p] of Object.entries(people)) all[key] = { forum: 0, discord: '', ...all[key], ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) }; const clean = cleanPeople(all); storePeople(clean); changeSeries({ people: Object.fromEntries(Object.entries({ ...openSeries.people, ...clean }).filter(([key]) => key in people && key in clean || key in openSeries.people && key in clean)) }); };
            get('people-list').addEventListener('change', e => {
                const { person, kind } = e.target.dataset, value = e.target.value.trim();
                if (!person) return;
                const good = kind === 'forum' ? /^\d{1,12}$/.test(value) ? Number(value) : 0 : discordTag(value);
                if (value && !good) { showToast(kind === 'forum' ? 'The forum number is the number in the address of their profile.' : 'Enter a Discord name such as ortheore, or a user ID.', 'error'); return; }
                keep({ [personKey(person)]: { [kind]: good || (kind === 'forum' ? 0 : '') } });
            });
            get('btn-people-read').addEventListener('click', () => {
                const { people, forum, discord } = readPeople(get('people-paste').value, seriesContext().signups);
                if (!forum && !discord) { get('people-note').textContent = 'No forum or Discord names were found. Copy the source of the post, with [USER=…] or <@…> in it.'; return; }
                // Only for whoever is in this tournament is it kept with the draw. Everybody is remembered on this device.
                keep(people); get('people-paste').value = '';
                get('people-note').textContent = `Read ${[forum && plural(forum, 'forum number'), discord && plural(discord, 'Discord name')].filter(Boolean).join(' and ')}.`;
            });
        }
