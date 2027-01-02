# Pokémon Perfect Pairings

Provably fair tournament pairings (brackets and round robins) in a single web page (`pairings.html`), using SHA-256 commitments and drand randomness.

## Tests

Run them after **any** change to `pairings.html`.

```
cd pokemon-perfect-pairings
npm install              # once (installs jsdom)
npm test                 # everything, about 20 minutes, no network needed
npm run test:round-robin # only the round robin tests
npm run test:contract    # only the tests that protect fairness, verification and behaviour
npm run test:appearance  # only the tests that follow the look and wording
```

### Starting from pairings-source.zip (the download link on the page)

The same code is on GitHub: https://github.com/Jakilutra/pokemon-perfect-pairings

The zip holds the source, the tests and a copy of the built page.

1. Unzip it into a new folder and run `npm install` once, then `npm test`.
2. To test the live page rather than the copy, save its page source over `pairings.html` in that folder and run `npm test` again.
   If only the "pairings.html is what src/ builds" test fails, the live page differs from this source (or your browser altered it when saving).

If the tests were written for a newer or older version of the page than the one you saved, the **appearance** tests may fail
(labels and layout). The contract tests are the ones that matter for fairness.

Needs Node 20.19+, 22.13+ or 24+. The tests find `pairings.html` in the parent folder or right next to them, so both a `tests/` subfolder and one flat folder work.
To test a different copy of the page: `PAIRINGS_HTML=/path/to/other.html npm test`.

## Two kinds of tests

**Contract tests** (`unit.test.js`, `spec.test.js`, `app.test.js`, `round-robin.test.js`, `version-2.test.js`, `kept-apart.test.js`, `double.test.js`, `swiss.test.js`, `format.test.js`, `discord-parts.test.js`, `verify-attack.test.js`, `results.test.js`) guard what players rely on: the draw, the commitment format, verification,
safety and the privacy claims. A failure here is serious. Do not "fix" it by editing the test unless you meant to change the rules.

**Appearance tests** (`appearance.test.js`) pin exact button labels, headings, section order and a few CSS classes that were chosen on purpose.
They are expected to churn: when you restyle or reword something, update them freely. A failure there means "the look changed",
never "the draw is no longer fair".

## What is covered

**unit.test.js** (the logic, no page interaction)
- Bracket layout, drand round numbers, SHA-256 hashing (cross-checked with `node:crypto`).
- **Golden draws**: fixed inputs with pinned results. If one fails, you changed the algorithm, and every draw published
  with the old version will stop verifying. Only update a golden value on purpose, and tell players.
- Fairness properties: the drand value changes the bracket at every First-Come-First-Serve setting, signup order never buys a slot,
  admission and the waiting list behave, ~BYE k plays seed k, bye limits are honoured, 600 random draws keep every invariant.
- Commitment fingerprints (format pinned) and which inputs change them.
- Forum post output and parsing (Markdown and BBCode), including names built to break formatting or inject tags.
- Verifier input checks.

**spec.test.js** (the written guide against the code)
- The page has an expandable "How every hash is calculated" guide (and a button that copies it for pasting into a chatbot).
  These tests recompute its worked examples with `node:crypto`, and check it quotes the same drand constants as the code.
- A second implementation of the draw, written only from the guide's wording and sharing no code with the page, must give
  the same pairings, players, substitutes and fingerprints as the page on hundreds of random drawings.
  If this fails, either the page or its guide has drifted: fix whichever one is wrong.
- Rounding: the page adds a tiny `1e-9` safeguard when rounding, the guide uses a plain floor. These tests prove the two can never
  differ for the options the tool offers (all bracket sizes up to 16 million slots, up to 200,000 players), and fail if someone adds a
  bye limit or First-Come-First-Serve share that would need the two to be reconsidered.

**app.test.js** (the real page, driven like a host and like a player)
- Full round trip in both formats across 7 setups: generate, publish, paste into a fresh page, verify.
- The "Copy as" Markdown/BBCode selector for the player list post, and that it stays in step with the other two selectors.
- **No accidental server pings**: the "@ before names" option skips sign-ups called "everyone" or "here", and a name typed as "@everyone"
  or "@here" is refused before anything can be posted. Pairings posts made before this rule still verify.
- A pairings post split into several messages verifies, pasted together or one part at a time.
- **Draw history**: draws save themselves when the announcement or list post is copied or pairings are generated, reopen after a reload with identical posts,
  and can be renamed, searched, deleted, exported and imported. An imported draw that does not match its own fingerprint is refused, and an imported random number is checked with drand before it is used.
- Tampering is caught (swapped players, wrong player, changed substitutes, list, timestamp or policy).
- **The player list post is the commitment**: a draw redone after it was posted is never VERIFIED, and a pairings post or verify link
  on its own asks for the list post first. Posts copied from the screen fill the player lists, and editing the form clears the old result.
