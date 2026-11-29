// Tumbleworks renderer — paints the world on a canvas scaled from the 1280x720 logical
// field, plus the toolbar, the scene buttons, the HUD and the title/help/pause overlays.
// Everything drawn here is plain canvas 2D; no images, no network, no fonts to fetch.

import { FIELD, FONT, PALETTE, SCENES, TOOLS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TOOLBAR_HEIGHT = 56;
const SCENE_BAR_HEIGHT = 44;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let view = { scale: 1, offsetX: 0, offsetY: 0 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const scale = Math.min(w / FIELD.width, h / FIELD.height);
    view = { scale, offsetX: (w - FIELD.width * scale) / 2, offsetY: (h - FIELD.height * scale) / 2 };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.offsetX) / view.scale,
      y: (clientY - rect.top - view.offsetY) / view.scale,
    };
  }

  function drawBackground(world) {
    const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(1, PALETTE.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Faint blueprint grid.
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= FIELD.width; x += 64) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, FIELD.height);
    }
    for (let y = 0; y <= FIELD.height; y += 64) {
      ctx.moveTo(0, y);
      ctx.lineTo(FIELD.width, y);
    }
    ctx.stroke();
    // Ground: dirt with a grassy top edge.
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 12; x < FIELD.width; x += 46) {
      ctx.fillRect(x, FIELD.groundY + 22 + (x % 3) * 6, 18, 5);
    }
  }

  function drawBody(body) {
    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(body.angle);
    ctx.fillStyle = body.color;
    ctx.strokeStyle = body.edge;
    ctx.lineWidth = 2;
    if (body.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // A spoke so spin is visible; a wheel gets a hub and spokes.
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(body.radius * 0.85, 0);
      ctx.stroke();
      if (body.wheel) {
        ctx.beginPath();
        ctx.arc(0, 0, body.radius * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fill();
        for (let i = 1; i < 4; i += 1) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * body.radius * 0.9, Math.sin(a) * body.radius * 0.9);
          ctx.stroke();
        }
      }
    } else {
      const hw = body.width / 2;
      const hh = body.height / 2;
      ctx.beginPath();
      ctx.rect(-hw, -hh, body.width, body.height);
      ctx.fill();
      ctx.stroke();
      // Wood grain or a seam, so boxes read as solid material.
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw + 5, 0);
      ctx.lineTo(hw - 5, 0);
      ctx.stroke();
      if (body.target) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.font = 'bold 20px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', 0, 1);
      }
    }
    ctx.restore();
    if (body.sleeping) {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.font = '11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('z', body.x, body.y - (body.radius || body.height / 2) - 6);
    }
    if (body.pinned || body.static) {
      // A small pin mark on frozen bodies.
      ctx.fillStyle = '#f2c94c';
      ctx.beginPath();
      ctx.arc(body.x, body.y - (body.radius || body.height / 2) - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawConstraints(world) {
    for (const c of world.constraints) {
      const a = anchorOf(c, 'A');
      const b = anchorOf(c, 'B');
      if (!a || !b) continue;
      if (c.type === 'rod') {
        ctx.strokeStyle = '#d8c08a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      } else {
        // A spring as a zig-zag coil.
        ctx.strokeStyle = '#7fd4e6';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = -dy / dist;
        const ny = dx / dist;
        const coils = 7;
        ctx.moveTo(a.x, a.y);
        for (let i = 1; i < coils; i += 1) {
          const t = i / coils;
          const off = (i % 2 === 0 ? 1 : -1) * 7;
          ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
        }
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  function anchorOf(c, which) {
    const body = which === 'A' ? c.bodyA : c.bodyB;
    const local = which === 'A' ? c.localA : c.localB;
    if (!body) return { x: local.x, y: local.y };
    const cos = Math.cos(body.angle);
    const sin = Math.sin(body.angle);
    return { x: body.x + local.x * cos - local.y * sin, y: body.y + local.x * sin + local.y * cos };
  }

  function drawParticles(world) {
    for (const p of world.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const flash of world.flashes) {
      const t = flash.life / flash.maxLife;
      const gradient = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, flash.radius);
      gradient.addColorStop(0, `rgba(255, 220, 120, ${0.85 * t})`);
      gradient.addColorStop(0.5, `rgba(229, 83, 75, ${0.45 * t})`);
      gradient.addColorStop(1, 'rgba(229, 83, 75, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(flash.x, flash.y, flash.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawGrabLine(inputState) {
    if (!inputState || !inputState.grabBody) return;
    ctx.strokeStyle = 'rgba(242, 201, 76, 0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(inputState.grabBody.x, inputState.grabBody.y);
    ctx.lineTo(inputState.mouse.x, inputState.mouse.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#f2c94c';
    ctx.beginPath();
    ctx.arc(inputState.mouse.x, inputState.mouse.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawAimLine(inputState) {
    if (!inputState || !inputState.aimFrom) return;
    ctx.strokeStyle = 'rgba(127, 212, 230, 0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(inputState.aimFrom.x, inputState.aimFrom.y);
    ctx.lineTo(inputState.mouse.x, inputState.mouse.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawToolbar(ui) {
    // Top bar: tool buttons.
    ctx.fillStyle = PALETTE.toolbar;
    ctx.fillRect(0, 0, FIELD.width, TOOLBAR_HEIGHT);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, TOOLBAR_HEIGHT - 1, FIELD.width, 1);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 20px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('TUMBLEWORKS', 14, TOOLBAR_HEIGHT / 2);
    let x = 190;
    for (const tool of TOOLS) {
      const active = ui.tool === tool.id;
      const w = 74;
      ctx.fillStyle = active ? PALETTE.accent : PALETTE.panel;
      roundRect(x, 8, w, TOOLBAR_HEIGHT - 16, 8);
      ctx.fill();
      ctx.strokeStyle = active ? '#fff3c4' : PALETTE.panelEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = active ? '#1a2130' : PALETTE.text;
      ctx.font = 'bold 13px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText(`${tool.key} ${tool.label}`, x + w / 2, TOOLBAR_HEIGHT / 2);
      x += w + 6;
    }
    // Right side: gravity, wind, time scale.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '13px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(`Gravity: ${ui.gravityName}  ·  Wind: ${ui.wind > 0 ? '+' : ''}${ui.wind}  ·  ${ui.timeScale}x`, FIELD.width - 14, TOOLBAR_HEIGHT / 2);
    // Scene bar: the six demo scenes.
    const sy = TOOLBAR_HEIGHT + 6;
    ctx.fillStyle = 'rgba(26, 33, 48, 0.85)';
    roundRect(10, sy, 560, SCENE_BAR_HEIGHT - 12, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('Scenes:', 22, sy + (SCENE_BAR_HEIGHT - 12) / 2);
    let sx = 78;
    for (const scene of SCENES) {
      const active = ui.sceneId === scene.id;
      ctx.fillStyle = active ? '#39445c' : 'transparent';
      roundRect(sx, sy + 4, 72, SCENE_BAR_HEIGHT - 20, 6);
      ctx.fill();
      ctx.fillStyle = active ? PALETTE.text : PALETTE.muted;
      ctx.font = 'bold 12px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText(scene.label, sx + 36, sy + (SCENE_BAR_HEIGHT - 12) / 2);
      sx += 78;
    }
  }

  function drawHud(world, ui) {
    const y = TOOLBAR_HEIGHT + SCENE_BAR_HEIGHT + 14;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '14px ' + FONT;
    const dynamic = world.bodies.filter((b) => b.invMass > 0).length;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`Objects: ${dynamic}   Score: ${world.score}   Best: ${world.best}`, 14, y);
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'right';
    ctx.fillText(`FPS: ${ui.fps}   ${ui.paused ? 'PAUSED' : 'Running'}`, FIELD.width - 14, y);
    ctx.textAlign = 'left';
    // Challenge strip.
    const ch = world.challenge;
    if (ch.id) {
      const cy = y + 22;
      const color = ch.status === 'won' ? PALETTE.good : ch.status === 'running' ? PALETTE.accent : PALETTE.muted;
      ctx.fillStyle = 'rgba(26, 33, 48, 0.85)';
      const text = `Challenge: ${ch.label} — ${ch.detail}`;
      const w = ctx.measureText(text).width + 24;
      roundRect(10, cy - 13, w, 26, 8);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.font = 'bold 13px ' + FONT;
      ctx.fillText(text, 22, cy);
    }
    // Tool hint at the bottom.
    const tool = TOOLS.find((t) => t.id === ui.tool);
    if (tool) {
      ctx.fillStyle = 'rgba(26, 33, 48, 0.8)';
      const hint = `${tool.label}: ${tool.hint}   ·   Space pause · R reset scene · C clear · G gravity · H help`;
      const w = ctx.measureText(hint).width + 20;
      roundRect(10, FIELD.height - 34, w, 26, 8);
      ctx.fill();
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '12px ' + FONT;
      ctx.fillText(hint, 20, FIELD.height - 21);
    }
  }

  function drawOverlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(10, 13, 20, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    const w = 640;
    const h = 120 + lines.length * 30;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent || PALETTE.accent;
    ctx.font = 'bold 34px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(title, FIELD.width / 2, y + 52);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '16px ' + FONT;
    lines.forEach((line, i) => {
      ctx.fillText(line, FIELD.width / 2, y + 96 + i * 30);
    });
  }

  function drawTitle(world) {
    // A compact banner at the top, so the built tower stays visible behind it: the
    // cover shot shows the title, the toolbar and the tower all at once.
    const w = 680;
    const h = 150;
    const x = (FIELD.width - w) / 2;
    const y = 130;
    ctx.fillStyle = 'rgba(16, 20, 30, 0.82)';
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 40px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('TUMBLEWORKS', FIELD.width / 2, y + 52);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '16px ' + FONT;
    ctx.fillText('A 2D physics sandbox — build it, break it, launch it.', FIELD.width / 2, y + 88);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '14px ' + FONT;
    ctx.fillText('Press Space or click to play  ·  H for help', FIELD.width / 2, y + 118);
  }

  function drawHelp() {
    drawOverlay('HOW TO PLAY', [
      '1–9  tools: Ball · Box · Plank · Wheel · Rope · Spring · Bomb · Grab · Erase',
      'Rope / Spring: drag from one body to another to tie them together',
      'P  pin or unpin the body under the mouse · Space  pause · R  reset scene',
      'C  clear the field · G  gravity (Moon / Earth / Jupiter / Zero-G)',
      'W / S  wind · T  slow motion · Click a scene button to load a demo',
      'Press H or Esc to close this help',
    ], '#7fd4e6');
  }

  function drawPaused() {
    drawOverlay('PAUSED', ['Press Space to keep playing.'], '#7fd4e6');
  }

  function drawOver(world) {
    const ch = world.challenge;
    const won = ch.status === 'won';
    drawOverlay(won ? 'CHALLENGE COMPLETE!' : 'WELL PLAYED', [
      won ? ch.detail : `Score: ${world.score}   Best: ${world.best}`,
      won ? `Score: ${world.score}   Best: ${world.best}` : 'Press R for a fresh scene, or keep building.',
      'Space to play again · C to clear the field',
    ], won ? PALETTE.good : PALETTE.accent);
  }

  function draw(state, screen, ui, inputState) {
    resize();
    ctx.save();
    const shakeX = state.world && state.world.shake ? (Math.random() - 0.5) * state.world.shake : 0;
    const shakeY = state.world && state.world.shake ? (Math.random() - 0.5) * state.world.shake : 0;
    ctx.translate(view.offsetX + shakeX * view.scale, view.offsetY + shakeY * view.scale);
    ctx.scale(view.scale, view.scale);
    drawBackground(state.world);
    drawConstraints(state.world);
    for (const body of state.world.bodies) {
      if (body.kind === 'ground' || body.kind === 'wall') continue;
      drawBody(body);
    }
    drawParticles(state.world);
    drawGrabLine(inputState);
    drawAimLine(inputState);
    drawToolbar(ui);
    drawHud(state.world, ui);
    if (screen === SCREEN_TITLE) drawTitle(state.world);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(state.world);
    else if (ui.showHelp) drawHelp();
    ctx.restore();
  }

  return { draw, resize, toWorld };
}

