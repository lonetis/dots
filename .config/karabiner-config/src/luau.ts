// Reads and writes the data of a Luau table literal, for OmniWM's settings.luau.
// OmniWM writes the settings as one literal assigned to a local (`local settings: OmniWMSettings = { … }`, returned at the end) and edits values in place when a setting changes.
// Each top-level field of that literal can be read when its value is a literal (strings, numbers, booleans, tables) and replaced by a value formatted the way OmniWM formats it: keys sorted, four-space indents, a comma after every entry.
// Everything outside the replaced value stays as it was, byte for byte.
//
// Fields are told apart by brackets and separators, so a top-level value must not be a function literal: its body can hold separators outside any bracket.

export type LuauValue = string | number | boolean | LuauValue[] | LuauTable
export type LuauTable = { [key: string]: LuauValue }

type Token = {
  kind: 'name' | 'string' | 'number' | 'symbol' | 'other' | 'eof'
  text: string
  value?: string | number
  start: number
  end: number
}

type Field = { key: string; valueStart: number; valueEnd: number }

type Table = { tokens: Token[]; close: number; fields: Field[] }

const reservedWords = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in',
  'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while',
])

/** Symbols longer than one character, longest first, so `==` isn't read as two `=`. */
const symbols = ['...', '..=', '//=', '==', '~=', '<=', '>=', '..', '::', '->', '//', '+=', '-=', '*=', '/=', '%=', '^=']

const namePattern = /[A-Za-z_][A-Za-z0-9_]*/y
const numberPattern = /0[xX][0-9a-fA-F_]+|0[bB][01_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?/y
const longBracketPattern = /\[(=*)\[/y

function lineOf(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length
}

function fail(source: string, offset: number, message: string): never {
  throw new Error(`line ${lineOf(source, offset)}: ${message}`)
}

function matchAt(pattern: RegExp, source: string, offset: number): RegExpExecArray | null {
  pattern.lastIndex = offset
  return pattern.exec(source)
}

/** The end and content of a long bracket (`[[…]]`, `[==[…]==]`) starting at `offset`, if one starts there. */
function skipLongBracket(source: string, offset: number): { end: number; content: string } | undefined {
  const open = matchAt(longBracketPattern, source, offset)
  if (!open) return undefined
  const closing = `]${open[1]}]`
  const contentStart = offset + open[0].length
  const close = source.indexOf(closing, contentStart)
  if (close < 0) fail(source, offset, 'unterminated long string or comment')
  return { end: close + closing.length, content: source.slice(contentStart, close).replace(/^\r?\n/, '') }
}

/**
 * Reads the quoted string starting at `start`.
 * Luau strings are bytes, so escapes like \195\132 make up one UTF-8 character together.
 */
function readQuotedString(source: string, start: number): { end: number; value: string } {
  const quote = source[start]
  const bytes: number[] = []
  const pushText = (text: string) => bytes.push(...Buffer.from(text, 'utf-8'))
  const simpleEscapes: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', '\\': '\\', '"': '"', "'": "'", '\n': '\n' }
  let i = start + 1
  for (;;) {
    const char = source[i]
    if (char === undefined || char === '\n') fail(source, start, 'unterminated string')
    if (char === quote) return { end: i + 1, value: Buffer.from(bytes).toString('utf-8') }
    if (char !== '\\') {
      const codePoint = String.fromCodePoint(source.codePointAt(i)!)
      pushText(codePoint)
      i += codePoint.length
      continue
    }
    const escape = source[i + 1] ?? ''
    if (escape in simpleEscapes) {
      pushText(simpleEscapes[escape]!)
      i += 2
    } else if (escape === 'x') {
      const hex = /^[0-9a-fA-F]{2}/.exec(source.slice(i + 2))
      if (!hex) fail(source, i, 'invalid \\x escape')
      bytes.push(parseInt(hex[0], 16))
      i += 4
    } else if (escape === 'u') {
      const hex = /^\{([0-9a-fA-F]+)\}/.exec(source.slice(i + 2))
      if (!hex) fail(source, i, 'invalid \\u escape')
      pushText(String.fromCodePoint(parseInt(hex[1]!, 16)))
      i += 2 + hex[0].length
    } else if (escape === 'z') {
      i += 2
      while (/\s/.test(source[i] ?? '')) i++
    } else if (/\d/.test(escape)) {
      const digits = /^\d{1,3}/.exec(source.slice(i + 1))![0]
      const byte = Number(digits)
      if (byte > 255) fail(source, i, 'invalid decimal escape')
      bytes.push(byte)
      i += 1 + digits.length
    } else {
      fail(source, i, `invalid escape "\\${escape}"`)
    }
  }
}

/**
 * The end of the interpolated string starting at `start`.
 * Interpolated strings can't be literal values, so only their end matters.
 */
function skipInterpolatedString(source: string, start: number): number {
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === '\\') i++
    else if (source[i] === '`') return i + 1
  }
  fail(source, start, 'unterminated interpolated string')
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const char = source[i]!
    if (/\s/.test(char)) {
      i++
      continue
    }
    const start = i
    const push = (kind: Token['kind'], end: number, value?: string | number) => {
      tokens.push({ kind, text: source.slice(start, end), value, start, end })
      i = end
    }

    if (source.startsWith('--', i)) {
      const long = skipLongBracket(source, i + 2)
      const lineEnd = source.indexOf('\n', i)
      i = long?.end ?? (lineEnd < 0 ? source.length : lineEnd)
      continue
    }
    if (char === '"' || char === "'") {
      const { end, value } = readQuotedString(source, i)
      push('string', end, value)
      continue
    }
    if (char === '`') {
      push('other', skipInterpolatedString(source, i))
      continue
    }
    const long = skipLongBracket(source, i)
    if (long) {
      push('string', long.end, long.content)
      continue
    }
    const number = matchAt(numberPattern, source, i)
    if (number) {
      push('number', i + number[0].length, Number(number[0].replaceAll('_', '')))
      continue
    }
    const name = matchAt(namePattern, source, i)
    if (name) {
      push('name', i + name[0].length)
      continue
    }
    const symbol = symbols.find((candidate) => source.startsWith(candidate, i)) ?? char
    push('symbol', i + symbol.length)
  }
  tokens.push({ kind: 'eof', text: '', start: source.length, end: source.length })
  return tokens
}

