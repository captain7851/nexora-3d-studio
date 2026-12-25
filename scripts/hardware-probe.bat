@echo off
rem NEXORA 3D STUDIO - double-click to check whether this PC can run free AI 3D models. Changes nothing.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0hardware-probe.ps1"
echo.
pause
