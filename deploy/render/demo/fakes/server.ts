/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const policies = [
  {
    id: 'hotel',
    text: 'ACME covers hotel stays up to $200 per night before taxes. Get written manager approval before booking a higher rate.',
  },
  {
    id: 'nda',
    text: 'ACME requires Legal to approve every NDA before signature. Only an authorized signer may sign it.',
  },
  {
    id: 'contract',
    text: 'Send contracts to ACME Legal for review before making a commitment. Only an authorized signer may sign a contract.',
  },
  {
    id: 'expense',
    text: 'Submit expenses to ACME Finance within 30 days. Include an itemized receipt and the business purpose.',
  },
  {
    id: 'travel',
    text: 'Get manager approval before booking business travel. ACME reimburses economy fares and local transit.',
  },
]
const handbook = {
  id: 'handbook',
  text: 'The ACME handbook covers business travel, hotel limits, expenses, contracts and NDAs. Ask about one of these topics for details.',
}

/** Return the complete SSE response for one policy excerpt, including citations and usage. */
const chatStream = (query: string) => {
  const words = query.toLowerCase().split(/\W+/)
  const { id, text } = policies.find(({ id }) => words.includes(id) || words.includes(`${id}s`)) ?? handbook
  const file = { id, name: `ACME-${id}.txt` }
  const answer = `${text} [1]`
  const input = 1200 + 4 * query.length
  const output = 4 * answer.length
  const usage = {
    input_tokens: input,
    input_tokens_details: { cached_tokens: 0 },
    output_tokens: output,
    output_tokens_details: { reasoning_tokens: 0 },
    total_tokens: input + output,
  }
  const frames = [
    { type: 'delta', delta: { text } },
    { type: 'delta', delta: { text: ' [1]' } },
    {
      type: 'result',
      result: {
        answers: [{ answer, files: [file], meta: { _references: [{ document_position: 1, document_id: id }] } }],
        documents: [{ id, content: text, score: 1, file }],
      },
    },
    {
      query_id: crypto.randomUUID(),
      type: 'delta',
      finish_reason: 'stop',
      delta: {
        text: '',
        meta: { type: 'response.completed', response: { model: 'acme-policy', status: 'completed', usage } },
      },
    },
  ]
  const events = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')
  return new Response(`${events}data: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })
}

/** Serve the ACME policy pipeline for the demo. */
export const startFakes = (port = Number(process.env.PORT ?? 10000)) =>
  Bun.serve({
    hostname: '0.0.0.0',
    port,
    routes: {
      '/health': { GET: () => new Response('ok') },
      '/haystack/api/v1/workspaces/:ws/search_sessions': {
        POST: () => Response.json({ search_session_id: crypto.randomUUID() }),
      },
      '/haystack/api/v1/workspaces/:ws/pipelines/:name/chat-stream': {
        POST: async (request) => {
          const query = await readQuery(request)
          return query ? chatStream(query) : new Response('Expected a query', { status: 400 })
        },
      },
      '/haystack/api/v1/workspaces/:ws/files/:id': {
        GET: ({ params }) => {
          const policy = [...policies, handbook].find(({ id }) => id === params.id)
          return policy ? new Response(policy.text) : new Response(null, { status: 404 })
        },
      },
    },
    fetch: () => new Response(null, { status: 404 }),
  })

/** Reject malformed JSON and empty prompts at the HTTP boundary. */
const readQuery = async (request: Request) => {
  try {
    const { query }: { query: string } = await request.json()
    return query.trim() ? query : null
  } catch {
    return null
  }
}

if (import.meta.main) startFakes()
