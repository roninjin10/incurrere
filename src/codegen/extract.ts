import { readFile } from 'node:fs/promises'

export interface CommandMetadata {
  description?: string
  aliases?: string[]
  isDefault?: boolean
}

type TokenKind = 'identifier' | 'punctuation' | 'string' | 'template' | 'regex'

interface Token {
  kind: TokenKind
  text: string
  value?: string
}

function isIdentifierStart(character: string | undefined): boolean {
  return character !== undefined && /[A-Za-z_$]/.test(character)
}

function isIdentifierPart(character: string | undefined): boolean {
  return character !== undefined && /[A-Za-z0-9_$]/.test(character)
}

function isHex(value: string, length?: number): boolean {
  return (length === undefined || value.length === length) && /^[0-9A-Fa-f]+$/.test(value)
}

function decodeEscape(source: string, slash: number): { next: number; value: string } | undefined {
  const escaped = source[slash + 1]
  if (escaped === undefined) return undefined

  const simple: Record<string, string> = {
    b: '\b',
    f: '\f',
    n: '\n',
    r: '\r',
    t: '\t',
    v: '\v',
    '0': '\0',
  }

  if (escaped in simple) return { next: slash + 2, value: simple[escaped] ?? '' }
  if (escaped === '\n') return { next: slash + 2, value: '' }
  if (escaped === '\r')
    return { next: source[slash + 2] === '\n' ? slash + 3 : slash + 2, value: '' }

  if (escaped === 'x') {
    const digits = source.slice(slash + 2, slash + 4)
    if (!isHex(digits, 2)) return undefined
    return { next: slash + 4, value: String.fromCodePoint(Number.parseInt(digits, 16)) }
  }

  if (escaped === 'u') {
    if (source[slash + 2] === '{') {
      const end = source.indexOf('}', slash + 3)
      if (end === -1) return undefined
      const digits = source.slice(slash + 3, end)
      const codePoint = Number.parseInt(digits, 16)
      if (!isHex(digits) || codePoint > 0x10ffff) return undefined
      return { next: end + 1, value: String.fromCodePoint(codePoint) }
    }

    const digits = source.slice(slash + 2, slash + 6)
    if (!isHex(digits, 4)) return undefined
    return { next: slash + 6, value: String.fromCharCode(Number.parseInt(digits, 16)) }
  }

  return { next: slash + 2, value: escaped }
}

function readQuotedString(
  source: string,
  start: number,
  quote: "'" | '"',
): { next: number; value?: string } {
  let cursor = start + 1
  let value = ''
  let valid = true

  while (cursor < source.length) {
    const character = source[cursor]
    if (character === quote) return { next: cursor + 1, value: valid ? value : undefined }
    if (character === '\n' || character === '\r') return { next: cursor + 1 }

    if (character === '\\') {
      const escape = decodeEscape(source, cursor)
      if (!escape) {
        valid = false
        cursor += 2
      } else {
        value += escape.value
        cursor = escape.next
      }
      continue
    }

    value += character
    cursor++
  }

  return { next: cursor }
}

function skipLineComment(source: string, start: number): number {
  const end = source.indexOf('\n', start + 2)
  return end === -1 ? source.length : end + 1
}

function skipBlockComment(source: string, start: number): number {
  const end = source.indexOf('*/', start + 2)
  return end === -1 ? source.length : end + 2
}

function skipRegex(source: string, start: number): number {
  let cursor = start + 1
  let inCharacterClass = false

  while (cursor < source.length) {
    const character = source[cursor]
    if (character === '\\') {
      cursor += 2
      continue
    }
    if (character === '[') inCharacterClass = true
    else if (character === ']') inCharacterClass = false
    else if (character === '/' && !inCharacterClass) {
      cursor++
      while (/[A-Za-z]/.test(source[cursor] ?? '')) cursor++
      return cursor
    } else if (character === '\n' || character === '\r') {
      return cursor
    }
    cursor++
  }

  return cursor
}

function skipTemplateExpression(source: string, start: number): number {
  let cursor = start
  let depth = 1

  while (cursor < source.length && depth > 0) {
    const character = source[cursor]
    const next = source[cursor + 1]

    if (character === "'" || character === '"') {
      cursor = readQuotedString(source, cursor, character).next
      continue
    }
    if (character === '`') {
      cursor = readTemplate(source, cursor).next
      continue
    }
    if (character === '/' && next === '/') {
      cursor = skipLineComment(source, cursor)
      continue
    }
    if (character === '/' && next === '*') {
      cursor = skipBlockComment(source, cursor)
      continue
    }
    if (character === '{') depth++
    else if (character === '}') depth--
    cursor++
  }

  return cursor
}

function readTemplate(source: string, start: number): { next: number; value?: string } {
  let cursor = start + 1
  let value = ''
  let isStatic = true

  while (cursor < source.length) {
    const character = source[cursor]
    if (character === '`') return { next: cursor + 1, value: isStatic ? value : undefined }

    if (character === '\\') {
      const escape = decodeEscape(source, cursor)
      if (!escape) {
        isStatic = false
        cursor += 2
      } else {
        value += escape.value
        cursor = escape.next
      }
      continue
    }

    if (character === '$' && source[cursor + 1] === '{') {
      isStatic = false
      cursor = skipTemplateExpression(source, cursor + 2)
      continue
    }

    value += character
    cursor++
  }

  return { next: cursor }
}

