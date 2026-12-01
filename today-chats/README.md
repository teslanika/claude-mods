# today-chats

A **Chats** pane beside the conversation that lists your Claude Code chats and switches between them on a click. Works in the terminal and in the VS Code extension. macOS only.

Open it with `/today-chats`. In a terminal 144 columns or wider it also opens on its own at session start.

## What it shows

Two tabs:

- **Today**: every chat that is running now or was active today, grouped by project (`KT · knowledge-twin-pm`). The project you visited last comes first.
- **Earlier**: chats from the last 30 days that are closed and were not touched today, grouped by day.

Each row is one chat: a status icon, the chat's title (the same title VS Code shows on its tab) and the time you last visited it. A legend under the list explains only the icons on screen.

| Icon | Meaning |
|---|---|
| 📍 | you are here |
| ✋ | waiting for you (a permission prompt or a question dialog) |
| ❓ | finished its turn by asking you something |
| 💬 | an answer you have not read yet |
| ⏳ | working |
| ✓ | read |
| 💤 | closed |
| 🔴 3 h | holds something for you, and you have not been back for 3 hours |

## Memory and which chats to close

Every open chat is a running process that holds 300-500 MB. The line under the tabs says how many chats are open, how much memory they hold, and how many you can close:

`Open: 9 chats · 3.4 GB of memory · 🧹 can close 3: frees ~1.2 GB`

A row marked `🧹 400 MB` is safe to close: it is not waiting for you, did not end on a question, and has been quiet for 2 hours. Close it the usual way (close the VS Code tab, or `/exit` in a terminal). The chat stays in the list as 💤 and can be reopened from it.

## Clicking a title

- A chat open in VS Code: VS Code brings its tab forward.
- A closed chat clicked in VS Code: it reopens in a new VS Code tab.
- A closed chat clicked in a terminal: it reopens in a new [Ghostty](https://ghostty.org) window. Without Ghostty, the pane copies `claude --resume <id>` for you to paste.
- A chat running in another terminal window: a toast tells you so (a terminal cannot be switched to from outside).

## Settings

`language`: `en` (default) or `ru`. Set it from the plugin settings menu, or in `~/.claude/settings.json`:

```json
"pluginConfigs": {
  "today-chats@sd-mods": { "options": { "language": "ru" } }
}
```

## How long chats are kept

Claude Code deletes transcripts older than `cleanupPeriodDays` (30 days by default). The Earlier tab can only show what is left.

## Where the data comes from

Everything is read locally; nothing leaves your machine.

- Running chats: `~/.claude/sessions/<pid>.json`, checked against `ps`.
- Titles and states: the tail of each transcript in `~/.claude/projects/`.
- Memory: resident memory of each chat's process (`ps -o rss`).
- Your visits: kept in `~/.claude/today-chats/seen.json`.
