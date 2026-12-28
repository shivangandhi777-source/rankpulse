# RankPulse

A voice-first oral exam examiner. It asks you a question, you answer, and it pushes back when the answer is thin: why did you assume that, explain the mechanism. At the end it scores the session and turns the concepts you fumbled into a 30-day study patch.

Built solo for **Cosmo Hacks**, Middle & High School division (19 Dec 2026 - 18 Jan 2027).

## Why this exists

You can do a hundred multiple-choice questions and still freeze when someone asks you to explain it out loud. RankPulse is practice for that moment.

## Status

**26 Dec 2026.** The typed viva works, and the weakness panel now fills as you answer: one bar per concept, red, amber or green, from the same answers the examiner already reads. Voice, the score ring and the study patch are still to come.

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

With no key the built-in examiner runs off the question bank in `questions.js`, so the app is never dead in front of a judge. A key of your own is tucked away under "Using your own Gemini key" on the start screen and only swaps the question writer for the model; it stays in the tab for that session and is never saved or committed.

## What is in the repo

- `index.html` - the three screens: start, viva, summary.
- `styles.css` - all the styling, one file, readable at 390px.
- `app.js` - moves the conversation between the page and the examiner, and fills the panel.
- `examiner.js` - the built-in examiner: walks the question bank, pushes back when an answer leaves an idea out. Every turn names the concept it is about.
- `scorecard.js` - the per-concept scorecard the panel reads. No key, no server.
- `gemini.js` - the model-backed examiner. One function, sends the conversation, gets the next question back as JSON.
- `questions.js` - the question bank: one chapter so far (Life Processes, Class 10 Science), each concept with the ideas a good answer contains and the follow-ups for a thin one.
- `tests/` - the engine and the whole page, driven the way a student drives it. See below.
- `.gitignore` - keeps keys and local files out of the repo.

## What works today

- Pick the chapter, start a session, answer question after question.
- Follow-ups when an answer is thin, harder questions when it is strong, and no question repeated in a session.
- The weakness panel fills after every answer, and the summary repeats it with a grip figure and the concepts to revise first.
- Works with no API key at all.

## What does not work yet

- Speaking. It is typed for now; the microphone is next week.
- The study patch built from the panel.
- The score ring and the glowing orb.
- One chapter only.
- The shared proxy: the code path is in `gemini.js` and tested, but `VIVA_PROXY` stays empty until the proxy has the matching route, so the key field is still there (collapsed) for now.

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
