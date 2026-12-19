import { browser } from '$app/env'
import { pb } from '#lib/pocketbase/index.js'
import { authData } from '#lib/stores/index.js'
import { refreshOwnedBadges } from '#lib/badges.js'

// Persisted (not just in-memory) so the "currently impersonating" state and
// the way back to the admin's own account survive navigating away to browse
// as the impersonated user, and page reloads.
export const IMPERSONATION_STORAGE_KEY = 'ip_impersonation_prior_session'

export const readImpersonation = () => {
  if (!browser) return null
  try {
    const raw = localStorage.getItem(IMPERSONATION_STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export const writeImpersonation = (state) => {
  if (!browser) return
  if (state) {
    localStorage.setItem(IMPERSONATION_STORAGE_KEY, JSON.stringify(state))
  } else {
    localStorage.removeItem(IMPERSONATION_STORAGE_KEY)
  }
}

// Matches a marker against the current pb.authStore.record without checking
// token expiry. Prefer userId (survives username edits and accounts with no
// username) and fall back to username for markers saved before userId existed.
const matchesImpersonationRecord = (state) => {
  if (!state || !pb.authStore.record) return false
  if (state.userId) return pb.authStore.record.id === state.userId
  return pb.authStore.record.username === state.username
}

// Strict check for /admin's stale-marker listener: requires an unexpired site
// session matching the marker so an expired or logged-out session drops the
// banner.
export const isImpersonatingCurrentSession = (state = readImpersonation()) =>
  Boolean(state && pb.authStore.isValid && matchesImpersonationRecord(state))

// Ends an active impersonation session by reading the persisted prior session
// BEFORE touching pb.authStore — /admin's authStore.onChange listener wipes
// the marker as soon as the site session becomes invalid or mismatched, so
// clearing first would lose priorToken. Matches pb.authStore.record without
// requiring pb.authStore.isValid so "Stop Impersonating" still restores the
// admin's prior session after the 30-minute impersonation token expires;
// validity is checked only on the restored prior token. Accepts /admin's
// in-memory impersonation state as a fallback if the storage marker is gone.
// Returns true if an impersonation session was handled.
export const restoreImpersonation = (fallbackState = null) => {
  const state = readImpersonation() || fallbackState
  if (!state) return false
  const recordMismatch = pb.authStore.record && !matchesImpersonationRecord(state)
  const missingRecord = !pb.authStore.record && !fallbackState
  if (recordMismatch || missingRecord) {
    // Stale marker from an earlier abandoned impersonation (another user
    // signed in, or nobody is signed in): drop it rather than restore
    // someone else's prior session onto this browser.
    writeImpersonation(null)
    return false
  }
  if (state.priorToken) {
    pb.authStore.save(state.priorToken, state.priorRecord)
    if (pb.authStore.isValid) {
      authData.set(pb.authStore)
      refreshOwnedBadges().catch(() => {})
    } else {
      pb.authStore.clear()
    }
  } else {
    pb.authStore.clear()
  }
  writeImpersonation(null)
  return true
}
