"use strict";
const { app, BrowserWindow, Notification, ipcMain, dialog, screen } = require("electron");
const path = require("node:path");

let mainWindow;
let plannerExpanded = false;
const windowSizes = { compact: { width: 420, height: 760 }, expanded: { width: 980, height: 760 } };

function createWindow() {
  plannerExpanded = false;
  const area = screen.getPrimaryDisplay().workArea;
  mainWindow = new BrowserWindow({
    width: Math.min(420, area.width),
    height: Math.min(760, area.height),
    minWidth: Math.min(360, area.width),
    minHeight: Math.min(520, area.height),
    title: `半小时 · 周计划 v${app.getVersion()}`,
    backgroundColor: "#f9fafb",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, "index.html"));
  mainWindow.on("closed", () => { mainWindow = null; });
}

function plannerTarget(expanded) {
  const previous = mainWindow.isMaximized() ? mainWindow.getNormalBounds() : mainWindow.getBounds();
  const area = screen.getDisplayMatching(previous).workArea;
  const size = windowSizes[expanded ? "expanded" : "compact"];
  const width = Math.min(size.width, area.width), height = Math.min(size.height, area.height);
  const x = Math.max(area.x, Math.min(previous.x + previous.width - width, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(previous.y, area.y + area.height - height));
  return { previous, area, bounds: { x, y, width, height } };
}

// 先让渲染进程按最终尺寸排版、绘制，再开始改变原生窗口尺寸。
ipcMain.handle("week-planner:prepare-expanded", async (event, expanded) => {
  if (typeof expanded !== "boolean" || !mainWindow || event.sender !== mainWindow.webContents) return { ok: false };
  const { previous, bounds } = plannerTarget(expanded);
  const [width, height] = mainWindow.getContentSize();
  // 收起不能再使用展开态截图：截图右侧仍含旧标题及窄版待办。
  const snapshot = expanded ? await mainWindow.webContents.capturePage() : null;
  return { ok: true, contentWidth: bounds.width - previous.width + width,
    contentHeight: bounds.height - previous.height + height, snapshot: snapshot?.toDataURL() };
});

ipcMain.handle("week-planner:commit-layout", async event => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return { ok: false };
  // 等实际合成帧提交，不能仅以 rAF 或 resize 事件作为绘制完成的标志。
  await mainWindow.webContents.capturePage();
  return { ok: true };
});

let plannerResizing = false;
ipcMain.handle("week-planner:set-expanded", (event, expanded) => {
  if (typeof expanded !== "boolean" || !mainWindow || event.sender !== mainWindow.webContents || plannerResizing) return { ok: false };
  if (expanded === plannerExpanded) return { ok: true };
  plannerResizing = true;
  const { previous, area, bounds } = plannerTarget(expanded);
  windowSizes[plannerExpanded ? "expanded" : "compact"] = { width: previous.width, height: previous.height };
  try {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setMinimumSize(Math.min(360, area.width), Math.min(520, area.height));
    // Windows 的连续 setBounds 会重复重建窗口表面，无法与 Chromium 帧同步。
    // 原生窗口只调整一次；动效由渲染进程的独立纯色遮罩完成。
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    mainWindow.setBounds(bounds);
    if (expanded) mainWindow.setMinimumSize(Math.min(980, area.width), Math.min(640, area.height));
    plannerExpanded = expanded;
    const [contentWidth, contentHeight] = mainWindow.getContentSize();
    return { ok: true, contentWidth, contentHeight };
  } finally { plannerResizing = false; }
});

ipcMain.handle("week-planner:notify", (_event, payload) => {
  if (!Notification.isSupported()) return { ok: false, reason: "unsupported" };
  const title = typeof payload?.title === "string" ? payload.title.slice(0, 120) : "周计划提醒";
  const body = typeof payload?.body === "string" ? payload.body.slice(0, 240) : "有一项计划即将开始。";
  new Notification({ title, body, silent: false }).show();
  return { ok: true };
});

ipcMain.handle("week-planner:show-error", (_event, message) => {
  return dialog.showMessageBox(mainWindow, {
    type: "error",
    title: "周计划",
    message: typeof message === "string" ? message.slice(0, 500) : "发生未知错误。",
    buttons: ["确定"]
  });
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow?.show();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
