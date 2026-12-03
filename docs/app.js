import { anchors, findings, flours, ovens, reports, sources, styles } from './data.js';
import { atlas, calculate, defaults, fitNote, formatGrams, formatHours, normalize, recipeText, schedule, traits } from './model.js';
import { RecipePlot } from './plot.js';

const byId = id => document.getElementById(id);
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const pct = (value, digits = 1) => Number(value.toFixed(digits)) + '%';
const labelOf = key => styles[key].label;
const dot = style => '<span class="swatch" aria-hidden="true" style="--swatch:' + styles[style].color + '"></span>';
const link = (text, url) => '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + escape(text) + '</a>';
const setup = byId('setup');
let settings = { ...defaults };
let recipe = calculate(settings);
let inputFrame;
let referenceId = anchors[0].id;

const plot = new RecipePlot(byId('plot'), byId('plot-tooltip'), inspectPoint);

byId('anchor-count').textContent = anchors.length;
byId('reports-count').textContent = reports.length + ' reports';
byId('variance').textContent = Math.round(atlas.axes.reduce((sum, axis) => sum + axis.variance, 0) * 100) + '%';

byId('sliders').innerHTML = traits.map(t =>
  '<div class="trait"><label class="trait-label" for="' + t.key + '">' + t.label +
  '<output id="' + t.key + '-value" for="' + t.key + '"></output></label>' +
  '<input type="range" id="' + t.key + '" min="0" max="100" value="' + defaults[t.key] + '">' +
  '<span class="range-labels" aria-hidden="true"><span>' + t.low + '</span><span>' + t.high + '</span></span></div>'
).join('');
byId('presets').innerHTML = Object.entries(styles).map(([id, style]) =>
  '<button type="button" data-preset="' + id + '">' + style.label + '</button>'
).join('');
byId('legend').innerHTML = Object.keys(styles).map(id =>
  '<span class="legend-item">' + dot(id) + labelOf(id) + '</span>'
).join('') + '<span class="legend-item"><span class="swatch live-swatch" aria-hidden="true"></span>Your dough</span>';
byId('axes').innerHTML = atlas.axes.map((axis, i) =>
  '<dt>PC ' + (i + 1) + '</dt><dd>' + pct(axis.variance * 100) + ' · ' +
  axis.loadings.slice(0, 3).map(({ feature, value }) => (value >= 0 ? '+' : '−') + feature).join(' · ') + '</dd>'
).join('');
byId('point-picker').insertAdjacentHTML('beforeend', Object.keys(styles).map(style =>
  '<optgroup label="' + escape(labelOf(style)) + '">' +
  anchors.filter(a => a.style === style).map(a =>
    '<option value="' + a.id + '">' + escape(a.name + ' · ' + a.by) + '</option>'
  ).join('') + '</optgroup>'
).join(''));
byId('filter').insertAdjacentHTML('beforeend', Object.keys(styles).map(id =>
  '<option value="' + id + '">' + escape(labelOf(id)) + '</option>'
).join(''));

function applyControls() {
  const { oven, surface, style } = settings;
  const limits = ovens[oven];
  byId('ovenTemp').min = limits.min;
  byId('ovenTemp').max = limits.max;
  byId('oven-temp-label').textContent = oven === 'home' ? 'Max oven setting (°F)' : 'Max stone temperature (°F)';
  for (const option of byId('surface').options) option.disabled = oven !== 'home' && option.value !== 'stone';
  for (const input of setup.elements) {
    if (input.name) input.value = settings[input.name];
  }
  for (const { key } of traits) byId(key).value = settings[key];
  for (const button of byId('presets').querySelectorAll('button')) {
    const selected = button.dataset.preset === style && ((style === 'pan') === (surface === 'pan'));
    button.setAttribute('aria-pressed', String(selected));
  }
  update();
}

function adjustStyle(style, values = styles[style].profile, hours = settings.hours) {
  const profile = Object.fromEntries(traits.map(({ key }, i) => [key, values[i]]));
  const setupChange = style === 'pan'
    ? { oven: 'home', surface: 'pan', ovenTemp: settings.oven === 'home' ? settings.ovenTemp : ovens.home.temp }
    : { surface: settings.surface === 'pan' ? 'stone' : settings.surface };
  settings = normalize({ ...settings, ...profile, ...setupChange, style, hours });
  applyControls();
}

