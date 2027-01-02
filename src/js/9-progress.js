
        // ============================================================
        // WHERE YOU ARE: on the site, in the draw, and what comes next for it
        // ============================================================
        let activeTab = 'timestamp', lastEntry;

        // The draw time, and which steps are done. A step that was passed over (a test draw is never announced) stays marked as missing.
        function drawProgress() {
            const draws = loadHistory();
            // Deleting the open draw from History does not undo what was done with it
            const entry = draws.find(d => d.id === openDrawId) || (openDrawId && lastEntry?.id === openDrawId ? lastEntry : undefined);
            lastEntry = entry;
            const typed = document.getElementById('gen-timestamp').value.trim();
            const ts = /^\d+$/.test(typed) && !timestampRangeProblem(typed) ? typed : entry && isAnnounced(entry) ? entry.ts : '';
            const committed = entry && !isAnnounced(entry);
            return { ts, entry, title: entry ? drawTitle(entry) : '', done: [
                !!ts && (committed ? entry.announced : !!findAnnouncement(draws, ts, eventFrom('gen'))),
                !!committed && entry.listed, !!lastDraw, !!lastDraw && !!committed && entry.verified,
                !!lastDraw && !!playState()?.complete] };
        }

        // The name of the open draw, what comes next for it, and whether it is saved
        function renderProgress() {
            keepStanding(drawProgress().entry);
            renderSaved();
            renderStep();
            renderPublish(); renderCopyButtons();
            if (mainView() === 'start') renderStart();
            renderSeries();
        }

        function titleNow() {
            const { ts, title } = drawProgress();
            return title || cleanLabel(document.getElementById('gen-tournament').value) || (ts ? 'Your draw' : 'New draw');
        }

        // How far the open draw has been played is kept with it, for the start screen
        function keepStanding(entry) {
            const draws = loadHistory(), now = lastDraw && entry?.id === lastDraw.policyHash && draws.some(d => d.id === entry.id) ? standingOf(playState()) : null;
            if (now && JSON.stringify(now) !== JSON.stringify(entry.standing)) storeHistory(draws.map(d => d.id === entry.id ? { ...d, standing: now } : d));
        }

        // Only what is different is written: a screen reader would say it again otherwise, and a button that has the focus keeps it
        function renderStep() {
            const get = id => document.getElementById(id), put = (id, text) => { if (get(id).textContent !== text) get(id).textContent = text; }, show = (id, on) => get(id).classList.toggle('hidden', !on);
            const page = PAGES.includes(activeTab), view = mainView(), here = view === 'work' && page ? `tab-${activeTab}` : 'btn-all-draws';
            for (const b of get('sitenav').children) if (b.id === here) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
            for (const id of ['tabbar', 'next-step', 'saved-note']) show(id, !page);
            show('tool-note', page);
            if (page) {
                const note = pageNote(activeTab), back = openDrawId || draftId || lastDraw;
                put('progress-title', note.title);
                if (get('tool-note').firstElementChild.textContent !== note.text) get('tool-note').firstElementChild.textContent = note.text;
                show('btn-back-draw', back); if (back) put('btn-back-draw', `Back to ${titleNow()}`);
                return;
            }
            const step = currentStep(), box = stepBox(step), { done, ts } = drawProgress(), [main, other] = box.buttons, left = step.until && box.head === step.head ? Number(ts) - Date.now() / 1000 : 0, now = STEP_TABS.indexOf(stepTab(step)), steps = step.order ? 3 : 4, finished = step.key === 'done' && step.tone === 'wait';
            get('progress').dataset.tone = box.tone; get('next-step').dataset.step = step.key;
            put('progress-title', titleNow());
            put('next-head', box.head); put('progress-note', box.note);
            put('progress-clock', left > 0 ? `${formatDuration(left)} left` : '');
            // Each step: done, to do now, passed over (a test draw is never announced), or still to come
            const ticks = [done[0], done[1], !!lastDraw && now > 2 || finished, finished];
            STEP_TABS.forEach((tab, i) => {
                const b = get(`tab-${tab}`), state = finished && ticks[i] ? 'done' : i === now && !finished ? 'now' : ticks[i] ? 'done' : i < now || finished ? 'skipped' : 'later', [mark, name, text] = b.children;
                b.classList.toggle('hidden', i >= steps);
                if (b.dataset.state !== state) { b.dataset.state = state; mark.textContent = { done: '\u2713', skipped: '\u2013' }[state] || i + 1; text.textContent = { done: 'Done', now: step.tone === 'wait' ? 'Now' : 'Do this now', skipped: 'Skipped', later: '' }[state]; }
                else if (state === 'now') { const t = step.tone === 'wait' ? 'Now' : 'Do this now'; if (text.textContent !== t) text.textContent = t; }
            });
            for (const [id, ready] of [['btn-tp-use', now > 0], ['btn-to-draw', now > 1], ['btn-to-play', now > 2]]) get(id).classList.toggle('ready', ready);
            put('draw-empty', lastDraw ? '' : left > 0 && step.key === 'wait' ? `The pairings appear here after the draw at ${timeText(Number(ts))}.` : 'The pairings appear here once they are drawn.'); show('draw-empty', !lastDraw);
            for (const [id, b] of [['btn-next', main], ['btn-next-other', other]]) {
                show(id, !!b);
                if (b) put(id, publishBusy && b.publishes ? 'Publishing…' : b.text);
                get(id).disabled = publishBusy;
            }
        }
        const updateProgressClock = renderStep;

        // A green check of the draw that is open on the Generate tab
        function markVerified(policyFingerprint) {
            const draws = loadHistory();
            if (openDrawId === policyFingerprint && draws.some(d => d.id === openDrawId && !d.verified)) storeHistory(draws.map(d => d.id === openDrawId ? { ...d, verified: true } : d));
            renderProgress();
        }

        // The links to a part of "How it works": that page, with the part open and in view
        function setupGuide() {
            const open = id => {
                sayPage('how'); switchTab('how');
                const part = document.getElementById(id); part.open = true;
                part.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
                part.querySelector('summary').focus({ preventScroll: true });
            };
            for (const [link, id] of [['guide', 'hash-guide'], ['formats', 'guide-formats']]) document.querySelectorAll(`[data-open-${link}]`).forEach(b => b.addEventListener('click', () => open(id)));
        }
