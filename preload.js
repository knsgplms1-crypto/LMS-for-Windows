'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Only expose the minimal connection-retry helper to our local offline error view.
// Never expose Node.js or Electron APIs to the remote LMS website.
if (window.location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('lmsDesktop', {
    retryConnection: () => ipcRenderer.invoke('lms:retry-connection'),
  });
}
