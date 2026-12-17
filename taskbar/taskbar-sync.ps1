# DesktopHub taskbar sync
# 1. Every 10 s: writes your Windows taskbar pins and the tray icons (with app icons) to dist\ui\taskbar.json and
#    dist\ui\tbicons\ so the hub's dock can show them.
# 2. Carries out the dock's Start / tray clicks. The hub page can't run anything itself, but it can save its settings:
#    it puts { tbCmd: { id, ts, action, ... } } into data\prefs.json and this script acts on it within ~0.2 s.
#      start       press the Windows key (opens Start)
#      tray-click  left-click the real tray icon (Windows' own behaviour)
#      tray-menu   right-click the real tray icon, then move the app's menu up next to the dock icon
#      desktop     hide the hub and show the normal Windows desktop, with a floating button to come back
# Started with no window by "Taskbar sync.lnk" when the hub page opens. One copy at a time; exits when DesktopHub closes.
# Run with -Once to write taskbar.json a single time (for testing).
param([switch]$Once)
$ErrorActionPreference = 'SilentlyContinue'

$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\DesktopHub.TaskbarSync', [ref]$created)
if (-not $created -and -not $Once) { exit }

Add-Type -AssemblyName System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class TbNative {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int dx, int dy, uint d, IntPtr e);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern bool SetProcessWorkingSetSize(IntPtr p, IntPtr min, IntPtr max);
  // hand idle memory back to Windows (this script sleeps 99% of the time)
  public static void Trim() { GC.Collect(); GC.WaitForPendingFinalizers(); SetProcessWorkingSetSize(GetCurrentProcess(), (IntPtr)(-1), (IntPtr)(-1)); }
  public static void LeftClick() { mouse_event(0x0002, 0, 0, 0, IntPtr.Zero); mouse_event(0x0004, 0, 0, 0, IntPtr.Zero); }
  public static void RightClick() { mouse_event(0x0008, 0, 0, 0, IntPtr.Zero); mouse_event(0x0010, 0, 0, 0, IntPtr.Zero); }
  public static void WinKey() { keybd_event(0x5B, 0, 0, IntPtr.Zero); keybd_event(0x5B, 0, 2, IntPtr.Zero); }
  public static void WinB() { keybd_event(0x5B, 0, 0, IntPtr.Zero); keybd_event(0x42, 0, 0, IntPtr.Zero); keybd_event(0x42, 0, 2, IntPtr.Zero); keybd_event(0x5B, 0, 2, IntPtr.Zero); }
  public static long[] Visible() {
    var list = new List<long>();
    EnumWindows((h, l) => { if (IsWindowVisible(h)) list.Add(h.ToInt64()); return true; }, IntPtr.Zero);
    return list.ToArray();
  }
}
'@
[TbNative]::SetProcessDPIAware() | Out-Null   # work in real screen pixels (UI Automation reports those)

# "Desktop" button: hides the hub's window so the normal Windows desktop shows, with a small floating "Hub" button to
# come back. The button has its own thread, so it answers at once even while this script is busy.
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
public static class HubSwitch {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  static Pill pill;

