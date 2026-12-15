package main

// summon shows the workspace with the key on the display under the pointer. A workspace
// visible on another display moves here and leaves the one it replaces on this display,
// and the other display shows its last focused workspace. Pressing the same key again
// within OMNIWM_SWAP_SECONDS sends the replaced workspace to the other display instead, so
// the two swap places, unless it is pinned. A pinned workspace never moves: summoning it
// switches to it on its display.
func summon(e *env, args []string) error {
	key, err := oneArg(args)
	if err != nil {
		return err
	}
	pressed := now()
	release, err := lock(e.statePath("summon.lock"))
	if err != nil {
		return err
	}
	defer release()

	statePath := e.statePath("summon.json")
	var previous summonState
	found, err := takeState(statePath, &previous)
	if err != nil {
		return err
	}
	if found && previous.Key == key && pressed-previous.Time < e.config.swapSeconds {
		return e.swapBack(previous)
	}

	displays, err := e.wm.displays()
	if err != nil {
		return err
	}
	workspaces, err := e.wm.workspaces()
	if err != nil {
		return err
	}
	ws, err := workspaceForKey(key, workspaces)
	if err != nil {
		return err
	}
	target, err := displayUnderPointer(displays)
	if err != nil {
		return err
	}
	if ws.Display.ID == target.ID || e.isPinned(ws) {
		return e.wm.switchWorkspace(ws.RawName)
	}

	plan := visiblePlan(displays)
	displacedName := plan[target.ID]
	source, err := displayByID(ws.Display.ID, displays)
	if err != nil {
		return err
	}
	if ws.IsVisible {
		windows, err := e.wm.windows(nil)
		if err != nil {
			return err
		}
		if name, ok := lastFocusedWorkspace(source.ID, ws.RawName, workspaces, windows); ok {
			plan[source.ID] = name
		} else {
			// None of its workspaces has a window, so any of them will do, and the source
			// display picks one by itself.
			delete(plan, source.ID)
		}
	}
	if err := e.moveWorkspaceTo(ws, target, displays); err != nil {
		return err
	}
	plan[target.ID] = ws.RawName
	if err := e.show(plan, target.ID); err != nil {
		return err
	}
	if !ws.IsVisible {
		return nil
	}
	displaced, err := workspaceByRawName(displacedName, workspaces)
	if err != nil {
		return err
	}
	if e.isPinned(displaced) {
		return nil
	}
	return writeState(statePath, summonState{Time: pressed, Key: key, Displaced: displaced.RawName, Source: source.ID, Target: target.ID})
}

// swapBack sends the workspace that the last summon replaced to the display the summoned
// workspace came from, and keeps focus on the summoned one.
func (e *env) swapBack(s summonState) error {
	displays, err := e.wm.displays()
	if err != nil {
		return err
	}
	workspaces, err := e.wm.workspaces()
	if err != nil {
		return err
	}
	displaced, err := workspaceByRawName(s.Displaced, workspaces)
	if err != nil {
		return err
	}
	source, err := displayByID(s.Source, displays)
	if err != nil {
		return err
	}
	plan := visiblePlan(displays)
	if err := e.moveWorkspaceTo(displaced, source, displays); err != nil {
		return err
	}
	plan[source.ID] = displaced.RawName
	return e.show(plan, s.Target)
}
