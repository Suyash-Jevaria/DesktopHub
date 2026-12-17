// DesktopHubStart.exe - starts DesktopHub with no window flashing.
//   (no arguments)  start the hub in low-memory mode
//   --taskbar       start the hidden taskbar helper (taskbar\taskbar-sync.ps1)
// A plain Windows program on purpose: "conhost --headless" needs the console driver, which often isn't loaded yet in the
// first seconds after Windows starts, so the hub didn't open at sign-in.
// Build: %windir%\Microsoft.NET\Framework64\v4.0.30319\csc.exe /target:winexe /out:DesktopHubStart.exe launcher\DesktopHubStart.cs
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;

[assembly: AssemblyTitle("DesktopHub launcher")]
[assembly: AssemblyProduct("DesktopHub")]
[assembly: AssemblyVersion("1.2.0.0")]

static class Start {
  // The page is drawn on the CPU: no GPU process and no video memory. The space backgrounds come pre-rendered
  // (dist\ui\assets\sky). Only DesktopHub gets these settings; other WebView2 apps are not affected.
  const string WebViewArgs = "--disable-gpu --disable-gpu-compositing --enable-unsafe-swiftshader --disable-background-networking " +
    "--disable-component-update --disable-sync --no-first-run --disable-extensions --enable-features=NetworkServiceInProcess2 --renderer-process-limit=1";

  static int Main(string[] args) {
    string root = AppDomain.CurrentDomain.BaseDirectory;
    bool taskbar = args.Length > 0 && args[0] == "--taskbar";
    ProcessStartInfo si;
    if (taskbar) {
      string script = Path.Combine(root, @"taskbar\taskbar-sync.ps1");
      si = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
        "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\"");
      si.WorkingDirectory = Path.GetDirectoryName(script);
      si.CreateNoWindow = true;
    } else {
      string dist = Path.Combine(root, "dist");
      si = new ProcessStartInfo(Path.Combine(dist, "DesktopHub.exe"));
      si.WorkingDirectory = dist;
      si.EnvironmentVariables["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = WebViewArgs;
    }
    si.UseShellExecute = false;
    Exception last = null;
    for (int i = 0; i < 10; i++) {                        // right after sign-in Windows may not be ready: keep trying for 20 s
      try { using (Process.Start(si)) return 0; }
      catch (Exception e) { last = e; Thread.Sleep(2000); }
    }
    try { File.AppendAllText(Path.Combine(root, "start-error.log"), DateTime.Now.ToString("s") + " " + si.FileName + ": " + last.Message + "\r\n"); } catch { }
    return 1;
  }
}
