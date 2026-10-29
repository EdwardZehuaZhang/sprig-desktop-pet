// Sprig's main process: one invisible sheet of glass over the desktop, the
// cards he drags in (camera, focus timer), the focus timer itself, noticing
// when she is working, and a tray menu.
//
// The window is transparent, frameless, always on top and the size of the
// primary display's work area (the screen minus the menu bar and Dock). It
// ignores the mouse, so clicks fall through to whatever is underneath, except
// while the pointer is over Sprig himself. The page decides that by checking
// the alpha of his drawing under the pointer and tells us through IPC.
//
// She can also send him away for a while from the tray (hide for an hour, or
// until she brings him back) without quitting: the glass is hidden and emptied,
// and nothing fetches, chirps or pops a card until he is shown again.

const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain, session, systemPreferences, shell, powerMonitor } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { execFile } = require("node:child_process");
const os = require("node:os");
const { HIDE_CHOICES, startHide, hideExpired, hideLabel } = require("./src/hide.cjs");

const DEMO = process.env.SPRIG_DEMO === "1";

let win = null;
let tray = null;
let card = null; // the camera card window, while there is one
let area = null; // the glass's work area, to turn page px into screen px
let focus = null; // the running focus timer: { minutes, endsAt, tick }
let seen = { app: null, since: 0 }; // the work app she has been in, and since when (ms)
let lastOffer = 0; // when Sprig last offered a focus timer (ms)
let soundOn = true; // his footsteps and chirps
let hidden = null; // while he is sent away: { since, until } (until is null if open ended)
let hideTimer = null; // brings him back when a timed hide runs out
let timerDoneWhileHidden = null; // a focus timer that ended while he was hidden: { minutes }

// The downloadable app keeps its settings under "Sprig". A copy run from the
// project folder keeps "sprig-desktop-pet", so the two never share a lock or
// a saved character.
if (app.isPackaged) app.setPath("userData", path.join(app.getPath("appData"), "Sprig"));

// Only one Sprig at a time: opening the app again while he is running just
// brings him back if he was hidden, instead of starting a second copy.
const firstInstance = app.requestSingleInstanceLock();
if (!firstInstance) app.quit();
app.on("second-instance", () => showPet());

// Who lives on the desktop. Each one is a GLB in assets/ rigged the same way
// (bones hips, leg_L, leg_R; clips Walk, Pull, Push, a loop a second each) with
// its own tray icon and card colours. DeepSeek-chan is built from 懒人工坊's
// MakerWorld figure (see deepseek-chan/README.md); her files stay out of git.
const CHARACTERS = {
  sprig: {
    name: "Sprig",
    file: "sprig.glb",
    icon: "frames/sprig-s.png",
    theme: { line: "#96d0b3", soft: "#c8f2da", deep: "#4e9671", ink: "#0f0c0b", paper: "#f6fbf8", muted: "#5b6964", print: "rgba(78, 150, 113, 0.5)", shadow: "rgba(20, 40, 30, 0.16)" },
  },
  deepseek: {
    name: "DeepSeek-chan",
    label: "DeepSeek-chan, smug (part 6)",
    file: "deepseek.glb",
    icon: "frames/deepseek-s.png",
    theme: { line: "#46a8f9", soft: "#dcedff", deep: "#001489", ink: "#0b1236", paper: "#f7fbff", muted: "#56637a", print: "rgba(0, 20, 137, 0.42)", shadow: "rgba(10, 20, 60, 0.16)" },
  },
  deepseek5: {
    name: "DeepSeek-chan",
    label: "DeepSeek-chan, puzzled (part 5)",
    file: "deepseek-p5.glb",
    icon: "frames/deepseek-p5-s.png",
    theme: { line: "#46a8f9", soft: "#dcedff", deep: "#001489", ink: "#0b1236", paper: "#f7fbff", muted: "#56637a", print: "rgba(0, 20, 137, 0.42)", shadow: "rgba(10, 20, 60, 0.16)" },
  },
};
const hasFile = (id) => fs.existsSync(path.join(__dirname, "assets", CHARACTERS[id].file));
const choiceFile = () => path.join(app.getPath("userData"), "character.json");
// SPRIG_CHARACTER wins, then the last pick from the tray, then DeepSeek-chan if her model is here.
function pickCharacter() {
  const want = process.env.SPRIG_CHARACTER;
  if (want && CHARACTERS[want] && hasFile(want)) return want;
  try {
    const saved = JSON.parse(fs.readFileSync(choiceFile(), "utf8")).id;
    if (CHARACTERS[saved] && hasFile(saved)) return saved;
  } catch {}
  return hasFile("deepseek") ? "deepseek" : "sprig";
}
let who = "sprig"; // set once the app is ready
const pet = () => CHARACTERS[who];

