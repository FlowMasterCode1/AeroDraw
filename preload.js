const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aerodraw',{
  setDrawMode:v=>ipcRenderer.send('set-draw-mode',!!v),
  setClickThrough:v=>ipcRenderer.send('set-click-through',!!v),
  setRegions:r=>ipcRenderer.send('overlay-regions',r),
  setHold:v=>ipcRenderer.send('overlay-hold',!!v),
  setKeyboard:v=>ipcRenderer.invoke('overlay-keyboard',!!v),
  captureScreen:()=>ipcRenderer.invoke('capture-screen'),
  onDrawModeChanged:cb=>ipcRenderer.on('draw-mode-changed',(_,v)=>cb(v)),
  onKeyboardModeChanged:cb=>ipcRenderer.on('keyboard-mode-changed',(_,v)=>cb(v))
});
