
        // ============================================================
        // LONGER SETS IN THE LATER ROUNDS OF A BRACKET
        // ============================================================
        // lengths: {4: the quarterfinals, 2: the semifinals, 1: the final}, by the number of matches in the round. A round without a length of its own is played like the one before.
        const LENGTH_ROUNDS = [4, 2, 1];
        const cleanLengths = raw => Object.fromEntries(LENGTH_ROUNDS.filter(k => BEST_OF.includes(Number(raw?.[k]))).map(k => [k, Number(raw[k])]));
        // The rounds of a kind of bracket that can have one, as [number, name]. kind: as in the menus and in a saved draw
        function lengthRounds(kind) {
            if (/^(team)?double1?$|^(teams-)?(double|reset)$/.test(kind)) return [[2, 'winners final and losers final'], [1, 'grand final']];
            if (/gauntlet$/.test(kind)) return [[1, 'final']];
            if (/trio$/.test(kind)) return [[4, 'last round before the three-way final'], [1, 'three-way final']];
            return [[4, 'quarterfinals'], [2, 'semifinals'], [1, 'final']];
        }
        const LENGTH_LABELS = Object.fromEntries(['', 'double', 'gauntlet', 'trio'].flatMap(kind => lengthRounds(kind).map(([k, name]) => [`Sets in the ${name}`, k])));
        const lengthRules = (kind, lengths) => lengthRounds(kind).filter(([k]) => lengths?.[k]).map(([k, name]) => [`Sets in the ${name}`, firstTo(lengths[k])]);
        const lengthsIn = (kind, lengths) => Object.fromEntries(lengthRounds(kind).filter(([k]) => lengths?.[k]).map(([k]) => [k, lengths[k]]));
        // How late in the bracket a match is, as the number of matches in its round. The match for third place is as long as the semifinals.
        function lateness(state, m) {
            const kind = state.knockout, n = lastDraw.pairs.length;
            if (m.part === 'C' || m.titled) return 1;   // what comes after the final is as long as the final
            if (!kind || isLeftKind(kind)) return Infinity;
            if (m.duel?.late) return m.duel.late;
            if (isTwoLives(kind)) return m.part === 'F' || m.part === 'S' ? 1 : m.part === 'L' && m.title === 'Losers final' || m.part === 'W' && state.rounds[m.round - 1].length === 1 ? 2 : Infinity;
            if (m.forThird || m.part === 'P') return 2;
            if (kind === 'gauntlet' || kind === 'teams-gauntlet') return Math.ceil(m.round / (kind === 'gauntlet' ? 1 : 2)) === n ? 1 : Infinity;
            if (isThreeKind(kind) && m.title.startsWith(THREE_FINAL)) return 1;
            if (isThreeKind(kind) && !isBo3Kind(kind)) return state.rounds[m.round - 1].length;
            return isBo3Kind(kind) || isTeamKind(kind) ? n / 2 ** (Math.ceil(m.round / 2) - 1) : state.rounds[m.round - 1].length;
        }
        // The length of the set in a match: {bestOf, playAll}
        function setOf(state, m) {
            let { bestOf, playAll } = state;
            if (m.titled && state.titleSets) return { bestOf: state.titleSets, playAll: 0 };
            if (!state.groups) { const late = lateness(state, m); for (const k of LENGTH_ROUNDS) if (late <= k && state.lengths[k]) bestOf = state.lengths[k]; }
            return { bestOf, playAll };
        }
        const playedLengths = state => { const kind = state.knockout; return kind && !isLeftKind(kind) ? lengthRules(isThreeKind(kind) ? 'trio' : /(double|reset)$/.test(kind) ? 'double' : /gauntlet$/.test(kind) ? 'gauntlet' : '', state.lengths).map(([label, v]) => [`${label}:`, v]) : []; };
        // The menus for them: on the Results tab ('play'), and twice on the Announcement tab, for a bracket ('ann') and for the one after another stage ('ann-next')
        function lengthMenus(prefix) {
            document.getElementById(`${prefix}-lengths`).replaceChildren(...LENGTH_ROUNDS.map(k => {
                const label = element('label', 'text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-0', element('span', '')), select = element('select', 'mt-1.5 block w-full px-2 py-1.5 font-normal bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-800 dark:text-slate-100', new Option('Like the round before', ''), ...BEST_OF.map(n => new Option(firstTo(n), String(n))));
                label.id = `${prefix}-length-${k}-field`; select.id = `${prefix}-length-${k}`;
                label.append(select);
                return label;
            }));
        }
        function showLengths(prefix, kind, many = Infinity) {
            const rounds = kind ? lengthRounds(kind).filter(([k]) => many > k || many > 1 && /double|reset|three|trio/.test(kind)) : [];
            document.getElementById(`${prefix}-lengths`).classList.toggle('hidden', !rounds.length);
            for (const k of LENGTH_ROUNDS) {
                const name = rounds.find(r => r[0] === k)?.[1];
                document.getElementById(`${prefix}-length-${k}-field`).classList.toggle('hidden', !name);
                if (name) document.querySelector(`#${prefix}-length-${k}-field span`).textContent = `Sets in the ${name}`;
            }
        }
        // The menu for the title match, which can have a length of its own
        const titleSetsMenu = prefix => document.getElementById(`${prefix}-defence-sets`).replaceChildren(new Option('As long as the match before it', ''), ...BEST_OF.map(n => new Option(firstTo(n), String(n))));
        const readLengths = (prefix, kind) => lengthsIn(kind, Object.fromEntries(LENGTH_ROUNDS.map(k => [k, Number(document.getElementById(`${prefix}-length-${k}`).value)])));
        const fillLengths = (prefix, lengths = {}) => LENGTH_ROUNDS.forEach(k => { document.getElementById(`${prefix}-length-${k}`).value = lengths[k] ? String(lengths[k]) : ''; });
