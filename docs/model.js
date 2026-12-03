import { anchors, flours, ovens, styles } from './data.js';

export const traits = [
  { key: 'crisp', label: 'Bottom crispness', low: 'Soft', high: 'Crackly' },
  { key: 'chew', label: 'Interior chew', low: 'Tender', high: 'Springy' },
  { key: 'air', label: 'Rim airiness', low: 'Low rim', high: 'Open crumb' },
  { key: 'flavor', label: 'Fermented flavor', low: 'Mild', high: 'Developed' },
];

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const round = (n, places = 0) => Number(n.toFixed(places));
const bounded = (value, fallback, min, max) => {
  const n = value === '' || value == null ? NaN : Number(value);
  return clamp(Number.isFinite(n) ? n : fallback, min, max);
};
const sum = values => values.reduce((total, value) => total + value, 0);
const dot = (a, b) => sum(a.map((value, index) => value * b[index]));
const sqDistance = (a, b) => sum(a.map((value, index) => (value - b[index]) ** 2));
const own = (table, key) => Object.hasOwn(table, key);

export const defaults = Object.freeze({
  oven: 'pi', surface: 'stone', diameter: 13, count: 1, ovenTemp: 800, flour: 'auto',
  room: 72, fridge: 38, hours: 24, style: 'neo',
  crisp: 58, chew: 64, air: 80, flavor: 65,
});

export function normalize(input = {}) {
  const oven = own(ovens, input.oven) ? input.oven : defaults.oven;
  const ovenLimits = ovens[oven];
  const surface = oven === 'home' && ['steel', 'pan'].includes(input.surface) ? input.surface : 'stone';
  const normalized = {
    oven, surface,
    diameter: round(bounded(input.diameter, defaults.diameter, 8, 18) * 2) / 2,
    count: round(bounded(input.count, defaults.count, 1, 12)),
    ovenTemp: round(bounded(input.ovenTemp, ovenLimits.temp, ovenLimits.min, ovenLimits.max)),
    flour: ['auto', '00', 'bread', 'ap'].includes(input.flour) ? input.flour : 'auto',
    room: round(bounded(input.room, defaults.room, 60, 86)),
    fridge: round(bounded(input.fridge, defaults.fridge, 34, 40)),
    hours: round(bounded(input.hours, defaults.hours, 3, 96)),
    style: own(styles, input.style) ? input.style : defaults.style,
  };
  for (const { key } of traits) normalized[key] = round(bounded(input[key], defaults[key], 0, 100));
  return normalized;
}

export const featureNames = ['hydration', 'salt', 'dough fat', 'sweetener', 'yeast dose', 'elapsed time', 'cold share'];

function measurements(recipe) {
  return [
    recipe.hydration, recipe.salt, recipe.oil, recipe.sugar,
    Math.log1p(recipe.yeast * 10), Math.log1p(recipe.hours), recipe.cold / recipe.hours,
  ];
}

// Standardized PCA. Power iteration on the covariance matrix with orthogonalization
// produces three orthonormal components. Signs are made stable for the chart.
function fitAtlas(recipes) {
  const rows = recipes.map(measurements);
  const mean = featureNames.map((_, j) => sum(rows.map(row => row[j])) / rows.length);
  const sd = mean.map((m, j) => Math.sqrt(sum(rows.map(row => (row[j] - m) ** 2)) / (rows.length - 1)) || 1);
  const standardize = recipe => measurements(recipe).map((value, j) => (value - mean[j]) / sd[j]);
  const data = recipes.map(standardize);
  const cov = mean.map((_, i) => mean.map((__, j) =>
    sum(data.map(row => row[i] * row[j])) / (data.length - 1)));
  const variance = sum(cov.map((row, i) => row[i]));
  const basis = [];
  const axes = [];
  for (let component = 0; component < 3; component += 1) {
    let vector = mean.map((_, j) => Math.sin((j + 1) * (component + 1)));
    for (let iteration = 0; iteration < 150; iteration += 1) {
      vector = cov.map(row => dot(row, vector));
      for (const axis of basis) {
        const projection = dot(vector, axis);
        vector = vector.map((value, j) => value - projection * axis[j]);
      }
      const magnitude = Math.hypot(...vector);
      vector = vector.map(value => value / magnitude);
    }
    const loadings = vector.map((value, i) => ({ feature: featureNames[i], value }));
    loadings.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    const sign = Math.sign(loadings[0].value);
    vector = vector.map(value => value * sign);
    basis.push(vector);
    axes.push({
      variance: dot(vector, cov.map(row => dot(row, vector))) / variance,
      loadings: loadings.map(({ feature, value }) => ({ feature, value: value * sign })),
    });
  }
  const project = recipe => {
    const standardized = standardize(recipe);
    return basis.map(axis => dot(axis, standardized));
  };
  const points = recipes.map(recipe => ({ ...recipe, position: project(recipe) }));
  return { axes, points, project, standardize, basis };
}