function canStartRegex(previous: Token | undefined): boolean {
  if (!previous) return true
  if (previous.kind === 'identifier')
    return ['case', 'delete', 'return', 'throw', 'typeof', 'void', 'yield'].includes(previous.text)
  if (previous.kind !== 'punctuation') return false
  return ['(', '[', '{', '=', ':', ',', ';', '!', '?', '&', '|', '+', '-', '*', '%', '<', '>'].includes(
    previous.text,
  )
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let cursor = 0

  while (cursor < source.length) {
    const character = source[cursor]
    const next = source[cursor + 1]

    if (/\s/.test(character ?? '')) {
      cursor++
      continue
    }
    if (character === '/' && next === '/') {
      cursor = skipLineComment(source, cursor)
      continue
    }
    if (character === '/' && next === '*') {
      cursor = skipBlockComment(source, cursor)
      continue
    }
    if (character === "'" || character === '"') {
      const result = readQuotedString(source, cursor, character)
      tokens.push({
        kind: 'string',
        text: source.slice(cursor, result.next),
        value: result.value,
      })
      cursor = result.next
      continue
    }
    if (character === '`') {
      const result = readTemplate(source, cursor)
      tokens.push({
        kind: 'template',
        text: source.slice(cursor, result.next),
        value: result.value,
      })
      cursor = result.next
      continue
    }
    if (character === '/' && canStartRegex(tokens.at(-1))) {
      const end = skipRegex(source, cursor)
      tokens.push({ kind: 'regex', text: source.slice(cursor, end) })
      cursor = end
      continue
    }
    if (isIdentifierStart(character)) {
      let end = cursor + 1
      while (isIdentifierPart(source[end])) end++
      tokens.push({ kind: 'identifier', text: source.slice(cursor, end) })
      cursor = end
      continue
    }

    tokens.push({ kind: 'punctuation', text: character ?? '' })
    cursor++
  }

  return tokens
}

function findConfigObject(tokens: Token[]): number {
  for (let index = 0; index < tokens.length; index++) {
    if (
      tokens[index]?.text !== 'export' ||
      tokens[index + 1]?.text !== 'const' ||
      tokens[index + 2]?.text !== 'Command'
    )
      continue

    let cursor = index + 3
    while (cursor < tokens.length && tokens[cursor]?.text !== '=' && tokens[cursor]?.text !== ';')
      cursor++
    if (tokens[cursor]?.text !== '=') continue

    cursor++
    if (tokens[cursor]?.text !== 'createCommand') continue
    while (cursor < tokens.length && tokens[cursor]?.text !== '(' && tokens[cursor]?.text !== ';')
      cursor++
    if (tokens[cursor]?.text !== '(' || tokens[cursor + 1]?.text !== '{') continue
    return cursor + 1
  }

  return -1
}

function findValueEnd(tokens: Token[], start: number): number {
  let depth = 0

  for (let index = start; index < tokens.length; index++) {
    const text = tokens[index]?.text
    if (text === '(' || text === '[' || text === '{') depth++
    else if (text === ')' || text === ']') depth--
    else if (text === '}') {
      if (depth === 0) return index
      depth--
    } else if (text === ',' && depth === 0) {
      return index
    }
  }

  return tokens.length
}

function readAliases(tokens: Token[]): string[] | undefined {
  if (tokens[0]?.text !== '[') return undefined

  const aliases: string[] = []
  let cursor = 1
  while (cursor < tokens.length) {
    if (tokens[cursor]?.text === ']')
      return cursor === tokens.length - 1 ? aliases : undefined
    const token = tokens[cursor]
    if (token?.kind !== 'string' && token?.kind !== 'template') return undefined
    if (token.value === undefined) return undefined
    aliases.push(token.value)
    cursor++

    if (tokens[cursor]?.text === ']')
      return cursor === tokens.length - 1 ? aliases : undefined
    if (tokens[cursor]?.text !== ',') return undefined
    cursor++
  }

  return undefined
}

export function extractCommandMetadata(source: string): CommandMetadata {
  const tokens = tokenize(source)
  const objectStart = findConfigObject(tokens)
  if (objectStart === -1) return {}

  const metadata: CommandMetadata = {}
  let cursor = objectStart + 1

  while (cursor < tokens.length && tokens[cursor]?.text !== '}') {
    if (tokens[cursor]?.text === ',') {
      cursor++
      continue
    }

    const key = tokens[cursor]
    const colon = tokens[cursor + 1]
    if (
      (key?.kind !== 'identifier' && key?.kind !== 'string') ||
      key.value === undefined && key.kind === 'string' ||
      colon?.text !== ':'
    ) {
      const end = findValueEnd(tokens, cursor)
      cursor = tokens[end]?.text === ',' ? end + 1 : end
      continue
    }

    const propertyName = key.kind === 'identifier' ? key.text : key.value
    const valueStart = cursor + 2
    const valueEnd = findValueEnd(tokens, valueStart)
    const value = tokens.slice(valueStart, valueEnd)
    const literal = value[0]

    if (
      propertyName === 'description' &&
      value.length === 1 &&
      (literal?.kind === 'string' || literal?.kind === 'template') &&
      literal.value !== undefined
    )
      metadata.description = literal.value
    else if (propertyName === 'aliases') {
      const aliases = readAliases(value)
      if (aliases) metadata.aliases = aliases
    } else if (
      propertyName === 'isDefault' &&
      value.length === 1 &&
      (literal?.text === 'true' || literal?.text === 'false')
    )
      metadata.isDefault = literal.text === 'true'

    cursor = tokens[valueEnd]?.text === ',' ? valueEnd + 1 : valueEnd
  }

  return metadata
}

export async function extractCommandMetadataFromFile(filePath: string): Promise<CommandMetadata> {
  return extractCommandMetadata(await readFile(filePath, 'utf8'))
}

export const extractMetadata = extractCommandMetadata
