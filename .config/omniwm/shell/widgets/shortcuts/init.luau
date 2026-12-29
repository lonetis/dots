-- The shortcuts sheet: every Karabiner binding with what it does, read-only, in the drawer
-- `shortcuts` (shell.luau), which `omniwmctl shell toggle shortcuts` shows and hides.
-- bindings.luau holds the bindings; the Karabiner build generates it with karabiner.json.

local look = require("../lib/look")
local data = require("@self/bindings")

local ROW = 26
local HEADER = 30
local SECTION_GAP = 14
local MIN_COLUMN = 350
local MAX_COLUMN = 440
local COLUMN_GAP = 20
local MAX_COLUMNS = 4
local MODIFIERS = 48
local CAP = 20
local CAP_CHARACTER = 8
local PAD = 20
local TOOLBAR = 32
local ICON = 30
local APP = 48
local APP_HEIGHT = 56
local APP_ACTION = 20
local GAP = 16
local MARGIN = 40
local MAX_REFUSALS = 3
local LAYOUT_SYMBOLS = { niri = "rectangle.split.3x1", dwindle = "rectangle.split.2x2" }

-- The bar draws nothing: only the drawer shows this widget.
function render(_ctx: Context)
    return ui.row{}
end

local function layerTitle(layer): string
    return layer.title .. " layer · hold " .. layer.key
end

