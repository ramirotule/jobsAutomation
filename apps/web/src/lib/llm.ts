// ============================================================
// Minimal text-generation helper over the providers a user can configure
// in Perfil → Tokens. Returns the raw model text; callers parse it.
// ============================================================

import { GoogleGenerativeAI } from '@google/generative-ai'

export type LlmProvider = 'gemini' | 'openai' | 'anthropic'

export interface LlmCredentials {
  provider: LlmProvider
  apiKey: string
}

/** Picks the provider and key from a search_profiles row, or null if none is set. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resolveLlmCredentials(searchProfile: any): LlmCredentials | null {
  const provider = searchProfile?.llm_provider as LlmProvider | undefined
  if (!provider || !['gemini', 'openai', 'anthropic'].includes(provider)) return null
  const apiKey = (searchProfile[`${provider}_key`] || searchProfile.llm_api_key || '').trim()
  return apiKey ? { provider, apiKey } : null
}

export async function generateText({ provider, apiKey }: LlmCredentials, prompt: string): Promise<string> {
  if (provider === 'gemini') {
    const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({ model: 'gemini-2.0-flash-lite' })
    return (await model.generateContent(prompt)).response.text()
  }

  if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }] }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error?.message ?? `OpenAI error ${res.status}`)
    return data.choices[0].message.content
  }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error?.message ?? `Anthropic error ${res.status}`)
  return data.content[0].text
}

/** Parses a JSON object out of model text, tolerating markdown code fences. */
export function parseJsonReply<T>(text: string): T {
  const clean = text.replace(/```json|```/g, '').trim()
  const start = clean.indexOf('{')
  const end = clean.lastIndexOf('}')
  return JSON.parse(start >= 0 && end > start ? clean.slice(start, end + 1) : clean)
}
