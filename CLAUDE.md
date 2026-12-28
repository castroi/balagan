# Balagan (בלגן) — project rules

Hebrew writing practice — plus words in another language (Arabic, English) and multiplication tables — for one kid (up to age 10) on a phone. A parent pastes the week's content; the kid plays. Static site on Vercel, no database; one small Vercel function (`api/shorten.ts`) only for short links.

Each rule has a one-line **why**. Don't change a rule without understanding its reason; if a rule must change, update this file in the same change.

## Git workflow

- **Every change gets its own branch** from `main`, named `<type>/<short-description>` (types: `feat`, `fix`, `chore`, `docs`, `test`). Why: `main` is what Vercel deploys to the kid.
- **Never commit directly to `main`.** Push the branch and open a pull request. Why: CI and a Vercel preview run on the branch before anything goes live.
- **Only the owner merges**, after CI is green and the preview has been checked on a phone when the change is visible. Why: the owner decides what reaches the kid.
- Small, focused commits with a clear message saying what changed and why.
- Run `npm run typecheck`, `npm test` and, for UI changes, `npm run test:e2e` before pushing.
- Commit `package-lock.json` with every dependency change; CI uses `npm ci`. Why: the same tool versions everywhere, so a tool release can't break the build. If `npm install` can't run locally, use the "Update lockfile" workflow in the Actions tab on your branch (never on `main`; it refuses).

## Platform decisions

| Rule | Why |
|---|---|
| No database; data lives in `localStorage` (`src/platform/storage.ts`). The only server code is the Vercel function `api/shorten.ts` (free Hobby plan, no VPS), which keeps nothing | Simple, free, private; browsers block the app from reading the shortening service's answer (CORS), so that one call has to come from the server |
| Content moves between devices only via the share link hash `#import=1.<base64url>`, or a short link that redirects to it (see "Short share link") | Opening or sharing a link never sends the hash to a server; only when the parent taps "יצירת קישור קצר" does the full link go to the app's own function and on to the shortener |
| Keep the Import box on the edit screen | On iPhone, an installed home-screen app has separate storage and can't receive links directly |
| TypeScript + Vite, no UI framework | A few screens; type checks catch mistakes before the phone |
| `npm run build` runs type check (app, tests and config files) + unit tests before building | Vercel won't deploy a broken version |
| Offline service worker generated at build time (`build/service-worker.template.js`): caches every built file on install, one cache per build (version = hash of every file's content) | The app opens offline after a single visit; old versions don't pile up |
| Pages network-first with a 3-second timeout, **no update prompt** | The latest version loads automatically when online; a weak connection doesn't block the kid |
| Interface in Hebrew, right to left; foreign words (Arabic, English) get their own `lang` and `dir` on their element | It's for the kid; punctuation and screen readers need the word's real language |
| Version only on the edit screen, set in `package.json` | Not distracting during play; one place to change it |
| No PIN; Clear asks to confirm and offers undo | Simple for the parent, safe from accidental taps |
| Device text-to-speech only; no recordings in v1. `speak(text, lang)` speaks Hebrew, Arabic or English (`src/platform/tts.ts`) | Recordings can't travel in a link |
| A foreign word is never read by another language's voice: with no voice for it the word stays silent | A wrong voice teaches a wrong sound |
| Voice-test buttons and a "no Hebrew voice" warning on the edit screen; a "no Arabic/English voice" warning only for languages in the list | Voice quality varies by phone; Android often lacks the Arabic voice pack |
| Practice only — nothing is sent anywhere, except two things the parent taps for on the edit screen: the full share link, through the app's own function (`api/shorten.ts`) to the link shortener ("יצירת קישור קצר"), and the words typed in "הוספת ניקוד", straight from the browser to Dicta ("ניקוד") | No accounts, no tracking; a spelling list is fine to send once the parent chooses it (the owner's decision) |
| Data saved by a newer app version makes the app read-only (no save, import, Clear or points — not even in memory); it says to refresh | An old cached version opened offline must not wipe the week's words or show content that isn't saved |
| Messages (toasts) belong to their screen and disappear when the screen changes | An Undo shown on another screen would act on the wrong thing |
| Device settings (e.g. how long the popup with a right/wrong pair stays) live under their own key `hebrew-practice:settings` (`src/platform/settings.ts`), never in the share link; read-only mode blocks changing them | Older app versions rewrite the main saved data and would drop new fields; settings belong to the device, not to the week's content |

## Design rules (every activity)

