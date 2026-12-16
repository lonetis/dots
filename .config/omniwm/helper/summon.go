package main

// summon shows the workspace with the key on the display under the pointer and focuses
// it. A workspace on another display moves here and leaves the one it replaces on this
// display, hidden. If it was visible there, the other display shows its last focused
// workspace, and pressing the same key again within OMNIWM_SWAP_SECONDS sends the replaced
// workspace to the other display instead, so the two swap places, unless the replaced one
// is pinned. A pinned workspace never moves: summoning it switches to it on its display.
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
	if ws.IsVisible {
		if err := e.planLastFocused(plan, ws.Display.ID, ws.RawName, workspaces); err != nil {
			return err
		}
	}
	if err := e.moveWorkspaceAndShow(ws, target, displays, plan, target.ID); err != nil {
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
	return writeState(statePath, summonState{Time: pressed, Key: key, Displaced: displaced.RawName, Source: ws.Display.ID, Target: target.ID})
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
	return e.moveWorkspaceAndShow(displaced, source, displays, visiblePlan(displays), s.Target)
}
