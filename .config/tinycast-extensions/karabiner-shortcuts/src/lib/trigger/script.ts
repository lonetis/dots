import type { Step, TriggerPlan } from "../types";

/** Tinycast's bundle ID: while it is in front, its window hasn't given focus back yet. */
export const tinycastBundleId = "com.abueammar.tinycast";

/** How triggerScript runs a plan: what it waits for, how often, and where it reports. */
export interface ScriptOptions {
  /** The binding as the notifications name it: "Hyper ⌃ W · Close the focused window". */
  label: string;
  /** Written to the log, so a failure can be traced back to its binding. */
  bindingId: string;
  /** The app the binding acts on: the steps wait until it is in front again. */
  target?: string;
  /** A bundle ID to bring to the front first ("Switch to UTM and Trigger"); it becomes the target. */
  activate?: string;
  /** 2 runs the steps twice, for bindings that act on a second press. */
  repeat: 1 | 2;
  /** The pause between the two runs. */
  gapMs: number;
  /** Time to focus another window first; no app is waited for then. */
  delayMs: number;
  logPath: string;
  /** A run that took at least this long reports that it finished. */
  notifyAfterSeconds: number;
  jxaKeys: string;
  /**
   * Replaces osascript, open and lsappinfo with `echo` stubs that write to the script's stdout, so tests
   * can run the script. Shell steps still run: only give it plans with harmless commands.
   */
  dryRun?: boolean;
  /** How long activate waits for the app to come to the front; 5 s by default. */
  activateTimeoutMs?: number;
  /** How long the script waits for focus to come back, or for Tinycast to give it up; 1.5 s by default. */
  focusTimeoutMs?: number;
}

/**
 * An error message pattern and what to do about it, for the failure notification. osascript puts its error
 * numbers in parentheses, so a number elsewhere in a message doesn't match.
 */
const hints: { patterns: string[]; hint: string }[] = [
  { patterns: ["(-1743)"], hint: "Allow Tinycast to control System Events: Privacy & Security → Automation" },
  {
    patterns: ["(1002)", "not allowed to send keystrokes"],
    hint: "Allow Tinycast in Privacy & Security → Accessibility",
  },
  { patterns: ["command not found"], hint: "Not in Karabiner's PATH (karabiner_environment)" },
];

/** System Events key presses in a shell command, which add the modifiers still held to their own. */
const keystrokeCommand = /\bkeystroke\b|\bkey code\b/;

/** How often the script checks which app is in front, while it waits. */
const pollMs = 50;

/** Quotes a value as one word for /bin/sh, so it arrives byte for byte, newlines and apostrophes included. */
export function shQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * The /bin/sh script a detached child runs once Tinycast's window has closed. It waits for the right app
 * to be in front, runs the steps in order (twice for `repeat: 2`), and reports a failure itself, as a
 * notification with a hint and a line in the log, because no JavaScript runs after the window closed.
 * The failure is the first step that failed, with the last line it wrote to stderr. Every value is
 * quoted into the script, so a binding's command reaches its own `/bin/sh -c` byte for byte, as
 * Karabiner runs it.
 */
