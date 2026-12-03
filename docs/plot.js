import { styles } from './data.js';
import { atlas } from './model.js';

const colors = {
  grid: 'rgba(143, 186, 163, .23)', faint: 'rgba(143, 186, 163, .12)',
  axis: 'rgba(174, 208, 186, .52)', text: '#c8dacb', gold: '#ffcc7d', dark: '#132a23',
};
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const mix = (a, b, t) => a + (b - a) * t;
const shell = Math.max(3, Math.ceil(Math.max(...atlas.points.flatMap(a => a.position.map(Math.abs)))));

export class RecipePlot {
  constructor(canvas, tooltip, onSelect) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.tooltip = tooltip;
    this.onSelect = onSelect;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.screenPoints = [];
    this.mode = '3d';
    this.reset();
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', event => this.down(event));
    canvas.addEventListener('pointermove', event => this.move(event));
    canvas.addEventListener('pointerup', event => this.up(event));
    canvas.addEventListener('pointercancel', () => { this.pointer = null; });
    canvas.addEventListener('pointerleave', () => { this.tooltip.hidden = true; });
    canvas.addEventListener('keydown', event => this.key(event));
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpi = Math.min(2.5, window.devicePixelRatio || 1);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * dpi);
    this.canvas.height = Math.round(height * dpi);
    this.context.setTransform(dpi, 0, 0, dpi, 0, 0);
    this.update();
  }

  reset() {
    this.yaw = -0.64;
    this.pitch = 0.38;
    this.zoom = 1;
    this.update();
  }

  setMode(mode) {
    this.mode = mode;
    this.tooltip.hidden = true;
    this.reset();
  }

  magnify(by) {
    this.zoom = clamp(this.zoom * by, 0.7, 1.85);
    this.update();
  }

  select(id) {
    this.selectedId = id;
    this.update();
  }

  setRecipe(recipe) {
    this.recipe = recipe;
    this.live ??= recipe.position;
    if (this.reduced) this.live = recipe.position;
    this.update();
  }

  update() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
  }

  project(point) {
    const { width, height, zoom } = this;
    if (this.mode !== '3d') {
      const horizontal = Number(this.mode[0]) - 1;
      const vertical = Number(this.mode[1]) - 1;
      const units = Math.min(width - 74, height - 70) / (2 * shell) * zoom;
      return { x: width * 0.5 + point[horizontal] * units, y: height * 0.49 - point[vertical] * units, depth: 0, ratio: 1 };
    }
    const [x, z, y] = point.map(v => v / shell);
    const spinX = x * Math.cos(this.yaw) - z * Math.sin(this.yaw);
    const spinZ = x * Math.sin(this.yaw) + z * Math.cos(this.yaw);
    const rise = y * Math.cos(this.pitch) - spinZ * Math.sin(this.pitch);
    const depth = y * Math.sin(this.pitch) + spinZ * Math.cos(this.pitch);
    const ratio = 5.8 / (5.8 - depth);
    const dimension = Math.min(width * .305, height * .303) * zoom;
    return {
      x: width * 0.50 + spinX * dimension * ratio,
      y: height * 0.46 - rise * dimension * ratio,
      depth,
      ratio,
    };
  }

  line(from, to, color, dash = [], width = 1) {
    const ctx = this.context;
    const a = this.project(from);
    const b = this.project(to);
    ctx.save();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }

  label(point, text, offset = [0, 0], ink = colors.text) {
    const p = this.project(point);
    const ctx = this.context;
    ctx.font = '11px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, p.x + offset[0], p.y + offset[1]);
  }

  grid3D() {
    const limit = shell;
    const ticks = [-limit, -limit / 2, 0, limit / 2, limit];
    const side = Math.sin(this.yaw) > 0 ? -limit : limit;
    const back = Math.cos(this.yaw) > 0 ? -limit : limit;
    for (const value of ticks) {
      const grid = value === 0 ? colors.axis : colors.grid;
      this.line([value, -limit, -limit], [value, limit, -limit], grid);
      this.line([-limit, value, -limit], [limit, value, -limit], grid);
      this.line([value, back, -limit], [value, back, limit], colors.faint);
      this.line([-limit, back, value], [limit, back, value], colors.faint);
      this.line([side, value, -limit], [side, value, limit], colors.faint);
      this.line([side, -limit, value], [side, limit, value], colors.faint);
      if (value !== 0) this.label([value, limit, -limit], (value > 0 ? '+' : '') + value, [0, 13], '#b1c7b7');
    }
    this.line([-limit, limit, -limit], [limit, limit, -limit], colors.axis, [], 1.2);
    this.line([-limit, -limit, -limit], [-limit, limit, -limit], colors.axis, [], 1.2);
    this.line([-limit, -limit, -limit], [-limit, -limit, limit], colors.axis, [], 1.2);
    this.label([limit, limit, -limit], 'PC 1', [22, 23], '#d0dfd3');
    this.label([-limit, -limit, -limit], 'PC 2', [-18, 9], '#d0dfd3');
    this.label([-limit, -limit, limit], 'PC 3', [-16, -10], '#d0dfd3');
  }

  gridPlane() {
    const horizontal = Number(this.mode[0]) - 1;
    const vertical = Number(this.mode[1]) - 1;
    const plane = (x, y) => [0, 1, 2].map(i => i === horizontal ? x : i === vertical ? y : 0);
    const ticks = [-shell, -shell / 2, 0, shell / 2, shell];
    for (const v of ticks) {
      const ink = v === 0 ? colors.axis : colors.grid;
      this.line(plane(v, -shell), plane(v, shell), ink);
      this.line(plane(-shell, v), plane(shell, v), ink);
      this.label(plane(v, -shell), String(v), [0, 13]);
      this.label(plane(-shell, v), String(v), [-15, 0]);
    }
    this.label(plane(shell, -shell), 'PC ' + (horizontal + 1), [0, 28]);
    this.label(plane(-shell, shell), 'PC ' + (vertical + 1), [0, -14]);
  }

  dot(x, y, radius, fill, stroke, width = 1) {
    const ctx = this.context;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  draw() {
    this.frame = null;
    if (!this.width || !this.height) return;
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.mode === '3d') this.grid3D();
    else this.gridPlane();

    const recipe = this.recipe;
    if (recipe) {
      // A short easing lets the current recipe track sliders without a jittery point.
      const delta = Math.hypot(...this.live.map((value, i) => value - recipe.position[i]));
      this.live = delta < .008 ? recipe.position : this.live.map((value, i) => mix(value, recipe.position[i], .32));
      if (delta >= .008) this.update();
      if (this.mode === '3d') this.line(this.live, [this.live[0], this.live[1], -shell], '#f5ba7680', [3, 5]);
      for (const ref of recipe.nearest) this.line(this.live, ref.position, '#ffd08472', [3, 5]);
    }

    const nearestIds = new Set(recipe?.nearest.map(a => a.id));
    this.screenPoints = atlas.points.map(anchor => ({ anchor, ...this.project(anchor.position) })).sort((a, b) => a.depth - b.depth);
    for (const p of this.screenPoints) {
      const active = this.selectedId === p.anchor.id;
      const near = nearestIds.has(p.anchor.id);
      const radius = (near ? 5.3 : 4.1) * p.ratio;
      const color = styles[p.anchor.style].color;
      if (active || near) this.dot(p.x, p.y, radius + (active ? 7 : 4), null, active ? '#f6fff5' : color + '90');
      this.dot(p.x, p.y, radius, color, colors.dark, 1.3);
    }
    if (recipe) {
      const point = this.project(this.live);
      this.dot(point.x, point.y, 21, '#ffca761a');
      this.dot(point.x, point.y, 13, '#ffca762d', '#ffca767f');
      this.dot(point.x, point.y, 6.5, colors.gold, '#442c13', 1.5);
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const x = clamp(point.x + 16, 7, this.width - 82);
      const y = clamp(point.y - 19, 14, this.height - 12);
      ctx.lineWidth = 4;
      ctx.strokeStyle = colors.dark;
      ctx.strokeText('Your dough', x, y);
      ctx.fillStyle = colors.gold;
      ctx.fillText('Your dough', x, y);
      ctx.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = colors.text;
      this.live.forEach((value, i) => ctx.fillText('PC ' + (i + 1) + '  ' + (value >= 0 ? '+' : '') + value.toFixed(2), 13, 16 + i * 15));
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = colors.text;
    ctx.fillText(this.mode === '3d' ? 'Drag to rotate · Select a point' : 'Select a point to inspect it', 13, this.height - 14);
  }

  coordinates(event) {
    const { left, top } = this.canvas.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top];
  }

  nearest(x, y) {
    let best = null;
    let distance = 13;
    for (const point of this.screenPoints) {
      const gap = Math.hypot(point.x - x, point.y - y);
      if (gap < distance) {
        best = point;
        distance = gap;
      }
    }
    return best;
  }

  down(event) {
    if (event.button !== 0) return;
    const [x, y] = this.coordinates(event);
    this.pointer = { x, y, firstX: x, firstY: y, moved: false };
    this.canvas.setPointerCapture(event.pointerId);
    this.tooltip.hidden = true;
  }

  move(event) {
    const [x, y] = this.coordinates(event);
    if (this.pointer) {
      const p = this.pointer;
      if (Math.hypot(x - p.firstX, y - p.firstY) > 4) p.moved = true;
      if (p.moved && this.mode === '3d') {
        this.yaw += (x - p.x) * .009;
        this.pitch = clamp(this.pitch + (y - p.y) * .009, -.95, 1.2);
        this.update();
      }
      p.x = x;
      p.y = y;
      return;
    }
    const point = this.nearest(x, y);
    this.canvas.style.cursor = point ? 'pointer' : this.mode === '3d' ? 'grab' : 'default';
    this.tooltip.hidden = !point;
    if (point) {
      this.tooltip.textContent = point.anchor.name + ' · ' + point.anchor.by;
      this.tooltip.style.left = clamp(point.x + 11, 2, this.width - 191) + 'px';
      this.tooltip.style.top = Math.max(0, point.y - 36) + 'px';
    }
  }

  up(event) {
    if (!this.pointer) return;
    if (!this.pointer.moved) {
      const point = this.nearest(...this.coordinates(event));
      this.onSelect(point?.anchor.id ?? '');
    }
    this.pointer = null;
  }

  key(event) {
    const arrows = {
      ArrowLeft: [-.12, 0], ArrowRight: [.12, 0],
      ArrowUp: [0, -.09], ArrowDown: [0, .09],
    };
    if (this.mode !== '3d' || !Object.hasOwn(arrows, event.key)) return;
    event.preventDefault();
    const [dx, dy] = arrows[event.key];
    this.yaw += dx;
    this.pitch = clamp(this.pitch + dy, -.95, 1.2);
    this.update();
  }
}

