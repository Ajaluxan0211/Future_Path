import { useCallback, useEffect, useRef, useState } from 'react'
import API_BASE_URL from '../config/api'
import { AuthContext } from './context'

let currentUserRequest = null
const SESSION_CHANNEL_NAME = 'futurepath-auth-session'
let sessionBroadcastChannel = null

function broadcastSessionInvalidation() {
  if (typeof BroadcastChannel === 'undefined') return
  try {
    sessionBroadcastChannel ||= new BroadcastChannel(SESSION_CHANNEL_NAME)
    sessionBroadcastChannel.postMessage({ type: 'session-invalidated' })
  } catch {
    // Local session invalidation remains authoritative if cross-tab messaging is unavailable.
  }
}

function parseResponse(response) {
  return response.json().catch(() => ({}))
}

function requestCurrentUser() {
  if (!currentUserRequest) {
    const request = fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const result = await parseResponse(response)
        if (response.status === 401) return null
        if (!response.ok || result.success !== true || !result.user) {
          throw new Error('Could not verify the current session.')
        }
        return result.user
      })
      .finally(() => {
        if (currentUserRequest === request) currentUserRequest = null
      })
    currentUserRequest = request
  }

  return currentUserRequest
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState({
    status: 'loading',
    user: null,
    error: '',
  })
  const sessionRevision = useRef(0)
  const lastCheckedAt = useRef(0)

  const refreshSession = useCallback(async ({ silent = false } = {}) => {
    const revision = sessionRevision.current
    if (!silent) {
      setSession((current) => ({
        ...current,
        status: current.user ? 'authenticated' : 'loading',
        error: '',
      }))
    }

    try {
      const user = await requestCurrentUser()
      lastCheckedAt.current = Date.now()
      if (revision !== sessionRevision.current) return false
      setSession({
        status: user ? 'authenticated' : 'unauthenticated',
        user,
        error: '',
      })
      return Boolean(user)
    } catch {
      lastCheckedAt.current = Date.now()
      if (revision === sessionRevision.current) {
        setSession({
          status: 'error',
          user: null,
          error: 'Could not verify your session. Check your connection and retry.',
        })
      }
      return false
    }
  }, [])

  const setAuthenticatedUser = useCallback((user) => {
    currentUserRequest = null
    sessionRevision.current += 1
    lastCheckedAt.current = Date.now()
    setSession({ status: 'authenticated', user, error: '' })
  }, [])

  const invalidateSession = useCallback(({ broadcast = true } = {}) => {
    sessionRevision.current += 1
    currentUserRequest = null
    lastCheckedAt.current = Date.now()
    setSession({ status: 'unauthenticated', user: null, error: '' })
    if (broadcast) broadcastSessionInvalidation()
  }, [])

  const logout = useCallback(async () => {
    const revision = ++sessionRevision.current
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })
      const result = await parseResponse(response)
      if (!response.ok || result.success !== true) {
        throw new Error('Unable to log out on all devices. Please try again.')
      }

      if (revision === sessionRevision.current) {
        invalidateSession()
      }
      return { success: true, allSessionsInvalidated: result.allSessionsInvalidated === true }
    } catch {
      if (revision === sessionRevision.current) {
        setSession((current) => ({
          ...current,
          status: current.user ? 'authenticated' : 'error',
          error: 'Unable to log out on all devices. Please try again.',
        }))
      }
      return { success: false, error: 'Unable to log out on all devices. Please try again.' }
    }
  }, [invalidateSession])

  useEffect(() => {
    let active = true
    const revision = sessionRevision.current
    requestCurrentUser()
      .then((user) => {
        lastCheckedAt.current = Date.now()
        if (active && revision === sessionRevision.current) {
          setSession({
            status: user ? 'authenticated' : 'unauthenticated',
            user,
            error: '',
          })
        }
      })
      .catch(() => {
        lastCheckedAt.current = Date.now()
        if (active && revision === sessionRevision.current) {
          setSession({
            status: 'error',
            user: null,
            error: 'Could not verify your session. Check your connection and retry.',
          })
        }
      })

    const verifyAfterReturn = () => {
      if (Date.now() - lastCheckedAt.current > 5 * 60 * 1000) {
        refreshSession({ silent: true })
      }
    }
    window.addEventListener('focus', verifyAfterReturn)
    const channel = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(SESSION_CHANNEL_NAME)
      : null
    const onSessionMessage = (event) => {
      if (event.data?.type === 'session-invalidated') invalidateSession({ broadcast: false })
    }
    channel?.addEventListener('message', onSessionMessage)
    return () => {
      active = false
      window.removeEventListener('focus', verifyAfterReturn)
      channel?.removeEventListener('message', onSessionMessage)
      channel?.close()
    }
  }, [invalidateSession, refreshSession])

  return (
    <AuthContext.Provider
      value={{
        ...session,
        refreshSession,
        setAuthenticatedUser,
        invalidateSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
