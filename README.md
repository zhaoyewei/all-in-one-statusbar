# All-In-One StatusBar

An all-in-one VS Code status bar extension combining local/remote hardware monitoring, listening ports & disk usage, HTTP/TCP server health checks, coding time & code stats, Git uncommitted guard, status bar pet, off-work & payday countdown, water reminder, and a one-click Boss Key.

## Features

- **Local & Remote-SSH Hardware Monitor**: Real-time CPU and RAM usage in the status bar with automatic local/remote detection, load average (Linux/macOS) and root disk usage on hover, and click-to-list listening TCP/UDP ports.
- **Server Health Monitor**: Periodic `http(s)://` (`HEAD`) and `tcp://host:port` health checks with response latency tooltip and click-to-recheck.
- **Git Guard**: Highlights uncommitted workspace changes when dirty duration or file count exceeds your configured threshold; click to open Source Control.
- **Coding Time & Code Stats**: Tracks daily active coding time, added/deleted lines, characters typed, and typing speed (edits/min).
- **Status Bar Pet**: Reactive mood indicator (`Coding`, `On Fire`, `Idle`, `Overheat`, `Alert!`) driven by typing activity, CPU load, and server status.
- **Off-Work & Payday Countdown**: Displays remaining time until off-work, daily progress bar on hover, and days left until your monthly payday.
- **Water Reminder**: Periodic break reminder in the status bar and notification popup; click to confirm and reset the timer.
- **Boss Key**: Instantly hide fun items (pet, code stats, countdown, water reminder) with `Ctrl+Alt+B` (`Cmd+Alt+B` on macOS) or the status bar eye icon.
- **Multi-Language Support**: Supports `auto` (follows VS Code language), English (`en`), Simplified Chinese (`zh-cn`), Traditional Chinese (`zh-tw`), Japanese (`ja`), and Korean (`ko`).

## Commands & Keybindings

| Command | Title | Default Shortcut |
| --- | --- | --- |
| `allInOneStatusbar.toggleBossMode` | All-In-One StatusBar: Toggle Boss Key | `Ctrl+Alt+B` / `Cmd+Alt+B` |
| `allInOneStatusbar.drinkWater` | All-In-One StatusBar: Reset Water Timer | — |
| `allInOneStatusbar.checkServers` | All-In-One StatusBar: Check Servers Now | — |
| `allInOneStatusbar.showPorts` | All-In-One StatusBar: Show Listening Ports | — |

## Extension Settings

| Setting | Default | Description |
| --- | --- | --- |
| `allInOneStatusbar.language` | `"auto"` | Display language (`auto`, `en`, `zh-cn`, `zh-tw`, `ja`, `ko`) |
| `allInOneStatusbar.enablePet` | `true` | Enable status bar pet / mood indicator |
| `allInOneStatusbar.enableCodingTime` | `true` | Enable daily coding time tracker |
| `allInOneStatusbar.enableCodeStats` | `true` | Enable daily added/deleted lines & typing speed |
| `allInOneStatusbar.enableGitGuard` | `true` | Enable uncommitted Git changes reminder |
| `allInOneStatusbar.gitWarnMinutes` | `60` | Git Guard: warn after N minutes of uncommitted changes |
| `allInOneStatusbar.gitWarnFiles` | `10` | Git Guard: warn when uncommitted files reach N |
| `allInOneStatusbar.enableSysMonitor` | `true` | Enable CPU/RAM monitor (local or Remote-SSH auto-detect) |
| `allInOneStatusbar.sysRefreshSec` | `3` | Hardware monitor refresh interval (seconds) |
| `allInOneStatusbar.enableDiskAndPorts` | `true` | Show disk usage on hover & listening ports on click |
| `allInOneStatusbar.enableServerCheck` | `true` | Enable HTTP/TCP server health monitor |
| `allInOneStatusbar.serverCheckSec` | `60` | Server health check interval (seconds) |
| `allInOneStatusbar.servers` | GitHub & Local SSH | List of `{ name, url }` servers to monitor (`https://...` or `tcp://host:port`) |
| `allInOneStatusbar.enableCountdown` | `true` | Enable off-work & payday countdown |
| `allInOneStatusbar.workStartTime` | `"09:00"` | Work start time (`HH:MM`) |
| `allInOneStatusbar.workEndTime` | `"18:30"` | Work end time (`HH:MM`) |
| `allInOneStatusbar.payday` | `15` | Monthly payday (`1`-`31`) |
| `allInOneStatusbar.enableWaterReminder` | `true` | Enable drink water reminder |
| `allInOneStatusbar.waterIntervalMin` | `45` | Water reminder interval (minutes) |
| `allInOneStatusbar.enableBossKey` | `true` | Show Boss Key button in status bar |

## License

[MIT](LICENSE)
