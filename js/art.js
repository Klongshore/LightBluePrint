/*
 * Tumblewright drawing. Everything is drawn with canvas paths in board units
 * (one square is 20 units), so it stays sharp at any size.
 */
(function (root) {
  'use strict';
  const TW = root.TW;
  const CELL = TW.CELL;

  const WOOD = { fill: '#e7ad5c', dark: '#8a5a2b', light: '#f6cf8c' };
  const STEEL = { fill: '#a3b1bd', dark: '#55626d', light: '#d4dde4' };
  const MARBLE_COLORS = ['#e4572e', '#2e86de', '#f2c14e', '#38a169', '#9b59b6', '#16a5a5', '#ef6f9a', '#f08a24'];

  function marbleColor(i) { return MARBLE_COLORS[((i % MARBLE_COLORS.length) + MARBLE_COLORS.length) % MARBLE_COLORS.length]; }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ------------------------------------------------------------------ backdrop

  function drawBackdrop(ctx) {
    const W = TW.WIDTH, H = TW.HEIGHT;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#dcb67f');
    g.addColorStop(1, '#cfa36a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // pegboard holes
    ctx.fillStyle = 'rgba(120, 80, 40, 0.38)';
    for (let y = 5; y < H; y += 10) {
      for (let x = 5; x < W; x += 10) {
        ctx.beginPath();
        ctx.arc(x, y, 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // faint square lines so it's easy to see where parts go
    ctx.strokeStyle = 'rgba(110, 70, 30, 0.16)';
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    for (let i = 1; i < TW.COLS; i++) { ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, H); }
    for (let i = 1; i < TW.ROWS; i++) { ctx.moveTo(0, i * CELL); ctx.lineTo(W, i * CELL); }
    ctx.stroke();
  }

  // ------------------------------------------------------------------ tiles

  function drawTile(ctx, tile, c, r, time) {
    const x = c * CELL, y = r * CELL;
    switch (tile) {
      case TW.TILE.NOBUILD: {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, CELL, CELL);
        ctx.clip();
        ctx.fillStyle = 'rgba(90, 55, 25, 0.16)';
        ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = 'rgba(90, 55, 25, 0.32)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (let k = -CELL; k < CELL; k += 4) { ctx.moveTo(x + k, y + CELL); ctx.lineTo(x + k + CELL, y); }
        ctx.stroke();
        ctx.restore();
        break;
      }
      case TW.TILE.WALL: {
        ctx.fillStyle = '#4b5059';
        ctx.fillRect(x, y, CELL, CELL);
        ctx.fillStyle = '#646a74';
        ctx.fillRect(x, y, CELL, 2);
        ctx.fillStyle = '#373b42';
        ctx.fillRect(x, y + CELL - 1.5, CELL, 1.5);
        ctx.fillStyle = '#7d848f';
        for (const [bx, by] of [[3.5, 4.5], [16.5, 4.5], [3.5, 15.5], [16.5, 15.5]]) {
          ctx.beginPath();
          ctx.arc(x + bx, y + by, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case TW.TILE.HOPPER: {
        ctx.fillStyle = '#7a5a1e';
        ctx.beginPath();
        ctx.moveTo(x + 1, y);
        ctx.lineTo(x + 19, y);
        ctx.lineTo(x + 14, y + 10);
        ctx.lineTo(x + 6, y + 10);
        ctx.closePath();
        ctx.fill();
        const g = ctx.createLinearGradient(x, y, x + CELL, y);
        g.addColorStop(0, '#9c7426');
        g.addColorStop(0.45, '#f2cf6b');
        g.addColorStop(1, '#a87b22');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + 2, y);
        ctx.lineTo(x + 18, y);
        ctx.lineTo(x + 13.5, y + 9);
        ctx.lineTo(x + 6.5, y + 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#3a2a10';
        ctx.fillRect(x + 7.2, y + 8, 5.6, 3);
        break;
      }
      case TW.TILE.GOAL: {
        // a woven basket; its walls match the collision posts at 0.1 and 0.9
        const glow = 0.18 + 0.08 * Math.sin(time * 3);
        ctx.fillStyle = `rgba(120, 230, 120, ${glow})`;
        ctx.beginPath();
        ctx.ellipse(x + 10, y + 13, 12, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2f6b37';
        ctx.beginPath();
        ctx.moveTo(x + 1.2, y + 5);
        ctx.lineTo(x + 18.8, y + 5);
        ctx.lineTo(x + 17.5, y + 19.5);
        ctx.lineTo(x + 2.5, y + 19.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#18391d';
        ctx.fillRect(x + 3, y + 5.5, 14, 4);
        ctx.strokeStyle = '#6cc27a';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) { ctx.moveTo(x + 2.4, y + 10.5 + k * 2.4); ctx.lineTo(x + 17.6, y + 10.5 + k * 2.4); }
        for (let k = 0; k < 5; k++) { ctx.moveTo(x + 4 + k * 3, y + 9.5); ctx.lineTo(x + 4.3 + k * 2.9, y + 19.2); }
        ctx.stroke();
        ctx.fillStyle = '#8fdc95';
        ctx.fillRect(x + 1, y + 4, 18, 1.6);
        break;
      }
      case TW.TILE.GRINDER: {
        ctx.fillStyle = '#3b2b2b';
        ctx.fillRect(x, y + 6, CELL, 14);
        // two spinning cutters
        for (const cx of [x + 5.5, x + 14.5]) {
          ctx.save();
          ctx.translate(cx, y + 8);
          ctx.rotate(time * 6 * (cx < x + 10 ? 1 : -1));
          ctx.fillStyle = '#b8bec6';
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            ctx.lineTo(Math.cos(a) * 5, Math.sin(a) * 5);
            ctx.lineTo(Math.cos(a + 0.39) * 3, Math.sin(a + 0.39) * 3);
          }
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#5b6066';
          ctx.beginPath();
          ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        // hazard stripes on the housing
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y + 12, CELL, 8);
        ctx.clip();
        ctx.fillStyle = '#e2b13c';
        ctx.fillRect(x, y + 12, CELL, 8);
        ctx.fillStyle = '#2a2020';
        for (let k = -8; k < CELL; k += 5) {
          ctx.beginPath();
          ctx.moveTo(x + k, y + 20);
          ctx.lineTo(x + k + 2.5, y + 20);
          ctx.lineTo(x + k + 10.5, y + 12);
          ctx.lineTo(x + k + 8, y + 12);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        break;
      }
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ parts

  /** A plank drawn just under the collision line, so marbles look like they sit on it. */
  function plank(ctx, x0, y0, ax, ay, bx, by, pal, thick) {
    const t = thick || 2.8;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len; // points below the line for left-to-right planks
    const s = ny >= 0 ? 1 : -1;
    const ox = nx * s * (t / 2 - 0.2), oy = ny * s * (t / 2 - 0.2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = t + 1;
    ctx.beginPath();
    ctx.moveTo(x0 + ax + ox, y0 + ay + oy);
    ctx.lineTo(x0 + bx + ox, y0 + by + oy);
    ctx.stroke();
    ctx.strokeStyle = pal.fill;
    ctx.lineWidth = t;
    ctx.stroke();
    ctx.strokeStyle = pal.light;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x0 + ax + ox * 0.2, y0 + ay + oy * 0.2);
    ctx.lineTo(x0 + bx + ox * 0.2, y0 + by + oy * 0.2);
    ctx.stroke();
  }

  function drawPart(ctx, part, turn, fixed, c, r, time, running) {
    const x = c * CELL, y = r * CELL;
    const pal = fixed ? STEEL : WOOD;
    const U = (v) => v * CELL;
    switch (part) {
      case 'slant':
        if (turn === 0) plank(ctx, x, y, 0.6, 0.6, U(1) - 0.6, U(1) - 0.6, pal);
        else plank(ctx, x, y, U(1) - 0.6, 0.6, 0.6, U(1) - 0.6, pal);
        break;
      case 'lowslant':
        if (turn === 0) plank(ctx, x, y, 0.6, U(0.3), U(1) - 0.6, U(0.7), pal);
        else plank(ctx, x, y, U(1) - 0.6, U(0.3), 0.6, U(0.7), pal);
        break;
      case 'belt': {
        const top = y + U(0.35), h = U(0.3);
        ctx.fillStyle = pal.dark;
        roundRect(ctx, x + 0.3, top - 0.3, CELL - 0.6, h + 0.6, h / 2);
        ctx.fill();
        ctx.fillStyle = '#3d3431';
        roundRect(ctx, x + 0.9, top + 0.3, CELL - 1.8, h - 0.6, (h - 0.6) / 2);
        ctx.fill();
        // moving chevrons show which way it runs
        const dir = turn === 0 ? 1 : -1;
        const shift = running ? ((time * TW.BELT_SPEED) % 5) * dir : 0;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2.5, top, CELL - 5, h);
        ctx.clip();
        ctx.strokeStyle = fixed ? '#d4dde4' : '#f3c64e';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let k = -5; k <= CELL + 5; k += 5) {
          const cx = x + k + shift;
          ctx.moveTo(cx - dir * 1.2, top + 1.2);
          ctx.lineTo(cx + dir * 0.6, top + h / 2);
          ctx.lineTo(cx - dir * 1.2, top + h - 1.2);
        }
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = pal.fill;
        for (const rx of [x + 2.6, x + CELL - 2.6]) {
          ctx.beginPath();
          ctx.arc(rx, top + h / 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'crate': {
        ctx.fillStyle = pal.dark;
        ctx.fillRect(x, y, CELL, CELL);
        ctx.fillStyle = pal.fill;
        ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
        ctx.strokeStyle = pal.dark;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 1, y + 7); ctx.lineTo(x + CELL - 1, y + 7);
        ctx.moveTo(x + 1, y + 13); ctx.lineTo(x + CELL - 1, y + 13);
        ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 2); ctx.lineTo(x + CELL - 2, y + CELL - 2);
        ctx.stroke();
        ctx.strokeStyle = pal.light;
        ctx.lineWidth = 0.6;
        ctx.strokeRect(x + 1.3, y + 1.3, CELL - 2.6, CELL - 2.6);
        break;
      }
      case 'funnel': {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        const path = () => {
          ctx.beginPath();
          ctx.moveTo(x + 0.6, y + U(0.4));
          ctx.lineTo(x + U(0.3), y + U(0.8));
          ctx.lineTo(x + U(0.3), y + CELL - 0.4);
          ctx.moveTo(x + CELL - 0.6, y + U(0.4));
          ctx.lineTo(x + U(0.7), y + U(0.8));
          ctx.lineTo(x + U(0.7), y + CELL - 0.4);
        };
        ctx.strokeStyle = pal.dark;
        ctx.lineWidth = 3.2;
        path();
        ctx.stroke();
        ctx.strokeStyle = pal.fill;
        ctx.lineWidth = 2;
        path();
        ctx.stroke();
        break;
      }
      case 'spring': {
        const pad = turn === 1 ? [0.1, 0.4, 0.9, 0.8] : turn === 2 ? [0.1, 0.8, 0.9, 0.4] : [0.1, 0.6, 0.9, 0.6];
        const ax = x + U(pad[0]), ay = y + U(pad[1]), bx = x + U(pad[2]), by = y + U(pad[3]);
        // base box
        ctx.fillStyle = pal.dark;
        ctx.fillRect(x + U(0.1), y + CELL - 3, U(0.8), 3);
        ctx.fillStyle = pal.fill;
        ctx.fillRect(x + U(0.1) + 0.6, y + CELL - 2.4, U(0.8) - 1.2, 1.8);
        // coil
        const mx = (ax + bx) / 2, my = (ay + by) / 2 + 1.5;
        const bottom = y + CELL - 3;
        const loops = 4;
        ctx.strokeStyle = '#6b6f76';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(mx, bottom);
        for (let k = 1; k <= loops * 2; k++) {
          const t = k / (loops * 2);
          ctx.lineTo(mx + (k % 2 ? 4 : -4), bottom + (my - bottom) * t);
        }
        ctx.lineTo(mx, my);
        ctx.stroke();
        // rubber pad
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#7a2518';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(ax, ay + 1.4);
        ctx.lineTo(bx, by + 1.4);
        ctx.stroke();
        ctx.strokeStyle = fixed ? '#c98a80' : '#e0543f';
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      }
      case 'peg': {
        const cx = x + 10, cy = y + 10, rad = 0.22 * CELL;
        const g = ctx.createRadialGradient(cx - 1.4, cy - 1.4, 0.3, cx, cy, rad);
        g.addColorStop(0, '#fff3c0');
        g.addColorStop(0.4, fixed ? '#c3cbd2' : '#e8b847');
        g.addColorStop(1, fixed ? '#5f6a73' : '#8a6118');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ marbles and effects

  function drawMarble(ctx, m, time) {
    const R = TW.RADIUS;
    let alpha = 1;
    let scale = 1;
    if (m.state === 'scored') { alpha = Math.max(0, 1 - (time - m.doneTime) * 2.5); scale = 1 - (time - m.doneTime); }
    if (m.state === 'lost') alpha = Math.max(0, 1 - (time - m.doneTime) * 2);
    if (alpha <= 0 || scale <= 0) return;
    const r = R * scale;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(40, 20, 5, 0.25)';
    ctx.beginPath();
    ctx.ellipse(m.x + 0.8, m.y + 1.2, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(m.x - r * 0.35, m.y - r * 0.4, r * 0.1, m.x, m.y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, marbleColor(m.hue));
    g.addColorStop(1, shade(marbleColor(m.hue), -0.45));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
    ctx.fill();
    // a swirl that turns as it rolls
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(m.x, m.y, r * 0.55, m.spin, m.spin + 1.8);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
    return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
  }

  /** Draws a part centred on a small square canvas, for the tray, the help sheet and dragging. */
  function drawIcon(canvas, part, turn, fixed, cssSize) {
    const dpr = root.devicePixelRatio || 1;
    const size = cssSize || canvas.clientWidth || 40;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    const margin = cssSize ? 0 : 0.15; // a dragged part is drawn at full square size
    const k = canvas.width / (CELL * (1 + margin * 2));
    ctx.setTransform(k, 0, 0, k, CELL * margin * k, CELL * margin * k);
    drawPart(ctx, part, turn, fixed, 0, 0, 0, false);
  }

  /** A soft pulsing ring and arrow on the hopper the next marble comes from. */
  function drawNextHopper(ctx, c, r, time) {
    const x = c * CELL + CELL / 2, y = r * CELL + CELL / 2;
    const a = 0.45 + 0.35 * Math.sin(time * 5);
    ctx.strokeStyle = `rgba(255, 244, 200, ${a})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y - 2, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 244, 200, ${a})`;
    const by = y + 6 + Math.sin(time * 5) * 1.2;
    ctx.beginPath();
    ctx.moveTo(x - 3, by);
    ctx.lineTo(x + 3, by);
    ctx.lineTo(x, by + 3.5);
    ctx.closePath();
    ctx.fill();
  }

  /** Marbles already caught, resting in the bottom of the basket. */
  function drawCaught(ctx, c, r, count) {
    const R = TW.RADIUS * 0.8;
    for (let i = 0; i < count; i++) {
      const col = i % 4, row = Math.floor(i / 4);
      const x = c * CELL + 4.5 + col * 3.7 + (row % 2) * 1.8;
      const y = r * CELL + 17.5 - row * 3.2;
      ctx.fillStyle = marbleColor(i);
      ctx.beginPath();
      ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(x - 0.7, y - 0.7, 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  root.TWArt = { drawBackdrop, drawTile, drawPart, drawMarble, drawIcon, drawNextHopper, drawCaught, marbleColor, roundRect };
})(typeof self !== 'undefined' ? self : this);
