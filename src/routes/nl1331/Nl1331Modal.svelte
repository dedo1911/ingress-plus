<script>
  import { onDestroy } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import { pb } from '#lib/pocketbase/index.js'
  import Modal from '#lib/components/Modal.svelte'

  const KEY_DEBOUNCE_MS = 500

  let {
    showModal = $bindable(),
    group,
    getPortalCounts,
    publicCounts,
    progress,
    visitsByPortal,
    isLoggedIn,
    onSave
  } = $props()

  const normalizeStatus = (status) =>
    status === 'visited' || status === 'captured' ? status : 'none'

  const portalCount = $derived(group.portals.length)
  const imageUrl = $derived(
    group.imagePortal?.portal_image
      ? pb.files.getURL(group.imagePortal, group.imagePortal.portal_image, { thumb: '256x256' })
      : '/images/events/nl1331.png'
  )

  // Optimistic per-portal drafts while a change is debouncing or in flight.
  // Keeping these in SvelteMaps ensures Svelte sees the transition back to
  // the committed value when a save fails and reverts the control.
  const draftStatus = new SvelteMap()
  const draftKeys = new SvelteMap()

  // Internal non-reactive tracking for debounce timers and uncommitted edits.
  const keyTimers = Object.create(null)
  const dirtyKeys = Object.create(null)

  // Validate the raw string strictly so negative numbers, decimals, empty
  // values, and scientific notation ("1e2") all trigger immediate feedback.
  const isValidKeysRaw = (raw) => {
    const trimmed = String(raw ?? '').trim()
    return /^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed))
  }

  const isKeysInvalid = (portalId) =>
    draftKeys.has(portalId) && !isValidKeysRaw(draftKeys.get(portalId))

  const getStatusValue = (portalId) =>
    draftStatus.get(portalId) ?? normalizeStatus(visitsByPortal.get(portalId)?.interaction_status)

  const getKeysValue = (portalId) =>
    draftKeys.has(portalId)
      ? draftKeys.get(portalId)
      : String(visitsByPortal.get(portalId)?.owned_keys ?? 0)

  const handleStatusChange = async (portalId, event) => {
    const selectEl = event.currentTarget
    const next = selectEl.value
    draftStatus.set(portalId, next)

    const ok = await onSave(portalId, { interaction_status: next })
    if (draftStatus.get(portalId) === next) {
      draftStatus.delete(portalId)
      if (!ok) {
        // Explicitly restore the DOM value in case the failure settled before
        // Svelte flushed the optimistic draft.
        selectEl.value = normalizeStatus(visitsByPortal.get(portalId)?.interaction_status)
      }
    }
  }

  const commitKeys = async (portalId, revertIfInvalid) => {
    if (!dirtyKeys[portalId]) {
      if (revertIfInvalid) draftKeys.delete(portalId)
      return
    }

    const raw = String(draftKeys.get(portalId) ?? '').trim()
    const committed = visitsByPortal.get(portalId)?.owned_keys ?? 0

    if (!isValidKeysRaw(raw)) {
      if (revertIfInvalid) {
        delete dirtyKeys[portalId]
        draftKeys.delete(portalId)
      }
      return
    }

    const parsed = Number(raw)

    // Clear dirty before awaiting so a blur followed closely by modal close
    // doesn't trigger a duplicate save for the same value.
    delete dirtyKeys[portalId]

    if (parsed === committed) {
      if (revertIfInvalid) draftKeys.delete(portalId)
      return
    }

    const sentRaw = draftKeys.get(portalId)
    await onSave(portalId, { owned_keys: parsed })
    // Drop the draft unless the agent typed another value while saving.
    // On success this reveals the saved number; on failure it reverts to the
    // last committed count.
    if (!dirtyKeys[portalId] && draftKeys.get(portalId) === sentRaw) {
      draftKeys.delete(portalId)
    }
  }

  const handleKeysInput = (portalId, event) => {
    draftKeys.set(portalId, event.currentTarget.value)
    dirtyKeys[portalId] = true
    clearTimeout(keyTimers[portalId])
    keyTimers[portalId] = setTimeout(() => {
      delete keyTimers[portalId]
      commitKeys(portalId, false)
    }, KEY_DEBOUNCE_MS)
  }

  const handleKeysBlur = (portalId, event) => {
    if (keyTimers[portalId]) {
      clearTimeout(keyTimers[portalId])
      delete keyTimers[portalId]
    }
    commitKeys(portalId, true)
    // Browsers report value === "" for badInput (e.g. "1e") on type="number";
    // re-assigning the committed value clears any lingering unparseable text.
    if (event?.currentTarget?.validity?.badInput) {
      event.currentTarget.value = String(visitsByPortal.get(portalId)?.owned_keys ?? 0)
    }
  }

  const handleKeysKeydown = (portalId, event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      handleKeysBlur(portalId, event)
    }
  }

  // Flush any debounced key edits if the modal closes via Escape before the
  // timer fires (onSave lives in the parent page so the write still completes).
  onDestroy(() => {
    for (const portalId of Object.keys(keyTimers)) {
      clearTimeout(keyTimers[portalId])
      delete keyTimers[portalId]
    }
    for (const portalId of Object.keys(dirtyKeys)) {
      commitKeys(portalId, true)
    }
  })
</script>

