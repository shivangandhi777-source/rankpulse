/*
 * diagrams.js - six short drawings, one per concept.
 *
 * Hand-built SVG, no model, no key, no network and nothing to wait for: the
 * markup is a string in this file and the movement is CSS in styles.css. Each
 * one loops for eight seconds, is labelled in the page's own words, and reads
 * at phone width because the whole drawing scales with its card.
 *
 * The rule is the same as the question bank's: draw it, do not fake it. Every
 * label says something the chapter's answer needs, and a concept with no
 * drawing gets nothing rather than a placeholder.
 *
 * A test can read the markup without a browser: NS.Diagrams.markup(id).
 */
(function (root) {
  'use strict';

  var NS = (root.RankPulse = root.RankPulse || {});

  var W = 320;
  var H = 200;

  function svg(id, title, body) {
    return '<svg class="dg-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-labelledby="dg-title-' + id + '">' +
      '<title id="dg-title-' + id + '">' + title + '</title>' +
      body +
      '</svg>';
  }

  function dots(cls, points, r) {
    return points.map(function (p, i) {
      return '<circle class="' + cls + ' dg-n' + (i + 1) + '" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (r || 3) + '"/>';
    }).join('');
  }

  function label(x, y, text, extra) {
    return '<text class="dg-label' + (extra ? ' ' + extra : '') + '" x="' + x + '" y="' + y + '">' + text + '</text>';
  }

  /* ---------- 1. Nutrition in Amoeba ---------- */

  var AMOEBA =
    /* the cell, its nucleus, and the two arms reaching round the food */
    '<path class="dg-cell" d="M56 100 C54 66 88 46 124 48 C160 50 186 62 194 88 C202 116 180 146 142 148 C100 150 58 138 56 100 Z"/>' +
    '<circle class="dg-nucleus" cx="108" cy="118" r="11"/>' +
    '<path class="dg-line dg-arm dg-arm-top" d="M190 84 C212 70 236 70 250 84"/>' +
    '<path class="dg-line dg-arm dg-arm-bottom" d="M190 112 C212 126 236 126 250 112"/>' +
    /* the food particle, carried inside and then digested */
    '<g class="dg-food">' +
      '<g class="dg-eaten">' +
        '<circle class="dg-food-body" cx="252" cy="98" r="12"/>' +
      '</g>' +
    '</g>' +
    /* the vacuole that forms round it, and the enzymes in it */
    '<circle class="dg-vacuole" cx="140" cy="100" r="23"/>' +
    '<g class="dg-enzymes">' +
      '<circle class="dg-enz dg-n1" cx="130" cy="92" r="2.6"/>' +
      '<circle class="dg-enz dg-n2" cx="150" cy="96" r="2.6"/>' +
      '<circle class="dg-enz dg-n3" cx="140" cy="110" r="2.6"/>' +
    '</g>' +
    '<g class="dg-vacuole-label">' + label(44, 38, 'food vacuole') + '<path class="dg-leader" d="M96 42 L122 78"/></g>' +
    '<g class="dg-food-label">' + label(210, 40, 'food particle') + '<path class="dg-leader" d="M246 44 L252 84"/></g>' +
    label(204, 166, 'pseudopodia') +
    '<path class="dg-leader" d="M220 158 L226 120"/>' +
    label(34, 146, 'nucleus') +
    '<path class="dg-leader" d="M74 142 L96 124"/>' +
    label(150, 190, 'enzymes digest it') +
    '<path class="dg-leader" d="M154 184 L146 126"/>';

  /* ---------- 2. Gas exchange in a leaf ---------- */

  var LEAF =
    /* the inside of the leaf, between two epidermal layers, with a stoma */
    '<path class="dg-fill" d="M40 44 H280 V132 H178 A12 12 0 0 0 142 132 H40 Z"/>' +
    '<path class="dg-line" d="M40 44 H280"/>' +
    '<path class="dg-line" d="M40 132 H142"/>' +
    '<path class="dg-line" d="M178 132 H280"/>' +
    /* the two guard cells that open and close the pore */
    '<ellipse class="dg-guard dg-guard-left" cx="151" cy="132" rx="7.5" ry="11"/>' +
    '<ellipse class="dg-guard dg-guard-right" cx="169" cy="132" rx="7.5" ry="11"/>' +
    /* carbon dioxide in, oxygen and water vapour out */
    dots('dg-dot dg-in', [[150, 92], [160, 108], [170, 88]], 4) +
    dots('dg-dot dg-o2', [[120, 70], [96, 96]], 4) +
    dots('dg-dot dg-vapour', [[132, 116]], 4) +
    label(44, 34, 'inside the leaf') +
    label(40, 154, 'guard cells') +
    '<path class="dg-leader" d="M104 150 L140 138"/>' +
    label(196, 154, 'stoma') +
    '<path class="dg-leader" d="M192 150 L180 138"/>' +
    label(88, 184, 'CO₂ in') +
    label(170, 184, 'O₂ out') +
    label(232, 184, 'water vapour out');

  /* ---------- 3. Digestion of starch ---------- */

  var STARCH =
    /* a starch chain: six glucose units in a line */
    '<g class="dg-chain">' +
      '<path class="dg-line" d="M71 100 H89 M107 100 H125 M143 100 H161 M179 100 H197 M215 100 H233"/>' +
      '<circle class="dg-unit" cx="62" cy="100" r="9"/>' +
      '<circle class="dg-unit" cx="98" cy="100" r="9"/>' +
      '<circle class="dg-unit" cx="134" cy="100" r="9"/>' +
      '<circle class="dg-unit" cx="170" cy="100" r="9"/>' +
      '<circle class="dg-unit" cx="206" cy="100" r="9"/>' +
      '<circle class="dg-unit" cx="242" cy="100" r="9"/>' +
    '</g>' +
    /* the part that is cut away, carrying on as a shorter chain */
    '<g class="dg-broken">' +
      '<path class="dg-line" d="M179 100 H197 M215 100 H233"/>' +
      '<circle class="dg-unit" cx="170" cy="100" r="9"/>' +
      '<circle class="dg-unit" cx="206" cy="100" r="9"/>' +
      '<circle class="dg-unit" cx="242" cy="100" r="9"/>' +
    '</g>' +
    /* amylase, cutting between two units */
    '<g class="dg-amylase">' +
      '<path class="dg-tool" d="M146 50 L158 50 L152 66 Z"/>' +
      '<path class="dg-line dg-cut" d="M152 72 V94"/>' +
    '</g>' +
    label(42, 78, 'starch') +
    label(56, 136, 'glucose units') +
    '<path class="dg-leader" d="M96 130 L104 112"/>' +
    label(168, 44, 'amylase in saliva') +
    '<path class="dg-leader" d="M166 48 L158 58"/>' +
    label(188, 152, 'sugars (maltose)', 'dg-late') +
    '<path class="dg-leader" d="M198 144 L198 114"/>';

  /* ---------- 4. Arteries and veins ---------- */

  var VESSELS =
    /* the heart, on the left, sending blood out and taking it back */
    '<path class="dg-heart" d="M34 92 C34 80 48 76 54 86 C60 76 74 80 74 92 C74 108 54 122 54 122 C54 122 34 108 34 92 Z"/>' +
    label(28, 142, 'heart') +
    /* artery: thick, elastic wall, no valves */
    '<path class="dg-wall dg-artery-wall" d="M78 64 H286"/>' +
    '<path class="dg-wall dg-artery-wall" d="M78 88 H286"/>' +
    '<path class="dg-line dg-lumen" d="M78 76 H286"/>' +
    /* vein: thin wall with valves */
    '<path class="dg-thin" d="M78 136 H286"/>' +
    '<path class="dg-thin" d="M78 160 H286"/>' +
    '<path class="dg-line dg-lumen" d="M78 148 H286"/>' +
    '<path class="dg-thin dg-valve" d="M150 137 L158 148 L150 159"/>' +
    '<path class="dg-thin dg-valve" d="M214 137 L222 148 L214 159"/>' +
    /* blood on the move: out along the artery, back along the vein */
    dots('dg-dot dg-blood', [[96, 76], [140, 76], [184, 76]], 3.2) +
    dots('dg-dot dg-return-blood dg-blood dg-return', [[250, 148], [206, 148], [162, 148]], 3.2) +
    label(84, 50, 'artery: thick elastic wall') +
    label(84, 184, 'vein: thin wall, valves') +
    label(196, 110, 'away from the heart', 'dg-key') +
    label(196, 126, 'back to the heart', 'dg-key');

  /* ---------- 5. Filtration in the kidney ---------- */

  var KIDNEY =
    /* blood arriving at the glomerulus, which sits in the cup of the capsule */
    '<path class="dg-line" d="M16 64 H74"/>' +
    '<circle class="dg-capsule" cx="104" cy="72" r="28"/>' +
    '<path class="dg-tangle" d="M92 60 C112 52 122 66 108 74 C94 82 84 70 96 62"/>' +
    '<path class="dg-tangle" d="M96 82 C114 84 118 66 102 66"/>' +
    /* the tubule, taking the filtrate away */
    '<path class="dg-line dg-tubule" d="M128 88 C152 104 154 128 180 132 C206 136 208 112 234 114 C256 116 260 136 292 138"/>' +
    /* a vessel alongside it, taking the useful substances back */
    '<path class="dg-thin dg-back" d="M136 152 C168 160 200 160 240 150"/>' +
    /* what is filtered, what comes back, what leaves */
    dots('dg-dot dg-blood', [[34, 64], [56, 64]], 3.2) +
    dots('dg-dot dg-filtrate', [[112, 84], [146, 112], [176, 128]], 2.8) +
    dots('dg-dot dg-useful', [[186, 154], [208, 156]], 2.8) +
    dots('dg-dot dg-waste', [[250, 126], [274, 134]], 2.8) +
    label(14, 50, 'blood in') +
    label(44, 26, 'glomerulus filters') +
    '<path class="dg-leader" d="M96 32 L100 46"/>' +
    label(30, 188, 'useful substances reabsorbed') +
    '<path class="dg-leader" d="M170 182 L196 164"/>' +
    label(252, 188, 'urine out') +
    '<path class="dg-leader" d="M264 182 L272 148"/>';

  /* ---------- 6. Water transport in plants ---------- */

  var PLANT =
    /* leaf, stem and roots, with the xylem running the whole way */
    '<path class="dg-leaf" d="M188 58 C206 40 244 40 258 54 C272 68 258 92 232 94 C210 96 194 78 188 58 Z"/>' +
    '<path class="dg-thin" d="M194 64 C212 62 232 66 250 78"/>' +
    '<path class="dg-line" d="M188 62 C176 66 170 74 168 84"/>' +
    '<path class="dg-line" d="M150 84 V154"/>' +
    '<path class="dg-line" d="M166 84 V154"/>' +
    '<path class="dg-thin dg-xylem" d="M158 86 V152"/>' +
    '<path class="dg-line" d="M150 154 C142 166 132 172 122 176"/>' +
    '<path class="dg-line" d="M166 154 C174 166 184 172 194 176"/>' +
    '<path class="dg-thin" d="M150 166 L140 178 M166 166 L176 178 M158 170 V182"/>' +
    /* water on its way up, vapour leaving the leaf */
    dots('dg-dot dg-water', [[158, 140], [158, 118], [158, 96]], 3) +
    dots('dg-dot dg-vapour', [[246, 44], [262, 58]], 3) +
    '<path class="dg-line dg-pull" d="M228 44 V26"/>' +
    label(150, 20, 'transpiration pull', 'dg-key') +
    label(78, 104, 'xylem') +
    '<path class="dg-leader" d="M110 100 L152 96"/>' +
    label(78, 128, 'water rises', 'dg-key') +
    '<path class="dg-leader" d="M110 124 L152 118"/>' +
    label(52, 192, 'roots absorb water');

  var DIAGRAMS = {
    'amoeba-nutrition': {
      title: 'An Amoeba pushing out pseudopodia around a food particle, enclosing it in a food vacuole where enzymes digest it',
      caption: 'Pseudopodia flow round the food particle and close behind it. It sits in a food vacuole, and enzymes inside that vacuole digest it.',
      body: AMOEBA
    },
    'leaf-gas-exchange': {
      title: 'A stoma in a leaf opening, carbon dioxide diffusing in, oxygen and water vapour diffusing out',
      caption: 'Guard cells swell and the stoma opens. Carbon dioxide diffuses in through it; oxygen and water vapour diffuse out.',
      body: LEAF
    },
    'starch-digestion': {
      title: 'Starch chains being cut into shorter sugars by amylase, starting in the mouth',
      caption: 'Amylase in saliva starts cutting starch chains into sugars in the mouth. The gut finishes the job.',
      body: STARCH
    },
    'arteries-veins': {
      title: 'An artery with a thick elastic wall carrying blood away from the heart, and a vein with a thin wall and valves carrying it back',
      caption: 'Arteries carry blood away from the heart in thick elastic walls that take the pressure. Veins carry it back in thin walls, and valves keep it going one way.',
      body: VESSELS
    },
    'kidney-filtration': {
      title: 'Blood arriving at the glomerulus, being filtered, useful substances reabsorbed along the tubule, and urine leaving',
      caption: 'The glomerulus filters small molecules out of the blood into the capsule. The tubule takes back what the body needs; the rest leaves as urine.',
      body: KIDNEY
    },
    'plant-water-transport': {
      title: 'Water rising up the xylem from the roots to a leaf, pulled by transpiration, and leaving the leaf as vapour',
      caption: 'Roots take up water and it rises through the xylem. Water vapour leaving the leaves pulls the column up behind it.',
      body: PLANT
    }
  };

  NS.Diagrams = {
    ids: Object.keys(DIAGRAMS),
    has: function (id) { return Boolean(DIAGRAMS[id]); },
    caption: function (id) { return DIAGRAMS[id] ? DIAGRAMS[id].caption : ''; },
    title: function (id) { return DIAGRAMS[id] ? DIAGRAMS[id].title : ''; },
    /* the markup for one drawing, or '' when that concept has none */
    markup: function (id) {
      var d = DIAGRAMS[id];
      return d ? svg(id, d.title, d.body) : '';
    },
    /* an SVG element ready to put on the page, or null */
    build: function (id, doc) {
      var markup = this.markup(id);
      if (!markup) return null;
      var host = (doc || document).createElement('div');
      host.innerHTML = markup;
      return host.firstChild;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
