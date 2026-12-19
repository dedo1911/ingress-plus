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

// Checks whether a persisted impersonation marker still matches the active
// site session. Prefer userId (survives username edits and accounts with no
// username) and fall back to username for markers saved before userId existed.
export const isImpersonatingCurrentSession = (state = readImpersonation()) => {
  if (!state || !pb.authStore.isValid) return false
  if (state.userId) return pb.authStore.record?.id === state.userId
  return pb.authStore.record?.username === state.username
}

// Ends an active impersonation session by reading the persisted prior session
// BEFORE touching pb.authStore — /admin's authStore.onChange listener wipes
// the marker as soon as the site session becomes invalid or mismatched, so
// clearing first would lose priorToken. Restores the admin's prior session
// (or clears pb.authStore if there wasn't one; Header.svelte's onChange then
// resets authData/ownedBadges) and removes the marker.
// Returns true if an active impersonation session was ended.
export const restoreImpersonation = () => {
  const state = readImpersonation()
  if (!state) return false
  if (!isImpersonatingCurrentSession(state)) {
    // Stale marker from an earlier abandoned impersonation: drop it rather
    // than restore someone else's prior session onto this browser.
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
