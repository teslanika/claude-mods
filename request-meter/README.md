# request-meter

Measures each request you send: how long it took, how many tool calls it made and how many characters those tools returned, and the tokens it used (input, cache read, cache write, output, subagents included).

- The status line shows the last request.
- `/meter` shows the totals for the session.
- Every request is also written as one JSONL line to `~/.claude/request-meter/<date>-<session>.jsonl`.

No settings. It makes no model requests of its own.
