# Sprig desktop pet

Sprig is a little mint dragon who lives on your Mac desktop, based on Ines's plush. His job, eventually, is to help you get off the screen. This is the first prototype: steps 1 to 3 of the build order in the Desktop Goose teardown.

## Run it

```bash
npm install
npm start
```

Sprig appears near the bottom of the main screen and wanders. To quit, click his face in the menu bar and choose **Put Sprig to bed**.

`SPRIG_DEMO=1 npm start` shows the new behaviours quickly: he fetches the camera a few seconds after start (or after you unlock the screen), offers the focus timer after 20 s of work instead of 10 minutes, and the timer card gets a 1 minute option. The tray menu also has **Ask for a photo now** and **Start a focus timer now**.

`SPRIG_DEBUG=1 npm start` prints what he is doing once a second, notes every time the pointer moves on or off him, and draws his current target as a small red ring.

`npm test` checks the walking maths without opening a window.

## How it works

- **Glass window** (`main.cjs`). One transparent, frameless, always on top window covering the primary display's work area, on every desktop including full screen apps, with no Dock icon. It ignores the mouse, so everything behind stays clickable. The page checks the alpha of Sprig's drawing under the pointer, and only while the pointer is on a solid part of him does the window start catching clicks.
- **Steering** (`src/steering.js`). Sprig always has a target. Each 1/60 s step caps his speed (45 px/s), brakes him inside a 40 px stop radius in proportion to how close he is, pushes him toward the target (500 px/s²), caps the speed again and moves him. His facing turns a quarter of the remaining way each step.
- **Facing** (`src/directions.js`). The facing angle picks one of the 8 turnaround drawings in 45 degree sectors: s, se, e, ne, n, nw, w, sw.
- **Wander** (`src/wander.js`). Pick a random reachable spot, walk a 2 to 6 s leg, ease to a stop if time runs out, pause 2 to 6 s, repeat. Tasks share a start/run shape so a task deck can slot in later.
- **Walking bob** (`renderer/sprig.js`). A small hop every 16 px walked, standing in for a walk cycle until real frames exist.
- **Footprints** (`src/footprints.js`). Like the goose's footmarks: each hop leaves a little three-toed print, left and right foot in turn. At most 64 at once; each lasts 8.5 s and shrinks away over its last second.
- **Cards** (`src/cards.js`, `renderer/card.html`). The goose's CollectMeme trick. Sprig trots to the nearest side of the screen, reaches off the edge, and walks back in dragging a small window, which he lets go of well onto the screen. The card can't be moved while he holds it. To take one away he walks to its inner side and pushes it off the nearest edge.
- **Camera** card. Every 5 to 12 minutes of wandering he brings the camera and asks for a photo. The camera only turns on after she clicks **Open camera**, and turns off once the photo is taken. Photos go to Pictures, in a Sprig folder.
- **Focus timer**. Every 10 s the main process asks macOS which app is in front (`lsappinfo`, no permissions needed) and how long since the last key press or mouse move. After 10 minutes of steady work in a work app (code editors, Figma, Office, Notion, Adobe apps and so on, not browsers) he brings a timer card offering a pomodoro: 25, 45 (the default) or 60 minutes. Start it and he takes the card away; the minutes left show next to his icon in the menu bar. When time is up he brings the "Time's up" card back. He won't offer again for 30 minutes after an offer or a timer.

The drawings in `assets/frames` come from the Sprig turnaround. No Desktop Goose code, art or sound is used.
