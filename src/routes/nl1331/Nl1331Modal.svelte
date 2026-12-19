<script>
  import { onDestroy } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import { pb } from '#lib/pocketbase/index.js'
  import { STATUS_RANK, STATUS_LABEL, normalizeStatus } from '#lib/nl1331.js'
  import Modal from '#lib/components/Modal.svelte'

  const KEY_DEBOUNCE_MS = 500
  const LETTER_KEY = 'letter'
  const PORTAL_PREFIX = 'portal:'
  const STATUS_OPTIONS = ['none', 'visited', 'captured']

  let {
    showModal = $bindable(),
    group,
    getPortalCounts,
    letterCounts,
    progress,
    visitsByPortal,
    isLoggedIn,
    userRowsLoaded,
    onSaveLetter,
    onSavePortal
  } = $props()

  const controlsDisabled = $derived(!userRowsLoaded)

  const portalKey = (portalId) => `${PORTAL_PREFIX}${portalId}`

  const portalCount = $derived(group.portals.length)
  const imageUrl = $derived(
    group.imagePortal?.portal_image
      ? pb.files.getURL(group.imagePortal, group.imagePortal.portal_image, { thumb: '256x256' })
      : '/images/events/nl1331.png'
  )

  const portalFloorRank = $derived(STATUS_RANK[progress.portalFloor] ?? 0)
  const portalFloorHint = $derived.by(() => {
    if (portalFloorRank === 0) return ''
    const isCapturedFloor = progress.portalFloor === 'captured'
    const n = isCapturedFloor ? progress.portalsCaptured : progress.portalsVisited
    const portalWord = n === 1 ? 'Portal' : 'Portals'
    const pronoun = n === 1 ? 'it' : 'them'
    const verb = n === 1 ? 'is' : 'are'

    // When Portals are what's holding the Van up, warn that clearing them
    // drops the Van back down because clicking the already-selected effective
    // status doesn't write it onto user_nl_letters.
    if (STATUS_RANK[progress.letterStatus] < portalFloorRank) {
      const floorLabel = STATUS_LABEL[progress.portalFloor]
      const suffix = progress.letterStatus === 'none'
        ? `Clearing ${pronoun} below will reset this Van unless you set it here afterwards.`
        : `Clearing ${pronoun} below will lower this Van to ${STATUS_LABEL[progress.letterStatus]}.`
      return `Marked ${floorLabel} because ${n} ${portalWord} of this Van ${verb} ${progress.portalFloor}. ${suffix}`
    }

    return `${n} ${portalWord} of this Van ${verb} marked ${progress.portalFloor}; change ${pronoun} below to lower this.`
  })

  // Optimistic drafts keyed by "letter" or "portal:<id>" while debouncing or
  // in flight. Keeping these in SvelteMaps ensures Svelte sees the transition
  // back to the committed value when a save fails and reverts the control.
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

  const isKeysInvalid = (fieldKey) =>
    draftKeys.has(fieldKey) && !isValidKeysRaw(draftKeys.get(fieldKey))

  const getCommittedStatus = (fieldKey) => {
    if (fieldKey === LETTER_KEY) return progress.effectiveStatus
    const portalId = fieldKey.slice(PORTAL_PREFIX.length)
    return normalizeStatus(visitsByPortal.get(portalId)?.interaction_status)
  }

  const getCommittedKeys = (fieldKey) => {
    if (fieldKey === LETTER_KEY) return progress.letterKeys
    const portalId = fieldKey.slice(PORTAL_PREFIX.length)
    return visitsByPortal.get(portalId)?.owned_keys ?? 0
  }

  const saveField = (fieldKey, patch) => {
    if (fieldKey === LETTER_KEY) return onSaveLetter(group.name, patch)
    const portalId = fieldKey.slice(PORTAL_PREFIX.length)
    return onSavePortal(portalId, group.name, patch)
  }

  const getStatusValue = (fieldKey) =>
    draftStatus.get(fieldKey) ?? getCommittedStatus(fieldKey)

  const getKeysValue = (fieldKey) =>
    draftKeys.has(fieldKey)
      ? draftKeys.get(fieldKey)
      : String(getCommittedKeys(fieldKey))

  const applyStatusChange = async (fieldKey, next) => {
    // The Van status can never drop below what individual Portals imply.
    if (fieldKey === LETTER_KEY && (STATUS_RANK[next] ?? 0) < portalFloorRank) {
      return false
    }
    if (getStatusValue(fieldKey) === next) return true

    draftStatus.set(fieldKey, next)

    const ok = await saveField(fieldKey, { interaction_status: next })
    if (draftStatus.get(fieldKey) === next) {
      draftStatus.delete(fieldKey)
    }
    return ok
  }

  const handleStatusSelect = (fieldKey, next) => {
    applyStatusChange(fieldKey, next)
  }

  const handleStatusChange = async (fieldKey, event) => {
    const selectEl = event.currentTarget
    const ok = await applyStatusChange(fieldKey, selectEl.value)
    if (!ok) {
      // Explicitly restore the DOM value in case the failure settled before
      // Svelte flushed the optimistic draft.
      selectEl.value = getCommittedStatus(fieldKey)
    }
  }

  const commitKeys = async (fieldKey, revertIfInvalid) => {
    if (!dirtyKeys[fieldKey]) {
      if (revertIfInvalid) draftKeys.delete(fieldKey)
      return
    }

    const raw = String(draftKeys.get(fieldKey) ?? '').trim()
    const committed = getCommittedKeys(fieldKey)

    if (!isValidKeysRaw(raw)) {
      if (revertIfInvalid) {
        delete dirtyKeys[fieldKey]
        draftKeys.delete(fieldKey)
      }
      return
    }

    const parsed = Number(raw)

    // Clear dirty before awaiting so a blur followed closely by modal close
    // doesn't trigger a duplicate save for the same value.
    delete dirtyKeys[fieldKey]

    if (parsed === committed) {
      if (revertIfInvalid) draftKeys.delete(fieldKey)
      return
    }

    const sentRaw = draftKeys.get(fieldKey)
    await saveField(fieldKey, { owned_keys: parsed })
    // Drop the draft unless the agent typed another value while saving.
    // On success this reveals the saved number; on failure it reverts to the
    // last committed count.
    if (!dirtyKeys[fieldKey] && draftKeys.get(fieldKey) === sentRaw) {
      draftKeys.delete(fieldKey)
    }
  }

  const handleKeysInput = (fieldKey, event) => {
    draftKeys.set(fieldKey, event.currentTarget.value)
    dirtyKeys[fieldKey] = true
    clearTimeout(keyTimers[fieldKey])
    keyTimers[fieldKey] = setTimeout(() => {
      delete keyTimers[fieldKey]
      commitKeys(fieldKey, false)
    }, KEY_DEBOUNCE_MS)
  }

  const handleKeysBlur = (fieldKey, event) => {
    if (keyTimers[fieldKey]) {
      clearTimeout(keyTimers[fieldKey])
      delete keyTimers[fieldKey]
    }
    commitKeys(fieldKey, true)
    // Browsers report value === "" for badInput (e.g. "1e") on type="number";
    // re-assigning the committed value clears any lingering unparseable text.
    if (event?.currentTarget?.validity?.badInput) {
      event.currentTarget.value = String(getCommittedKeys(fieldKey))
    }
  }

  const handleKeysKeydown = (fieldKey, event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      handleKeysBlur(fieldKey, event)
    }
  }

  // Flush any debounced key edits if the modal closes via Escape before the
  // timer fires (save callbacks live in the parent page so writes still complete).
  onDestroy(() => {
    for (const fieldKey of Object.keys(keyTimers)) {
      clearTimeout(keyTimers[fieldKey])
      delete keyTimers[fieldKey]
    }
    for (const fieldKey of Object.keys(dirtyKeys)) {
      commitKeys(fieldKey, true)
    }
  })

  const letterKeysInvalid = $derived(isKeysInvalid(LETTER_KEY))
  const letterStatusValue = $derived(getStatusValue(LETTER_KEY))