export const atlas = fitAtlas(anchors);

function fermentation(settings, pan) {
  const { hours, room, fridge, flavor, air } = settings;
  const mix = 1 / 3;
  const roomRate = 2 ** ((room - 72) / 18);
  const coldRate = 0.085 * 2 ** ((fridge - 38) / 9);
  const chill = hours >= 13;
  const ambientProof = clamp((1.7 + air * 0.01 + Number(pan) * 0.45) / roomRate, 1.25, 4);
  const proof = chill
    ? round(ambientProof, 2)
    : round(clamp(hours * (pan ? 0.54 : 0.39) / Math.sqrt(roomRate), 0.7, hours - 1.4), 2);
  const bulk = chill
    ? round(clamp((0.6 + 0.018 * flavor) / roomRate, 0.55, 3), 2)
    : hours - mix - proof;
  const cold = Math.max(0, hours - mix - bulk - proof);
  const warmEquivalent = (mix + bulk + proof * (chill ? 0.72 : 1)) * roomRate + cold * coldRate;
  const dose = 0.27 * (5.7 / warmEquivalent) ** 0.91 * (1.12 - flavor * 0.0026);
  return { mix, bulk, cold, proof, yeast: clamp(dose, 0.045, 1.15) };
}

function weightedReferences(settings) {
  const { oven, surface, style, hours, flour } = settings;
  const target = traits.map(({ key }) => settings[key] / 100);
  const context = surface === 'pan' ? 'pan' : oven === 'home' ? 'home' : 'deck';
  return anchors.filter(a => !a.referenceOnly && (a.style === 'pan') === (surface === 'pan')).map(a => {
    const tasteDifference = sqDistance(target, a.traits.map(v => v / 100));
    const timeDifference = Math.log((hours + 2) / (a.hours + 2));
    const heatFactor = context === a.heat ? 1 : 0.49;
    const flourFactor = flour === 'auto' || a.flour === flour || a.flour === 'blend' ? 1 : 0.68;
    const presetFactor = a.style === style ? 1.65 : 1;
    const weight = Math.exp(-2.7 * tasteDifference - 0.36 * timeDifference ** 2)
      * heatFactor * flourFactor * presetFactor;
    return { anchor: a, weight };
  });
}

function bakeProfile(settings, pan, thinness) {
  const { oven, ovenTemp, crisp, air, surface } = settings;
  if (oven === 'home') {
    const temp = Math.min(ovenTemp, pan ? 500 : 550);
    const min = pan ? 15 + (500 - temp) * 0.1 : Math.max(5, (surface === 'steel' ? 7 : 9) + (500 - temp) * 0.075 - thinness * 2);
    const low = Math.round(min);
    const high = low + (pan ? 7 : 4);
    return { temp, time: low + '–' + high + ' min', preheat: pan ? '25–35 min' : '45–60 min', kind: 'Oven setting' };
  }
  const temp = Math.min(ovenTemp, Math.round((775 + air * 0.35 - crisp * 0.95 - 22 * thinness) / 5) * 5);
  const time = temp >= 770 ? '90 sec–2½ min' : temp >= 730 ? '2–3½ min' : temp >= 675 ? '3–5 min' : '4–7 min';
  return { temp, time, preheat: '20–35 min', kind: 'Stone target' };
}

