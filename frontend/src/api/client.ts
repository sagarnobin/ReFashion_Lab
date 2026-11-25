import { useSession } from '../state/session'
import { ApiError, messageFromDetail } from './errors'

export { ApiError } from './errors'

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

type Body = unknown

async function request<T>(method: string, path: string, body?: Body): Promise<T> {
  const token = useSession.getState().token
  const headers: Record<string, string> = { Accept: 'application/json' }
  let payload: BodyInit | undefined
  if (body instanceof FormData) {
    payload = body // the browser sets the multipart boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: payload })
  } catch {
    throw new ApiError(0, "The station isn't answering. Check the connection and try again.")
  }

  const text = await res.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }

  if (!res.ok) {
    const detail = data && typeof data === 'object' && 'detail' in data ? data.detail : data
    if (res.status === 401 && token) {
      // The token expired or a reset ended every session.
      useSession.getState().signOut('expired')
    }
    throw new ApiError(res.status, messageFromDetail(detail, `Request failed (${res.status})`), detail)
  }

  if (data && typeof data === 'object' && 'session_cleared' in data && data.session_cleared === true) {
    // POST /api/lab/reset: every session is gone, including this one.
    useSession.getState().signOut('reset')
  }
  return data as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: Body) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: Body) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
}