  static string Class(IntPtr h) { var c = new StringBuilder(200); GetClassName(h, c, 200); return c.ToString(); }
  // the hub's own window(s): title "DesktopHub", WinForms class, owned by DesktopHub.exe (not a folder of that name)
  static List<IntPtr> Hubs() {
    var pids = new HashSet<uint>();
    foreach (var p in Process.GetProcessesByName("DesktopHub")) { pids.Add((uint)p.Id); p.Dispose(); }
    var list = new List<IntPtr>();
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (!pids.Contains(pid)) return true;
      var t = new StringBuilder(200); GetWindowText(h, t, 200);
      if (t.ToString() == "DesktopHub" && Class(h).StartsWith("WindowsForms10.")) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static bool IsHidden() { var w = Hubs(); return w.Count > 0 && !w.Exists(h => IsWindowVisible(h)); }
  public static void ShowHub() { foreach (var h in Hubs()) ShowWindow(h, 8); }     // 8 = show without taking focus
  // the "back" button first, then hide: the hub is never hidden without a way back
  public static void ToDesktop() {
    if (pill != null || Hubs().Count == 0) return;
    var ready = new ManualResetEvent(false);
    var t = new Thread(() => {
      try { pill = new Pill(); pill.Shown += (s, e) => ready.Set(); Application.Run(pill); }
      catch { }
      finally { pill = null; ShowHub(); ready.Set(); }
    });
    t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start();
    ready.WaitOne(4000);
    if (pill == null) return;
    foreach (var h in Hubs()) ShowWindow(h, 0);
    // Windows can leave the hidden hub as the active window: give the keyboard to the desktop instead
    if (!IsWindowVisible(GetForegroundWindow())) SetForegroundWindow(FindWindow("Progman", null));
  }
  static void Back() {
    PostMessage(FindWindow("Shell_TrayWnd", null), 0x0111, (IntPtr)419, IntPtr.Zero);   // minimize all windows
  }
  // a game or video filling the screen (not a maximized window, and not the hub itself, which can stay "active" while hidden)
  static bool FullScreenApp() {
    IntPtr f = GetForegroundWindow(); if (f == IntPtr.Zero || !IsWindowVisible(f) || IsZoomed(f)) return false;
    string c = Class(f); if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd") return false;
    RECT r; GetWindowRect(f, out r); var b = Screen.PrimaryScreen.Bounds;
    return r.L <= b.Left && r.T <= b.Top && r.R >= b.Right && r.B >= b.Bottom && (GetWindowLong(f, -16) & 0x00C00000) != 0x00C00000;
  }

  class Pill : Form {
    static Point saved = Point.Empty;                  // where you dragged it to
    Point down, start; bool moved, hot; int seen;
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    public Pill() {
      Text = "Back to the hub"; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true;
      StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; DoubleBuffered = true;
      float k; using (var g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
      Size = new Size((int)(92 * k), (int)(36 * k)); BackColor = Color.FromArgb(10, 12, 18); Opacity = .9; Cursor = Cursors.Hand;
      Font = new Font("Segoe UI Semibold", 10f);
      using (var p = Round(new Rectangle(0, 0, Width, Height), (int)(10 * k))) Region = new Region(p);
      var b = Screen.PrimaryScreen.Bounds;
      Location = saved != Point.Empty && b.Contains(saved) ? saved : new Point(b.Right - Width - (int)(16 * k), b.Bottom - Height - (int)(64 * k));
      new ToolTip().SetToolTip(this, "Back to DesktopHub (drag to move)");
      timer.Interval = 700; timer.Tick += (s, e) => Check(); timer.Start();
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ExStyle |= 0x08000000 | 0x80; return c; } }   // no focus, not in Alt+Tab
    static GraphicsPath Round(Rectangle r, int d) {
      var p = new GraphicsPath(); d *= 2;
      p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
      p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p;
    }
    void Check() {
      // the hub was closed, restarted or shown some other way: this button has nothing left to do
      if (!IsHidden()) { if (++seen >= 3) Close(); return; }
      seen = 0;
      bool want = !FullScreenApp(); if (Visible != want) Visible = want;
    }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
      g.Clear(hot ? Color.FromArgb(38, 34, 24) : BackColor);
      var gold = Color.FromArgb(255, 209, 122);
      using (var p = Round(new Rectangle(0, 0, Width - 1, Height - 1), Height * 10 / 36)) using (var pen = new Pen(Color.FromArgb(150, gold))) g.DrawPath(pen, p);
      TextRenderer.DrawText(g, "\u2190  Hub", Font, ClientRectangle, gold, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }
    protected override void OnMouseEnter(EventArgs e) { hot = true; Invalidate(); }
    protected override void OnMouseLeave(EventArgs e) { hot = false; Invalidate(); }
    protected override void OnMouseDown(MouseEventArgs e) { down = Cursor.Position; start = Location; moved = false; }
    protected override void OnMouseMove(MouseEventArgs e) {
      if (e.Button != MouseButtons.Left) return;
      var d = new Size(Cursor.Position.X - down.X, Cursor.Position.Y - down.Y);
      if (Math.Abs(d.Width) + Math.Abs(d.Height) > 5) moved = true;
      if (moved) Location = start + d;
    }
    protected override void OnMouseUp(MouseEventArgs e) {
      if (e.Button != MouseButtons.Left) return;
      if (moved) { saved = Location; return; }
      Back(); Close();                                  // closing shows the hub (see ToDesktop)
    }
    protected override void OnFormClosed(FormClosedEventArgs e) { timer.Dispose(); base.OnFormClosed(e); }
  }
}
'@
if (-not $Once -and [HubSwitch]::IsHidden()) { [HubSwitch]::ShowHub() }   # an earlier copy stopped while the hub was hidden

$root = Split-Path -Parent $PSScriptRoot
$ui = Join-Path $root 'dist\ui'
$prefsFile = Join-Path $root 'data\prefs.json'
$iconDir = Join-Path $ui 'tbicons'
New-Item -ItemType Directory -Force $iconDir | Out-Null
$out = Join-Path $ui 'taskbar.json'
$pinDir = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
$shell = New-Object -ComObject WScript.Shell
$utf8 = New-Object System.Text.UTF8Encoding($false)
$UIA = [System.Windows.Automation.AutomationElement]
$Scope = [System.Windows.Automation.TreeScope]

# keep the launcher shortcut pointing at this folder (the hub opens it; .vbs files have no default app on this PC)
$lnk = $shell.CreateShortcut((Join-Path $PSScriptRoot 'Taskbar sync.lnk'))
$lnk.TargetPath = Join-Path $root 'DesktopHubStart.exe'
$lnk.Arguments = '--taskbar'
$lnk.WorkingDirectory = $PSScriptRoot
$lnk.WindowStyle = 7
$lnk.Save()

$known = @{   # NotifyIconSettings writes paths with known-folder IDs in front
  '{6D809377-6AF0-444B-8957-A3773F02200E}' = $env:ProgramFiles
  '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}' = ${env:ProgramFiles(x86)}
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}' = (Join-Path $env:windir 'System32')
  '{F38BF404-1D43-42F2-9305-67DE0B28FC23}' = $env:windir
}
function K([string]$s) { ($s.ToLower() -replace '[^a-z0-9]', '') }

