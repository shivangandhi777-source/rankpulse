# RankPulse

A voice-first oral exam examiner. It asks you a question, you answer, and it pushes back when the answer is thin: why did you assume that, explain the mechanism. At the end it scores the session and turns the concepts you fumbled into a 30-day study patch.

Built solo for **Cosmo Hacks**, Middle & High School division (19 Dec 2026 - 18 Jan 2027).

## Why this exists

You can do a hundred multiple-choice questions and still freeze when someone asks you to explain it out loud. RankPulse is practice for that moment.

## Status

**Day 2 of the build (20 Dec 2026).** The typed viva works: you answer, and the examiner comes back with a follow-up about what you actually said. Voice comes next week.

What has to work on demo day:

1. It asks a real question about the chapter you chose.
2. It hears your spoken answer and asks a follow-up about what you actually said.
3. It scores the session and names the concepts you missed.
4. It prints a 30-day patch built from those concepts.

Everything else is decoration.

## Run it

Open `index.html` in a browser. That is the whole install: no build step, no server, no dependencies.

It also runs from a plain file, so double-clicking `index.html` on Windows works. For the microphone later, browsers only allow it on `https` or `localhost`, so the hosted link or a local server will be needed from week 2.

You can paste a Gemini API key on the start screen. With a key, the model writes the questions. Without one, the built-in examiner runs off the question bank in `questions.js`, so the app is never dead in front of a judge. The key stays in the tab for that session and is never saved or committed.

## What is in the repo

- `index.html` - the three screens: start, viva, summary.
- `styles.css` - all the styling, one file, readable at 390px.
- `app.js` - moves the conversation between the page and the examiner.
- `examiner.js` - the built-in examiner: walks the question bank, pushes back when an answer leaves an idea out.
- `gemini.js` - the model-backed examiner. One function, sends the conversation, gets the next question back as JSON.
- `questions.js` - the question bank: one chapter so far (Life Processes, Class 10 Science), each concept with the ideas a good answer contains and the follow-ups for a thin one.
- `.gitignore` - keeps keys and local files out of the repo.

## What works today

- Pick the chapter, start a session, answer question after question.
- Follow-ups when an answer is thin, harder questions when it is strong, and no question repeated in a session.
- A session ends with a count of questions and follow-ups.
- Works with no API key at all.

## What does not work yet

- Speaking. It is typed for now; the microphone is next week.
- Scoring and the 30-day patch (day 4 and 5 of the plan).
- One chapter only.

## Built with AI

Written with heavy AI assistance, with the design decisions, testing and the demo done by hand. I can explain every part of it.

## Licence

MIT, added with the source.
