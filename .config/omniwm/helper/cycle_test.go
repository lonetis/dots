package main

import "testing"

func TestCycleStep(t *testing.T) {
	apps := []string{"a", "b"}
	// Each app's windows by workspace, then window id: a5 (11), a9 (11), a2 (12); b7 (3).
	a5, a9, a2 := testWindow("a", 11, 5), testWindow("a", 11, 9), testWindow("a", 12, 2)
	b7 := testWindow("b", 3, 7)
	other := testWindow("c", 11, 1)

	tests := []struct {
		name    string
		windows []window
		want    string
	}{
		{"steps back within the focused app", []window{a5, focused(a9), a2, b7}, "a5"},
		{"orders by workspace before window id", []window{a5, a9, focused(a2), b7}, "a9"},
		{"goes on from the app's first window to the next app's last", []window{focused(a5), a9, a2, b7}, "b7"},
		{"wraps around from the last app to the first", []window{a5, a9, a2, focused(b7)}, "a2"},
		{"returns to the window focused last", []window{ranked(a5, 3), a9, a2, ranked(b7, 1), focused(other)}, "b7"},
		{"starts at the first app's last window when none was focused", []window{a5, a9, a2, b7}, "a2"},
		{"stays on a single window", []window{focused(b7)}, "b7"},
	}
	for _, test := range tests {
		got, launched := cycleStep(test.windows, apps)
		if launched != "" || got.ID != test.want {
			t.Errorf("%s: got %q (launch %q), want %q", test.name, got.ID, launched, test.want)
		}
	}
}

func TestCycleStepLaunchesWithoutWindows(t *testing.T) {
	hidden := testWindow("b", 3, 7)
	hidden.IsScratchpad, hidden.HiddenReason = true, "scratchpad"
	if _, launched := cycleStep([]window{testWindow("c", 1, 1), hidden}, []string{"a", "b"}); launched != "a" {
		t.Errorf("launched %q, want the first app a", launched)
	}
}
