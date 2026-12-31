        // ============================================================
        // THE FORMAT MENUS: a format, how many players a team has (1: no teams), and for a round robin of teams how they meet
        // ============================================================
        // Together they say which of the formats of the draw it is, which is kept in the hidden menu next to them (opt-format, ver-format, ann-format). That one is what everything else reads and sets.
        const WITH_TEAMS = { bracket: 'teams', double: 'teamdouble', bo3: 'teambo3', rr: 'teamrr', swiss: 'teamswiss', gauntlet: 'teamgauntlet' };
        const menuKind = format => format === 'teamdiv' ? 'rr' : Object.keys(WITH_TEAMS).find(k => WITH_TEAMS[k] === format) || format;
        const formatFrom = (kind, size, meet) => size > 1 && WITH_TEAMS[kind] ? kind === 'rr' && meet === 'division' ? 'teamdiv' : WITH_TEAMS[kind] : kind;
        // The teams in the lists of a tab, if every line is one and they are the same size
        const listOf = tab => ['seeded', 'players'].flatMap(id => parsePlayers(document.getElementById(`${tab === 'opt' ? 'gen' : tab}-${id}`).value));
        const listedSize = names => names.length && !teamsProblem(names) ? teamSizeOf(names) : 0;

        // Puts the menus in line with the format, which a post, History or an announcement may have set
        function syncTeamMenus(tab) {
            const el = id => document.getElementById(`${tab}-${id}`), format = el('format').value, kind = menuKind(format), teams = hasTeams({ format }), size = el('team-size');
            el('kind').value = kind;
            if (!teams) { size.value = '1'; delete size.dataset.chosen; }
            // A number the host picked stays, so that a list that differs from it can be pointed out. Otherwise the list says it.
            else if (!size.dataset.chosen) size.value = String((tab !== 'ann' && listedSize(listOf(tab))) || Math.max(Number(size.value), MIN_TEAM));
            if (teams && kind === 'rr') el('meet').value = format === 'teamdiv' ? 'division' : 'team';
            el('meet-field').classList.toggle('hidden', !(teams && kind === 'rr'));
            el('team-size-field').classList.toggle('hidden', isOrder({ format }));
        }
        const forgetTeamSize = tab => { delete document.getElementById(`${tab}-team-size`).dataset.chosen; };

        // The list on the Generate tab against the number the host picked
        function teamSizeProblem(names) {
            const size = document.getElementById('opt-team-size'), is = listedSize(names);
            return size.dataset.chosen && is && is !== Number(size.value) ? `You chose ${size.value} players per team, but ${teamName(names[0])} has ${is}.` : '';
        }
        // Teams in the list of a format without them would be drawn as players with long names
        function looksLikeTeams(names) {
            const is = names.length > 1 && WITH_TEAMS[document.getElementById('opt-format').value] ? listedSize(names) : 0;
            return is ? `These look like teams of ${is}. If they are, choose ${is} under "Players per team".` : '';
        }

        function setupTeamMenus() {
            for (const tab of ['ann', 'opt', 'ver']) {
                const el = id => document.getElementById(`${tab}-${id}`);
                el('team-size').replaceChildren(new Option('1 (no teams)', '1'), ...Array.from({ length: MAX_TEAM - MIN_TEAM + 1 }, (_, i) => new Option(String(i + MIN_TEAM), String(i + MIN_TEAM))));
                for (const id of ['kind', 'team-size', 'meet']) el(id).addEventListener('change', () => {
                    if (id === 'team-size' && tab === 'opt') el(id).dataset.chosen = '1';
                    el('format').value = formatFrom(el('kind').value, Number(el('team-size').value), el('meet').value);
                    el('format').dispatchEvent(new Event('change', { bubbles: true }));
                });
                syncTeamMenus(tab);
            }
            for (const id of ['ver-seeded', 'ver-players']) document.getElementById(id).addEventListener('input', () => syncTeamMenus('ver'));
        }
