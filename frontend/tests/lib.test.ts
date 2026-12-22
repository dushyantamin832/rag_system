// Run: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reason } from '../src/features/dashboard/types.ts'
import { reflow, splitFences } from '../src/lib/format.ts'
import { readSse } from '../src/lib/sse.ts'

test('readSse handles split chunks, [DONE] and bad JSON', async () => {
  const chunks = ['data: {"type":"content","con', 'tent":"a"}\n\ndata: oops\n\n', 'data: {"type":"error"}\n\ndata: [DONE]\n\n']
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x)))
      c.close()
    },
  })
  const got = []
  for await (const m of readSse(stream)) got.push(m)
  assert.deepEqual(got, [{ type: 'content', content: 'a' }, { type: 'error' }])
})

test('splitFences treats an unclosed fence as code', () => {
  assert.deepEqual(splitFences('Run:\n```bash\nls'), [
    { code: false, text: 'Run:' },
    { code: true, text: 'ls' },
  ])
})

test('unfenced curl becomes code, verbatim, with its continuations', () => {
  assert.deepEqual(splitFences('Use this:\n\ncurl -X POST url \\\n  -H "a: b"\n\nThen retry.'), [
    { code: false, text: 'Use this:' },
    { code: true, text: 'curl -X POST url \\\n  -H "a: b"' },
    { code: false, text: 'Then retry.' },
  ])
})

test('reflow joins wrapped sentences but not headings or commands', () => {
  assert.equal(reflow('a portal from\nwhich users read.\n\n1. Token\ncurl x\nnext'), 'a portal from which users read.\n1. Token\ncurl x\nnext')
})

test('a citation after a curl command stays out of the code', () => {
  assert.deepEqual(splitFences('curl -d "x" (Document 3: a.pdf)'), [
    { code: true, text: 'curl -d "x"' },
    { code: false, text: '(Document 3: a.pdf)' },
  ])
})

test('reason puts guardrail categories in plain words', () => {
  assert.deepEqual(['off_topic', 'pii', null].map(reason), ['Off topic', 'Personal info', 'Unknown'])
})
