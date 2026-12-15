package main

// sendWindow sends the focused window to the workspace with the key, without following it.
// With "default" instead of a key, the window goes to its app's workspace, or to the
// fallback one if it is already there. Pressing the same key again within
// OMNIWM_FOLLOW_SECONDS follows the window instead.
func sendWindow(e *env, args []string) error {
	key, err := oneArg(args)
	if err != nil {
		return err
	}
	return e.sendOrFollow(key, func(w window) (string, error) {
		workspaces, err := e.wm.workspaces()
		if err != nil {
			return "", err
		}
		target, err := e.sendTarget(key, w, workspaces)
		return target.RawName, err
	})
}

func (e *env) sendTarget(key string, w window, workspaces []workspace) (workspace, error) {
	if key != "default" {
		return workspaceForKey(key, workspaces)
	}
	apps, err := loadApps(e.config.appsJSON)
	if err != nil {
		return workspace{}, err
	}
	target, err := workspaceForKey(defaultKey(apps, w.App.BundleID, e.config.fallbackKey), workspaces)
	if err != nil {
		return workspace{}, err
	}
	if target.RawName == w.Workspace.RawName {
		return workspaceForKey(e.config.fallbackKey, workspaces)
	}
	return target, nil
}

// sendOrFollow moves the focused window to the workspace that targetOf returns for it,
// without following it; OmniWM then focuses the next window on the source workspace.
// Pressing the same binding again within OMNIWM_FOLLOW_SECONDS follows the window that
// the press before sent instead. A binding is a send key or a display direction.
func (e *env) sendOrFollow(binding string, targetOf func(window) (string, error)) error {
	pressed := now()
	release, err := lock(e.statePath("send.lock"))
	if err != nil {
		return err
	}
	defer release()

	statePath := e.statePath("send.json")
	var previous sendState
	found, err := takeState(statePath, &previous)
	if err != nil {
		return err
	}
	if found && previous.Binding == binding && pressed-previous.Time < e.config.followSeconds {
		return e.wm.navigate(previous.Window)
	}

	w, err := e.wm.requireFocusedWindow()
	if err != nil {
		return err
	}
	target, err := targetOf(w)
	if err != nil {
		return err
	}
	// The command keeps focus on the source workspace even when the target is shown on
	// another display, as long as OmniWM's focus.followsWindowToMonitor is off.
	if err := e.wm.moveFocusedWindow(target); err != nil {
		return err
	}
	return writeState(statePath, sendState{Time: pressed, Window: w.ID, Binding: binding})
}
