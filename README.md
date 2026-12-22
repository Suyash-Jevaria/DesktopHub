<p align="center"><img src="https://raw.githubusercontent.com/Suyash-Jevaria/DesktopHub/main/docs/img/banner.svg" alt="DesktopHub: your whole desktop on one live screen" width="100%"></p>

<p align="center">
  🔵 <b>Calendar</b> &nbsp;·&nbsp; 🟠 <b>Dock &amp; taskbar</b> &nbsp;·&nbsp; 🟢 <b>Weather &amp; Berkeley dining</b> &nbsp;·&nbsp; 🩷 <b>Temperatures</b>
</p>

# DesktopHub

A live desktop for Windows. It sits behind your windows in place of the wallpaper and shows your week, weather, today's UC Berkeley dining hall menus, your apps and sites, notes and PC temperatures, on a space background.
**Everything runs on your PC. The only accounts it uses are your own Google Calendar and your own Google Cloud app.**

<img src="https://raw.githubusercontent.com/Suyash-Jevaria/DesktopHub/main/docs/img/hub.png" alt="DesktopHub (sample data)" width="100%">

<sub>Screenshot with made-up sample events.</sub>

## ▌What's new

**v1.3**
- **Second monitor support**: a vertical monitor gets its own tall layout, and you choose what each monitor shows (panels and dock) in the settings drawer.
- **Monitors stay in step**: a change made on one monitor shows on the other, and they no longer overwrite each other's settings.
- **Clearer temperatures**: the drive's built-in limits are no longer listed as readings, AMD's Tctl value is explained, and the sensors of the Gigabyte AX370-Gaming K5 have names.

**v1.2**
- **Windows desktop button**: click the monitor icon next to Start and the hub steps aside for your normal Windows desktop. A small **← Hub** button stays on screen; click it to come back.
- **Starts reliably at sign-in**: a small launcher, `DesktopHubStart.exe`, replaces the script that could fail in the first seconds after Windows starts.

**v1.1**
- **Low memory**: about half the RAM and no video memory. The space backgrounds come pre-rendered.

## ▌What it does

