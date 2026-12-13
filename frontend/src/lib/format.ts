export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${parseFloat((bytes / 1024 ** i).toFixed(1))} ${['B', 'KB', 'MB', 'GB'][i]}`
}

type Part = { code: boolean; text: string }

/** Models often emit curl unfenced: a `curl` line and its continuations are code too. */
function splitCurl(text: string): Part[] {
  const parts: Part[] = []
  let continues = false
  const push = (code: boolean, line: string) => {
    const last = parts[parts.length - 1]
    if (last?.code === code) last.text += `\n${line}`
    else parts.push({ code, text: line })
  }
  for (const line of text.split('\n')) {
    const code: boolean = /^\s*curl\s/.test(line) || (continues && /\S/.test(line))
    continues = code && /(\\|^\s*-.*)$/.test(line.trimEnd())
    // A trailing "(Document 3: file.pdf)" is a citation, not part of the command.
    const cite = code ? (line.match(/\s*\(Document \d+:[^)]*\)\.?\s*$/)?.[0] ?? '') : ''
    push(code, line.slice(0, line.length - cite.length))
    if (cite) push(false, cite.trim())
  }
  return parts
}

/** Splits ``` fenced blocks and curl commands out of an answer; an unclosed fence (mid-stream) is code. */
export function splitFences(text: string): Part[] {
  return text
    .split('```')
    .flatMap((part, i) =>
      i % 2 === 1 ? [{ code: true, text: part.replace(/^[\w-]*\n/, '').replace(/\n$/, '') }] : splitCurl(part),
    )
    .map((part) => (part.code ? part : { code: false, text: part.text.trim() }))
    .filter((part) => part.text)
}

/** Rejoins sentences that PDF extraction hard-wrapped and drops blank lines. Code and tables stay put. */
export function reflow(text: string): string {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .reduce((out, line) => {
      const prev = out.slice(out.lastIndexOf('\n') + 1)
      const wrapped = /^[a-z]/.test(line) && !/^curl\s/.test(line) && !/([.:\\{};]|\|.*)\s*$/.test(prev) && !/^\s*curl\s|\|/.test(prev)
      return out ? `${out}${wrapped ? ' ' : '\n'}${line}` : line
    }, '')
}

/** Highlighter ink for the n-th source of an answer (defined in styles/index.css). */
// Written out in full: Tailwind drops class names it can't find literally in source.
const INKS = ['ink-0', 'ink-1', 'ink-2', 'ink-3', 'ink-4']
export const inkClass = (n: number) => INKS[n % INKS.length]
