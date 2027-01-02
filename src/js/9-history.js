        // ============================================================
        // DRAW HISTORY: every announced, committed or generated draw, saved in this browser only
        // ============================================================
        const HISTORY_KEY = 'pp-history';
        let openSavedDraw = () => {}, startStage = () => {};   // set on load
        let restoreOptions = () => {};      // set on load: puts the remembered draw settings back
        let historyMemory = [];             // used when the browser refuses to store anything
        let historyStored = true, historyWarned = false;
        let stageFrom = '';                 // set while a bracket is being made from a group stage, or the next round of a draw
        let redrawOf = '';                  // the draw that a new commitment takes the place of
        let openDrawId = null;              // the history entry now on the Generate tab

        // A draw that has only been announced has no lists to fingerprint yet, so its id is made from its time, with a number if several are announced for that time
        const isAnnounced = d => /^announced-\d+(-[1-9]\d{0,5})?$/.test(d.id) && d.id.split('-')[1] === d.ts;
        const newAnnouncedId = (draws, ts) => { for (let n = 1; ; n++) { const id = `announced-${ts}${n > 1 ? `-${n}` : ''}`; if (!draws.some(d => d.id === id)) return id; } };
        const sameNames = (a, b) => ['community', 'tournament'].every(k => cleanLabel(a[k]) === cleanLabel(b[k])), sameEvent = (a, b) => sameNames(a, b) && cleanLabel(a.round) === cleanLabel(b.round), unnamed = e => !e.tournament && !e.round;
        // An announcement without a round is for any round of its tournament
        const covers = (a, e) => sameEvent(a, e) || (!unnamed(a) && !cleanLabel(a.round) && sameNames(a, e));
        // The announcement that a draw with this time and event belongs to: the one that is open, the one with the same names, or one that a name is missing for
        function findAnnouncement(draws, ts, event) {
            const all = draws.filter(d => isAnnounced(d) && d.ts === String(ts));
            return all.find(d => d.id === openDrawId) || all.find(d => sameEvent(d.event, event)) || all.find(d => covers(d.event, event)) || all.find(d => unnamed(d.event)) || (all.length === 1 && unnamed(event) ? all[0] : undefined);
        }
        // Once a draw's list is committed, its entry takes the place of the announcement
        const takenOver = (a, draws) => draws.some(d => !isAnnounced(d) && d.ts === a.ts && (covers(a.event, d.event) || unnamed(a.event)));

        // The results and the rules they are played by
        const cleanPlay = d => ({ results: cleanResults(d.results), bestOf: BEST_OF.includes(d.bestOf) ? d.bestOf : 3, playAll: PLAY_ALL.includes(d.playAll) ? d.playAll : 0, lengths: cleanLengths(d.lengths), order: cleanOrder(d.order), ranking: cleanRanking(d.ranking),
            diagonal: typeof d.diagonal === 'boolean' ? d.diagonal : null, log: cleanLog(d.log), deadlines: cleanDeadlines(d.deadlines), contacts: cleanDeadlines(d.contacts), arranged: cleanAllArranged(d.arranged), replays: cleanReplays(d.replays),
            third: d.third === true, playoff: d.playoff === true, solo: d.solo === true, defence: d.defence === true, reigning: typeof d.reigning === 'string' ? cleanReigning(d.reigning) : '', titleSets: BEST_OF.includes(d.titleSets) ? d.titleSets : 0, labels: cleanLabels(Array.isArray(d.labels) ? d.labels : []), lineups: cleanLineups(d.lineups), swaps: d.swaps === undefined && Object.keys(cleanLineups(d.lineups)).length ? 'subs' : cleanSwaps(d.swaps) });
        // One saved draw, or null if it is not usable. Everything may come from an imported file, so nothing is taken on trust.
        // The id is the draw policy fingerprint, which covers the lists, the draw time, the event names and the settings.
        const keptPub = d => { const pub = cleanPub(d.pub); return pub ? { pub } : {}; };   // its place on the public list
        const cleanStage = s => ({ groups: Number.isInteger(s?.groups) && s.groups >= 1 && s.groups <= MAX_GROUPS ? s.groups : 1, groupMax: Number.isInteger(s?.groupMax) && s.groupMax >= 3 && s.groupMax <= MAX_GROUP_SIZE ? s.groupMax : MAX_GROUP_SIZE, left: leftOf(s?.left), ...(typeof s?.tiers === 'string' ? { tiers: cleanTiers(s.tiers.slice(0, 2000)).join(', '), tierDraw: s.tierDraw === true } : {}) });
        function cleanDraw(d) {
            if (isOpenChallenge(d)) return cleanChallenge(d);
            const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
            const time = v => Number.isSafeInteger(v) && v > 0 && v < 8e15 ? v : Date.now();
            if (!d || typeof d !== 'object' || typeof d.id !== 'string' || (!/^[0-9a-f]{64}$/.test(d.id) && !isAnnounced(d)) || typeof d.ts !== 'string' || !/^[1-9]\d*$/.test(d.ts) || timestampRangeProblem(d.ts)) return null;
            if (typeof d.seeded !== 'string' || typeof d.players !== 'string' || d.seeded.length + d.players.length > 1e6) return null;
            if (!['half-minus-one', '0.25', '0.10', '0'].includes(d.byeCap) || ![1, 0.625, 0].includes(d.fcfs)) return null;
            const format = formatOf(d.format), groups = Number(d.groups ?? 1), groupMax = Number(d.groupMax ?? MAX_GROUP_SIZE);   // draws saved before round robins have none of these
            if (![groups, groupMax].every(Number.isInteger) || groups < 1 || groups > MAX_GROUPS || groupMax < 3 || groupMax > MAX_GROUP_SIZE) return null;
            if (isAnnounced(d) && (d.seeded || d.players || d.seed)) return null;
            const event = d.event || {}, tiers = canHaveTiers({ format }) ? cleanTiers(text(d.tiers, 2000)).join(', ') : '', three = isThree({ format, pad: d.pad !== false, three: d.three === true }), version = format !== 'bracket' || three || tiers || isLeft({ ...d, format, three }) || d.version === 2 ? 2 : 1, left = isLeft({ ...d, format, three, pad: d.pad !== false }) ? leftOf(d.left) : 0, apart = version === 2 && !isSwiss({ format }) && !isBare({ format }) ? cleanApart(text(d.apart, 1e4)) : '';
            const swiss = isSwiss({ format }) ? cleanSwiss(d.swiss, parsePlayers(d.players), isTeamSwiss({ format })) : undefined;
            if (swiss === null && !isAnnounced(d)) return null;
            const rulesHash = typeof d.rulesHash === 'string' && /^[0-9a-f]{64}$/.test(d.rulesHash) && typeof d.rules === 'string' && d.rules && d.rules.length <= 1e5 ? d.rulesHash : '';   // the announced format and its fingerprint
            const w = isAnnounced(d) && d.waiting, waiting = w && typeof w.seeded === 'string' && typeof w.players === 'string' && w.seeded.length + w.players.length < 1e6 ? { seeded: w.seeded, players: w.players, apart: cleanApart(text(w.apart, 1e4)), kind: [...OTHER_FORMATS, 'double1', 'teamdouble1', 'teamthree', 'teamtrio', 'bo3three', 'bo3trio', 'teambo3three', 'teambo3trio', 'round', 'three', 'trio'].includes(w.kind) ? w.kind : 'bracket', settings: cleanStage(w.settings), ...(isSwiss({ format: w.kind }) ? { swiss: cleanSwiss(w.swiss, parsePlayers(w.players), w.kind === 'teamswiss'), carry: cleanPlay(w.carry || {}) } : {}) } : null;
            if (waiting && waiting.swiss === null) return null;
            return { ...(waiting ? { waiting } : {}), ...(swiss ? { swiss } : {}), ...keptPub(d), ...keptSteps(d), ...(cleanSeries(d.series) ? { series: cleanSeries(d.series) } : {}), id: d.id, name: text(d.name, 200), created: time(d.created), updated: time(d.updated), ts: d.ts,
                event: { community: cleanLabel(text(event.community, 200)), tournament: cleanLabel(text(event.tournament, 200)), round: cleanLabel(text(event.round, 200)) },
                author: text(d.author, 200), seeded: d.seeded, players: d.players, pad: d.pad !== false || PADDED.includes(format), reset: d.reset !== false, three, left, byeCap: d.byeCap, fcfs: d.fcfs, format, groups, groupMax, version, apart, tiers, tierDraw: !!tiers && d.tierDraw === true, rules: rulesHash && d.rules, rulesHash,
                at: d.at === true, tags: d.tags !== false, seed: typeof d.seed === 'string' && /^[0-9a-f]{64}$/.test(d.seed) ? d.seed : '',
                unchecked: d.unchecked === true,   // the random number came from a file, and has not been compared with drand yet
                announced: d.announced !== false, listed: d.listed !== false, verified: d.verified === true,
                ...cleanPlay(d),
                from: typeof d.from === 'string' && (/^[0-9a-f]{64}$/.test(d.from) || isOpenChallenge({ id: d.from })) ? d.from : '' };   // the group stage a bracket was made from
        }
        const drawId = async d => isOpenChallenge(d) ? d.id : d.rulesHash && await sha256Hex(d.rules) !== d.rulesHash ? '' : isAnnounced(d) ? d.id : drawPolicyHash(parsePlayers(d.seeded), parsePlayers(d.players), { pad: d.pad, reset: d.reset, three: d.three, left: d.left, byeCap: d.byeCap, fcfs: d.fcfs, format: d.format, groups: d.groups, groupMax: d.groupMax, version: d.version, apart: d.apart, rulesHash: d.rulesHash, swiss: d.swiss, tiers: d.tiers, tierDraw: d.tierDraw, event: d.event }, d.ts);

        // Always read afresh: another tab may have saved something since
        function loadHistory() {
            if (!historyStored) return historyMemory;
            try {
                const all = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
                return Array.isArray(all) ? all.map(cleanDraw).filter(Boolean) : [];
            } catch (e) { return historyMemory; }
        }

        function storeHistory(draws) {
            const committed = draws.filter(d => !isAnnounced(d));
            draws = draws.filter(d => !isAnnounced(d) || !takenOver(d, committed));
            historyMemory = draws;
            try { localStorage.setItem(HISTORY_KEY, JSON.stringify(draws)); historyStored = true; lastSaved = Date.now(); }
            catch (e) { historyStored = false; }
            renderHistory();
            renderProgress();
            if (!historyStored && !historyWarned) {
                historyWarned = true;
                showToast('This browser would not save the draw to History. Export your history before closing the page.', 'error');
            }
        }

        // Saves the draw on the Generate tab. A draw already in the list is updated, and randomness it already has is kept.
        function saveDraw(id, details) {
            const draws = loadHistory(), old = draws.find(d => d.id === id), now = Date.now();
            const announcement = old || isAnnounced({ id, ts: details.ts }) ? undefined : findAnnouncement(draws, details.ts, details.event);
            // A new draw starts with the set length and the ranking that were announced for it
            const play = !old && details.rulesHash && !isAnnounced({ id, ts: details.ts }) ? playRules(readFormat(details.rules), { ...details, stage: stageFrom || announcement?.from ? stageNumber(stageFrom || announcement.from, details, draws) : undefined }) : {};
            // The next round of a bracket is played like the round before
            const before = !old && details.format === 'bracket' && details.pad === false && draws.find(d => d.id === (stageFrom || announcement?.from) && d.format === 'bracket');
            // A draw that is made again still follows the same round or group stage, and is played like it was going to be unless other rules were announced since.
            // A new commitment can also be for something else, so most of the players have to be the same.
            const people = d => [...parsePlayers(d.seeded), ...parsePlayers(d.players)], list = new Set(people(details));
            const first = !old && redrawOf && draws.find(d => d.id === redrawOf && d.format === details.format && sameNames(d.event, details.event) && people(d).filter(n => list.has(n)).length * 2 >= Math.max(list.size, people(d).length));
            // The bracket after a team round robin has the same positions
            const league = !old && hasTeams(details) && draws.find(d => d.id === (stageFrom || announcement?.from) && (isTeamLeague(d) || isTeamDiv(d)));
            // On the public list, a list that is made again takes the place of the one before
            const listed = !old && !announcement?.pub && redrawOf && draws.find(d => d.id === redrawOf && d.pub && sameEvent(d.event, details.event)), pub = announcement?.pub || listed?.pub;
            const sameRules = first && (first.rulesHash || '') === (details.rulesHash || '');
            // A draw of a series: its posts and links stay with it, and its rounds get their deadlines
            const series = old?.series || announcement?.series || first?.series || (details.series !== null && !stageFrom ? openSeries : null), slots = series && details.seed && !Object.keys(old?.deadlines || {}).length ? planOf(parsePlayers(details.seeded).length, parsePlayers(details.players).length, details)?.bracketSize : 0;
            const draw = cleanDraw({ ...(pub ? { pub } : {}), name: announcement?.name || '', created: now, seed: '', announced: !!announcement, listed: false, from: stageFrom || announcement?.from || first?.from, ...(series ? { bestOf: presetOf(series).bestOf, third: presetOf(series).third } : {}), ...play, ...(league ? { labels: league.labels, swaps: league.swaps } : {}), ...(before ? { bestOf: before.bestOf } : {}), ...(sameRules ? { bestOf: first.bestOf, playAll: first.playAll, lengths: first.lengths, ranking: first.ranking, diagonal: first.diagonal, third: first.third, playoff: first.playoff, solo: first.solo, defence: first.defence, reigning: first.reigning, titleSets: first.titleSets, labels: first.labels, swaps: first.swaps } : {}), ...(!old && isSwiss(details) ? swissCarry(details.swiss) : {}), ...old, ...details, playoff: old ? old.playoff : isTeamLeague(details) && details.playoff, id, series, ...(slots > 1 ? { deadlines: seriesDeadlines(Number(details.ts), Math.ceil(Math.log2(slots)), (old || { third: presetOf(series).third, ...play }).third, presetOf(series)) } : {}) });
            if (!draw) return;
            draw.updated = old && old.seed === draw.seed ? old.updated : now;   // looking at a draw again does not move it up
            openDrawId = id;
            storeHistory([draw, ...draws.filter(d => d.id !== id && d.id !== announcement?.id).map(d => { if (d !== listed) return d; const { pub: _, ...rest } = d; return rest; })]);
            draftBecame();
        }

        // Copying an announcement starts an entry, unless that draw is already further along or its time has passed
        // format: {text, hash, event} if the format is announced with it
        function saveAnnouncement(ts, format = null) {
            // A locked Generate tab holds another draw, so its tournament and round do not belong to this one
            const draws = loadHistory(), other = document.getElementById('gen-timestamp').disabled, event = other && format ? { ...format.event, round: '' } : eventFrom('gen'), open = openDrawId;
            if (ts * 1000 <= Date.now() || draws.some(d => d.ts === String(ts) && !isAnnounced(d) && (other || d.id === open || sameEvent(d.event, event)))) return false;
            const old = other ? draws.find(d => isAnnounced(d) && d.ts === String(ts) && d.event.community === event.community && (!format || sameEvent(d.event, event) || unnamed(d.event))) : findAnnouncement(draws, ts, event), id = old?.id || newAnnouncedId(draws, ts);
            saveDraw(id, { ts: String(ts), seeded: '', players: '', pad: true, byeCap: 'half-minus-one', fcfs: 1, author: document.getElementById('gen-author').value,
                ...(other ? { series: null } : {}), event: other && !format ? (old?.event || { community: event.community }) : event,
                rules: format?.text || (!other && stageFrom ? announced.text : ''), rulesHash: format?.hash || (!other && stageFrom ? announced.hash : ''),
                from: !other && stageFrom || old?.from || '',
                // The players of a next stage are known already, so they are kept for when the announcement is opened again
                waiting: !other && stageFrom ? { seeded: document.getElementById('gen-seeded').value, players: document.getElementById('gen-players').value, apart: apartLetters(),
                    ...(isSwiss(getOptions()) ? { swiss: getOptions().swiss, carry: swissFrom?.carry } : {}), settings: { groups: getOptions().groups, groupMax: getOptions().groupMax, left: getOptions().left, tiers: getOptions().tiers, tierDraw: getOptions().tierDraw },
                    kind: (isTeams(getOptions()) || isBo3(getOptions())) && document.getElementById('opt-three').checked ? threeKind(getOptions().format, alwaysThree()) : OTHER_FORMATS.includes(getOptions().format) && !isDouble(getOptions()) ? getOptions().format : !isDouble(getOptions()) && getOptions().pad && document.getElementById('opt-three').checked ? alwaysThree() ? 'trio' : 'three' : isDouble(getOptions()) ? getOptions().format + (getOptions().reset ? '' : '1') : getOptions().pad ? 'bracket' : 'round' } : old?.waiting });
            if (other) { openDrawId = open; renderHistory(); }
            else { droppedFormat = null; updateFingerprint(); }
            return true;
        }

        const countNames = d => parsePlayers(d.seeded).length + parsePlayers(d.players).length;
        function drawTitle(d) {
            if (d.name) return d.name;
            // "Pokémon Perfect: Winter Cup—Round 1", leaving out whatever was not filled in
            const { community, tournament, round } = d.event;
            const event = [tournament, /^\d+$/.test(round) ? `Round ${round}` : round].filter(Boolean).join('—');
            if (community || event) return [community, event].filter(Boolean).join(': ');
            const names = [...parsePlayers(d.seeded), ...parsePlayers(d.players)];
            if (!names.length) return 'Announced draw';
            return names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '');
        }
        const kindWords = d => isTeamDiv(d) ? ` · by division, ${plural(d.groups, 'group')} each` : isRR(d) ? ` · round robin, ${plural(d.groups, 'group')}` : isDouble(d) ? ` · ${isTeamDouble(d) ? 'team ' : ''}double elimination` : isBo3(d) ? ` · ${isTeamBo3(d) ? 'team ' : ''}Bo3 bracket${d.three ? ' · three-way final' : ''}` : isTeams(d) ? ` · team bracket${d.three ? ' · three-way final' : d.left ? ` · until ${d.left} are left` : ''}` : isOrder(d) ? ' · order' : isGauntlet(d) ? ` · ${isTeamGauntlet(d) ? 'team ' : ''}gauntlet` : d.three ? ' · three-way final' : d.left ? ` · until ${d.left} are left` : isSwiss(d) ? ` · ${isTeamSwiss(d) ? 'team ' : ''}Swiss, round ${roundOf(d.swiss)}` : '';
        function drawDetails(d) {
            if (isOpenChallenge(d)) { const s = challengeState(d), day = new Date(d.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); return [`${OWN_NAME.includes(d.type) ? CHALLENGES[d.type] : `Open challenge, ${d.type}`} · ${s.champion ? `${s.champion} won` : s.about}`, `Started ${day}`]; }
            const when = new Date(Number(d.ts) * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
            if (isAnnounced(d)) return [Number(d.ts) * 1000 > Date.now() ? 'Announced · list not posted yet' : 'Announced · time passed, no list posted', `${when} UTC`];
            return [`${d.seed ? 'Drawn' : Number(d.ts) * 1000 > Date.now() ? 'Waiting for the draw' : 'Ready to draw'} · ${countNames(d)} ${hasTeams(d) ? 'teams' : 'players'}${kindWords(d)}${Object.keys(d.results).length ? ` · ${plural(Object.keys(d.results).length, 'result')}` : ''}${d.log.length ? ` · ${plural(d.log.length, 'withdrawal')}` : ''}${nextDeadline(d)}`, `${when} UTC`];
        }

        function renderHistory() {
            const list = document.getElementById('history-list'), all = loadHistory().sort((a, b) => b.updated - a.updated);
            const words = document.getElementById('history-search').value.toLowerCase().split(/\s+/).filter(Boolean);
            const shown = all.filter(d => { const text = [drawTitle(d), ...drawDetails(d), ...Object.values(d.event), d.seeded, d.players].join(' ').toLowerCase(); return words.every(w => text.includes(w)); });
            list.replaceChildren(...shown.map(d => {
                const title = drawTitle(d), row = document.createElement('li'), current = d.id === openDrawId || d.id === challengeId;
                row.dataset.id = d.id;
                row.className = 'flex items-center gap-1 rounded-xl px-1 ' + (current ? 'bg-pp-blueLight dark:bg-blue-950/60' : 'hover:bg-slate-100 dark:hover:bg-slate-800');
                const button = (action, label, text, cls) => {
                    const b = document.createElement('button');
                    b.type = 'button'; b.dataset.action = action; b.className = cls; b.textContent = text;
                    if (label) b.setAttribute('aria-label', label);
                    return b;
                };
                const open = button('open', '', '', 'flex-1 min-w-0 text-left px-2 py-2 rounded-lg');
                if (current) open.setAttribute('aria-current', 'true');
                const line = (text, cls) => { const s = document.createElement('span'); s.className = 'block ' + cls; s.textContent = text; return s; };
                open.append(line(title, 'text-sm font-semibold break-words text-slate-800 dark:text-slate-100'), ...drawDetails(d).map(t => line(t, 'text-xs text-slate-600 dark:text-slate-300')));
                const small = 'shrink-0 px-2 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white';
                row.append(open, button('rename', `Rename ${title}`, 'Rename', small), button('delete', `Delete ${title}`, 'Delete', small));
                return row;
            }));
            const empty = document.getElementById('history-empty');
            empty.textContent = all.length ? 'No draws match your search.' : 'No draws yet. A draw is saved here when you copy its announcement or player list post, or generate its pairings. What you type before that is kept as a draft under My draws.';
            empty.classList.toggle('hidden', shown.length > 0);
            document.getElementById('btn-history-export').disabled = !all.length;
        }

        // Adds the draws of an exported file. Returns how many were added, already here, and unreadable.
        async function importHistory(text) {
            let file;
            try { file = JSON.parse(text); } catch (e) { return null; }
            if (!file || file.app !== 'pokemon-perfect-pairings' || !Array.isArray(file.draws)) return null;
            const good = [];
            let bad = 0;
            for (const raw of file.draws) {
                const d = cleanDraw(raw);
                if (d) d.verified = false;   // this browser has not checked it
                if (d) d.unchecked = !!d.seed;   // the fingerprint does not cover the random number, so a file could hold any number
                if (d && (isAnnounced(d) || countNames(d) >= 2) && await drawId(d) === d.id) good.push(d); else bad++;   // the contents must match their own fingerprint
            }
            const draws = new Map(loadHistory().map(d => [d.id, d]));
            let added = 0, known = 0;
            for (const d of good) {
                if (isAnnounced(d)) {
                    const all = [...draws.values()];
                    if (takenOver(d, [...all, ...good]) || all.some(x => isAnnounced(x) && x.ts === d.ts && sameEvent(x.event, d.event))) { known++; continue; }
                    d.id = draws.has(d.id) ? newAnnouncedId(all, d.ts) : d.id;   // another draw is announced for the same time here
                }
                const mine = draws.get(d.id);
                if (!mine) { draws.set(d.id, d); added++; continue; }
                known++;
                if (isOpenChallenge(d)) { if (d.updated > mine.updated) draws.set(d.id, d); continue; }   // whichever was changed last
                // Results entered on another device, for a draw that has none here
                if (!Object.keys(mine.results).length && !mine.log.length && !Object.keys(mine.lineups).length && (Object.keys(d.results).length || d.log.length || Object.keys(d.lineups).length)) draws.set(d.id, { ...draws.get(d.id), results: d.results, bestOf: d.bestOf, playAll: d.playAll, lengths: d.lengths, order: d.order, ranking: d.ranking, diagonal: d.diagonal, log: d.log, deadlines: d.deadlines, contacts: d.contacts, arranged: d.arranged, third: d.third, playoff: d.playoff, solo: d.solo, defence: d.defence, reigning: d.reigning, titleSets: d.titleSets, labels: d.labels, lineups: d.lineups, swaps: d.swaps });
                if (!mine.seed && d.seed) draws.set(d.id, { ...draws.get(d.id), seed: d.seed, unchecked: true, updated: d.updated });
            }
            if (good.length) storeHistory([...draws.values()]);
            return { added, known, bad };
        }

        function setupHistory({ inOrder, runGenerate, setPicker }) {
            const el = id => document.getElementById(id);
            const drawer = el('history-drawer'), toggle = el('btn-history');
            const say = text => { el('history-status').textContent = text; };
            let armed = null, armedTimer;
            // Anything that would lose work takes two clicks, like the other resets on this page
            const confirmed = (btn, key, text) => {
                if (armed?.key === key) { disarm(); return true; }
                disarm();
                armed = { key, btn, html: [...btn.childNodes] };
                btn.replaceChildren(document.createTextNode(text));
                armedTimer = setTimeout(disarm, 5000);
                return false;
            };
            function disarm() { clearTimeout(armedTimer); if (armed) armed.btn.replaceChildren(...armed.html); armed = null; }

            const setOpen = open => {
                disarm(); say('');
                drawer.classList.toggle('hidden', !open);
                toggle.setAttribute('aria-expanded', String(open));
                document.querySelectorAll('body > header, body > main, body > footer').forEach(x => { x.inert = open; });
                document.body.classList.toggle('overflow-hidden', open);
                if (open) { el('toast').classList.add('hidden'); el('history-search').value = ''; renderHistory(); el('btn-history-new').focus(); } else toggle.focus();
            };
            toggle.addEventListener('click', () => setOpen(true));
            el('btn-history-close').addEventListener('click', () => setOpen(false));
            el('history-backdrop').addEventListener('click', () => setOpen(false));
            drawer.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.target.closest('form')) setOpen(false); });
            el('history-search').addEventListener('input', () => { disarm(); renderHistory(); });
            window.addEventListener('storage', e => { if (e.key === HISTORY_KEY) { renderProgress(); renderPlay(); } });   // another tab may have checked this draw
            window.addEventListener('storage', e => { if (e.key === HISTORY_KEY && !drawer.classList.contains('hidden') && !drawer.querySelector('form')) { disarm(); renderHistory(); } });

            const locked = () => el('gen-timestamp').disabled;
            // What is typed is kept as a draft, so only what could not be kept is lost
            const unsaved = () => (el('gen-seeded').value.trim() || el('gen-players').value.trim()) && !(locked() ? loadHistory().some(d => d.id === openDrawId) : saveDraft());
            const fillForm = d => {
                draftId = null; draftTouched = settingsOpen = false; postponed = null;
                openSeries = d.series || null; seriesStageFor = '';
                resetCommitment();
                forgetTeamSize('opt');
                groupOf = null;
                swissFrom = null;
                el('opt-left').value = ''; el('opt-tiers').value = ''; el('opt-tier-draw').checked = false;
                el('gen-timestamp').value = d.ts;
                el('gen-seeded').value = d.seeded;
                el('gen-players').value = d.players;
                el('gen-tournament').value = d.event.tournament;
                el('gen-round').value = d.event.round;
                el('testing-note').classList.add('hidden');
                syncNames();
            };
            const showSettings = () => { showFormat('opt'); updateTimestampPreview(); updatePlayerCounts(); };

            const emptyForm = () => {
                fillForm({ ts: '', seeded: '', players: '', event: { tournament: '', round: '' } });
                setPicker();
                for (const [id, key] of [['gen-community', 'pp-community'], ['gen-author', 'pp-author']]) { try { el(id).value = localStorage.getItem(key) || ''; } catch (e) { /* storage blocked */ } }
            };
            // from: the draw whose format and rules are used again, or null for the settings that the page comes with
            // series: the next tournament of a series, which has a format of its own
            hostDraws.fresh = inOrder(async (from, series = null) => {
                saveDraft();
                emptyForm();
                if (from?.series) series = nextSeries(from.series.preset);
                const f = from ? formatToCopy(from) : series ? seriesFormat(series) : blankFormat();
                putOptions(optionDefaults);
                if (from) { fillFormatSettings(f); el('opt-at').checked = from.at; el('opt-tags').checked = from.tags; if (from.event.community) el('gen-community').value = from.event.community; }
                if (series) { if (!from) fillFormatSettings(f); openSeries = series; draftTouched = true; el('gen-community').value = presetOf(series).community; el('gen-tournament').value = seriesTitle(series); }
                hostActions.keepOptions();
                fillFormatForm(f, true);
                keepForm();
                syncNames(); showSettings();
                switchTab('timestamp');
                showToast(series && !from ? `${seriesTitle(series)} started. Check the draw time, then copy the signups post.` : from ? `New draw, with the format of "${drawTitle(from)}".` : 'New draw started.', 'info');
            });
            hostDraws.clear = () => { emptyForm(); syncNames(); showSettings(); };
            hostDraws.openDraft = inOrder(async id => {
                const d = loadDrafts().find(x => x.id === id);
                if (!d) { showToast('That draft is no longer here.', 'error'); return; }
                const f = d.form, text = v => typeof v === 'string' ? v : '', time = Number(f.time);
                saveDraft();
                fillForm({ series: cleanSeries(f.series), ts: text(f.ts), seeded: f['gen-seeded'], players: f['gen-players'], event: { tournament: text(f.names?.['gen-tournament']), round: text(f.names?.['gen-round']) } });
                setPicker(time * 1000 > Date.now() ? time : undefined);
                el('gen-community').value = text(f.names?.['gen-community']); el('gen-author').value = text(f.names?.['gen-author']);
                putOptions(f.options);
                fillFormatForm(f.format && typeof f.format === 'object' ? f.format : null, f.on === true);
                redrawOf = text(f.redrawOf); draftId = id; draftTouched = true; lastSaved = d.at;
                syncNames(); showSettings();
                switchTab(f['gen-players'].trim() || f['gen-seeded'].trim() ? 'generate' : 'timestamp');
                showToast('Opened your draft.', 'success');
            });
            // 'round': a bracket of one round
            const stageSettings = (kind = 'bracket', { groups, groupMax, rounds, left, tiers, tierDraw } = {}) => { const said = announced.hash ? readFormat(announced.text) : null; el('opt-tiers').value = tiers ?? cleanTiers(said?.tiers).join(', '); el('opt-tier-draw').checked = tiers === undefined ? !!said?.tierDraw : !!tierDraw; el('opt-format').value = formatOf(/double1$/.test(kind) ? kind.slice(0, -1) : plainKind(kind)); el('opt-left').value = left ? String(left) : ''; if (groups) { el('opt-groups').value = String(groups); el('opt-group-max').value = String(groupMax); } if (rounds) el('opt-rounds').value = String(rounds); setThree(/(three|trio)$/.test(kind), /trio$/.test(kind)); if (isSwiss({ format: kind }) && swissFrom) { el('opt-rounds').value = lengthValue(swissFrom); el('opt-playoff').checked = !!swissFrom.carry?.playoff; } el('opt-reset').checked = !/double1$/.test(kind); el('opt-pad').checked = kind !== 'round'; el('opt-bye-cap').value = 'half-minus-one'; el('opt-fcfs').value = '1'; };
            const openDraw = inOrder(async id => {
                const d = loadHistory().find(x => x.id === id);
                if (!d) { showToast('That draw is no longer in History.', 'error'); return; }
                saveDraft();
                if (await drawId(d) !== d.id) { showToast('That saved draw is damaged, so it was not opened.', 'error'); return; }
                fillForm(d);
                setPicker(Number(d.ts));
                el('gen-community').value = d.event.community;
                el('gen-author').value = d.author;
                syncNames();
                if (isAnnounced(d)) {
                    restoreOptions();
                    openDrawId = id;
                    if (d.waiting) {
                        el('gen-seeded').value = d.waiting.seeded; el('gen-players').value = d.waiting.players;
                        groupOf = groupsFrom([...parsePlayers(d.waiting.seeded), ...parsePlayers(d.waiting.players)], d.waiting.apart);
                        stageFrom = d.from;
                        if (d.waiting.swiss?.round > 1) swissFrom = { names: parsePlayers(d.waiting.players), ...d.waiting.swiss, carry: d.waiting.carry };
                        stageSettings(d.waiting.kind, { ...d.waiting.settings, ...(d.waiting.swiss?.round === 1 && !d.waiting.swiss.until ? { rounds: d.waiting.swiss.rounds } : {}) });
                        if (d.waiting.swiss?.round === 1) el('opt-rounds').value = lengthValue(d.waiting.swiss);
                    }
                    // The form shows what was posted: its format, or only a draw time
                    const own = hasFormat(d) && !(d.from && loadHistory().find(x => x.id === d.from)?.rulesHash === d.rulesHash);
                    fillFormatForm(own ? readFormat(d.rules) : null, own);
                    // What was typed since it was announced
                    const draft = !d.waiting && loadDrafts().find(x => x.id === id), typed = draft?.form;
                    if (typed) {
                        el('gen-seeded').value = typed['gen-seeded']; el('gen-players').value = typed['gen-players'];
                        putOptions(typed.options);
                        if (d.rulesHash) { if (typed.dropped === true) droppedFormat = { text: d.rules, hash: d.rulesHash, keep: false, here: true }; else announced = { text: d.rules, hash: d.rulesHash, keep: false }; }
                        if (typed.format && typeof typed.format === 'object') fillFormatForm(typed.format, typed.on === true);
                        draftTouched = true; lastSaved = Math.max(d.updated, draft.at);
                    } else lastSaved = d.updated;
                    showSettings();
                    switchTab(stepTab(currentStep()));
                    showToast(`Opened "${drawTitle(d)}". ${typed && el('gen-players').value.trim() ? 'The players you typed are still there.' : `Its player list has not been posted yet.`}`, 'success');
                    return;
                }
                el('opt-pad').checked = d.pad; el('opt-reset').checked = d.reset; setThree(d.three, true); el('opt-left').value = d.left ? String(d.left) : ''; el('opt-tiers').value = d.tiers; el('opt-tier-draw').checked = d.tierDraw; el('opt-playoff').checked = d.playoff; el('opt-at').checked = d.at; el('opt-tags').checked = d.tags;
                el('opt-bye-cap').value = d.byeCap; el('opt-fcfs').value = String(d.fcfs);
                drawVersion = d.version === 1 ? 1 : VERSION;   // a list posted under version 1 is still drawn that way
                groupOf = groupsFrom([...parsePlayers(d.seeded), ...parsePlayers(d.players)], d.apart);
                if (d.swiss) { swissFrom = d.swiss.round > 1 ? { names: parsePlayers(d.players), ...d.swiss, carry: carryOf(d) } : null; el('opt-rounds').value = lengthValue(d.swiss); }
                el('opt-format').value = d.format; el('opt-groups').value = String(d.groups); el('opt-group-max').value = String(d.groupMax);
                announced = { text: d.rules, hash: d.rulesHash, keep: true };
                openDrawId = id; lastSaved = d.updated;
                setPolicyLock(true);   // it was committed, so it opens the way it was left
                showSettings();
                switchTab('draw');
                let imported = '';
                if (d.seed && d.unchecked) {
                    showToast('Checking the imported random number with drand…', 'info');
                    try {
                        const { randomness } = await fetchDrand(roundFor(Number(d.ts)).round);
                        if (openDrawId !== id) return;   // a new commitment was started while waiting
                        if (randomness !== d.seed) imported = ' The imported file had a different random number than drand published, so the real one is used. Any pairings already posted from that file are wrong.';
                        Object.assign(d, { seed: randomness, unchecked: false });
                        storeHistory(loadHistory().map(x => x.id === id ? { ...x, seed: d.seed, unchecked: false } : x));
                    } catch (e) {
                        if (openDrawId !== id) return;
                        d.seed = '';   // never draw from a number that could not be checked
                        imported = ' Its imported random number could not be checked with drand. Click Fetch drand to try again, then Generate Pairings.';
                    }
                }
                if (d.seed) {
                    el('gen-drand-seed').value = d.seed;
                    el('drand-round-info').textContent = `drand quicknet round #${roundFor(Number(d.ts)).round} (saved with this draw)`;
                    await runGenerate(true);
                }
                if (lastDraw && (d.from || Object.keys(d.results).length || d.log.length)) switchTab('play');   // under way, so its results are what matters
                if (lastDraw || !d.seed) showToast(`Opened "${drawTitle(d)}".` + (imported || (d.seed ? '' : Number(d.ts) * 1000 > Date.now() ? ' It is still waiting for its draw time.' : ' It is ready: click Fetch drand, then Generate Pairings.')), imported ? 'error' : 'success');
            });
            openSavedDraw = hostDraws.open = openDraw;
            // Puts the players of the next stage on the Generate tab. With fixed places nothing is left to chance, so it is drawn at once.
            startStage = inOrder(async ({ from, seeded, players, event, author, fixed, groups, rules, rulesHash, kind, swiss, settings }) => {
                fillForm({ ts: '', seeded: seeded.join('\n'), players: players.join('\n'), event });
                stageFrom = from;
                groupOf = groups;
                if (rulesHash) { announced = { text: rules, hash: rulesHash, keep: true }; fillFormatForm(null, false); }   // the format of the groups covers their bracket
                el('gen-community').value = event.community;
                el('gen-author').value = author;
                if (swiss) swissFrom = swiss;
                stageSettings(kind, settings);
                setPicker();
                if (!fixed) {
                    showSettings();
                    switchTab('timestamp');
                    showToast('The players are filled in. Announce a draw time, then post the list and draw as usual.', 'success');
                    return;
                }
                const ts = Math.floor(Date.now() / 1000) - 6;   // a round that is certainly published
                el('gen-timestamp').value = String(ts);
                showSettings();
                switchTab('draw');
                try { el('gen-drand-seed').value = (await fetchDrand(roundFor(ts).round)).randomness; }
                catch (e) { showToast('The players are filled in, but drand did not answer. Click Fetch drand, then Generate Pairings.', 'error'); return; }
                await runGenerate(true);
                if (!lastDraw) return;
                switchTab('play');
                showToast('The bracket is ready.', 'success');
            });
            const REPLACE = 'Click again to replace the unsaved list of players';
            el('btn-history-new').addEventListener('click', e => {
                if (unsaved() && !confirmed(e.currentTarget, 'new', REPLACE)) return;
                setOpen(false); askNewDraw();
            });

            const rename = (row, d) => {
                const form = document.createElement('form'), input = document.createElement('input'), save = document.createElement('button');
                form.className = 'flex flex-1 min-w-0 gap-1 p-1';
                input.className = 'flex-1 min-w-0 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white';
                input.value = drawTitle(d); input.maxLength = 200; input.setAttribute('aria-label', 'Name of this draw');
                save.className = 'shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-pp-blue text-white'; save.textContent = 'Save';
                form.append(input, save);
                row.replaceChildren(form);
                input.focus(); input.select();
                const done = () => { renderHistory(); drawer.querySelector(`[data-id="${d.id}"] [data-action="rename"]`)?.focus(); };
                form.addEventListener('submit', e => {
                    e.preventDefault();
                    const name = cleanLabel(input.value);
                    // An emptied name goes back to the automatic one
                    if (name !== drawTitle(d)) storeHistory(loadHistory().map(x => x.id === d.id ? { ...x, name } : x));
                    done();
                });
                input.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
            };
            el('history-list').addEventListener('click', e => {
                const btn = e.target.closest('[data-action]');
                if (!btn) return;
                const row = btn.closest('li'), id = row.dataset.id, d = loadHistory().find(x => x.id === id);
                if (!d) { renderHistory(); return; }
                if (btn.dataset.action === 'rename') { disarm(); rename(row, d); }
                else if (btn.dataset.action === 'delete') {
                    if (!confirmed(btn, 'delete' + id, 'Sure?')) return;
                    storeHistory(loadHistory().filter(x => x.id !== id));
                    storeDrafts(loadDrafts());   // without the one that belonged to it
                    if (id === challengeId) { rememberChallenge(null); renderChallenge(); }
                    say(`Deleted "${drawTitle(d)}".${d.pub ? ' It is still on the public list.' : ''}`);
                    el('btn-history-new').focus();
                } else if (isOpenChallenge(d)) { disarm(); setOpen(false); openChallenge(id); }
                else {
                    if (id === openDrawId && locked()) { setPicker(Number(d.ts)); setOpen(false); switchTab(stepTab(currentStep())); return; }
                    if (id === openDrawId && isAnnounced(d) && unsaved()) { setPicker(Number(d.ts)); setOpen(false); switchTab('generate'); return; }   // keeps the list being typed
                    if (unsaved() && !confirmed(btn, 'open' + id, REPLACE)) return;
                    setOpen(false); openDraw(id);
                }
            });

            el('btn-history-export').addEventListener('click', () => {
                const draws = loadHistory();
                const link = document.createElement('a');
                link.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'pokemon-perfect-pairings', format: 1, draws }, null, 1)], { type: 'application/json' }));
                link.download = `pairings-history-${new Date().toISOString().slice(0, 10)}.json`;
                document.body.append(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
                say(`Exported ${draws.length} draw${draws.length === 1 ? '' : 's'}.`);
            });
            el('btn-history-import').addEventListener('click', () => el('history-file').click());
            el('history-file').addEventListener('change', async e => {
                const file = e.target.files[0];
                if (!file) return;
                let r = null;
                try { r = await importHistory(await file.text()); } catch (err) { /* unreadable file */ }
                e.target.value = '';   // so the same file can be chosen again
                if (!r) { say('That is not a history file exported from this page.'); return; }
                say(`Added ${r.added} draw${r.added === 1 ? '' : 's'}.` + (r.known ? ` ${r.known} already here.` : '') + (r.bad ? ` ${r.bad} could not be read.` : ''));
            });

            // Until its list is posted, an announced draw takes its details, and so its name, from the Generate tab
            ['gen-community', 'gen-tournament', 'gen-round', 'gen-author'].forEach(id => el(id).addEventListener('input', () => {
                if (locked()) return;
                const ts = el('gen-timestamp').value.trim(), draws = loadHistory();
                // The one that is open, or else one for this time without a name. Another tournament at the same time keeps its own.
                const all = draws.filter(x => isAnnounced(x) && (!ts || x.ts === ts)), d = all.find(x => x.id === openDrawId) || (ts && all.find(x => unnamed(x.event)));
                // A posted format has the names in it, so other names are for another tournament
                if (!d || (hasFormat(d) && !d.from && !unnamed(d.event) && !sameNames(d.event, eventFrom('gen')))) return;
                openDrawId = d.id;
                storeHistory(draws.map(x => x === d ? { ...d, event: eventFrom('gen'), author: el('gen-author').value } : x));
            }));

            // The author's name can still change after the draw is locked
            el('gen-author').addEventListener('input', () => {
                if (!openDrawId || !locked()) return;
                const draws = loadHistory();
                if (draws.some(d => d.id === openDrawId)) storeHistory(draws.map(d => d.id === openDrawId ? { ...d, author: el('gen-author').value } : d));
            });
            renderHistory();
        }
