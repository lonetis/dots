package main

// moveWindowToDisplay sends the focused window to the workspace shown on the next or
// previous display, wrapping around, without following it. Pressing it again within
// OMNIWM_FOLLOW_SECONDS follows the window instead.
func moveWindowToDisplay(e *env, args []string) error {
	step, err := parseStep(args)
	if err != nil {
		return err
	}
	return e.sendOrFollow("display "+args[0], func(w window) (string, error) {
		displays, err := e.wm.displays()
		if err != nil {
			return "", err
		}
		target, err := cycleDisplay(w.Display.ID, step, displays)
		if err != nil {
			return "", err
		}
		return target.ActiveWorkspace.RawName, nil
	})
}
