package main

import "testing"

func TestPullStep(t *testing.T) {
	// Sorted by window id, as pull passes them; a1 is on workspace 11, a2 on 12, a3 on 13.
	a1, a2, a3 := testWindow("a", 11, 1), testWindow("a", 12, 2), testWindow("a", 13, 3)
	pulled := func(w window, origin string) *pullState {
		return &pullState{Window: w.ID, Origin: origin, Target: w.Workspace.RawName}
	}
	tests := []struct {
		name     string
		windows  []window
		lastPull *pullState
		repeated bool
		target   string
		want     pullMove
	}{
		{"pulls the window focused last", []window{a1, ranked(a2, 4), ranked(a3, 2)}, nil, false, "1",
			pullMove{window: &a3, origin: "13"}},
		{"pulls the newest window when none was focused", []window{a1, a2, a3}, nil, false, "1",
			pullMove{window: &a3, origin: "13"}},
		{"pulls the window before the focused one", []window{a1, focused(a2), a3}, nil, false, "1",
			pullMove{window: &a1, origin: "11"}},
		{"wraps around before the first window", []window{focused(a1), a2, a3}, nil, false, "1",
			pullMove{window: &a3, origin: "13"}},
		{"a repeated press sends back and steps from the window pulled last, not from focus",
			[]window{a1, a2, focused(a3)}, pulled(a2, "20"), true, "1",
			pullMove{sendBack: true, window: &a1, origin: "11"}},
		{"a repeated press wraps around", []window{a1, a2, a3}, pulled(a1, "20"), true, "1",
			pullMove{sendBack: true, window: &a3, origin: "13"}},
		{"a repeated press with one window only sends it back", []window{a2}, pulled(a2, "20"), true, "1",
			pullMove{sendBack: true}},
		{"a repeated press after the pulled window closed still tries to send it back",
			[]window{focused(a1), a3}, pulled(a2, "20"), true, "1",
			pullMove{sendBack: true, window: &a3, origin: "13"}},
		{"pulling the last pulled window again where it is keeps its origin", []window{focused(a2)}, pulled(a2, "20"), false, "12",
			pullMove{window: &a2, origin: "20"}},
		{"pulling the last pulled window elsewhere gets its workspace as origin", []window{focused(a2)}, pulled(a2, "20"), false, "5",
			pullMove{window: &a2, origin: "12"}},
		{"a window moved since its pull gets a new origin", []window{focused(a3)}, &pullState{Window: "a3", Origin: "20", Target: "12"}, false, "12",
			pullMove{window: &a3, origin: "13"}},
	}
	for _, test := range tests {
		got := pullStep(test.windows, test.lastPull, test.repeated, test.target)
		if got.sendBack != test.want.sendBack || got.origin != test.want.origin || windowID(got.window) != windowID(test.want.window) {
			t.Errorf("%s: got send back %v, pull %q from %q; want send back %v, pull %q from %q", test.name,
				got.sendBack, windowID(got.window), got.origin, test.want.sendBack, windowID(test.want.window), test.want.origin)
		}
	}
}

func windowID(w *window) string {
	if w == nil {
		return ""
	}
	return w.ID
}
