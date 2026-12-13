export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${parseFloat((bytes / 1024 ** i).toFixed(1))} ${['B', 'KB', 'MB', 'GB'][i]}`
}

/** Splits ``` fenced blocks out of an answer; an unclosed fence (mid-stream) is code. */
export function splitFences(text: string): { code: boolean; text: string }[] {
  return text
    .split('```')
    .map((part, i) => {
      const code = i % 2 === 1
      return { code, text: code ? part.replace(/^[\w-]*\n/, '').replace(/\n$/, '') : part.trim() }
    })
    .filter((part) => part.text)
}

/** Highlighter ink for the n-th source of an answer (defined in styles/index.css). */
// Written out in full: Tailwind drops class names it can't find literally in source.
const INKS = ['ink-0', 'ink-1', 'ink-2', 'ink-3', 'ink-4']
export const inkClass = (n: number) => INKS[n % INKS.length]