function isSymbol(token: Token | undefined, ...texts: string[]): boolean {
  return token?.kind === 'symbol' && texts.includes(token.text)
}

function isOpening(token: Token): boolean {
  return isSymbol(token, '{', '(', '[')
}

function isClosing(token: Token): boolean {
  return isSymbol(token, '}', ')', ']')
}

/** Finds the table literal that `local <variable> = { … }` assigns, and its top-level fields. */
function findTable(source: string, variable: string): Table {
  const tokens = tokenize(source)
  let i = tokens.findIndex((token, k) => token.kind === 'name' && token.text === variable && tokens[k - 1]?.text === 'local')
  if (i < 0) throw new Error(`no "local ${variable} = { … }" found`)

  // Skip the type annotation, which can hold brackets and `=` of its own.
  let depth = 0
  for (i++; !(depth === 0 && isSymbol(tokens[i], '=')); i++) {
    if (tokens[i]!.kind === 'eof') fail(source, source.length, `"local ${variable}" is never assigned`)
    if (isOpening(tokens[i]!)) depth++
    if (isClosing(tokens[i]!)) depth--
  }
  i++
  if (!isSymbol(tokens[i], '{')) fail(source, tokens[i]!.start, `"${variable}" isn't assigned a table literal`)

  const fields: Field[] = []
  let entry = i + 1
  while (!isSymbol(tokens[entry], '}')) {
    const named = tokens[entry]!.kind === 'name' && isSymbol(tokens[entry + 1], '=')
    const valueStart = named ? entry + 2 : entry
    let end = valueStart
    for (let nesting = 0; ; end++) {
      const token = tokens[end]!
      if (token.kind === 'eof') fail(source, tokens[i]!.start, `the "${variable}" table is never closed`)
      if (nesting === 0 && isSymbol(token, ',', ';', '}')) break
      if (isOpening(token)) nesting++
      if (isClosing(token)) nesting--
    }
    if (end === valueStart) fail(source, tokens[end]!.start, 'expected a value')
    if (named) fields.push({ key: tokens[entry]!.text, valueStart, valueEnd: end })
    entry = isSymbol(tokens[end], '}') ? end : end + 1
  }
  return { tokens, close: entry, fields }
}

function parseValue(source: string, tokens: Token[], i: number): [LuauValue, number] {
  const token = tokens[i]!
  if (token.kind === 'string' || token.kind === 'number') return [token.value!, i + 1]
  if (isSymbol(token, '-') && tokens[i + 1]?.kind === 'number') return [-(tokens[i + 1]!.value as number), i + 2]
  if (token.kind === 'name' && (token.text === 'true' || token.text === 'false')) return [token.text === 'true', i + 1]
  if (isSymbol(token, '{')) return parseTable(source, tokens, i + 1)
  fail(source, token.start, `expected a literal value, found "${token.text}"`)
}