- Awkward names (containing "vs" or "Fingerprint", wrapped in backticks or `**`) verify, and lookalike names count as duplicates. "Bob" and "@Bob" cannot both enter a new draw.
- The Name Converter leaves dates, web addresses and the page's own lines alone, whatever the players are called.
- drand relays: agreement, one relay down, disagreement, malformed answers, round not published yet, and the "Verifying..." state.
- Commitment locking, failed-generate and failed-copy rollback, rapid double-clicks, two-click reset.
- **Safety of what is rendered**: hostile player names (script tags, event handlers, `javascript:` links, injected forms) may only produce
  the ten harmless tags the renderer is allowed to emit, in every preview, the proof table and the verifier; source views are text only.
- **What the page talks to**: a full draw and verification only contact the three drand relays and never send a name; there is exactly one
  `fetch()` and no beacons, sockets or forms; the third-party hosts are a fixed list (a deliberate tripwire for adding a new one);
  the footer says what leaves the browser.
- Input validation, remembered options, share links, announcement helper, the 7 themes (complete palettes).
- **Line-number gutters** on the player lists and the two name converter boxes: hidden from screen readers, numbers follow typing *and* lists filled by script
  (Load Sample, Fill from post, Test in Verify Tab, Clear Fields), scroll with the box, never wrap a long name, and re-number on resize
  (with and without a `ResizeObserver`).
- **Keyboard and screen readers**: the tab bar's roles, selection and arrow keys (with wrap-around); the theme menu's `menu` /
  `menuitemradio` roles, exactly one checked item, arrow keys and Escape returning focus; toasts mirrored into the polite live region.
- **Draw time range**: a draw time must lie between the start of drand quicknet (1692803367) and 2100. Anything else (an extra digit,
  milliseconds instead of seconds) is refused in both tabs with the same message, and the player list preview agrees with the copy button.
- **Every theme is readable**: computed from the page's real colour variables, in all seven themes. Body text, muted text, links, badges,
  and white text on the accent button, the red button and the hovered button must all reach 4.5:1, and a hovered button must look darker
  than a resting one. Restyling a theme cannot quietly make it unreadable.
- The calculation guide is one plain-text source that is copied as it is (for chatbots) and shown as formatted sections;
  a round-trip test keeps the two identical. The how-to steps only name buttons and tabs that exist, in the order the tool is used.
- First-Come-First-Serve is spelled out everywhere (posts written with the old "FCFS" label still verify).

**round-robin.test.js** (groups and schedules)
- **Golden draw**, and a second implementation written only from steps 10 to 13 of the guide, compared on 150 random draws.
- Every group size from 2 to 20 gives a complete schedule; groups are even; seeds are spread out; 16 groups of 20 work.
- Evenness: all 720 schedules of 6 players come up equally often, and all six kinds of timetable for 8 players come up.
- The numbers under "Possible draws", for brackets and round robins, against drawing small tournaments until every outcome has appeared.
- Host to player in both formats: awkward names, substitutes, split posts, posts copied from the screen, the verify link, History and the Name Converter.
- Tampering is caught: swapped round headings, a different player sitting out, a missing line, changed settings.

**version-2.test.js** (brackets of version 2, and everything made before it)
- How a player got in does not change their chance of meeting a seed, and the same check shows that it did in version 1.
- `version1-posts.json` holds posts made by the page before version 2. They must keep verifying, and so must their links.
- A list posted under version 1 and reopened from History is still drawn the version 1 way.

**kept-apart.test.js** (brackets that keep players from the same group apart)
- Nobody meets a group rival in round one, every such bracket is equally likely, and their number is counted exactly (checked by trying every one).
- Posts, links, History and exports carry the groups. Other letters, another version or a missing line never give a green pass.

**Next rounds and odd groups** (in results.test.js and round-robin.test.js)
- A bracket without padding is drawn one round at a time. "Set up the next round" fills in the winners, keeps the seeds, counts the round up, and every round verifies.
- In groups with an odd number of players everybody has exactly two matches in every round and nobody sits out. The draw is the same as before, so older posts with single rounds still verify, and saved results keep their matches.

**divisions.test.js** (team round robin by division)
- The table that spreads the teams, against a second one written from the guide, and how even it is for 40 random sizes.
- 300 random draws, whether every two teams are equally likely to meet, and the table of the teams against a count by hand.
- From the announcement to the team bracket after it, checked by a player.

**places-lengths.test.js** (the best of the next place, and longer sets in later rounds)
- The best thirds and so on against a count by hand, for 400 random group stages with groups of different sizes, and with players who are exactly level.
- Which matches the longer sets are for in every kind of bracket.

**tiers-order.test.js** (a tier for every round, and drawing only an order)
- The lines in the draw policy, the shuffle of the tiers against one written from the guide, and which round has which tier in every kind of bracket.
- 200 random orders, and that every place is equally likely.

**finals.test.js** (the drawn gauntlet and the three-way final)
- Both draws and their policy texts against a second implementation written from the calculation guide, in 250 random draws, with byes, limits and substitutes.
- The numbers under "Possible draws" for small lists by trying every one, and that every order of a small gauntlet comes up equally often.
- 400 random brackets with a three-way final, with replays, corrections and withdrawals, and gauntlets of 2 to 100 players.
- Posts, links, tampering, History, results, pictures, the next stage after groups, and the format announcement.

