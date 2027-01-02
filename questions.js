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


  /* ---------- the other chapters ----------
   *
   * The same shape as Life Processes, written from the NCERT text: one question
   * the examiner asks, the ideas a full answer carries, two follow-ups for a
   * thin answer, and one harder question for a strong one. The ideas are short
   * words a student would actually say out loud, because the panel scores what
   * was said, not what was meant.
   *
   * Two more Science chapters (Class 9 and Class 10), one History and one
   * Mathematics, so a student sees more than one subject and the dashboard's
   * per-subject figure has more than one row.
   */

  var THE_CELL = {
    id: 'the-cell',
    title: 'The Fundamental Unit of Life (Class 9 Science)',
    short: 'The Cell · Class 9',
    subject: 'Science',
    grade: 'Class 9',
    concepts: [
      {
        id: 'cell-membrane',
        concept: 'The cell membrane',
        question: 'A cell sits in water all day and does not swell up like a balloon. What does its membrane actually do, and how does anything get across it?',
        ideas: ['permeable', 'diffusion', 'osmosis', 'concentration'],
        followups: [
          {
            missing: ['osmosis'],
            ask: 'Water crosses that membrane without anything pushing it. What is that movement called, and what decides which way it goes?'
          },
          {
            missing: ['permeable', 'concentration'],
            ask: 'Say what kind of membrane it is: what gets through, what does not, and what the word for that is.'
          }
        ],
        harder: 'A plant cell in pure water does not burst but an animal cell does. What does the plant cell have that changes the outcome?'
      },
      {
        id: 'cell-wall',
        concept: 'The cell wall',
        question: 'Why does a plant cell have a wall outside its membrane, and what does the wall stop the cell from doing?',
        ideas: ['cellulose', 'rigid', 'shape', 'burst'],
        followups: [
          {
            missing: ['cellulose'],
            ask: 'What is the wall actually made of?'
          },
          {
            missing: ['burst'],
            ask: 'A root hair cell takes in water all day long. Why does the wall matter on a rainy week?'
          }
        ],
        harder: 'A fungus has a wall too, but it is not made of cellulose. What does that tell you about the wall being about plants rather than about being stiff?'
      },
      {
        id: 'nucleus-chromosomes',
        concept: 'The nucleus',
        question: 'The nucleus is called the control room of the cell. Control what, exactly, and how do its instructions reach the rest of the cell?',
        ideas: ['chromosome', 'dna', 'genes', 'nuclear'],
        followups: [
          {
            missing: ['dna', 'genes'],
            ask: 'Inside those thread-like bodies there is something that carries the instructions. What is it, and what do we call a piece of it?'
          },
          {
            missing: ['nuclear'],
            ask: 'What separates the nucleus from the cytoplasm, and why does that boundary matter?'
          }
        ],
        harder: 'A mature human red blood cell has no nucleus. What does it lose with it, and what does that explain about how long it lives?'
      },
      {
        id: 'mitochondria',
        concept: 'Mitochondria',
        question: 'A muscle cell has thousands of mitochondria and a skin cell has far fewer. Explain the difference by saying what a mitochondrion does.',
        ideas: ['energy', 'respiration', 'atp', 'glucose'],
        followups: [
          {
            missing: ['atp'],
            ask: 'The energy is released, but the cell cannot spend it as heat. What is the molecule it is actually stored in?'
          },
          {
            missing: ['respiration'],
            ask: 'Name the process that releases this energy, and say what it takes from the air.'
          }
        ],
        harder: 'Mitochondria have their own DNA and their own ribosomes. What does that suggest about where they came from?'
      },
      {
        id: 'plastids',
        concept: 'Plastids',
        question: 'A leaf is green and a potato is not. Answer with what is inside the two kinds of cell.',
        ideas: ['chlorophyll', 'chloroplast', 'plastid', 'starch'],
        followups: [
          {
            missing: ['chlorophyll'],
            ask: 'What is the green substance called, and what does it capture?'
          },
          {
            missing: ['plastid', 'starch'],
            ask: 'A potato stores food but does not photosynthesise. What kind of body is doing that, and what is it storing?'
          }
        ],
        harder: 'A variegated leaf has white patches with no chlorophyll. Predict what a starch test shows on the white part, and why.'
      },
      {
        id: 'cell-division',
        concept: 'Cell division',
        question: 'When one cell becomes two, each new cell gets a full set of instructions. What has to happen before the cell splits, and why does a cut heal this way?',
        ideas: ['dna', 'copy', 'nucleus', 'identical'],
        followups: [
          {
            missing: ['copy', 'dna'],
            ask: 'There is only one set of instructions before the split. What has to happen to it first?'
          },
          {
            missing: ['identical'],
            ask: 'Are the two new cells the same as each other, or different? Say which, and why it matters for healing.'
          }
        ],
        harder: 'Meiosis makes four cells that are not identical. What is it for, and why would it be the wrong kind of division for healing a cut?'
      }
    ]
  };

  var LIGHT = {
    id: 'light',
    title: 'Light: Reflection and Refraction (Class 10 Science)',
    short: 'Light · Class 10',
    subject: 'Science',
    grade: 'Class 10',
    concepts: [
      {
        id: 'laws-of-reflection',
        concept: 'The laws of reflection',
        question: 'A mirror sends a beam of light back. What is always true about the two angles, and what line are they measured from?',
        ideas: ['normal', 'equal', 'incident', 'reflected'],
        followups: [
          {
            missing: ['normal'],
            ask: 'The angles are measured from a line, not from the surface of the mirror. What is that line called?'
          },
          {
            missing: ['equal'],
            ask: 'Say the relationship between the angle coming in and the angle going out.'
          }
        ],
        harder: 'A mirror seems to swap left and right but not up and down. Is that a real swap? Explain what a mirror actually does to an image.'
      },
      {
        id: 'concave-focus',
        concept: 'Focus of a concave mirror',
        question: 'A concave mirror can set paper on fire in sunlight. Where do you hold the paper, and why does that one spot get hot?',
        ideas: ['focus', 'parallel', 'converge', 'rays'],
        followups: [
          {
            missing: ['parallel'],
            ask: 'Sunlight arrives at the mirror as what shape of rays? Say the word.'
          },
          {
            missing: ['converge'],
            ask: 'What happens to those rays after they bounce off a concave mirror?'
          }
        ],
        harder: 'A convex mirror is used as a rear-view mirror even though its image is smaller. Why is smaller better here?'
      },
      {
        id: 'mirror-magnification',
        concept: 'Magnification by a mirror',
        question: 'An object is moved towards a concave mirror until it is inside the focus. What happens to the image, and what sign does the magnification have?',
        ideas: ['virtual', 'magnified', 'erect', 'positive'],
        followups: [
          {
            missing: ['virtual'],
            ask: 'That image cannot be caught on a screen. What is that kind of image called?'
          },
          {
            missing: ['positive', 'erect'],
            ask: 'What does the sign of the magnification tell you about the image?'
          }
        ],
        harder: 'A dentist holds a concave mirror very close to a tooth. Using the sign of the magnification, explain why the image is the right way up.'
      },
      {
        id: 'refraction',
        concept: 'Refraction',
        question: 'A pencil looks bent in a glass of water. What is the light doing at the surface, and what decides how much it bends?',
        ideas: ['refraction', 'density', 'speed', 'bend'],
        followups: [
          {
            missing: ['speed'],
            ask: 'Why does light bend there at all? What changes as it crosses into the water?'
          },
          {
            missing: ['density'],
            ask: 'Which way does it bend going into a denser medium, and what property of the medium decides it?'
          }
        ],
        harder: 'Light going from water to air can fail to leave the water at all. What is that called, and when does it happen?'
      },
      {
        id: 'lens-power',
        concept: 'Focal length and power of a lens',
        question: 'Two lenses, one thicker in the middle than the other. Which bends light more strongly, and how does that show up in the focal length?',
        ideas: ['convex', 'converge', 'focal', 'power'],
        followups: [
          {
            missing: ['convex'],
            ask: 'What do we call the lens that is thicker in the middle?'
          },
          {
            missing: ['power'],
            ask: 'There is a quantity that is one over the focal length. Name it, and say what a shorter focal length does to it.'
          }
        ],
        harder: 'A short-sighted person is given a concave lens. Using focal length, explain what their eye was doing wrong.'
      },
      {
        id: 'lens-image',
        concept: 'Image formed by a convex lens',
        question: 'An object sits beyond twice the focal length of a convex lens. Where does the image land, and what is it like?',
        ideas: ['between', 'inverted', 'real', 'diminished'],
        followups: [
          {
            missing: ['inverted', 'real'],
            ask: 'Is the image the right way up, and can it be caught on a screen?'
          },
          {
            missing: ['between'],
            ask: 'Where exactly does it land: name the two points it falls between.'
          }
        ],
        harder: 'Now move the object to exactly twice the focal length. What stays the same about the image and what changes?'
      }
    ]
  };

  var NATIONALISM = {
    id: 'nationalism-in-india',
    title: 'Nationalism in India (Class 10 History)',
    short: 'Nationalism · Class 10',
    subject: 'History',
    grade: 'Class 10',
    concepts: [
      {
        id: 'rowlatt-jallianwala',
        concept: 'The Rowlatt Act and Jallianwala Bagh',
        question: 'Why did the Rowlatt Act push so many people into the movement, and what happened at Jallianwala Bagh?',
        ideas: ['detention', 'trial', 'jallianwala', 'dyer'],
        followups: [
          {
            missing: ['trial'],
            ask: 'What could the government do to a person under this Act that it could not do before?'
          },
          {
            missing: ['jallianwala', 'dyer'],
            ask: 'Name the place where people gathered that April, and the officer who gave the order.'
          }
        ],
        harder: 'Gandhi called off the movement after Chauri Chaura, not after Jallianwala Bagh. What does that tell you about what he was most afraid of?'
      },
      {
        id: 'non-cooperation',
        concept: 'The Non-Cooperation Movement',
        question: 'What was the plan of the Non-Cooperation Movement, and why did it stop in 1922?',
        ideas: ['boycott', 'swadeshi', 'chauri', 'violence'],
        followups: [
          {
            missing: ['boycott', 'swadeshi'],
            ask: 'What were people asked to give up, and what were they asked to use instead?'
          },
          {
            missing: ['chauri', 'violence'],
            ask: 'Name the place where it ended badly, and the reason Gandhi withdrew the movement.'
          }
        ],
        harder: 'Lawyers gave up their practice and students left government schools. Which of those two was easier to sustain, and why?'
      },
      {
        id: 'khilafat',
        concept: 'The Khilafat issue',
        question: 'Why did Gandhi tie the Khilafat issue to non-cooperation, and what did he hope it would do for Hindu-Muslim unity?',
        ideas: ['caliph', 'ottoman', 'muslim', 'unity'],
        followups: [
          {
            missing: ['caliph'],
            ask: 'What was the religious office that the Khilafat movement was defending?'
          },
          {
            missing: ['ottoman'],
            ask: 'Which empire was being broken up after the First World War?'
          }
        ],
        harder: 'That unity did not last through the 1920s. Name one thing that pulled the two communities apart after 1922.'
      },
      {
        id: 'salt-march',
        concept: 'The Salt March',
        question: 'Why salt, of all things? What did breaking the salt law actually show?',
        ideas: ['monopoly', 'tax', 'dandi', 'disobedience'],
        followups: [
          {
            missing: ['dandi'],
            ask: 'Where did the march end, and roughly how far was it?'
          },
          {
            missing: ['monopoly', 'tax'],
            ask: 'What did the law say about who could make salt, and what did the state take from it?'
          }
        ],
        harder: 'The march took twenty-four days and covered about 240 miles. Why did the pace and the publicity matter as much as the salt?'
      },
      {
        id: 'simon-commission',
        concept: 'The Simon Commission',
        question: 'The Simon Commission arrived in 1928 and was met with black flags. Why was it rejected before anyone had heard what it had to say?',
        ideas: ['members', 'indian', 'constitution', 'boycott'],
        followups: [
          {
            missing: ['indian'],
            ask: 'Who was on that commission, and who was missing from it?'
          },
          {
            missing: ['boycott'],
            ask: 'What did the parties do when it landed?'
          }
        ],
        harder: 'The slogan was "Go back Simon". What did the Congress demand at Lahore in 1929 instead, and why did that raise the stakes?'
      },
      {
        id: 'collective-belonging',
        concept: 'A sense of collective belonging',
        question: 'How did the movement make people feel they belonged to one nation, rather than to one province or one community?',
        ideas: ['flag', 'bharat', 'song', 'image'],
        followups: [
          {
            missing: ['flag'],
            ask: 'What was designed in 1921, and what did its colours stand for?'
          },
          {
            missing: ['song'],
            ask: 'Which song became a way of singing the nation, and who wrote it?'
          }
        ],
        harder: 'Every national symbol is also a choice about who is included. Name one group that the imagery of the 1920s tended to leave out.'
      }
    ]
  };

  var TRIANGLES = {
    id: 'triangles',
    title: 'Triangles (Class 9 Mathematics)',
    short: 'Triangles · Class 9',
    subject: 'Mathematics',
    grade: 'Class 9',
    concepts: [
      {
        id: 'sas-congruence',
        concept: 'SAS congruence',
        question: 'Two triangles have two equal sides and one equal angle. Is that enough? Say when it is, and when it is not.',
        ideas: ['included', 'sas', 'congruent', 'between'],
        followups: [
          {
            missing: ['included'],
            ask: 'Where must that angle sit for the rule to work?'
          },
          {
            missing: ['sas'],
            ask: 'Name the rule you are using for two sides and the angle between them.'
          }
        ],
        harder: 'If the angle is not between the two sides, the rule fails. Describe the two different triangles you can build from the same three pieces.'
      },
      {
        id: 'angle-sum',
        concept: 'The angle sum property',
        question: 'If two angles of one triangle equal two angles of another, what do you already know about the third angle, before measuring anything? Why?',
        ideas: ['sum', '180', 'third', 'angles'],
        followups: [
          {
            missing: ['180'],
            ask: 'What do the three angles of a triangle add up to?'
          },
          {
            missing: ['third'],
            ask: 'So what must the third angle be, if the other two match?'
          }
        ],
        harder: 'Two triangles have all three angles equal but are different sizes. Are they congruent? What are they called?'
      },
      {
        id: 'isosceles-angles',
        concept: 'Angles of an isosceles triangle',
        question: 'In an isosceles triangle the angles opposite the equal sides are equal. Why must that be true, and not just true in the drawing?',
        ideas: ['bisector', 'congruent', 'base', 'sas'],
        followups: [
          {
            missing: ['bisector'],
            ask: 'What line do you draw inside the triangle to prove it?'
          },
          {
            missing: ['congruent'],
            ask: 'Once you draw that line, what happens to the two halves of the triangle?'
          }
        ],
        harder: 'The same proof shows that line is also perpendicular to the base. Which congruence rule does that second claim use?'
      },
      {
        id: 'triangle-inequality',
        concept: 'The triangle inequality',
        question: 'Can a triangle have sides of 2 cm, 3 cm and 6 cm? Answer with a rule, not by trying to draw it.',
        ideas: ['sum', 'greater', 'two', 'third'],
        followups: [
          {
            missing: ['greater'],
            ask: 'The two shorter sides add up to less than the longest. Say the rule in words.'
          },
          {
            missing: ['third'],
            ask: 'The rule compares two sides with which one?'
          }
        ],
        harder: 'Two sides of a triangle are 5 cm and 8 cm. What are the possible whole-number lengths of the third side?'
      },
      {
        id: 'cpct',
        concept: 'CPCT',
        question: 'You have proved two triangles congruent. What may you now say about their parts, and why is that allowed?',
        ideas: ['corresponding', 'parts', 'equal', 'cpct'],
        followups: [
          {
            missing: ['corresponding'],
            ask: 'Which parts exactly? Say the word that picks them out.'
          },
          {
            missing: ['cpct'],
            ask: 'What is the short name for this result?'
          }
        ],
        harder: 'CPCT is a result, not a test for congruence. Explain the difference between proving two triangles congruent and using CPCT.'
      },
      {
        id: 'rhs-congruence',
        concept: 'RHS congruence',
        question: 'Two right triangles have equal hypotenuses and one equal side. Why does that work when two sides alone usually do not?',
        ideas: ['right', 'hypotenuse', 'rhs', 'pythagoras'],
        followups: [
          {
            missing: ['hypotenuse'],
            ask: 'Which side is the special one in a right triangle?'
          },
          {
            missing: ['pythagoras'],
            ask: 'Which theorem fixes the third side once the other two are known?'
          }
        ],
        harder: 'Two sides and a non-included angle fails for ordinary triangles. Why does RHS not fail for right triangles?'
      }
    ]
  };

  root.RANKPULSE_BANK = { chapters: [LIFE_PROCESSES, THE_CELL, LIGHT, NATIONALISM, TRIANGLES] };
})(typeof window !== 'undefined' ? window : globalThis);
