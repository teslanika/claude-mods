# session-helper

A band above the prompt with one meter: how long the main conversation's prompt cache has left to live. While the cache is warm, replies are faster and cheaper. Beside the meter:

- Auto: keeps the cache warm for a chosen number of hours.
- Recap: briefly summarizes what the work was about, where it stopped and what comes next (a one-off request to the Haiku model; the main thread and its cache stay untouched).
- BTW: appears next to the recap. Puts "BTW, " in the prompt box; you type the correction and send it as usual. The agent gets it together with the recap that was on screen, and first says what it changes in the plan.

A few minutes before the cache cools, a second row appears:

- Warm up: sends a short service request so the cache lives on.
- Compact: compacts the context.
- Hide.

No commands.

## Settings

`ttlMinutes` (cache lifetime, minutes). The default is 5, the standard value. If your account has a one-hour cache, set 60. If unsure, leave 5.

Warm-up, Auto and Recap make real model requests and use up your limit.

## Credits

Based on session-pulse by Nikita Efimov. session-helper adds the BTW button and drops the 5-hour and weekly rate-limit meters.