<Modal bind:showModal>
  <section class="modal-card">
    <header class="modal-header">
      <img
        src={imageUrl}
        alt={group.name}
        class="portal-image"
        onerror={(e) => { e.currentTarget.src = '/images/events/nl1331.png' }}
      />
      <div class="header-text">
        <h2>{group.name}</h2>
        <p class="subtitle">
          {portalCount} unique {portalCount === 1 ? 'portal' : 'portals'} with this name
        </p>
        <p class="public-summary">
          {publicCounts.visited} {publicCounts.visited === 1 ? 'agent' : 'agents'} visited / {publicCounts.captured} captured
        </p>
        {#if isLoggedIn}
          <div class="user-summary">
            <span>Visited: <b>{progress.visited}/{portalCount}</b></span>
            <span>Captured: <b>{progress.captured}/{portalCount}</b></span>
            <span>Keys: <b>{progress.keys}</b></span>
          </div>
        {:else}
          <p class="login-hint">Log in to track your visits, captures, and keys.</p>
        {/if}
      </div>
    </header>

    <hr />

    <!-- Only the portal list scrolls so the header and Done button stay
         reachable on smaller viewports (e.g. NL-1331S with 10 portals). -->
    <ul class="portal-list">
      {#each group.portals as portal (portal.id)}
        {@const counts = getPortalCounts(portal.id)}
        {@const keysInvalid = isKeysInvalid(portal.id)}
        <li class="portal-row">
          <div class="portal-meta">
            <code class="guid">{portal.portal_guid}</code>
            <span class="row-counts">
              {counts.visited} {counts.visited === 1 ? 'agent' : 'agents'} visited / {counts.captured} captured
            </span>
          </div>

          {#if isLoggedIn}
            <div class="portal-controls-wrap">
              <div class="portal-controls">
                <select
                  aria-label="Visit status for {portal.portal_guid}"
                  value={getStatusValue(portal.id)}
                  onchange={(e) => handleStatusChange(portal.id, e)}
                >
                  <option value="none">Not Visited</option>
                  <option value="visited">Visited</option>
                  <option value="captured">Captured</option>
                </select>

                <label class="keys-input">
                  <span>Keys</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputmode="numeric"
                    aria-label="Keys held for {portal.portal_guid}"
                    aria-invalid={keysInvalid ? 'true' : undefined}
                    aria-describedby={keysInvalid ? `keys-error-${portal.id}` : undefined}
                    class:invalid={keysInvalid}
                    value={getKeysValue(portal.id)}
                    oninput={(e) => handleKeysInput(portal.id, e)}
                    onblur={(e) => handleKeysBlur(portal.id, e)}
                    onkeydown={(e) => handleKeysKeydown(portal.id, e)}
                  />
                </label>
              </div>
              {#if keysInvalid}
                <span class="keys-error" id="keys-error-{portal.id}" role="alert">
                  Enter a whole number (0 or more)
                </span>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>

    <div class="modal-footer">
      <button type="button" class="cta" onclick={() => (showModal = false)}>Done</button>
    </div>
  </section>
</Modal>

<style>
  .modal-card {
    width: min(760px, 92vw);
    box-sizing: border-box;
    background: rgba(14, 11, 28, 0.95);
    color: #9593c3;
    border: 3px double #5e5a75;
    border-radius: 8px;
    padding: 1.25em 1.5em;
  }

  .modal-header {
    display: flex;
    align-items: center;
    gap: 1.25em;
  }
  .portal-image {
    width: 112px;
    height: 112px;
    flex-shrink: 0;
    object-fit: cover;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(0, 0, 0, 0.35);
  }
  .header-text {
    display: flex;
    flex-direction: column;
    gap: 0.3em;
    min-width: 0;
  }
  .header-text h2 {
    margin: 0;
    text-align: left;
    color: #fff;
  }
  .subtitle,
  .public-summary,
  .login-hint {
    margin: 0;
    font-size: 0.95em;
  }
  .public-summary {
    color: rgba(255, 255, 255, 0.75);
  }
  .user-summary {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4em 1em;
    margin-top: 0.2em;
    color: #fff;
    font-size: 0.95em;
  }
  .login-hint {
    margin-top: 0.25em;
    font-style: italic;
    color: rgba(255, 255, 255, 0.8);
  }

  .portal-list {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 55vh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.65em;
  }
  .portal-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75em 1em;
    padding: 0.65em 0.8em;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.12);
  }
  .portal-meta {
    display: flex;
    flex-direction: column;
    gap: 0.25em;
    min-width: 0;
  }
  .guid {
    font-size: 0.85em;
    color: #fff;
    word-break: break-all;
    width: fit-content;
    padding: 0.15em 0.45em;
  }
  .row-counts {
    font-size: 0.85em;
    color: rgba(255, 255, 255, 0.7);
  }

  .portal-controls-wrap {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.25em;
    flex-shrink: 0;
  }
  .portal-controls {
    display: flex;
    align-items: center;
    gap: 0.6em;
  }
  .portal-controls select,
  .portal-controls input[type='number'] {
    font-size: 0.95em;
    padding: 0.25em 0.45em;
  }
  .keys-input {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    color: #fff;
    font-size: 0.9em;
  }
  .keys-input input[type='number'] {
    width: 4.5em;
  }
  .keys-input input[type='number'].invalid {
    border-color: var(--color-faction-machina);
    outline: 1px solid var(--color-faction-machina);
  }
  .keys-error {
    font-size: 0.8em;
    color: var(--color-faction-machina);
  }

  .modal-footer {
    display: flex;
    justify-content: center;
    margin-top: 1.25em;
  }

  @media (max-width: 640px) {
    .modal-card {
      padding: 1em;
    }
    .modal-header {
      flex-direction: column;
      text-align: center;
    }
    .header-text h2 {
      text-align: center;
    }
    .user-summary {
      justify-content: center;
    }
    .portal-row {
      flex-direction: column;
      align-items: stretch;
    }
    .portal-controls-wrap {
      align-items: stretch;
    }
    .portal-controls {
      justify-content: space-between;
    }
    .keys-error {
      text-align: right;
    }
  }
</style>