function readInputs(event) {
  const element = event.target;
  if (element.type === 'number' && (element.value === '' || !element.validity.valid)) return;
  const key = element.name || element.id;
  const options = { [key]: element.value };
  if (key === 'oven') {
    options.ovenTemp = ovens[element.value].temp;
    options.surface = 'stone';
  }
  if (key === 'surface' && element.value === 'pan') options.style = 'pan';
  if ((key === 'oven' || key === 'surface') && options.surface !== 'pan' && settings.style === 'pan') options.style = 'neo';
  settings = normalize({ ...settings, ...options });
  if (key === 'oven' || key === 'surface') {
    applyControls();
  } else if (!inputFrame) {
    inputFrame = requestAnimationFrame(() => {
      inputFrame = null;
      update();
    });
  }
}

function update() {
  recipe = calculate(settings);
  byId('style-fit').textContent = recipe.styleLabel;
  byId('mass').textContent = formatGrams(recipe.mass);
  byId('batch-summary').textContent = settings.count === 1
    ? '1 × ' + settings.diameter + '″ ' + (settings.surface === 'pan' ? 'round pan' : 'pizza')
    : settings.count + ' × ' + settings.diameter + '″ · ' + recipe.ball + ' g each';
  byId('hydration').textContent = pct(recipe.hydration);
  byId('duration').textContent = formatHours(recipe.hours);
  byId('bake-temp').textContent = recipe.bake.temp + '°F';
  byId('bake-label').textContent = recipe.bake.kind;
  byId('ingredients').innerHTML = recipe.ingredients.map(i =>
    '<tr><td>' + escape(i.name) + '</td><td>' + formatGrams(i.grams) + '</td><td>' + pct(i.pct, 2) + '</td></tr>'
  ).join('');
  for (const { key } of traits) {
    byId(key + '-value').textContent = settings[key] + ' / 100';
    byId(key).style.setProperty('--fill', settings[key] + '%');
  }
  byId('hours-value').textContent = formatHours(settings.hours);
  byId('hours').style.setProperty('--fill', 100 * (settings.hours - 3) / 93 + '%');

  const fit = fitNote(recipe);
  const isTight = settings.oven === 'pi' && settings.diameter > 12;
  byId('fit-note').innerHTML = (fit
    ? '<p class="' + (isTight ? 'callout' : '') + '">' + escape(fit) + ' ' + link('Pi specs', sources.pi) + '</p>'
    : '') + (isTight ? '<button type="button" class="text-button" data-size="12">Use a 12″ round</button>' : '') +
    '<p>' + (settings.oven === 'home' && settings.surface === 'pan'
      ? 'A thin layer of olive oil for the pan is additional.'
      : 'Use a little extra flour for shaping and the peel.') + '</p>';

  const plan = recipe.plan;
  byId('schedule-total').textContent = formatHours(recipe.hours) + ' before baking';
  byId('ferment-bar').innerHTML = ['mix', 'bulk', 'cold', 'proof'].filter(k => plan[k] > 0.01).map(k =>
    '<span class="' + k + '" style="flex-grow:' + plan[k] + '"></span>'
  ).join('');
  byId('timeline').innerHTML = schedule(recipe).map(step =>
    '<li><span class="when">' + (step.at ? '+' + formatHours(step.at) : 'Start') + '</span>' +
    '<div><h3>' + escape(step.title) + '</h3><p>' + escape(step.text) + '</p></div></li>'
  ).join('');

  const confidence = byId('confidence');
  confidence.classList.toggle('caution', recipe.constrained);
  confidence.textContent = recipe.constrained ? 'Limited evidence for this target' : 'Near published formulas';
  byId('outcome').innerHTML = recipe.outcomes.map(o =>
    '<div class="outcome-row"><strong>' + o.label + '</strong><span>' + o.text + '</span></div>'
  ).join('');

  const notes = [
    recipe.hydration >= 68
      ? 'The higher water content gives the rim room to expand. Use damp hands during folds and a light dusting of flour during shaping.'
      : 'The firmer mix is easier to pick up and launch. A fully proofed ball should relax as you stretch it.',
  ];
  if (settings.oven !== 'home' && recipe.bake.temp >= 680) {
    notes.push('The hot stone profile uses a lean dough. Keeping added sugar and oil at zero gives the base time to cook before the rim overbrowns.');
  } else if (settings.surface === 'steel') {
    notes.push('Steel transfers heat quickly. Watch the underside early in the bake.');
  } else if (settings.surface === 'pan') {
    notes.push('Contact with the oiled pan helps crisp the base. Lift a corner with a spatula and check it before pulling the pizza.');
  }
  if (settings.hours < 8 && settings.flavor >= 65) notes.push('This time window limits fermented flavor. Increase the time until launch for a longer proof.');
  const yeastGrams = recipe.ingredients.find(i => i.name === 'Instant dry yeast').grams;
  if (yeastGrams < .2) notes.push('Use a small scale that reads to 0.01 g for the yeast.');
  const related = reports.find(report => report.anchor === recipe.nearest[0].id) ??
    reports.find(report => report.style === recipe.family);
  byId('drivers').innerHTML = notes.map(note => '<p>' + escape(note) + '</p>').join('') +
    (related ? '<p><strong>Reader bake:</strong> ' + link(related.title, related.url) + '</p>' : '');

  byId('nearest').innerHTML = recipe.nearest.map(a =>
    '<article class="ref-card panel"><p class="eyeline">' + dot(a.style) + escape(a.by) + '</p>' +
    '<h3>' + link(a.name, a.url) + '</h3><p class="recipe-bits">' + pct(a.hydration) + ' water · ' +
    formatHours(a.hours) + ' · ' + escape(flours[a.flour].label) + '</p><p>' + escape(a.note) + '</p></article>'
  ).join('');
  plot.setRecipe(recipe);
}

