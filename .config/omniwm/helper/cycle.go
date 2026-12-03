package main

import (
	"cmp"
	"slices"
)

// cycle steps through the windows of the apps with the given bundle IDs, in apps.json order,
// as one round: within an app it steps to the previous window by workspace, then window id,
// like pull, and after the app's first window it goes on to the next app's last window,
// wrapping around after the last app. Apps without windows are left out, so it never
// launches one while another has a window. When none of their windows has focus, it
// returns to the one focused last, or launches the first app when none of them has a window.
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
func cycleStep(all []window, bundleIDs []string) (window, string) {
	// The apps in reverse, so that stepping back through the windows moves on to the next app.
	var windows []window
	for _, bundleID := range slices.Backward(bundleIDs) {
		own := windowsOf(all, []string{bundleID})
		slices.SortStableFunc(own, func(a, b window) int {
			return cmp.Or(cmp.Compare(a.Workspace.Number, b.Workspace.Number), compareWindowIDs(a, b))
		})
		windows = append(windows, own...)
	}

	if len(windows) == 0 {
		return window{}, bundleIDs[0]
	}
	if f := slices.IndexFunc(windows, func(w window) bool { return w.IsFocused }); f >= 0 {
		return windows[(f-1+len(windows))%len(windows)], ""
	}
	return focusedLast(windows), ""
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
