<script>
  import { SvelteMap } from 'svelte/reactivity'
  import { browser } from '$app/env'
  import { toast } from '@zerodevx/svelte-toast'
  import { pb } from '#lib/pocketbase/index.js'
  import { authData } from '#lib/stores/index.js'
  import {
    normalizeStatus,
    isVisitedStatus,
    isCapturedStatus,
    maxStatus
  } from '#lib/nl1331.js'
  import Nl1331Card from './Nl1331Card.svelte'
  import Nl1331Modal from './Nl1331Modal.svelte'

  const { data } = $props()

  const isLoggedIn = $derived($authData.isValid === true)

  // Group portals by portal_name and sort naturally: "NL-1331" first, then A..Z.
  const groups = $derived.by(() => {
    const byName = Object.create(null)
    for (const portal of data.portals) {
      const name = portal.portal_name
      byName[name] ??= []
      byName[name].push(portal)
    }

    return Object.entries(byName)
      .map(([name, portals]) => {
        const sortedPortals = [...portals].sort((a, b) =>
          (a.portal_guid || '').localeCompare(b.portal_guid || '')
        )
        const imagePortal = sortedPortals.find(p => p.portal_image) ?? sortedPortals[0]
        return { name, portals: sortedPortals, imagePortal }
      })
      .sort((a, b) => {
        if (a.name === 'NL-1331') return -1
        if (b.name === 'NL-1331') return 1
        return a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })
      })
  })

  // Base counts come from the SSR/navigation load; post-save refreshes layer
  // on top via overrides without copying load data into $state.
  const basePortalCounts = $derived(
    new Map(data.counts.map(c => [c.id, { visited: c.visited ?? 0, captured: c.captured ?? 0 }]))
  )
  const portalCountOverrides = new SvelteMap()

  const baseLetterCounts = $derived(
    new Map(data.letterCounts.map(c => [c.letter, { visited: c.visited ?? 0, captured: c.captured ?? 0 }]))
  )
  const letterCountOverrides = new SvelteMap()

  $effect(() => {
    // Drop stale overrides if the page data reloads.
    void data.counts
    portalCountOverrides.clear()
  })

  $effect(() => {
    void data.letterCounts
    letterCountOverrides.clear()
  })

  const getPortalCounts = (portalId) =>
    portalCountOverrides.get(portalId) ?? basePortalCounts.get(portalId) ?? { visited: 0, captured: 0 }

  const getLetterCounts = (letter) =>
    letterCountOverrides.get(letter) ?? baseLetterCounts.get(letter) ?? { visited: 0, captured: 0 }

  // Per-user rows live only on the client: the server-side PocketBase client
  // has no user auth.
  // - visitsByPortal is keyed by nl1331_portals record id (`portal_name` field).
  // - lettersByName is keyed by letter string (`letter` field, e.g. "NL-1331S").
  const visitsByPortal = new SvelteMap()
  const lettersByName = new SvelteMap()
  // Guards modal inputs until the initial per-user fetch resolves so an early
  // click on an SSR-rendered card can't send `create` for an existing row and
  // collide with the unique index.
  let userRowsLoaded = $state(false)

  $effect(() => {
    if (!browser) return
    // Clear immediately before fetching so switching accounts or impersonating
    // never exposes or lets the new user edit the previous user's rows.
    visitsByPortal.clear()
    lettersByName.clear()
    userRowsLoaded = false

    if ($authData.isValid !== true) return

    // Read through $authData so switching accounts or impersonating re-runs.
    const userId = $authData.record?.id ?? $authData.baseModel?.id ?? pb.authStore.record?.id
    if (!userId) return

    let cancelled = false
    const filter = pb.filter('user = {:id}', { id: userId })
    Promise.all([
      pb.collection('user_nl_visits').getFullList({ filter }),
      pb.collection('user_nl_letters').getFullList({ filter })
    ])
      .then(([visitRows, letterRows]) => {
        if (cancelled) return
        for (const row of visitRows) {
          visitsByPortal.set(row.portal_name, row)
        }
        for (const row of letterRows) {
          lettersByName.set(row.letter, row)
        }
        userRowsLoaded = true
      })
      .catch(err => {
        if (cancelled || err?.isAbort) return
        console.error('Failed to load user NL-1331 progress:', err)
        toast.push('Could not load your NL-1331 progress. Please try again later.', {
          classes: ['errorToast']
        })
      })

    return () => { cancelled = true }
  })

  const getGroupProgress = (group) => {
    const letterRecord = lettersByName.get(group.name)
    const letterStatus = normalizeStatus(letterRecord?.interaction_status)
    const letterKeys = Number(letterRecord?.owned_keys) || 0

    let portalsVisited = 0
    let portalsCaptured = 0
    let portalKeys = 0
    for (const portal of group.portals) {
      const visit = visitsByPortal.get(portal.id)
      if (!visit) continue
      if (isVisitedStatus(visit.interaction_status)) portalsVisited++
      if (isCapturedStatus(visit.interaction_status)) portalsCaptured++
      portalKeys += Number(visit.owned_keys) || 0
    }

    // Effective letter status is the highest of the letter-level choice and
    // any individual portal of that letter (captured > visited > none).
    const portalFloor = portalsCaptured > 0
      ? 'captured'
      : portalsVisited > 0
        ? 'visited'
        : 'none'
    const effectiveStatus = maxStatus(letterStatus, portalFloor)

    return {
      letterStatus,
      portalFloor,
      effectiveStatus,
      portalsVisited,
      portalsCaptured,
      letterKeys,
      portalKeys,
      totalKeys: letterKeys + portalKeys
    }
  }

  const overallTotals = $derived.by(() => {
    let lettersVisited = 0
    let lettersCaptured = 0
    let portalsVisited = 0
    let portalsCaptured = 0
    let totalKeys = 0
    for (const group of groups) {
      const p = getGroupProgress(group)
      if (isVisitedStatus(p.effectiveStatus)) lettersVisited++
      if (isCapturedStatus(p.effectiveStatus)) lettersCaptured++
      portalsVisited += p.portalsVisited
      portalsCaptured += p.portalsCaptured
      totalKeys += p.totalKeys
    }
    return {
      lettersVisited,
      lettersCaptured,
      totalLetters: groups.length,
      portalsVisited,
      portalsCaptured,
      totalPortals: data.portals.length,
      totalKeys
    }
  })

  // Serialize writes per (collection, key) so changing status and keys
  // back-to-back on a row that doesn't exist yet can't race two creates
  // against the collection's unique constraint.
  const saveQueue = Object.create(null)

  const enqueueSave = (queueKey, fn) => {
    const prev = saveQueue[queueKey] ?? Promise.resolve()
    const task = prev.then(fn)
    const tail = task.catch(() => {})
    saveQueue[queueKey] = tail
    tail.finally(() => {
      if (saveQueue[queueKey] === tail) delete saveQueue[queueKey]
    })
    return task
  }

  // Uses getFirstListItem (listRule) rather than getOne (viewRule) to match
  // +page.js, and treats 404 as 0/0 in case the view omits rows with no visits.
  const refreshCountRow = async ({ collection, filter, requestKey, overrides, key }) => {
    try {
      const row = await pb.collection(collection).getFirstListItem(filter, { requestKey })
      overrides.set(key, {
        visited: row.visited ?? 0,
        captured: row.captured ?? 0
      })
    } catch (err) {
      if (err?.status === 404) {
        overrides.set(key, { visited: 0, captured: 0 })
      } else if (!err?.isAbort) {
        console.error(`Failed to refresh ${collection}:`, err)
      }
    }
  }

  const refreshPortalCounts = (portalId) =>
    refreshCountRow({
      collection: 'nl1331_counts',
      filter: pb.filter('id = {:id}', { id: portalId }),
      requestKey: `nl1331-count-${portalId}`,
      overrides: portalCountOverrides,
      key: portalId
    })

  const refreshLetterCounts = (letter) =>
    refreshCountRow({
      collection: 'nl1331_letter_counts',
      filter: pb.filter('letter = {:letter}', { letter }),
      requestKey: `nl1331-letter-count-${letter}`,
      overrides: letterCountOverrides,
      key: letter
    })

  const persistUserRecord = async ({ collection, keyField, keyValue, store, patch }) => {
    const userId = pb.authStore.record?.id
    if (!userId || !userRowsLoaded) return false

    const existing = store.get(keyValue)
    const interactionStatus = patch.interaction_status !== undefined
      ? normalizeStatus(patch.interaction_status)
      : normalizeStatus(existing?.interaction_status)
    const ownedKeys = patch.owned_keys !== undefined
      ? patch.owned_keys
      : (existing?.owned_keys ?? 0)

    try {
      let saved
      if (existing) {
        // Omit `user` on update: the collection's updateRule only allows `user`
        // when it equals the auth id, and omitting it preserves the owner.
        saved = await pb.collection(collection).update(
          existing.id,
          { interaction_status: interactionStatus, owned_keys: ownedKeys },
          { requestKey: null }
        )
      } else {
        saved = await pb.collection(collection).create(
          {
            user: userId,
            [keyField]: keyValue,
            interaction_status: interactionStatus,
            owned_keys: ownedKeys
          },
          { requestKey: null }
        )
      }

      if (pb.authStore.record?.id === userId) {
        store.set(keyValue, saved)
      }
      return true
    } catch (err) {
      console.error(`Failed to save ${collection}:`, err)
      toast.push('Could not save your NL-1331 progress. Please try again.', {
        classes: ['errorToast']
      })
      return false
    }
  }

  const saveLetter = (letter, patch) =>
    enqueueSave(`user_nl_letters:${letter}`, async () => {
      const ok = await persistUserRecord({
        collection: 'user_nl_letters',
        keyField: 'letter',
        keyValue: letter,
        store: lettersByName,
        patch
      })
      if (ok) await refreshLetterCounts(letter)
      return ok
    })

  const savePortalVisit = (portalId, letter, patch) =>
    enqueueSave(`user_nl_visits:${portalId}`, async () => {
      const ok = await persistUserRecord({
        collection: 'user_nl_visits',
        keyField: 'portal_name',
        keyValue: portalId,
        store: visitsByPortal,
        patch
      })
      if (ok) {
        await Promise.all([
          refreshPortalCounts(portalId),
          refreshLetterCounts(letter)
        ])
      }
      return ok
    })

  let selectedGroupName = $state(null)
  let showModal = $state(false)

  const selectedGroup = $derived(
    showModal && selectedGroupName
      ? groups.find(g => g.name === selectedGroupName) ?? null
      : null
  )

  const openGroup = (name) => {
    selectedGroupName = name
    showModal = true
  }
