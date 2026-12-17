"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopBridge", Object.freeze({
  isDesktop: true,
  preparePlannerExpanded: expanded => ipcRenderer.invoke("week-planner:prepare-expanded", expanded),
  commitPlannerLayout: () => ipcRenderer.invoke("week-planner:commit-layout"),
  setPlannerExpanded: expanded => ipcRenderer.invoke("week-planner:set-expanded", expanded),
  notify: payload => ipcRenderer.invoke("week-planner:notify", payload),
  showError: message => ipcRenderer.invoke("week-planner:show-error", message)
}));