function switchCharacter(id) {
  if (id === who || !hasFile(id)) return;
  who = id;
  try { fs.writeFileSync(choiceFile(), JSON.stringify({ id })); } catch {}
  if (card && !card.isDestroyed()) card.close();
  if (tray) tray.setImage(trayIcon());
  refreshTray();
  // Hidden, the glass is empty; he loads fresh with the new character when shown.
  if (win && !win.isDestroyed() && !hidden) win.reload();
}

// Photos between friends. Everyone's Sprig shares one folder (by default a
// "Sprig Friends" folder in iCloud Drive, shared with friends from Finder).
// Each person's photos go in a subfolder with their name; each Sprig watches
// the other subfolders and carries new photos in.
const SHARED = process.env.SPRIG_SHARED_DIR || path.join(os.homedir(), "Library", "Mobile Documents", "com~apple~CloudDocs", "Sprig Friends");
const ME = process.env.SPRIG_NAME || os.userInfo().username;
const friendPhotos = new Map(); // id -> { from, file } for photos he has brought in or is about to
let seenPhotos = null; // Set of "friend/file" already brought in

// His sounds start without anyone clicking first (it's a pet, not a web page).
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

function createWindow() {
  area = screen.getPrimaryDisplay().workArea;

  win = new BrowserWindow({
    x: area.x,
    y: area.y,
    width: area.width,
    height: area.height,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // Clicking Sprig shouldn't pull keyboard focus away from her work.
    focusable: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      // Keep the game loop running at full speed when the window is "inactive",
      // which, as a non-focusable overlay, it always is.
      backgroundThrottling: false,
    },
  });

  // Above normal windows, and on every desktop, including full screen apps.
  // One level higher than the camera card, so Sprig stays in front of the
  // card he is holding.
  win.setAlwaysOnTop(true, "pop-up-menu");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });

  // Start fully click-through. `forward` keeps mouse move events coming to
  // the page so it can notice when the pointer reaches Sprig.
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, "renderer", "index.html"));

  // If the screen layout changes (Dock moves, display resolution changes),
  // stretch the glass to the new work area.
  const refit = () => {
    if (!win || win.isDestroyed()) return;
    area = screen.getPrimaryDisplay().workArea;
    win.setBounds(area);
  };
  screen.on("display-metrics-changed", refit);
  screen.on("display-added", refit);
  screen.on("display-removed", refit);
}

// The character's front view, shrunk to menu bar size.
function trayIcon() {
  const file = path.join(__dirname, "assets", pet().icon);
  const fallback = path.join(__dirname, "assets", CHARACTERS.sprig.icon);
  return nativeImage.createFromPath(fs.existsSync(file) ? file : fallback).resize({ height: 18, quality: "best" });
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip("Sprig");
  refreshTray();
}

function refreshTray() {
  if (!tray) return;
  const status = focus
    ? `Focus timer: ${focus.minutes} min`
    : seen.app
      ? `${pet().name} sees you working in ${seen.app}`
      : `${pet().name} is wandering`;
  tray.setToolTip(hidden ? `${pet().name} (hidden)` : pet().name);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: hidden ? hideLabel(hidden, pet().name) : status, enabled: false },
      { type: "separator" },
      // While hidden there is nothing to ask, so those two are greyed out.
      { label: "Ask for a photo now", enabled: !hidden, click: () => win && win.webContents.send("sprig:ask-photo") },
      focus
        ? { label: "Stop the focus timer", click: () => stopFocus() }
        : { label: "Start a focus timer now", enabled: !hidden, click: () => win && win.webContents.send("sprig:ask-timer") },
      hidden
        ? { label: `Show ${pet().name} now`, click: () => showPet() }
        : {
            label: `Hide ${pet().name} for a while`,
            submenu: HIDE_CHOICES.map((c) => ({ label: c.label.replace("{name}", pet().name), click: () => hidePet(c.ms) })),
          },
      {
        label: "Sounds",
        type: "checkbox",
        checked: soundOn,
        click: (item) => {
          soundOn = item.checked;
          if (win && !win.isDestroyed()) win.webContents.send("sprig:sound", soundOn);
        },
      },
      // Only characters whose model is actually here (the downloadable app
      // ships Sprig alone), and no menu at all when there is only one.
      ...(() => {
        const here = Object.entries(CHARACTERS).filter(([id]) => hasFile(id));
        if (here.length < 2) return [];
        return [{
          label: "Character",
          submenu: here.map(([id, c]) => ({
            label: c.label || c.name,
            type: "radio",
            checked: id === who,
            click: () => switchCharacter(id),
          })),
        }];
      })(),
      { type: "separator" },
      { label: `Put ${pet().name} to bed`, click: () => app.quit() },
    ]),
  );
}

