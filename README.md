# claude-mods

Four Claude Code mods, packaged as a plugin marketplace named `sd-mods`.

| Mod | What it does |
|-----|--------------|
| [next-steps](next-steps/README.md) | After a turn, up to three buttons with the likely next steps; pressing one puts the step in the prompt box |
| [dog](dog/README.md) | A dog walks along the line above the prompt and says something funny every half minute |
| [session-helper](session-helper/README.md) | Prompt-cache meter above the prompt with Warm up, Auto, Compact, Recap and BTW |
| [request-meter](request-meter/README.md) | Time, tool calls and tokens per request in the status line; `/meter` for session totals |

## Install

Add the marketplace once, then install the mods you want:

```bash
claude plugin marketplace add https://gitlab.constr.dev/sd/claude-mods.git
claude plugin install next-steps@sd-mods --scope user
claude plugin install dog@sd-mods --scope user
claude plugin install session-helper@sd-mods --scope user
claude plugin install request-meter@sd-mods --scope user
```

If HTTPS asks for a password, use the SSH address instead: `git@gitlab.constr.dev:sd/claude-mods.git`.

Restart Claude Code (or start a new session) to load them.

## Update

```bash
claude plugin marketplace update sd-mods
claude plugin update next-steps@sd-mods
```

## Try one without installing

```bash
git clone https://gitlab.constr.dev/sd/claude-mods.git
claude --plugin-dir ./claude-mods/dog
```

## Remove

```bash
claude plugin uninstall dog@sd-mods
```

## Develop

Each mod has its own tests: `claude plugin test next-steps`. Check the manifests with `claude plugin validate .`.
