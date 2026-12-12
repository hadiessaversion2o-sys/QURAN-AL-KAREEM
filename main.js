const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let pendingName = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 820,
    minHeight: 560,
    show: false,
    backgroundColor: '#0c1411',
    title: 'القرآن الكريم',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());

  // أي رابط خارجي يُفتح في المتصفح وليس داخل التطبيق
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.session.on('will-download', (event, item) => {
    item.setSaveDialogOptions({
      defaultPath: pendingName || item.getFilename(),
      filters: [{ name: 'MP3', extensions: ['mp3'] }]
    });
    item.once('done', (e, state) => {
      if (win && !win.isDestroyed()) win.webContents.send('download-done', state);
    });
  });
}

ipcMain.on('download', (event, url, name) => {
  if (typeof url === 'string' && /^https:\/\//.test(url) && win) {
    pendingName = typeof name === 'string' ? name : null;
    win.webContents.downloadURL(url);
  }
});

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
