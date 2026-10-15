# Sprig desktop pet

Sprig is a little mint dragon who lives on your Mac desktop, based on Ines's plush. His job, eventually, is to help you get off the screen. This is the first prototype: steps 1 to 3 of the build order in the Desktop Goose teardown.

## Run it

```bash
npm install
npm start
```

Sprig appears near the bottom of the main screen and wanders. To quit, click his face in the menu bar and choose **Put Sprig to bed**.

`SPRIG_DEBUG=1 npm start` prints what he is doing once a second, notes every time the pointer moves on or off him, and draws his current target as a small red ring.

`npm test` checks the walking maths without opening a window.

## How it works

- **Glass window** (`main.cjs`). One transparent, frameless, always on top window covering the primary display's work area, on every desktop including full screen apps, with no Dock icon. It ignores the mouse, so everything behind stays clickable. The page checks the alpha of Sprig's drawing under the pointer, and only while the pointer is on a solid part of him does the window start catching clicks.
- **Steering** (`src/steering.js`). Sprig always has a target. Each 1/60 s step caps his speed (45 px/s), brakes him inside a 40 px stop radius in proportion to how close he is, pushes him toward the target (500 px/s²), caps the speed again and moves him. His facing turns a quarter of the remaining way each step.
- **Facing** (`src/directions.js`). The facing angle picks one of the 8 turnaround drawings in 45 degree sectors: s, se, e, ne, n, nw, w, sw.
- **Wander** (`src/wander.js`). Pick a random reachable spot, walk a 2 to 6 s leg, ease to a stop if time runs out, pause 2 to 6 s, repeat. Tasks share a start/run shape so a task deck can slot in later.
- **Walking bob** (`renderer/sprig.js`). A small hop every 16 px walked, standing in for a walk cycle until real frames exist.

The drawings in `assets/frames` come from the Sprig turnaround. No Desktop Goose code, art or sound is used.