**swiss-teams.test.js** (team Swiss)
- The pairs are those of a Swiss round with the same points, a whole tournament played on the page with points per team and player counted again by hand, and line-ups, playoffs, new players and teams that leave from one round to the next.

**stages.test.js** (from one stage to the next, and the team gauntlet)
- New groups that keep players apart, brackets that stop early and team gauntlets, each against a second implementation written from the calculation guide, with the text of the draw policy.
- Every kind of next stage from groups, Swiss, a bracket, a single round and the Challenges tab, checked by a player. Tampering, links, History, substitutes, and stages that were announced for later.
- 4000 random formats with up to three stages are read back from their text, and one format is followed through three stages.

**challenge-types.test.js** (king of the hill, gym challenge and open gauntlet)
- Every rule in small examples, and 4000 random tournaments against a second implementation of each. On the page: the settings, the queue, the next match, corrections, posts and pictures. Gauntlets in the order of the list that were started on the Challenges tab before still work.

**reminders.test.js** (contact deadlines, warnings, reminders, who has been in touch, the Challenges tab, and the calendar file)
- When a warning starts and ends, which matches a reminder has in every format, names that could notify a whole server, parts for Discord, and the calendar file read back by its rules.

**seeds.test.js** (seeds that are taken over)
- Single and double elimination, team brackets and third place, played at random: the seeds of every round are the usual ones, nobody has the same seed as somebody else, and picture and post show where they come from.

**teams-random.test.js** (teams, played at random)
- 40 team brackets and leagues with results, line-ups, substitutes and replaced teams in any order, entered through the forms. After every step, who is in every match is compared with a separate model.

**finals-early.test.js**
- Finalists of a three-way final who meet before the third is known, and teams of another size than announced on the Verify tab.

**title.test.js** (the title match)
- In every format, with players and teams: who meets the champion, who has the title afterwards, corrections, withdrawals, line-ups, who cannot be the champion, and the announced format. The tournament before it stays the same.

**series.test.js** (the presets for a tournament series, late players and replays)
- The posts are compared line by line with the ones that were written by hand for RBY TB OU Master Tournament 1 (forum) and 3 (Discord), with the places, season points and battles completed.
- From the start screen to the results: drafts, links between the posts, deadlines, names on the forum and on Discord, and posts that are too long for one message.
- A late player takes the bye of the lowest seed who still has one, the draw stays the same, and a forum post that is pasted whole still verifies.
- Presets are made, copied and changed in the page (New draw > Make a preset). Each draw has its preset with it, so that it comes along to another device. The two that come with the page are in `SERIES` in `src/js/6-series.js`.
- The preset builder (`src/js/9-presets.js`): a copy with other sets, points, deadlines and texts is used from the first draw to the results, a change from a running draw leaves its format and points alone, and a preset from a file brings in nothing that it should not.

**publish.test.js** and **tournaments.test.js** (the tournament list, optional: see `server/README.md`)
- The Publish button only shows where the list's server is next to the page, and nothing about a draw is sent before it is pressed.
- A draw keeps its place on the list from its announcement to its winner, and the same draw on two devices is never overwritten without asking.
- The public page: community filters, archive, what it says about times, and that whatever a host wrote stays text.
- Past tournaments that were not drawn with this tool: reading the old forum or Discord post, closed spoilers, the bracket from its scores (1000 random tournaments in five styles of post), no HTML or other sites from a post, and that they are marked as not checkable.
- Backups: what is gone is pointed out to the host, and an import only brings what the list does not have.
- `server/server.test.js` tests the PHP with a real MySQL. It is skipped unless a test database is given.

**solo.test.js** (the partner match)
- In every team format it is between the two players of the team that won, the rest of the tournament stays the same, and it follows corrections, withdrawals and the announced format.

