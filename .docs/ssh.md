# SSH

SSH client configuration. Keys live in 1Password and are served by its SSH agent; no private key is on disk.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.ssh/config` | 🔒 | manual | Hosts and their options |
| `.ssh/known_hosts`, other keys | no | ssh | Host keys and local keys |
| `~/Library/LaunchAgents/com.1password.SSH_AUTH_SOCK.plist` | no | manual | Links `SSH_AUTH_SOCK` of GUI apps to the 1Password agent socket |

## How it works

- `.ssh/config` sets `IdentityAgent` to the 1Password socket for every host, so ssh itself never depends on `SSH_AUTH_SOCK`. The variable (from `.zprofile`, for shells) and the LaunchAgent (for apps started by launchd) serve other agent clients, such as `ssh-add` and tools that don't read `~/.ssh/config`.
- `.ssh/config` is encrypted because it names private hosts. Never copy anything out of it into a public file.
- Agent forwarding (`ForwardAgent`) lets anyone with root on the remote host use the agent's keys while the connection is open.

## Changing it

- Edit `.ssh/config` and stage it like any tracked file; git-crypt encrypts it on commit.

## Per-machine setup

- 1Password → Settings → Developer → SSH agent on.
- The LaunchAgent above, from 1Password's SSH agent setup guide.
