package main

import (
	"cmp"
	"slices"
)

// cycle focuses a window of the apps with the given bundle IDs (see cycleStep), or
// launches the first app when none of them has a window.
func cycle(e *env, bundleIDs []string) error {
	if len(bundleIDs) == 0 {
		return errUsage
	}
	all, err := e.wm.windows(nil)
	if err != nil {
		return err
	}
	target, app := cycleStep(all, bundleIDs)
	if app != "" {
		return launch(app)
	}
	return e.wm.navigate(target.ID)
}

// cycleStep returns the window cycle focuses, or the bundle ID of the app it launches.
// The apps' windows form one round: each app's windows by workspace number, then window
// id, and the apps in apps.json order. While one of them has focus, it steps back to the
// window before it, through the focused app's windows and from its first window on to the
// last window of the next app, wrapping around after the last app. Otherwise it returns to
// the one focused last. Apps without windows are left out, so it never launches one while
// another has a window.
func cycleStep(all []window, bundleIDs []string) (window, string) {
	// The apps in reverse, so that stepping back through the windows moves on to the next app.
	var windows []window
	for _, bundleID := range slices.Backward(bundleIDs) {
		own := reachable(windowsOf(all, []string{bundleID}))
		slices.SortStableFunc(own, func(a, b window) int {
			return cmp.Or(cmp.Compare(a.Workspace.Number, b.Workspace.Number), compareWindowIDs(a, b))
		})
		windows = append(windows, own...)
	}

	if len(windows) == 0 {
		return window{}, bundleIDs[0]
	}
	return previousOrLast(windows, focusedLast), ""
}

// focusedLast returns the window OmniWM saw focused most recently, or the last one when it
// saw none of them focused.
func focusedLast(windows []window) window {
	var best *window
	for i, w := range windows {
		if w.FocusRank != nil && (best == nil || *w.FocusRank < *best.FocusRank) {
			best = &windows[i]
		}
	}
	if best == nil {
		return last(windows)
	}
	return *best
}