| Rule | Why |
|---|---|
| Reuse the tokens in `src/styles.css` (colors, Rubik for UI and English, Noto Sans Hebrew for letters, Noto Sans Arabic for Arabic via `:lang(ar)`, yellow tiles with dark border) | One consistent, calm look |
| Touch targets at least 44px; letter tiles bigger | Kids' fingers are less precise (Apple's minimum is 44pt) |
| Icons and voice before text | Younger kids may not read well yet |
| Home shows only activities with saved content, in registry order (`src/ui/home.ts`). With none: "עוד אין משימות השבוע", a parents' line and one plain "למסך העריכה" button with the pencil icon (not a game card). An activity whose saved content can't be loaded is hidden too (its edit section says "אין תוכן"). In read-only mode: "יש גרסה חדשה של האפליקציה. רעננו את הדף" as a warning banner that stays (the title's `aria-describedby`, so a screen reader hears it), with no cards and no points chip; the pencil stays, so the parent can see the version and the edit screen's read-only banner | The kid never lands in the editor from a card that leads nowhere; the parent has one clear way in; read-only mustn't ask for words it can't save. A new activity after an update shows only on the edit screen (an empty section says "אין תוכן") |
| Every game starts with a Start button | iPhone allows sound and speech only after a tap |
| Every game uses the shared start screen (`startScreen` in `src/plugins/shared/start-screen.ts`; `labels` counts questions instead of words): a round in progress shows "ממשיכים" and, under it, a smaller outlined "↻ מתחילים מהתחלה" (only when resuming, from word 2). Restart does what "לשחק שוב" does — new random order, round points 0, the total kept — with no confirmation and no undo, then focus goes to the speaker. No restart (or skip) button during play. A game may put one control above the Start button (e.g. the direction switch in "איך אומרים?"); the buttons below always belong to it | Kids sometimes want a fresh start; having to leave and come back keeps it from becoming an escape from hard words; losing a round is small and shows at once |
| Mistakes: orange + shake + soft sound, never red | A nudge, not a failure |
| Correct: green + ✓ icon + short sound | Color is never the only signal (color-blind kids) |
| No decoration that does nothing; no "coming soon" items | Distracts and frustrates kids |
| Respect "reduce motion" (already global in `styles.css`) | Accessibility |
| Confirmation dialogs start on the safe button; Escape cancels; the page behind is inert | A quick tap or Enter must not delete anything; focus can't wander behind the dialog |
| After a screen change, focus moves to the new screen's title; inside a game, starting, restarting or playing a round again focuses the speaker button | Keyboard and screen-reader users aren't left on an empty page; the speaker is the first thing to use in a round |
| Screen-reader messages go through `announce()` (`src/ui/dialog.ts`), not new `aria-live` elements | Live regions recreated on every render aren't read aloud |
| Borders of empty slots and inputs use `--line` (at least 3:1 contrast) | Kids must see where letters go |
| Media "play" icon points right even in RTL | Media controls aren't mirrored |
| Save progress after each item; resume where the kid stopped | Kids close apps mid-game |

## Content and the share link

| Rule | Why |
|---|---|
| Store only compact source text (e.g. the word list), never computed state, audio or images | All content travels inside one link |
| Clean pasted text with `normalizeText` (`src/core/unicode.ts`) before validating or storing | The same word copied from different apps must produce identical characters |
| In Hebrew text every apostrophe (', ‘, ’) becomes the Hebrew geresh ׳; the editor allows at most 4 marks per letter, no repeated mark and one geresh. In English the curly ones become ASCII `'`; Arabic marks are never checked by the Hebrew rules (`cleanText` + `toGeresh` per part) | iPhone types curly apostrophes; repeated marks are pasting mistakes that bloat links; a geresh in "don't" is wrong |
| Saved and shared data is re-checked leniently (`deserialize` doesn't apply new editor-only rules) | Words saved before a rule existed must keep working |
| Error messages show invisible characters as a code point (e.g. `U+034F`) | The parent must be able to see what's wrong |
| Use content exactly as the parent typed it (niqqud, final letters) | The parent controls the content |
| Validate in the editor with clear Hebrew messages; block saving on errors | Bad content shouldn't reach the kid |
| Never change the link format without bumping `SHARE_FORMAT_VERSION` | Old links must fail with a friendly message, not break |
| Before releasing an activity, test a real link with a full week of content in WhatsApp | Messaging apps may cut long links |

## Adding a new activity

1. Create `src/plugins/<activity>/` and implement `AssignmentPlugin` (`src/plugins/types.ts`).
2. Register it in `PLUGINS` in `src/plugins/registry.ts`. The home screen, edit screen, saving, clearing and sharing pick it up automatically.
3. Follow `src/plugins/confusing-letters/` as the reference:
   - `parse.ts` — the editor's input format, validation and `deserialize`
   - `index.ts` — the plugin object
   - `preview.ts` — optional "מה הילד יראה" preview on the edit screen (`preview` in the plugin)
4. Use the shared start screen (`src/plugins/shared/start-screen.ts`) for the screen before a round, with `onRestart` doing the same as "לשחק שוב" — so every game can continue or restart a round in the same way.
5. A letter-tile game (hear a word, place its letters) reuses `src/plugins/shared/letter-game/`: `round.ts` (pure logic, no DOM), `progress.ts`, `view.ts` (`mountLetterGame` with options), `word.ts` (word rules). A different kind of game gets its own pure logic file + view.
6. Give its home card and edit section a `data-plugin` attribute (done by the platform) and scope e2e selectors to it — several activities share the same buttons.

| Rule | Why |
|---|---|
| Each activity has its own editor format and its own Save/Clear | Activities are independent; clearing one doesn't touch others |
| Edit sections collapse with a real button (`aria-expanded`); collapsed shows what's saved; a section with an error never collapses | Several activities make a long page; an error must never be hidden |
| Every activity's saved content goes into the share link automatically (`App.sharePayload` loops over `PLUGINS`) | One link carries the whole week |
| A link replaces only the activities it contains, and the question names them (`importedTitles`) | The parent knows what will change; other activities stay |
| Never change an activity's `id` | It's the key in storage and in share links |
| Bump `dataVersion` when the data shape changes; `deserialize` keeps reading old versions | Saved data and old links keep working |
| Add points and save progress in one `ctx.commit(progress, points)` | Points are never counted twice after a reload |
| Words/items order random per round; a new round (restart or "לשחק שוב") never starts with the word just played (`newProgress(keys, rng, notFirst)`), unless it's the only one; never show the answer directly (exceptions, by design: flashcards turn over to the answer; כפל וחילוק shows it after a typed mistake, to be copied) | Real practice, not memorizing positions; a kid who restarts after a hard word mustn't get it straight back (a plain shuffle did that 1 time in N) |

**Required tests for each activity:** editor validation (`parse`), game logic, and `deserialize` of stored/shared data (Vitest in `tests/unit/`), plus one smoke test in `tests/e2e/` that plays one item. Add the new game to `GAMES` in `tests/e2e/restart.spec.ts` (continue/restart on the start screen); a game whose round isn't a random order of saved items (כפל וחילוק) tests the same thing in its own spec. `npm run test:coverage` prints the coverage report (CI uploads it as `coverage-report`); Choose Word's `parse.ts` and `round.ts`, the Quiz's `parse.ts` and Which Letter's `parse.ts` must stay at 95% or more.

**Release:** bump the version in `package.json` (new activity or feature = minor, e.g. 1.0.0 → 1.1.0; fixes = patch), then run the "Manual checks on real phones" list in `README.md`.

## Scrambled Words (מילים מבולגנות) — decisions

| Rule | Why |
|---|---|
| Any number of words from 1 to 20, one per line; 21+ blocked | The parent decides the list size; the cap keeps share links short and guards against pasting a whole text |
| Progress dots for up to 10 words; above that a "4 / 20" counter | Dots for many words don't fit next to the buttons on a small phone |
| Up to 10 letters per word; a word whose letters are all identical is rejected | Tile size; it can't be scrambled |
| One tile = letter + all its marks (niqqud, dagesh, shin/sin dot, geresh) | Niqqud belongs to its letter |
| Tiles never in the correct order, and never the reversed word when another order exists | Reversed is an easy giveaway in RTL |
| Tap places the tile in the next slot; dropping a dragged tile anywhere outside the tray does the same; dropping it back on the tray cancels | One way of placing is clearer for young kids; dropping back lets the kid change their mind |
| Each letter is checked immediately; correct locks, wrong returns to the tray after 0.55 s (0.3 s with reduce motion); taps during that moment are ignored | The owner's choice: instant feedback |
| Identical-looking letters are interchangeable | Fair to the kid |
| Points per word: 0 mistakes = 10, 1–2 = 7, 3+ = 5 | Reward accuracy without punishing; chosen over hints |
| No hint, no skip button, no timer, no extra letters (extra letters are the Confusing Letters activity) | Kept simple; a kid can't get stuck with per-letter feedback |
| After a correct word: say it again, then the next word after 1.6 s (or when the repeat ends; tap skips the wait); skipping or leaving cancels the repeat. The הגדרות time never applies here | Reinforces the spelling; an old word must never play over the next one |
| Answer slots in one row (shrink to fit); letter tray wraps at 5 per row | Slots aren't tapped; tray tiles must stay big |
| Words in Hebrew, Arabic or English, one list may mix them; the word's letters decide its voice, font and direction (`wordLang`, `splitWord` in `letter-game/word.ts`); a word in two scripts is an error. English: one tile per Latin letter, case as typed, slots left to right; no apostrophe ("don't" is an error) | Arabic now, English later, with no setting; an English word is read left to right |
| Arabic: a tile = one letter + up to 3 harakat; only words where every letter but the last is one that never joins the next (ا أ إ آ ٱ د ذ ر ز و ؤ ء ة — `NON_JOINING`), so each letter shows its separate shape on the tile exactly as in the word; other words are an error that names the joining letter | A joining letter looks different on its own tile than inside the word; showing connected shapes would need contextual forms in the slots (possible later) |
| Lists with an Arabic or English word need app 1.14.0 or later: older versions show the whole list as empty (no `dataVersion` bump — the shape is the same, and a bump would hide it from them too) | Same as the flashcards' 21–30 cards |
| No voice for a language on this device: "אין קול ב<שפה> במכשיר הזה" on the start screen (`voiceCheck` in `start-screen.ts`, shared with "איזו אות?"); the word stays silent | A wrong voice teaches a wrong sound |

## Confusing Letters (אותיות מבלבלות) — decisions

Same game and rules as Scrambled Words (shared engine), except:

| Rule | Why |
|---|---|
| Hebrew words only (`checkWord` without `foreign`) | The confusing letters and the sound groups are Hebrew |
| Separate list in its own edit section; each line = the word, then its confusing letters, separated by spaces, commas, periods, `\|`, `;`, `/`, `-` or the maqaf | The parent chooses the confusions per word; any separator a parent might type works |
| Confusing letters shown exactly as typed (niqqud only if typed) | The parent controls the content |
| No limit on confusing letters per word; word + confusing letters ≤ 15 tiles per line, else an error and no saving | The owner's choice; 15 = 3 rows of 5 big tiles on a 360px phone |
| A confusing letter already in the word (same base letter: niqqud ignored, final = regular, שׁ ≠ שׂ but a plain ש equals both, ג ≠ ג׳) or repeated is dropped with a warning | Two identical-looking tiles where only one is right is unfair |
| One letter per token ("קצ" is an error); a niqqud mark alone is an error | Typos must be visible, not silently guessed |
| Preview "מה הילד יראה" with the count (e.g. 7/15) under valid content | The parent sees the tray before saving |
| Wrong tile: the same orange shake + "כמעט! נסו שוב"; then that letter is dimmed (diagonal line, readable text, `aria-disabled`) only for the current slot — every identical-looking tile dims together, and a dimmed tap isn't a mistake | No new symbols or spoken messages to learn; dimming stops repeated guessing without giving the answer away for later slots |
| After the word: if a confusing letter was tried, a card shows the right letter (✓) next to the confusing one crossed out, no text; each confusing letter once, at most 3 pairs | Shows the contrast that's the point of the activity, for kids who can't read yet; 3 pairs fit in one row |
| A popup with a letter pair (or a word pair in Choose Word) stays the time set in הגדרות (1.5 / 3 / 5 / 8 s, default 3), or until the word is said again if that's later; also with reduce motion; a tap still skips; without a pair it's the normal 1.6 s | The kid needs time to look at the pair; nothing else gets slower |
| The right letter is the word letter that sounds alike (groups א/ע/ה, ס/שׂ/צ, כ/ק/ח, ת/ט, ב/ו in `round.ts`), otherwise the letter that was needed | צ tried in כַּעַס must be shown next to ס, not next to כַּ |
| Points 10 / 7 / 5 as in Scrambled Words | One scoring system |
| Tiles at most 54px and a 104px speaker button in this game only (Scrambled Words: tiles up to 64px, 132px speaker) | 15 tiles and the contrast card must fit on a 360×640 screen without scrolling |
| Saved progress is keyed by the full lines (word + letters) | Changing a word's letters starts a fresh round |
| Home card tiles ס / צ | Shows what the activity is about |

## Choose Word (בחרו את המילה) — decisions

A different kind of game (not letter tiles): its own pure logic (`round.ts`) and view, reusing `progress.ts`, scoring, sounds and speech.

| Rule | Why |
|---|---|
| Each line = the correct word first (rightmost), then 1–3 wrong words, same separators as Confusing Letters; 0 or 4+ wrong words is an error | The parent chooses the confusions; the kid chooses between 2 and 4 words |
| One wrong word (2 options) is allowed with a warning — an accepted exception to "never show the answer directly", since after one mistake only the answer is left | The owner's choice: some words have only one real confusion |
| All words shown exactly as typed, niqqud included; a warning when only some words of a line have niqqud | The parent controls the content; mixed niqqud gives the answer away |
| A wrong word identical to the correct one (after `normalizeText`) or repeated is dropped with a warning; words differing only by niqqud are allowed | Two identical options where only one is right is unfair; vowel practice is useful |
| Up to 20 lines and 10 letters per word; one-letter words are fine (nothing is scrambled) | Same limits as the other activities; long words still fit one full-width button |
| Options in random order, never reshuffled after a mistake | Real practice; the kid can find the words they already tried |
| 2 columns (an odd last option centred, same width); 1 full-width column when any option has more than 7 letters (`TWO_COLUMN_MAX_LETTERS`) | Big buttons; long words with niqqud stay readable instead of shrinking |
| Wrong word: orange shake + "כמעט! נסו שוב", then dimmed (diagonal line, `aria-disabled`, "נוסתה" in its label); a dimmed tap isn't a mistake | Same signals as Confusing Letters |
| Option labels "אפשרות N: <word>" | Text-to-speech reads look-alike spellings the same; the number tells them apart |
| After the word: if a wrong word was tried, the correct word (✓) above the tried ones crossed out, no text, for the הגדרות time; otherwise "כל הכבוד!" for 1.6 s. With long words (one column) the card replaces the options while it shows | Shows the contrast, like the letter pair; long words and the card don't both fit 360×640 |
| Points 10 / 7 / 5 as in the other games (3+ mistakes only possible with 4 options) | One scoring system |
| 104px speaker button (compact, as Confusing Letters); option text 28px in two columns (7 wide letters fit), 32px in one | No scrolling or cut-off words on a small phone |
| Saved progress is keyed by the full lines (word + wrong words) | Changing a line starts a fresh round |
| Home card tiles כַּעַס / קַעַס | Shows what the activity is about |

## How do you say? (איך אומרים?) — decisions

Flashcards for words in another language, in two directions. A different kind of game: its own pure logic (`round.ts`, with its own progress that adds the repeated cards) and view, reusing `progress.ts` (order and fingerprint), `text.ts`, sounds, speech and the start screen.

| Rule | Why |
|---|---|
| One activity for every foreign language (`id: flashcards`); title "איך אומרים?", home card tiles אבא / ? | Arabic now, English later; a fixed foreign tile would mislead when the list is in the other language |
| Each line: Hebrew `\|` the foreign word in its own letters `\|` its reading in Hebrew letters (optional). Only `\|` separates; `/`, `-` and the maqaf belong to words. Up to 30 lines in the editor (more than the other activities; saved and shared lists are checked only against a safety cap of 100, `STORED_MAX_CARDS`, so a later raise loads in this version), 20 characters per part (spaces and a note in parentheses count, marks don't) | The voice needs the real spelling; a vocabulary list is longer than a spelling list (a typical full week of all four activities with 30 cards is about a 7.7k-character link; with every activity at its limits, 15–22k); the kid reads Hebrew letters; "ילד קטן / תינוק" must stay one part |
| Lists of 21–30 cards need app 1.7.0 or later: 1.6.x enforced 20 when loading and shows such a list as empty (its share link skips it) | 1.6.x checked the editor limit on stored data too; from 1.7.0 only the safety cap applies |
| The foreign word's letters decide the voice: Arabic letters → Arabic, Latin letters → English. Hebrew letters, both scripts, or no letters there are errors | No setting for the parent. Known limit: another Latin-script language (e.g. French) needs a language tag in the data and a `dataVersion` bump, not a new guess |
| Back of the card: the reading in Hebrew letters when given, else the foreign word itself. English under its reading is also shown small; Arabic script never is when a reading exists | The owner's choice: young kids can't read Arabic letters; older kids benefit from seeing English spelling |
| Front: the Hebrew word (spoken in Hebrew), a note in parentheses shown smaller and not spoken, and "איך אומרים ב<שפה>?" | Voice before text; with mixed lists the kid must know which language is asked |
| Tapping the front turns the card (CSS animation only — never wait for `transitionend`, which reduce motion never fires) and speaks the foreign word; tapping the back says it again, never turns back | Instant with reduce motion; no endless flipping |
| Then "ידעתי ✓" (green) or "עוד לא ↻" (neutral, never orange — it isn't a mistake), both 64px | Self-check; the colors keep their meaning across games |
| Every first-pass card gives 5 points whatever the answer; "עוד לא" cards come back once at the end for 0 points | Points must never reward saying "ידעתי"; repeats must not double the points |
| No voice for the language on this device: no speaker button on the back and a line on the start screen | The kid often plays on another phone than the one the words were typed on |
| Saved progress is keyed by the full lines | Changing a card starts a fresh round |
| Progress dots only when every card repeated would still fit (5 cards or fewer, `order.length × 2 ≤ MAX_DOTS`), else the "4 / 20" counter; the home bar counts the repeated cards | The indicator never switches in the middle of a round; the bar is full only when the round is |
| After "ידעתי" the next word waits 0.45 s (`NEXT_WORD_PAUSE_MS`) | The "correct" sound and the word don't play over each other |
| Two directions, switched by the kid above the Start button (`direction.ts`): "מעברית" (א ← ?, the default: Hebrew first) and "לעברית" (? ← א: the foreign word first). Two 64px buttons with `aria-pressed`, a picture before the label; a tap says it ("מעברית לערבית"; with mixed languages just "מעברית" / "לעברית") | One word list, typed once, practised both ways; the parent doesn't choose, since a device setting wouldn't reach the kid's phone and a data field would need a `dataVersion` bump |
| The last direction played is remembered on the device (with the progress, never in the share link); each direction keeps its own round; read-only mode disables the switch | The kid continues where they stopped; switching never throws away the other round |
| Saved progress keeps the "מעברית" round at the top level exactly as 1.7 saved it; `dir`, `rev` (the "לעברית" round) and `finished` are extra fields. 1.7 keeps them while it continues a round and drops them when it starts a new one (known limit: no points are lost, only the other round, the ✓ marks and the direction) | Saved progress keeps working in both versions |
| "לעברית" on a phone without that voice: a card with no Hebrew-letter reading shows only foreign script, silently; the start screen says how many ("בכיוון הזה N מילים בלי קול ובלי קריאה בעברית"), in one compact block with the missing voices and focus goes to the card | A young kid can't read Arabic letters; the parent can add readings or a voice |
| "לעברית": front = the foreign side as the "מעברית" back shows it (reading big, English spelling small, Arabic script never with a reading), spoken in the foreign language, with "מה זה בעברית?"; back = the Hebrew big, spoken in Hebrew, its note small and not spoken, the foreign side small on top | Hearing the foreign word is the task; the pair is seen together |
| Both directions give the same points (5 per first-pass card), so playing both earns twice | Twice the work, like "לשחק שוב"; nothing rewards the easier direction (recognising, "לעברית") |
| A ✓ on a direction's switch once a round in it is finished (for these cards) | A quiet hint to try the other direction |

## Quiz (חידון) — decisions

Multiple-choice questions. A different kind of game: its own parser and view; the answer logic is Choose Word's (`choose-word/round.ts`: `createChoiceRound`, `choose`), with progress, scoring, sounds, speech and the start screen shared.

| Rule | Why |
|---|---|
| Pasted as on a worksheet: a question on its own line (numbering like "1." removed, but not a number such as "3.14"), then its answers on lines that start with a label `א.` / `א)` / `א׳` / `(א)`, all on one line or one per line; labels are found only in order (א, ב, ג, ד, and ה/ו so a 5th answer is an error instead of joining answer ד), so a letter like "ג." inside an answer stays text; a geresh label needs a space after it (ג׳ירפה starts a question); a new "א." after answers means a question is missing | Parents copy questions from school material; no reformatting |
| The correct answer is marked with `*` at its end (or start); exactly one per question, else an error | The worksheet doesn't mark it; one character is the least to add |
| 2–4 answers per question (true/false allowed); 5+, an empty or a repeated answer is an error | Two identical answers where only one is right is unfair |
| Up to 30 questions in the editor; stored and shared data only against a safety cap of 100 (`STORED_MAX_QUESTIONS`), like the flashcards | A test has more questions than a spelling list; a later raise must load in this version |
| Question up to 100 characters, answer up to 30 (spaces count, marks don't); Hebrew letters, digits and punctuation only — a Latin or Arabic letter is an error pointing to "איך אומרים?"; control characters and stray niqqud are errors | The longest question with 4 of the longest answers fits 360×640 without scrolling, also in the widest letters (e2e test); everything is read by the Hebrew voice, which must never read a foreign word |
| Text is cleaned with `cleanText`, and `quizText` decides each apostrophe: right after a Hebrew letter it's a geresh (ג׳ירפה, א׳), unless it closes a quote opened before the word; a quote mark ('פוליס') stays ASCII `'` | Worksheets quote with single apostrophes; turning those into a geresh reported "geresh without a letter" |
| Stored as typed: `{ q, a, c }` with the answers in the parent's order and `c` the correct index; the editor text after saving is renumbered "1." and the answers put on one line | The editor shows what was typed; the game shuffles |
| Questions in random order per round (shared progress); answers shuffled per question, never reshuffled after a mistake, shown with the letters א–ד in their new order | Real practice; a known limit: answers like "כל התשובות נכונות" or "א׳ וב׳" lose their meaning when shuffled |
| A new question speaks only the question; the speaker button (64px, next to the question) reads the question and then every answer with its letter, in the order shown. It is disabled while the right answer is celebrated | A full reading every time is long for kids who read; the speaker must never read the next question over the celebration |
| Wrong answer: orange shake + "כמעט! נסו שוב", then dimmed (`aria-disabled`, "נוסתה"); a dimmed tap isn't a mistake. Labels "תשובה א: …" | Same signals as Choose Word |
| After the right answer: the answers stay (right one green ✓, tried ones dimmed), with "+N כל הכבוד!" in the message line as a tap-to-skip button; the right answer is said again; it stays the הגדרות time if a wrong answer was tried, else 1.6 s | The kid sees the right answer next to the question; one popup timing rule for all games |
| Points 10 / 7 / 5 as in the other games | One scoring system |
| Saved progress is keyed by each full question (question, answers and the correct one) | Changing a question starts a fresh round |
| Home card tiles א / ב / ג; the edit screen counts "שאלות" (`countLabel`) | Shows it's multiple choice; "מילים" would be wrong |

## Which letter? (איזו אות?) — decisions

Hear a letter, tap it among 2–4 big letters. Any of the app's languages: Hebrew, Arabic or English. Its own parser (`letters/parse.ts`); the game is Choose Word's screen and round logic (`mountChooseGame` with `ChooseViewOptions`: the voice's language and text per item, "אות" labels, the `letters` class).

| Rule | Why |
|---|---|
| One activity for every language (`id: letters`); the letters decide the voice (Hebrew letters → Hebrew, Arabic → Arabic, Latin → English); a line with two scripts is an error; lines in different languages may share a list | Arabic now, English later, with no setting; a voice must never read another language's letter |
| Each line = the right letter first, then 1–3 wrong letters, the same separators as Choose Word; then optionally, in one pair of parentheses at the end, what the voice says (the letter's name, same language, up to 20 characters) — otherwise the letter itself is spoken | A device voice reads a name ("ذال", "bee") reliably, a lone letter not always; the parent picks the confusions (د/ذ, b/d) |
| One letter per option: a Hebrew tile (letter + niqqud + geresh), an Arabic letter with up to 3 harakat (no tatweel, lam-alef is two letters), or one Latin letter; case matters (B ≠ b) | Letters, not syllables or words; Hebrew niqqud keeps vowel practice possible |
| Duplicates and the 2-option and mixed-niqqud warnings as in Choose Word | Same fairness rules |
| Up to 20 lines in the editor; stored and shared data only against a safety cap of 100 (`STORED_MAX_LETTERS`) | Like the flashcards: a later raise must load in this version |
| Stored as `{ l, w, s? }` per line | Short keys keep the share link short |
| Options in two columns, letters 52px in 92px-tall buttons; the speaker 104px (compact) | Big targets for young kids; 4 options and the contrast card fit 360×640 |
| No voice for a language on this device: "אין קול ב<שפה> במכשיר הזה" on the start screen; the game still runs (silent) | The kid often plays on another phone than the one the letters were typed on |
| Saved progress is keyed by the full lines | Changing a line starts a fresh round |
| Home card tiles ב / כ; the edit screen counts "אותיות" | Shows it's about letters |

## Multiplication and division (כפל וחילוק) — decisions

Facts up to 10 × 10. A different kind of game: the app builds the questions. Pure logic in `facts.ts` (facts, hints, wrong answers) and `round.ts` (what the kid knows, which questions a round asks); its own view, with the start screen, scoring, sounds, speech and the Quiz's top layout shared.

| Rule | Why |
|---|---|
| The parent types only the tables (1–10) in learning order, e.g. `2, 10, 5`; anything else, also `2-5`, is an error. Stored as `{ tables }` | Nothing to prepare each week; a range typed with "-" must not silently become two tables |
| 6×8 and 8×6 are one fact (`factKey`); a fact shared by two tables belongs to the first. `a × b` means `a` groups of `b` | 55 facts instead of 100; learning one is learning both |
| Order inside a table: 1–5 groups, 10, then 6, 9, 7, 8 (`GROUPS_ORDER`) | Starts from adding (3×4 = 4+4+4), which the kid already does; the later ones are built from known ones (6×8 = 5×8 + 8) |
| Each fact climbs: 4 answers with a picture and a hint → 4 answers without → typing → division → review of both. A step up needs an answer without a mistake; a mistake goes one step back (from division or review: back to typing) | Choosing introduces a fact, recalling makes it stick (the plan agreed with the owner); one ladder is easy to follow |
| Division opens only in a round after the fact was typed correctly, and shows as a triangle with a missing number; division is written `48 : 6` | Division is the same fact seen from the other side; `:` is how Israeli schools write it |
| A round is 10 questions: up to 7 about known facts, the rest about the first 3 facts not known yet, never the same fact twice in a row. With nothing known, the same 3 facts repeat | Few new facts among known ones; a beginner needs fewer facts, more often. The numbers are judgment, not research |
| Wrong answers are real mistakes: one group more or less, or adding instead of multiplying (3×4 → 7) | Far-off numbers can be ruled out without knowing the answer |
| Choosing wrong: the usual orange shake and dimming, and the picture appears. Typing wrong: the picture and the answer appear, and the kid types it; that counts as one mistake | A kid can't get stuck on a number pad; typing the right answer is the practice |
| A missed fact comes back 3 questions later (2 near the end) instead of the round's last question | Seen again soon, but not from immediate memory; the round never gets longer |
| Own number pad, 48px keys, with a ✓ key; typed digits don't redraw the screen | The phone keyboard would cover the exercise; checking automatically would give away the number of digits |
| The space for the picture is always kept (`.mul-help`) | Buttons must not move under the kid's finger |
| What the kid knows (`levels`, in the saved progress) is kept across rounds, restarts and changes of the tables; "ניקוי" removes it (with undo). It never goes into the share link | Months of practice must survive adding a table; it belongs to the kid's device |
| The home card shows known facts ("יודעים 3 מתוך 19 תרגילים"), not the round | The parent sees real progress |
| No timer | Speed only after accuracy |
| Points 10 / 7 / 5 and the popup time as in the other games | One scoring system |

## Short share link — decisions

| Rule | Why |
|---|---|
| The app talks to a shortener only through `ShortenerProvider` (`src/platform/shortener.ts`). The app's provider (`viaServer`) posts `{ url, expiresAt }` to `/api/shorten`; the function (`handleShorten` in `src/platform/shorten-server.ts`) calls the service. `createService` in `src/platform/shorteners/service.ts` picks the service for both, now tny.lv (`tny-lv.ts`) | Switching services is one new provider and one line, without touching the screens or the function |
| The function shortens only this site's own share links: https, the request's own host (from the request URL), the home page `/`, a hash starting with `#import=<SHARE_FORMAT_VERSION>.`, at most 64k characters, an expiry in the future and at most 31 days away (`MAX_EXPIRY_DAYS`); a POST whose `Origin` is another site gets 403; the app checks the answer again (https, the service's own link) | Nobody can use the function to hide other links behind the service or get it blocked there, and a bad answer never reaches the parent's message |
| The function waits at most 6 s for the service (`SERVICE_TIMEOUT_MS`); the app waits 8 s. It doesn't listen to `request.signal` | Room for a cold start, so a slow success isn't lost; some Node adapters fire `request.signal` once the body is read, which would abort every call |
| Imports in the function's files (`api/`, `shorten-server.ts`, `shorteners/service.ts`, `tny-lv.ts`) end in `.js` or are `import type` only | Vercel runs the function as an ES module without bundling, and Node needs the extension |
| tny.lv has no public API: the provider reads the nonce from its home page and posts what its web form posts (`POST /?ajax=1`, `af_expiry_ts` in Unix seconds), with the page's cookies and the form's AJAX headers (`X-Requested-With`, `Origin`, `Referer`), reusing them and fetching fresh ones once when they stop working | Undocumented, so it can break; the full link keeps working when it does |
| On failure the function logs one line, `shorten failed: <reason>` (HTTP status and the service's `status`/`code`/`message`, with anything link-like in `message` replaced by `<link>`), never the link | The reason must show in Vercel → Logs; the link carries the week's words, and YOURLS can quote it ("<url> already exists") |
| Requests to tny.lv say what they are (`User-Agent: Balagan-shortener/1.0 (+repo URL)`), never pretend to be a browser | Node's bare `node` is often filtered; if the service blocks automated use anyway, that's its call — ask adminForge rather than disguise it |
| Only an https link on the service's own host is accepted from the service's answer | A broken or hostile answer must not put another site's link in the parent's message |
| The link sent to the service gets `?s=<time in base 36>` (`uniqueLink`; the app ignores the query), and a "fail" answer is never used | Services return the existing short link for a link they already have, with its old expiry; every request must make a new link so the date shown is true |
| A short link finishing after the parent left the edit screen is dropped; a ready link within an hour of expiring is not shared ("הקישור הקצר כבר לא בתוקף") | Messages belong to their screen; a screen left open for days must not share a dead link |
| The short link expires 7 days after it is made (`SHORT_LINK_DAYS`), or the number of days the parent types above the button: a whole number from 1 to 30 (`MAX_SHORT_LINK_DAYS`), else an orange message and no link. The number isn't saved; it is 7 again when the edit screen opens. The screen shows the date and time the link stops working, not "7 days" | Weekly content, so 7 fits most weeks (the owner wanted to change it when needed); a forwarded message must still say when the link dies |
| Changing the number of days drops a short link already made ("מספר הימים השתנה — צרו קישור קצר חדש."); the number can't change while a link is being made | A link keeps the expiry it was made with; sharing it after the change would be misleading |
| Under "שיתוף קישור", one button in two taps: "יצירת קישור קצר" → "שיתוף הקישור הקצר". While waiting it says "יוצרים קישור…" (`aria-disabled`, taps ignored), gives up after 8 s; a failure says so in orange with "לנסות שוב" | iPhone opens the share sheet only straight from a tap, not after a network wait; one changing button instead of a second button that is dead until the first is used |
| Before sharing, the short link is compared with the full link of what is saved now; if they differ: "התוכן השתנה — צרו קישור קצר חדש." | Saving doesn't re-render the screen; a stale short link would load last week's content |
| The short link and its state live in memory only, never saved | Nothing new in storage or in the share link |
| A short link pasted into the Import box gets a message asking for the full link | The app can't follow the redirect (another site), and opening it removes the hash from the address bar |
| The full-link button stays first and unchanged | The Import box needs it; it works with no network service |

## Niqqud helper (הוספת ניקוד) — decisions

A parent-only tool on the edit screen, not an activity: plain words in, Dicta's niqqud suggestions out, copied by the parent into any activity.

| Rule | Why |
|---|---|
| Its own panel first on the edit screen, not inside an activity; its text is never saved, isn't in the share link and doesn't count as unsaved changes | It's the first step of typing the week's words; four copies in the activities would suggest "insert here" |
| One plain word per line, Hebrew letters and geresh only, up to 20 words (`parseNakdanInput`); niqqud typed anyway is removed before sending | Dicta offers all its options only for a bare word; the same cap as a word list |
| The browser posts to Dicta itself (`NAKDAN_URL` in `src/platform/nakdan.ts`) as `text/plain`, with no cookies, no referrer and no cache; no server function | Dicta answers no CORS preflight but lets the browser read a plain POST's answer (tested from the live site, Nov 2026); no server code to run |
| Dicta has no documented API: the request posts what its site posts; the URL lives in one constant | It has changed before (2-0, 5-1, u1-0); if it breaks, only that file changes |
| The panel says the words go to Dicta, next to the button; nothing is sent before the tap | The parent decides what leaves the phone |
| Options per word, best first, at most 4 (`wordOptions`): Dicta's level order, "\|" prefix markers and the meteg removed, each spelling once, only with niqqud (`MARK_CLASS`, not the maqaf); only options with exactly the letters typed, never a fallback (none left: the word stays as typed); forms marked Tanakh-only or poetry-only are dropped unless nothing else is left | Dicta returns many grammar readings of the same spelling; its answer is untrusted (undocumented endpoint), and a spelling app must never offer another spelling |
| Results in a full-screen sheet (`role="dialog"`, page inert, Escape closes, focus on its title and back to the button); input stays in the page | A textarea in a fixed overlay misbehaves with the iPhone keyboard; 20 rows need their own scroll and a sticky Copy button |
| Each word with 2+ options: a radio group ("מילה N: …", options "אפשרות N: …"), Dicta's pick preselected and marked ✓, 36px (76px tall), two per row, one per row for words over 5 letters (`NK_TWO_COLUMN_MAX_LETTERS`); one option: plain text with ✓; none: the word as typed with an orange note | Look-alike vowels must be readable (26px was too small to see the marks, owner's feedback); colour is never the only signal |
| Busy "מנקדים…", 8 s timeout, offline or failure in orange with "לנסות שוב" (as the short-link button); the answer is kept while the words stay the same, with the choices | No double requests; closing the sheet to check the words loses nothing |
| "העתקה" copies the chosen words, one per line, closes the sheet and shows a toast; if the clipboard refuses, the text is shown selected in the sheet | The parent pastes into whichever activity; copy only, no "insert into activity" (the owner's choice) |

## Not done on purpose (possible later)

"Check at the end" mode for older kids, a quiz mode for flashcards (hear the foreign word, choose the Hebrew meaning), languages other than Arabic and English, parental gate/PIN, hints, skip button, parent voice recordings, timer, distractor letters in Scrambled Words, update prompt, spoken instructions for non-readers, phone vibration, bundling fonts in the project (now loaded from Google Fonts; the service worker caches them on install, best effort).
