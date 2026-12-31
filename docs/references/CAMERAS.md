# Locked cameras

All captures use `?quality=high&map=grid`, rain, 22:24, HUD hidden, 1280×720.

```js
__game.manual = true;
__dbg.start(false);
__dbg.weather('rain');
__dbg.hour(22.4);
__dbg.cam(2.4, 0.08);
__dbg.step(90);
document.getElementById('hud').classList.add('hidden');
// wait until the comparison-corner props and baked lamp pools are ready, then step 36 frames so steam can rise
// onfoot
__dbg.cam(0.35, 0.2);
__dbg.step(16);
// curb
__dbg.enterNearest();
__dbg.key('KeyW');
__dbg.step(80);
// drive
```

The walk returns to the on-foot camera, holds `KeyW`, and steps 30 frames at 30 Hz for each of 10 seconds.

`tools/realism/playtest.mjs` is the only capture path a build should use for these poses.
