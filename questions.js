/*
 * questions.js - the offline question bank.
 *
 * One chapter to start (the plan says: pick one chapter and do it well).
 * Each concept carries the question, the ideas a good answer contains,
 * and the follow-ups to use when an answer skips one of them.
 * The local engine in examiner.js reads this when there is no API key.
 */
(function (root) {
  'use strict';

  var LIFE_PROCESSES = {
    id: 'life-processes',
    title: 'Life Processes (Class 10 Science)',
    short: 'Life Processes · Class 10',   // what the start screen fits
    subject: 'Science',                  // the dashboard groups chapters by this
    grade: 'Class 10',
    concepts: [
      {
        id: 'amoeba-nutrition',
        concept: 'Nutrition in Amoeba',
        question: 'How does an Amoeba take in food, and how is that different from how you digest a meal?',
        ideas: ['pseudopodia', 'vacuole', 'intracellular', 'engulf'],
        followups: [
          {
            missing: ['vacuole', 'intracellular'],
            ask: 'You said it takes the food in. Where does the digestion actually happen once the food is inside, and why can an Amoeba do it that way when you cannot?'
          },
          {
            missing: ['pseudopodia', 'engulf'],
            ask: 'What part of the Amoeba actually reaches around the food, and what does that tell you about how it moves?'
          }
        ],
        harder: 'Amoeba digests inside a vacuole and you digest outside your cells. Which one gives a faster supply of nutrients per gram of food, and why?'
      },
      {
        id: 'leaf-gas-exchange',
        concept: 'Gas exchange in a leaf',
        question: 'A plant has no lungs and no blood. How does oxygen reach the cells inside a leaf?',
        ideas: ['stomata', 'diffusion', 'intercellular', 'spaces'],
        followups: [
          {
            missing: ['stomata'],
            ask: 'Name the opening the gas comes through, and say what controls how wide it is.'
          },
          {
            missing: ['diffusion'],
            ask: 'You have the gas inside the leaf now. What actually moves it from there to a cell in the middle of the leaf, with no pump pushing it?'
          }
        ],
        harder: 'A leaf in bright sun makes more oxygen than it uses. Where does the extra go, and what happens to that flow at night?'
      },
      {
        id: 'starch-digestion',
        concept: 'Digestion of starch',
        question: 'You eat a chapati. Trace what happens to the starch in it, from your mouth to your small intestine.',
        ideas: ['amylase', 'maltose', 'acid', 'pancreatic', 'villi'],
        followups: [
          {
            missing: ['acid'],
            ask: 'The enzyme in your mouth works well there. Why does it stop working once the food reaches your stomach?'
          },
          {
            missing: ['villi', 'absorption'],
            ask: 'By the end of the small intestine the starch is sugar. What is the surface doing to get that sugar into you, and why is it folded?'
          }
        ],
        harder: 'A person has their salivary glands removed but a healthy pancreas. Would they still digest starch? Explain what changes and what does not.'
      },
      {
        id: 'arteries-veins',
        concept: 'Arteries and veins',
        question: 'Arteries have thick elastic walls. Veins have valves. Explain why each one needs what it has.',
        ideas: ['pressure', 'valve', 'gravity', 'muscle'],
        followups: [
          {
            missing: ['pressure'],
            ask: 'Why does an artery need to be elastic at all? What is it stretching against, and when?'
          },
          {
            missing: ['gravity', 'muscle'],
            ask: 'Blood in your leg has to go up to your heart. Nothing is pumping it from below. What moves it, and what stops it sliding back down?'
          }
        ],
        harder: 'If you stand still for an hour, blood pools in your legs. Explain what the veins do about it and what happens when those valves fail.'
      },
      {
        id: 'kidney-filtration',
        concept: 'Filtration in the kidney',
        question: 'Why is urine made inside the kidney rather than simply filtered out of a blood vessel?',
        ideas: ['nephron', 'filtration', 'reabsorption', 'selective'],
        followups: [
          {
            missing: ['reabsorption'],
            ask: 'A lot of water and glucose get pushed out in the first step. Why is that not a waste of the body\'s water, and what puts them back?'
          },
          {
            missing: ['nephron'],
            ask: 'Name the working unit that does this, and say why the kidney needs millions of them instead of one big filter.'
          }
        ],
        harder: 'A patient\'s kidneys filter normally but reabsorb badly. Which substances would show up in the urine, and why those?'
      },
      {
        id: 'plant-water-transport',
        concept: 'Water transport in plants',
        question: 'Water reaches the top of a 30 metre tree with no pump. How?',
        ideas: ['transpiration', 'cohesion', 'xylem', 'tension'],
        followups: [
          {
            missing: ['transpiration'],
            ask: 'What is pulling the water up, and where exactly is that pull coming from?'
          },
          {
            missing: ['cohesion'],
            ask: 'A column of water 30 metres tall is heavy. Why does it not simply fall back down when the pull stops at night?'
          }
        ],
        harder: 'On a humid day a tree moves much less water than on a dry day. Explain why, using the same mechanism.'
      }
    ]
  };

  root.RANKPULSE_BANK = { chapters: [LIFE_PROCESSES] };
})(typeof window !== 'undefined' ? window : globalThis);
