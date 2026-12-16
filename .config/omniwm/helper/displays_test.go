package main

import (
	"strings"
	"testing"
)

func testDisplay(id string, x, y, width, height float64) display {
	return display{ID: id, Name: id, Frame: frame{X: x, Y: y, Width: width, Height: height}}
}

// A built-in display with two monitors above it whose centers are left and right of its
// own, in AppKit coordinates (y grows upwards).
var (
	builtIn    = testDisplay("built-in", 0, 0, 2056, 1329)
	upperLeft  = testDisplay("upper-left", -1539, 1329, 2560, 1440)
	upperRight = testDisplay("upper-right", 1021, 1329, 2560, 1440)
	threeUp    = []display{builtIn, upperLeft, upperRight}
)

func TestCycleDisplayGoesLeftToRightAndWraps(t *testing.T) {
	tests := []struct {
		displays   []display
		origin     string
		step       int
		wantTarget string
	}{
		{threeUp, "upper-left", 1, "built-in"},
		{threeUp, "built-in", 1, "upper-right"},
		{threeUp, "upper-right", 1, "upper-left"},
		{threeUp, "upper-left", -1, "upper-right"},
		{threeUp, "built-in", -1, "upper-left"},
		// Level centers: top first.
		{[]display{builtIn, testDisplay("above", 0, 1329, 2056, 1329)}, "above", 1, "built-in"},
		{[]display{builtIn}, "built-in", 1, "built-in"},
	}
	for _, test := range tests {
		got, err := cycleDisplay(test.origin, test.step, test.displays)
		if err != nil || got.ID != test.wantTarget {
			t.Errorf("cycleDisplay(%s, %d) = %s, %v; want %s", test.origin, test.step, got.ID, err, test.wantTarget)
		}
	}
}

func TestRouteHopsOverAdjacentDisplays(t *testing.T) {
	tests := []struct {
		source, target display
		want           string
	}{
		{builtIn, upperRight, "up>upper-right"},
		{upperRight, builtIn, "down>built-in"},
		{upperLeft, upperRight, "right>upper-right"},
		// Both upper monitors lie up from the built-in display, equally far above; the upper
		// right one is up's neighbor because its center is closer to the side (1273 vs
		// 1287), so the upper left one is reached only through it.
		{builtIn, upperLeft, "up>upper-right left>upper-left"},
	}
	for _, test := range tests {
		hops, ok := route(test.source, test.target, threeUp)
		var got []string
		for _, h := range hops {
			got = append(got, h.direction+">"+h.to.ID)
		}
		if !ok || strings.Join(got, " ") != test.want {
			t.Errorf("route %s to %s = %v, %v; want %s", test.source.ID, test.target.ID, got, ok, test.want)
		}
	}

	far := testDisplay("far", 100000, 100000, 100, 100)
	if hops, ok := route(builtIn, far, []display{builtIn}); ok {
		t.Errorf("route to a display that isn't connected = %v, want none", hops)
	}
}

func TestNeighborPrefersDisplaysStraightInTheDirection(t *testing.T) {
	// Every neighbor in threeUp; a direction missing for a display has none.
	want := map[string]string{
		"built-in up":      "upper-right",
		"upper-left right": "upper-right",
		"upper-left down":  "built-in",
		"upper-right left": "upper-left",
		"upper-right down": "built-in",
	}
	for _, origin := range threeUp {
		for _, direction := range directions {
			got, ok := neighbor(origin, direction, threeUp)
			if expected := want[origin.ID+" "+direction]; ok != (expected != "") || got.ID != expected {
				t.Errorf("neighbor of %s %s = %q, %v; want %q", origin.ID, direction, got.ID, ok, expected)
			}
		}
	}
}
