<!-- ez-banner:start -->
<p align="center">
  <a href="https://edwardzehuazhang.com"><img src=".github/assets/banner.png" alt="Sprig Desktop Pet, by Edward Zhang" width="100%"></a>
</p>
<!-- ez-banner:end -->

# Sprig desktop pet

Sprig is a little mint dragon who lives on your Mac desktop, based on Ines's plush. His job, eventually, is to help you get off the screen. This is the first prototype: steps 1 to 3 of the build order in the Desktop Goose teardown.

## Run it

```bash
npm install
npm start
```

Sprig appears near the bottom of the main screen and wanders. To quit, click his face in the menu bar and choose **Put Sprig to bed**.

### Open him from the Desktop

`scripts/make-desktop-app.sh` builds `~/Desktop/Sprig.app`, a small launcher with his face as the icon. Double click it to start him (no Terminal window). If he is already running, opening it again does not start a second copy; it just brings him back if he was hidden. Run the script again if the folder moves.

### Hide him for a while

Click his face in the menu bar and choose **Hide Sprig for a while**: 30 minutes, 1 hour, 2 hours, or until you bring him back. While hidden the glass window is gone (it catches no clicks), he makes no sounds, fetches no cards and offers no timer; friends' photos wait in the shared folder until he is back. The tray icon stays and its menu shows **Show Sprig now**. A timed hide ends on its own. If a focus timer runs out while he is hidden, the "Time's up" card comes when he returns. **Put Sprig to bed** still quits him.

`SPRIG_DEMO=1 npm start` shows the new behaviours quickly: he fetches the camera a few seconds after start (or after you unlock the screen), offers the focus timer after 20 s of work instead of 10 minutes, and the timer card gets a 1 minute option. The tray menu also has **Ask for a photo now** and **Start a focus timer now**.

`SPRIG_DEBUG=1 npm start` prints what he is doing once a second, notes every time the pointer moves on or off him, and draws his current target as a small red ring.

`npm test` checks the walking maths and the hide timing without opening a window.

## How it works

- **Glass window** (`main.cjs`). One transparent, frameless, always on top window covering the primary display's work area, on every desktop including full screen apps, with no Dock icon. It ignores the mouse, so everything behind stays clickable. The page checks whether the pointer is on his 3D model (a ray test), and only while it is does the window start catching clicks.
- **Steering** (`src/steering.js`). Copied in spirit from Desktop Goose, whose code was read statically (see the teardown page). Sprig always has a target. Each 1/60 s step his facing moves a quarter of the way toward the target (not toward the way he's moving), so he swings round to a new spot before his momentum follows. He walks at 50 px/s (accel 420) or runs at 120 (accel 1000) with a forward lean. Braking inside a 40 px stop radius is only used for cards; wandering stops dead like the goose.
- **Wander** (`src/wander.js`). The goose's rules: a spot anywhere on screen, cut to 1 to 6 s of walking, walked at full speed; within 12 px he stops dead, pauses 1 to 2 s (one time in five 4 to 8 s) and shuffles onto the exact spot. After 25 to 45 s (20 the first time) he moves on to an antic.
- **Antics** (`src/antics.js`), dealt from a shuffled deck like the goose's tasks: **zoomies** (run off the nearer edge, come straight back, sprint 2 s at a random spot, walk on), **visit** (dash over to the pointer and look at it for 2 s) and **look** (stand and look round). The first antic is always zoomies. A chirp marks each new antic or card, and every footfall makes a soft pat; the tray's **Sounds** switch turns them off.
- **3D model** (`renderer/model.js`, `assets/sprig.glb`). The v26 model drawn with three.js from 15 degrees above, flat coloured from its baked shadows, with three clips from Blender: walk, pull (walking backwards, arms out) and push. The walk plays at the rate his feet cover the ground.
- **Pick up and throw** (`src/throw.js`). Press on him and he dangles from the pointer with his arms out; let go and he flies the way the pointer was going, tumbling, bounces off the screen edges, lands with a bounce or two, slides to a stop, sits dizzy for a moment and wanders off again. A click without moving just drops him. Not while he is carrying a card.
- **Footprints** (`src/footprints.js`). Like the goose's footmarks: a small round mark wherever a foot lands. At most 64 at once; each lasts 8.5 s and shrinks away over its last second.
- **Cards** (`src/cards.js`, `renderer/card.html`). The goose's CollectMeme trick. Sprig walks right off the nearest side of the screen, waits out of sight for 2 to 3.5 s, then walks back in backwards, facing the card and pulling it, and lets go as soon as the whole card is just inside the edge. The card can't be moved while he holds it. To take one away he walks to its inner side and pushes it off the nearest edge.
- **Camera** card. Every 5 to 12 minutes of wandering he brings the camera and asks for a photo for her friends. The camera only turns on after she clicks **Open camera**, and turns off once the photo is taken. The photo is saved to Pictures, in a Sprig folder, and sent to her friends.
- **Photos between friends.** Friends who each have Sprig share one folder: by default a "Sprig Friends" folder in iCloud Drive, shared from Finder (set `SPRIG_SHARED_DIR` to use another). Each person's photos go into a subfolder with their name (`SPRIG_NAME`, else the Mac user name). Every 15 s Sprig looks in the friends' subfolders; a new photo comes in on a "Mia sent you a photo" card, and **Reply** sends him off for the camera, labelled "Reply to Mia", so she can send one back.
- **Focus timer**. Every 10 s the main process asks macOS which app is in front (`lsappinfo`, no permissions needed) and how long since the last key press or mouse move. After 10 minutes of steady work in a work app (code editors, Figma, Office, Notion, Adobe apps and so on, not browsers) he brings a timer card offering a pomodoro: 25, 45 (the default) or 60 minutes. Start it and he takes the card away; the minutes left show next to his icon in the menu bar. When time is up he brings the "Time's up" card back. He won't offer again for 30 minutes after an offer or a timer.

The drawings in `assets/frames` come from the Sprig turnaround. No Desktop Goose code, art or sound is used.

<!-- ez-footer:start -->
---

<p align="center">
  <a href="https://edwardzehuazhang.com"><img src=".github/assets/footer.png" alt="Edward Zhang, built in Singapore" width="100%"></a>
</p>

<p align="center">
  <a href="https://edwardzehuazhang.com">Website</a> &nbsp;&middot;&nbsp;
  <a href="https://github.com/EdwardZehuaZhang">GitHub</a> &nbsp;&middot;&nbsp;
  <a href="https://www.kelin.studio">Kelin Studio</a>
</p>

<p align="center">
  <sub>Built by <a href="https://edwardzehuazhang.com">Edward Zhang</a> in Singapore.</sub>
</p>
<!-- ez-footer:end -->
