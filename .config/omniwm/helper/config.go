package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// config holds the OMNIWM_* environment variables; loadConfig has their defaults.
// Karabiner passes every setting but the paths, from helper.ts and workspaces.ts in the
// Karabiner config. The defaults of the helper.ts settings only apply when the helper runs
// by hand and must stay equal to them. OMNIWM_PINNED_WORKSPACES has no default, so a run
// by hand without it pins no workspace; a copy of the pins in workspaces.ts here would be
// one that no check compares.
type config struct {
	appsJSON           string   // apps with their workspace and Karabiner key
	socket             string   // OmniWM's IPC socket; omniwmctl reads the same variable
	stateDir           string   // short-lived pull, send and summon state and their locks
	fallbackKey        string   // workspace for apps missing from apps.json
	pinnedLabels       []string // display names of the workspaces never moved to another display
	pullRestoreSeconds float64  // a repeated pull within this time sends the last pulled window back
	followSeconds      float64  // pressing a send binding again within this time follows the window
	swapSeconds        float64  // pressing a summon key again within this time swaps the workspaces
}

func loadConfig() (config, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return config{}, err
	}
	cfg := config{
		appsJSON:    envOr("OMNIWM_APPS_JSON", filepath.Join(home, ".config/karabiner-config/src/apps.json")),
		socket:      envOr("OMNIWM_SOCKET", filepath.Join(home, "Library/Application Support/com.barut.OmniWM/ipc.sock")),
		stateDir:    envOr("OMNIWM_HELPER_STATE_DIR", filepath.Join(home, ".local/state/omniwm-helper")),
		fallbackKey: envOr("OMNIWM_FALLBACK_WORKSPACE", "q"),
	}
	// Comma-separated workspace keys; the Karabiner build sets them from workspaces.ts.
	for _, key := range strings.Split(os.Getenv("OMNIWM_PINNED_WORKSPACES"), ",") {
		if key = strings.TrimSpace(key); key != "" {
			cfg.pinnedLabels = append(cfg.pinnedLabels, strings.ToUpper(key))
		}
	}
	if cfg.pullRestoreSeconds, err = envSeconds("OMNIWM_PULL_RESTORE_SECONDS", 5); err != nil {
		return config{}, err
	}
	if cfg.followSeconds, err = envSeconds("OMNIWM_FOLLOW_SECONDS", 0.5); err != nil {
		return config{}, err
	}
	if cfg.swapSeconds, err = envSeconds("OMNIWM_SWAP_SECONDS", 0.5); err != nil {
		return config{}, err
	}
	return cfg, nil
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func envSeconds(name string, fallback float64) (float64, error) {
	value := os.Getenv(name)
	if value == "" {
		return fallback, nil
	}
	seconds, err := strconv.ParseFloat(value, 64)
	if err != nil || seconds < 0 {
		return 0, fmt.Errorf("%s is not a number of seconds: %q", name, value)
	}
	return seconds, nil
}
