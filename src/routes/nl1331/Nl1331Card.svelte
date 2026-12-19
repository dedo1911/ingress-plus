<script>
  import { pb } from '#lib/pocketbase/index.js'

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
</script>

<button type="button" class="portal-card" onclick={onOpen}>
  <div class="image-wrap">
    <img
      src={imageUrl}
      alt={group.name}
      loading="lazy"
      onerror={(e) => { e.currentTarget.src = '/images/events/nl1331.png' }}
    />
    <span class="portal-count" title="{portalCount} unique {portalCount === 1 ? 'portal' : 'portals'}">
      <img src="/images/location.svg" alt="" aria-hidden="true" />
      <span>{portalCount}</span>
      <span class="sr-only">unique {portalCount === 1 ? 'portal' : 'portals'}</span>
    </span>
  </div>

  <div class="info">
    <h2>{group.name}</h2>
    <p class="public-counts">
      {publicCounts.visited} {publicCounts.visited === 1 ? 'agent' : 'agents'} visited / {publicCounts.captured} captured
    </p>
    {#if isLoggedIn}
      <div class="user-progress">
        <span>Visited {progress.visited}/{portalCount}</span>
        <span>Captured {progress.captured}/{portalCount}</span>
        <span>Keys {progress.keys}</span>
      </div>
    {/if}
  </div>
</button>

<style>
  .portal-card {
    display: flex;
    flex-direction: column;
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
    gap: 0.35em 0.75em;
    margin-top: 0.25em;
    padding-top: 0.45em;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 0.85em;
    color: #fff;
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
</style>
