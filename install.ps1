<#
  DesktopHub installer — run it by double-clicking Install.cmd (it asks for admin once).

  What it does
    1. Start-up: a "DesktopHub" logon task, so the hub opens the moment you sign in
       (Windows holds back ordinary start-up apps for 10–20 s; tasks run immediately).
    2. Temperatures: installs the PawnIO driver (signed; needed to read CPU / motherboard sensors),
       copies the sensor helper to C:\Program Files\DesktopHub\Sensors (only admins can change files there),
       and adds a "DesktopHub Sensors" logon task that runs it with admin rights.
    3. Starts DesktopHub.

  Install.cmd -Uninstall  removes both tasks and the Program Files copy (your data folder is left alone).
#>
param([switch]$Uninstall, [string]$User)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$exe = Join-Path $root 'dist\DesktopHub.exe'
$data = Join-Path $root 'data'
$sensorDir = Join-Path $env:ProgramFiles 'DesktopHub\Sensors'
$hubTask = 'DesktopHub'
$sensorTask = 'DesktopHub Sensors'

function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }

# ---------- step 0: re-launch as admin, remembering who you are ----------
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = ([Security.Principal.WindowsPrincipal]$me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-User', "`"$($me.Name)`"")
    if ($Uninstall) { $argList += '-Uninstall' }
    try { Start-Process powershell.exe -Verb RunAs -ArgumentList $argList } catch { Say 'Admin permission was not given; nothing was changed.' Yellow; Read-Host 'Press Enter to close' | Out-Null }
    return
}
if (-not $User) { $User = $me.Name }
$sid = (New-Object Security.Principal.NTAccount($User)).Translate([Security.Principal.SecurityIdentifier]).Value

