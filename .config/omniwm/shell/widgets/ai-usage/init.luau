-- Bar readout of the usage limits of the Claude, ChatGPT and Antigravity accounts: each account's
-- icon, its badge and the percentage of every limit that applies to all models, shortest window
-- first; an account whose limits all belong to single models, like Antigravity's model groups,
-- shows those. A click opens the details, which add the limits of single models such as Fable.
-- The ai-usage-provider component's program pushes the accounts here with `shell trigger`.

local look = require("../lib/look")

local HOT = 90
local TRACK = "foreground/0.08"

-- The stored accounts. Entries without an id and limits are skipped, so a store written by another
-- version of this widget, such as a whole push stored as the accounts, can't break the bar.
local function accounts(): { any }
    local valid = {}
    for _, account in omniwm.store.get("accounts") or {} do
        if type(account) == "table" and type(account.id) == "string" and type(account.limits) == "table" then
            valid[#valid + 1] = account
        end
    end
    return valid
end

-- The provider pushes { order, accounts } after every account it fetches, so right after it
-- starts, a push lacks the accounts it hasn't reached yet; those keep their stored values. An
-- account it hasn't fetched successfully since it started (no updatedAt) keeps its stored limits
-- and update time and shows its error with them. Stored accounts missing from `order`, which
-- lists all of the provider's accounts in bar order, drop out.
function trigger(_ctx: Context, event)
    if event.name ~= "accounts" then
        return
    end
    local push, err = json.decode(event.value or "")
    if err or type(push) ~= "table" or type(push.order) ~= "table" or type(push.accounts) ~= "table" then
        omniwm.log("ai-usage: invalid accounts: " .. (err or "expected { order, accounts }"))
        return
    end
    local byId = {}
    for _, account in accounts() do
        byId[account.id] = account
    end
    for _, account in push.accounts do
        local stored = byId[account.id]
        if stored and not account.updatedAt then
            account.limits = stored.limits
            account.updatedAt = stored.updatedAt
        end
        byId[account.id] = account
    end
    local merged = {}
    for _, id in push.order do
        if byId[id] then
            merged[#merged + 1] = byId[id]
        end
    end
    local ok, storeErr = omniwm.store.set("accounts", merged)
    if not ok then
        omniwm.log("ai-usage: saving the accounts failed: " .. tostring(storeErr))
    end
end

local function color(account, limit): string?
    return if limit.percent >= HOT then "warning" elseif account.error then "secondaryForeground" else nil
end

local function icon(account, size: number)
    if account.app then
        return ui.icon{ app = account.app, w = size, h = size, placeholder = "sparkles" }
    end
    return look.glyph{ name = account.symbol or "sparkles", size = size }
end

local function barLimits(account): { any }
    local shared = {}
    for _, limit in account.limits do
        if not limit.scope then
            shared[#shared + 1] = limit
        end
    end
    return if #shared > 0 then shared else account.limits
end

local function accountRow(ctx: Context, account)
    local scale = look.scale(ctx)
    local size = look.px(ctx, "text")
    local row = { key = account.id, gap = 3 * scale, icon(account, look.px(ctx, "symbol")) }
    if account.badge then
        row[#row + 1] = look.text{ text = account.badge, size = look.px(ctx, "small"), weight = "semibold",
            role = "secondary" }
    end
    local limits = barLimits(account)
    for index, limit in limits do
        if index > 1 then
            row[#row + 1] = look.text{ text = "·", size = size, role = "secondary" }
        end
        row[#row + 1] = look.text{ text = ctx.format.percent(limit.percent / 100), size = size,
            color = color(account, limit) }
    end
    if account.error then
        row[#row + 1] = look.glyph{ name = "exclamationmark.triangle", size = look.px(ctx, "small"),
            color = "secondaryForeground" }
    elseif #limits == 0 then
        row[#row + 1] = look.text{ text = "—", size = size }
    end
    return ui.row(row)
end

function render(ctx: Context)
    local content = { gap = 12 * look.scale(ctx), onClick = ui.popout, help = "Show AI usage" }
    for _, account in accounts() do
        content[#content + 1] = accountRow(ctx, account)
    end
    if #content == 0 then
        content[1] = look.text{ text = "AI usage …", size = look.px(ctx, "text"), role = "secondary" }
    end
    return look.bar(ctx, content)
end

local function window(seconds: number): string
    if seconds == 604800 then
        return "weekly"
    end
    if seconds % 3600 == 0 then
        return string.format("%d-hour", seconds // 3600)
    end
    return string.format("%d-minute", seconds // 60)
end

local function title(limit): string
    local name = window(limit.seconds) .. " limit"
    if limit.scope then
        return limit.scope .. " " .. name
    end
    return string.upper(string.sub(name, 1, 1)) .. string.sub(name, 2)
end

local function remaining(seconds: number): string
    local days = seconds // 86400
    local hours = (seconds % 86400) // 3600
    local minutes = (seconds % 3600) // 60
    if days > 0 then
        return string.format("%dd %dh", days, hours)
    end
    if hours > 0 then
        return string.format("%dh %dm", hours, minutes)
    end
    return string.format("%dm", math.max(minutes, 1))
end

local function limitBlock(ctx: Context, account, limit, inner: number)
    local resets = if limit.resetsAt
        then "Resets " .. (ctx.format.date(limit.resetsAt, "EEEjmm") or "?")
            .. " · in " .. remaining(math.max(limit.resetsAt - ctx.data.seconds, 0))
        else "No window running"
    return ui.column{ w = inner, gap = 6, center = false,
        ui.row{ w = inner, gap = 8,
            look.text{ text = title(limit), size = 13, grow = 1 },
            look.text{ text = ctx.format.percent(limit.percent / 100), size = 13, weight = "medium",
                color = color(account, limit) } },
        ui.progress{ value = math.clamp(limit.percent / 100, 0, 1), w = inner, h = 4, radius = 2, fill = TRACK,
            color = if limit.percent >= HOT then "warning" else "accent" },
        look.text{ text = resets, size = 11, color = "secondaryForeground", maxWidth = inner } }
end

local function accountGroup(ctx: Context, account, width: number, inner: number)
    local header = { w = inner, gap = 8,
        icon(account, 18),
        look.text{ text = account.name, size = 13, weight = "semibold", grow = 1 } }
    if account.updatedAt then
        header[#header + 1] = look.text{ text = "Updated " .. (ctx.format.date(account.updatedAt, "jmm") or "?"),
            size = 11, color = "secondaryForeground" }
    end
    local group = { key = account.id, w = width, gap = 12, ui.row(header) }
    for _, limit in account.limits do
        group[#group + 1] = limitBlock(ctx, account, limit, inner)
    end
    if account.error then
        group[#group + 1] = look.text{ text = account.error, size = 11, color = "warning", maxWidth = inner, lines = 3 }
    end
    return look.group(group)
end

function popout(ctx: Context)
    local width = look.panelWidth("ai-usage")
    local inner = width - 24
    local props = { w = width + 32, pad = 16, gap = 12, scroll = true }
    for _, account in accounts() do
        props[#props + 1] = accountGroup(ctx, account, width, inner)
    end
    if #props == 0 then
        props[1] = look.group{ w = width,
            look.text{ text = "Waiting for the AI usage program …", size = 13, color = "secondaryForeground" } }
    end
    return look.panel(ctx, props)
end
