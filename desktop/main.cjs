const { app, BrowserWindow, protocol, net, screen, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { AUDIO_PATH, audioPaths, audioLaunch, selectedAudioFiles, createFilePreferences, createAudioTransfer } = require("./open-files.cjs");
const { createDefaultPlayerManager } = require("./default-player.cjs");
const { fitBounds } = require("./window-sizing.cjs");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "cadence",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const distDir = path.resolve(__dirname, "..", "desktop-dist");
const appPage = new URL(process.env.CADENCE_DEV_URL || "cadence://app/");
const COMPACT_HEIGHT = 104;
const COMPACT_EQ_HEIGHT = 232;
const COMPACT_PLAYLIST_HEIGHT = 252;
const MIN_WINDOW_WIDTH = 360;
const DEFAULT_WINDOW_WIDTH = 460;
const MIN_EXPANDED_HEIGHT = 400;
const EXPANDED_MINIMUM = { width: MIN_WINDOW_WIDTH, height: MIN_EXPANDED_HEIGHT };
const COMPACT_MINIMUM = { width: MIN_WINDOW_WIDTH, height: COMPACT_HEIGHT };
const localDevelopment = ["http:", "https:"].includes(appPage.protocol)
  && ["127.0.0.1", "[::1]", "localhost"].includes(appPage.hostname);
const fileOpeningOrigin = appPage.href === "cadence://app/" ? "cadence://app" : localDevelopment ? appPage.origin : null;
const filePreferences = createFilePreferences(app.getPath("userData"));
const defaultPlayer = createDefaultPlayerManager({ openExternal: (url) => shell.openExternal(url) });
const audioTransfer = createAudioTransfer(net, fileOpeningOrigin);
const windowFiles = new WeakMap();
let lastFocusedWindow;

function isAppPage(url) {
  const page = URL.parse(url);
  return page?.protocol === appPage.protocol && page.host === appPage.host;
}

function registerWindowControls(win) {
  const isTrusted = (event) => {
    const frame = event.senderFrame;
    return frame && frame === win.webContents.mainFrame && isAppPage(frame.url);
  };
  let compactHeight = 0;
  let expandedWindow;
  let preferredSize;
  let displayId;
  let displayTimer;
  let displayMetricsChanged = false;
  const displayEvents = ["display-added", "display-removed", "display-metrics-changed"];

  function resizeInWorkArea(preferred, minimum) {
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    displayId = display.id;
    const { workArea } = display;
    const target = fitBounds(bounds, workArea, preferred, minimum);
    const minWidth = Math.min(minimum.width, workArea.width);
    const minHeight = Math.min(minimum.height, workArea.height);
    const [currentMinWidth, currentMinHeight] = win.getMinimumSize();
    if (minWidth !== currentMinWidth || minHeight !== currentMinHeight) {
      win.setMinimumSize(minWidth, minHeight);
    }
    const current = win.getBounds();
    if (current.x !== target.x || current.y !== target.y
      || current.width !== target.width || current.height !== target.height) {
      win.setBounds(target);
    }
  }

  function syncCompactMode() {
    if (win.isDestroyed() || win.isMinimized() || (!compactHeight && !expandedWindow)) return;

    if (compactHeight) {
      // The window manager can complete these transitions asynchronously.
      if (win.isFullScreen()) {
        win.setFullScreen(false);
        return;
      }
      if (win.isMaximized()) {
        win.unmaximize();
        return;
      }

      const bounds = win.getBounds();
      expandedWindow ??= {
        width: bounds.width,
        height: bounds.height,
        resizable: win.isResizable(),
      };
      const compactWidth = Math.min(DEFAULT_WINDOW_WIDTH, expandedWindow.width);
      win.setResizable(true);
      resizeInWorkArea({ width: compactWidth, height: compactHeight }, COMPACT_MINIMUM);
      win.setResizable(false);
      return;
    }

    const { width, height, resizable } = expandedWindow;
    expandedWindow = undefined;
    win.setResizable(true);
    resizeInWorkArea(preferredSize ?? { width, height }, EXPANDED_MINIMUM);
    if (!resizable) win.setResizable(false);
  }

  function syncWindowSize() {
    if (win.isDestroyed() || win.isMinimized()) return;
    if (compactHeight || expandedWindow) {
      syncCompactMode();
    } else if (preferredSize && !win.isFullScreen() && !win.isMaximized()) {
      resizeInWorkArea(preferredSize, EXPANDED_MINIMUM);
    }
  }

  function scheduleDisplayCheck() {
    // Wait until the window settles so moving it between monitors stays smooth.
    clearTimeout(displayTimer);
    displayTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      const displayChanged = screen.getDisplayMatching(win.getBounds()).id !== displayId;
      const shouldResize = displayMetricsChanged || displayChanged;
      displayMetricsChanged = false;
      if (shouldResize) syncWindowSize();
    }, 180);
  }

  function onDisplayChanged() {
    displayMetricsChanged = true;
    scheduleDisplayCheck();
  }

  win.on("move", scheduleDisplayCheck);
  win.on("leave-full-screen", syncWindowSize);
  win.on("unmaximize", syncWindowSize);
  win.on("restore", syncWindowSize);
  for (const event of displayEvents) {
    screen.on(event, onDisplayChanged);
  }
  win.once("closed", () => {
    clearTimeout(displayTimer);
    for (const event of displayEvents) {
      screen.removeListener(event, onDisplayChanged);
    }
  });
  win.webContents.ipc.on("cadence:compact-mode", (event, compact, panels) => {
    if (typeof compact !== "boolean" || !isTrusted(event)) return;
    if (panels !== undefined && (typeof panels?.equalizer !== "boolean" || typeof panels?.playlist !== "boolean")) return;
    const nextHeight = compact
      ? COMPACT_HEIGHT + (panels?.equalizer ? COMPACT_EQ_HEIGHT : 0) + (panels?.playlist ? COMPACT_PLAYLIST_HEIGHT : 0)
      : 0;
    if (nextHeight === compactHeight) return;
    compactHeight = nextHeight;
    syncCompactMode();
  });
  win.webContents.ipc.on("cadence:window-control", (event, action) => {
    if (!isTrusted(event)) return;

    if (action === "minimize") win.minimize();
    if (action === "close") win.close();
  });
  win.webContents.ipc.on("cadence:resize-to-content", (event, width, height) => {
    if (!isTrusted(event)) return;
    if (width === null) {
      preferredSize = undefined;
      return;
    }
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    preferredSize = { width, height };
    if (!compactHeight && !expandedWindow) syncWindowSize();
  });
  win.webContents.ipc.handle("cadence:get-open-file-preference", (event) => {
    if (!fileOpeningOrigin || !isTrusted(event)) throw new Error("File-opening preference unavailable");
    return filePreferences.get();
  });
  win.webContents.ipc.handle("cadence:set-open-file-preference", (event, enabled) => {
    if (!fileOpeningOrigin || !isTrusted(event) || typeof enabled !== "boolean") {
      throw new Error("Invalid file-opening preference");
    }
    return filePreferences.set(enabled);
  });
  win.webContents.ipc.handle("cadence:get-default-player-status", (event) => {
    if (!fileOpeningOrigin || !isTrusted(event)) throw new Error("Default-player status unavailable");
    return defaultPlayer.getStatus();
  });
  win.webContents.ipc.handle("cadence:set-default-player", (event) => {
    if (!fileOpeningOrigin || !isTrusted(event)) throw new Error("Default-player action unavailable");
    return defaultPlayer.setAsDefault();
  });
}

