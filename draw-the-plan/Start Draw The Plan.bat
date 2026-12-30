@echo off
title Draw The Plan — Local Server
cd /d "%~dp0"
echo.
echo   Draw The Plan is running at: http://localhost:8080
echo   Keep this window open while using the app.
echo   Press Ctrl+C to stop the server.
echo.
start "" "http://localhost:8080"
python -m http.server 8080
