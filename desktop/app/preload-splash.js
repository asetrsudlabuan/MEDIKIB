// Jembatan kecil ke aplikasi: "Coba lagi" di splash dan fokus jendela saat notifikasi laporan diklik.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('medikibNative', {
  retry: () => ipcRenderer.send('medikib-retry'),
  focus: () => ipcRenderer.send('medikib-focus')
});