$iconCache = @{}
function Get-IconUrl([string]$file) {
  if (-not $file -or -not (Test-Path -LiteralPath $file)) { return $null }
  $key = $file.ToLower()
  if ($iconCache.ContainsKey($key)) { return $iconCache[$key] }
  $md5 = [Security.Cryptography.MD5]::Create()
  $name = ([BitConverter]::ToString($md5.ComputeHash([Text.Encoding]::UTF8.GetBytes($key)))).Replace('-', '').Substring(0, 16) + '.png'
  $dest = Join-Path $iconDir $name
  if (-not (Test-Path -LiteralPath $dest)) {
    if ($file -match '\.png$') { Copy-Item -LiteralPath $file -Destination $dest }
    else {
      $ic = [System.Drawing.Icon]::ExtractAssociatedIcon($file)
      if ($ic) { $bmp = $ic.ToBitmap(); $bmp.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); $ic.Dispose() }
    }
  }
  $url = $null
  if (Test-Path -LiteralPath $dest) { $url = 'tbicons/' + $name }
  $iconCache[$key] = $url
  return $url
}

# Store apps: install folder and the best small logo from the package
$pkgCache = @{}
function Get-PackageInfo([string]$aumid) {
  if ($pkgCache.ContainsKey($aumid)) { return $pkgCache[$aumid] }
  $parts = $aumid.Split('!'); $fam = $parts[0]; $appId = $parts[1]
  $info = $null
  $k = $fam.LastIndexOf('_')
  if ($k -gt 0) {
    $pkg = Get-AppxPackage -Name $fam.Substring(0, $k) | Where-Object { $_.PackageFamilyName -eq $fam } | Select-Object -First 1
    if ($pkg) {
      $logo = $null
      try {
        [xml]$m = Get-Content -LiteralPath (Join-Path $pkg.InstallLocation 'AppxManifest.xml') -Raw
        $app = @($m.Package.Applications.Application) | Where-Object { $_.Id -eq $appId } | Select-Object -First 1
        $ve = $app.ChildNodes | Where-Object { $_.LocalName -eq 'VisualElements' } | Select-Object -First 1
        $rel = $ve.Square44x44Logo
        if ($rel) {
          $full = Join-Path $pkg.InstallLocation $rel
          $base = [IO.Path]::GetFileNameWithoutExtension($full)
          $rank = { param($n)
            if ($n -match 'targetsize-48_altform-unplated\.png$') { 0 } elseif ($n -match 'targetsize-48') { 1 }
            elseif ($n -match 'targetsize-(32|64)_altform-unplated') { 2 } elseif ($n -match 'scale-200') { 3 }
            elseif ($n -match 'scale-100') { 4 } else { 5 } }
          $pick = Get-ChildItem -LiteralPath (Split-Path $full) -Filter "$base*.png" | Sort-Object { & $rank $_.Name } | Select-Object -First 1
          if ($pick) { $logo = $pick.FullName } elseif (Test-Path -LiteralPath $full) { $logo = $full }
        }
      } catch {}
      $info = [pscustomobject]@{ Dir = $pkg.InstallLocation; Logo = $logo }
    }
  }
  $pkgCache[$aumid] = $info
  return $info
}

