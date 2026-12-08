package main

// summon shows the workspace with the key on the display under the pointer. A workspace
// already visible on another display swaps places with the one shown under the pointer,
// unless that one is pinned: then it stays, and the other display picks another workspace
// by itself. A pinned workspace never moves: summoning it switches to it on its display.
func summon(e *env, args []string) error {
	key, err := oneArg(args)
	if err != nil {
		return err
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
	if ws.IsVisible {
		displacedName := plan[target.ID]
		displaced, err := workspaceByRawName(displacedName, workspaces)
		if err != nil {
			return err
		}
		source, err := displayByID(ws.Display.ID, displays)
		if err != nil {
			return err
		}
		if err := e.moveWorkspaceTo(ws, target, displays); err != nil {
			return err
		}
		if e.isPinned(displaced) {
			delete(plan, source.ID)
		} else {
			if err := e.moveWorkspaceTo(displaced, source, displays); err != nil {
				return err
			}
			plan[source.ID] = displacedName
		}
	} else if err := e.moveWorkspaceTo(ws, target, displays); err != nil {
		return err
	}
	plan[target.ID] = ws.RawName
	return e.show(plan, target.ID)
}
