import test from 'node:test';
import assert from 'node:assert/strict';
import { anchors, reports } from '../docs/data.js';
import { atlas, calculate, defaults, fitNote, recipeText, schedule } from '../docs/model.js';

test('Pi starts with a single 13-inch dough ball and a lean hot-oven formula', () => {
  const recipe = calculate();
  assert.equal(recipe.settings.oven, 'pi');
  assert.equal(recipe.settings.diameter, 13);
  assert.equal(recipe.settings.count, 1);
  assert.equal(recipe.hours, 24);
  assert.equal(recipe.launchDiameter, 13);
  assert.equal(recipe.mass, recipe.ball);
  assert.equal(recipe.oil, 0);
  assert.equal(recipe.sugar, 0);
  assert.match(fitNote(recipe), /13″ stone/);
});

test('Texture sliders affect the actual recipe, bake target and point', () => {
  const airy = calculate({ ...defaults, air: 100, crisp: 20 });
  const crisp = calculate({ ...defaults, air: 20, crisp: 100 });
  assert.ok(airy.hydration > crisp.hydration);
  assert.ok(airy.ball > crisp.ball);
  assert.ok(airy.bake.temp > crisp.bake.temp);
  assert.notDeepEqual(airy.position, crisp.position);
});

test('An oversized Pi batch includes an exact smaller launch portion', () => {
  const recipe = calculate({ ...defaults, diameter: 16, count: 3 });
  assert.equal(recipe.mass, 3 * recipe.ball);
  assert.equal(recipe.launchDiameter, 12);
  assert.equal(recipe.launchBall, Math.round(recipe.ball * (12 / 16) ** 2));
  assert.match(schedule(recipe).at(-1).text, /Portion \d+ g.*stretch to 12″/);
  assert.match(recipeText(recipe), /reserve/);
});

test('Three PCA axes are orthonormal and all source formulas have finite coordinates', () => {
  assert.equal(atlas.axes.length, 3);
  assert.equal(atlas.points.length, anchors.length);
  assert.ok(atlas.axes.reduce((sum, axis) => sum + axis.variance, 0) > 0.5);
  for (const [i, a] of atlas.basis.entries()) {
    for (const [j, b] of atlas.basis.entries()) {
      const dot = a.reduce((sum, x, n) => sum + x * b[n], 0);
      assert.ok(Math.abs(dot - Number(i === j)) < 1e-9);
    }
  }
  assert.ok(atlas.points.every(a => a.position.every(Number.isFinite)));
  assert.equal(new Set(anchors.map(a => a.id)).size, anchors.length);
  assert.ok(reports.every(r => !r.anchor || anchors.some(a => a.id === r.anchor)));
});

test('Supported setups yield chronological schedules and formula weights that match the batch', () => {
  for (const oven of ['pi', 'outdoor', 'home']) {
    for (const surface of ['stone', 'steel', 'pan']) {
      for (const hours of [3, 8, 13, 24, 48, 96]) {
        for (const [room, air, crisp, flour] of [[60, 0, 100, 'ap'], [86, 100, 0, 'bread'], [72, 50, 50, '00']]) {
          const r = calculate({ oven, surface, hours, diameter: 8, count: 12, room, air, crisp, flour });
          assert.ok(r.position.every(Number.isFinite));
          assert.ok(r.ingredients.every(i => i.grams >= 0));
          const mass = r.ingredients.reduce((sum, i) => sum + i.grams, 0);
          assert.ok(Math.abs(mass - r.mass) < 1e-8);
          assert.ok(r.plan.cold >= 0);
          const timeline = schedule(r);
          assert.equal(timeline[0].at, 0);
          assert.equal(timeline.at(-1).at, hours);
          assert.ok(timeline.every((step, i) => i === 0 || timeline[i - 1].at <= step.at));
          assert.equal(r.cold > 1, hours >= 13);
          if (oven !== 'home') assert.equal(r.settings.surface, 'stone');
          if (oven === 'home' && surface === 'pan') assert.equal(r.family, 'pan');
        }
      }
    }
  }
});

