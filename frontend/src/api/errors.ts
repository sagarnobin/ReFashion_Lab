export class ApiError extends Error {
  readonly status: number
  readonly detail: unknown

  constructor(status: number, message: string, detail?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

type ValidationItem = { loc?: (string | number)[]; msg?: string }

/** Turn FastAPI's `detail` (a string, {message}, or a list of validation errors) into one readable line. */
export function messageFromDetail(detail: unknown, fallback: string): string {
  if (typeof detail === 'string' && detail) return detail
  if (detail && typeof detail === 'object' && 'message' in detail && typeof detail.message === 'string') {
    return detail.message
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as ValidationItem
    const field = first.loc?.filter((p) => p !== 'body').at(-1)
    const msg = (first.msg ?? '').replace(/^Value error, /, '')
    return field ? `${String(field)}: ${msg}` : msg || fallback
  }
  return fallback
}

/** Field name → message, for showing 422 errors next to inputs. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !Array.isArray(err.detail)) return {}
  const out: Record<string, string> = {}
  for (const item of err.detail as ValidationItem[]) {
    const field = item.loc?.filter((p) => p !== 'body').at(-1)
    if (field !== undefined && item.msg && !(String(field) in out)) out[String(field)] = item.msg
  }
  return out
}