local function words(query: string): { string }
    local list = {}
    for word in string.gmatch(string.lower(query), "%S+") do
        list[#list + 1] = word
    end
    return list
end

local function matches(item, query: { string }): boolean
    for _, word in query do
        local single = utf8.len(word) == 1
        local found = if single
            then string.find(item.labels, " " .. word .. " ", 1, true)
            else string.find(item.text, word, 1, true)
        if not found then
            return false
        end
    end
    return true
end

local function filter(items, query: { string })
    local found = {}
    for _, item in items do
        if matches(item, query) then
            found[#found + 1] = item
        end
    end
    return found
end

-- Sections with the rows that match; the simlayers join as sections of their own.
local function search(query: { string })
    local sections = {}
    local function add(title: string, rows, plain: boolean?)
        local found = filter(rows, query)
        if #found > 0 then
            sections[#sections + 1] = { title = title, rows = found, plain = plain }
        end
    end
    for _, section in data.sections do
        add(section.title, section.rows)
    end
    for _, layer in data.layers do
        add(layerTitle(layer), layer.rows, true)
    end
    return sections
end

local function sectionHeight(section): number
    return HEADER + #section.rows * ROW
end

-- Fills the columns in order without splitting a section, at the lowest height that fits them all.
local function balance(sections, count: number)
    local height = 0
    for _, section in sections do
        height = math.max(height, sectionHeight(section))
    end
    while true do
        local columns = { {} }
        local used = 0
        for _, section in sections do
            local needed = sectionHeight(section)
            if used > 0 and used + SECTION_GAP + needed > height then
                columns[#columns + 1] = {}
                used = 0
            end
            used += needed + (if used > 0 then SECTION_GAP else 0)
            table.insert(columns[#columns], section)
        end
        if #columns <= count then
            return columns, height
        end
        height += ROW
    end
end

-- A layer's page: its rows split evenly over the columns.
local function split(rows, count: number)
    local size = math.ceil(#rows / count)
    local columns = {}
    for first = 1, #rows, size do
        columns[#columns + 1] = { { rows = table.move(rows, first, math.min(first + size - 1, #rows), 1, {}), plain = true } }
    end
    return columns
end

local function label(text: string, props)
    props = props or {}
    props.text = text
    props.size = props.size or 12
    props.color = props.color or "secondaryForeground"
    return ui.text(props)
end

-- The key cap with an upper bound of its width: measuring every cap costs too much of a render's CPU budget.
local function cap(keys: string)
    local count = utf8.len(keys) or #keys
    local text = ui.text{ text = keys, size = 12, weight = "semibold", color = "foreground" }
    if count == 1 then
        return ui.stack{ w = CAP + 2, h = CAP, radius = 5, fill = "foreground/0.1", text }, CAP + 2
    end
    return ui.row{ h = CAP, pad = 6, radius = 5, fill = "foreground/0.1", text }, count * CAP_CHARACTER + 12
end

local function bindingRow(row, width: number, plain: boolean?)
    local keys, capWidth = cap(row.keys)
    local modifiers = if plain then 0 else MODIFIERS + 8
    local symbol = if row.only then LAYOUT_SYMBOLS[row.only] else nil
    local room = width - modifiers - capWidth - 8 - (if symbol then 24 else 4)
    local line = { w = width, h = ROW, gap = 8, radius = 6, hover = "foreground/0.05", help = row.tooltip }
    if not plain then
        line[1] = ui.stack{ w = MODIFIERS, h = ROW, label(row.modifiers, { align = "trailing" }) }
    end
    line[#line + 1] = keys
    line[#line + 1] = ui.stack{ w = room, h = ROW,
        ui.text{ align = "leading", text = row.title, size = 13, color = "foreground", maxWidth = room } }
    if symbol then
        line[#line + 1] = look.glyph{ name = symbol, size = 11, color = "secondaryForeground" }
    end
    return ui.row(line)
end

local function heading(text: string, width: number)
    return ui.stack{ w = width, h = HEADER, label(text, { align = "leading", weight = "semibold", maxWidth = width }) }
end

local function layerRow(layer, index: number, width: number)
    local keys, capWidth = cap(layer.key)
    local room = width - capWidth - 8 - 24
    return ui.row{ key = "layer-" .. index, w = width, h = ROW, gap = 8, radius = 6, hover = "foreground/0.08",
        cursor = "pointer", help = "Show the keys of the " .. layer.title .. " layer",
        onClick = function(next)
            next.state.layer = index
        end,
        keys,
        ui.stack{ w = room, h = ROW,
            ui.text{ align = "leading", text = layer.title, size = 13, color = "foreground", maxWidth = room } },
        look.glyph{ name = "chevron.right", size = 10, color = "secondaryForeground" } }
end

local function sectionColumn(section, width: number)
    local column = { w = width, gap = 0, center = false }
    if section.title then
        column[1] = heading(section.title, width)
    end
    for index, row in section.rows do
        column[#column + 1] = if section.layers
            then layerRow(row, index, width)
            else bindingRow(row, width, section.plain)
    end
    return ui.column(column)
end

local function grid(columns, width: number)
    local row = { gap = COLUMN_GAP, center = false }
    for _, sections in columns do
        local column = { w = width, gap = SECTION_GAP, center = false }
        for _, section in sections do
            column[#column + 1] = sectionColumn(section, width)
        end
        row[#row + 1] = ui.column(column)
    end
    return ui.row(row)
end

-- The apps that match, or all of them when what their keys do matches.
local function appStrip(query: { string }, width: number)
    local apps = filter(data.apps, query)
    local actions = data.appActions
    if #apps == 0 then
        actions = filter(data.appActions, query)
        apps = if #actions > 0 then data.apps else {}
    end
    if #apps == 0 then
        return nil
    end
    local perLine = math.max(1, math.floor(width / APP))
    local strip = { w = width, gap = 6 }
    for _, action in actions do
        strip[#strip + 1] = ui.row{ h = APP_ACTION, gap = 8, help = action.tooltip,
            label(action.modifiers, { weight = "semibold", color = "foreground" }), label(action.title) }
    end
    for first = 1, #apps, perLine do
        local line = {}
        for index = first, math.min(first + perLine - 1, #apps) do
            local app = apps[index]
            line[#line + 1] = ui.column{ key = app.bundleId, w = APP, h = APP_HEIGHT, gap = 4, help = app.name,
                ui.icon{ app = app.bundleId, w = ICON, h = ICON, placeholder = "app.dashed" },
                ui.text{ text = app.key, size = 12, weight = "semibold", color = "foreground" } }
        end
        strip[#strip + 1] = ui.row(line)
    end
    return ui.column(strip), #actions * (APP_ACTION + 6) + math.ceil(#apps / perLine) * (APP_HEIGHT + 6) - 6
end

local function close()
    omniwm.run("shell toggle shortcuts")
end

-- OmniWM 0.9.7 gives the field the keyboard while the drawer still opens, which fails: it reports the
-- focus as lost, then as gained. A field with a new key asks again. Losing the keyboard later means that
-- the sheet closes, so the next one starts without a filter.
local function focusChanged(ctx: Context, event)
    local state = ctx.state
    if event.focused then
        state.focused = not state.refused
        state.refused = false
        return
    end
    state.refused = not state.focused
    state.refusals = if state.focused then 0 else (state.refusals or 0) + 1
    state.focused = false
    state.query = nil
    state.layer = nil
    if state.refusals <= MAX_REFUSALS then
        state.field = (state.field or 0) + 1
    end
end

local function toolbar(ctx: Context, width: number)
    local query = ctx.state.query or ""
    local field = ui.row{ w = 280, h = TOOLBAR, gap = 6, pad = 8, radius = 8, fill = "foreground/0.08",
        look.glyph{ name = "magnifyingglass", size = 12, color = "secondaryForeground" },
        ui.input{ key = "query-" .. (ctx.state.field or 0), w = 240, h = 18, size = 13, color = "foreground", focus = true, maxLength = 100,
            text = query, placeholder = "Filter by key, app or action",
            onChange = function(next, event)
                next.state.query = event.text or ""
                next.state.layer = nil
            end,
            onFocus = focusChanged,
            onCancel = close } }
    return ui.row{ w = width, h = TOOLBAR, gap = 14,
        ui.text{ text = "Shortcuts", size = 16, weight = "semibold", color = "foreground" },
        field,
        ui.box{ grow = 1, h = 1 },
        label("✦ hyper (⇪)"),
        label("> right-hand modifier"),
        ui.row{ gap = 5, look.glyph{ name = LAYOUT_SYMBOLS.niri, size = 11, color = "secondaryForeground" },
            label("niri only") },
        label("⎋ closes") }
end

local function layerHeader(layer, width: number)
    return ui.row{ w = width, h = HEADER, gap = 10,
        ui.row{ key = "back", h = 24, gap = 5, pad = 6, radius = 6, fill = "foreground/0.08", hover = "foreground/0.14",
            cursor = "pointer",
            onClick = function(next)
                next.state.layer = nil
            end,
            look.glyph{ name = "chevron.left", size = 10, color = "foreground" },
            ui.text{ text = "All shortcuts", size = 12, color = "foreground" } },
        ui.text{ text = layerTitle(layer), size = 13, weight = "semibold", color = "foreground" } }
end

-- The displays come in pixels and without saying which one this is. The smallest in this display's
-- scale is never larger than this display, so the sheet always fits.
local function displaySize(ctx: Context)
    local scale = ctx.select("bar", "scale") or 1
    local size = nil
    for _, display in ctx.select("system", "displays") or {} do
        size = { w = math.min(display.w / scale, if size then size.w else math.huge),
            h = math.min(display.h / scale, if size then size.h else math.huge) }
    end
    return size
end

function popout(ctx: Context)
    local display = displaySize(ctx)
    if not display then
        -- The first render comes before the display data; drawing now would make the sheet jump.
        return ui.row{}
    end
    local room = display.w - 2 * (MARGIN + PAD)
    local count = math.clamp(math.floor((room + COLUMN_GAP) / (MIN_COLUMN + COLUMN_GAP)), 1, MAX_COLUMNS)
    local column = math.min(math.floor((room + COLUMN_GAP) / count) - COLUMN_GAP, MAX_COLUMN)
    local width = count * column + (count - 1) * COLUMN_GAP

    -- The unfiltered sheet sets the size, so it stays put while you type.
    local home = table.clone(data.sections)
    home[#home + 1] = { title = "Layers · hold the key, click for its shortcuts", rows = data.layers, layers = true }
    local columns, gridHeight = balance(home, count)
    local strip, stripHeight = appStrip({}, width)
    local bodyHeight = math.min(stripHeight + GAP + gridHeight, display.h - 2 * MARGIN - 2 * PAD - TOOLBAR - GAP - 60)

    local query = words(ctx.state.query or "")
    local layer = data.layers[ctx.state.layer or 0]
    local body = { key = "body", w = width, h = bodyHeight, gap = GAP, center = false, scroll = true }
    if layer then
        body.key = "layer"
        body[1] = layerHeader(layer, width)
        body[2] = grid(split(layer.rows, count), column)
    elseif #query > 0 then
        body.key = "results"
        body[1] = appStrip(query, width)
        local found = search(query)
        if #found > 0 then
            body[#body + 1] = grid((balance(found, count)), column)
        elseif #body == 0 then
            body[1] = label("No shortcut matches.", { size = 13 })
        end
    else
        body[1] = strip
        body[2] = grid(columns, column)
    end

    local height = bodyHeight + TOOLBAR + GAP + 2 * PAD
    local top = math.max(MARGIN, math.floor((display.h - height) / 2) - MARGIN)
    -- The drawer hangs from the top edge, so an offset centers the sheet. A click on the backdrop above and
    -- below it closes the drawer; without its faint fill the click would go to the window behind.
    return ui.stack{ w = width + 2 * PAD, h = display.h, fill = "background/0.02", onClick = ui.popout,
        ui.column{ align = "top", dy = top, w = width + 2 * PAD, h = height, pad = PAD, gap = GAP, center = false,
            radius = 16, material = "popover", border = "border", borderWidth = 1, shadow = "shadow", shadowRadius = 24,
            onClick = function() end,
            toolbar(ctx, width),
            ui.column(body) } }
end
