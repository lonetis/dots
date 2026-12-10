-- Hosts ./provider, which feeds the ai-usage widget. Its bar slot stays empty until the program
-- needs you: then a ⚠ explains why on hover, and a click asks the program to refresh.

local look = require("../lib/look")

local function problem(ctx: Context): string?
    local instance = assert(ctx.instance)
    local provider = instance.provider
    if provider.status == "not_approved" then
        return "Approve the AI usage program in Settings > Network & Permissions > Programs"
    end
    if provider.status == "failed" or provider.status == "exited" then
        return "The AI usage program " .. provider.status
            .. (if provider.exitCode then " with code " .. provider.exitCode else "")
            .. (if provider.error then ": " .. provider.error else "")
    end
    return instance.state.error or provider.state.attention
end

local function refresh(next: Context)
    local instance = assert(next.instance)
    local _, err = omniwm.provider.send("refresh", {}, nil, function(result)
        instance.state.error = if result.ok then nil else result.error
    end)
    instance.state.error = err
end

return {
    views = {
        bar = function(ctx: Context)
            local message = problem(ctx)
            if not message then
                return ui.row{}
            end
            return look.bar(ctx, { onClick = refresh, help = message,
                look.glyph{ name = "exclamationmark.triangle", size = look.px(ctx, "symbol"), color = "warning" } })
        end,
    },
}
