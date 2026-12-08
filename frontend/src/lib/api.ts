const configuredApiUrl = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL
const apiBaseUrl = configuredApiUrl?.replace(/\/$/, '') || '/api'

interface ApiResponse<T> {
  success: boolean
  data?: T
  message?: string
  requestId?: string
}

async function readApiResponse<T>(response: Response): Promise<ApiResponse<T> | undefined> {
  try {
    return await response.json() as ApiResponse<T>
  } catch {
    return undefined
  }
}

function getApiErrorMessage<T>(response: Response, payload?: ApiResponse<T>): string {
  const message = payload?.message || `Request failed (${response.status}).`
  const requestId = payload?.requestId ?? response.headers.get('X-Request-ID')
  if (response.status >= 500 && requestId) {
    return `${message} (Reference ID: ${requestId})`
  }
  return message
}

export async function apiRequest<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
  })

  const payload = await readApiResponse<T>(response)
  if (!response.ok || !payload?.success || payload.data === undefined) {
    throw new Error(getApiErrorMessage(response, payload))
  }

  return payload.data
}

export async function apiRequestWithoutData(
  path: string,
  accessToken: string,
  options: RequestInit = {},
): Promise<void> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
  })

  const payload = await readApiResponse<never>(response)
  if (!response.ok || !payload?.success) {
    throw new Error(getApiErrorMessage(response, payload))
  }
}
