// AeroDraw — non-activating screen overlay
const { app, BrowserWindow, globalShortcut, ipcMain, screen, desktopCapturer } = require('electron');
const path = require('path');
let selectedDisplayId;
let win, drawMode = false, regions = [], held = false, keyboard = false;
let ignoring = null, timer, capturing = false;
const alive = () => win && !win.isDestroyed();
const trusted = e => alive() && e.sender === win.webContents;
function setIgnoring(value) {
  if (!alive() || ignoring === value) return;
  ignoring = value;
  if (value && process.platform !== 'linux') win.setIgnoreMouseEvents(true, { forward: true });
  else win.setIgnoreMouseEvents(value);
}
function tick() {
  if (!alive() || capturing) return;
  if (drawMode || held || keyboard) return setIgnoring(false);
  const p = screen.getCursorScreenPoint(), b = win.getBounds();
  const x = p.x - b.x, y = p.y - b.y;
  setIgnoring(!regions.some(r => x >= r.x && x < r.x+r.w && y >= r.y && y < r.y+r.h));
}
function setKeyboard(value) {
  if (!alive()) return false;
  keyboard = !!value;
  win.setFocusable(keyboard);
  if (keyboard) { setIgnoring(false); win.focus(); }
  else if (win.isFocused()) win.blur();
  tick();
  return keyboard;
}
function changeMode(value, notify=true) {
  if (!alive()) return;
  drawMode = !!value;
  held = false;
  if (!drawMode) setKeyboard(false);
  tick();
  if (notify) win.webContents.send('draw-mode-changed', drawMode);
}
function currentDisplay(){return screen.getAllDisplays().find(d=>d.id===selectedDisplayId)||screen.getPrimaryDisplay();}
function fitDisplay() {
  if (alive()) { win.setBounds(currentDisplay().bounds); win.setAlwaysOnTop(true, 'screen-saver'); }
}
app.whenReady().then(() => {
  win = new BrowserWindow({
    ...screen.getPrimaryDisplay().bounds, show:false, transparent:true, frame:false,
    alwaysOnTop:true, focusable:false, hasShadow:false, resizable:false,
    skipTaskbar:false, fullscreenable:false, backgroundColor:'#00000000',
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}
  });
  win.setMenu(null);
  win.setAlwaysOnTop(true,'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.on('ready-to-show',()=>{if(alive()){win.showInactive();tick();}});
  win.on('blur',()=>{if(alive())win.setAlwaysOnTop(true,'screen-saver');});
  win.loadFile('index.html');
  timer=setInterval(tick,16);
  for(const name of ['display-metrics-changed','display-added','display-removed']) screen.on(name,fitDisplay);
  globalShortcut.register('CommandOrControl+Shift+D',()=>changeMode(!drawMode));
  globalShortcut.register('CommandOrControl+Shift+Q',()=>app.quit());
  globalShortcut.register('CommandOrControl+Shift+K',()=>{const value=setKeyboard(!keyboard);if(alive())win.webContents.send('keyboard-mode-changed',value);});
  ipcMain.on('set-draw-mode',(e,v)=>{if(trusted(e))changeMode(v,false);});
  ipcMain.on('set-click-through',(e,v)=>{if(trusted(e))changeMode(!v,false);});
  ipcMain.on('overlay-regions',(e,rs)=>{
    if(!trusted(e)||!Array.isArray(rs))return;
    regions=rs.slice(0,30).filter(r=>r&&['x','y','w','h'].every(k=>Number.isFinite(r[k]))&&r.w>0&&r.h>0);
    tick();
  });
  ipcMain.on('overlay-hold',(e,v)=>{if(trusted(e)){held=!!v;tick();}});
  ipcMain.handle('overlay-keyboard',(e,v)=>trusted(e)?setKeyboard(v):false);
  ipcMain.handle('list-displays',e=>trusted(e)?screen.getAllDisplays().map(d=>({id:d.id,name:d.label||'Монитор '+d.id,width:d.bounds.width,height:d.bounds.height,active:d.id===currentDisplay().id})):[]);
  ipcMain.handle('select-display',(e,id)=>{
    if(!trusted(e)||capturing||!screen.getAllDisplays().some(d=>d.id===id))return false;
    selectedDisplayId=id;fitDisplay();return true;
  });
  ipcMain.handle('screen-source',async e=>{
    if(!trusted(e))return null;
    const d=currentDisplay(),ss=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:0,height:0},fetchWindowIcons:false});
    const s=ss.find(s=>s.display_id===String(d.id))||(ss.length===1?ss[0]:null);
    return s?s.id:null;
  });
  ipcMain.handle('capture-screen',async e=>{
    if(!trusted(e)||capturing)return null;
    capturing=true;
    const visible=win.isVisible();
    try{
      if(visible)win.hide();
      await new Promise(resolve=>setTimeout(resolve,120));
      const d=currentDisplay();
      const ss=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:Math.round(d.bounds.width*d.scaleFactor),height:Math.round(d.bounds.height*d.scaleFactor)},fetchWindowIcons:false});
      const s=ss.find(s=>s.display_id===String(d.id))||(ss.length===1?ss[0]:null);
      return s&&!s.thumbnail.isEmpty()?s.thumbnail.toDataURL():null;
    }catch(err){console.warn('Capture failed',err);return null;}
    finally{capturing=false;if(alive()&&visible){win.showInactive();tick();}}
  });
  win.on('closed',()=>{clearInterval(timer);win=null;});
});
app.on('will-quit',()=>{clearInterval(timer);globalShortcut.unregisterAll();});
app.on('window-all-closed',()=>app.quit());
