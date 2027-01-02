        // ============================================================
        // FOLDED OPTIONS. The heading of each says what is set inside, so nothing is hidden without a word.
        // ============================================================
        const picked = menu => menu.options[menu.selectedIndex]?.textContent || '';
        // Each option: the field it is in, its name while nothing is set, and what is set
        const LENGTHS_SET = id => ({ field: `${id}-lengths`, name: 'longer sets', set: el => [...el.querySelectorAll('label:not(.hidden)')].filter(l => l.querySelector('select').value)
            .map(l => `${picked(l.querySelector('select'))} in the ${l.querySelector('span').textContent.replace('Sets in the ', '')}`).join(', ') });
        const menuSet = (id, usual) => { const menu = document.getElementById(id); return menu.selectedIndex === usual ? '' : picked(menu).replace(/ \[.*/, ''); };   // what is chosen, unless it is the usual one
        const few = (list, what) => list.length > 4 ? `${list.length} ${what}` : list.join(', ');
        const tiersSet = id => ({ field: `${id}-tiers-field`, name: 'tiers', set: () => { const tiers = cleanTiers(document.getElementById(`${id}-tiers`).value); return tiers.length ? `${few(tiers, 'tiers')}${document.getElementById(`${id}-tier-draw`).checked ? ' in a drawn order' : ''}` : ''; } });
        const leftSet = id => ({ field: `${id}-left-field`, name: 'stopping early', set: () => { const left = document.getElementById(`${id}-left`).value.trim(); return left && `stops when ${left} are left`; } });
        const boxSet = (field, box, name) => ({ field, name, set: () => document.getElementById(box).checked ? name : '' });
        const titleSet = id => ({ field: `${id}-defence-field`, name: 'a title match', set: () => { const who = cleanReigning(document.getElementById(`${id}-reigning`).value); return document.getElementById(`${id}-defence`).checked ? `title match against ${who ? hasTeams({ format: id === 'ann' ? document.getElementById('ann-format').value : lastDraw?.format }) ? teamName(who) : who : id === 'ann' ? 'the reigning champion' : 'a champion you have not named yet'}` : ''; } });
        const teamSet = id => [boxSet(`${id}-playoff-field`, `${id}-playoff`, 'winners play it out when level'), boxSet(`${id}-solo-field`, `${id}-solo`, 'a single champion'),
            { field: `${id}-labels-field`, name: 'what each position plays', set: () => few(cleanTiers(document.getElementById(`${id}-labels`).value), 'positions') },
            { field: `${id}-swaps-field`, name: 'changing line-ups', set: () => ({ order: 'order can change', subs: 'substitutes can come in' })[document.getElementById(`${id}-swaps`).value] || '' }];
        const FOLDS = {
            'opt-more': [tiersSet('opt'), leftSet('opt')],
            'ann-more': [{ field: 'ann-bye-cap-field', name: 'byes', set: () => menuSet('ann-bye-cap', 0) && `byes up to ${menuSet('ann-bye-cap', 0)}` }, { field: 'ann-fcfs-field', name: 'First-Come-First-Serve', set: () => menuSet('ann-fcfs', 0) && `First-Come-First-Serve ${menuSet('ann-fcfs', 0)}` },
                { field: 'ann-pad-field', name: 'padding', set: () => document.getElementById('ann-pad').checked ? '' : 'not padded' }, { field: 'ann-three-field', name: 'the final', set: () => document.getElementById('ann-three').value ? picked(document.getElementById('ann-three')) : '' }, LENGTHS_SET('ann'), tiersSet('ann'), leftSet('ann'), boxSet('ann-third-field', 'ann-third', 'third place'), ...teamSet('ann'), titleSet('ann')],
            'play-more': [LENGTHS_SET('play'), boxSet('play-third-field', 'play-third', 'third place'), ...teamSet('play'), titleSet('play')],
        };
        const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

        function renderFolds() {
            for (const [id, options] of Object.entries(FOLDS)) {
                const shown = options.map(o => ({ ...o, el: document.getElementById(o.field) })).filter(o => !o.el.classList.contains('hidden')), set = shown.map(o => o.set(o.el)).filter(Boolean);
                document.getElementById(id).classList.toggle('hidden', !shown.length);
                document.getElementById(`${id}-text`).textContent = set.length ? `Options: ${set.join('; ')}` : id === 'ann-more' ? `More settings: ${['tiers', 'byes', 'third place', 'a title match'].filter(n => shown.some(o => o.name === n)).join(', ')} and more` : `${capital(shown.map(o => o.name).join(', '))}: none set`;
            }
            const opt = id => document.getElementById(`opt-${id}`), on = id => !opt(id).classList.contains('hidden') && !opt('rules').querySelector('#pad-policy-selects').classList.contains('hidden');
            document.getElementById('opt-rules-text').textContent = [on('bye-cap-field') && `Byes up to ${picked(opt('bye-cap')).replace(/ \[Smogon.*/, '')}`, on('fcfs-field') && `First-Come-First-Serve ${picked(opt('fcfs')).replace(/ \[.*/, '')}`, !opt('pad-field').classList.contains('hidden') && !opt('pad').checked && 'not padded'].filter(Boolean).join(', ') || 'How this format works';
            document.getElementById('names-fold-text').textContent = `Names in the post: ${['community', 'tournament', 'round', 'author'].map(k => cleanLabel(document.getElementById(`gen-${k}`).value)).filter(Boolean).join(', ') || 'none yet'}`;
            const el = id => document.getElementById(`ver-${id}`), seen = id => !el(id).classList.contains('hidden'), chosen = id => picked(el(id)), policy = seen('pad-policy');
            document.getElementById('ver-more-text').textContent = `5. Format and settings: ${[chosen('kind'), seen('team-size-field') && el('team-size').value > 1 && `teams of ${el('team-size').value}`, seen('meet-field') && el('meet').value === 'division' && 'by division', seen('version-field') && `version ${chosen('version')}`,
                seen('groups-fields') && plural(Number(el('groups').value), 'group'), seen('swiss-fields') && el('swiss-round').value.trim() && `round ${el('swiss-round').value.trim()}`,
                seen('three-field') && el('three').checked && 'three-way final', seen('tiers-field') && el('tiers').value.trim() && 'tiers', seen('left-field') && el('left').value.trim() && `stops when ${el('left').value.trim()} are left`,
                seen('pad-field') && !el('pad').checked && 'not padded', policy && seen('bye-cap-field') && `${chosen('bye-cap').replace(/ \[Smogon.*/, '')} byes`, policy && seen('fcfs-field') && `First-Come-First-Serve ${chosen('fcfs').replace(/ \[.*/, '')}`].filter(Boolean).join(', ')}`;
        }
        function setupFolds() {
            for (const type of ['input', 'change', 'click']) document.addEventListener(type, renderFolds);   // after the handlers of the fields themselves
            renderFolds();
        }
