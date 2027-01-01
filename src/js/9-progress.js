
        // ============================================================
        // THE DRAW THAT IS OPEN, above the tabs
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
            const { ts, title, entry } = drawProgress();
            keepStanding(entry);
            const typed = cleanLabel(document.getElementById('gen-tournament').value);
            document.getElementById('progress-title').textContent = title || typed || (ts ? 'Your draw' : 'New draw');
            renderSaved();
            document.getElementById('btn-all-draws').classList.toggle('hidden', !loadHistory().length && !loadDrafts().length);   // somebody who only checks a draw has none
            renderStep();
            renderPublish();
            if (mainView() === 'start') renderStart();
        }

        // How far the open draw has been played is kept with it, for the start screen
        function keepStanding(entry) {
            const draws = loadHistory(), now = lastDraw && entry?.id === lastDraw.policyHash && draws.some(d => d.id === entry.id) ? standingOf(playState()) : null;
            if (now && JSON.stringify(now) !== JSON.stringify(entry.standing)) storeHistory(draws.map(d => d.id === entry.id ? { ...d, standing: now } : d));
        }

        // Only what is different is written: a screen reader would say it again otherwise, and a button that has the focus keeps it
        function renderStep() {
            const get = id => document.getElementById(id), step = currentStep(), put = (id, text) => { if (get(id).textContent !== text) get(id).textContent = text; };
            get('next-step').classList.toggle('hidden', !step); get('progress-title').classList.toggle('hidden', !step);
            if (!step) return;
            const [main, other] = stepButtons(step), left = step.until ? Number(drawProgress().ts) - Date.now() / 1000 : 0;
            get('next-step').dataset.tone = step.tone; get('next-step').dataset.step = step.key;
            if (step.key === 'challenge') put('progress-title', drawTitle(step.entry));
            put('next-head', step.head); put('progress-note', step.note); put('next-after', step.after ? `After this: ${step.after}.` : '');
            put('progress-clock', left > 0 ? `${formatDuration(left)} left` : '');
            for (const [id, b] of [['btn-next', main], ['btn-next-other', other]]) {
                get(id).classList.toggle('hidden', !b);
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

        // The introduction folds away for someone who has been here before, unless they opened it themselves
        function setupIntro() {
            const card = document.getElementById('intro'), btn = document.getElementById('btn-intro');
            const fold = folded => { card.classList.toggle('folded', folded); btn.setAttribute('aria-expanded', String(!folded)); btn.firstElementChild.textContent = folded ? 'Show' : 'Hide'; };
            let choice = null, seen = false;
            try { choice = localStorage.getItem('pp-intro'); seen = localStorage.getItem('pp-seen') === '1'; localStorage.setItem('pp-seen', '1'); } catch (e) { /* storage blocked */ }
            fold(choice ? choice === 'hide' : seen);
            btn.addEventListener('click', () => {
                const folded = !card.classList.contains('folded');
                fold(folded);
                try { localStorage.setItem('pp-intro', folded ? 'hide' : 'show'); } catch (e) { /* storage blocked */ }
            });
            document.querySelectorAll('[data-open-guide]').forEach(b => b.addEventListener('click', () => fold(false)));
            document.querySelectorAll('[data-open-formats]').forEach(b => b.addEventListener('click', () => {
                fold(false);
                const guide = document.getElementById('guide-formats'); guide.open = true;
                guide.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
                guide.querySelector('summary').focus({ preventScroll: true });
            }));
        }
