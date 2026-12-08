return {
    profiles = {
        default = {
            center = {
                "active-window",
            },
            hiddenBar = {
                enabled = false,
            },
            leading = {
                "omniwm",
                "workspaces",
                "scratchpads",
            },
            trailing = {
                "meters",
                "system-stats",
            },
            workspaceBar = {
                fullWidth = true,
                position = "bottom",
                transparentBackground = true,
                windowLevel = "popup",
                notificationBadges = "dot",
                showLabels = true,
                showFloatingWindows = true,
                hideEmptyWorkspaces = true,
                systemStatsButton = true,
            },
            priority = {
                "omniwm",
                "workspaces",
                "scratchpads",
                "system-stats",
                "active-window",
                "meters",
                "app-menu",
                "apple-menu",
                "clock",
                "control-center",
                "hidden-bar",
                "battery-details",
                "wifi",
                "volume",
                "notifications",
                "media",
            },
        },
    },
}
