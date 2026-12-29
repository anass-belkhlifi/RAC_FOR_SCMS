export type Account = { name: string; email: string; role: 'CITIZEN' | 'REVIEWER' }
export type Session = { token: string; account: Account | null }
export type Dossier = {
  id: number
  subject: string
  city: string
  description: string
  status: 'PENDING' | 'REVIEW' | 'ROUTED'
  createdAt: string
  routedAt: string | null
  administration: string | null
  service: string | null
  complaintType: string | null
  provider: string | null
  model: string | null
  prediction: string | null
}
export type Ontology = Record<string, Record<string, string[]>>
export class ApiError extends Error {
  constructor(public status: number) {
    super(String(status))
  }
}
let csrf = ''
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const headers = new Headers()
  if (body !== undefined) {
    headers.set('X-CSRF-TOKEN', csrf)
    if (!(body instanceof URLSearchParams)) headers.set('Content-Type', 'application/json')
  }
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body instanceof URLSearchParams ? body : JSON.stringify(body),
  })
  if (!response.ok) throw new ApiError(response.status)
  if (response.status === 204 || response.status === 201) return undefined as T
  return response.json()
}
export async function getAccount() {
  const session = await api<Session>('session')
  csrf = session.token
  return session.account
}
