/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AGENT_METHODS, type PromptResponse } from '@agentclientprotocol/sdk'
import { afterAll, expect, test } from 'bun:test'
import { HaystackAcpServer } from '@/haystack/acp-server'
import { extractReferences, parseHaystackSseStream } from '@/haystack/sse-parser'
import { startFakes } from '../../../deploy/render/demo/fakes/server'
import { realFetch } from './real-fetch'

const server = startFakes(0)
const origin = `http://127.0.0.1:${server.port}`
const baseUrl = `${origin}/haystack`
const workspaceUrl = `${baseUrl}/api/v1/workspaces/acme`

afterAll(() => server.stop(true))

test('reports health and leaves the agent route unavailable', async () => {
  const health = await realFetch(`${origin}/health`)
  expect(health.status).toBe(200)
  expect(await health.text()).toBe('ok')
  expect((await realFetch(`${origin}/acp`)).status).toBe(404)
})

test('rejects missing and blank queries', async () => {
  for (const body of [{}, { query: '   ' }]) {
    const response = await realFetch(`${workspaceUrl}/pipelines/policy/chat-stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    expect(response.status).toBe(400)
  }
})

test('returns 404 for an unknown policy file', async () => {
  expect((await realFetch(`${workspaceUrl}/files/nope`)).status).toBe(404)
})

test.each([
  ['What is the hotel limit for business travel?', '$200'],
  ['Travel', 'economy'],
  ['Expenses', '30 days'],
  ['Standard contracts', 'review'],
  ['Can I sign an NDA without Legal?', 'Legal to approve'],
  ['Where should I start?', 'handbook'],
])('streams a cited policy and usage for %s', async (query, keyword) => {
  const response = await realFetch(`${workspaceUrl}/pipelines/policy/chat-stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  expect(response.headers.get('content-type')).toContain('text/event-stream')
  const events = await Array.fromAsync(parseHaystackSseStream(response.body!))
  const text = events
    .filter((event) => event.type === 'delta')
    .map((event) => event.text)
    .join('')
  expect(text).toContain(keyword)
  expect(text).toContain('[1]')
  const result = events.find((event) => event.type === 'result')!.result
  expect(result.answers[0].answer).toBe(text)
  const [reference] = extractReferences(result)
  expect(reference.position).toBe(1)
  expect(result.answers[0].files[0].id).toBe(reference.fileId)
  const file = await realFetch(`${workspaceUrl}/files/${reference.fileId}`)
  expect(file.headers.get('content-type')).toContain('text/plain')
  expect(await file.text()).toBe(result.documents[0].content)
  expect(events.at(-2)).toMatchObject({
    type: 'delta',
    text: '',
    usage: { input_tokens: 1200 + 4 * query.length, output_tokens: 4 * text.length },
  })
  expect(events.at(-1)?.type).toBe('done')
})

test('reports separate usage for both prompts in one session', async () => {
  const results: PromptResponse[] = []
  const agent = new HaystackAcpServer({
    userId: 'demo',
    pipelineId: 'policy',
    pipelineName: 'policy',
    upstream: { baseUrl, workspace: 'acme', apiKey: null },
    deps: { fetchFn: realFetch, generateSessionId: () => 'session', persistentSearchSessions: new Map() },
    send: (payload) => {
      const message = JSON.parse(payload)
      if (message.id > 1) {
        results.push(message.result)
      }
    },
  })
  await agent.handleMessage(JSON.stringify({ jsonrpc: '2.0', id: 1, method: AGENT_METHODS.session_new }))
  for (const [index, text] of ['Travel', 'What is the travel policy?'].entries()) {
    await agent.handleMessage(
      JSON.stringify({
        jsonrpc: '2.0',
        id: index + 2,
        method: AGENT_METHODS.session_prompt,
        params: { sessionId: 'session', prompt: [{ type: 'text', text }] },
      }),
    )
    const result = results[index]
    expect(result.stopReason).toBe('end_turn')
    expect(result.usage).toMatchObject({ inputTokens: 1200 + 4 * text.length, cachedReadTokens: 0 })
    expect(result.usage?.outputTokens).toBeGreaterThan(0)
  }
  expect(results).toHaveLength(2)
})