</script>

<svelte:head>
  <title>Ingress Plus &middot; NL-1331 Portal Tracker</title>
</svelte:head>

<section class="page">
  <h1>NL-1331 Portal Tracker</h1>

  {#if isLoggedIn}
    <div class="totals" aria-label="Overall NL-1331 progress">
      <div class="totals-primary">
        <div class="stat">
          <span class="label">Vans Visited</span>
          <span class="value">{overallTotals.lettersVisited} / {overallTotals.totalLetters}</span>
        </div>
        <div class="stat">
          <span class="label">Vans Captured</span>
          <span class="value">{overallTotals.lettersCaptured} / {overallTotals.totalLetters}</span>
        </div>
        <div class="stat">
          <span class="label">Keys Held</span>
          <span class="value">{overallTotals.totalKeys}</span>
        </div>
      </div>
      <p class="totals-secondary">
        Individual Portals visited: {overallTotals.portalsVisited} / {overallTotals.totalPortals}
        &middot; captured: {overallTotals.portalsCaptured} / {overallTotals.totalPortals}
      </p>
    </div>
  {/if}

  <div class="grid">
    {#each groups as group (group.name)}
      <Nl1331Card
        {group}
        publicCounts={getLetterCounts(group.name)}
        progress={getGroupProgress(group)}
        {isLoggedIn}
        onOpen={() => openGroup(group.name)}
      />
    {/each}
  </div>
</section>

<!-- Mounted only while open, matching Badge.svelte so idle modals don't keep
     active subscriptions in the background. -->
{#if selectedGroup}
  <Nl1331Modal
    bind:showModal
    group={selectedGroup}
    {getPortalCounts}
    letterCounts={getLetterCounts(selectedGroup.name)}
    progress={getGroupProgress(selectedGroup)}
    {visitsByPortal}
    {isLoggedIn}
    {userRowsLoaded}
    onSaveLetter={saveLetter}
    onSavePortal={savePortalVisit}
  />
{/if}

<style>
  .page {
    max-width: 1200px;
    margin: 0 auto;
    padding: 0 1em 2em;
  }
  h1 {
    text-shadow: 0 0 10px black;
    color: #fff;
  }

  .totals {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6em;
    background: rgba(14, 11, 28, 0.9);
    border: 3px double #5e5a75;
    border-radius: 8px;
    padding: 0.9em 1.5em;
    margin: 0 auto 1.5em;
    max-width: 720px;
  }
  .totals-primary {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 1em 2em;
  }
  .stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2em;
  }
  .stat .label {
    font-size: 0.85em;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: rgba(255, 255, 255, 0.65);
  }
  .stat .value {
    font-size: 1.35em;
    font-weight: bold;
    color: #fff;
  }
  .totals-secondary {
    margin: 0;
    font-size: 0.85em;
    color: rgba(255, 255, 255, 0.65);
    text-align: center;
  }

  .grid {
    display: grid;
    /* Cap at 4 columns inside the 1200px container (matching /badges et al.) so
       cards stay ~288px wide at 1280/1440/1920px and fit all three progress
       counters on one line; narrower breakpoints step down to 3 and 2 columns. */
    grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
    gap: 1em;
  }

  @media (max-width: 900px) {
    .page {
      padding: 0 0.75em 2em;
    }
    .grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.75em;
    }
  }

  @media (max-width: 599px) {
    .page {
      padding: 0 0.5em 1.5em;
    }
    .totals {
      padding: 0.75em 0.9em;
      gap: 0.5em;
    }
    .totals-primary {
      gap: 0.65em 1.25em;
    }
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.5em;
    }
  }
</style>