# a tray app's icon: from its program file, or from its Store package (the registry may name an older version's folder)
function Get-ExeIcon([string]$exe) {
  if ($exe -match '\\WindowsApps\\([^\\]+)_[^_\\]*_[^_\\]*__([a-z0-9]+)\\') {
    $fam = $Matches[1] + '_' + $Matches[2]
    $app = $script:startApps | Where-Object { $_.AppID -like "$fam!*" } | Select-Object -First 1
    if ($app) { $info = Get-PackageInfo $app.AppID; if ($info -and $info.Logo) { return Get-IconUrl $info.Logo } }
  }
  return Get-IconUrl $exe
}

function Get-TrayButtons {
  $cond = New-Object System.Windows.Automation.PropertyCondition($UIA::ClassNameProperty, 'Shell_TrayWnd')
  $bar = $UIA::RootElement.FindFirst($Scope::Children, $cond)
  if (-not $bar) { return @() }
  # a filtered search doesn't reach into the tray's XAML island, so walk everything and filter here
  $list = @()
  foreach ($e in $bar.FindAll($Scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
    if ($e.Current.AutomationId -eq 'NotifyItemIcon') { $list += $e }
  }
  return $list
}

function Sync-State {
  if (((Get-Date) - $script:startAt).TotalSeconds -gt 120) { $script:startApps = @(Get-StartApps); $script:startAt = Get-Date }
  $procs = @(Get-Process | Where-Object { $_.Path } | ForEach-Object { $_.Path } | Select-Object -Unique)

  # ---- tray: apps whose icon Windows shows by the clock (NotifyIconSettings IsPromoted) and that are running.
  #      Matched by process name too, because the path of an app running as administrator can't be read.
  $procNames = @(Get-Process | ForEach-Object { $_.ProcessName.ToLower() })
  $tray = @(); $seen = @{}
  foreach ($key in Get-ChildItem 'HKCU:\Control Panel\NotifyIconSettings') {
    $p = Get-ItemProperty $key.PSPath
    if (-not $p.ExecutablePath -or $p.IsPromoted -ne 1) { continue }
    $exe = $p.ExecutablePath
    foreach ($kf in $known.Keys) { if ($exe.StartsWith($kf, [StringComparison]::OrdinalIgnoreCase)) { $exe = $known[$kf] + $exe.Substring($kf.Length) } }
    $base = [IO.Path]::GetFileNameWithoutExtension($exe)
    if (@('explorer', 'monotificationux', 'desktophub') -contains $base.ToLower() -or $seen[$base.ToLower()]) { continue }
    if (-not (($procs -contains $exe) -or ($procNames -contains $base.ToLower()))) { continue }
    $seen[$base.ToLower()] = $true
    $tip = ''; if ($p.InitialTooltip) { $tip = ($p.InitialTooltip.Trim() -split ' - ')[0] -replace '\s+v?\d+(\.\d+)+.*$', '' }
    $store = $null
    if ($exe -match '\\WindowsApps\\([^\\]+)_[^_\\]*_[^_\\]*__([a-z0-9]+)\\') { $fam = $Matches[1] + '_' + $Matches[2]; $store = $script:startApps | Where-Object { $_.AppID -like "$fam!*" } | Select-Object -First 1 }
    $product = ''; $desc = ''
    if (Test-Path -LiteralPath $exe) { $v = (Get-Item -LiteralPath $exe).VersionInfo; $product = $v.ProductName; $desc = $v.FileDescription }
    $name = $tip
    if (-not $name -and $store) { $name = $store.Name }
    if (-not $name -and $product -and $product.Length -le 32 -and $product -notmatch 'Operating System|^Microsoft') { $name = $product }
    if (-not $name -and $desc -and $desc.Length -le 32) { $name = $desc }
    if (-not $name) { $name = $base }
    $keys = @(@($name, $tip, $product, $desc, $base, $(if ($store) { $store.Name })) | Where-Object { $_ } | ForEach-Object { K $_ } | Where-Object { $_.Length -ge 3 } | Select-Object -Unique)
    $tray += [pscustomobject]@{ name = $name.Trim(); keys = $keys; icon = (Get-ExeIcon $exe) }
  }
  $tray = @($tray | Sort-Object name)
  $script:trayList = $tray

  # ---- taskbar pins, in taskbar order (the Taskband "Favorites" value lists them in order)
  $blob = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Taskband').Favorites
  $u = ''; $a = ''
  if ($blob) { $u = [Text.Encoding]::Unicode.GetString($blob); $a = [Text.Encoding]::GetEncoding(28591).GetString($blob) }
  $pos = { param($s)
    $i = $u.IndexOf($s, [StringComparison]::OrdinalIgnoreCase); if ($i -ge 0) { return $i * 2 }
    $i = $a.IndexOf($s, [StringComparison]::OrdinalIgnoreCase); if ($i -ge 0) { return $i }
    return 999999999 }
  $trayKeys = @($tray | ForEach-Object { K $_.name })
  $pins = @()
  foreach ($l in Get-ChildItem -LiteralPath $pinDir -Filter *.lnk) {
    $sc = $shell.CreateShortcut($l.FullName)
    $target = $sc.TargetPath
    $iconFile = $target
    if ($sc.IconLocation -and $sc.IconLocation -notmatch '^,') {
      $ip = [Environment]::ExpandEnvironmentVariables(($sc.IconLocation -split ',')[0])
      if (Test-Path -LiteralPath $ip) { $iconFile = $ip }
    }
    if (-not $iconFile -or -not (Test-Path -LiteralPath $iconFile)) { $iconFile = $l.FullName }
    $run = ($target -and ($procs -contains $target)) -or ($trayKeys -contains (K $l.BaseName))
    $pins += [pscustomobject]@{ name = $l.BaseName; kind = 'file'; path = $l.FullName; icon = (Get-IconUrl $iconFile); running = [bool]$run; order = (& $pos $l.Name) }
  }
  foreach ($app in $script:startApps) {
    if ($app.AppID -notmatch '!') { continue }
    $fam = $app.AppID.Split('!')[0]; $k = $fam.LastIndexOf('_'); if ($k -lt 0) { continue }
    $o = & $pos $app.AppID
    if ($o -ge 999999999) {
      $rx = [regex]::Escape($fam.Substring(0, $k)) + '_[^_\\]*_[^_\\]*__' + [regex]::Escape($fam.Substring($k + 1))
      $mu = [regex]::Match($u, $rx, 'IgnoreCase'); $ma = [regex]::Match($a, $rx, 'IgnoreCase')
      if ($mu.Success) { $o = $mu.Index * 2 } elseif ($ma.Success) { $o = $ma.Index }
    }
    if ($o -ge 999999999) { continue }
    if ($pins | Where-Object { $_.name -eq $app.Name }) { continue }
    $info = Get-PackageInfo $app.AppID
    $run = $trayKeys -contains (K $app.Name)
    if ($info -and $info.Dir) { $d = $info.Dir + '\'; if ($procs | Where-Object { $_.StartsWith($d, [StringComparison]::OrdinalIgnoreCase) }) { $run = $true } }
    $pins += [pscustomobject]@{ name = $app.Name; kind = 'app'; id = $app.AppID; icon = $(if ($info) { Get-IconUrl $info.Logo }); running = [bool]$run; order = $o }
  }
  $pins = @($pins | Sort-Object order | Select-Object name, kind, path, id, icon, running)

  $state = [ordered]@{ updated = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); hubDir = $root; pins = $pins; tray = $tray }
  [IO.File]::WriteAllText("$out.tmp", (ConvertTo-Json -InputObject $state -Depth 4 -Compress), $utf8)
  Move-Item -LiteralPath "$out.tmp" -Destination $out -Force
}

# The taskbar may be set to auto-hide; while hidden, Windows doesn't expose its tray icons. Win+B (jump to the tray)
# brings it up, then we wait for the icons to appear.
function Find-TrayButton([string]$name) {
  $item = $script:trayList | Where-Object { $_.name -eq $name } | Select-Object -First 1
  $keys = @(K $name); if ($item) { $keys = @($item.keys) + $keys }
  $match = { param($all)
    foreach ($b in $all) {
      $kb = K ((($b.Current.Name).Trim() -split ' - ')[0])
      if ($kb.Length -lt 3) { continue }
      foreach ($k in $keys) { if ($kb.StartsWith($k) -or $k.StartsWith($kb)) { return $b } }
    }
    return $null }
  $b = & $match (Get-TrayButtons)
  if ($b) { return $b }
  [TbNative]::WinB()
  $deadline = (Get-Date).AddMilliseconds(2000)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 120
    $b = & $match (Get-TrayButtons)
    if ($b) { Start-Sleep -Milliseconds 150; return $b }   # let the slide-up animation finish before clicking
  }
  return $null
}

