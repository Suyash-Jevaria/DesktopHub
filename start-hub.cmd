@echo off
rem Starts DesktopHub with its WebView2 drawing on the CPU instead of the graphics card:
rem no GPU process and no video memory. The space backgrounds come pre-rendered (dist\ui\assets\sky).
rem Only this app gets these settings; other WebView2 apps are not affected.
set "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--disable-gpu --disable-gpu-compositing --enable-unsafe-swiftshader --disable-background-networking --disable-component-update --disable-sync --no-first-run --disable-extensions --enable-features=NetworkServiceInProcess2 --renderer-process-limit=1"
start "" /d "%~dp0dist" "%~dp0dist\DesktopHub.exe" %*
