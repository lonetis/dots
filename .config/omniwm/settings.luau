--!strict
local settings: OmniWMSettings = {
    appRules = {
        {
            bundleId = "com.openai.codex",
            id = "6A31F08A-4051-4354-B439-42F4C71894A3",
            minHeight = 600,
            minWidth = 800,
        },
        {
            bundleId = "com.eltima.cmd1.pro.mas",
            id = "4BA546DA-2875-4BEF-B13F-1539E833B1A0",
            minHeight = 550,
            minWidth = 950,
        },
        {
            bundleId = "com.google.Chrome",
            id = "486CEFA6-69AA-4A3C-AF27-BCD38F4F138B",
            minHeight = 375,
            minWidth = 500,
        },
        {
            bundleId = "dev.zed.Zed",
            id = "979F05F4-FFA2-4EDD-B23F-08A9944C759F",
            minHeight = 240,
            minWidth = 360,
        },
        {
            bundleId = "com.apple.Safari",
            id = "81426D13-C1A5-475E-AFBC-00BBA05042D0",
            minHeight = 220,
            minWidth = 574,
        },
        {
            bundleId = "app.zen-browser.zen",
            id = "1CF39647-F30D-4E76-9686-79B551F1B094",
            minHeight = 495,
            minWidth = 500,
        },
        {
            bundleId = "org.mozilla.firefox",
            id = "005C00D3-F665-47F8-BDAE-D80790E9E46B",
            minHeight = 120,
            minWidth = 500,
        },
        {
            bundleId = "company.thebrowser.dia",
            id = "C21156B1-0224-4998-97E3-8F4FA65B9F3B",
            minHeight = 420,
            minWidth = 500,
        },
        {
            bundleId = "com.spotify.client",
            id = "2DE9390B-0DB4-4D0C-9ABA-06F76F1D4EA9",
            minHeight = 600,
            minWidth = 800,
        },
        {
            bundleId = "com.hnc.Discord",
            id = "AF752D95-8497-4844-BE20-4C93E73BAEF2",
            minHeight = 500,
            minWidth = 800,
        },
        {
            bundleId = "com.mitchellh.ghostty",
            id = "7876C9EF-437E-4D4F-9C27-B1B02F4AABCE",
            minHeight = 48,
            minWidth = 90,
        },
        {
            bundleId = "com.microsoft.Outlook",
            id = "8ECAB78B-BCDD-4245-BC25-1609A49B1C86",
            minHeight = 650,
            minWidth = 930,
        },
        {
            bundleId = "com.apple.MobileSMS",
            id = "552FB77D-BF0E-4737-90A6-B5BC6986C579",
            minHeight = 320,
            minWidth = 660,
        },
        {
            bundleId = "com.install4j.6592-1155-2163-3973.70",
            id = "78388554-CEB9-4A13-B6E6-76FDA2341400",
            layout = "float",
            titleSubstring = "Settings",
        },
        {
            bundleId = "com.1password.1password",
            id = "3ED6B220-C6C1-43FA-9683-C7FA3B07527C",
            layout = "float",
        },
        {
            assignToWorkspace = "11",
            bundleId = "com.apple.ActivityMonitor",
            id = "7D8B06B1-0746-5797-8D14-393D13432C9A",
        },
        {
            assignToWorkspace = "37",
            bundleId = "com.microsoft.Excel",
            id = "6C86E60E-4A61-549A-832F-EF9ACCAE6A53",
        },
        {
            assignToWorkspace = "12",
            bundleId = "com.install4j.6592-1155-2163-3973.70",
            id = "B7A8839C-2F21-55AA-9439-8AAAB6FB0668",
        },
        {
            assignToWorkspace = "13",
            bundleId = "com.microsoft.VSCode",
            id = "44BC4E08-F25A-50F6-AE91-377D1D0060DE",
        },
        {
            assignToWorkspace = "14",
            bundleId = "com.superlogical.rex",
            id = "B64F45AA-D758-5E8C-B7CE-F0CA51E8CD53",
        },
        {
            assignToWorkspace = "15",
            bundleId = "com.apple.finder",
            id = "54210945-F469-5A5E-9A28-A49771EA3357",
        },
        {
            assignToWorkspace = "16",
            bundleId = "org.mozilla.firefox",
            id = "FAB9D31C-B006-557B-BF73-4CFCF044E386",
        },
        {
            assignToWorkspace = "17",
            bundleId = "com.google.Chrome",
            id = "F3B5DF8F-71E8-523C-853D-6CE7B29291A3",
        },
        {
            assignToWorkspace = "19",
            bundleId = "com.openai.codex",
            id = "60AF05FF-AF0E-5F6D-85CF-94B6F3F858D9",
        },
        {
            assignToWorkspace = "21",
            bundleId = "com.apple.iCal",
            id = "4324CAC9-C14F-5794-8421-890EC9D8C64B",
        },
        {
            assignToWorkspace = "22",
            bundleId = "com.anthropic.claudefordesktop",
            id = "9E427A7D-AD12-5F0F-BC29-536179D3CBE6",
        },
        {
            assignToWorkspace = "23",
            bundleId = "com.apple.mail",
            id = "0C3CDFF6-63D8-5AD9-937A-51DC7F66E624",
        },
        {
            assignToWorkspace = "24",
            bundleId = "com.apple.Notes",
            id = "78A26544-AED3-5165-92C3-4C236357AC9F",
        },
        {
            assignToWorkspace = "25",
            bundleId = "us.zoom.xos",
            id = "A4E4B4DB-6BA3-54A1-AEC6-5CD5C308856A",
        },
        {
            assignToWorkspace = "38",
            bundleId = "com.microsoft.Powerpoint",
            id = "A33F1EDF-BB25-56B0-B50C-10ECA542C631",
        },
        {
            assignToWorkspace = "28",
            bundleId = "com.apple.reminders",
            id = "F9B889AE-FEE4-5004-A96F-AF965958BD20",
        },
        {
            assignToWorkspace = "29",
            bundleId = "com.tinyspeck.slackmacgap",
            id = "121EE977-5E77-5AE8-9A87-1BFAD901F09F",
        },
        {
            assignToWorkspace = "30",
            bundleId = "com.mitchellh.ghostty",
            id = "D9FB175E-4E1E-52BE-B9B0-A072B974A077",
        },
        {
            assignToWorkspace = "31",
            bundleId = "com.utmapp.UTM",
            id = "1F7A314C-1371-5FD9-A522-1967277325DF",
        },
        {
            assignToWorkspace = "39",
            bundleId = "com.microsoft.Word",
            id = "843A919E-900A-5E4F-A00A-E31FDEDDFAF2",
        },
        {
            assignToWorkspace = "32",
            bundleId = "com.apple.Preview",
            id = "29B509A1-2781-52AD-B0AC-E1DE3B90C0DF",
        },
        {
            assignToWorkspace = "33",
            bundleId = "com.apple.Safari",
            id = "E6080FC0-472B-5516-9E57-E0C0656BDC32",
        },
        {
            assignToWorkspace = "34",
            bundleId = "com.apple.dt.Xcode",
            id = "15B41518-404E-524A-86A0-BDF607756A80",
        },
        {
            assignToWorkspace = "35",
            bundleId = "com.google.Chrome.canary",
            id = "16A7E984-30EE-584B-8E5B-5CCC7FCCBC37",
        },
        {
            assignToWorkspace = "36",
            bundleId = "org.zotero.zotero",
            id = "CDD5A01B-91BD-5F89-88F0-C8C56C8E7304",
        },
    },
    appTheming = {
        custom = {},
        ghostty = {
            enabled = false,
        },
        kitty = {
            enabled = false,
        },
        neovim = {
            enabled = false,
        },
        terminalColors = "palette",
    },
    appearance = {
        tabRailAppIcons = false,
    },
    borders = {
        color = {
            alpha = 1,
            blue = 0.23529411764705882,
            green = 0.22352941176470587,
            red = 1,
        },
        enabled = true,
        glow = {
            enabled = false,
            opacity = 0.6,
            radius = 3,
        },
        gradient = {
            direction = "topLeftToBottomRight",
            enabled = false,
            ["end"] = {
                alpha = 1,
                blue = 0.7,
                green = 1,
                red = 0,
            },
            start = {
                alpha = 1,
                blue = 1,
                green = 0.4,
                red = 0,
            },
        },
        width = 2,
    },
    clipboard = {
        historyEnabled = false,
        ignoredTypes = {},
        maxItemBytes = 8388608,
        maxItems = 200,
        maxTotalBytes = 67108864,
    },
    commandPalette = {
        disabledModes = {},
        openExpanded = false,
        searchedModes = {
            "windows",
            "applications",
            "commands",
            "files",
        },
        unifiedSearch = false,
    },
    dwindle = {
        defaultSplitRatio = 1,
        moveToRootStable = true,
        singleWindowFit = "fill",
        smartSplit = false,
        splitWidthMultiplier = 1,
        useGlobalGaps = true,
    },
    focus = {
        clickFocusWithoutScrolling = false,
        crossesMonitorAtEdge = false,
        edgeNavigationEnabled = true,
        edgeNavigationInterval = 1.5,
        followsMouse = false,
        followsMouseOnlyFullyVisible = false,
        followsWindowToMonitor = false,
        lockModifier = "off",
        moveCrossesMonitorAtEdge = false,
        moveMouseToFocusedWindow = false,
        parkingEdgeMasksEnabled = true,
        raiseOnMouseFocus = false,
    },
    gaps = {
        fullscreenUsesOuterGaps = true,
        outer = {
            bottom = 5,
            left = 5,
            right = 5,
            top = 5,
        },
        size = 5,
    },
    general = {
        animationSpeed = 1,
        animationsEnabled = true,
        defaultLayoutType = "dwindle",
        hotkeysEnabled = false,
        hyperKeyModifiers = "Control+Option+Shift+Command",
        ipcEnabled = true,
        pausePalettePasteDuringSecureInput = true,
        preventSleepEnabled = false,
        restoreReopenedAppWindows = false,
        showSecureInputExplanation = true,
        slideWorkspaceSwitches = false,
        systemHyperTrigger = "None",
        updateChecksEnabled = true,
        workspaceAutoBackAndForth = false,
        workspaceSwitchWrapAround = true,
    },
    gestures = {
        dwindleGroupDragAcrossDisplays = "group",
        fingerCount = 4,
        invertDirection = true,
        mouseWheelSensitivity = 1,
        overviewGestureEnabled = true,
        overviewGestureFingerCount = 4,
        scrollEnabled = false,
        scrollModifierKey = "optionShift",
        scrollSensitivity = 5,
        trackpadScrollStyle = "momentum",
        windowGestureSensitivity = 1,
        windowMoveEnabled = false,
        windowMoveFingerCount = 2,
        windowMoveSensitivity = 2,
        windowResizeEnabled = false,
        windowResizeFingerCount = 3,
        workspaceSwipeAxis = "horizontal",
        workspaceSwipeEdgeBehavior = "cycle",
        workspaceSwipeEnabled = true,
        workspaceSwipeFingerCount = 4,
        workspaceSwipeSensitivity = 1,
    },
    hiddenBar = {
        enabled = true,
        hiddenBundleIDs = {},
        rehideIntervalSeconds = 5,
    },
    hotkeys = {
        {
            binding = "Unassigned",
            id = "toggleScratchpad.1",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.1",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.2",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.2",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.3",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.3",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.4",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.4",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.5",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.5",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.6",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.6",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.7",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.7",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.8",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.8",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.9",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.9",
        },
        {
            binding = "Unassigned",
            id = "toggleScratchpad.10",
        },
        {
            binding = "Unassigned",
            id = "assignFocusedWindowToScratchpad.10",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.0",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.0",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.1",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.1",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.2",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.2",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.3",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.3",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.4",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.4",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.5",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.5",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.6",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.6",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.7",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.7",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.8",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.8",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.1",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.1",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.2",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.2",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.3",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.3",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.4",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.4",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.5",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.5",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.6",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.6",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.7",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.7",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.8",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.8",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspaceSlot.9",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspaceSlot.9",
        },
        {
            binding = "Unassigned",
            id = "workspaceBackAndForth",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.next",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.previous",
        },
        {
            binding = "Unassigned",
            id = "focus.left",
        },
        {
            binding = "Unassigned",
            id = "focus.down",
        },
        {
            binding = "Unassigned",
            id = "focus.up",
        },
        {
            binding = "Unassigned",
            id = "focus.right",
        },
        {
            binding = "Unassigned",
            id = "focusPrevious",
        },
        {
            binding = "Unassigned",
            id = "focusDownOrLeft",
        },
        {
            binding = "Unassigned",
            id = "focusUpOrRight",
        },
        {
            binding = "Unassigned",
            id = "focusWindowTop",
        },
        {
            binding = "Unassigned",
            id = "focusWindowBottom",
        },
        {
            binding = "Unassigned",
            id = "focusWindowDownOrTop",
        },
        {
            binding = "Unassigned",
            id = "focusWindowUpOrBottom",
        },
        {
            binding = "Unassigned",
            id = "focusWindowOrWorkspaceDown",
        },
        {
            binding = "Unassigned",
            id = "focusWindowOrWorkspaceUp",
        },
        {
            binding = "Unassigned",
            id = "centerColumn",
        },
        {
            binding = "Unassigned",
            id = "centerVisibleColumns",
        },
        {
            binding = "Unassigned",
            id = "moveWindowToWorkspaceUp",
        },
        {
            binding = "Unassigned",
            id = "moveWindowToWorkspaceDown",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspaceUp",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspaceDown",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.0",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.1",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.2",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.3",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.4",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.5",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.6",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.7",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.8",
        },
        {
            binding = "Unassigned",
            id = "move.left",
        },
        {
            binding = "Unassigned",
            id = "move.down",
        },
        {
            binding = "Unassigned",
            id = "move.up",
        },
        {
            binding = "Unassigned",
            id = "move.right",
        },
        {
            binding = "Unassigned",
            id = "moveWindowDown",
        },
        {
            binding = "Unassigned",
            id = "moveWindowUp",
        },
        {
            binding = "Unassigned",
            id = "moveWindowDownOrToWorkspaceDown",
        },
        {
            binding = "Unassigned",
            id = "moveWindowUpOrToWorkspaceUp",
        },
        {
            binding = "Unassigned",
            id = "consumeWindowIntoColumn",
        },
        {
            binding = "Unassigned",
            id = "expelWindowFromColumn",
        },
        {
            binding = "Unassigned",
            id = "focusMonitorNext",
        },
        {
            binding = "Unassigned",
            id = "focusMonitorPrevious",
        },
        {
            binding = "Unassigned",
            id = "focusMonitorLast",
        },
        {
            binding = "Unassigned",
            id = "moveWorkspaceToMonitor.left",
        },
        {
            binding = "Unassigned",
            id = "moveWorkspaceToMonitor.right",
        },
        {
            binding = "Unassigned",
            id = "moveWorkspaceToMonitor.up",
        },
        {
            binding = "Unassigned",
            id = "moveWorkspaceToMonitor.down",
        },
        {
            binding = "Unassigned",
            id = "moveWindowToMonitor.left",
        },
        {
            binding = "Unassigned",
            id = "moveWindowToMonitor.right",
        },
        {
            binding = "Unassigned",
            id = "moveWindowToMonitor.up",
        },
        {
            binding = "Unassigned",
            id = "moveWindowToMonitor.down",
        },
        {
            binding = "Unassigned",
            id = "toggleFullscreen",
        },
        {
            binding = "Unassigned",
            id = "toggleNativeFullscreen",
        },
        {
            binding = "Unassigned",
            id = "moveColumn.left",
        },
        {
            binding = "Unassigned",
            id = "moveColumn.right",
        },
        {
            binding = "Unassigned",
            id = "moveColumn.up",
        },
        {
            binding = "Unassigned",
            id = "moveColumn.down",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToFirst",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToLast",
        },
        {
            binding = "Unassigned",
            id = "toggleColumnTabbed",
        },
        {
            binding = "Unassigned",
            id = "focusColumnFirst",
        },
        {
            binding = "Unassigned",
            id = "focusColumnLast",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.0",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.1",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.2",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.3",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.4",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.5",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.6",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.7",
        },
        {
            binding = "Unassigned",
            id = "focusColumn.8",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.1",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.2",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.3",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.4",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.5",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.6",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.7",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.8",
        },
        {
            binding = "Unassigned",
            id = "focusWindowInColumn.9",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.1",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.2",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.3",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.4",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.5",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.6",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.7",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.8",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToIndex.9",
        },
        {
            binding = "Unassigned",
            id = "cycleSizeForward",
        },
        {
            binding = "Unassigned",
            id = "cycleSizeBackward",
        },
        {
            binding = "Unassigned",
            id = "cycleWindowPrimarySpanForward",
        },
        {
            binding = "Unassigned",
            id = "cycleWindowPrimarySpanBackward",
        },
        {
            binding = "Unassigned",
            id = "cycleWindowSecondarySpanForward",
        },
        {
            binding = "Unassigned",
            id = "cycleWindowSecondarySpanBackward",
        },
        {
            binding = "Unassigned",
            id = "toggleContainerFullPrimarySpan",
        },
        {
            binding = "Unassigned",
            id = "expandContainerToAvailablePrimarySpan",
        },
        {
            binding = "Unassigned",
            id = "resetWindowSecondarySpan",
        },
        {
            binding = "Unassigned",
            id = "resizeContainerPrimarySpan.shrink",
        },
        {
            binding = "Unassigned",
            id = "resizeContainerPrimarySpan.grow",
        },
        {
            binding = "Unassigned",
            id = "resizeWindowPrimarySpan.shrink",
        },
        {
            binding = "Unassigned",
            id = "resizeWindowPrimarySpan.grow",
        },
        {
            binding = "Unassigned",
            id = "resizeWindowSecondarySpan.shrink",
        },
        {
            binding = "Unassigned",
            id = "resizeWindowSecondarySpan.grow",
        },
        {
            binding = "Unassigned",
            id = "balanceSizes",
        },
        {
            binding = "Unassigned",
            id = "moveToRoot",
        },
        {
            binding = "Unassigned",
            id = "toggleSplit",
        },
        {
            binding = "Unassigned",
            id = "swapSplit",
        },
        {
            binding = "Unassigned",
            id = "setVisibleContainers.0",
        },
        {
            binding = "Unassigned",
            id = "setVisibleContainers.1",
        },
        {
            binding = "Unassigned",
            id = "setVisibleContainers.2",
        },
        {
            binding = "Unassigned",
            id = "setVisibleContainers.3",
        },
        {
            binding = "Unassigned",
            id = "setVisibleContainers.4",
        },
        {
            binding = "Unassigned",
            id = "setVisibleContainers.5",
        },
        {
            binding = "Unassigned",
            id = "resizeGrow.horizontal",
        },
        {
            binding = "Unassigned",
            id = "resizeGrow.vertical",
        },
        {
            binding = "Unassigned",
            id = "resizeShrink.horizontal",
        },
        {
            binding = "Unassigned",
            id = "resizeShrink.vertical",
        },
        {
            binding = "Unassigned",
            id = "resizeFocusedWindow.grow",
        },
        {
            binding = "Unassigned",
            id = "resizeFocusedWindow.shrink",
        },
        {
            binding = "Unassigned",
            id = "resizeInDirection.left",
        },
        {
            binding = "Unassigned",
            id = "resizeInDirection.right",
        },
        {
            binding = "Unassigned",
            id = "resizeInDirection.up",
        },
        {
            binding = "Unassigned",
            id = "resizeInDirection.down",
        },
        {
            binding = "Unassigned",
            id = "preselect.left",
        },
        {
            binding = "Unassigned",
            id = "preselect.right",
        },
        {
            binding = "Unassigned",
            id = "preselect.up",
        },
        {
            binding = "Unassigned",
            id = "preselect.down",
        },
        {
            binding = "Unassigned",
            id = "preselectClear",
        },
        {
            binding = "Unassigned",
            id = "volumeUp",
        },
        {
            binding = "Unassigned",
            id = "volumeDown",
        },
        {
            binding = "Unassigned",
            id = "volumeMute",
        },
        {
            binding = "Unassigned",
            id = "mediaPlayPause",
        },
        {
            binding = "Unassigned",
            id = "mediaNext",
        },
        {
            binding = "Unassigned",
            id = "mediaPrevious",
        },
        {
            binding = "Unassigned",
            id = "toggleShortcutPause",
        },
        {
            binding = "Unassigned",
            id = "beginPrefix",
        },
        {
            binding = "Unassigned",
            id = "toggleWindowMode",
        },
        {
            binding = "Unassigned",
            id = "exitKeyboardMode",
        },
        {
            binding = "Unassigned",
            id = "openShellApp.example",
        },
        {
            binding = "Unassigned",
            id = "newShellAppWindow.example",
        },
        {
            binding = "Unassigned",
            id = "undo",
        },
        {
            binding = "Unassigned",
            id = "redo",
        },
        {
            binding = "Default",
            id = "palette.mode.windows",
        },
        {
            binding = "Default",
            id = "palette.mode.menu",
        },
        {
            binding = "Default",
            id = "palette.mode.clipboard",
        },
        {
            binding = "Default",
            id = "palette.mode.commands",
        },
        {
            binding = "Default",
            id = "palette.mode.applications",
        },
        {
            binding = "Default",
            id = "palette.mode.files",
        },
        {
            binding = "Default",
            id = "palette.topHit.1",
        },
        {
            binding = "Default",
            id = "palette.topHit.2",
        },
        {
            binding = "Default",
            id = "palette.topHit.3",
        },
        {
            binding = "Default",
            id = "palette.nextGroup",
        },
        {
            binding = "Default",
            id = "palette.previousGroup",
        },
        {
            binding = "Default",
            id = "palette.nextResult",
        },
        {
            binding = "Default",
            id = "palette.previousResult",
        },
        {
            binding = "Default",
            id = "palette.togglePreview",
        },
        {
            binding = "Default",
            id = "palette.quickLook",
        },
        {
            binding = "Default",
            id = "palette.reveal",
        },
        {
            binding = "Default",
            id = "palette.alternate",
        },
        {
            binding = "Default",
            id = "palette.setMark",
        },
        {
            binding = "Default",
            id = "palette.removeMark",
        },
        {
            binding = "Default",
            id = "overview.nextDisplay",
        },
        {
            binding = "Default",
            id = "overview.previousDisplay",
        },
        {
            binding = "Default",
            id = "overview.nextSelection",
        },
        {
            binding = "Default",
            id = "overview.previousSelection",
        },
        {
            binding = "Default",
            id = "overview.closeSelection",
        },
        {
            binding = "Unassigned",
            id = "openCommandPalette",
        },
        {
            binding = "Unassigned",
            id = "openCommandPalette.windows",
        },
        {
            binding = "Unassigned",
            id = "openCommandPalette.menu",
        },
        {
            binding = "Unassigned",
            id = "openCommandPalette.clipboard",
        },
        {
            binding = "Unassigned",
            id = "openCommandPalette.commands",
        },
        {
            binding = "Unassigned",
            id = "openCommandPalette.applications",
        },
        {
            binding = "Unassigned",
            id = "openCommandPalette.files",
        },
        {
            binding = "Unassigned",
            id = "raiseAllFloatingWindows",
        },
        {
            binding = "Unassigned",
            id = "toggleFloatingFocus",
        },
        {
            binding = "Unassigned",
            id = "rescueOffscreenWindows",
        },
        {
            binding = "Unassigned",
            id = "toggleFocusedWindowFloating",
        },
        {
            binding = "Unassigned",
            id = "closeFocusedWindow",
        },
        {
            binding = "Unassigned",
            id = "openMenuAnywhere",
        },
        {
            binding = "Unassigned",
            id = "openSettings",
        },
        {
            binding = "Unassigned",
            id = "setWindowMark",
        },
        {
            binding = "Unassigned",
            id = "removeWindowMark",
        },
        {
            binding = "Unassigned",
            id = "toggleWorkspaceBarVisibility",
        },
        {
            binding = "Unassigned",
            id = "toggleHiddenBarPanel",
        },
        {
            binding = "Unassigned",
            id = "toggleQuakeTerminal",
        },
        {
            binding = "Unassigned",
            id = "toggleWorkspaceLayout",
        },
        {
            binding = "Unassigned",
            id = "toggleOverview",
        },
        {
            binding = "Unassigned",
            id = "toggleSystemStats",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.9",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.9",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.10",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.10",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.11",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.11",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.12",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.12",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.13",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.13",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.14",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.14",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.15",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.15",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.16",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.16",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.17",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.17",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.18",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.18",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.19",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.19",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.20",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.20",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.21",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.21",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.22",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.22",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.23",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.23",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.24",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.24",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.25",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.25",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.26",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.26",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.27",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.27",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.28",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.28",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.29",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.29",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.30",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.30",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.31",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.31",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.32",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.32",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.33",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.33",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.34",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.34",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.35",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.35",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.36",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.36",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.37",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.37",
        },
        {
            binding = "Unassigned",
            id = "switchWorkspace.38",
        },
        {
            binding = "Unassigned",
            id = "moveToWorkspace.38",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.9",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.10",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.11",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.12",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.13",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.14",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.15",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.16",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.17",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.18",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.19",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.20",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.21",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.22",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.23",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.24",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.25",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.26",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.27",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.28",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.29",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.30",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.31",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.32",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.33",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.34",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.35",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.36",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.37",
        },
        {
            binding = "Unassigned",
            id = "moveColumnToWorkspace.38",
        },
    },
    island = {
        enabled = false,
    },
    keyboardModes = {},
    launcher = {
        appFolders = {},
        cliFolders = {},
        entries = {},
        shell = "system",
        shellExecutable = "",
        terminal = "terminal",
    },
    monitorBarOverrides = {},
    monitorDwindleOverrides = {},
    monitorGapOverrides = {},
    monitorNiriOverrides = {},
    monitorOrientationOverrides = {},
    mouseWarp = {
        constrainToArrangement = false,
        crossingAlignment = "proportional",
        enabled = false,
        margin = 1,
    },
    niri = {
        allowOverscroll = false,
        alwaysCenterSingleColumn = false,
        centerFocusedColumn = "never",
        containerPrimarySpanPresets = {
            0.3333333333333333,
            0.5,
            0.6666666666666666,
        },
        defaultContainerPrimarySpan = 0.5,
        edgeGaps = true,
        edgePeekPercent = 0,
        fitToVisibleContainerCount = false,
        infiniteLoop = true,
        keepExistingWindowWidth = false,
        keepSizeOnUnstack = false,
        keepSizesOnDisplayMove = false,
        keepSizesOnSettingsChange = false,
        keepStripEndsOnScreen = false,
        moveWindowStacksIntoColumn = false,
        overscrollVisibleStripPercent = 5,
        resizeStepPercent = 5,
        shrinkToFit = false,
        singleWindowFit = "fill",
        visibleContainerCount = 2,
    },
    overview = {
        backdrop = {
            alpha = 0,
            blue = 0.08,
            green = 0.05,
            red = 0.05,
        },
        enabled = true,
        invertScrollDirection = false,
        matchFocusBorder = true,
        mouseScrollSpeed = 1,
        windowBorders = {
            hovered = {
                alpha = 1,
                blue = 1,
                green = 0.6,
                red = 0.4,
            },
            normal = {
                alpha = 0.5,
                blue = 0.35,
                green = 0.3,
                red = 0.3,
            },
            selected = {
                alpha = 1,
                blue = 0.4,
                green = 0.8,
                red = 0.3,
            },
        },
        zoom = 0.75,
    },
    quakeTerminal = {
        animationDuration = 0,
        autoHide = true,
        backgroundBlurRadius = 0,
        backgroundEffect = "glassClear",
        enabled = true,
        heightPercent = 70,
        monitorMode = "focusedWindow",
        opacity = 1,
        position = "center",
        provider = "ghostty",
        widthPercent = 70,
    },
    routing = {
        arrangements = {
            {
                id = "5284C251-5820-4888-9DE4-26D6804CA5A6",
                monitors = {
                    {
                        gridColumn = 0,
                        gridRow = 0,
                        monitorDisplayUUID = "857C0971-C6E3-4B3B-8685-379BAC59EB6E",
                        monitorName = "LG HDR 4K (2)",
                    },
                    {
                        gridColumn = 1,
                        gridRow = 0,
                        monitorDisplayUUID = "4267A924-8E4A-43B2-8303-6232B87AE43D",
                        monitorName = "LG HDR 4K (1)",
                    },
                    {
                        gridColumn = 0,
                        gridRow = 1,
                        monitorDisplayUUID = "37D8832A-2D66-02CA-B9F7-8F30A301B230",
                        monitorName = "Built-in Retina Display",
                    },
                },
            },
        },
        mode = "macOS",
    },
    scratchpads = {
        labels = {},
    },
    shellPermissions = {
        programs = {
            {
                command = {
                    "provider",
                },
                denied = false,
                name = "ai-usage-provider",
                sha256 = "7787056877f84a623b5c086d21050d8f5f437c2f24e49cd1d08e49f774654b23",
                source = "/Users/louis/.config/omniwm/shell/widgets/ai-usage-provider",
            },
        },
        services = {
            lyrics = true,
            weather = true,
        },
        widgets = {},
    },
    statusBar = {
        enabled = false,
        showAppNames = false,
        showIcon = false,
        showLayout = true,
        showWorkspaceName = false,
        useWorkspaceId = false,
    },
    statusMenu = {
        hiddenControls = {},
        hiddenMenuItems = {},
        showControlHelp = true,
        showControls = true,
        showMenuItems = true,
    },
    windowSwitcher = {
        commandTab = "activeWorkspace",
        enabled = false,
        optionTab = "allWorkspaces",
        order = "omniLayout",
        scope = "allWorkspaces",
        showFooter = true,
    },
    workspaceBar = {
        autoHide = false,
        autoHideHideDelayMilliseconds = 0,
        autoHideRevealDelayMilliseconds = 0,
        backgroundOpacity = 0.1,
        deduplicateAppIcons = false,
        edgeReveal = true,
        enabled = true,
        excludedBundleIDs = {},
        fullWidth = false,
        fullWidthIgnoresDock = false,
        fullWidthNotchMode = "rightOfNotch",
        height = 24,
        hideEmptyWorkspaces = true,
        hideInNativeFullscreen = true,
        hoverPreviewsEnabled = true,
        iconOverrides = {},
        notchActiveZoneWidth = 180,
        notchMode = "moveBelowMenuBar",
        notificationBadgeRefreshIntervalSeconds = 5,
        notificationBadges = "off",
        position = "overlappingMenuBar",
        reserveLayoutSpace = false,
        revealHoldMilliseconds = 200,
        revealModifier = "off",
        showAccentHighlights = true,
        showFloatingWindows = true,
        showItemBackgrounds = true,
        showLabels = true,
        solidBlackBackground = false,
        systemStatsButton = false,
        transparentBackground = false,
        windowLevel = "popup",
        xOffset = 0,
        yOffset = 0,
    },
    workspaces = {
        {
            displayName = "1",
            id = "AA0B3335-B967-5F8F-BB3A-9759342C10A9",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "1",
        },
        {
            displayName = "2",
            id = "9A5E3CCD-9D0E-513B-9BF2-4F3CE5047F7C",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "2",
        },
        {
            displayName = "3",
            id = "BF97DA79-058A-5C44-A94D-A56629C8A98A",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "3",
        },
        {
            displayName = "4",
            id = "D11BB394-1428-561E-B74B-2061D6ED3A0E",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "4",
        },
        {
            displayName = "5",
            id = "BDB06913-BCE0-50A7-ACFB-713A8DE6BD94",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "5",
        },
        {
            displayName = "6",
            id = "C8B8A456-77BE-5DAE-A6A1-334ED59899D6",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "6",
        },
        {
            displayName = "7",
            id = "9D5D9399-5CD7-5B21-AC2B-56059CACD251",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "7",
        },
        {
            displayName = "8",
            id = "1547390C-28FB-5AF3-B334-DCDFA4EADACF",
            layoutType = "default",
            monitorAssignment = {
                type = "secondary",
            },
            name = "8",
        },
        {
            displayName = "9",
            id = "81CCA57C-BF9E-5C31-86E9-B097E8C1B329",
            layoutType = "default",
            monitorAssignment = {
                type = "tertiary",
            },
            name = "9",
        },
        {
            displayName = "0",
            id = "4759DEE2-9D97-5E91-97D1-04EF0D9A4A5A",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "10",
        },
        {
            displayName = "A",
            id = "3E2271C7-CBB9-5383-9EC7-95FA9CC194E2",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "11",
        },
        {
            displayName = "B",
            id = "1CCDC7B3-CB87-5008-B442-791CF4FF6F2C",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "12",
        },
        {
            displayName = "C",
            id = "1F9A7BAA-1607-571C-ABF1-1520630F47E3",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "13",
        },
        {
            displayName = "D",
            id = "C9729CFD-5A11-5CC4-8A11-F8CB0B62E8B5",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "14",
        },
        {
            displayName = "E",
            id = "89FE6D3D-0C6F-5FC4-85BA-8533EB48C81C",
            layoutType = "dwindle",
            monitorAssignment = {
                type = "main",
            },
            name = "15",
        },
        {
            displayName = "F",
            id = "703CDCD7-5BD4-5516-B827-39335E85A657",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "16",
        },
        {
            displayName = "G",
            id = "C23B8793-D16D-5238-86E8-07920A4A319A",
            layoutType = "dwindle",
            monitorAssignment = {
                type = "main",
            },
            name = "17",
        },
        {
            displayName = "H",
            id = "FF28DB34-6DBE-5A89-B779-C68F5B77A335",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "18",
        },
        {
            displayName = "I",
            id = "E1A9808E-4A87-58CB-9A57-BC8DA981E8AF",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "19",
        },
        {
            displayName = "J",
            id = "2578F708-C504-59DE-9193-804895B05274",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "20",
        },
        {
            displayName = "K",
            id = "747354CF-6A0F-5E25-8627-F20AE1A91A00",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "21",
        },
        {
            displayName = "L",
            id = "43DE96C9-C6E7-5E93-B7C4-0DE05A6B0064",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "22",
        },
        {
            displayName = "M",
            id = "B622D5BC-E5A1-57B9-91C2-761BEBE248E6",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "23",
        },
        {
            displayName = "N",
            id = "DE9F5BAD-82A6-5714-AA0B-528AC553150D",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "24",
        },
        {
            displayName = "O",
            id = "7EA80B24-39D5-5575-B879-A1B218573970",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "25",
        },
        {
            displayName = "P",
            id = "B67C0F93-2FD1-5D4F-B7D4-BF2C419F0E11",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "26",
        },
        {
            displayName = "Q",
            id = "248C70EC-FA33-5E25-A1E7-9D44151EC40B",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "27",
        },
        {
            displayName = "R",
            id = "1DD7ED59-AFE5-56C4-AD18-6B756C324EE0",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "28",
        },
        {
            displayName = "S",
            id = "EDD81649-654E-58F8-8749-E7D60EE5BA59",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "29",
        },
        {
            displayName = "T",
            id = "AE540E80-0B4A-5BE6-92A8-AD1425A3016B",
            layoutType = "dwindle",
            monitorAssignment = {
                type = "main",
            },
            name = "30",
        },
        {
            displayName = "U",
            id = "C320F6EB-2AE3-5B1F-8665-A8B86571A729",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "31",
        },
        {
            displayName = "V",
            id = "698F5E7F-7784-5D26-9DFA-518B65AC18D1",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "32",
        },
        {
            displayName = "W",
            id = "2894FAC4-9450-5FD3-87EA-EBDCAAACA1EC",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "33",
        },
        {
            displayName = "X",
            id = "FFEFC794-E806-5A61-98F6-7B504F6862A7",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "34",
        },
        {
            displayName = "Y",
            id = "55711E91-22B7-5F34-B77D-B4078F2A0486",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "35",
        },
        {
            displayName = "Z",
            id = "42D45A27-B955-5B27-8767-DFCBAF6CF573",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "36",
        },
        {
            displayName = "Ä",
            id = "ED3B782F-919C-50C3-8D15-F2852463ADEA",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "37",
        },
        {
            displayName = "Ö",
            id = "557A87C0-75DE-5EEA-B2D8-0EA68B745409",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "38",
        },
        {
            displayName = "Ü",
            id = "AF634EA2-6F68-59A2-8C5E-72EB71671738",
            layoutType = "default",
            monitorAssignment = {
                type = "main",
            },
            name = "39",
        },
    },
}
return settings
