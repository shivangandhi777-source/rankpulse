# The look branch

Nothing here is on `main` and nothing is deployed. The live page still shows the
cream paper screen with no font loaded.

## What this branch does

One page, two looks, switched from the footer or from the URL. He picked both,
so slate is the default and paper stays one tap away:

- slate (default, what loads) - the dark slate from the approved brief: warm ink
  on grey slate, one warm light for the voice, and a score ring that fills and
  carries the colour of the score.
- `?look=paper`, or the Paper button in the footer - the warm exam paper that
  shipped, with the defects below fixed.

Both looks share the same fixes, so the palette is the only thing that differs:

1. **A real face.** Newsreader (display) and Public Sans (text), both SIL OFL,
   both self-hosted woff2 in `fonts/`, both subset to Latin and punctuation,
   two weights each. No font was loaded before, so the logo, the headline and
   every question fell back to the system serif (Times on Windows and Android).
2. **Labels you can read.** The uppercase micro-labels were 10.5px mono. They
   are now 12px in the text face, 12.5px on a phone, and the mono is gone from
   every label (the score digits use tabular figures instead).
3. **The panel only shows what was asked.** Six concepts meant five empty grey
   rows before the first answer, 323 of 844 pixels on a phone. A concept now
   appears when the examiner reaches it, and before that one line says where it
   will be.
4. **The voice is the action on a touch screen.** On a coarse pointer the
   microphone is the full-width primary button and Send answer is the quiet
   fallback. With a mouse, the order stays as it was.
5. The conversation log scrolls with the page on a phone instead of clipping
   the oldest line in half, and focus is a soft halo instead of a hard blue
   rectangle on the whole answer box.

## The slate look

`theme-slate.css`, scoped entirely to `html[data-look="slate"]`. It is a
repaint: no control, no behaviour and no screen changes. The orb lives inside
the voice button - a warm core that breathes while the microphone is open - and
the ring fills over 700ms with a soft glow in the colour of the score.

## The font candidates

`?font=newsreader` (default), `?font=literata`, `?font=spectral`. The two losing
pairs are in `fonts/` on this branch only; they go when the pair is picked.
