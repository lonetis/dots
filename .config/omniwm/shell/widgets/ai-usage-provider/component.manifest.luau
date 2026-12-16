return {
    title = "AI usage program",
    icon = "gauge.with.dots.needle.50percent",
    views = { "bar" },
    capabilities = {
        provider = true,
        purpose = "Fetches the usage limits of the Claude, ChatGPT and Antigravity accounts for the ai-usage widget.",
    },
    provider = {
        command = { "provider" },
    },
}