/**
 * Parses a table constructor from just after its `{`.
 * An empty table becomes an empty list.
 */
function parseTable(source: string, tokens: Token[], i: number): [LuauValue, number] {
  const list: LuauValue[] = []
  const record: LuauTable = {}
  while (!isSymbol(tokens[i], '}')) {
    let key: string | undefined
    if (tokens[i]!.kind === 'name' && isSymbol(tokens[i + 1], '=')) {
      key = tokens[i]!.text
      i += 2
    } else if (isSymbol(tokens[i], '[') && tokens[i + 1]?.kind === 'string' && isSymbol(tokens[i + 2], ']') && isSymbol(tokens[i + 3], '=')) {
      key = tokens[i + 1]!.value as string
      i += 4
    }
    const keyToken = tokens[i]!
    const [value, next] = parseValue(source, tokens, i)
    i = next
    if (key === undefined) {
      list.push(value)
    } else {
      if (Object.hasOwn(record, key)) fail(source, keyToken.start, `duplicate key "${key}"`)
      record[key] = value
    }
    if (isSymbol(tokens[i], ',', ';')) i++
    else if (!isSymbol(tokens[i], '}')) fail(source, tokens[i]!.start, `expected "," or "}", found "${tokens[i]!.text}"`)
  }
  const keyCount = Object.keys(record).length
  if (list.length > 0 && keyCount > 0) fail(source, tokens[i]!.start, 'table mixes list entries and keys')
  return [keyCount > 0 ? record : list, i + 1]
}

function formatString(value: string): string {
  const escapes: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' }
  const escaped = value.replace(/[\\"\n\r\t\x00-\x1f\x7f]/g, (char) => escapes[char] ?? `\\${String(char.charCodeAt(0)).padStart(3, '0')}`)
  return `"${escaped}"`
}

function formatKey(key: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && !reservedWords.has(key) ? key : `[${formatString(key)}]`
}

const indent = '    '

/** Formats `value` in OmniWM's layout, for a field nested `depth` tables deep. */
function formatValue(value: LuauValue, depth: number): string {
  if (typeof value === 'string') return formatString(value)
  if (typeof value === 'boolean') return String(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`cannot write the number ${value}`)
    return String(value)
  }
  const entries = Array.isArray(value)
    ? value.map((item) => formatValue(item, depth + 1))
    : Object.keys(value)
        .sort()
        .map((key) => `${formatKey(key)} = ${formatValue(value[key]!, depth + 1)}`)
  if (entries.length === 0) return '{}'
  const inner = indent.repeat(depth + 1)
  return `{\n${entries.map((entry) => `${inner}${entry},\n`).join('')}${indent.repeat(depth)}}`
}

/** Formats a value on its own, for a Luau module that returns it. */
export function formatLuau(value: LuauValue): string {
  return formatValue(value, 0)
}

function isTable(value: LuauValue | undefined): value is LuauTable {
  return typeof value === 'object' && !Array.isArray(value)
}

/** The value of the field `key` of the table that `local <variable>` holds, or undefined when it's missing. */
function readField(source: string, variable: string, key: string): LuauValue | undefined {
  const { tokens, fields } = findTable(source, variable)
  const field = fields.find((candidate) => candidate.key === key)
  if (!field) return undefined
  const [value, end] = parseValue(source, tokens, field.valueStart)
  if (end !== field.valueEnd) fail(source, tokens[end]!.start, `"${key}" is not a literal value`)
  return value
}

/** Reads a field that holds a list of tables, which may be missing. */
export function readTableList(source: string, variable: string, key: string): LuauTable[] {
  const value = readField(source, variable, key)
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every(isTable)) throw new Error(`"${key}" is not a list of tables`)
  return value
}

/** Replaces the value of the field `key`, or adds the field at the end of the table when it's missing. */
export function replaceField(source: string, variable: string, key: string, value: LuauValue): string {
  const { tokens, close, fields } = findTable(source, variable)
  const text = formatValue(value, 1)
  const field = fields.find((candidate) => candidate.key === key)
  if (field) {
    return source.slice(0, tokens[field.valueStart]!.start) + text + source.slice(tokens[field.valueEnd - 1]!.end)
  }
  const last = tokens[close - 1]!
  const separator = isSymbol(last, ',', ';', '{') ? '' : ','
  return `${source.slice(0, last.end)}${separator}\n${indent}${formatKey(key)} = ${text},${source.slice(last.end)}`
}
