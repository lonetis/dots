# dots

Personal dotfiles, managed with [yadm](https://yadm.io).

## Bootstrap

The bootstrap is for Apple Silicon Macs. On a fresh machine, sign in to the App Store, place your git-crypt key at `$HOME/.git-crypt`, then run:

```sh
bash -c "$(curl -fsSL https://raw.githubusercontent.com/lonetis/dots/main/.init.sh)"
```

If you don't have the key yet, export it from a machine where the repo is already unlocked:

```sh
yadm git-crypt export-key ~/.git-crypt
```

On the first run, the step that installs the custom Tinycast extensions fails: it fetches private repos through 1Password's SSH agent, and 1Password is installed by the same run. Sign in to 1Password and turn on Settings → Developer → SSH agent. Then open a new terminal window, which puts Homebrew and `dots` on PATH, and run `gh auth login` and `dots init`. `dots init` runs the whole bootstrap again, also after fixing any other failed step.
