# message-timestamps

A Claude Code mod that shows when each message was sent: a small dim line such as `2026/12/08(火) 14:32` above every message of yours and above the start of every reply, so a long conversation reads as a dated history.

The times come from the session's own transcript file, so messages from earlier days are dated too. A message no record dates is left as it is.

The `Time zone` option takes an IANA zone name (default `Asia/Tokyo`). Leave it empty to use the zone of the machine the session runs on.

## Install

At the prompt of a terminal session:

```
/plugin install message-timestamps --marketplace grcitooo-eng/cyberpunk-look
```

From a shell:

```
claude plugin install message-timestamps --marketplace grcitooo-eng/cyberpunk-look
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `grcitooo-eng/cyberpunk-look`, then Add plugin.