function weighFormula(mass, flour, formula) {
  const parts = [
    { name: 'Water', pct: formula.hydration },
    { name: 'Fine salt', pct: formula.salt },
    { name: 'Instant dry yeast', pct: formula.yeast },
    { name: 'Olive oil', pct: formula.oil },
    { name: 'Sugar', pct: formula.sugar },
  ].filter(item => item.pct > 0);
  const flourMass = mass / (1 + sum(parts.map(item => item.pct)) / 100);
  const weighed = parts.map(item => ({
    ...item,
    grams: round(flourMass * item.pct / 100, item.name === 'Instant dry yeast' ? 2 : 1),
  }));
  return [
    { name: flours[flour].name, pct: 100, grams: round(mass - sum(weighed.map(item => item.grams)), 2) },
    ...weighed,
  ];
}

function predict(settings, recipe) {
  const { crisp, air, chew, flavor, hours, surface, oven } = settings;
  const { hydration, flour, thinness, bake, cold } = recipe;
  const flourChew = { '00': 6, bread: 16, ap: -6 }[flour];
  const thinPan = surface === 'pan' && thinness > 0.46;
  const baseScore = crisp * 0.46 + 25 + thinness * 22 + (surface === 'pan' ? 23 : surface === 'steel' ? 15 : 3)
    + (oven !== 'home' && bake.temp >= 750 ? -8 : 0) - Math.max(0, hydration - 67);
  const chewScore = 22 + chew * 0.52 + flourChew + (hydration - 64) * 0.55 - thinness * 15;
  const rimScore = 20 + air * 0.53 + (hydration - 62) * 1.4 - thinness * 27 - (hours < 6 ? 8 : 0);
  const flavorScore = 17 + 14 * Math.log2(hours / 3) + 0.22 * flavor + (cold >= 20 ? 4 : 0);
  return [
    { label: 'Underside', text: baseScore > 76 ? 'Pronounced crunch, especially fresh' : baseScore > 55 ? 'Lightly crisp and still flexible' : 'Soft and foldable' },
    { label: 'Chew', text: chewScore > 73 ? 'Springy, substantial bite' : chewScore > 49 ? 'Tender with some pull' : 'Tender, with a short bite' },
    { label: surface === 'pan' ? 'Crumb' : 'Rim', text: thinPan ? 'Relatively low, even crumb' : rimScore > 75 ? 'Puffy, with a more open crumb' : rimScore > 48 ? 'Moderate puff and smaller bubbles' : 'Low and even' },
    { label: 'Flavor', text: flavorScore > 80 ? 'More developed, toasty and fermented' : flavorScore > 49 ? 'Mild fermented aroma' : 'Mild and wheaty' },
    { label: 'Handling', text: hydration > 70 ? 'Sticky and extensible' : hydration > 64 ? 'Supple, slightly tacky' : 'Firm and easy to move' },
  ];
}

