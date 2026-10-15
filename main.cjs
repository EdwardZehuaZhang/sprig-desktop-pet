// Sprig's main process: one invisible sheet of glass over the desktop, and a
// tray menu to put him to bed.
//
// The window is transparent, frameless, always on top and the size of the
// primary display's work area (the screen minus the menu bar and Dock). It
// ignores the mouse, so clicks fall through to whatever is underneath, except
// while the pointer is over Sprig himself. The page decides that by checking
// the alpha of his drawing under the pointer and tells us through IPC.

const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain } = require("electron");
const path = require("node:path");

let win = null;
let tray = null;

function createWindow() {
  const area = screen.getPrimaryDisplay().workArea;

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
  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });

  // Start fully click-through. `forward` keeps mouse move events coming to
  // the page so it can notice when the pointer reaches Sprig.
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, "renderer", "index.html"));

  // If the screen layout changes (Dock moves, display resolution changes),
  // stretch the glass to the new work area.
  const refit = () => {
    if (!win || win.isDestroyed()) return;
    win.setBounds(screen.getPrimaryDisplay().workArea);
  };
  screen.on("display-metrics-changed", refit);
  screen.on("display-added", refit);
  screen.on("display-removed", refit);
}

function createTray() {
  // Sprig's front drawing, shrunk to menu bar size.
  const icon = nativeImage
    .createFromPath(path.join(__dirname, "assets", "frames", "sprig-s.png"))
    .resize({ height: 18, quality: "best" });
  tray = new Tray(icon);
  tray.setToolTip("Sprig");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Sprig is wandering", enabled: false },
      { type: "separator" },
      { label: "Put Sprig to bed", click: () => app.quit() },
    ]),
  );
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

// With SPRIG_DEBUG=1, the page reports what it is doing to the terminal.
ipcMain.on("sprig:log", (_event, msg) => {
  if (process.env.SPRIG_DEBUG === "1") console.log(`[sprig] ${msg}`);
});

// A pet, not an app: no Dock icon, no app switcher entry.
if (process.platform === "darwin") app.dock.hide();

app.whenReady().then(() => {
  createWindow();
  createTray();
  if (process.platform === "darwin") app.dock.hide();
});

// Closing the overlay shouldn't leave a tray icon with nothing behind it.
app.on("window-all-closed", () => app.quit());
