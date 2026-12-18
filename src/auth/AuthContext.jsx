import { useCallback, useEffect, useRef, useState } from 'react'
import API_BASE_URL from '../config/api'
import { AuthContext } from './context'

let currentUserRequest = null

function parseResponse(response) {
  return response.json().catch(() => ({}))
}

function requestCurrentUser() {
  if (!currentUserRequest) {
    currentUserRequest = fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      credentials: 'include',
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
        currentUserRequest = null
      })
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
    sessionRevision.current += 1
    lastCheckedAt.current = Date.now()
    setSession({ status: 'authenticated', user, error: '' })
  }, [])

  const logout = useCallback(async () => {
    const revision = ++sessionRevision.current
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      const result = await parseResponse(response)
      if (!response.ok || result.success !== true) {
        throw new Error('Unable to log out. Please try again.')
      }

      if (revision === sessionRevision.current) {
        lastCheckedAt.current = Date.now()
        setSession({ status: 'unauthenticated', user: null, error: '' })
      }
      return { success: true }
    } catch {
      if (revision === sessionRevision.current) {
        setSession((current) => ({
          ...current,
          status: current.user ? 'authenticated' : 'error',
          error: 'Unable to log out. Please try again.',
        }))
      }
      return { success: false, error: 'Unable to log out. Please try again.' }
    }
  }, [])

  useEffect(() => {
    let active = true
    requestCurrentUser()
      .then((user) => {
        lastCheckedAt.current = Date.now()
        if (active) {
          setSession({
            status: user ? 'authenticated' : 'unauthenticated',
            user,
            error: '',
          })
        }
      })
      .catch(() => {
        lastCheckedAt.current = Date.now()
        if (active) {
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
    return () => {
      active = false
      window.removeEventListener('focus', verifyAfterReturn)
    }
  }, [refreshSession])

  return (
    <AuthContext.Provider
      value={{
        ...session,
        refreshSession,
        setAuthenticatedUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