| | |
|---|---|
| 🔵 **Calendar** | Google Calendar: **Next up** with a countdown, and a week view. **+ Event** adds one. |
| 🟠 **Dock** | Your Windows taskbar at the bottom of the hub: a **Start** button, your pinned apps (with a dot when running), Chrome profiles and your tray icons. Right-click a tray icon for its normal menu. |
| 🟠 **Windows desktop** | The monitor icon in the dock hides the hub and shows your normal desktop. **← Hub** (bottom right, drag it anywhere) minimizes your windows and brings the hub back. The hub keeps running, so reminders still work. |
| 🟠 **Monitors** | One hub window per monitor. Click the half-circle button (top right), pick a monitor and switch its panels and dock on or off. The pencil moves and resizes panels; each monitor remembers its own arrangement. |
| 🟢 **Weather** | Now, the next 12 hours and 5 days ([Open-Meteo](https://open-meteo.com), no key needed). |
| 🟢 **Berkeley dining** | Today's menus from the UC Berkeley dining halls (Crossroads, Café 3, Foothill, Clark Kerr and more): open / closed, meal tabs, Vegetarian and Vegan filters. |
| **Chrome** | Sites per Chrome profile, opened in the right profile. |
| **Apps** | Every app on your PC; drag to arrange. |
| **Notes** | Quick notes and reminders with a Windows alert. |
| 🩷 **Temperatures** | CPU, each GPU, RAM, drives, board and fans. A warning when something stays too hot. |
| **Search** | **Ctrl+Space** finds apps, sites, folders and events. **Ctrl+E** opens Files, **Ctrl+G** Gemini. |
| **Looks** | Themes (Deep Field, Orbital Glass, Engine Fire …), a 3D Earth, and saved layouts (Main, School, Gaming). |

### More than one monitor

Pick a monitor in the settings drawer, then click what it should show:

<img src="https://raw.githubusercontent.com/Suyash-Jevaria/DesktopHub/main/docs/img/monitors.png" alt="Choosing what each monitor shows" width="360">

A vertical monitor gets its own tall layout:

<img src="https://raw.githubusercontent.com/Suyash-Jevaria/DesktopHub/main/docs/img/vertical.png" alt="DesktopHub on a vertical monitor (sample data)" width="420">

It starts with Next up, Weather, This week and Notes. Monitors of the same size share one set of choices.

## ▌Needs

- Windows 10/11 (64-bit).
- Microsoft Edge WebView2 Runtime (already on Windows 11).
- For CPU and motherboard temperatures: the PawnIO driver. The installer offers it.

## ▌Install

1. Download **DesktopHub-v1.3.zip** from the [Releases page](https://github.com/Suyash-Jevaria/DesktopHub/releases).
2. Right-click it → **Extract All…** → pick a folder you'll keep, e.g. `Documents`. You get `DesktopHub\` with `dist`, `taskbar` and `Install.cmd`.
3. Double-click **Install.cmd** and click **Yes** on the admin prompt. It:
   - starts DesktopHub when you sign in,
   - sets up temperature monitoring (and offers PawnIO),
   - makes the taskbar shortcut for the dock,
   - starts the hub.
4. Optional: connect Google Calendar (below).

**Updating:** extract the new zip over your old folder and run **Install.cmd** again. Your `data` folder (apps, notes, sign-in) is kept.

`Install.cmd -Uninstall` removes the start-up and sensor tasks.

## ▌Low memory

The installer starts the hub through `DesktopHubStart.exe`, which runs it without the graphics card: about **85–105 MB of RAM and no video memory** (about 195 MB of RAM and 150 MB of video memory before).

- The space backgrounds come pre-rendered for 3440×1440 and vertical 1080×1920 screens (`ui/assets/sky/`, sizes in `sizes.json`). On other sizes the sky is drawn once on the CPU at start, which takes longer.
- The Earth themes still work. They show as a still picture and take a few seconds to switch.
- To use the graphics card again, start `dist\DesktopHub.exe` directly.

## ▌Connect Google Calendar

Google needs every app that reads a calendar to have its own OAuth client. You make one in your own Google account (free, about 5 minutes); see [docs/SETUP-GOOGLE.md](docs/SETUP-GOOGLE.md).
Then right-click the DesktopHub tray icon → **Connect Google Calendar…**.

> If your Google app stays in **Testing**, Google signs you out every 7 days. Press **Publish app** on the OAuth consent screen to stop that.

## ▌Privacy

- The hub reads your events and adds the ones you type in **+ Event**. The Google sign-in is stored encrypted for your Windows account; **Disconnect** removes it and revokes access.
- Your apps, sites, layout, notes and settings stay in the `data` folder next to the app.
- Network calls: Google Calendar (yours), Open-Meteo (weather), UC Berkeley's dining site (menus), and the sites you open.

## ▌Files

| | |
|---|---|
| `ui/` | The hub page (HTML, CSS, JavaScript). In the zip it's `dist\ui\`. |
| `taskbar/taskbar-sync.ps1` | Reads your taskbar pins and tray icons for the dock, and handles Start, tray clicks and the Windows desktop button. |
| `Install.cmd`, `install.ps1` | The installer. |
| `launcher/DesktopHubStart.cs` | Source of `DesktopHubStart.exe` (in the zip), which starts the hub in low-memory mode. The build command is at the top of the file. |
| `start-hub.cmd` | Runs the launcher; kept for older installs. |
| `docs/` | Google setup and images. |

The C# source of the Windows app (`DesktopHub.exe`) will be added later. The release zip has the ready-to-run app.

## ▌License

[GPL-3.0](LICENSE). You can use, change and share this project. If you share a changed version, it must also be GPL-3.0, with its source code available.

## ▌Credits

Uses [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/), [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) (MPL-2.0) with [PawnIO](https://pawnio.eu), [HidSharp](https://github.com/IntergatedCircuits/HidSharp) and [Open-Meteo](https://open-meteo.com). Earth images: [NASA Visible Earth](https://visibleearth.nasa.gov) (Blue Marble, Black Marble). Menus from [Cal Dining](https://dining.berkeley.edu).
