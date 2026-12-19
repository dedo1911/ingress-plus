<script>
  import { pb } from '#lib/pocketbase/index.js'
  import {
    isVisitedStatus,
    isCapturedStatus,
    getCardCounterState
  } from '#lib/nl1331.js'

  const {
    group,
    publicCounts,
    progress,
    isLoggedIn,
    onOpen
  } = $props()

  const portalCount = $derived(group.portals.length)
  const imageUrl = $derived(
    group.imagePortal?.portal_image
      ? pb.files.getURL(group.imagePortal, group.imagePortal.portal_image, { thumb: '256x256' })
      : '/images/events/nl1331.png'
  )
  const effectiveStatus = $derived(isLoggedIn ? progress.effectiveStatus : 'none')
  const isMarked = $derived(isVisitedStatus(effectiveStatus))
  const isCaptured = $derived(isCapturedStatus(effectiveStatus))
  const counterState = $derived(getCardCounterState(progress, portalCount))
</script>

<button type="button" class="portal-card" onclick={onOpen}>
  <div class="image-wrap">
    <img
      src={imageUrl}
      alt=""
      loading="lazy"
      class:dimmed={isMarked}
      onerror={(e) => { e.currentTarget.src = '/images/events/nl1331.png' }}
    />
    {#if isMarked}
      <span
        class="status-check"
        class:captured={isCaptured}
        title={isCaptured ? 'Captured' : 'Visited'}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </span>
      <span class="sr-only">{isCaptured ? 'Captured' : 'Visited'}</span>
    {/if}
    <span class="portal-count" title="{portalCount} unique {portalCount === 1 ? 'Portal' : 'Portals'}">
      <img src="/images/location.svg" alt="" aria-hidden="true" />
      <span>{portalCount}</span>
      <span class="sr-only">unique {portalCount === 1 ? 'Portal' : 'Portals'}</span>
    </span>
  </div>

  <div class="info">
    <h2>{group.name}</h2>
    <p class="public-counts">
      {publicCounts.visited} {publicCounts.visited === 1 ? 'Agent' : 'Agents'} visited / {publicCounts.captured} captured
    </p>
    {#if isLoggedIn}
      <div class="user-progress">
        <span class="progress-item" class:complete={counterState.visitedComplete}>
          <img src="/images/nl1331/icon_visited.png" alt="" class="counter-icon icon-visited" />
          {#if counterState.showCounts}
            Visited {progress.portalsVisited}/{portalCount}
          {:else}
            Visited<span class="sr-only">: {counterState.visitedComplete ? 'yes' : 'no'}</span>
          {/if}
        </span>
        <span class="progress-item" class:complete={counterState.capturedComplete}>
          <img src="/images/nl1331/icon_captured.png" alt="" class="counter-icon icon-captured" />
          {#if counterState.showCounts}
            Captured {progress.portalsCaptured}/{portalCount}
          {:else}
            Captured<span class="sr-only">: {counterState.capturedComplete ? 'yes' : 'no'}</span>
          {/if}
        </span>
        <span class="progress-item">
          <img src="/images/nl1331/icon_portalkey.png" alt="" class="counter-icon icon-keys" />
          Keys {progress.totalKeys}
        </span>
      </div>
    {/if}
  </div>
</button>

<style>
  .portal-card {
    display: flex;
    flex-direction: column;
    min-width: 0;
    width: 100%;
    text-align: left;
    color: inherit;
    background: rgba(14, 11, 28, 0.9);
    border: 3px double #5e5a75;
    border-radius: 8px;
    padding: 0.75em;
    gap: 0.65em;
    transition: border-color 0.2s ease-in-out, transform 0.15s ease-in-out;
  }
  .portal-card:hover,
  .portal-card:focus-visible {
    border-color: #9593c3;
    outline: none;
  }
  .portal-card:focus-visible {
    box-shadow: 0 0 0 2px #9593c3;
  }
  .portal-card:hover {
    transform: translateY(-2px);
  }

  .image-wrap {
    position: relative;
    width: 100%;
    aspect-ratio: 1 / 1;
    border-radius: 6px;
    overflow: hidden;
    background: rgba(0, 0, 0, 0.35);
  }
  .image-wrap > img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: opacity 0.2s ease-in-out;
  }
  .image-wrap > img.dimmed {
    opacity: 0.4;
  }

  .status-check {
    position: absolute;
    inset: 0;
    margin: auto;
    width: 3.25em;
    height: 3.25em;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--color-nl1331-visited);
    border: 2px solid #fff;
    color: #0e0b1c;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.7);
    pointer-events: none;
  }
  .status-check.captured {
    background: var(--color-nl1331-captured);
    color: #0e0b1c;
  }
  .status-check svg {
    width: 1.85em;
    height: 1.85em;
  }

  .portal-count {
    position: absolute;
    top: 0.45em;
    right: 0.45em;
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
    padding: 0.2em 0.5em;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: #fff;
    font-size: 0.85em;
    font-weight: bold;
  }
  .portal-count img {
    width: 0.95em;
    height: 0.95em;
    display: block;
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 0.35em;
  }
  h2 {
    margin: 0;
    text-align: left;
    color: #fff;
    font-size: 1.15em;
  }
  .public-counts {
    margin: 0;
    font-size: 0.85em;
    color: rgba(255, 255, 255, 0.7);
  }
  .user-progress {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.25em 0.5em;
    margin-top: 0.25em;
    padding-top: 0.45em;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 0.8em;
    color: #fff;
  }
  .progress-item {
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
    white-space: nowrap;
  }
  .progress-item.complete {
    color: var(--color-nl1331-visited);
  }
  .counter-icon {
    width: auto;
    display: block;
    flex-shrink: 0;
  }
  /* Visually balance the three glyphs despite very different aspect ratios and
     fill density: visited (65x65 starburst) and captured (72x86 spire) are
     sparse, while portalkey (116x46, 2.5:1) is wide and solid. */
  .icon-visited {
    height: 1.45em;
  }
  .icon-captured {
    height: 1.55em;
  }
  .icon-keys {
    height: 0.8em;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  /* Match the 3-column (<=900px) and 2-column (<=599px) grid breakpoints in
     +page.svelte, scaling typography and chrome down proportionally. Counter
     icons use em heights so they stay proportional to .user-progress text. */
  @media (max-width: 900px) {
    .portal-card {
      padding: 0.6em;
      gap: 0.5em;
    }
    .status-check {
      width: 2.75em;
      height: 2.75em;
    }
    .status-check svg {
      width: 1.6em;
      height: 1.6em;
    }
    h2 {
      font-size: 1.05em;
    }
    .public-counts {
      font-size: 0.8em;
    }
    .user-progress {
      font-size: 0.76em;
      justify-content: flex-start;
      gap: 0.25em 0.55em;
    }
  }

  @media (max-width: 599px) {
    .portal-card {
      padding: 0.45em;
      gap: 0.4em;
    }
    .portal-count {
      top: 0.35em;
      right: 0.35em;
      padding: 0.15em 0.4em;
      font-size: 0.75em;
    }
    .status-check {
      width: 2.35em;
      height: 2.35em;
    }
    .status-check svg {
      width: 1.35em;
      height: 1.35em;
    }
    h2 {
      font-size: 0.95em;
    }
    .public-counts {
      font-size: 0.75em;
    }
    .user-progress {
      font-size: 0.72em;
      gap: 0.2em 0.45em;
      padding-top: 0.35em;
    }
  }
</style>