function sendPendingFiles(win) {
  const transfer = windowFiles.get(win);
  if (!transfer.ready || !isAppPage(win.webContents.getURL())) return;
  for (const { files, action } of transfer.requests.splice(0)) {
    win.webContents.send("cadence:open-files", audioTransfer.issue(files), action);
  }
}

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const win = new BrowserWindow({
    width: Math.min(DEFAULT_WINDOW_WIDTH, workArea.width),
    height: Math.min(780, workArea.height),
    minWidth: Math.min(MIN_WINDOW_WIDTH, workArea.width),
    minHeight: Math.min(MIN_EXPANDED_HEIGHT, workArea.height),
    frame: false,
    hasShadow: false,
    backgroundColor: "#14120f",
    title: "CADENCE",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  registerWindowControls(win);
  const transfer = { ready: false, requests: [] };
  windowFiles.set(win, transfer);
  win.on("focus", () => { lastFocusedWindow = win; });
  win.webContents.on("did-start-loading", () => { transfer.ready = false; });
  win.webContents.on("did-finish-load", () => {
    transfer.ready = true;
    sendPendingFiles(win);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (!isAppPage(url)) event.preventDefault();
  });

  win.loadURL(appPage.href);
  return win;
}

function focusedOrExistingWindow() {
  return BrowserWindow.getFocusedWindow()
    || (lastFocusedWindow && !lastFocusedWindow.isDestroyed() ? lastFocusedWindow : BrowserWindow.getAllWindows()[0]);
}

function startApplication() {
  const launch = audioLaunch(process.argv.slice(process.defaultApp ? 2 : 1), process.cwd());
  if (!app.requestSingleInstanceLock(launch)) {
    app.quit();
    return;
  }

  let fileOpenQueue = Promise.resolve();
  function handleLaunch(paths, action = "open") {
    fileOpenQueue = fileOpenQueue.then(async () => {
      const files = fileOpeningOrigin ? await selectedAudioFiles(paths) : [];
      const existing = focusedOrExistingWindow();
      const reuseWindow = action === "queue" || !files.length || filePreferences.get();
      const win = existing && reuseWindow ? existing : createWindow();
      if (files.length) {
        windowFiles.get(win).requests.push({ files, action });
        sendPendingFiles(win);
      }
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.show();
      win.focus();
    }).catch(() => console.error("Cadence could not open the selected audio files"));
  }

  const macLaunchPaths = [];
  let ready = false;
  let macLaunchTimer;
  app.on("open-file", (event, filename) => {
    event.preventDefault();
    macLaunchPaths.push(filename);
    if (!ready) return;
    clearTimeout(macLaunchTimer);
    macLaunchTimer = setTimeout(() => handleLaunch(audioPaths(macLaunchPaths.splice(0), process.cwd())), 30);
  });

  app.on("second-instance", (_event, argv, workingDirectory, data) => {
    const next = argv.length && Array.isArray(data?.paths)
      ? { paths: audioPaths(data.paths, workingDirectory), action: data.action }
      : audioLaunch(argv.slice(1), workingDirectory);
    const action = next.action === "play" || next.action === "queue" ? next.action : "open";
    handleLaunch(next.paths, action);
  });

  app.whenReady().then(() => {
    protocol.handle("cadence", (request) => {
      const url = new URL(request.url);
      if (url.host !== "app") return new Response("Forbidden", { status: 403 });
      if (url.pathname.startsWith(AUDIO_PATH)) return audioTransfer.respond(request, url);

      let pathname = decodeURIComponent(url.pathname);
      if (pathname === "/" || pathname === "") pathname = "/index.html";
      const file = path.resolve(distDir, `.${pathname}`);
      if (!file.startsWith(`${distDir}${path.sep}`)) {
        return new Response("Forbidden", { status: 403 });
      }
      return net.fetch(pathToFileURL(file).href);
    });

    ready = true;
    handleLaunch(audioPaths([...launch.paths, ...macLaunchPaths.splice(0)], process.cwd()), launch.action);
  });

  app.on("activate", () => handleLaunch([]));
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

startApplication();