function inspectPoint(id) {
  byId('point-picker').value = id;
  plot.select(id);
  const point = anchors.find(a => a.id === id);
  byId('point-details').innerHTML = point
    ? '<p>' + pct(point.hydration) + ' water · ' + formatHours(point.hours) + ' · ' + escape(point.note) + '</p>' +
      '<div class="point-actions">' + link('Read the formula', point.url) +
      '<button class="text-button" type="button" data-start="' + point.id + '">Use as starting point</button></div>'
    : '';
}

function renderResearch() {
  byId('research-findings').innerHTML = findings.map(f =>
    '<article class="panel finding"><h3>' + escape(f.title) + '</h3><p>' + escape(f.note) + '</p>' + link(f.label, f.url) + '</article>'
  ).join('');
  byId('reports').innerHTML = reports.map(r =>
    '<article class="report-card"><p class="eyeline">' + dot(r.style) + escape(r.by) + '</p>' +
    '<h3>' + escape(r.title) + '</h3><p>' + escape(r.note) + '</p>' + link('Read the thread', r.url) + '</article>'
  ).join('');
  byId('methodology').innerHTML =
    '<p>Flour, water, salt, fat, sweetener and yeast were transcribed by weight when available. ' +
    'Volume conversions use 6 g per teaspoon of table salt, 4.2 g for sugar, 3.1 g for instant yeast and 13 g per tablespoon of olive oil. ' +
    'Instant dry yeast equivalents use approximately 80% of active dry weight and one-third the fresh yeast weight. ' +
    'Extra pan oil and toppings are outside the dough formula. ' + link('Ingredient weight reference', sources.chart) + '</p>' +
    '<p>The map uses the first three principal components of seven standardized inputs: hydration, salt, fat, sugar, log yeast dose, log time, and share of time cold. ' +
    'Ranges are represented by a documented choice. The axes compress variation in the formulas and process. Sensory traits are editorial estimates based on recipe descriptions, methods and anecdotal bake reports.</p>' +
    '<p>The generator blends compatible straight-dough references, adapts water and dough mass to your targets and flour, and estimates instant yeast from time and temperature. ' +
    'Poolish, butter and dough-improver formulas supply comparison points. The generated instructions use a single mix and commercial yeast. Use dough readiness, underside color and oven behavior to judge your own bake.</p>';
  renderComparison();
}

