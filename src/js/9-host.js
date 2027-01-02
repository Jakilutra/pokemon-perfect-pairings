
        // ============================================================
        // FOR THE HOST: what comes next, what is saved, the draws that are still open, and starting a new one
        // ============================================================
        // What is typed before a post is copied is kept as a draft, in this browser only. One without an announcement has a number of its own;
        // for an announced draw the draft has its players and settings, and the id of its entry in History.
        const DRAFTS_KEY = 'pp-drafts', MAX_DRAFTS = 20, DRAFT_ID = /^(?:draft-[0-9a-f]{16}|announced-\d+(?:-\d+)?)$/;
        const DRAFT_NAMES = ['gen-community', 'gen-tournament', 'gen-round', 'gen-author'], DRAFT_LISTS = ['gen-seeded', 'gen-players'];
        // The format comes first: some of the others only have their options after it
        const DRAFT_OPTIONS = ['opt-format', 'opt-team-size', 'opt-pad', 'opt-reset', 'opt-left', 'opt-tiers', 'opt-tier-draw', 'opt-playoff', 'opt-at', 'opt-tags', 'opt-bye-cap', 'opt-fcfs', 'opt-groups', 'opt-group-max', 'opt-rounds', 'opt-three'];
        let draftId = null, draftTouched = false, lastSaved = 0, draftMemory = [];
        let postponed = null;        // the announced draw that is getting another time
        let optionDefaults = {};     // the draw settings as the page comes, before it puts back what was chosen last
        let hostActions = {};        // set on load: copying each post, drawing, and the time that was picked
        let hostDraws = {};          // set on load: starting and opening draws
        let settingsOpen = false;    // whether the settings on the Generate tab are shown although they were announced

        const controlValue = id => { const e = document.getElementById(id); return e.type === 'checkbox' ? e.checked : e.value; };
        const readOptions = () => Object.fromEntries(DRAFT_OPTIONS.map(id => [id, controlValue(id)]));
        function putOptions(values) {
            forgetTeamSize('opt');
            for (const id of DRAFT_OPTIONS) {
                const e = document.getElementById(id), v = values?.[id];
                if (e.type === 'checkbox') { if (typeof v === 'boolean') e.checked = v; }
                else if (typeof v === 'string' && (e.tagName !== 'SELECT' || [...e.options].some(o => o.value === v))) e.value = v.slice(0, 2000);
            }
            setThree(document.getElementById('opt-three').checked);
        }

        function loadDrafts() {
            let list = draftMemory;
            try { list = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]'); } catch (e) { /* storage blocked, or not readable */ }
            return (Array.isArray(list) ? list : []).filter(d => d && DRAFT_ID.test(d.id) && Number.isSafeInteger(d.at) && d.form && typeof d.form === 'object' && DRAFT_LISTS.every(k => typeof d.form[k] === 'string')).slice(0, MAX_DRAFTS);
        }
        // Gives whether they were stored
        function storeDrafts(list) {
            const draws = loadHistory();
            draftMemory = list.filter(d => d.id.startsWith('draft-') || draws.some(x => x.id === d.id)).slice(0, MAX_DRAFTS);
            try { localStorage.setItem(DRAFTS_KEY, JSON.stringify(draftMemory)); return true; } catch (e) { return false; }
        }

        // Saves what is on the form, if it is not saved as a draw already. False if it could not be, and would be lost.
        function saveDraft() {
            if (generateLocked()) return true;
            const value = id => document.getElementById(id).value, names = DRAFT_LISTS.some(id => value(id).trim());
            // The players of a next stage come from the results of the one before, and go into the announcement when that is copied
            if (stageFrom) {
                const kept = loadHistory().find(d => d.id === openDrawId)?.waiting;
                if (!kept) { renderSaved(true, true); return !names; }
                return DRAFT_LISTS.every((k, i) => parsePlayers(value(k)).join('\n') === parsePlayers([kept.seeded, kept.players][i]).join('\n'));
            }
            const open = loadHistory().find(d => d.id === openDrawId && isAnnounced(d)), time = hostActions.pickedTime?.() || '';
            const worth = names || draftTouched || !open && (value('gen-tournament').trim() || value('gen-round').trim() || time);
            const id = open ? open.id : draftId || `draft-${randomId()}`, others = loadDrafts().filter(d => d.id !== id);
            if (!worth) { if (others.length !== loadDrafts().length) storeDrafts(others); return true; }
            const form = { ...Object.fromEntries(DRAFT_LISTS.map(k => [k, value(k)])), options: readOptions(), on: formOn(), format: { ...readForm(), other: document.getElementById('ann-other').value.split('\n') }, dropped: !!droppedFormat };
            if (!open) Object.assign(form, { ...(openSeries ? { series: openSeries } : {}), names: Object.fromEntries(DRAFT_NAMES.map(k => [k, value(k)])), ts: value('gen-timestamp').trim(), time, redrawOf });
            const now = JSON.stringify(form), before = loadDrafts().find(d => d.id === id);
            if (before && JSON.stringify(before.form) === now) return true;
            const stored = storeDrafts([{ id, at: Date.now(), form }, ...others]);
            if (!open) draftId = id;
            if (stored) lastSaved = Date.now();
            renderSaved(stored);
            return stored;
        }
        // Once it is announced, or its list is copied, a draft is a draw in History
        function draftBecame() {
            const gone = draftId;
            draftId = null; draftTouched = false;
            const drafts = loadDrafts();
            if (drafts.length) storeDrafts(drafts.filter(d => d.id !== gone));   // also without the one of an announcement that became a draw
            saveDraft();
        }

        // A tournament that is announced again with another time is the same draw, so it does not get a second entry
        function moveAnnouncement(ts, format) {
            const draws = loadHistory(), event = eventFrom('gen'), id = postponed || openDrawId, old = !generateLocked() && draws.find(d => d.id === id && isAnnounced(d));
            if (!old || old.ts === String(ts) || ts * 1000 <= Date.now() || !(postponed || !unnamed(event) && sameEvent(old.event, event))) return false;
            const others = draws.filter(d => d !== old), next = cleanDraw({ ...old, id: newAnnouncedId(others, String(ts)), ts: String(ts), updated: Date.now(), event, author: document.getElementById('gen-author').value, rules: format?.text || (old.waiting ? old.rules : ''), rulesHash: format?.hash || (old.waiting ? old.rulesHash : '') });
            const drafts = loadDrafts().map(d => d.id === old.id ? { ...d, id: next.id } : d);
            openDrawId = next.id; postponed = droppedFormat = null;
            storeHistory([next, ...others]); storeDrafts(drafts);
            return true;
        }

        // The Generate tab is for the announced draw that is open, so it starts with its time
        function useAnnouncedTime() {
            const entry = openDrawId && !postponed && !generateLocked() && !document.getElementById('gen-timestamp').value.trim() && loadHistory().find(d => d.id === openDrawId && isAnnounced(d));
            if (entry) setGenTimestamp(entry.ts);
        }

        const clockText = ms => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        let savedOk = true;
        // later: the players of a next stage, which are kept once its draw is announced
        function renderSaved(stored = savedOk, later = !!stageFrom && !openDrawId) {
            savedOk = stored;
            const note = document.getElementById('saved-note'), open = !!openDrawId || !!draftId, bad = !stored || !historyStored;
            const text = bad && (open || draftTouched) ? 'Not saved: this browser does not let the page save anything' : later ? 'Not saved yet. Copying the announcement saves it.' : open ? `Saved on this device${lastSaved ? ` at ${clockText(lastSaved)}` : ''}` : '';
            if (note.textContent !== text) note.textContent = text;
            note.dataset.state = bad ? 'bad' : later ? 'later' : 'saved';
        }

        // "22:00 UTC", with the day if it is not today
        function timeText(ts) {
            const at = new Date(ts * 1000), day = d => d.toISOString().slice(0, 10), time = at.toISOString().slice(11, 16) + ' UTC';
            return day(at) === day(new Date()) ? time : `${at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}, ${time}`;
        }

        // ---------- the next step ----------
        // What there is to do for a draw. x: what is known of it, from the page if it is open, or from History.
        // tone: 'do' is for something to do, 'stop' if it is urgent or too late, 'wait' if there is nothing to do now
        const SOON_SECONDS = 900;
        function stepOf(x) {
            const left = x.ts ? x.ts - Date.now() / 1000 : 0, at = x.ts ? timeText(x.ts) : '', posts = x.order ? 'order' : 'pairings';
            if (!x.committed && !x.drawn) {
                if (!x.ts || !x.announced && left > 0) return { key: 'announce', tone: 'do', head: x.postponed ? 'Announce the new draw time' : 'Announce the draw', short: 'announce it', note: 'Fill in the time and the format, then copy the post at the end.' };
                if (left <= 0 && !x.announced) return { key: 'test', tone: 'do', head: x.players > 1 ? 'Make a test draw' : 'Add the players for a test draw', short: 'make a test draw', note: 'Only for trying things out, because this time was not announced.' };
                if (left <= 0) return { key: 'late', tone: 'stop', head: 'This draw time has passed', short: 'choose a new draw time', note: 'The player list was not posted in time. Choose a new time and announce it again.' };
                if (x.players < 2) return { key: 'signups', tone: left < SOON_SECONDS ? 'stop' : left < 3600 ? 'do' : 'wait', head: left < 3600 ? `Add the players before ${at}` : 'Nothing to do until signups close', short: 'add the players', note: 'Add players as they sign up. They are saved as you type.', until: true };
                return { key: 'list', tone: left < SOON_SECONDS ? 'stop' : 'do', head: left < SOON_SECONDS ? 'Post the player list now' : `Post the player list before ${at}`, short: 'post the player list', until: true,
                    note: left < SOON_SECONDS ? 'No time? Choose a later one and announce it again.' : `Check the ${plural(x.players, x.teams ? 'team' : 'player')}, then copy the post into your thread.` };
            }
            if (!x.drawn) return left > 0 ? { key: 'wait', tone: x.listed ? 'wait' : 'do', head: `Waiting for the draw at ${at}`, short: 'wait for the draw', until: true, note: x.listed ? `You copied the player list${x.listedAt ? ` at ${clockText(x.listedAt)}` : ''}. Make sure it is in your thread.` : 'The player list has not been copied yet. Post it before the draw.' }
                : { key: 'draw', tone: 'do', head: `Make the ${posts}`, short: `make the ${posts}`, note: 'The random number is out.' };
            const unlisted = x.listed ? '' : ' No player list was posted before this draw, so nobody can check it.', over = x.complete || x.total > 0 && x.played >= x.total;
            if (!x.posted && !x.played && !over) return { key: 'post', tone: 'do', head: `Post the ${posts}`, short: `post the ${posts}`, note: `Copy the post into your thread.${unlisted}` };
            if (x.order) return { key: 'done', tone: 'wait', head: 'The order is drawn', short: 'finished', note: '' };
            if (!over) return { key: 'play', tone: 'wait', head: x.total ? `${x.played} of ${plural(x.total, 'match', 'matches')} played` : 'Being played', short: 'enter the results', note: 'Click a match to enter its result.' };
            if (x.hasNext) return { key: 'done', tone: 'wait', head: 'This stage is played', short: 'finished', note: 'The next one is under My draws.' };
            if (x.complete && x.winner && !x.goOn) return { key: 'done', tone: x.postedAll ? 'wait' : 'do', head: `${x.winner} won`, short: x.postedAll ? 'finished' : 'post the final results', note: x.postedAll ? '' : 'Copy the final results into your thread.' };
            return { key: 'next', tone: x.postedAll ? 'wait' : 'do', head: 'All matches are played', short: 'post the results, or set up what comes next', note: x.postedAll ? 'If another round or stage follows, set it up below.' : 'Post the results, or set up the next round or stage.' };
        }
        // How far a draw has been played, kept with it so that the list of open draws can say so
        const standingOf = s => s ? { p: s.played, n: s.total, w: String(s.champion || s.winner || '').slice(0, 200), c: !!s.complete, g: !!s.goOn } : null;
        const cleanStanding = s => s && Number.isSafeInteger(s.p) && Number.isSafeInteger(s.n) && s.p >= 0 && s.n >= s.p ? { p: s.p, n: s.n, w: typeof s.w === 'string' ? s.w.slice(0, 200) : '', c: s.c === true, g: s.g === true } : null;
        // What is only kept for the host's own screen. It does not make a draw different from the one on the public list.
        const keptSteps = d => { const t = v => Number.isSafeInteger(v) && v > 0 && v < 8e15, s = cleanStanding(d.standing); return { ...(t(d.listedAt) ? { listedAt: d.listedAt } : {}), ...(t(d.postedAt) ? { postedAt: d.postedAt } : {}), ...(s ? { standing: s } : {}) }; };
        const countIn = (...lists) => lists.reduce((n, text) => n + parsePlayers(text).length, 0);
        const factsOf = (d, draws, s = d.standing) => ({ ts: Number(d.ts), announced: true, committed: !isAnnounced(d), listed: d.listed, listedAt: d.listedAt, players: countIn(d.seeded, d.players), teams: hasTeams(d), drawn: !!d.seed, order: isOrder(d), posted: !!d.postedAt, postedAll: !!d.postedAt && d.postedAt > d.updated,
            played: s?.p ?? Object.keys(d.results).length, total: s?.n ?? 0, complete: !!s?.c, goOn: !!s?.g, winner: s?.w || '', hasNext: draws.some(x => x.from === d.id) });

        // The pairings or the results were copied. Gives back what it was given, so that it can stand after a copy.
        function markPosted(copied = true) {
            if (copied && lastDraw && openDrawId === lastDraw.policyHash) storeHistory(loadHistory().map(d => d.id === openDrawId ? { ...d, postedAt: Date.now() } : d));
            return copied;
        }

        // The pages that have nothing to do with a draw of one's own: their title, and what they are for
        const PAGE_NOTES = {
            verify: ['Check a draw', 'Paste the host\'s posts. The page makes the draw again and compares.'],
            challenge: ['Challenges', 'The players challenge whoever they like, and you write down who won.'],
            names: ['Name converter', 'Turns a Discord post into a forum post, or back, with everyone\'s other name.'],
            how: ['How the provably fair pairings work', 'The host commits to the player list and the rules first, the random number comes from a public source nobody controls, and anyone can run the draw again to check it.']
        };
        function pageNote(tab) {
            const c = tab === 'challenge' && openChallengeEntry();
            return c ? { title: drawTitle(c), text: challengeState(c).about } : { title: PAGE_NOTES[tab][0], text: PAGE_NOTES[tab][1] };
        }

        // The step of what is open now
        function currentStep() {
            const { ts, entry, done } = drawProgress(), draws = loadHistory(), el = id => document.getElementById(id);
            const away = postponed && entry?.id === postponed, state = lastDraw ? playState() : null, base = entry && !isAnnounced(entry) ? factsOf(entry, draws, standingOf(state) || entry.standing) : {};
            const players = countIn(el('gen-seeded').value, el('gen-players').value);
            const facts = { entry, players, announced: done[0], listed: done[1], teams: hasTeams({ format: el('opt-format').value }), order: lastDraw ? isOrder(lastDraw) : isOrder({ format: el('opt-format').value }) };
            return { ...facts, ...stepOf({ ...base, postponed: away, ts: away ? 0 : Number(ts), announced: done[0], committed: !!entry && !isAnnounced(entry), listed: done[1], drawn: !!lastDraw, order: lastDraw ? isOrder(lastDraw) : isOrder({ format: el('opt-format').value }), teams: hasTeams({ format: el('opt-format').value }), players,
                ...(state ? { played: state.played, total: state.total, complete: !!state.complete, goOn: !!state.goOn, winner: String(state.champion || state.winner || '') } : {}) }) };
        }

        // The buttons for it: [main, other], each {text, run}. Anything that publishes says so.
        function stepButtons(step) {
            const host = !!listServer?.host, pub = step.entry?.pub, changed = host && !!step.entry && (!pub || pub.mark !== pubMark(step.entry)), tab = stepTab(step), here = activeTab === tab;
            const publish = text => ({ text, publishes: true, run: () => publishDraw() }), see = (text, tab, id) => ({ text, run: () => goToPost(tab, id) }), go = text => ({ text, run: () => switchTab(tab) });
            switch (step.key) {
                case 'announce': return here ? [] : [{ text: 'Go to Announce', run: () => { const ts = Number(document.getElementById('gen-timestamp').value); if (ts * 1000 > Date.now()) hostActions.setPicker(ts); switchTab(tab); } }];
                case 'late': return [{ text: 'Choose a new time', run: postpone }, ...(step.players > 1 ? [{ text: 'Draw as a test', run: hostActions.draw }] : [])];
                case 'test': return step.players > 1 ? [{ text: 'Draw', run: hostActions.draw }] : here ? [] : [go('Add players')];
                case 'signups': return here ? [] : [go('Add players')];
                case 'list': return here ? [see('Go to the post', 'generate', 'list-preview')] : [go('Check the players')];
                case 'wait': return [...(step.entry?.listed && pub && changed ? [publish('Publish the player list')] : []), see('See the player list post', 'generate', 'list-preview')];
                case 'draw': return [{ text: 'Draw', run: hostActions.draw }];
                case 'post': return [see('Go to the post', 'draw', 'res-preview')];
                case 'play': return [...(pub && changed ? [publish('Publish the results')] : []), ...(here ? [] : [go('Enter results')])];
                case 'next': return [...(step.tone !== 'do' && pub && changed ? [publish('Publish the results')] : []), ...(step.tone === 'do' ? [see('Go to the post', 'play', 'play-preview')] : here ? [] : [go('Go to Results')])];
                case 'done': return step.tone === 'do' ? [see('Go to the post', 'play', 'play-preview')] : pub && changed ? [publish('Publish the results')] : [];
                default: return [];
            }
        }
        // The box speaks about the step that is being looked at. Away from the one that needs the host, it says what happened here or what has to come first, and leads there.
        function stepBox(step) {
            const now = stepTab(step), here = STEP_TABS.indexOf(activeTab), at = STEP_TABS.indexOf(now), { entry, players } = step, n = `${at + 1}. ${STEP_NAMES[now]}`;
            if (here === at || step.tone === 'stop') return { ...step, buttons: stepButtons(step) };
            const go = { tone: 'wait', buttons: step.key === 'done' ? [] : [{ text: `Go to ${n}`, run: () => switchTab(now) }] }, ts = Number(drawProgress().ts);
            if (here > at) return { ...go, head: activeTab === 'generate' ? 'Announce the draw first' : activeTab === 'draw' ? 'Nothing to draw yet' : step.key === 'post' ? 'Post the pairings first' : 'No matches yet', note: activeTab === 'generate' ? 'You can add players already. They are saved as you type.' : '' };
            if (activeTab === 'timestamp') return { ...go, head: step.announced ? `Announced for ${timeText(ts)}` : 'Not announced', note: step.announced ? '' : 'Nobody can check a draw that was not announced.' };
            if (activeTab === 'generate') return { ...go, head: plural(players, step.teams ? 'team' : 'player'), note: step.listed ? `You copied the list${entry?.listedAt ? ` at ${clockText(entry.listedAt)}` : ''}. It can no longer change.` : 'No player list was posted.' };
            return { ...go, head: step.order ? 'The order is drawn' : 'The pairings are drawn', note: '' };
        }
        // The step where something is done. A test draw starts with its players.
        const stepTab = step => ({ announce: 'timestamp', late: 'timestamp', signups: 'generate', list: 'generate', test: step.players > 1 ? 'draw' : 'generate', wait: 'draw', draw: 'draw', post: 'draw' })[step.key] || (step.order ? 'draw' : 'play');

        // The button that copies a post is under that post, where it can be read first. The box at the top only leads there.
        function goToPost(tab, id) {
            if (activeTab !== tab) switchTab(tab);
            const post = document.getElementById(openSeries && id !== 'list-preview' ? 'series-preview' : id);
            post.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); post.focus({ preventScroll: true });
        }
        // Under every post: what copies it, for a connected host also with publishing
        const COPY_BUTTONS = { announcement: ['announce', () => formOn() ? 'Copy format announcement' : 'Copy announcement'], listpost: ['list', () => 'Copy player list post'], results: ['pairings', () => 'Copy pairings post'], play: ['results', () => 'Copy results post'] };
        function renderCopyButtons() {
            for (const [id, [, name]] of Object.entries(COPY_BUTTONS)) {
                const only = document.getElementById(`btn-copy-${id}`), both = document.getElementById(`btn-publish-${id}`), host = !!listServer?.host && !(id === 'announcement' && generateLocked());   // that would be for another draw than the open one
                both.classList.toggle('hidden', !host); both.disabled = publishBusy; both.textContent = publishBusy ? 'Publishing…' : 'Copy post and publish';
                only.classList.toggle('only-copy', host); only.querySelector('span').textContent = host ? 'Only copy' : name();
            }
        }

        async function publishAfterCopy() {
            const d = publishEntry();
            if (d?.pub && publishNote?.id !== d.id && d.pub.mark === pubMark(d)) { showToast(copiedMessage(lastCopied, 'Copied. The public list is up to date already.'), 'success'); return; }
            const done = await publishDraw(true);
            if (done) showToast(copiedMessage(lastCopied, 'Copied and published. Now paste it into your thread.'), 'success'); else showToast(`Copied, but not published. ${publishNote?.text || ''}`.trim(), 'error');
        }

        // Another time for a draw whose time passed before its list was posted
        function postpone() {
            const { entry } = drawProgress();
            document.getElementById('gen-timestamp').value = '';
            postponed = entry && isAnnounced(entry) ? entry.id : null;
            hostActions.setPicker(); updateTimestampPreview(); updateFingerprint();
            switchTab('timestamp');
        }

        // ---------- the screens: the start, a new draw, and the draw itself ----------
        const mainView = () => document.querySelector('main').dataset.view;
        // moved: whether somebody went there, and did not just open the page
        function showView(view, moved = true) {
            document.querySelector('main').dataset.view = view;
            if (view === 'start') renderStart();
            if (view === 'new') renderNewDraw();
            renderStep();
            if (view === 'work') return;
            document.querySelector('main').style.minHeight = '';
            window.scrollTo?.(0, 0);
            if (moved) document.getElementById(view === 'start' ? 'start-title' : 'new-title').focus({ preventScroll: true });
        }

        // Draws that still need something, the most pressing first, and how many are done. Old ones that were never finished count as done.
        const RECENT = 14 * 86400e3, DONE_FOR = 2 * 86400e3;
        const aboutDraw = d => { const tier = isAnnounced(d) ? d.rules.match(/^Tier: (.+) \(every round\)$/m)?.[1] : hasTiers(d) && oneTier(d) ? cleanTiers(d.tiers)[0] : ''; return capital([formatWords(d), tier].filter(Boolean).join(', ')); };
        function openDraws() {
            const draws = loadHistory(), now = Date.now(), items = [], finished = [];
            for (const d of draws) {
                if (isOpenChallenge(d)) {
                    const s = challengeState(d), over = s.champion && (s.over || d.type !== 'gym');
                    if (over || now - d.updated > 4 * RECENT) finished.push(d); else items.push({ id: d.id, title: drawTitle(d), about: CHALLENGES[d.type], step: { key: 'challenge', tone: 'wait', short: 'write down matches' }, line: s.about, at: d.updated, button: 'Open' });
                    continue;
                }
                const typed = isAnnounced(d) && loadDrafts().find(x => x.id === d.id)?.form, x = factsOf(d, draws), step = stepOf(typed ? { ...x, players: countIn(typed['gen-seeded'], typed['gen-players']) } : x), old = now - Math.max(d.updated, Number(d.ts) * 1000) > RECENT;
                if (step.key === 'done' && (step.tone === 'wait' || now - d.updated > DONE_FOR) || step.key === 'next' && step.tone === 'wait' && now - d.updated > DONE_FOR || old && (step.key !== 'play' || !d.standing || now - d.updated > 4 * RECENT)) { finished.push(d); continue; }
                items.push({ id: d.id, title: drawTitle(d), about: aboutDraw(d), step, ts: x.ts, at: d.updated, line: step.key === 'play' ? step.head : '', button: step.key === 'play' ? 'Enter results' : 'Continue' });
            }
            for (const d of loadDrafts().filter(d => d.id.startsWith('draft-'))) items.push({ id: d.id, draft: true, title: cleanLabel(d.form.names?.['gen-tournament'] || '') || 'Draft without a name', about: capital(FIRST[d.form.on ? d.form.format?.format : d.form.options?.['opt-format']] || ''), step: { key: 'announce', tone: 'wait', short: 'announce it' },
                line: `You last typed in it ${timeAgo(d.at)}. Nobody else can see it.`, at: d.at, button: 'Continue' });
            // Whatever has a time limit, then what can be done now, then the newest
            const rank = i => i.step.until ? i.ts : i.step.tone === 'do' ? 1e10 : i.step.tone === 'stop' ? 2e10 : 3e10;
            return { items: items.sort((a, b) => rank(a) - rank(b) || b.at - a.at), finished };
        }
        function timeAgo(ms) {
            const day = d => new Date(d).toDateString(), at = clockText(ms);
            return day(ms) === day(Date.now()) ? `today at ${at}` : day(ms) === day(Date.now() - 86400e3) ? `yesterday at ${at}` : `on ${new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
        }

        function renderStart() {
            const get = id => document.getElementById(id), { items, finished } = openDraws(), [first, ...rest] = items;
            const button = (text, cls, run, label) => { const b = element('button', cls, text); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', run); return b; };
            const due = i => i.step.until ? `${formatDuration(i.ts - Date.now() / 1000)} left, the draw is at ${timeText(i.ts)}` : '', next = i => `Next: ${i.step.short}`;
            const remove = i => { const b = button('Delete', 'start-small quiet', () => { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to delete'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Delete'; }, 5000); return; } storeDrafts(loadDrafts().filter(d => d.id !== i.id)); if (draftId === i.id) hostDraws.clear(); renderStart(); get('start-title').focus(); }, `Delete the draft ${i.title}`); return b; };
            const fresh = !first && !finished.length;
            get('start-title').textContent = first ? 'Carry on where you left off' : fresh ? 'What would you like to do?' : 'Your draws';
            get('btn-start-new').classList.toggle('hidden', fresh); get('start-tools').classList.toggle('hidden', !fresh);
            get('start-first').classList.toggle('hidden', !first);
            if (first) get('start-first').replaceChildren(element('div', 'start-text', element('h3', 'start-name', first.title), element('p', '', first.about), element('p', 'start-next', first.line && first.step.key !== 'play' ? first.line : first.step.key === 'play' ? first.line : next(first)),
                ...(due(first) ? [element('p', `start-due${first.ts - Date.now() / 1000 < 3600 ? ' soon' : ''}`, due(first))] : [])), element('div', 'start-buttons', button(first.button, 'start-main', () => openFromStart(first), `${first.button}: ${first.title}`), ...(first.draft ? [remove(first)] : [])));
            get('start-rest').classList.toggle('hidden', !rest.length);
            get('start-list').replaceChildren(...rest.map(i => element('li', 'start-row', element('div', 'start-text', element('p', 'font-bold', i.title), element('p', '', [i.line || next(i), due(i)].filter(Boolean).join('. '))), element('div', 'start-buttons', button(i.button, 'start-small', () => openFromStart(i), `${i.button}: ${i.title}`), ...(i.draft ? [remove(i)] : [])))));
            get('start-finished').classList.toggle('hidden', !finished.length);
            get('start-finished-names').textContent = `${finished.slice(0, 2).map(drawTitle).join(', ')}${finished.length > 2 ? ` and ${finished.length - 2} more` : ''}.`;
            get('start-none').classList.toggle('hidden', !!first || fresh);
            get('start-list-server').classList.toggle('hidden', !listServer);
            get('btn-start-get').textContent = listServer?.host ? 'Get my published draws' : 'Connect your forum account';
        }
        async function openFromStart(i) {
            if (i.draft) { hostDraws.openDraft(i.id); return; }
            // Still open: everything is as it was left
            if (i.id === openDrawId || i.id === challengeId && isOpenChallenge(loadHistory().find(d => d.id === i.id))) { switchTab(i.id === challengeId ? 'challenge' : stepTab(currentStep())); return; }
            await hostDraws.open(i.id);
        }

        // ---------- a new draw ----------
        // The first stage has the format of the whole tournament
        const firstStage = (d, draws) => { for (let n = 0, up; n < 20 && (up = draws.find(x => x.id === d.from)) && !isOpenChallenge(up); n++) d = up; return d; };
        function pastDraws() {
            const draws = loadHistory(), seen = new Set();
            return draws.filter(d => !isOpenChallenge(d)).map(d => firstStage(d, draws)).filter(d => !seen.has(d.id) && seen.add(d.id)).sort((a, b) => b.updated - a.updated).slice(0, 50);
        }
        // The page as it comes, for the form of a format
        const blankFormat = () => ({ format: 'bracket', next: '', left: 0, three: false, reset: true, pad: optionDefaults['opt-pad'], byeCap: optionDefaults['opt-bye-cap'], fcfs: Number(optionDefaults['opt-fcfs']), groups: 0, groupMax: Number(optionDefaults['opt-group-max']), rounds: 0, until: 0, teamSize: MIN_TEAM, bestOf: 3, playAll: 0, lengths: {},
            through: 2, extra: 0, mode: 'part', apart: true, nextBestOf: 3, labels: [], swaps: '', third: false, playoff: false, solo: false, defence: false, reigning: '', titleSets: 0, tiers: '', tierDraw: false, ranking: usualRanking(false), diagonal: usualDiagonal(), other: [] });
        // The format of a draw as the form has it: the announced one, or else what its settings say. Never the title match, which is for one tournament only.
        function formatToCopy(d) {
            const f = d.rulesHash ? readFormat(d.rules) : null, none = { defence: false, reigning: '', titleSets: 0 };
            if (f) return { ...f, ...none };
            return { ...blankFormat(), ...Object.fromEntries(['format', 'reset', 'left', 'pad', 'byeCap', 'fcfs', 'groupMax', 'bestOf', 'playAll', 'lengths', 'third', 'playoff', 'solo', 'labels', 'swaps', 'tiers', 'tierDraw'].map(k => [k, d[k]])), three: d.three ? 'maybe' : false, groups: isRR(d) ? d.groups : 0, ...(d.swiss ? { rounds: d.swiss.rounds, until: d.swiss.until || 0 } : {}),
                teamSize: hasTeams(d) ? teamSizeOf([...parsePlayers(d.seeded), ...parsePlayers(d.players)]) || MIN_TEAM : MIN_TEAM, ranking: d.ranking || usualRanking(isSwiss(d)), diagonal: d.diagonal ?? usualDiagonal(), ...none };
        }
        function renderNewDraw() {
            const get = id => document.getElementById(id), past = pastDraws(), select = get('new-past'), was = select.value;
            select.replaceChildren(...past.map(d => new Option(`${drawTitle(d)}, ${new Date(Number(d.ts) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`, d.id)));
            if (past.some(d => d.id === was)) select.value = was;
            get('new-past-choice').classList.toggle('hidden', !past.length);
            const series = get('new-from-series').checked && Object.keys(SERIES)[0];
            get('new-series').classList.toggle('hidden', !series);
            const number = Number(get('new-number').value); get('new-number-note').textContent = number > 1 ? `The one before it was #${number - 1}.` : number === 1 ? 'This is the first one.' : '';
            const from = get('new-from-past').checked ? past.find(d => d.id === select.value) : null;
            get('new-past').classList.toggle('hidden', !from); get('new-copied').classList.toggle('hidden', !from); get('new-blank').classList.toggle('hidden', !!from || !!series);
            if (!from) return;
            const f = formatToCopy(from), rules = formatRules(f).map(([k, v]) => `${k}: ${v}`);
            get('new-copied-title').textContent = `Copied from ${drawTitle(from)}`;
            get('new-copied-list').replaceChildren(...[...(from.event.community ? [`Community: ${from.event.community}`] : []), ...rules, ...(f.other.length ? [`Your ${f.other.length === 1 ? 'other rule' : `${f.other.length} other rules`}`] : [])].map(text => element('li', '', text)));
        }
        function askNewDraw() {
            saveDraft();
            const past = pastDraws(), series = Object.keys(SERIES)[0];
            // What was hosted last is what is likely to come next
            document.getElementById(past[0]?.series ? 'new-from-series' : past.length ? 'new-from-past' : 'new-from-blank').checked = true;
            document.getElementById('new-past').selectedIndex = 0; document.getElementById('new-number').value = String(nextSeries(series).number);
            showView('new');
        }

        function setupHost() {
            const get = id => document.getElementById(id);
            let typing = null;
            const typed = e => {
                if (!e.target.closest('#panel-timestamp, #panel-generate') || generateLocked()) return;
                if (!['gen-community', 'gen-author', 'ann-community'].includes(e.target.id)) draftTouched = true;
                clearTimeout(typing); typing = setTimeout(() => { saveDraft(); renderProgress(); }, 400);
            };
            document.querySelector('main').addEventListener('input', typed); document.querySelector('main').addEventListener('change', typed);
            window.addEventListener('pagehide', () => { saveDraft(); });
            document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && typing) saveDraft(); });
            get('btn-all-draws').addEventListener('click', () => { saveDraft(); sayPage(''); showView('start'); });
            for (const tab of PAGES) get(`tab-${tab}`).addEventListener('click', () => sayPage(tab));
            window.addEventListener('hashchange', () => { const page = pageIn(location.hash); if (page) switchTab(page); });
            get('btn-start-new').addEventListener('click', askNewDraw);
            get('btn-start-history').addEventListener('click', () => get('btn-history').click());
            document.querySelectorAll('[data-start-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.startTab)));
            get('btn-start-get').addEventListener('click', async () => {
                if (!listServer.host) { connectHost(); return; }
                const say = text => { get('start-status').textContent = text; };
                say('Getting your draws…');
                try { const r = await getPublished(); say(r.error || publishedText(r)); } catch (e) { say('The public list could not be reached. Try again.'); }
                renderStart();
            });
            get('new-number').addEventListener('input', renderNewDraw);
            ['new-from-past', 'new-from-blank', 'new-from-series', 'new-past'].forEach(id => get(id).addEventListener('change', renderNewDraw));
            get('btn-start-host').addEventListener('click', askNewDraw);
            get('btn-back-draw').addEventListener('click', () => switchTab(lastStepTab));
            get('btn-new-start').addEventListener('click', () => get('new-from-series').checked ? hostDraws.fresh(null, nextSeries(Object.keys(SERIES)[0], Number(get('new-number').value) || 0)) : hostDraws.fresh(get('new-from-past').checked ? pastDraws().find(d => d.id === get('new-past').value) || null : null));
            for (const [id, [action]] of Object.entries(COPY_BUTTONS)) get(`btn-publish-${id}`).addEventListener('click', async () => { if (await hostActions[action]()) await publishAfterCopy(); });
            const run = i => async () => { const b = stepBox(currentStep()).buttons[i]; if (b) await b.run(); };
            get('btn-next').addEventListener('click', run(0)); get('btn-next-other').addEventListener('click', run(1));
            window.addEventListener('storage', e => { if ([HISTORY_KEY, DRAFTS_KEY].includes(e.key) && mainView() === 'start') renderStart(); });
            // The times on the start screen, unless something on it is being used
            setInterval(() => { if (mainView() === 'start' && !get('start').contains(document.activeElement?.closest?.('button'))) renderStart(); }, 30000);
        }
        // The address says which page it is, for a reload and for links from the public list
        const PAGE_HASHES = { verify: '#check', challenge: '#challenges', names: '#names', how: '#how' }, pageIn = hash => Object.keys(PAGE_HASHES).find(k => PAGE_HASHES[k] === hash);
        function sayPage(tab) { const hash = PAGE_HASHES[tab] || ''; if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash); }
        // What the page opens with: the top of the start screen, and not the place on the draw where the page was left
        function startPage() { if (/^#[vt]=/.test(location.hash)) return; const page = pageIn(location.hash); if (page) { switchTab(page); return; } try { history.scrollRestoration = 'manual'; } catch (e) { /* it then starts where it was */ } showView('start', false); }