// Send him away without quitting. The page is swapped for a blank one so his
// loop stops (no footsteps, no cards on their way), and the glass is hidden so
// it catches no clicks. The tray icon and the focus timer carry on.
function hidePet(ms) {
  clearTimeout(hideTimer);
  hidden = startHide(Date.now(), ms);
  if (card && !card.isDestroyed()) card.destroy();
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(true, { forward: true });
    win.loadURL("about:blank").catch(() => {});
    win.hide();
  }
  if (hidden.until !== null) hideTimer = setTimeout(showPet, ms);
  refreshTray();
}

// Bring him back (from the tray, when the hide runs out, or when she opens the
// app again). He starts afresh in the page; a timer that ended meanwhile gets
// its "Time's up" card once he is back.
function showPet() {
  if (!hidden) return;
  clearTimeout(hideTimer);
  hidden = null;
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(true, { forward: true });
    win.loadFile(path.join(__dirname, "renderer", "index.html"));
    win.showInactive();
    // The fresh page starts with sounds on, so tell it if she had them off.
    const done = timerDoneWhileHidden;
    win.webContents.once("did-finish-load", () => {
      if (!soundOn) win.webContents.send("sprig:sound", false);
      if (done) win.webContents.send("sprig:timer-done", done);
    });
  }
  timerDoneWhileHidden = null;
  refreshTray();
}

