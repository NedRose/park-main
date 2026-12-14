@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting Park 3D local server...
echo Close this window to stop the server.
node server.mjs --open
pause

