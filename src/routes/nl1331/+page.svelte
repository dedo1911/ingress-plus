<script>
  import { SvelteMap } from 'svelte/reactivity'
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { browser } from '$app/env'
  import { toast } from '@zerodevx/svelte-toast'
  import { pb } from '#lib/pocketbase/index.js'
  import { authData } from '#lib/stores/index.js'
  import { featureFlags, featureFlagsLoaded } from '#lib/featureFlags.js'
  import Nl1331Card from './Nl1331Card.svelte'
  import Nl1331Modal from './Nl1331Modal.svelte'

  const { data } = $props()

  $effect(() => {
    if (browser && $featureFlagsLoaded && !$featureFlags.NL1331_TRACKER_ENABLED) {
      goto(resolve('/'))
    }
  })

  const isLoggedIn = $derived($authData.isValid === true)

  const normalizeStatus = (status) =>
    status === 'visited' || status === 'captured' ? status : 'none'
  const isVisitedStatus = (status) => status === 'visited' || status === 'captured'
  const isCapturedStatus = (status) => status === 'captured'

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

  // Base counts come from the SSR/navigation load; per-portal refreshes after a
  // save layer on top via countOverrides without copying load data into $state.
  const baseCounts = $derived(
    new Map(data.counts.map(c => [c.id, { visited: c.visited ?? 0, captured: c.captured ?? 0 }]))
  )
  const countOverrides = new SvelteMap()

  $effect(() => {
    // Drop stale overrides if the page data reloads.
    void data.counts
    countOverrides.clear()
  })

  const getPortalCounts = (portalId) =>
    countOverrides.get(portalId) ?? baseCounts.get(portalId) ?? { visited: 0, captured: 0 }

  const getGroupPublicCounts = (portals) => {
    let visited = 0
    let captured = 0
    for (const portal of portals) {
      const c = getPortalCounts(portal.id)
      visited += c.visited
      captured += c.captured
    }
    return { visited, captured }
  }

  // Per-user rows live only on the client: the server-side PocketBase client
  // has no user auth. Keyed by nl1331_portals record id (stored in the
  // `portal_name` relation field on `user_nl_visits`).
  const visitsByPortal = new SvelteMap()

  $effect(() => {
    if (!browser) return
    if (!$featureFlags.NL1331_TRACKER_ENABLED || $authData.isValid !== true) {
      visitsByPortal.clear()
      return
    }
    // Read through $authData so switching accounts or impersonating re-runs.
    const userId = $authData.record?.id ?? $authData.baseModel?.id ?? pb.authStore.record?.id
    if (!userId) {
      visitsByPortal.clear()
      return
    }

    let cancelled = false
    pb.collection('user_nl_visits')
      .getFullList({
        filter: pb.filter('user = {:id}', { id: userId })
      })
      .then(rows => {
        if (cancelled) return
        visitsByPortal.clear()
        for (const row of rows) {
          visitsByPortal.set(row.portal_name, row)
        }
      })
      .catch(err => {
        if (cancelled || err?.isAbort) return
        console.error('Failed to load user NL-1331 visits:', err)
        toast.push('Could not load your NL-1331 progress. Please try again later.', {
          classes: ['errorToast']
        })
      })

    return () => { cancelled = true }
  })

  const getGroupProgress = (portals) => {
    let visited = 0
    let captured = 0
    let keys = 0
    for (const portal of portals) {
      const visit = visitsByPortal.get(portal.id)
      if (!visit) continue
      if (isVisitedStatus(visit.interaction_status)) visited++
      if (isCapturedStatus(visit.interaction_status)) captured++
      keys += Number(visit.owned_keys) || 0
    }
    return { visited, captured, keys }
  }

  const overallTotals = $derived.by(() => {
    let visited = 0
    let captured = 0
    let keys = 0
    for (const portal of data.portals) {
      const visit = visitsByPortal.get(portal.id)
      if (!visit) continue
      if (isVisitedStatus(visit.interaction_status)) visited++
      if (isCapturedStatus(visit.interaction_status)) captured++
      keys += Number(visit.owned_keys) || 0
    }
    return { visited, captured, keys, total: data.portals.length }
  })

  // Serialize writes per portal so changing status and keys back-to-back on a
  // portal without an existing row can't race two creates against the unique
  // (user, portal_name) constraint.
  const saveQueue = Object.create(null)

  const persistPortalVisit = async (portalId, patch) => {
    const userId = pb.authStore.record?.id
    if (!userId) return false

    const existing = visitsByPortal.get(portalId)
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
        saved = await pb.collection('user_nl_visits').update(
          existing.id,
          { interaction_status: interactionStatus, owned_keys: ownedKeys },
          { requestKey: null }
        )
      } else {
        saved = await pb.collection('user_nl_visits').create(
          {
            user: userId,
            portal_name: portalId,
            interaction_status: interactionStatus,
            owned_keys: ownedKeys
          },
          { requestKey: null }
        )
      }

      if (pb.authStore.record?.id === userId) {
        visitsByPortal.set(portalId, saved)
      }
    } catch (err) {
      console.error('Failed to save NL-1331 visit:', err)
      toast.push('Could not save your NL-1331 progress. Please try again.', {
        classes: ['errorToast']
      })
      return false
    }

    // Refresh the public counts view for this portal. Uses getFirstListItem
    // (listRule) rather than getOne (viewRule) to match +page.js, and treats
    // 404 as 0/0 in case the view omits portals with no visits.
    try {
      const row = await pb.collection('nl1331_counts').getFirstListItem(
        pb.filter('id = {:id}', { id: portalId }),
        { requestKey: `nl1331-count-${portalId}` }
      )
      countOverrides.set(portalId, {
        visited: row.visited ?? 0,
        captured: row.captured ?? 0
      })
    } catch (err) {
      if (err?.status === 404) {
        countOverrides.set(portalId, { visited: 0, captured: 0 })
      } else if (!err?.isAbort) {
        console.error('Failed to refresh NL-1331 counts:', err)
      }
    }

    return true
  }

  const savePortalVisit = (portalId, patch) => {
    const prev = saveQueue[portalId] ?? Promise.resolve()
    const task = prev.then(() => persistPortalVisit(portalId, patch))
    const tail = task.catch(() => {})
    saveQueue[portalId] = tail
    tail.finally(() => {
      if (saveQueue[portalId] === tail) delete saveQueue[portalId]
    })
    return task
  }

  let selectedGroupName = $state(null)
  let showModal = $state(false)

  const selectedGroup = $derived(
    selectedGroupName ? groups.find(g => g.name === selectedGroupName) ?? null : null
  )

  const openGroup = (name) => {
    selectedGroupName = name
    showModal = true
  }

  $effect(() => {
    if (!showModal) selectedGroupName = null
  })