// The focus timer runs here, so it keeps time whatever Sprig is doing. The
// minutes left show next to his icon in the menu bar.
function startFocus(minutes) {
  stopFocus();
  focus = { minutes, endsAt: Date.now() + minutes * 60 * 1000, tick: null };
  const show = () => {
    const left = Math.max(0, Math.ceil((focus.endsAt - Date.now()) / 1000));
    tray.setTitle(` ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
    if (left <= 0) {
      const done = focus.minutes;
      stopFocus();
      if (hidden) timerDoneWhileHidden = { minutes: done };
      else if (win && !win.isDestroyed()) win.webContents.send("sprig:timer-done", { minutes: done });
    }
  };
  focus.tick = setInterval(show, 1000);
  show();
  refreshTray();
}

function stopFocus() {
  if (focus) clearInterval(focus.tick);
  focus = null;
  if (tray) tray.setTitle("");
  lastOffer = Date.now();
  refreshTray();
}

// Noticing work: every 10 s, ask macOS which app is in front (lsappinfo needs
// no permissions) and how long since she last touched the keyboard or mouse.
// After WORK_NOTICE of steady work in one of these apps, Sprig offers a timer.
const WORK_APPS = [
  "Code", "Visual Studio Code", "Cursor", "Xcode", "Figma", "Microsoft Word", "Microsoft Excel",
  "Microsoft PowerPoint", "Pages", "Numbers", "Keynote", "Notion", "Obsidian", "Terminal", "iTerm2",
  "Warp", "Claude", "Blender", "Rhino 8", "Final Cut Pro", "Logic Pro", "Miro", "Canva",
];
const isWorkApp = (name) => WORK_APPS.includes(name) || /^Adobe /.test(name);
const WORK_NOTICE = (DEMO ? 20 : 10 * 60) * 1000; // ms of steady work before he offers a timer
const OFFER_GAP = (DEMO ? 60 : 30 * 60) * 1000; // ms between offers, or after a timer ends
const IDLE_LIMIT = 90; // seconds without input that means she has stepped away

function frontApp() {
  return new Promise((resolve) => {
    execFile("lsappinfo", ["front"], (err, asn) => {
      if (err || !asn.trim()) return resolve(null);
      execFile("lsappinfo", ["info", "-only", "name", asn.trim()], (err2, out) => {
        const m = !err2 && /"LSDisplayName"="([^"]*)"/.exec(out);
        resolve(m ? m[1] : null);
      });
    });
  });
}

async function watchWork() {
  // Hidden: no offers. A timed hide that has run out also ends here, in case
  // the Mac slept through the timer.
  if (hidden) {
    if (hideExpired(hidden, Date.now())) showPet();
    return;
  }
  const name = await frontApp();
  const now = Date.now();
  const working = name && isWorkApp(name) && powerMonitor.getSystemIdleTime() < IDLE_LIMIT;
  const before = seen.app;
  if (!working) seen = { app: null, since: 0 };
  else if (seen.app !== name) seen = { app: name, since: now };
  if (seen.app !== before) refreshTray();
  if (process.env.SPRIG_DEBUG === "1") console.log(`[sprig] front app ${name}, working ${Boolean(working)}`);

  if (working && !focus && !card && now - seen.since >= WORK_NOTICE && now - lastOffer >= OFFER_GAP) {
    lastOffer = now;
    if (win && !win.isDestroyed()) win.webContents.send("sprig:working", { app: name });
  }
}

// SPRIG_DEMO=1: show the camera a few seconds after start, or after the
// screen is unlocked if it starts locked, so nobody misses it.
function screenLocked() {
  return new Promise((resolve) => {
    execFile("ioreg", ["-n", "Root", "-d1", "-a"], (err, out) => {
      resolve(!err && /CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(out));
    });
  });
}

async function startDemo() {
  const ask = () => setTimeout(() => win && !win.isDestroyed() && win.webContents.send("sprig:ask-photo"), 4000);
  if (await screenLocked()) powerMonitor.once("unlock-screen", ask);
  else ask();
}

// The page says whether the pointer is over Sprig. Over him: catch clicks.
// Anywhere else: let them through to the desktop and apps behind.
ipcMain.on("sprig:over-pet", (_event, over) => {
  if (!win || win.isDestroyed()) return;
  if (over) {
    win.setIgnoreMouseEvents(false);
  } else {
    win.setIgnoreMouseEvents(true, { forward: true });
  }
});

// The camera card. Sprig's page sends where it should be in page px while he
// drags it in. While carried it can't be moved or focused; once he drops it,
// it becomes an ordinary little window she can drag, click or close.
const CARD = { w: 280, h: 330 };

function openCard(kind, data, x, y) {
  if (card && !card.isDestroyed()) card.destroy();
  card = new BrowserWindow({
    x: area.x + Math.round(x),
    y: area.y + Math.round(y),
    width: CARD.w,
    height: CARD.h,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload-card.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  card.setAlwaysOnTop(true, "floating");
  card.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  card.loadFile(path.join(__dirname, "renderer", "card.html"), {
    query: { kind: String(kind), data: JSON.stringify(data ?? null), theme: JSON.stringify({ name: pet().name, ...pet().theme }) },
  });
  card.once("ready-to-show", () => card && !card.isDestroyed() && card.showInactive());
  const mine = card;
  card.on("closed", () => {
    if (card === mine) card = null;
    if (win && !win.isDestroyed()) win.webContents.send("sprig:card-answer", { answer: "closed" });
  });
}

ipcMain.on("sprig:card", (_event, msg) => {
  if (hidden) return;
  if (msg.type === "card-open") return openCard(msg.kind, msg.data, msg.x, msg.y);
  if (!card || card.isDestroyed()) return;
  if (msg.type === "card-move") {
    card.setPosition(area.x + Math.round(msg.x), area.y + Math.round(msg.y), false);
  } else if (msg.type === "card-drop") {
    card.setMovable(true);
    card.setFocusable(true);
    card.webContents.send("card:ready");
  } else if (msg.type === "card-close") {
    card.destroy();
  }
});

// The camera is only ever opened by the card's own page, after she clicks.
const isCard = (wc) => card && !card.isDestroyed() && wc === card.webContents;

ipcMain.handle("card:ask-camera", async (event) => {
  if (!isCard(event.sender)) return false;
  if (process.platform !== "darwin") return true;
  return systemPreferences.askForMediaAccess("camera");
});

// Photos go to Pictures/Sprig, named by when they were taken, and to friends
// through the shared folder.
ipcMain.handle("card:save-photo", async (event, dataUrl, replyTo) => {
  if (!isCard(event.sender)) return null;
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  const dir = path.join(app.getPath("pictures"), "Sprig");
  fs.mkdirSync(dir, { recursive: true });
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const name = `Sprig ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} at ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}.jpg`;
  const file = path.join(dir, name);
  const bytes = Buffer.from(m[1], "base64");
  fs.writeFileSync(file, bytes);
  // Send it to friends: into my folder in the shared one, if that exists.
  let sent = false;
  try {
    if (fs.existsSync(path.dirname(SHARED))) {
      const mine = path.join(SHARED, ME);
      fs.mkdirSync(mine, { recursive: true });
      fs.writeFileSync(path.join(mine, name), bytes);
      fs.writeFileSync(path.join(mine, name.replace(/\.jpg$/, ".json")), JSON.stringify({ from: ME, replyTo: replyTo || null, at: d.toISOString() }));
      sent = true;
    }
  } catch (err) {
    if (process.env.SPRIG_DEBUG === "1") console.log(`[sprig] couldn't share photo: ${err.message}`);
  }
  return { file, sent };
});

