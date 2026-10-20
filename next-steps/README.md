# next-steps

After the agent's turn, shows up to three buttons with the likely next steps ("Run the tests", "Show the result"). Pressing one puts the step in the prompt box, where you can edit it and send it.

The steps come from the fast Haiku model, a small separate request over the dialogue text after each turn. They are written in the language you write in, so a conversation in Russian gets Russian buttons.

No commands.

## Settings

- `enabled`: show suggestions or not. Default on.
- `minToolUses`: suggestions appear only if the turn made at least this many tool calls. Default 1.
- `maxSteps`: how many buttons to show, 1 to 3. Default 3.

Each suggestion is a real model request and uses up your limit.

## Credits

Based on next-steps by Nikita Efimov. This version suggests steps in the conversation's language, adds the `maxSteps` setting, has an English interface and comes with tests.