</script>

<svelte:head>
  <title>Ingress Plus &middot; NL-1331 Portal Tracker</title>
</svelte:head>

{#if $featureFlags.NL1331_TRACKER_ENABLED}
  <section class="page">
    <h1>NL-1331 Portal Tracker</h1>

    {#if isLoggedIn}
      <div class="totals" aria-label="Overall NL-1331 progress">
        <div class="stat">
          <span class="label">Portals Visited</span>
          <span class="value">{overallTotals.visited} / {overallTotals.total}</span>
        </div>
        <div class="stat">
          <span class="label">Portals Captured</span>
          <span class="value">{overallTotals.captured} / {overallTotals.total}</span>
        </div>
        <div class="stat">
          <span class="label">Keys Held</span>
          <span class="value">{overallTotals.keys}</span>
        </div>
      </div>
    {/if}

    <div class="grid">
      {#each groups as group (group.name)}
        <Nl1331Card
          {group}
          publicCounts={getGroupPublicCounts(group.portals)}
          progress={getGroupProgress(group.portals)}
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
      publicCounts={getGroupPublicCounts(selectedGroup.portals)}
      progress={getGroupProgress(selectedGroup.portals)}
      {visitsByPortal}
      {isLoggedIn}
      onSave={savePortalVisit}
    />
  {/if}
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
    flex-wrap: wrap;
    justify-content: center;
    gap: 1em 2em;
    background: rgba(14, 11, 28, 0.9);
    border: 3px double #5e5a75;
    border-radius: 8px;
    padding: 0.9em 1.5em;
    margin: 0 auto 1.5em;
    max-width: 720px;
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

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 1em;
  }
</style>
