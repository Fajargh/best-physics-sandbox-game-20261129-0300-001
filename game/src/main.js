// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and challenge complete.
//
// ?seed=N fixes the random pattern. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, GRAVITY_PRESETS, STEP, TOOLS } from './config.js';
import { bodyAt, setStatic } from './physics.js';
import { clearDynamic, createRandom, createWorld, detonate, loadScene, removeBody, spawnBall, spawnBox, spawnPlank, spawnRope, spawnSpring, spawnWheel, step } from './world.js';
import { ACTION_CLEAR, ACTION_CONFIRM, ACTION_GRAVITY, ACTION_HELP, ACTION_PAUSE, ACTION_PIN, ACTION_RESET, ACTION_SLOWMO, ACTION_WIND_DOWN, ACTION_WIND_UP, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  world.best = Math.max(readBest(), scene.best);
  let painted = 0;
  function paint() {
    renderer.draw({ world }, scene.screen, uiState(), null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toWorld);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let gravityIndex = 1;
  let timeScale = 1;
  let showHelp = false;
  let fps = 60;
  let frames = 0;
  let fpsTime = 0;
  let wasDown = false;
  let aimStart = null;
  let aimBody = null;
  let grabBody = null;
  let grabOffset = { x: 0, y: 0 };

  const ui = {
    tool: 'ball',
    gravityName: GRAVITY_PRESETS[gravityIndex].name,
    wind: 0,
    timeScale: 1,
    paused: false,
    fps: 60,
    sceneId: world.sceneId,
    showHelp: false,
  };

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    screen = SCREEN_PLAY;
    announce('Playing. Build, break, launch.');
  }

  let announcedWin = false;

  function finishChallenge() {
    // A won challenge is celebrated in the challenge strip, not by ending play: this
    // is a sandbox, and the player may want to keep building after winning.
    if (world.challenge.status === 'won' && !announcedWin) {
      announcedWin = true;
      if (world.score > best) {
        best = world.score;
        saveBest(best);
      }
      announce(`Challenge complete. Score ${world.score}.`);
    }
  }

  function resetScene() {
    loadScene(world, world.sceneId);
    announcedWin = false;
    screen = SCREEN_PLAY;
    ui.sceneId = world.sceneId;
    announce(`Scene ${world.sceneId} reset.`);
  }

  function applyToolAt(p) {
    const tool = ui.tool;
    if (tool === 'ball') spawnBall(world, p.x, p.y);
    else if (tool === 'box') spawnBox(world, p.x, p.y);
    else if (tool === 'plank') spawnPlank(world, p.x, p.y);
    else if (tool === 'wheel') spawnWheel(world, p.x, p.y);
    else if (tool === 'bomb') {
      detonate(world, p.x, p.y);
      announce('Boom.');
    } else if (tool === 'erase') {
      const body = bodyAt(world.bodies, p.x, p.y);
      if (body && body.kind !== 'ground' && body.kind !== 'wall') removeBody(world, body);
    }
  }

  function handlePointer() {
    const s = input.state;
    // Toolbar and scene clicks.
    const uiClick = input.takeUiClick();
    if (uiClick) {
      if (uiClick.type === 'tool') {
        ui.tool = uiClick.tool;
        input.state.tool = uiClick.tool;
      } else if (uiClick.type === 'scene') {
        loadScene(world, uiClick.scene);
        announcedWin = false;
        ui.sceneId = uiClick.scene;
        screen = SCREEN_PLAY;
        announce(`${uiClick.scene} scene loaded.`);
      }
      wasDown = false;
      return;
    }
    if (screen === SCREEN_TITLE && s.mouse.down && !wasDown) {
      startGame();
      wasDown = true;
      return;
    }
    if (screen !== SCREEN_PLAY) {
      wasDown = s.mouse.down;
      return;
    }
    const p = { x: s.mouse.x, y: s.mouse.y };
    if (s.mouse.down && !wasDown) {
      // Press: start a grab, an aim (rope/spring) or a one-shot spawn.
      if (ui.tool === 'grab') {
        const body = bodyAt(world.bodies, p.x, p.y);
        if (body && body.kind !== 'ground' && body.kind !== 'wall') {
          grabBody = body;
          grabOffset = { x: body.x - p.x, y: body.y - p.y };
          body.sleeping = false;
        }
      } else if (ui.tool === 'rope' || ui.tool === 'spring') {
        aimStart = p;
        aimBody = bodyAt(world.bodies, p.x, p.y);
      } else {
        applyToolAt(p);
      }
    } else if (s.mouse.down && wasDown) {
      // Hold: drag the grabbed body with a soft spring toward the mouse.
      if (grabBody) {
        const tx = p.x + grabOffset.x;
        const ty = p.y + grabOffset.y;
        grabBody.vx += (tx - grabBody.x) * 12;
        grabBody.vy += (ty - grabBody.y) * 12;
        grabBody.vx *= 0.6;
        grabBody.vy *= 0.6;
        grabBody.angVel *= 0.8;
        grabBody.sleeping = false;
      }
    } else if (!s.mouse.down && wasDown) {
      // Release: finish a rope or spring between the two bodies.
      if (aimStart && (ui.tool === 'rope' || ui.tool === 'spring')) {
        const endBody = bodyAt(world.bodies, p.x, p.y);
        const moved = Math.hypot(p.x - aimStart.x, p.y - aimStart.y);
        if (moved > 20) {
          if (ui.tool === 'rope') spawnRope(world, aimBody, aimStart, endBody, p);
          else spawnSpring(world, aimBody, aimStart, endBody, p);
        }
      }
      grabBody = null;
      aimStart = null;
      aimBody = null;
    }
    s.grabBody = grabBody;
    s.aimFrom = aimStart;
    wasDown = s.mouse.down;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      ui.paused = true;
      world.paused = true;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      ui.paused = false;
      world.paused = false;
      announce('Playing.');
    }
    if (actions & ACTION_HELP) {
      showHelp = !showHelp;
      ui.showHelp = showHelp;
    }
    if (actions & ACTION_RESET) resetScene();
    if (actions & ACTION_CLEAR) {
      clearDynamic(world);
      screen = SCREEN_PLAY;
      announce('Field cleared. Build something new.');
    }
    if (actions & ACTION_GRAVITY) {
      gravityIndex = (gravityIndex + 1) % GRAVITY_PRESETS.length;
      world.gravity = { ...GRAVITY_PRESETS[gravityIndex] };
      ui.gravityName = GRAVITY_PRESETS[gravityIndex].name;
      announce(`Gravity: ${ui.gravityName}.`);
    }
    if (actions & ACTION_SLOWMO) {
      timeScale = timeScale === 1 ? 0.25 : 1;
      world.timeScale = timeScale;
      ui.timeScale = timeScale;
      announce(timeScale === 1 ? 'Full speed.' : 'Slow motion.');
    }
    if (actions & ACTION_WIND_UP) {
      world.wind = Math.min(300, world.wind + 40);
      ui.wind = world.wind;
    }
    if (actions & ACTION_WIND_DOWN) {
      world.wind = Math.max(-300, world.wind - 40);
      ui.wind = world.wind;
    }
    if (actions & ACTION_PIN) {
      const body = bodyAt(world.bodies, input.state.mouse.x, input.state.mouse.y);
      if (body && body.kind !== 'ground' && body.kind !== 'wall') {
        body.pinned = !body.pinned;
        setStatic(body, body.pinned);
        announce(body.pinned ? 'Pinned in place.' : 'Unpinned.');
      }
    }
    ui.tool = input.state.tool;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    frames += 1;
    fpsTime += dt;
    if (fpsTime >= 0.5) {
      fps = Math.round(frames / fpsTime);
      frames = 0;
      fpsTime = 0;
      ui.fps = fps;
    }
    handleActions();
    handlePointer();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(world, STEP);
        accumulator -= STEP;
        if (screen === SCREEN_PLAY) finishChallenge();
      }
    } else {
      accumulator = 0;
    }
    world.best = best;
    renderer.draw({ world }, screen, ui, input.state);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      ui.paused = true;
      world.paused = true;
      announce('Paused.');
    }
  });

  announce('Tumbleworks. Press Space or click to start.');
  requestAnimationFrame(frame);
}

function uiState() {
  return {
    tool: 'ball',
    gravityName: GRAVITY_PRESETS[1].name,
    wind: 0,
    timeScale: 1,
    paused: false,
    fps: 60,
    sceneId: world.sceneId,
    showHelp: false,
  };
}

if (shot) runShot(shot);
else runGame();
