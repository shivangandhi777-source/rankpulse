# RankPulse

A voice-first oral exam examiner. It asks you a question, you answer out loud, and it pushes back when the answer is thin: why did you assume that, explain the mechanism. At the end it scores the session and turns the concepts you fumbled into a 30-day study patch.

Built solo for **Cosmo Hacks**, Middle & High School division (19 Dec 2026 - 18 Jan 2027).

## Why this exists

You can do a hundred multiple-choice questions and still freeze when someone asks you to explain it out loud. RankPulse is practice for that moment.

## Status

**Day 1 of the build (19 Dec 2026).** The repository was created inside the hackathon build window. The app itself is not written yet. The build follows a 31-day plan: typed examiner first, then live voice, then scoring and the 30-day patch, then the submission.

What has to work on demo day:

1. It asks a real question about the chapter you chose.
2. It hears your spoken answer and asks a follow-up about what you actually said.
3. It scores the session and names the concepts you missed.
4. It prints a 30-day patch built from those concepts.

Everything else is decoration.

## How it will run

Static files in a browser. No server, no database, nothing to deploy but HTML, CSS and JavaScript. GitHub Pages for hosting, Gemini free tier for the examiner.

You paste your own Gemini API key into the app. It is held in the browser for that session and never committed. The repo contains no keys, and `.gitignore` is set up to keep it that way.

## What works today

- Nothing yet. Day 1 is the repository and this README.

## What does not work yet

- Everything above. It is day 1 of 31.

## Built with AI

Written with heavy AI assistance, with the design decisions, testing and the demo done by hand. I can explain every part of it.

## Licence

MIT, added with the source.
