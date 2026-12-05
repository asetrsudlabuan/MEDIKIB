@echo off
title MEDIKIB - coba jalankan
cd /d "%~dp0"
if not exist node_modules (
  echo Jalankan BUAT-INSTALLER.bat dulu, atau npm install.
  pause
  exit /b 1
)
call npm start
