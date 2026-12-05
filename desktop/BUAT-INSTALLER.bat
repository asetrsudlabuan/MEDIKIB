@echo off
title MEDIKIB - Membuat installer Windows
rem electron-builder perlu hak Administrator untuk mengekstrak alat winCodeSign (symbolic link)
net session >nul 2>&1
if errorlevel 1 (
  echo Meminta izin Administrator...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0"
echo.
echo  ==========================================
echo   MEDIKIB - membuat installer Windows .exe
echo  ==========================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js belum terpasang.
  echo  Unduh versi LTS dari https://nodejs.org lalu jalankan file ini lagi.
  start https://nodejs.org/en/download
  pause
  exit /b 1
)
if exist "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign" rmdir /s /q "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign"
echo  [1/2] Mengunduh bahan aplikasi, butuh internet...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo  Gagal mengunduh bahan. Periksa internet lalu jalankan lagi.
  pause
  exit /b 1
)
echo.
echo  [2/2] Membuat installer...
call npm run dist
if errorlevel 1 (
  echo.
  echo  Gagal membuat installer. Kirim tangkapan layar jendela ini ke pengembang.
  pause
  exit /b 1
)
echo.
echo  Selesai. Installer ada di folder dist: MEDIKIB-Setup.exe
start "" "%~dp0dist"
pause
