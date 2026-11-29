// Tumbleworks input — mouse and keyboard, in world coordinates. The game loop polls this
// module each frame; it never acts on the world itself. Clicks on the toolbar and the scene
// bar are reported as UI hits (with the tool or scene they chose) so main.js can route them.

import { FIELD, TOOLS } from './config.js';

const TOOLBAR_HEIGHT = 56;
const SCENE_BAR_HEIGHT = 44;

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_HELP = 4;
export const ACTION_RESET = 8;
export const ACTION_CLEAR = 16;
export const ACTION_GRAVITY = 32;
export const ACTION_SLOWMO = 64;
export const ACTION_WIND_UP = 128;
export const ACTION_WIND_DOWN = 256;
export const ACTION_PIN = 512;

export function createInput(canvas, toWorld) {
  const state = {
    mouse: { x: FIELD.width / 2, y: 300, down: false },
    grabBody: null,
    grabOffset: { x: 0, y: 0 },
    aimFrom: null,
    aimBody: null,
    actions: 0,
    tool: 'ball',
    uiClick: null,
  };
  const keys = new Set();

  function toolbarHit(x, y) {
    if (y < 0 || y > TOOLBAR_HEIGHT) return null;
    let tx = 190;
    for (const tool of TOOLS) {
      if (x >= tx && x <= tx + 74 && y >= 8 && y <= TOOLBAR_HEIGHT - 8) return { type: 'tool', tool: tool.id };
      tx += 80;
    }
    return null;
  }

  function sceneBarHit(x, y) {
    const sy = TOOLBAR_HEIGHT + 6;
    if (y < sy || y > sy + SCENE_BAR_HEIGHT - 12 || x < 10 || x > 570) return null;
    let sx = 78;
    const scenes = ['tower', 'bridge', 'domino', 'catapult', 'pendulum', 'basket'];
    for (const scene of scenes) {
      if (x >= sx && x <= sx + 72) return { type: 'scene', scene };
      sx += 78;
    }
    return null;
  }

  function onPointerDown(event) {
    const p = toWorld(event.clientX, event.clientY);
    state.mouse.x = p.x;
    state.mouse.y = p.y;
    state.mouse.down = true;
    const ui = toolbarHit(p.x, p.y) || sceneBarHit(p.x, p.y);
    if (ui) {
      state.uiClick = ui;
      return;
    }
    if (p.y < TOOLBAR_HEIGHT + SCENE_BAR_HEIGHT) return;
    state.aimFrom = { x: p.x, y: p.y };
    state.aimBody = null;
  }

  function onPointerMove(event) {
    const p = toWorld(event.clientX, event.clientY);
    state.mouse.x = p.x;
    state.mouse.y = p.y;
  }

  function onPointerUp(event) {
    const p = toWorld(event.clientX, event.clientY);
    state.mouse.x = p.x;
    state.mouse.y = p.y;
    state.mouse.down = false;
    state.aimFrom = null;
    state.aimBody = null;
    state.grabBody = null;
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    keys.add(key);
    const tool = TOOLS.find((t) => t.key === key);
    if (tool) state.tool = tool.id;
    else if (key === ' ' || key === 'enter') state.actions |= ACTION_CONFIRM;
    else if (key === 'p') state.actions |= ACTION_PAUSE;
    else if (key === 'h' || key === 'escape') state.actions |= ACTION_HELP;
    else if (key === 'r') state.actions |= ACTION_RESET;
    else if (key === 'c') state.actions |= ACTION_CLEAR;
    else if (key === 'g') state.actions |= ACTION_GRAVITY;
    else if (key === 't') state.actions |= ACTION_SLOWMO;
    else if (key === 'w') state.actions |= ACTION_WIND_UP;
    else if (key === 's') state.actions |= ACTION_WIND_DOWN;
    else if (key === 'f') state.actions |= ACTION_PIN;
    if (key === ' ' || key.startsWith('arrow')) event.preventDefault();
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    state,
    /** The actions pressed since the last call, as a bitmask; clears them. */
    takeActions() {
      const value = state.actions;
      state.actions = 0;
      return value;
    },
    /** A toolbar/scene click since the last call, or null. */
    takeUiClick() {
      const value = state.uiClick;
      state.uiClick = null;
      return value;
    },
  };
}