function Invoke-TrayCommand($cmd) {
  if ($cmd.action -eq 'start') { [TbNative]::WinKey(); return }
  if ($cmd.action -eq 'desktop') { [HubSwitch]::ToDesktop(); return }
  $b = Find-TrayButton $cmd.name
  if (-not $b) { return }
  if ($cmd.action -eq 'tray-click') {
    $ip = $null
    if ($b.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$ip)) { $ip.Invoke(); return }
  }
  # right-click the real icon (or left-click when it can't be invoked): Windows and the app behave exactly as on the taskbar
  $r = $b.Current.BoundingRectangle
  $cx = [int]($r.X + $r.Width / 2); $cy = [int]($r.Y + $r.Height / 2)
  $back = New-Object TbNative+POINT; [TbNative]::GetCursorPos([ref]$back) | Out-Null
  $before = @{}; foreach ($h in [TbNative]::Visible()) { $before[$h] = $true }
  [TbNative]::SetCursorPos($cx, $cy) | Out-Null
  Start-Sleep -Milliseconds 30
  if ($cmd.action -eq 'tray-click') { [TbNative]::LeftClick(); Start-Sleep -Milliseconds 30; [TbNative]::SetCursorPos($back.X, $back.Y) | Out-Null; return }
  [TbNative]::RightClick()
  # the app opens its menu by the tray: move it up next to the dock icon, and put the pointer back there
  $dx = [int]$cmd.x; $dy = [int]$cmd.y
  $deadline = (Get-Date).AddMilliseconds(900); $moved = $false
  while (-not $moved -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 25
    foreach ($h in [TbNative]::Visible()) {
      if ($before[$h]) { continue }
      $wr = New-Object TbNative+RECT
      if (-not [TbNative]::GetWindowRect([IntPtr]$h, [ref]$wr)) { continue }
      $w = $wr.R - $wr.L; $hgt = $wr.B - $wr.T
      if ($w -lt 40 -or $hgt -lt 20 -or $w -gt 900 -or $hgt -gt 1200) { continue }
      if ([Math]::Abs((($wr.L + $wr.R) / 2) - $cx) -gt 700 -or [Math]::Abs((($wr.T + $wr.B) / 2) - $cy) -gt 900) { continue }
      if ($dx -gt 0 -and $dy -gt 0) {
        $sw = [TbNative]::GetSystemMetrics(78); $sx0 = [TbNative]::GetSystemMetrics(76)
        $nx = [Math]::Max($sx0 + 4, [Math]::Min($dx - [int]($w / 2), $sx0 + $sw - $w - 4))
        $ny = [Math]::Max(4, $dy - $hgt - 8)
        [TbNative]::SetWindowPos([IntPtr]$h, [IntPtr]::Zero, $nx, $ny, 0, 0, 0x0001 -bor 0x0004 -bor 0x0010) | Out-Null   # NOSIZE|NOZORDER|NOACTIVATE
        [TbNative]::SetCursorPos($dx, $dy - 12) | Out-Null
      }
      $moved = $true
    }
  }
  if (-not $moved) { [TbNative]::SetCursorPos($back.X, $back.Y) | Out-Null }
}

