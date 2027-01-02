# Audit log

Every feature is built, then audited, then fixed, then pushed. This is the running list: what the audit looked at, what it found, and what was done about it. Bad news is kept in, not tidied away.

Test counts at the last full run: engine 160, browser 127, proxy 16 (plus 68 checks inside the proxy's own suite).

## Weakness panel merge

- Found: the merge conflict sat in `index.html`, where main had switched to `favicon.svg` and the branch still pointed at the old tile. Keeping the branch's line would have brought the old icon back.
- Fixed: conflict resolved in main's favour for the icon; every other line came from the branch.
- Checked: the deployed page served the merged app, and a session was played through on the live site.

## Proxy wiring (no key field)

- Found: with the model on, the app still showed the Gemini key box, and model labels came back from the service in a shape the UI did not recognise.
- Fixed: `gemini.js` defaults `VIVA_PROXY` to the shared service; the key box is hidden; `NS.snapConcept` snaps a returned label onto the known list.
- Checked: the field is gone from the page and the viva runs with no key in the browser.

## Voice

- Found (two): the "read aloud" switch was read once at start, so turning it off mid-session did not stop the reading; and pressing the microphone while a question was being read left the reader talking into the microphone.
- Fixed: the switch is read per question; the microphone cancels any speech before it starts listening.
- Not testable: real audio in and real audio out. There is no machine I can drive that has a working microphone and speakers. The wiring is tested with an injected stand-in (`window.RANKPULSE_VOICE`), which proves the app's side, not the browser's.

## Score ring

- Found: the ring and the grip line were computed in two places, so they could drift apart.
- Fixed: both read `scorecard.summary().grip`. The browser test asserts the two numbers are equal on the summary screen.
- Checked: the small ring appears in the viva and the large one on the summary.

## Study patch

- Found: a patch built from the whole chapter would hand a student the strongest concepts first, which is the opposite of the point.
- Fixed: `patch.js` orders weakest-first and marks each day's task with a `solid` flag when the concept is already secure.
- Checked live: switching the patch from 7 days to 3 days rebuilds the plan on the live site.

## Topic snapping (the model naming the concept)

- Found: the model could label an answer with a concept that was not on the chapter's list, which silently scored the answer against nothing.
- Fixed: the proxy snaps the model's label onto the fixed list for that chapter, and falls back to the best-matching topic rather than inventing one.
- Checked live: three separate calls all came back with a label from the list.

## Quote guard (no quote, no mark)

- Checked: every credited idea must carry a quote that appears character for character in the answer. The proxy checks it, then the app checks it again with the same normalisation (lowercase, punctuation to spaces, whitespace collapsed). A missing quote, a quote under three characters, or a quote that is not in the answer is dropped and the idea is not counted.
- Checked: the truncation paths. Answers are cut at 1500 characters and ideas at 160; every idea in the chapter is a single keyword, well under that, so no idea can be dropped by a silent mismatch.
- Checked live: a real answer came back with four ideas credited, each carrying a quote the student actually said.
- Open finding, not fixed: when the model credits nothing usable, the concept shows a nearly empty bar and a status word with no explanation. The proxy reports how many credits it rejected; the app ignores that number, so "you said little that was right" and "the examiner could not quote you" look the same on screen.
- Open finding, not fixed: the guard only pushes one way. It reliably stops inflation. Nothing stops deflation, where a careful model misses an idea the student clearly said and scores them below what the keyword matcher would have given.

## Long labels in fixed-width controls

- Found: the chapter dropdown cut "Class 10 Science" off at the right edge.
- Fixed: the select reserves room for the arrow, ellipses long labels, shrinks its type under 520px, and the chapter carries a short label (`Life Processes · Class 10`) for the start screen.
- Checked: the browser test now measures every select on the page with canvas `measureText` at three widths and fails if any label overruns its box.

## The viva header and the own-key path

- Found: at 390px the question counter ("QUESTION 2 · FOLLOW-UP") and the End session button each wrapped onto two lines beside the ring, which reads cramped.
- Fixed: the counter and the button each hold one line at phone width, with tighter type and padding. A browser check now counts the rendered lines of both and fails if either wraps, or if the header pushes the page sideways.
- Found: the own-key box was hidden whenever the shared service was present, so a judge whose service call failed had no fallback on the page.
- Fixed: the box is back on the start screen, collapsed, labelled optional, and its fine print now says the shared service runs the viva and a key is only needed if that service is down. Tests cover it both with the service off and with it on.
- Also found: the old stylesheet hard-coded a near-black background on that box, which would have been a dark block on the light theme. The theme's stylesheet already uses the paper colour, so it was a fix by removal.

## Marking survives a failed question call

- Found, in the demo recordings: one failed question-generation call turned the whole model path off, so marking fell back to keywords for the rest of that session. On camera it read as "Model unavailable (...). Continuing with the built-in examiner." and every later answer lost the quotes behind its mark.
- Fixed: questions and marking now carry separate switches. A failed question call flips only the question switch, so the questions fall back to the built-in examiner while marking keeps using the model and keeps its quotes.
- Checked: a new browser check stubs the service so the question route answers 502 and the marking route answers with a credited idea and a quote. It fails if the panel shows no quote, and it checks the status line still tells the student the questions fell back. Suites at this run: engine 98, browser 55, proxy 16.
- Open: if the marking route itself fails, that answer still falls back to the keyword score. That is intended: no partial credit is invented when the service does not answer.

## Accessibility, keyboard and degradation, measured on the live app

- New: `tests/a11y.test.mjs` drives the app and prints numbers instead of impressions: axe-core (WCAG 2.1 A and AA) over the start screen and a session in progress, a keyboard-only run, a run with the speech APIs removed, a throttled run, and direct calls to the proxy's error paths.
- Found: `#transcript` carried an `aria-label` on a plain div with no role, which axe reports as a prohibited attribute. Fixed by giving it `role="log"`. No visual change.
- Found and fixed: the footer line sat at 2.97:1 contrast against the paper background at 11.5px, where AA wants 4.5:1. It now has its own colour, `#6b7078`, which measures 4.57:1 on `#f6f5f0`. Only the footer changed; no other element used that grey for text at that size. Closed: axe reports zero violations on the start screen and on a session in progress.
- Found, cosmetic: `GET /api/viva` answers 404 rather than 405. Nothing depends on it.
- Checked with no defect found: five tab stops on the start screen, each with a visible focus ring; Enter on Start begins a session and focuses the answer box; Enter sends the typed answer; the concept panel reaches "solid" within 3s of an answer on the live app; with `SpeechRecognition` and `speechSynthesis` removed the voice button is hidden and the typed viva works end to end; at 400 kbps and 400 ms latency the start screen is up in 0.5s and the first question lands in 2.0s; bad JSON gets 400, an empty marking request gets 400 "nothing to mark", a slow model gives 504 "the free service was slow and gave up waiting", preflight carries CORS for the Pages origin, and no response carries the key, a stack trace or an internal path.

## The reading voice

- Found: with no Indian English voice on the device, the app took whichever English voice came first in the browser's list, which on Chrome is Google US English, the same voice as the default assistant. A judge would hear the assistant reading the questions out.
- Fixed: the fallback order is deliberate now: en-IN, then en-GB, then en-US, then any other English voice, then the browser's own default. Language tags are compared after normalising Android's underscore form (`en_in`), which the old match missed entirely.
- Fixed: on Android the page does not choose the voice at all. The phone's text-to-speech setting does, and Chrome may ignore the request anyway. The start screen now says that in one line under the read-aloud switch instead of pretending otherwise.
- Checked: four new browser checks with a stubbed `speechSynthesis`: no Indian voice present picks UK English over US; an Indian voice written `en_in` is still chosen; with only US English it still speaks; on an Android user agent the line appears and names text-to-speech. Suites: engine 98, browser 59, proxy 16.
- Open: Chrome ships no en-IN voice on any platform, so on a laptop with no Indian voice installed the app now reads in UK English. A picker for the start screen is built on a branch, waiting for the owner's look.

## The listening cue

- Added: pressing "Answer out loud" now plays a short cue when the microphone is actually live, not when the button is pressed. Two 90 ms sine notes a fourth apart (660 Hz, 880 Hz) with 10 ms fades at both ends, so there is no click.
- Why on `onstart`: `start()` returns before the microphone is up, and on a slow phone that gap is real. A tone at press time would claim the mic was listening when it was not.
- Audio context: created inside the same tap that starts listening, because a browser will not start audio without a gesture. If the context comes back suspended, it is resumed on the next press rather than mid-cue.
- Never over the examiner: the cue is skipped while speech synthesis is speaking. The app already stops the question before listening, so in practice the two never overlap.
- Measured: rendering the cue through an `OfflineAudioContext` gives a peak of -16.5 dBFS and an RMS of -23.7 dBFS across 178 ms of audible sound in a 400 ms window. That is a quiet cue, not a notification.
- Not measured, and cannot be from here: how loud it actually sounds on a phone speaker, and whether Chrome on Android ducks the audio context while recognition runs. Both need a real device; if either turns out bad, the cue should come out rather than ship as something nobody hears.
- Checked: three new browser checks with a stubbed audio context and recogniser: no tone on the press, two notes a fourth apart when the microphone comes up, and no tone while the examiner is speaking. Suites: engine 98, browser 67, proxy 16.

## The start screen, the spoken answer and Skip (2 Jan 2027)

Asked for by the owner, after his team walked through the app as a Class 10 student.

- Found: the start screen carried two things a 15-year-old never touches: the model selector (named "Flash Lite", "Flash — slower, more careful") and the "Using your own Gemini key" field. Both now sit inside one `Advanced` block, closed by default, with the same controls, the same defaults and the same behaviour. What a student sees is the chapter, the read-aloud switch, Start.
- Found: a spoken answer submitted itself the moment the microphone stopped listening, so a misheard word went in with no chance to fix it. The transcript now lands in the answer box, stays editable and waits for Send answer. Nothing auto-submits.
- Added: Skip, beside Send answer. A skipped question is not scored: the turn is marked skipped in the transcript, the concept stays unasked rather than thin, and the examiner moves to the next concept instead of pushing back on nothing. The question counter follows the questions asked, so a skip does not renumber the next one.
- Fixed while checking: `label { display: block }` out-ranked the browser's own `[hidden]` rule, so the "Reading voice" label showed with nothing under it whenever the app hid the picker (one English voice, or Android). `[hidden] { display: none !important; }` now wins.
- Fixed: in the answer row the primary button's own top margin dropped Send below Skip and the microphone; the row lines up now.
- Checked: engine 103, browser 85, proxy 16. New browser checks cover Advanced closed by default and opening onto the model and key, a spoken answer landing in the box unsent, a misheard word fixed by hand and then sent, Skip moving to the next question, Skip not scoring, the counter after a skip, and a session of one skip counting no answered questions. New engine checks cover a skip moving to the next concept and skipping every question ending the session; a browser check reads the request the app sends and finds the skipped turn marked.
- Not testable here: a real microphone. The voice path is driven through an injected stand-in (`window.RANKPULSE_VOICE`), which proves the app's side; the recognition and synthesis themselves are the browser's.
- Found on the live app: with the shared service, a skip first came back as a follow-up on the question nobody answered ("Since you did not explain the cellular movement driving pseudopodia..."). The service reads each turn's answer field, so a skipped turn now travels as `(skipped)` in that field and the model moves to a new topic; probed directly against the service, a `(skipped)` turn returns a question on a different concept. The scorecard never sees the marker: the turn is skipped and nothing is recorded.

## Drawn concepts (2 Jan 2027)

The owner's ask: when the app explains a concept it should also draw it, in six to eight seconds, labelled, in the app's own style, with no model and no network.

- Built: `diagrams.js`, six hand-authored SVGs (one per concept in the chapter), moved by CSS keyframes in `styles.css`. No model, no key, no fetch, no image files: the markup is a string in the file, so there is nothing to load and nothing to wait for.
- Where they appear: (1) in the viva, in an explanation block under the examiner's words, once the answer is scored and the examiner has moved to another concept; the block says what a full answer carries and draws the concept just answered. (2) On the summary, weakest concept first, at most three, with a caption.
- Why not during a question: a drawing of the answer while the question it answers is open is exactly the hint this app refuses to give. So the block is held back when the next question is a follow-up on the same concept, and nothing is drawn before the first answer. Browser checks assert all three: nothing before an answer, nothing beside a same-concept follow-up, the drawing under the explanation once the examiner moves on.
- Labelled from the chapter's own answers: pseudopodia, food vacuole, enzymes; guard cells, stoma, CO₂ in, O₂ out, water vapour out; starch, glucose units, amylase in saliva, sugars (maltose); artery with a thick elastic wall away from the heart, vein with a thin wall and valves back to it; glomerulus filters, useful substances reabsorbed, urine out; xylem, water rises, transpiration pull, roots absorb water.
- Checked: engine 130, browser 95, proxy 16. New checks: every concept has a drawing, every drawing is an svg with a title and at least four labels and fetches nothing, nothing is built for a concept without one, the summary shows at most three drawings, they are animated in CSS, and an empty session draws nothing rather than a placeholder.
- Judgement calls, stated rather than hidden: vein blood is drawn slate rather than red so the picture does not claim the blood is oxygenated; the starch drawing shows one cut and says in the caption that the gut finishes the job; the kidney drawing names the glomerulus and reabsorption but does not invent pressures or molecules it cannot show.
- Not measured: how the movement reads on a real phone at arm's length. The stills were checked at 390 px and at laptop width; motion needs a device.

## Drawings, second pass (2 Jan 2027)

After the owner looked at them: the drawing belongs at the explanation, not only on the summary, and the amoeba was the weakest of the six.

- Moved: the drawing now appears in the viva's explanation block, under the examiner's words, as soon as the answer is scored and the examiner has moved to another concept. The summary drawings stay.
- Held back, on purpose: while a follow-up on the same concept is on screen the block waits, because the picture is the answer. Nothing is drawn before the first answer.
- Amoeba redrawn: the food is never shown loose outside the cell. The vacuole and the food inside it travel together, the pseudopodia are drawn as arms that are always reaching, and the labels are food vacuole, pseudopodia, nucleus and cytoplasm, each true at any frame.
- Leaf: the stoma stays open all cycle (the guards only breathe a pixel), so a still always shows a pore with carbon dioxide going in and oxygen and water vapour coming out.
- Kidney: the capsule is drawn as a cup the tubule leaves from, not a closed circle, with a fuller glomerulus inside it.
- Checked: engine 130, browser 107, proxy 16. New checks: nothing is explained before an answer; a same-concept follow-up does not draw; the drawing appears under the explanation once the examiner moves on, with its labels and its movement; nothing from a finished session is visible on the start screen; the chapter still defaults to Life Processes, Class 10.
- The team's markup point, checked on the live page: the summary, the patch, the drawings and the explanation are all `hidden` until their state exists, and `[hidden]` now beats every author `display` rule. A browser check asserts none of them is visible before a session starts or after one ends.

## The answer box after a turn (2 Jan 2027)

- Question raised from a screenshot: two transcript lines carried the same answer word for word. Checked rather than assumed: the capture script typed the same string twice, so the screenshot was mine, not the app's.
- Verified on the live page: with two different answers, the transcript holds two different lines, and the box is empty after each turn. `renderQuestion` has cleared the box all along; nothing carried over.
- Still, a test now guards it, because a carried-over answer would be a bad bug: the box is empty when the next question loads after a typed answer, after a skipped question (with text left in the box), and after a spoken answer is sent.

## The home dashboard (2 Jan 2027)

- Found: the app had no home. A student landed on "pick a chapter", and when a session ended nothing was kept, so a streak or a plan could only have been invented. The Promise site he sent has a dashboard of sample numbers, which is the one thing he ruled out.
- Built: `progress.js` writes down only what happened - a day with an answer in it, a session ended after at least one answer, the mark each concept got, the patch length - and `dashboard.js` reads it back as a streak, mastery per chapter and subject, one bar per session, and today's plan. The chapter picker and Start the viva stay, one action below the numbers.
- Checked: a first visit shows no numbers at all, in one line. The browser test plays a real session, then reads the streak, the session count, the plan day, the mastery row and the chart bar back off the page and compares them with what was answered. A session ended before any answer leaves every one of them alone, and clearing takes two taps.
- Open, not fixed: one chapter only, so the per-subject figure is a single row. The subject comes from `questions.js` (`subject`, `grade`) and groups correctly as chapters are added, but nothing has been seen with two subjects.
- Open, not fixed: mastery is the latest answer on each concept. A concept answered well a month ago and badly today reads as badly today, which is the point, but a concept answered well and never revisited never decays either.
- Note on screenshots: a full-page headless capture of the home dropped the patch-length chips once (a capture artefact - the element measures and paints correctly in an element-level shot). The live check was done with viewport screenshots instead.
- Found on the live site, after the first push: the home screen's patch-length chips disappeared whenever a session ended with nothing to patch. `app.js` hid the summary's chip row with `document.querySelector('.patch-lengths')`, and the home screen's row is the first element with that class, so the summary's state hid the wrong row. Fixed by scoping the query to `#patch .patch-lengths`, and the browser test now checks the home's chips stay on screen after an empty session (the state that exposed it).

## The study sheet, and controls that do nothing yet (2 Jan 2027)

The owner's team reviewed the app as a judge would. Three points came back: the first screen showed zeroed stats and inactive session controls, and a session left a student with nothing to revise from.

- Fixed, the stats: the home screen no longer shows zeros. That landed with the dashboard: a first visit shows one line and no numbers at all.
- Found, the counters: the summary printed "0 questions, 0 follow-ups." and a ring reading "—" whenever a session ended before anything was answered, which is the state the End button is easiest to reach from. Both are now hidden until there is something to count; the one line that says the session ended before answering anything stays, because it is the truth.
- Found, the viva: the score ring sat in the header reading "—" from the first question, and Skip was on screen before any question existed. The ring now appears with the first mark, and Skip with the first question. While the shared service is writing the first question, the question line says so in one sentence, drawn in CSS so the element itself stays empty.
- Built: `sheet.js` and a **Copy the study sheet** button on the summary. The sheet is the session as plain text: questions and follow-ups, concept grip, each weak concept with the ideas its best answer did not carry and the ideas a full answer needs, the concepts that held up, the ones the examiner never reached, and the patch day by day with dates, then the link to practise again.
- Why it can be trusted: every line comes from the scorecard and the patch. To say what an answer missed, the scorecard now records which ideas the best answer carried (`entry.met`); that is a record, not a mark: the bar, the status and the grip figure are computed exactly as before, and the engine suite checks the marks are unchanged. Where the ideas are not known, the sheet gives the full answer and does not guess which part was missing.
- Clipboard: `navigator.clipboard` first; if the browser refuses it, the sheet is unfolded, selected and offered for a manual copy, with a line saying what to do. Nothing is claimed to be copied unless it was.
- Checked: engine 173, browser 147, proxy 16. New browser checks cover: no score ring before the first answer, Skip only once there is a question, an empty summary with no count and no ring, the sheet appearing with a session, its chapter and day, its counts, what was missing, the patch day by day, one click copying the exact text, a refusing browser getting the text on screen selected, and the box opening at the top with all of its words. New engine checks cover the ideas kept for the sheet and the sheet's own lines, including the empty and all-solid cases.
- Open, not fixed: the sheet is built for the session on screen and not saved, so it is gone once the student starts another session. Saving the last sheet per session in `progress.js` would fix it; it is not in this change.
- Found on the live page while checking the above: the counter kept reading "Question 1" from the session before while the new session's first question was still being written. `startSession` now clears it with the rest of the viva state.
- Found on the live page: with the shared service, the copy button did nothing at all. `navigator.clipboard.writeText` neither resolved nor rejected in that browser (the document was not focused), so the handler waited forever and the student saw a silent button. The promise now gets 1.2 s, then the sheet is unfolded and selected with a line saying the clipboard did not answer. A browser check stubs a clipboard that never settles.
- Note for anyone reading a deploy: GitHub Pages serves these files with a ten-minute cache, so a page loaded soon after a push can pair a new `index.html` with an old `scorecard.js`. That is what made the first live check of the sheet show no "Still missing" lines. Verified again in a browser with an empty cache, and both lines are there.

## Four more chapters (2 Jan 2027)

The owner's ask, after the review: a judge should see more than one chapter, and the dashboard's per-subject figure should have more than one row. Data only, no code path changed.

- Added to `questions.js`: The Fundamental Unit of Life (Class 9 Science), Light: Reflection and Refraction (Class 10 Science), Nationalism in India (Class 10 History), Triangles (Class 9 Mathematics). Six concepts each, in the same shape as Life Processes: the question, the ideas a full answer carries, two follow-ups for a thin answer, one harder question for a strong one.
- Life Processes is untouched, byte for byte: the demo video is being recorded against it. The only line that changed in the file is the export at the bottom.
- Found: the starch follow-up in Life Processes named "absorption", which is not one of that concept's ideas. Harmless, because the follow-up still triggers on "villi", but a dead entry. Left alone while the chapter was frozen for the demo, and deleted once the cut was recorded; the per-chapter check now covers every chapter, with no exception.
- New engine checks: every chapter's concepts are complete, ids are unique, each follow-up names ideas its own concept lists, and every idea can be matched from a good answer through the same tokeniser the app uses (which is what catches an idea nobody could ever say). A whole session is played through each new chapter and every concept has to be reached and come out solid. Two subjects practised gives two subject rows with their own figures.
- New browser checks: the picker offers five chapters, a session on Triangles asks its own question, scores the same way, names its chapter on the study sheet, and the home screen then prints "Science x% · Mathematics y%" with one mastery row per chapter.
- Judgement calls: ideas are words a student would say out loud, not textbook headings, so the keyword score can fill; the congruence rules are listed by their names (SAS, RHS, CPCT) because that is how the chapter names them, and a proof that never says the name reads as thin. No dates are required in the History idea lists, so a student who explains the Rowlatt Act without quoting 1919 still scores.
- Not measured: how the four new chapters mark real student answers. The marks were checked against the app's own reading of the NCERT text, not against a class.
