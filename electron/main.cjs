// Minimal Electron wrapper for packaging UNTOLD NIGHTS as a Windows EXE (not run in the authoring environment).
const { app, BrowserWindow } = require("electron");
const path = require("path");

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("ignore-gpu-blocklist");

function createWindow() {
  const win = new BrowserWindow({ width: 1600, height: 900, fullscreen: true, autoHideMenuBar: true, backgroundColor: "#000000", webPreferences: { contextIsolation: true } });
  win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}
app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