function renderComparison() {
  const filter = byId('filter').value;
  const rows = anchors.filter(a => filter === 'all' || filter === a.style);
  if (!rows.some(a => a.id === referenceId)) referenceId = rows[0].id;
  byId('comparison-body').innerHTML = rows.map(a =>
    '<tr><td><button data-reference="' + a.id + '" type="button" aria-pressed="' + (referenceId === a.id) + '">' +
    escape(a.name) + '</button><br><span class="minor">' + escape(a.by) + '</span></td><td>' + escape(labelOf(a.style)) + '</td>' +
    [a.hydration, a.salt, a.oil, a.sugar, a.yeast].map(value => '<td>' + pct(value, 2) + '</td>').join('') +
    '<td>' + formatHours(a.hours) + '</td></tr>'
  ).join('');
  showReference(referenceId);
}

function showReference(id) {
  const selected = anchors.find(a => a.id === id);
  referenceId = id;
  for (const button of byId('comparison-body').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.reference === id));
  const linked = reports.filter(r => r.anchor === id);
  byId('reference-details').innerHTML = '<h3>' + escape(selected.name + ' · ' + selected.by) + '</h3>' +
    '<p>' + escape(selected.note) + '</p><p>' + link('Open published recipe', selected.url) + '</p>' +
    linked.map(r => '<p><strong>Reader bake:</strong> ' + escape(r.note) + ' ' + link('Read the thread', r.url) + '</p>').join('');
}

function route() {
  const showResearch = location.hash === '#research';
  byId('workbench').hidden = showResearch;
  byId('research').hidden = !showResearch;
  for (const [id, active] of [['workbench-nav', !showResearch], ['research-nav', showResearch]]) {
    if (active) byId(id).setAttribute('aria-current', 'page');
    else byId(id).removeAttribute('aria-current');
  }
  if (location.hash === '#research' || location.hash === '#workbench') window.scrollTo(0, 0);
}

async function copyRecipe() {
  const text = recipeText(recipe);
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.className = 'sr-only';
    document.body.append(area);
    area.select();
    copied = document.execCommand('copy');
    area.remove();
    byId('copy').focus();
  }
  byId('copy').textContent = copied ? 'Copied' : 'Copy failed';
  byId('copy-status').textContent = copied ? 'Recipe copied to clipboard.' : 'The browser could not copy the recipe.';
  setTimeout(() => { byId('copy').textContent = 'Copy'; }, 1800);
}

setup.addEventListener('input', readInputs);
setup.addEventListener('change', event => {
  if (event.target.type === 'number') {
    const input = event.target;
    settings = normalize({ ...settings, [input.name]: input.value });
    input.value = settings[input.name];
    update();
  }
});
setup.addEventListener('submit', e => e.preventDefault());
byId('sliders').addEventListener('input', readInputs);
byId('presets').addEventListener('click', e => {
  const preset = e.target.closest('[data-preset]');
  if (preset) adjustStyle(preset.dataset.preset);
});
byId('reset').addEventListener('click', () => {
  settings = { ...defaults };
  applyControls();
  inspectPoint('');
  byId('view-mode').value = '3d';
  plot.setMode('3d');
});
byId('fit-note').addEventListener('click', e => {
  if (!e.target.matches('[data-size]')) return;
  settings = normalize({ ...settings, diameter: e.target.dataset.size });
  applyControls();
  byId('diameter').focus();
});
byId('point-picker').addEventListener('change', e => inspectPoint(e.target.value));
byId('point-details').addEventListener('click', e => {
  const point = anchors.find(a => a.id === e.target.dataset.start);
  if (point) adjustStyle(point.style, point.traits, point.hours);
});
byId('view-mode').addEventListener('change', e => plot.setMode(e.target.value));
byId('zoom-in').addEventListener('click', () => plot.magnify(1.18));
byId('zoom-out').addEventListener('click', () => plot.magnify(1 / 1.18));
byId('reset-view').addEventListener('click', () => plot.reset());
byId('copy').addEventListener('click', copyRecipe);
byId('filter').addEventListener('change', renderComparison);
byId('comparison-body').addEventListener('click', e => {
  const id = e.target.dataset.reference;
  if (id) {
    showReference(id);
    byId('reference-details').scrollIntoView({ block: 'nearest' });
  }
});
window.addEventListener('hashchange', route);
renderResearch();
applyControls();
route();

