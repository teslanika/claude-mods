# claude-mods

Five Claude Code mods, packaged as a plugin marketplace named `sd-mods`.

Live demos of every mod: https://teslanika.github.io/claude-mods/

| Mod | What it does |
|-----|--------------|
| [next-steps](next-steps/README.md) | After a turn, up to three buttons with the likely next steps; pressing one puts the step in the prompt box |
| [dog](dog/README.md) | A dog walks along the line above the prompt and says something funny every half minute |
| [session-helper](session-helper/README.md) | Prompt-cache meter above the prompt with Warm up, Auto, Compact, Recap and BTW |
| [request-meter](request-meter/README.md) | Time, tool calls and tokens per request in the status line; `/meter` for session totals |
| [today-chats](today-chats/README.md) | A pane listing your chats by project with status icons and memory use; click a title to switch to that chat (macOS) |

## Install

Add the marketplace once, then install the mods you want:

```bash
claude plugin marketplace add https://github.com/teslanika/claude-mods.git
claude plugin install next-steps@sd-mods --scope user
claude plugin install dog@sd-mods --scope user
claude plugin install session-helper@sd-mods --scope user
claude plugin install request-meter@sd-mods --scope user
claude plugin install today-chats@sd-mods --scope user
```

Restart Claude Code (or start a new session) to load them.

## Update

```bash
claude plugin marketplace update sd-mods
claude plugin update next-steps@sd-mods
```

## Try one without installing

```bash
git clone https://github.com/teslanika/claude-mods.git
claude --plugin-dir ./claude-mods/dog
```

## Remove

```bash
claude plugin uninstall dog@sd-mods
```

## Develop

Each mod has its own tests: `claude plugin test next-steps`. Check the manifests with `claude plugin validate .`.

## Credits

next-steps and session-helper are based on next-steps and session-pulse by Nikita Efimov. The demo page is in [docs/index.html](docs/index.html).
