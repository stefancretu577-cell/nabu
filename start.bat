@echo off
rem Starts Nabu on http://localhost:8765 (the camera only works on localhost or https).
cd /d "%~dp0"
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8765"
python -m http.server 8765