try {
    Say "`nDesktopHub setup for $User`n" Cyan

    if ($Uninstall) {
        foreach ($t in $hubTask, $sensorTask) { if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $t -Confirm:$false; Say "Removed task: $t" } }
        Get-Process DesktopHub -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$sensorDir*" } | Stop-Process -Force
        if (Test-Path $sensorDir) { Remove-Item (Split-Path $sensorDir) -Recurse -Force; Say "Removed $sensorDir" }
        Say "`nDone. To start DesktopHub with Windows the ordinary way, tick 'Start with Windows' in its tray menu." Green
        Read-Host 'Press Enter to close' | Out-Null
        return
    }

    if (-not (Test-Path $exe)) { throw "Can't find $exe. Keep Install.cmd in the DesktopHub folder (next to the 'dist' and 'data' folders)." }
    New-Item -ItemType Directory -Force $data | Out-Null

    # files copied from another PC / downloaded are marked "from the internet": clear that so Windows doesn't block them
    Get-ChildItem $root -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue

    # ---------- step 1: PawnIO driver (CPU / motherboard sensors) ----------
    $pawn = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -like 'PawnIO*' }
    if ($pawn) { Say 'PawnIO driver: already installed' }
    else {
        Say 'CPU and motherboard temperatures need the PawnIO driver (open source, Microsoft-signed).'
        $ans = Read-Host 'Install it now with winget? [Y/n]'
        if ($ans -notmatch '^[nN]') {
            if (Get-Command winget -ErrorAction SilentlyContinue) {
                winget install --id namazso.PawnIO -e --accept-package-agreements --accept-source-agreements
                if ($LASTEXITCODE -ne 0) { Say 'PawnIO did not install. GPU and drive temperatures still work; get PawnIO from https://pawnio.eu for CPU temps.' Yellow }
            } else { Say 'winget is not available. Get PawnIO from https://pawnio.eu (GPU and drive temperatures work without it).' Yellow }
        }
    }

    # ---------- step 2: sensor helper in Program Files (admin-only folder) ----------
    Get-Process DesktopHub -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$sensorDir*" } | Stop-Process -Force
    Start-Sleep -Milliseconds 500
    if (Test-Path $sensorDir) { Remove-Item $sensorDir -Recurse -Force }
    New-Item -ItemType Directory -Force $sensorDir | Out-Null
    # everything except the web UI (the helper has no window)
    Get-ChildItem (Split-Path $exe) | Where-Object { $_.Name -ne 'ui' } | Copy-Item -Destination $sensorDir -Recurse -Force
    Say "Sensor helper copied to $sensorDir"

    function TaskSettings($priority) {
        New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) `
            -MultipleInstances IgnoreNew -StartWhenAvailable -Priority $priority
    }
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $User

    # ---------- step 3: logon tasks ----------
    $s1 = TaskSettings 4                                                   # normal priority (tasks default to "below normal")
    # start-hub.cmd runs the hub without the graphics card (much less RAM and no video memory); hidden via conhost
    $launcher = Join-Path $root 'start-hub.cmd'
    $hubAction = if (Test-Path $launcher) {
        New-ScheduledTaskAction -Execute (Join-Path $env:windir 'System32\conhost.exe') -Argument "--headless cmd.exe /d /c `"$launcher`"" -WorkingDirectory $root
    } else { New-ScheduledTaskAction -Execute $exe -WorkingDirectory (Split-Path $exe) }
    Register-ScheduledTask -TaskName $hubTask -Force -Trigger $trigger -Settings $s1 `
        -Action $hubAction `
        -Principal (New-ScheduledTaskPrincipal -UserId $User -LogonType Interactive -RunLevel Limited) `
        -Description 'Starts DesktopHub the moment you sign in.' | Out-Null
    Say "Task added: $hubTask (starts at sign-in, no delay)"

    $s2 = TaskSettings 6
    Register-ScheduledTask -TaskName $sensorTask -Force -Trigger $trigger -Settings $s2 `
        -Action (New-ScheduledTaskAction -Execute (Join-Path $sensorDir 'DesktopHub.exe') -Argument "--sensors --data `"$data`"" -WorkingDirectory $sensorDir) `
        -Principal (New-ScheduledTaskPrincipal -UserId $User -LogonType Interactive -RunLevel Highest) `
        -Description 'Reads CPU / GPU / drive / board temperatures for DesktopHub.' | Out-Null
    Say "Task added: $sensorTask (admin rights, so it can read every sensor)"

    # let you (without admin) turn start-up on/off and restart the helper — but never edit the admin task
    $svc = New-Object -ComObject Schedule.Service; $svc.Connect(); $folder = $svc.GetFolder('\')
    foreach ($pair in @(@($hubTask, 'FA'), @($sensorTask, 'FRFX'))) {
        try {
            $t = $folder.GetTask($pair[0]); $sd = $t.GetSecurityDescriptor(4)
            if ($sd -notmatch [regex]::Escape(";;;$sid)")) { $t.SetSecurityDescriptor($sd + "(A;;$($pair[1]);;;$sid)", 0) }
        } catch { Say "Note: couldn't adjust permissions on '$($pair[0])' ($($_.Exception.Message))." Yellow }
    }

    # ---------- taskbar in the dock: the hub starts this hidden shortcut to read your pinned and tray apps ----------
    $tbDir = Join-Path $root 'taskbar'
    if (Test-Path (Join-Path $tbDir 'taskbar-sync.ps1')) {
        $lnk = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $tbDir 'Taskbar sync.lnk'))
        $lnk.TargetPath = Join-Path $env:windir 'System32\conhost.exe'
        $lnk.Arguments = '--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $tbDir 'taskbar-sync.ps1') + '"'
        $lnk.WorkingDirectory = $tbDir
        $lnk.WindowStyle = 7
        $lnk.Save()
        Say 'Taskbar shortcut made (your pinned apps, tray icons and Start button show in the dock)'
    }

    # the old start-up entry (if any) is no longer needed: DesktopHub removes it itself on next start

    # ---------- step 4: (re)start ----------
    Get-Process DesktopHub -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Seconds 1
    Start-ScheduledTask -TaskName $sensorTask
    Start-ScheduledTask -TaskName $hubTask                                 # runs as you, not as admin
    Say "`nAll set. DesktopHub is starting, and from now on it opens the moment you sign in." Green
    Say 'Click the CPU / GPU readout in the top bar to see every temperature and set warning limits.' Green
}
catch { Say "`nSetup failed: $($_.Exception.Message)" Red }
Read-Host "`nPress Enter to close" | Out-Null
