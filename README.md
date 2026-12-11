# pi-monitor

Background monitors for [Pi](https://github.com/earendil-works/pi), like Claude Code's Monitor tool. The agent registers a shell command that is polled on an interval. When the command prints to stdout **and** the session is idle, the output is injected as a message and wakes the agent.

## Install

```sh
pi install npm:@jkeskikangas/pi-monitor
# or from git
pi install git:github.com/jkeskikangas/pi-monitor
```

## Tools

| Tool | Args | Purpose |
|---|---|---|
| `monitor` | `name, command, intervalSeconds, maxFires?` | Start (or replace) a monitor |
| `monitor_stop` | `name` | Stop a monitor |
| `monitor_list` | – | List active monitors and fire counts |

## Behavior

- Runs `timeout -k 5 10 sh -c <command>` each interval; runs never overlap.
- Empty stdout = silent. Output is trimmed and capped at 2000 chars.
- Notifications are only sent while the session is idle (otherwise that tick is skipped).
- Auto-stops after `maxFires` notifications; all timers are cleared on session shutdown.
- Monitors are in-memory and do not survive restarts.

## License

MIT