export function triggerScript(plan: TriggerPlan, options: ScriptOptions): string {
  const dry = options.dryRun === true;
  const target = options.activate ?? options.target ?? "";
  const pastes = plan.steps.some((step) => step.kind === "shell" && keystrokeCommand.test(step.command));
  const sendsKeys = pastes || plan.steps.some((step) => step.kind === "keys");
  const lines = [
    `label=${shQuote(options.label)}`,
    `id=${shQuote(options.bindingId)}`,
    `target=${shQuote(target)}`,
    `log=${shQuote(options.logPath)}`,
    "status=0 reason= started=$(date +%s)",
    // Each step's stderr, read when the step fails.
    "err=$(mktemp -t karabiner-shortcuts) || err=/dev/null",
    // Its own input and output: Tinycast may close the pipes it started the process with when the
    // command's JavaScript ends, and writing to a closed pipe would end the script.
    `exec ${dry ? "3>&1 " : ""}</dev/null >/dev/null 2>/dev/null`,
    ...(dry ? dryHelpers() : helpers()),
    // wait_front ID POLLS: until ID is in front, or with an empty ID any app but Tinycast; 1 on timeout.
    "wait_front() {",
    "  i=0",
    '  while [ "$i" -lt "$2" ]; do',
    "    f=$(front)",
    '    if [ -n "$1" ]; then [ "$f" = "$1" ] && return 0',
    `    else [ -n "$f" ] && [ "$f" != ${tinycastBundleId} ] && return 0; fi`,
    `    sleep ${seconds(pollMs)}; i=$((i + 1))`,
    "  done",
    "  return 1",
    "}",
    // step CMD…: runs one step with its own stderr. The first step that fails sets the status and the reason.
    "step() {",
    '  "$@" 2>"$err" && return 0',
    "  code=$?",
    `  [ "$status" -eq 0 ] && status=$code reason=$(grep -v '^[[:space:]]*$' "$err" | tail -n 1)`,
    "  return 0",
    "}",
    "steps() {",
    ...stepLines(plan.steps, options, dry),
    "}",
    ...waitLines(options, dry, sendsKeys),
    'if [ "$status" -eq 0 ]; then',
    "  started=$(date +%s)",
    // Key steps wait for the modifiers themselves.
    ...(pastes ? ["  wait_modifiers"] : []),
    "  steps",
    ...(options.repeat === 2
      ? [...(dry ? [`  dry gap ${seconds(options.gapMs)}`] : []), `  sleep ${seconds(options.gapMs)}`, "  steps"]
      : []),
    "fi",
    "elapsed=$(( $(date +%s) - started ))",
    'if [ "$status" -ne 0 ]; then',
    "  msg=${reason:-exit code $status}",
    "  case $msg in",
    ...hints.map(
      ({ patterns, hint }) => `    ${patterns.map((p) => `*${shQuote(p)}*`).join("|")}) hint=${shQuote(hint)} ;;`,
    ),
    "    *) hint= ;;",
    "  esac",
    `  line=$(printf '%s\\t%s\\t%s\\t%s\\t%s' "$(date '+%Y-%m-%d %H:%M:%S')" "$id" "$status" "$elapsed" "$(printf '%s' "$msg" | tr '\\t' ' ')")`,
    `  mkdir -p "\${log%/*}" && printf '%s\\n' "$line" >>"$log"`,
    '  body=$msg; [ -n "$hint" ] && body=$(printf \'%s\\n%s\' "$msg" "$hint")',
    '  notify "Karabiner Shortcuts: $label failed" "$body"',
    ...(Number.isFinite(options.notifyAfterSeconds)
      ? [
          `elif [ "$elapsed" -ge ${Math.max(0, Math.round(options.notifyAfterSeconds))} ]; then`,
          '  notify "Karabiner Shortcuts: $label finished" "after $elapsed s"',
        ]
      : []),
    "fi",
    `[ "$err" != /dev/null ] && rm -f "$err"${dry ? ' "$err.front"' : ""}`,
    'exit "$status"',
  ];
  return lines.join("\n") + "\n";
}

/**
 * What runs before the steps: bring the app to the front, wait for the delay, or wait for focus to come
 * back. Tinycast's window closes only after this script started, so the app is switched to, or waited
 * for, only after a moment.
 */
function waitLines(options: ScriptOptions, dry: boolean, sendsKeys: boolean): string[] {
  const { activate, delayMs, activateTimeoutMs = 5000, focusTimeoutMs = 1500 } = options;
  if (activate) {
    return [
      // The app is opened only once Tinycast has given up the focus, so a focus change that Tinycast
      // makes as its window closes can't come after the switch.
      `sleep 0.15`,
      `wait_front '' ${polls(focusTimeoutMs)}`,
      `step ${dry ? "dry open" : "/usr/bin/open"} -b "$target"`,
      `if [ "$status" -eq 0 ] && ! wait_front "$target" ${polls(activateTimeoutMs)}; then`,
      `  status=1 reason="Couldn't bring $target to the front"`,
      "fi",
      // A moment for the window manager to notice the focus change, then the app has to still be in
      // front, or the keys would reach another app.
      `sleep ${seconds(pollMs)}`,
      `if [ "$status" -eq 0 ] && [ "$(front)" != "$target" ]; then`,
      `  status=1 reason="$target lost the focus"`,
      "fi",
    ];
  }
  const wait =
    delayMs > 0
      ? [
          `wait_front '' ${polls(focusTimeoutMs)}`,
          ...(dry ? [`dry delay ${seconds(delayMs)}`] : []),
          `sleep ${seconds(delayMs)}`,
        ]
      : // Wait until the app the binding acts on is in front again. A timeout still runs the steps, as
        // the app may have quit.
        [`sleep 0.15`, `wait_front "$target" ${polls(focusTimeoutMs)}`, `sleep ${seconds(pollMs)}`];
  if (!sendsKeys) return wait;
  // Keys and pastes would reach Tinycast itself, which has no window left to take them. A command may
  // not need the focus, so it runs anyway.
  return [
    ...wait,
    `if [ "$(front)" = ${tinycastBundleId} ]; then`,
    `  status=1 reason="Tinycast kept the focus"`,
    "fi",
  ];
}