export function calculate(input) {
  const settings = normalize(input);
  const { oven, surface, style, crisp, air, chew, flavor, diameter, count, hours } = settings;
  const pan = surface === 'pan';
  const thinness = clamp((crisp - air - 14) / 62, 0, 1);
  const bake = bakeProfile(settings, pan, thinness);
  const weights = weightedReferences(settings);
  const total = sum(weights.map(row => row.weight));
  const weighted = key => sum(weights.map(row => row.weight * row.anchor[key])) / total;
  const styleRanks = Object.keys(styles).map(key => ({
    key,
    support: sum(weights.filter(row => row.anchor.style === key).map(row => row.weight)) / total,
  })).sort((a, b) => b.support - a.support);
  const family = pan ? 'pan' : thinness > 0.64 ? 'thin' : styleRanks[0].key;
  const flour = settings.flour === 'auto'
    ? pan || (oven === 'home' && chew >= 63) ? 'bread' : oven !== 'home' ? '00' : 'ap'
    : settings.flour;
  const hydration = round(clamp(
    weighted('hydration') + (air - 62) * 0.11 - (crisp - 53) * 0.044 - thinness * 7.4 + (pan ? 1 : 0),
    pan ? 61 : 53, flours[flour].cap,
  ), 1);
  const salt = round(clamp(weighted('salt') + (flavor - 50) * 0.002, 1.9, 3.15), 2);
  const lean = oven !== 'home' && bake.temp >= 680;
  const oil = lean ? 0 : round(clamp(weighted('oil') + (crisp - 50) * 0.018, 0.2, oven === 'home' ? 4.8 : 1), 2);
  const sugar = lean ? 0 : round(clamp(weighted('sugar') + (crisp - 60) * 0.008, 0, oven === 'home' ? 2.1 : 0.5), 2);
  const loading = pan
    ? clamp(3.45 + air * 0.018 - thinness * 0.85, 3.05, 5.15)
    : clamp(1.77 + air * 0.0039 + chew * 0.0016 - thinness * 0.49, 1.42, 2.44);
  const ball = Math.round(Math.PI * (diameter / 2) ** 2 * loading);
  const mass = ball * count;
  const launchDiameter = oven === 'pi' && diameter > 13 ? 12 : diameter;
  const launchBall = Math.round(ball * (launchDiameter / diameter) ** 2);
  const plan = fermentation(settings, pan);
  const recipe = {
    settings, family, flour, hydration, salt, oil, sugar, yeast: plan.yeast,
    hours, cold: plan.cold, bake, plan, ball, mass, launchDiameter, launchBall, thinness,
  };
  const standardized = atlas.standardize(recipe);
  const compatible = a => (a.style === 'pan') === pan;
  const nearest = atlas.points.filter(compatible).map(a => ({
    ...a,
    distance: Math.sqrt(sqDistance(standardized, atlas.standardize(a)) / featureNames.length),
  })).sort((a, b) => a.distance - b.distance).slice(0, 3);
  const constrained = (hours < 8 && flavor >= 65) || (oven !== 'home' && thinness > 0.65) || nearest[0].distance > 0.92;
  return {
    ...recipe,
    ingredients: weighFormula(mass, flour, recipe),
    position: atlas.project(recipe),
    nearest,
    constrained,
    outcomes: predict(settings, recipe),
    styleLabel: {
      neo: 'Neapolitan-leaning', ny: 'New York–leaning', artisan: 'Airy artisan', thin: 'Thin & crisp', pan: 'Round pan pizza',
    }[family],
  };
}

export function formatHours(hours) {
  const minutes = Math.round(hours * 60);
  const whole = Math.trunc(minutes / 60);
  const rem = minutes % 60;
  return [whole ? whole + ' h' : '', rem ? rem + ' min' : ''].filter(Boolean).join(' ') || '0 min';
}

const gramFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function formatGrams(grams) {
  return gramFormatter.format(grams);
}

