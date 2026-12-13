// Run: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitFences } from '../src/lib/format.ts'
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
