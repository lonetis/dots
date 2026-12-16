package main

import (
	"cmp"
	"errors"
	"fmt"
	"math"
	"slices"
)

var directions = []string{"left", "right", "up", "down"}

func displayByID(id string, displays []display) (display, error) {
	for _, d := range displays {
		if d.ID == id {
			return d, nil
		}
	}
	return display{}, fmt.Errorf("no display %s", id)
}

func mainDisplay(displays []display) (display, error) {
	for _, d := range displays {
		if d.IsMain {
			return d, nil
		}
	}
	return display{}, errors.New("no main display")
}

// displayUnderPointer returns the display under the pointer, or else the current one.
func displayUnderPointer(displays []display) (display, error) {
	x, y, err := pointerLocation(displays)
	if err != nil {
		return display{}, err
	}
	for _, d := range displays {
		if d.Frame.contains(x, y) {
			return d, nil
		}
	}
	for _, d := range displays {
		if d.IsCurrent {
			return d, nil
		}
	}
	return display{}, errors.New("no display under the pointer and no current display")
}

// --- the order and adjacency of displays -------------------------------------------

// neighbor returns the display OmniWM moves to from origin in direction, without
// wrapping around.
func neighbor(origin display, direction string, displays []display) (display, bool) {
	var best display
	var bestRank []float64
	for _, d := range displays {
		if d.ID == origin.ID {
			continue
		}
		if rank, ok := neighborRank(origin, d, direction); ok && (bestRank == nil || slices.Compare(rank, bestRank) < 0) {
			best, bestRank = d, rank
		}
	}
	return best, bestRank != nil
}

// neighborRank ranks d as origin's neighbor in direction, lower being closer: by the
// distance between centers, preferring displays straight in that direction.
func neighborRank(origin, d display, direction string) ([]float64, bool) {
	ox, oy := origin.Frame.center()
	x, y := d.Frame.center()
	dx, dy := x-ox, y-oy
	adx, ady := math.Abs(dx), math.Abs(dy)
	distance := dx*dx + dy*dy
	switch {
	case (direction == "left" && dx < 0 || direction == "right" && dx > 0) && adx >= ady:
		return []float64{adx, ady, distance}, true
	case (direction == "up" && dy > 0 || direction == "down" && dy < 0) && ady >= adx:
		return []float64{ady, adx, distance}, true
	}
	return nil, false
}

// hop is one move of a workspace to the adjacent monitor in direction.
type hop struct {
	direction string
	to        display
}

// route returns the shortest series of hops from source to target, or false when target
// can't be reached.
func route(source, target display, displays []display) ([]hop, bool) {
	paths := map[string][]hop{source.ID: {}}
	queue := []display{source}
	for len(queue) > 0 {
		current := queue[0]
		queue = queue[1:]
		if current.ID == target.ID {
			return paths[current.ID], true
		}
		for _, direction := range directions {
			next, ok := neighbor(current, direction, displays)
			if _, seen := paths[next.ID]; ok && !seen {
				paths[next.ID] = append(slices.Clone(paths[current.ID]), hop{direction, next})
				queue = append(queue, next)
			}
		}
	}
	return nil, false
}

// cycleDisplay returns the display step places after the one with originID, wrapping
// around. The order is by the center of each display's frame: left to right, and top to
// bottom where two are level.
func cycleDisplay(originID string, step int, displays []display) (display, error) {
	ordered := slices.Clone(displays)
	slices.SortStableFunc(ordered, func(a, b display) int {
		ax, ay := a.Frame.center()
		bx, by := b.Frame.center()
		return cmp.Or(cmp.Compare(ax, bx), cmp.Compare(by, ay))
	})
	i := slices.IndexFunc(ordered, func(d display) bool { return d.ID == originID })
	if i < 0 {
		return display{}, fmt.Errorf("no display %s", originID)
	}
	n := len(ordered)
	return ordered[((i+step)%n+n)%n], nil
}

// --- moving workspaces between displays ----------------------------------------------

// visiblePlan maps each display id to the raw name of the workspace it shows.
func visiblePlan(displays []display) map[string]string {
	plan := map[string]string{}
	for _, d := range displays {
		plan[d.ID] = d.ActiveWorkspace.RawName
	}
	return plan
}

// planLastFocused sets the display in plan to its last focused workspace other than
// leaving, the visible one about to move away.
func (e *env) planLastFocused(plan map[string]string, displayID, leaving string, workspaces []workspace) error {
	windows, err := e.wm.windows(nil)
	if err != nil {
		return err
	}
	if name, ok := lastFocusedWorkspace(displayID, leaving, workspaces, windows); ok {
		plan[displayID] = name
	} else {
		// None of its workspaces has a window, so any of them will do, and the display
		// picks one by itself.
		delete(plan, displayID)
	}
	return nil
}

// moveWorkspaceAndShow moves the workspace to target, hopping along the route over
// adjacent monitors, then has every display in plan show its workspace, ws on target, and
// focuses the display focusID. When a hop fails after others succeeded, ws stays on the
// display it reached and is shown there, focused instead of target, and the other displays
// still show their workspace from plan, so none keeps what a hop left on it.
func (e *env) moveWorkspaceAndShow(ws workspace, target display, displays []display, plan map[string]string, focusID string) error {
	source, err := displayByID(ws.Display.ID, displays)
	if err != nil {
		return err
	}
	hops, ok := route(source, target, displays)
	if !ok {
		return fmt.Errorf("no monitor route to %s", target.Name)
	}
	reached := source
	var moveErr error
	for _, h := range hops {
		if moveErr = e.wm.moveWorkspaceToMonitor(ws.RawName, h.direction); moveErr != nil {
			break
		}
		reached = h.to
	}
	if moveErr != nil {
		if reached.ID == source.ID {
			return moveErr
		}
		if focusID == target.ID {
			focusID = reached.ID
		}
	}
	plan[reached.ID] = ws.RawName
	return errors.Join(moveErr, e.show(plan, focusID))
}

// show makes each display in plan (display id → raw workspace name) show its workspace,
// then focuses the display focusID. Moving a workspace across several monitors changes
// what the monitors in between show, so callers pass the whole picture they want.
func (e *env) show(plan map[string]string, focusID string) error {
	current, err := e.wm.displays()
	if err != nil {
		return err
	}
	active := visiblePlan(current)
	for _, d := range current {
		if name, ok := plan[d.ID]; ok && d.ID != focusID && active[d.ID] != name {
			if err := e.wm.switchWorkspace(name); err != nil {
				return err
			}
		}
	}
	return e.wm.switchWorkspace(plan[focusID])
}

// moveToNextDisplay moves the workspace to the display step places further, wrapping
// around, and focuses it there. The display it leaves shows its last focused workspace.
func (e *env) moveToNextDisplay(ws workspace, step int, displays []display, workspaces []workspace) error {
	target, err := cycleDisplay(ws.Display.ID, step, displays)
	if err != nil {
		return err
	}
	if target.ID == ws.Display.ID {
		return errors.New("only one display connected")
	}
	plan := visiblePlan(displays)
	if err := e.planLastFocused(plan, ws.Display.ID, ws.RawName, workspaces); err != nil {
		return err
	}
	return e.moveWorkspaceAndShow(ws, target, displays, plan, target.ID)
}
