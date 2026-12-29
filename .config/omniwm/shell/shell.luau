return {
    profiles = {
        default = {
            center = {
                "active-window",
            },
            drawer = {
                shortcuts = {
                    chrome = false,
                    edge = "top",
                    widgets = {
                        "shortcuts",
                    },
                },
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
                "shortcuts",
            },
            workspaceBar = {
                fullWidth = true,
                position = "bottom",
                transparentBackground = true,
                windowLevel = "normal",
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
