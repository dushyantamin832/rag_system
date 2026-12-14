import { splitFences } from '../lib/format'

/** An answer's text, with code and curl commands set as code. */
export default function AnswerText({ text }: { text: string }) {
  return splitFences(text).map((part, i) =>
    part.code ? (
      <pre key={i} className="whitespace-pre-wrap break-words rounded-md bg-muted p-4 font-mono text-sm">
        {part.text}
      </pre>
    ) : (
      <p key={i} className="max-w-[68ch] whitespace-pre-wrap break-words text-base leading-[1.7] text-foreground/90">
        {part.text}
      </p>
    ),
  )
}