</script>

{#snippet keysInput(fieldKey, label, errorId, extraClass = '')}
  {@const invalid = isKeysInvalid(fieldKey)}
  <label class="keys-input {extraClass}">
    <span>Keys</span>
    <input
      type="number"
      min="0"
      step="1"
      inputmode="numeric"
      disabled={controlsDisabled}
      aria-label={label}
      aria-invalid={invalid ? 'true' : undefined}
      aria-describedby={invalid ? errorId : undefined}
      class:invalid
      value={getKeysValue(fieldKey)}
      oninput={(e) => handleKeysInput(fieldKey, e)}
      onblur={(e) => handleKeysBlur(fieldKey, e)}
      onkeydown={(e) => handleKeysKeydown(fieldKey, e)}
    />
  </label>
{/snippet}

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
          This Van is represented by {portalCount} unique {portalCount === 1 ? 'Portal' : 'Portals'}
        </p>
        <p class="public-summary">
          {letterCounts.visited} {letterCounts.visited === 1 ? 'Agent' : 'Agents'} visited / {letterCounts.captured} captured
        </p>
        {#if isLoggedIn}
          <div class="user-summary">
            <span>Status: <b>{STATUS_LABEL[progress.effectiveStatus]}</b></span>
            <span>
              Total keys: <b>{progress.totalKeys}</b>
              {#if progress.portalKeys > 0}
                <small class="key-breakdown">({progress.letterKeys} Van + {progress.portalKeys} Portal)</small>
              {/if}
            </span>
          </div>
        {:else}
          <p class="login-hint">Log in to track your visits, captures, and keys.</p>
        {/if}
      </div>
    </header>

    {#if isLoggedIn}
      <div class="letter-controls">
        {#if !userRowsLoaded}
          <p class="loading-note">Loading your progress…</p>
        {/if}
        <div class="letter-controls-row">
          <div class="status-segmented" role="group" aria-label="Van status for {group.name}">
            {#each STATUS_OPTIONS as status (status)}
              {@const selected = letterStatusValue === status}
              <button
                type="button"
                class="segment-btn"
                class:active={selected}
                class:visited={status === 'visited'}
                class:captured={status === 'captured'}
                aria-pressed={selected}
                disabled={controlsDisabled || STATUS_RANK[status] < portalFloorRank}
                onclick={() => handleStatusSelect(LETTER_KEY, status)}
              >
                {STATUS_LABEL[status]}
              </button>
            {/each}
          </div>

          {@render keysInput(LETTER_KEY, `Van-level keys held for ${group.name}`, 'keys-error-letter', 'control-field')}
        </div>

        {#if letterKeysInvalid}
          <span class="keys-error" id="keys-error-letter" role="alert">
            Enter a whole number (0 or more)
          </span>
        {/if}

        {#if portalFloorHint}
          <p class="floor-hint">{portalFloorHint}</p>
        {/if}
      </div>
    {/if}

    <hr />

    <details class="portals-details">
      <summary>
        <span class="summary-title">View individual Portals</span>
        {#if isLoggedIn}
          <span class="summary-stats">
            Visited {progress.portalsVisited}/{portalCount} &middot; Captured {progress.portalsCaptured}/{portalCount}
          </span>
        {/if}
      </summary>

      <!-- Only the Portal list scrolls so the header, Van controls, and Done
           button stay reachable on smaller viewports (e.g. NL-1331S with 10). -->
      <ul class="portal-list">
        {#each group.portals as portal (portal.id)}
          {@const counts = getPortalCounts(portal.id)}
          {@const fieldKey = portalKey(portal.id)}
          {@const keysInvalid = isKeysInvalid(fieldKey)}
          <li class="portal-row">
            <div class="portal-meta">
              <code class="guid">{portal.portal_guid}</code>
              <span class="row-counts">
                {counts.visited} {counts.visited === 1 ? 'Agent' : 'Agents'} visited / {counts.captured} captured
              </span>
            </div>

            {#if isLoggedIn}
              <div class="portal-controls-wrap">
                <div class="portal-controls">
                  <select
                    disabled={controlsDisabled}
                    aria-label="Visit status for Portal {portal.portal_guid}"
                    value={getStatusValue(fieldKey)}
                    onchange={(e) => handleStatusChange(fieldKey, e)}
                  >
                    <option value="none">Not Visited</option>
                    <option value="visited">Visited</option>
                    <option value="captured">Captured</option>
                  </select>

                  {@render keysInput(fieldKey, `Keys held for Portal ${portal.portal_guid}`, `keys-error-${portal.id}`)}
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
    </details>

    <div class="modal-footer">
      <button type="button" class="cta" onclick={() => (showModal = false)}>Done</button>
    </div>
  </section>
</Modal>

<style>
  .modal-card {
    /* Let Modal's <dialog> cap width to (100% - 2em) on narrow viewports so
       the card always fills and centers inside the dialog instead of sitting
       left-aligned inside a wider <dialog>. */
    width: 760px;
    max-width: 100%;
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
  .key-breakdown {
    color: rgba(255, 255, 255, 0.65);
    margin-left: 0.25em;
  }
  .login-hint {
    margin-top: 0.25em;
    font-style: italic;
    color: rgba(255, 255, 255, 0.8);
  }

  .letter-controls {
    display: flex;
    flex-direction: column;
    gap: 0.5em;
    margin-top: 1em;
    padding: 0.85em 1em;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(149, 147, 195, 0.35);
  }
  .letter-controls-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75em 1.25em;
  }
  .control-field {
    display: inline-flex;
    align-items: center;
    gap: 0.5em;
    color: #fff;
    font-size: 0.95em;
  }
  .status-segmented {
    display: inline-flex;
    border: 3px double #5e5a75;
    border-radius: 8px;
    overflow: hidden;
    background: rgba(14, 11, 28, 0.9);
  }
  .segment-btn {
    padding: 0.4em 0.9em;
    color: rgba(255, 255, 255, 0.8);
    font-size: 0.95em;
    border-right: 1px solid rgba(94, 90, 117, 0.6);
    transition: background 0.15s ease, color 0.15s ease;
  }
  .segment-btn:last-child {
    border-right: none;
  }
  .segment-btn:hover:not(:disabled) {
    background: rgba(149, 147, 195, 0.2);
    color: #fff;
  }
  .segment-btn:focus-visible {
    outline: 2px solid #9593c3;
    outline-offset: -2px;
  }
  .segment-btn.active {
    background: rgba(94, 90, 117, 0.85);
    color: #fff;
    font-weight: bold;
  }
  .segment-btn.active.visited {
    background: var(--color-nl1331-visited);
    color: #0e0b1c;
  }
  .segment-btn.active.captured {
    background: var(--color-nl1331-captured);
    color: #0e0b1c;
  }
  .segment-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .letter-controls input[type='number'] {
    font-size: 1em;
    padding: 0.3em 0.55em;
  }
  .floor-hint,
  .loading-note {
    margin: 0;
    font-size: 0.85em;
    color: rgba(255, 255, 255, 0.75);
  }
  .loading-note {
    font-style: italic;
  }
  .modal-card select:disabled,
  .modal-card input[type='number']:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .portals-details summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35em 1em;
    cursor: pointer;
    list-style: none;
    color: #fff;
    font-weight: bold;
    padding: 0.35em 0;
  }
  .portals-details summary::-webkit-details-marker {
    display: none;
  }
  .summary-title::before {
    content: '▸';
    display: inline-block;
    margin-right: 0.45em;
    transition: transform 0.2s ease-in-out;
  }
  .portals-details[open] .summary-title::before {
    transform: rotate(90deg);
  }
  .summary-stats {
    font-size: 0.85em;
    font-weight: normal;
    color: rgba(255, 255, 255, 0.7);
  }

  .portal-list {
    list-style: none;
    margin: 0.65em 0 0;
    padding: 0;
    max-height: 45vh;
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
    .letter-controls-row {
      justify-content: space-between;
    }
    .status-segmented {
      width: 100%;
    }
    .segment-btn {
      flex: 1;
      padding: 0.45em 0.5em;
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