export function schedule(recipe) {
  const { plan, settings, hydration, bake, launchDiameter, launchBall, ball, thinness } = recipe;
  const { room, fridge, surface, hours, oven, count } = settings;
  const pan = surface === 'pan';
  const wet = hydration >= 68 || pan;
  const rolled = thinness > 0.62 && !pan;
  const loaded = launchBall === ball ? '' : 'Portion ' + launchBall + ' g for each launch and reserve the balance. ';
  const balls = count === 1 ? 'Shape a ' + ball + ' g ball' : 'Divide into ' + count + ' balls of ' + ball + ' g';
  const fold = wet ? ' Give the dough two sets of folds, about 20 minutes apart, during the bulk rise.' : '';
  const timeline = [
    { at: 0, title: 'Mix and rest', text: 'Mix flour, yeast, salt and water until no dry flour remains.' +
      (recipe.sugar ? ' Mix in the sugar with the dry ingredients.' : '') +
      (recipe.oil ? ' Work the oil in after the dough comes together.' : '') +
      (wet ? ' Cover for 15–20 minutes before the first fold.' : ' Rest 10 minutes, then knead gently until smooth and stretchy.') },
    { at: plan.mix, title: 'Bulk rise · ' + formatHours(plan.bulk), text: 'Keep the dough covered near ' + room + '°F until it starts to look puffy.' + fold },
  ];
  if (plan.cold >= 1) {
    timeline.push({
      at: plan.mix + plan.bulk,
      title: 'Cold proof · ' + formatHours(plan.cold),
      text: (pan ? 'Cover the dough well and refrigerate it' : balls + ' and refrigerate in covered containers') + ' at about ' + fridge + '°F.',
    });
  }
  timeline.push({
    at: hours - plan.proof, title: (pan ? 'Pan proof' : 'Final proof') + ' · ' + formatHours(plan.proof),
    text: pan
      ? 'Coat an oven-rated ' + launchDiameter + '″ round pan with a thin layer of olive oil. Press ' + ball + ' g of dough outward in each pan. If it springs back, rest 15 minutes and finish stretching. Cover until visibly puffy.'
      : (plan.cold >= 1 ? 'Bring the covered dough to room temperature.' : balls + ', then cover and proof near ' + room + '°F.')
        + ' It should feel relaxed and slightly puffy when ready to open.',
  });
  timeline.push({
    at: hours - (oven === 'home' && !pan ? 1 : .5),
    title: 'Preheat · ' + bake.preheat,
    text: oven !== 'home'
      ? 'Heat the empty oven, then check the center of the stone with an infrared thermometer. Target about ' + bake.temp + '°F on the stone for launch.'
      : 'Preheat the oven to ' + bake.temp + '°F' + (pan ? ' while the dough proofs in its pan.' : ' with the ' + surface + ' inside.'),
  });
  timeline.push({
    at: hours, title: 'Shape and bake · ' + bake.time,
    text: (pan
      ? 'Top the proofed dough and bake at ' + bake.temp + '°F until the edges and underside are deeply golden.'
      : loaded + (rolled ? 'Roll to ' + launchDiameter + '″ and dock it with a fork.' : 'Press from the center out and stretch to ' + launchDiameter + '″, preserving air in the rim.')
        + ' Top lightly and launch on the fully heated ' + surface + '.'
        + (oven === 'home' ? ' Bake at ' + bake.temp + '°F until the bottom is browned.'
          : ' Check the center of the stone for about ' + bake.temp + '°F with an IR thermometer. Turn once the rim sets and keep checking the underside.'))
      + ' Give the pizza a brief rest on a rack before slicing.',
  });
  return timeline.sort((a, b) => a.at - b.at);
}

export function fitNote(recipe) {
  if (recipe.settings.oven !== 'pi') return '';
  if (recipe.settings.diameter > 13) {
    return 'The Pi has a 13″ stone. Portion ' + recipe.launchBall + ' g for each 12″ launch and reserve ' +
      (recipe.ball - recipe.launchBall) + ' g from each ball, or change the batch diameter.';
  }
  if (recipe.settings.diameter > 12) return 'The Pi’s 13″ stone is a snug fit. Check your peel and opening, or pick 12″ for more turning room.';
  return 'This diameter leaves some room to turn on the Pi’s 13″ stone.';
}

export function recipeText(recipe) {
  const { settings, mass, ball, bake, hydration } = recipe;
  const fit = fitNote(recipe);
  return [
    'Dough Atlas · ' + recipe.styleLabel,
    settings.count + ' × ' + settings.diameter + '″ · ' + ball + ' g each · ' + mass + ' g total',
    ovens[settings.oven].label + ' · ' + hydration + '% hydration · ' + formatHours(settings.hours) + ' to launch',
    '',
    ...recipe.ingredients.map(i => i.name + ' — ' + formatGrams(i.grams) + ' g'),
    '',
    fit,
    'Bake at ' + bake.temp + '°F (' + bake.kind.toLowerCase() + ').',
    ...schedule(recipe).map(step => (step.at ? '+' + formatHours(step.at) : 'Start') + ' · ' + step.title + '\n' + step.text),
    '',
    ...recipe.outcomes.map(o => o.label + ' · ' + o.text),
    '',
    'Reference formulas',
    ...recipe.nearest.map(a => a.by + ' — ' + a.name + ' ' + a.url),
  ].join('\n');
}

