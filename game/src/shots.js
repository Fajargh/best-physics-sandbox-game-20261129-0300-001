// The screenshot scenes behind ?shot=start|play|end. Each one plays the real physics
// forward from a fresh world for a fixed number of steps, so the frame is what a short
// game really looks like and the same seed always gives the same frame. Nothing here draws
// anything by hand: the scenes are staged only by loading a scene and applying the same
// inputs a player could (a bomb, a placed ball), then stepping the simulation.

import { STEP } from './config.js';
import { detonate, loadScene, step } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SETTLE_SECONDS = 3;
const PLAY_SECONDS = 1.2;
const END_SECONDS = 4;

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    loadScene(world, 'tower');
    for (let i = 0; i < SETTLE_SECONDS / STEP; i += 1) step(world, STEP);
    // Blow the tower's base apart and catch it mid-collapse, parts still flying.
    detonate(world, 640, 610);
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) step(world, STEP);
    return { screen: SCREEN_PLAY, best: world.score };
  }
  if (name === 'end') {
    loadScene(world, 'basket');
    // Drop the ball from above the basket and let physics settle it inside; the
    // challenge rule then marks it won and the result screen shows the score.
    const ball = world.basketBall;
    if (ball) {
      ball.x = 880;
      ball.y = 280;
      ball.vx = 0;
      ball.vy = 0;
      ball.angVel = 0;
    }
    for (let i = 0; i < END_SECONDS / STEP; i += 1) step(world, STEP);
    return { screen: SCREEN_OVER, best: world.score };
  }
  loadScene(world, 'tower');
  for (let i = 0; i < SETTLE_SECONDS / STEP; i += 1) step(world, STEP);
  return { screen: SCREEN_TITLE, best: 0 };
}