function helpers(): string[] {
  return [
    "front() {",
    `  { /usr/bin/lsappinfo info -only bundleID "$(/usr/bin/lsappinfo front)" | sed -n -e 's/.*bundleID="\\([^"]*\\)".*/\\1/p' -e 's/.*"CFBundleIdentifier"="\\([^"]*\\)".*/\\1/p'; } 2>/dev/null`,
    "}",
    "notify() {",
    "  /usr/bin/osascript -e 'on run argv' -e 'display notification (item 2 of argv) with title (item 1 of argv)' -e 'end run' \"$1\" \"$2\"",
    "}",
    "wait_modifiers() {",
    `  /usr/bin/osascript -l JavaScript -e ${shQuote(`ObjC.import('CoreGraphics'); ${modifierWait}`)}`,
    "}",
  ];
}

/**
 * Stubs that print what would run to the script's original stdout (fd 3). The front app comes from
 * KS_DRY_FRONT: one bundle ID, or several separated by spaces for a front app that changes, where each
 * call takes the next one and the last one stays.
 */
function dryHelpers(): string[] {
  return [
    "dry() { printf '%s\\n' \"$*\" >&3; }",
    "fronts=${KS_DRY_FRONT-${target:-com.example.front}}",
    // front runs in a subshell, so the bundle IDs still to come are kept in a file.
    "front() {",
    '  [ -f "$err.front" ] && fronts=$(cat "$err.front")',
    "  set -- $fronts",
    "  printf '%s\\n' \"$1\"",
    '  [ "$#" -gt 1 ] && shift',
    '  printf \'%s \' "$@" >"$err.front"',
    "}",
    'notify() { dry notify "$1" "$2"; }',
    "wait_modifiers() { dry wait modifiers; }",
  ];
}

function stepLines(steps: Step[], options: ScriptOptions, dry: boolean): string[] {
  if (steps.length === 0) return ["  :"];
  return steps.map((step) => {
    switch (step.kind) {
      case "shell":
        return `  step /bin/sh -c ${shQuote(step.command)}`;
      case "open":
        return `  step ${dry ? "dry open" : "/usr/bin/open"} -b ${shQuote(step.bundleId)}`;
      case "keys": {
        const presses = shQuote(JSON.stringify(step.presses));
        return dry
          ? `  step dry keys ${presses}`
          : `  step /usr/bin/osascript -l JavaScript -e ${shQuote(options.jxaKeys)} ${presses}`;
      }
    }
  });
}

function seconds(ms: number): string {
  return String(Number.isFinite(ms) ? Math.max(0, ms) / 1000 : 0);
}

function polls(ms: number): number {
  return Math.max(1, Math.ceil(ms / pollMs));
}

/**
 * JXA that waits up to 1 s for the physical modifiers (⇧⌃⌥⌘) to come up, so one still held from the
 * action's own shortcut (⌃↵) doesn't combine with a synthetic press.
 */
const modifierWait = String.raw`for (let i = 0; i < 50 && ($.CGEventSourceFlagsState($.kCGEventSourceStateHIDSystemState) & 0x1e0000) !== 0; i++) delay(0.02);`;

/**
 * JXA that posts key presses as CGEvents; argv[0] is the KeyPress[] as JSON. Posting needs Accessibility
 * but, through CoreGraphics, no Apple Events and so no Automation. CGEventPost drops the events without
 * an error when it isn't allowed, so the program checks first and fails with the message System Events
 * gives. It waits for the physical modifiers to come up, and it uses a private event source, so the
 * flags are exactly ours.
 */
export const jxaKeys = String.raw`ObjC.import('CoreGraphics');
ObjC.bindFunction('CGPreflightPostEventAccess', ['bool', []]);
function run(argv) {
  if (!$.CGPreflightPostEventAccess()) throw new Error('Not allowed to send keystrokes (1002)');
  const presses = JSON.parse(argv[0]);
  ${modifierWait}
  const source = $.CGEventSourceCreate($.kCGEventSourceStatePrivate);
  for (const p of presses) {
    const down = $.CGEventCreateKeyboardEvent(source, p.code, true);
    $.CGEventSetFlags(down, p.flags);
    $.CGEventPost($.kCGHIDEventTap, down);
    delay(Math.max(p.holdMs, 10) / 1000);
    const up = $.CGEventCreateKeyboardEvent(source, p.code, false);
    $.CGEventSetFlags(up, p.flags);
    $.CGEventPost($.kCGHIDEventTap, up);
    delay(0.02);
  }
}`;
