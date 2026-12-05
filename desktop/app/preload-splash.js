// Tombol "Coba lagi" di splash memanggil aplikasi untuk menyambung ulang ke server.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('medikibNative', { retry: () => ipcRenderer.send('medikib-retry') });
