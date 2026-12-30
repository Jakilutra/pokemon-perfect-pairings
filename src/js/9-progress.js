
        // ============================================================
        // PROGRESS OF THE DRAW ON THE GENERATE TAB, above the tabs
        // ============================================================
        const STEPS = [['Announced', 'timestamp'], ['List posted', 'generate'], ['Drawn', 'generate'], ['Verified', 'verify'], ['Played', 'play']];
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
            return { ts, title: entry ? drawTitle(entry) : '', done: [
                !!ts && (committed ? entry.announced : !!findAnnouncement(draws, ts, eventFrom('gen'))),
                !!committed && entry.listed, !!lastDraw, !!lastDraw && !!committed && entry.verified,
                !!lastDraw && !!playState()?.complete] };
        }

        function renderProgress() {
            const box = document.getElementById('progress'), { ts, title, done } = drawProgress(), last = done.lastIndexOf(true);
            // Someone who only came to check a draw or convert names has no draw of their own to follow
            box.classList.toggle('hidden', ['names', 'challenge'].includes(activeTab) || ['verify', 'play'].includes(activeTab) && last < 0);
            document.getElementById('progress-title').textContent = title || (ts ? 'Your draw' : 'New draw');
            document.getElementById('progress-steps').replaceChildren(...STEPS.map(([name], i) => {
                const state = done[i] ? 'done' : i < last ? 'missed' : i === last + 1 ? 'next' : 'later';
                const li = document.createElement('li'), mark = document.createElement('span'), text = document.createElement('span'), note = document.createElement('span');
                li.className = 'step'; li.dataset.state = state;
                if (state === 'next') li.setAttribute('aria-current', 'step');
                mark.className = 'step-mark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = { done: '✓', missed: '–' }[state] || i + 1;
                note.className = 'sr-only'; note.textContent = { done: ' (done)', missed: ' (skipped)' }[state] || '';
                text.append(name, note);
                li.append(mark, text);
                return li;
            }));
            updateProgressClock();
        }

        function updateProgressClock() {
            const clock = document.getElementById('progress-clock'), note = document.getElementById('progress-note'), { ts, done } = drawProgress();
            const left = Number(ts) - Date.now() / 1000;
            clock.textContent = !ts || done[2] || left <= 0 ? '' : formatDuration(left);
            note.textContent = !ts ? 'Pick a draw time to start.' : done[2] ? `Drawn for ${new Date(Number(ts) * 1000).toUTCString()}`
                : left > 0 ? 'until the draw' : done[1] ? 'It is time to draw: click Fetch drand, then Generate Pairings.' : 'This draw time has passed.';
        }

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
        }