$script:startApps = @(); $script:startAt = [datetime]::MinValue
$lastSync = [datetime]::MinValue; $lastPrefs = [datetime]::MinValue; $lastCmd = ''
$started = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
while ($true) {
  try {
    # commands from the dock (via prefs.json); ignore old ones, except ones sent while this script was starting
    $mt = (Get-Item -LiteralPath $prefsFile).LastWriteTimeUtc
    if ($mt -ne $lastPrefs) {
      $lastPrefs = $mt
      $cmd = (Get-Content -LiteralPath $prefsFile -Raw | ConvertFrom-Json).tbCmd
      $now = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
      if ($cmd -and "$($cmd.id)" -ne $lastCmd -and ($now - [long]$cmd.ts) -lt [Math]::Max(5000, $now - $started + 2000)) {
        $lastCmd = "$($cmd.id)"
        Invoke-TrayCommand $cmd
        $lastSync = [datetime]::MinValue                    # refresh the dock soon after
      }
    }
    if (((Get-Date) - $lastSync).TotalSeconds -ge 10) {
      Sync-State; $lastSync = Get-Date
      if ($Once) { break }
      # the hub itself, not the admin sensors helper (also DesktopHub.exe, but its path can't be read from here)
      if (-not (Get-Process -Name DesktopHub -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -notlike "$env:ProgramFiles*" })) { break }
      [TbNative]::Trim()
    }
  } catch {}
  Start-Sleep -Milliseconds 150
}
