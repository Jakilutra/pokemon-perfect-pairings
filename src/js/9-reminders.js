
        // ============================================================
        // REMINDERS: warnings from 24 hours before a deadline, a post for the matches still to be played, and a calendar file
        // ============================================================
        // This page cannot send anything by itself. The host copies the reminder, and the calendar of the host has the alarms.
        const WARN = 24 * 3600, nowUnix = () => Math.floor(Date.now() / 1000);
        // "in 5 hours", "40 minutes ago". Rounded down, so that nobody is told they have longer than they do
        function fromNow(at, now = nowUnix()) {
            const left = Math.abs(at - now), text = left < 60 ? 'less than a minute' : left < 3600 ? plural(Math.floor(left / 60), 'minute') : left < 2 * 86400 ? plural(Math.floor(left / 3600), 'hour') : plural(Math.floor(left / 86400), 'day');
            return at > now ? `in ${text}` : `${text} ago`;
        }
        // The matches of a round that could be played now. Those whose players are not known yet are left out.
        const openIn = (state, round) => state.matches.filter(m => m.round === round && m.known && !m.off && !m.result);
        // What the host is warned about: a deadline within 24 hours, or a battle deadline that has passed, for a round with open matches
        function dueSoon(state, now = nowUnix()) {
            return roundNames(state).flatMap(([round, name]) => {
                const open = openIn(state, round).length, at = [['contact', state.contacts[round]], ['battle', state.deadlines[round]]];
                return !open ? [] : at.filter(([kind, t]) => t && t - now <= WARN && (kind === 'battle' || t > now)).map(([kind, t]) => ({ round, name, kind, at: t, open }));
            }).sort((a, b) => a.at - b.at);
        }
        // For the list in History, where only the deadlines are known
        function nextDeadline(d, now = nowUnix()) {
            const next = [...Object.values(d.contacts || {}).map(t => [t, 'contact deadline']), ...Object.values(d.deadlines || {}).map(t => [t, 'deadline'])].filter(([t]) => t > now && t - now <= WARN).sort((a, b) => a[0] - b[0])[0];
            return next ? ` · ${next[1]} ${fromNow(next[0], now)}` : '';
        }

        function reminderDoc(state, round, at, now = nowUnix()) {
            const open = openIn(state, round), name = roundNames(state).find(([r]) => r === round)?.[1];
            if (!open.length || !name) return null;
            const contact = state.contacts[round], battle = state.deadlines[round], late = battle && battle <= now, { community, tournament, round: stage } = lastDraw.event, line = (label, value) => [{ b: `${label}:` }, ' ', value];
            const player = n => atSign(n, at && 'post') + n, versus = m => [`${positionOf(state, m) ? `${positionOf(state, m)}: ` : ''}${player(m.sides[0])} vs ${player(m.sides[1])}`];
            const blocks = [{ h: `Reminder: ${name}` }], about = [...(community ? [line('Community', community)] : []), ...(tournament ? [line('Tournament', tournament)] : []), ...(stage && !state.swiss ? [line('Round', stage)] : []),
                ...(contact && contact > now ? [line('Contact deadline', { time: contact })] : []), ...(battle ? [line('Battle deadline', { time: battle })] : [])];
            if (about.length) blocks.push({ lines: about });
            if (contact > now) blocks.push({ lines: [[`Contact your opponent before the contact deadline${battle ? ', and play before the battle deadline' : ''}.`]] });
            const title = late ? 'Overdue' : 'Still to be played', several = state.groups?.length > 1;
            // With several groups or teams, every one of them has a list of its own
            const parts = new Map();
            for (const m of open) { const key = m.duel ? `${several ? `Group ${m.key[0]}, ` : ''}${m.duel.names.join(' vs ')}` : several ? `Group ${m.key[0]}` : ''; parts.set(key, [...(parts.get(key) || []), m]); }
            blocks.push({ lines: [[{ b: title }]] });
            for (const [key, list] of parts) { if (key) blocks.push({ lines: [[key]] }); blocks.push({ list: 'ul', items: list.map(versus) }); }
            return blocks;
        }

        // The deadlines that are still to come as a calendar file (RFC 5545), each with an alarm 24 hours before.
        // SEQUENCE goes up with every download, so that a deadline that was moved replaces the one from an earlier file.
        function deadlineCalendar(state, now = nowUnix()) {
            const stamp = t => new Date(t * 1000).toISOString().replace(/[-:]|\.\d+/g, ''), safe = t => t.replace(/\\/g, '\\\\').replace(/[;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
            // A line has at most 75 bytes, and goes on in the next one after a space
            const fold = line => { const out = []; let part = '', size = 0; for (const c of line) { const n = new TextEncoder().encode(c).length; if (size + n > 74) { out.push(part); part = ''; size = 0; } part += c; size += n; } return [...out, part].join('\r\n '); };
            const event = [lastDraw.event.community, lastDraw.event.tournament, state.swiss ? '' : lastDraw.event.round].filter(Boolean).join(', ') || 'Tournament';
            const items = roundNames(state).flatMap(([round, name]) => [['contact', 'contact deadline', state.contacts[round]], ['battle', 'battle deadline', state.deadlines[round]]].filter(([, , at]) => at > now).map(([kind, text, at]) => ({ id: `${lastDraw.policyHash.slice(0, 16)}-${round}-${kind}`, text: `${event}: ${text} for ${name.toLowerCase()}`, at })));
            if (!items.length) return '';
            return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pokemon Perfect//Pairings//EN', ...items.flatMap(x => ['BEGIN:VEVENT', `UID:${x.id}@pokemon-perfect-pairings`, `DTSTAMP:${stamp(now)}`, `SEQUENCE:${Math.max(0, now - 1.7e9)}`, `DTSTART:${stamp(x.at)}`, `SUMMARY:${safe(x.text)}`, 'TRANSP:TRANSPARENT',
                'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${safe(`24 hours left. ${x.text}`)}`, 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
        }

        function renderReminders(state) {
            const get = id => document.getElementById(id), select = get('remind-round'), names = roundNames(state), first = names.find(([r]) => openIn(state, r).length)?.[0] ?? names.at(-1)?.[0];
            const was = select.dataset.draw === lastDraw.policyHash ? Number(select.value) : 0, now = nowUnix();
            select.replaceChildren(...names.map(([r, n]) => { const open = openIn(state, r).length; return new Option(open ? `${n} (${open} open)` : n, String(r)); }));
            // It stays on the round that was chosen for as long as that has open matches
            select.value = String(names.some(([r]) => r === was) && openIn(state, was).length ? was : first);
            select.dataset.draw = lastDraw.policyHash;
            get('btn-calendar').disabled = !deadlineCalendar(state, now);
            setPreview('remind-preview', reminderDoc(state, Number(select.value), get('remind-at').checked, now));
            renderDueSoon(state, now);
        }
        function renderDueSoon(state, now = nowUnix()) {
            const box = document.getElementById('due-soon'), due = dueSoon(state, now);
            // Only drawn again when it says something else, so that a click on it is not lost and a screen reader does not repeat it
            const key = JSON.stringify([lastDraw.policyHash, ...due.map(x => [x.round, x.kind, x.open, fromNow(x.at, now)])]);
            if (box.dataset.key === key) return;
            box.dataset.key = key;
            box.replaceChildren(...due.map(x => {
                const late = x.at <= now, b = element('button', 'shrink-0 text-xs font-semibold underline underline-offset-2', 'Copy reminder');
                b.type = 'button'; b.dataset.remind = x.round; b.setAttribute('aria-label', `Copy reminder for ${x.name.toLowerCase()}`);
                return element('div', 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 rounded-lg border text-sm ' + (late ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'),
                    element('span', 'min-w-0', element('span', 'font-semibold', `${x.name}: `), `${x.kind === 'contact' ? 'contact' : 'battle'} deadline ${late ? 'passed ' : ''}${fromNow(x.at, now)}, ${plural(x.open, 'match', 'matches')} still to be played.`), b);
            }));
        }
        function setupReminders() {
            const get = id => document.getElementById(id);
            const copy = (state, round) => {
                const blocks = state && reminderDoc(state, round, get('remind-at').checked);
                if (!blocks) { showToast('No match of this round is waiting to be played.', 'error'); return; }
                const post = renderDoc(blocks, copyFormat);
                copyText(post, copiedMessage(post, 'Reminder copied.'));
            };
            const again = () => { const state = playState(); if (state) renderReminders(state); };
            get('remind-round').addEventListener('change', again);
            get('remind-at').addEventListener('change', again);
            get('btn-copy-remind').addEventListener('click', () => copy(playState(), Number(get('remind-round').value)));
            // From a warning: the same post, and it is shown below too, in case it is too long for one message
            get('due-soon').addEventListener('click', e => {
                const b = e.target.closest('[data-remind]');
                if (!b) return;
                get('remind-round').value = b.dataset.remind; again();
                if (!get('remind-parts').classList.contains('hidden')) get('reminders').open = true;
                copy(playState(), Number(b.dataset.remind));
            });
            get('remind-parts').addEventListener('click', async e => {
                const b = e.target.closest('[data-part]'), i = Number(b?.dataset.part);
                if (b && await copyText(postParts('remind-preview')[i], `Part ${i + 1} copied.`)) partCopied('remind-preview', i);
            });
            get('btn-calendar').addEventListener('click', () => {
                const state = playState(), text = state && deadlineCalendar(state);
                if (!text) { showToast('No deadline is still to come.', 'error'); return; }
                const link = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
                link.href = url; link.download = 'tournament-deadlines.ics';
                document.body.append(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            });
            // Time goes on while the page is open
            const tick = () => { if (activeTab === 'play' && !document.hidden) { const state = playState(); if (state) renderDueSoon(state); } };
            setInterval(tick, 30e3);
            document.addEventListener('visibilitychange', tick);   // back on this page: at once
        }
