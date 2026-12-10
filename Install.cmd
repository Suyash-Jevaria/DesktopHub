@echo off
rem Double-click to install DesktopHub start-up + temperature monitoring (asks for admin once).
rem "Install.cmd -Uninstall" removes it again.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
