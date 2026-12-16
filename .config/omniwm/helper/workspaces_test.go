package main

import (
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"testing"
)

// testWindow is a window of app on the workspace with the number, with the macOS window
// id windowID and the window's own id "<app><windowID>".
func testWindow(app string, workspace, windowID int) window {
	w := window{ID: app + strconv.Itoa(windowID), WindowID: &windowID}
	w.App.BundleID = app
	w.Workspace = workspaceRef{RawName: strconv.Itoa(workspace), Number: workspace}
	return w
}

func ranked(w window, rank int) window {
	w.FocusRank = &rank
	return w
}

func focused(w window) window {
	w.IsFocused = true
	return ranked(w, 0)
}

func ids(windows []window) []string {
	var result []string
	for _, w := range windows {
		result = append(result, w.ID)
	}
	return result
}

func TestReachableLeavesOutHiddenScratchpadWindows(t *testing.T) {
	hiddenScratchpad := testWindow("a", 1, 1)
	hiddenScratchpad.IsScratchpad, hiddenScratchpad.HiddenReason = true, "scratchpad"
	// OmniWM reports a shown scratchpad window that is minimized or whose app is hidden
	// without a hidden reason, like one on screen; only its isVisible, which the helper
	// doesn't query, is false.
	minimizedScratchpad := testWindow("a", 1, 2)
	minimizedScratchpad.IsScratchpad = true
	onScreen := testWindow("a", 1, 3)
	onInactiveWorkspace := testWindow("a", 2, 4)
	onInactiveWorkspace.HiddenReason = "workspace-inactive"

	all := []window{hiddenScratchpad, minimizedScratchpad, onScreen, onInactiveWorkspace}
	if got, want := ids(reachable(all)), []string{"a2", "a3", "a4"}; !slices.Equal(got, want) {
		t.Errorf("reachable = %v, want %v", got, want)
	}
	if len(all) != 4 || all[0].ID != "a1" {
		t.Errorf("reachable changed its argument: %v", ids(all))
	}
}

func TestDefaultKeyReadsAppsJSON(t *testing.T) {
	path := filepath.Join(t.TempDir(), "apps.json")
	data := `[{ "name": "Ghostty", "workspace": "t", "key": "t", "bundleId": "com.mitchellh.ghostty" }]`
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
	apps, err := loadApps(path)
	if err != nil {
		t.Fatal(err)
	}
	if got := defaultKey(apps, "com.mitchellh.ghostty", "q"); got != "t" {
		t.Errorf("listed app: got %q, want t", got)
	}
	if got := defaultKey(apps, "com.apple.finder", "q"); got != "q" {
		t.Errorf("unlisted app: got %q, want the fallback q", got)
	}
}
