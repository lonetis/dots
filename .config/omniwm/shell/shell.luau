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
                "ai-usage-provider",
                "ai-usage",
            },
            workspaceBar = {
                fullWidth = true,
                position = "bottom",
                transparentBackground = true,
                windowLevel = "floating",
                notificationBadges = "dot",
                showLabels = true,
                showFloatingWindows = true,
                hideEmptyWorkspaces = true,
                systemStatsButton = true,
            },
            systemStatsWidget = "meters",
            priority = {
                "omniwm",
                "workspaces",
                "scratchpads",
                "active-window",
                "ai-usage",
                "ai-usage-provider",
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
