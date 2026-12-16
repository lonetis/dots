package main

import (
	"fmt"
	"slices"
	"strings"
)

// pull moves a window of the apps with the given bundle IDs to the workspace shown on the
// display under the pointer and focuses it; pullStep picks the window. Pulling the same
// apps again within OMNIWM_PULL_RESTORE_SECONDS first sends the window the press before
// pulled back to where it came from, so repeated presses step through the apps' windows;
// pulling other apps leaves it where it is.
func pull(e *env, bundleIDs []string) error {
	if len(bundleIDs) == 0 {
		return errUsage
	}
	pressed := now()
	release, err := lock(e.statePath("pull.lock"))
	if err != nil {
		return err
	}
	defer release()

	statePath := e.statePath("pull.json")
	var previous pullState
	found, err := takeState(statePath, &previous)
	if err != nil {
		return err
	}
	apps := slices.Sorted(slices.Values(bundleIDs))
	var lastPull *pullState
	if found && slices.Equal(previous.Apps, apps) {
		lastPull = &previous
	}
	repeated := lastPull != nil && pressed-lastPull.Time < e.config.pullRestoreSeconds

	displays, err := e.wm.displays()
	if err != nil {
		return err
	}
	target, err := displayUnderPointer(displays)
	if err != nil {
		return err
	}
	all, err := e.wm.windows(nil)
	if err != nil {
		return err
	}
	windows := reachable(windowsOf(all, bundleIDs))
	if len(windows) == 0 {
		return fmt.Errorf("no windows for %s", strings.Join(bundleIDs, " "))
	}
	slices.SortStableFunc(windows, compareWindowIDs)
	step := pullStep(windows, lastPull, repeated, target.ActiveWorkspace.RawName)

	if step.sendBack {
		if err := e.wm.moveWindow(lastPull.Window, lastPull.Origin); err != nil {
			if step.window == nil {
				return err
			}
			// The window may have been closed in the meantime.
			warn("cannot send back the last pulled window: %v", err)
		}
	}
	if step.window == nil {
		return nil
	}
	w := *step.window
	if err := e.wm.moveWindow(w.ID, target.ActiveWorkspace.RawName); err != nil {
		return err
	}
	if err := e.wm.navigate(w.ID); err != nil {
		return err
	}
	return writeState(statePath, pullState{Time: pressed, Apps: apps, Window: w.ID, Origin: step.origin, Target: target.ActiveWorkspace.RawName})
}

// pullMove is what one press of pull does.
type pullMove struct {
	sendBack bool    // send the window the last pull moved back to its origin first
	window   *window // the window to pull; nil when the press only sends one back
	origin   string  // the workspace window comes from, where the next press sends it back
}

// pullStep picks what a press does with the apps' windows, sorted by window id, when it
// pulls to the workspace target. lastPull is the last pull of the same apps, nil if there
// is none, and repeated tells whether it was within OMNIWM_PULL_RESTORE_SECONDS. A
// repeated press sends the window the last one pulled back and pulls the window before
// it, wrapping around; when that is the only window, it only sends it back, so the key
// toggles it. It steps from the window the last press pulled rather than from the focused
// one, because OmniWM reports the new focus only once macOS confirms it, which a quick
// press can beat. Any other press pulls the window before the focused one, or with none
// of them focused the one focused last.
func pullStep(windows []window, lastPull *pullState, repeated bool, target string) pullMove {
	if repeated {
		if i := slices.IndexFunc(windows, func(w window) bool { return w.ID == lastPull.Window }); i >= 0 {
			if len(windows) == 1 {
				return pullMove{sendBack: true}
			}
			w := windows[(i-1+len(windows))%len(windows)]
			return pullMove{sendBack: true, window: &w, origin: w.Workspace.RawName}
		}
	}
	w := previousOrLast(windows, focusedLast)
	origin := w.Workspace.RawName
	// A press that pulls the last pulled window to the workspace that pull put it on, while
	// it is still there, doesn't move it, so a repeated press would send it back to where it
	// already is; it keeps the workspace that pull took it from instead. A press that moves
	// it starts from where it is now, however old the last pull is.
	if lastPull != nil && w.ID == lastPull.Window && origin == lastPull.Target && target == lastPull.Target {
		origin = lastPull.Origin
	}
	return pullMove{sendBack: repeated, window: &w, origin: origin}
}