**lineups.test.js** (third place, winners' playoff, positions and line-ups)
- The third-place match for every bracket of 2 to 40 players (Bo3 to 70, and 150 team brackets), with byes, corrections and withdrawals, and that a bracket without it is what it was.
- The winners' playoff in a team round robin against a second implementation in 1500 random matches.
- Labels and line-ups against a second implementation in 300 random leagues, with substitutes, withdrawals and whole teams that are replaced. On the page: swapping, substitutes, what is refused, posts, pictures, History, and the format announcement.

**challenge.test.js** (open challenge)
- Every rule of Possession in small examples, and 3000 random tournaments against a second implementation. Points with elimination, corrections and ties.
- On the page: starting one, challenges that are accepted, declined or locked in at once, results, points that mirror each other, corrections that change what came after, withdrawals, the post, the picture, History, export and import.

**team-menus.test.js** (the format menus)
- A format, the players per team and how the teams of a round robin meet: every format of the draw is one choice in them, and every choice is one format, on the Announcement, Generate and Verify tabs. They follow a saved draw, a pasted post and an announcement.
- A number of players per team that differs from the list is pointed out, and nothing is drawn. A list that looks like teams is pointed out where there are none.

**formats-guide.test.js** (the table of formats on the page "How it works")
- Every cell is compared with what the page does, for players and for teams: seeds, byes, substitutes, next stages, sizes and so on. If a format learns something new, this fails until the table says so.

**bo3-three.test.js** (a Bo3 bracket that ends in a three-way final)
- A second implementation, written from the words of the guide only, gives the same slots, sets, tiebreakers, replays and champion, step by step in 300 random tournaments with corrections.
- The fingerprint of its draw policy is pinned. Posts, verifier, tiers, set lengths, announcements, and as the stage after groups, with and without teams.

**team-brackets.test.js** (team double elimination, team Bo3 bracket, and team brackets with a three-way final or that stop early)
- The draw is the one of players with these names, and the draw policy has one more line. Its fingerprints are pinned, from a text written out by hand from the guide.
- 990 random tournaments with corrections: after every step each match between two teams has the names, seeds, winner and way out of the same match in a bracket of players.
- From the announcement through groups to the bracket, and posts, verifier, results, line-ups, pictures and History.

**teams.test.js** (team bracket and team round robin)
- 1200 random tournaments with teams of 2 to 12 against a second implementation that was written from the words of the guide, and 4000 random corrections, withdrawals and substitutes.
- Pasted lists with the players under their team, and what is wrong with a list. Posts, parts, links, History, the Name Converter and a format announcement. Changed players or teams never get a green pass.
- One player or a whole team is replaced, also by a substitute team, and it is undone in one step.
- Team round robin: the draw is the one of a round robin with the lines of the teams. The table is compared with a count by hand in 60 random leagues, with ties, level teams, walkovers and diagonal points. The best teams go on to a team bracket.

**bo3.test.js** (Bo3 bracket: two opponents a round, then a tiebreaker)
- RBY World Championship 7, which was hosted by hand, comes out the same from its results: every pairing, tiebreaker and seed, in the same order.
- 1500 random tournaments against a second implementation that was written from the words of the guide, and 5000 random corrections, withdrawals and substitutes.
- The posts, parts, links, History, the Name Converter, a format announcement, and going on to one from groups. Changed posts never get a green pass.

**double.test.js** (double elimination)
- A second implementation written only from step 9 of the guide, compared on 2,000 tournaments played to the end, with byes and with one or two sets in the grand final.
- **Golden table** of where losers drop in, and proof that rematches before the grand final are much rarer than with simple patterns.
- Changing results and withdrawals never leave a result with other players. Posts, links, History, the picture, and tampering with the format or the grand final.

**swiss.test.js** (Swiss rounds)
- **Golden round**, and a second implementation written only from step 14 of the guide that tries every way to pair everybody up, compared on 500 random rounds, also with rematches that cannot be avoided.
- In round 1 every pairing and every bye is equally likely; later the order of the list gives nobody an advantage.
- Whole tournaments from round 1 to the winner: nobody meets twice or has two byes, and the points, opponents and byes that are committed for the next round are right after ties, walkovers, diagonal points, a substitute and someone who leaves.
- A list that changes between Swiss rounds: whoever is taken off it has left and is in the withdrawal log, new players start with 0 points and are pointed out, and someone can come back with their points. Drawing a reopened round again keeps the results of the earlier rounds.
- Until a number of wins or losses: whole tournaments in which exactly those who are through or out do not play on, ties, the commitment, the bracket afterwards and the format announcement.
- Changed points, opponents, byes or rounds never give a green pass. Awkward names, split posts, links, History, an announced round, and the bracket afterwards.

**format.test.js** (the format announcement)
- **Golden text and fingerprint.** Every combination of settings can be read back from its text, and the post gives the same text when pasted as Markdown, BBCode or from the screen, in parts, and between other posts.
- Host to player: the list post commits it, all posts together verify, and an edited, swapped or uncommitted format is reported. Without a format, posts and draw policies are exactly as before.
- A draw or results that differ from what was announced say so on the page, in the posts and to whoever checks. The bracket after the groups starts as announced and commits the same format.

**discord-parts.test.js** (long posts copied as several Discord messages)
- Every part is within 2,000 characters (4,000 with the Nitro box ticked), and the parts pasted together verify, also with Discord's author and time lines in between.
- A group is only divided when it does not fit in one message by itself, and then between two rounds. Lists that run over repeat their title and carry on their numbers.
- A missing part is pointed out. The verify link is left out when it is longer than a message.

**verify-attack.test.js** (attacks on the Verify tab)
- 60 random draws whose names are built from the page's own labels and from Markdown, BBCode and HTML: every honest one verifies, and none does after a line is swapped, dropped or repeated or the time is changed.
- Names meant to confuse the checker ("Unix timestamp 1700000000", "match 1: x"), and posts with a version that does not exist.

**look.test.js** (group colours, grids, pictures, next step, seal)
- All 16 group colours are different and their headings readable. Every box of a grid is the round in which the two players meet.
- The pictures hold every player, keep hostile names as text and carry the title font. That font (Jersey 15, open licence) is part of the page, so no server is asked for it.
- The four steps of a draw say which are done, which one needs the host and which were passed over, and the box under them speaks about the step that is being looked at. It never says that a post is in the thread, only that it was copied. Only a green result gets the seal.
- The menu at the top says where you are on the site. Check a draw, Challenges and Names show nothing of a draw but the way back to it. No button looks like an underlined link. The arrow keys reach every step.

**host.test.js** (the start screen, drafts, new draws, copying and publishing in one press)
- The draw with the least time left comes first. Somebody new is asked what they came for, and links that check a draw go straight to it.
- What is typed before anything is copied comes back after the page was closed, in every format, and an announced format keeps its fingerprint.
- A new draw takes the rules of a past tournament, and never its name, time, players, results or title match. Without one, every setting is at its default.
- "Copy post and publish" does both for every post, "Only copy" never publishes, and if publishing fails the post is still copied.

- Folded options name what is set inside them, also for a draw opened from History, and the settings on Verify open by themselves if one could not be read from the post.
- "How it works" is a page of its own (`#how`), and the links to a part of it open that page with the part in view.
- The technical details of each step are in view: the Unix timestamp next to the draw time, both fingerprints under the player list post, and the random number.

**results.test.js** (entering results, standings, the next stage)
- Random brackets of 2 to 40 players are played to the end: one winner, byes go through by themselves, and changing a winner removes exactly the later results that depended on it.
- Standings: each of the seven ranking rules in any order of priority; anyone still level is put in order by the host. The order never depends on how players are listed.
- Ties, decided matches, points, prefixes and deadlines, and the markup of the post in Discord and forum form, there and back. Every match that was not completed has exactly one "*".
- Withdrawals: substitutes, walkovers, matches that no longer count, undoing, and 400 random brackets with players dropping out. Finished matches keep the name of whoever played them.
- Results are kept with the draw in History and in exported files, survive damaged data, and never change the draw, its posts or its fingerprints.
- From groups to a bracket, fully drawn, part-drawn or with fixed places: the right players in the right order, and the new stage verifies like any other draw.

**appearance.test.js** (looks and wording; expected to change when you restyle)
- Exact labels of the copy buttons and preview headings, the colour of the copy button, the placement of "Copy as".
- Layout intent (not exact classes): the footer matches the main content's width, date fields can shrink, section arrows turn.
- "How it works": a short summary plus five click-to-open sections, in this order, with these titles.
- Previews on the Generate tab have a height limit with their own scrollbar; the date row can shrink (iPad fix).
- jsdom cannot draw anything, so real rendering still needs a look in a browser.

## Manual check before an official draw (what no automated test can see)

Do this once on the real site, in a desktop browser and on an iPad or phone in Safari:

1. **Live drand.** Generate tab: **Load Sample**, **Now**, wait a few seconds, **Fetch drand**. You should see "Fetched drand round #...".
   If it fails, open the browser console: a blocked request there usually means a content security policy or an ad blocker on the site.
2. **Round trip in a second browser.** Copy both posts, paste them into the Verify tab on another device, **Fill fields from post**, **Verify Fairness**.
   It should say VERIFIED and "3 relays agree".
3. **Clipboard.** **Copy player list post** and **Copy pairings post** must really put text on the clipboard. Browsers ask for permission in some
   settings, and the "Copy as" format must match what you pasted.
4. **Date field (iPad).** Announcement tab: the date, hour and minute fields sit side by side without touching, in portrait and landscape.
5. **Themes.** Open the theme menu, try all seven. Hover over the main buttons: text must stay readable and the button should get darker.
6. **Line numbers.** Paste a long list (30+ names): the numbers keep up, scroll with the box, and a very long name scrolls sideways instead of wrapping.
7. **Footer and sections.** The slim footer stays in view on a computer or iPad (on a phone it sits at the end of the page) and opens to the full text, and the sections of "How it works" open and close.

## Reading a failure

- A **golden**, **fingerprint format** or **spec** failure means the draw algorithm, the commitment or the written guide changed.
  Players' old posts may stop verifying. Decide on purpose, and tell players.
- A **round trip** failure means what the host publishes no longer matches what the verifier recomputes.
- A **safety** or **what the page talks to** failure means something new can render markup or reach another server.
  That is never an accident to wave through.
- An **appearance** failure means a label, class or layout changed. Update the test if you meant it.
- drand is simulated, so these tests never touch the network. A real browser run against the live relays is still worth doing once
  before an official draw, together with a look at the Generate tab on a phone and an iPad.

## Version

New posts carry "Version: 2". A copy of the page that is too old for a post says it needs updating instead of reporting a mismatch.

- **Version 2** added round robins, and gave brackets a second hash for the slots: `SHA-256("bracket|" + randomness + "|" + name)`.
  A bracket after a group stage can also keep players from the same group apart in round one. The group of every player is then in the list post and in the draw policy fingerprint.
  Its slots are filled at random, starting again whenever two rivals would meet, so every bracket that keeps them apart is equally likely.
  Double elimination is drawn like any padded bracket. Its draw policy has two more lines, `elimination=double` and `secondSet=1` (or 0), so other draws did not change.
- **Open challenge.** A format without pairings, on a tab of its own (`5-challenge.js`, `9-challenge-tab.js`). Nothing is drawn, so there is no commitment and nothing to verify. It is saved in History as a list of events, and where everyone stands is always worked out from them.
  *Possession*: whoever loses goes under the winner with everyone they had. Those under someone battle for them, and a loss there puts them out. Whoever has all the others gets an extra life and the others go free. With two left it is a final in which the one under needs two wins.
  *Points* (the default): the host enters what both players gain or lose, next to the score. Whoever falls to the limit is out.
  *King of the hill*: one champion, and the challenges are the queue. Whoever beats the champion is the new one, and a number of defences in a row can win it.
  *Gym challenge*: players against gym leaders, with a badge for every leader they beat and a record for both. The table has the leaders down the side and the players across the top.
  *Open Gauntlet*: the first two who come forward play, and the winner stays on for whoever comes forward next. Whoever loses is out, so everyone gets one try, and the last one left wins. A gauntlet with a set or drawn order is a format on the Generate tab.
- **Gauntlet.** The players of the last two places meet, and the winner meets the next one up. Seeds have the first places, and the others are drawn for the rest by the same hash as the slots of a bracket. Everybody plays, up to 100 players.
  The draw policy is the list and `format=gauntlet`. With everyone seeded it goes in the order of the list. After a group stage it can be chosen as the next stage, seeded by the table (`2-finals.js`). In the *Open Gauntlet* on the Challenges tab players come forward themselves, and nothing is drawn.
- **Three-way final.** An option for single elimination, used only if it means fewer byes than one final match (or fewer players left out): 6, 12, 24 or another 3 × 2ⁿ slots, so that three players are left. They play a round robin (2 v 3, 1 v 3, 1 v 2), repeated until one of them wins both matches in a round.
  If all three win one each, they play another round. The draw policy has one more line, `final=3`, only when it is used, so other brackets did not change. With a match for third place, the two who did not win it play each other as well. Without one, that match is not needed once somebody has won both of theirs.
  The page settles it from the list, and the list post says which one it is. An announced format can say the same before signups close, and the Verify tab then checks that it was settled by that rule. Draws and announcements that have one whatever the number of players still open and verify.
- **Stages.** Every stage is a draw of its own, linked in History. Groups and Swiss can lead to any bracket, to a gauntlet, or to groups or Swiss again. New groups can keep players from the same earlier group apart: the letters are in the list post, and in the draw policy as `apart=`. The groups are drawn again until they fit.
  Single elimination can stop when 2 to 128 players are left (`left=8` in the draw policy, only when it is used), and whoever is left goes on. So can the winners of a round that was drawn on its own.
  The best of an open challenge can go on in the same ways, seeded by where they stand. A format announcement can have up to three stages, with the rules of each (`6-format.js`, `9-results-tab.js`, `9-challenge-tab.js`).
- **Team Swiss and team gauntlet.** The draws of Swiss and of a gauntlet with the lines of the teams in place of players, and `entrants=teams` in the draw policy. Results are kept per player match, with line-ups and winners' matches as in the other team formats. A bye in a team Swiss gives 2 team points and the points of every match of its players.
- **Team bracket.** Every entrant is a team, written on one line: `Team Rocket: Jessie, James`. That line is what is hashed and drawn, so the players are part of the commitment, and the draw policy has the line `elimination=teams`.
  The players meet in the order of the list. The team that wins more matches goes through. Teams with an even number can be level: then the winners from both teams play each other, and again if those are level (2-2, then 1-1, then one match).
  An odd number needs no tiebreaker. The size of the teams is read from the list. Results are kept per player match, and what is left once a team is through is optional.
- **Bo3 bracket with a three-way final.** 3 x 2^n slots and `final=3` at the end of the draw policy, after `entrants=teams` for teams. The round before the final has six players in one group: set 1 as usual, set 2 is 1 v 4, 2 v 6, 3 v 5. As many players have two wins as two losses, and those at 1-1 are an even number, so three are always left.
- **Team double elimination and team Bo3 bracket.** The draws of double elimination and of a Bo3 bracket with the lines of the teams in place of players, and `entrants=teams` in the draw policy. Every match in them is one between two teams, played as in a team bracket. A loss in the winners bracket sends the whole team to the losers bracket.
- **Team brackets with a three-way final, or that stop early.** As for players, with `final=3` or `left=` right after `elimination=teams`. In the three-way final every match is one between two teams, so somebody always wins it. Whoever is left goes on to another stage for teams.
- **Format menus.** On the page a format and "Players per team" (1 means no teams) are separate menus, and a round robin of teams can be played by division. Together they set one of the formats above, whose names in posts stay as they are.
- **Team round robin by division.** The first players of all teams are one division, the second players are the next, and so on, and every division is drawn into groups. Every result counts for the team, in one table. A fixed table for every size (`evenTable` in `2-divisions.js`, a tabu search without any chance in it) makes teams meet as evenly as possible: with 16 teams in groups of 4 and 5 divisions every two teams meet exactly once. The draw only gives the teams their numbers.
  The draw policy has `entrants=divisions`. Groups are called 1A, 1B, 2A and so on. If teams have different numbers of matches, points are compared per match. The best teams can go on to any other team stage.
- **Team round robin.** The round robin draw with the lines of the teams in place of players, and `entrants=teams` in the draw policy. The posts have the matches of the players under every match between two teams.
  A match that the team wins gives 2 team points, and a level one 1 for both. As an option, the winners from both teams play each other until a level match is decided, as in the team bracket. Those matches only decide the team points, and nobody gets player points for them. If no player won, there is nobody to play it out, and both teams get 1.
  Then come player points: the same for the matches of its players. Results are kept per player match, and all of them are played.
  The best teams can go on to a team bracket, where teams from the same group can be kept apart in round one.
- **Positions and line-ups.** The host can say what each position in a team plays, such as its tier. For both team formats the host also decides whether line-ups are fixed, can change in order from match to match, or can have substitutes from outside too.
  Both belong to the results, like withdrawals, so the draw and its fingerprints never depend on them. A line-up names places in the team, so the withdrawal log goes on applying to it (`2-teams.js`, `9-lineups.js`).
- **Deadlines and reminders.** Every round can have a contact deadline and a battle deadline. The page warns the host from 24 hours before each of them for as long as it is open, has posts to copy, and a calendar file with an alarm 24 hours before. The host can mark a match as in touch or scheduled: the contact reminder only has the others, and the battle reminder says when a match is.
  On the Challenges tab every challenge has its own deadlines, a number of days from when it was locked in (in king of the hill and an open gauntlet from their turn). It cannot send anything by itself (`9-reminders.js`).
- **Seeds.** In every bracket whoever wins takes over the better seed of the two, and whoever loses is left with the other one, so in the losers bracket no seed is there twice. The results show it as `[10→7]`. It is only shown: who meets whom is the same.
- **The best of the next place.** The best thirds of a group stage, for example, can go through as well. They are compared per match played, because groups can differ in size. If players are exactly level for the last place, the host picks.
- **Longer sets.** A bracket can have another set length from the quarterfinals, the semifinals or the final on (`5-lengths.js`). It belongs to the results, and can be announced.
- **A tier for every round.** In the order of the list, or in one that is drawn. The list is in the draw policy as `tiers=`, and `tierOrder=drawn` if the order is drawn, only when it is used (`2-order.js`). A later round of a Swiss tournament goes on with the order that was drawn for the first.
- **Only an order.** For a draft order or a giveaway: the list in the order of `SHA-256("order|randomness|name")`, with `format=order` in the draw policy, and the same posts and checks as any other draw.
- **Title match.** The winner plays the reigning champion, who was not in the draw. It is a tickbox on the Announcement and Results tabs for every format with one winner, with the name of the champion and, if wanted, a set length of its own. In a team tournament the champions are a team of the same size, unless there is a partner match first: then its winner plays one champion alone. It changes nothing about the draw. If the champion drops out, the winner has the title. If a correction makes somebody else win, its result is removed.
- **Partner match.** With teams of 2, the two players of the winning team can play each other at the end, for a single champion. It is a tickbox on the Announcement and Results tabs, for every format that one team wins, and changes nothing about the draw. The set is as long as the final. If one of the two drops out, the other is the champion. If a correction makes another team win, the result of this match is removed.
- **Third-place match.** In single elimination, Bo3 and team brackets the losers of the semifinals can play for third place. It is a setting of the results too, and it comes after the final. In a Bo3 bracket it is played like the final: both sets, and the tiebreaker if it is needed. Teams meet with all their players, and the winners play on if it is level.
- **Bo3 bracket.** Drawn like any padded bracket, with one more line in its draw policy: `elimination=bo3`. The posts list both sets of round one, and both are checked. In every round the seeds s, s + 1 and their usual
  opponents are a group of four. Set 1 is the usual pairing and set 2 is one seed away. Two wins go through, two losses are out, and those at 1-1 play a tiebreaker, best seed against worst. The two who are left take over the
  best two seeds of the four, and whoever needed no tiebreaker comes first. Sets 1 and 2 share a deadline and an order of finishing. It keeps no groups apart in round one.
  It can have a number of rounds, or go on until everyone has 3 wins or 3 losses (2 to 7). Then `until=3` is in the draw policy, whoever is through or out is not in the next list, and everyone who is through can go on to a bracket.
  Swiss is drawn one round at a time. The list post gives the points, opponents and byes that the round is paired from, and the draw policy has them too, so other formats did not change.
  A host can also announce the format while signups are open: the settings, the length of a set, the ranking and rules of their own, with a SHA-256 fingerprint of that text.
  Draws that belong to it have one more line in the draw policy, `rules=<format fingerprint>`. Other draws do not have the line, so nothing changed for them.
- **Version 1** was brackets only, and used one hash both to choose who gets in and to place them. At 62.5% First-Come-First-Serve with substitutes, players who got in
  by a low hash were then placed ahead of early signups. With 8 seeds and 32 signups for 24 places, early signups met a seed in round one 48% of the time and the others 9%, instead of 33% each.
  Draws at 0% or 100%, or without substitutes, were not affected. Version 1 posts still verify, and version 1 lists saved in History are still drawn as they were committed.

Community, tournament and round are part of both fingerprints.

## Source and building

`pairings.html` is built from `src/` (all in `pairings-source.zip`): `src/index.html`, `src/styles.css`, the title font `src/jersey-15.woff2` and the numbered files in `src/js/`, joined in order. `tournaments.html` is built the same way from `src/tournaments/` (`add.js`: adding past tournaments; `backup.js`: backups, export and import; `bracket.js`: the bracket of a past tournament, from the scores in its post; `page.js`: the list). Tailwind (3.4.17) is compiled into the page, so there is no CDN script.

Edit in `src/`, then `npm install` (once), `npm run build`, `npm test`. In the source folder a test fails if `pairings.html` does not match `src/`.

## Round robins

- 1 to 16 groups of up to 20 players. Any mix is allowed, up to 320 players.
- The draw can produce every possible schedule. For groups of up to 6 players all schedules are equally likely. For 7 or more, some patterns of timetable are more likely than others
  (nobody knows a practical way to pick among all of them exactly evenly for large groups), but all players in a group are treated alike.
- The number of 1-factorizations is known exactly up to 14 players (OEIS A000438). For 16 and 18 the page uses the estimates of Dinitz, Garnick and McKay.
  For 20 it uses our own estimate, from the same kind of random sampling, which gave 1.486e44 and 1.523e63 for 16 and 18 (published: 1.48e44 and 1.52e63).

## Results

- Results are bookkeeping by the host. They are not part of the draw, the commitment or verification, and the page says nothing about whether they are true.
- A set is a match and a battle is one game of it. A set is first to x wins (~best of 2x - 1), which decides the scores on offer. Any other score can be typed, with tied battles, or with unknown battles (U).
  In a group, a set can also be a fixed number of battles (2 to 10) that are all played. With an even number it can be a tie.
- **Outcomes that the battles did not decide:** adjudged (\*A), coin flip (\*F), weighted coin flip (\*F²), walkover (\*W) and dead (\*D, a tie). There is one \* in the score of every match that was not completed, so they can be counted. The page counts three things apart: **processed** (it has an outcome), **played** (at least one battle was fought) and **completed** (every battle that was needed was fought);
  a dead match is written `*D-D` for that reason. In a bracket the host says who goes through after a tie.
- **Points:** 2 for a win and 1 for a tie, for sets and for battles. A walkover or an adjudged win gives the full points of a won set: the battles still needed (or all that are left, if every battle is played) count as won for battle points, but not for the battle ratio or difference.
  With "Diagonal points for walkovers and adjudged wins" ticked, that set and those unplayed battles are worth 0.7 of their points (about cos 45°).
- **Ranking a group.** The host ticks the rules that apply and drags them into order. At first: set points, battle points, head-to-head, set win ratio, battle win ratio, battle difference, and set difference unticked. In the ratios a tie counts as half a win.
  Each rule only separates players who are level on every rule above it, and those still level are compared again among themselves. Anyone left level is ordered by the host.
  The rules are saved with the group stage and suggested for the next one. They are not part of a commitment yet.
- **The results post.** `[0.1]` before a match: the first of its round (0) to finish, after the deadline (1). Every match has a finish time, and every round can have a deadline; without one, no match is late.
  Bold: won. Italic: tied. Underlined: goes through after a tie, or was subbed in. Struck through: eliminated. The Results tab has a key that can be copied. The name converter keeps all of this between Discord and the forum.
- **Withdrawals.** The log says who dropped out, who came in and when. A new player takes over the place with its results, and finished matches keep the old name. Without a substitute, opponents go on without playing, and keep that walkover if they leave later themselves;
  in a group the host can also choose that none of that player's matches count. Whoever withdrew is last in the group and cannot go through. The draw itself never changes.
- **The next stage** takes the best 1 or more of each group. Inside a tier (all winners, all runners-up) players are compared by the same rules, per set played and without head-to-head.
  *Fully drawn*: nobody is seeded. *Part-drawn*: group winners are seeded, the rest are drawn. In both, the host can keep players from the same group apart in round one (on at first for part-drawn).
  *Fixed*: everyone is seeded by their finish and placed so that group rivals meet as late as possible, so no randomness decides anything.

## Safari (WebKit) check

Once: `npx playwright install webkit`. Then `npm run test:safari`. It opens the page at desktop, iPad and iPhone sizes with drand simulated. It draws every format, checks each on the Verify tab, plays it to the end, downloads its picture and goes on to a next stage. It does not replace a try on a real device.
