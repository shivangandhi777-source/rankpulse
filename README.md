# RankPulse

A voice-first oral exam examiner. It asks you a question, you answer, and it pushes back when the answer is thin: why did you assume that, explain the mechanism. At the end it scores the session and turns the concepts you fumbled into a 30-day study patch.

Built solo for **Cosmo Hacks**, Middle & High School division (19 Dec 2026 - 18 Jan 2027).

## Why this exists

You can do a hundred multiple-choice questions and still freeze when someone asks you to explain it out loud. RankPulse is practice for that moment.

## Status

**28 Dec 2026.** The viva speaks and listens: it reads the question out loud, you answer out loud, and the words land in the box. The questions come from a shared service so no student needs a key, and the weakness panel fills as you answer: one bar per concept, red, amber or green, from the same answers the examiner already reads, and a score ring that fills as you go. The study patch is built from the same scorecard, and the home dashboard reads the saved answers back as a streak, mastery and a plan for today.

What has to work on demo day:

1. It asks a real question about the chapter you chose.
2. It hears your spoken answer and asks a follow-up about what you actually said.
3. It scores the session and names the concepts you missed.
4. It prints a 30-day patch built from those concepts.

Everything else is decoration.

## The weakness panel

One bar per concept, filled after every answer:

- **Solid** - your first answer carried most of the ideas that concept needs.
- **Getting there** - the ideas only turned up after the examiner pushed back. A bar is never green when it took a follow-up to get there.
- **Thin** - ideas still missing when the session moved on.

The bar length is the share of the concept's ideas you actually said, and the state is written next to it, so the panel never leans on colour alone. It needs no API key: every answer is checked against the ideas in `questions.js`, whichever examiner asked the question.

## Run it

Open `index.html` in a browser. That is the whole install: no build step, no server, no dependencies.

It also runs from a plain file, so double-clicking `index.html` on Windows works. For the microphone later, browsers only allow it on `https` or `localhost`, so the hosted link or a local server will be needed from week 2.

Nothing to set up: the questions come from a small shared service that holds one key, so no student makes an account or pastes anything. It is the same function Paper Forge uses, with fixed caps, and it cannot be handed a prompt or a model of your own. If it is busy, or the browser is offline, the built-in examiner runs off the question bank in `questions.js`, so the app is never dead in front of a judge. A key of your own still works, tucked away under **Advanced**, for anyone who wants the model without the service. The start screen asks a student for one thing, the chapter; the model and the key are behind that toggle, closed by default.

## What is in the repo

- `index.html` - the three screens: start, viva, summary.
- `styles.css` - all the styling, one file, readable at 390px.
- `app.js` - moves the conversation between the page and the examiner, and fills the panel.
- `examiner.js` - the built-in examiner: walks the question bank, pushes back when an answer leaves an idea out. Every turn names the concept it is about.
- `scorecard.js` - the per-concept scorecard the panel reads. No key, no server.
- `voice.js` - the browser's own speech synthesis and speech recognition, with a typed fallback where a browser has neither. No service, no key.
- `diagrams.js` - six hand-built SVG drawings, one per concept, moved by CSS. No model, no key, no network; nothing to wait for.
- `gemini.js` - the model-backed examiner. One function, sends the conversation, gets the next question back as JSON.
- `questions.js` - the question bank: five chapters across three subjects (Science, History, Mathematics), each concept with the ideas a good answer contains and the follow-ups for a thin one. Life Processes (Class 10 Science) is the one the demo runs on.
- `sheet.js` - the session as plain text: the concepts that came out thin, what each answer missed, and the patch day by day. Built from the scorecard and the patch, so it cannot say anything the session did not.
- `progress.js` - what the dashboard remembers between visits: the days with an answer in them, each session that got one, the mark on each concept, and the patch length. `localStorage` only, no account.
- `dashboard.js` - the home screen: streak, today's plan, mastery per chapter and subject, one bar per session.
- `tests/` - the engine and the whole page, driven the way a student drives it. See below.
- `.gitignore` - keeps keys and local files out of the repo.

## The home dashboard

The page opens on what your answers add up to, and picking a chapter is one action from it.

- **Streak** - the days in a row with at least one answer. A day with nothing answered yet does not break a run that reached yesterday.
- **Mastery** - your latest answer on each concept, solid counting whole and getting there half, over the concepts you have reached, per chapter and per subject.
- **Today's plan** - three short things on the concepts you lost, weakest first, laid out along the patch length you pick (1, 3, 7, 14 or 30 days). Day 1 is the day the session that found them ended.
- **Progress** - one bar per session you ended, as tall as the grip you scored.

Nothing here is a sample. A first visit shows no numbers at all: one line says they fill in from the answers you give, and nothing moves until you answer something. Everything is kept in this browser, in `localStorage`, with no account and no server; where a browser keeps nothing (private mode), the page says so rather than pretending. **Saved on this device**, at the bottom of the dashboard, shows what is kept and clears it in two taps.

## What works today

- The home screen shows what your own answers add up to: streak, mastery, one bar per session and today's plan. Pick a chapter and start a session from there, then answer question after question.
- Follow-ups when an answer is thin, harder questions when it is strong, and no question repeated in a session.
- The weakness panel fills after every answer, and the summary repeats it with a grip figure and the concepts to revise first.
- Works with no API key at all, and with no key field to fill in.
- A score ring: the session score forms as you answer, top right of the viva, and lands big on the summary. It is the same figure as the grip line, from the same scorecard.
- Reads each question out loud, and hears the answer: press "Answer out loud", speak, and the words land in the answer box, editable, waiting for Send answer. Nothing is sent on its own, so a misheard word is fixed before it is scored. A switch turns the reading out loud off.
- Skip: a question you cannot answer moves on without being scored. The concept stays unasked, not thin, and the panel says so.
- A study sheet: one click on the summary copies the whole session as plain text, the concepts that came out thin, what each answer missed, and the patch day by day with its dates. If the browser will not use the clipboard, the same words sit under **Read it here**, selected, so they can still be copied by hand.
- Drawn concepts: once an answer is scored and the examiner moves on, the concept just answered is explained under the question, with its drawing. The summary repeats them, weakest first. Six of them, hand-drawn in SVG: no model, no key, no network, eight seconds, looping. Nothing is drawn while the question it answers is still open, and a follow-up on the same concept keeps the drawing back: a picture of the answer mid-question would be the hint this app refuses to give.
- Typing still works everywhere, and a browser with no microphone gets no microphone button.

## What does not work yet

- The glowing orb while listening.
- Five chapters, three subjects, and the marks on the four new ones have not been through a real class yet. The idea lists are the app's own reading of the NCERT text.
- Drawings exist for the six Life Processes concepts only; a concept from another chapter is explained in words and has no picture.
- Nothing, for the typed viva: it is live end to end.

## Audits

Every feature is audited after it is built, and the findings are kept, including the ones still open. See [AUDITS.md](AUDITS.md).

## Tests

```bash
node tests/engine.test.js          # the examiner and the scorecard, no browser
python3 -m http.server 8099        # then, in another shell:
node tests/browser.test.mjs        # the whole app, clicked through in headless Chrome
node tests/proxy.test.mjs          # the model path against a stand-in proxy
```

The browser tests write screenshots to `tests/shots/`.

## Built with AI

Written with heavy AI assistance, with the design decisions, testing and the demo done by hand. I can explain every part of it.

## Licence

MIT, added with the source.