// A friend's photo for the card that shows it, as a data URL.
ipcMain.handle("card:get-photo", (event, id) => {
  if (!isCard(event.sender)) return null;
  const p = friendPhotos.get(String(id));
  if (!p) return null;
  return "data:image/jpeg;base64," + fs.readFileSync(p.file).toString("base64");
});

// Every 15 s, look for photos friends have shared that he hasn't brought in yet.
function seenFile() {
  return path.join(app.getPath("userData"), "seen-photos.json");
}
function watchFriends() {
  if (hidden) return; // their photos wait in the folder, still unseen, until he is back
  let friends = [];
  try {
    friends = fs.readdirSync(SHARED, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== ME).map((d) => d.name);
  } catch {
    return; // no shared folder yet
  }
  const all = [];
  for (const f of friends) {
    for (const name of fs.readdirSync(path.join(SHARED, f))) {
      if (/\.(jpe?g|png)$/i.test(name)) all.push(`${f}/${name}`);
    }
  }
  if (seenPhotos === null) {
    // First look: everything already there counts as seen, so he doesn't
    // flood her with old photos.
    try {
      seenPhotos = new Set(JSON.parse(fs.readFileSync(seenFile(), "utf8")));
    } catch {
      seenPhotos = new Set(all);
    }
  }
  const fresh = all.filter((k) => !seenPhotos.has(k)).sort();
  if (!fresh.length) return;
  const key = fresh[0]; // one at a time; the rest come on later checks
  seenPhotos.add(key);
  fs.writeFileSync(seenFile(), JSON.stringify([...seenPhotos]));
  const [from, name] = key.split("/");
  const id = String(Date.now());
  friendPhotos.set(id, { from, file: path.join(SHARED, from, name) });
  if (win && !win.isDestroyed()) win.webContents.send("sprig:friend-photo", { from, id });
}

ipcMain.on("card:show-photo", (event, file) => {
  if (!isCard(event.sender)) return;
  const dir = path.join(app.getPath("pictures"), "Sprig");
  if (path.dirname(file) === dir) shell.showItemInFolder(file);
});

ipcMain.on("card:start-timer", (event, minutes) => {
  if (!isCard(event.sender)) return;
  if (Number.isFinite(minutes) && minutes >= 1 && minutes <= 120) startFocus(minutes);
});

// Her answer goes to Sprig's page with where the card is now, so he can walk
// over and take it away. A started timer card is locked while he does.
ipcMain.on("card:answer", (event, kind) => {
  if (!isCard(event.sender)) return;
  const answer = ["photo", "start", "reply"].includes(kind) ? kind : "dismiss";
  if (answer === "start") {
    card.setMovable(false);
    card.setFocusable(false);
  }
  const b = card.getBounds();
  if (win && !win.isDestroyed()) {
    win.webContents.send("sprig:card-answer", { answer, rect: { x: b.x - area.x, y: b.y - area.y } });
  }
});

ipcMain.on("card:close", (event) => {
  if (isCard(event.sender)) card.close();
});

// The character's 3D model for the page, and who it is (name and colours).
ipcMain.handle("sprig:model", () => {
  const buf = fs.readFileSync(path.join(__dirname, "assets", pet().file));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});
ipcMain.handle("sprig:character", () => ({ id: who, name: pet().name, theme: pet().theme }));

// With SPRIG_DEBUG=1, the page reports what it is doing to the terminal.
ipcMain.on("sprig:log", (_event, msg) => {
  if (process.env.SPRIG_DEBUG === "1") console.log(`[sprig] ${msg}`);
});

// A pet, not an app: no Dock icon, no app switcher entry.
if (process.platform === "darwin") app.dock.hide();

if (firstInstance) app.whenReady().then(() => {
  // Only the camera card may use the camera, and nothing may use anything else.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const video = permission === "media" && (details.mediaTypes || []).every((t) => t === "video");
    callback(video && isCard(wc));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === "media" && isCard(wc));
  who = pickCharacter();
  createWindow();
  createTray();
  setInterval(watchWork, 10 * 1000);
  setInterval(watchFriends, 15 * 1000);
  if (DEMO) startDemo();
  if (process.platform === "darwin") app.dock.hide();
});

// Closing the overlay shouldn't leave a tray icon with nothing behind it.
app.on("window-all-closed", () => app.quit());
