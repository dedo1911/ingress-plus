<script>
  import { slide } from 'svelte/transition'
  import { pb } from '#lib/pocketbase/index.js'
  import { authData, ownedBadges, ownedBadgesByBadge, badgeSize } from '#lib/stores/index.js'
  import Modal from '#lib/components/Modal.svelte'
  import Time, { dayjs } from 'svelte-time'
  import { AI_STATUSES } from '#lib/aiStatus.js'

  let {
    showModal = $bindable(),
    badge,
    tier,
    owned,
    hasWings,
    title,
    totalTiers
  } = $props()
  let content = $state()
  let badgeData = $state()
  let Requirement = $state()
  const wingsOwned = $derived(
    hasWings && $ownedBadgesByBadge.get(badge.id)?.hasWings === true
  )
  const isHighestTier = $derived(tier === Math.max(0, totalTiers - 1))

  const toggleOwned = async () => {
    if (!$authData.isValid) return
    if (owned) {
      const el = $ownedBadgesByBadge.get(badge.id)
      await pb.collection('user_badges').delete(el.id)
      ownedBadges.update((bs) => bs.filter((b) => b.id !== el.id))
    } else {
      const otherTier = $ownedBadgesByBadge.get(badge.id)
      if (otherTier) {
        const el = await pb
          .collection('user_badges')
          .update(otherTier.id, { ...otherTier, tier })
        ownedBadges.update((bs) => [...bs.filter((b) => b.id !== el.id), el])
      } else {
        const el = await pb.collection('user_badges').create({
          user: pb.authStore.record.id,
          badge: badge.id,
          tier
        })
        ownedBadges.update((bs) => [...bs, el])
      }
    }
    await updateCounter()
  }

  const fetchBadge = async () => {
    badgeData = await pb.collection('badges').getOne(badge.id)
    const requirementsArray = badgeData.tier_values.split(',').map(Number)
    Requirement = Number(requirementsArray[tier]).toLocaleString()
  }

  const toggleWings = async () => {
    if (!$authData.isValid) return
    const existingRecord = $ownedBadgesByBadge.get(badge.id)
    if (wingsOwned) {
      const el = await pb.collection('user_badges').update(existingRecord.id, { hasWings: false })
      ownedBadges.update(bs => [...bs.filter(b => b.id !== el.id), el])
    } else {
      if (existingRecord) {
        const el = await pb.collection('user_badges').update(existingRecord.id, { tier, hasWings: true })
        ownedBadges.update(bs => [...bs.filter(b => b.id !== el.id), el])
      } else {
        const el = await pb.collection('user_badges').create({
          user: pb.authStore.record.id,
          badge: badge.id,
          tier,
          hasWings: true
        })
        ownedBadges.update(bs => [...bs, el])
      }
    }
    await updateCounter()
  }

  let ownedCounter = $state(0)
  let ownedWingsCounter = $state(0)

  const updateCounter = async () => {
    try {
      const owned = await pb.collection('owned_badges')
        .getFullList({
          filter: pb.filter('badge.id = {:id} && tier >= {:tier}', { id: badge.id, tier }),
          sort: '-tier'
        })
      ownedCounter = owned.reduce((acc, o) => acc + o.count, 0)
    } catch {
      ownedCounter = 0
    }
    if (hasWings) {
      try {
        const wings = await pb.collection('wings_counts').getFirstListItem(pb.filter('badge = {:id}', { id: badge.id }))
        ownedWingsCounter = wings.count
      } catch {
        ownedWingsCounter = 0
      }
    }
  }

  $effect(() => {
    if (showModal) {
      updateCounter()
      content?.scrollTo(0, 0)
      fetchBadge()
    }
  })

  const description = $derived(badge.description)

  const aiStatus = $derived(AI_STATUSES[badgeData?.ai_status])
</script>

<Modal bind:showModal>
  <header>
    <div class="left-controls">
      {#if $authData.isValid && !!badgeData}
        {#if badge.unobtainable || (badgeData?.locked_tier > 0 && [tier] >= badgeData?.locked_tier) || (badgeData?.unlocks_at && dayjs(badgeData?.unlocks_at).isAfter(dayjs()))}
          <button disabled>
              <img
              src="/images/{owned ? 'checkbox_on' : 'checkbox_locked'}.png"
              alt="Checkbox"
              height="32"
              width="32"
              />
          </button>
        {:else}
          <button onclick={toggleOwned} title={owned ? 'Mark not owned' : 'Mark owned'}>
              <img
                src="/images/{owned ? 'checkbox_on' : 'checkbox_off'}.png"
                alt="Checkbox"
                height="32"
                width="32"
              />
          </button>
        {/if}
        {#if hasWings && isHighestTier && !badge.unobtainable}
          <button onclick={toggleWings} title={wingsOwned ? 'Mark wings not obtained' : 'Mark wings obtained'}>
            <img
              src="/images/{wingsOwned ? 'checkbox_on' : 'checkbox_off'}.png"
              alt="Checkbox"
              height="32"
              width="32"
            />
            <img src="images/badges/recursed_flair.png" alt="Wings" height="32" />
          </button>
        {/if}
      {:else}
        <span>&nbsp;</span>
      {/if}
    </div>
    <div class="image-wrapper">
      <img
        height={$badgeSize * 2}
        width={$badgeSize * 2}
        alt={title}
        src={pb.files.getURL(badge, badge.image[tier], { thumb: `${$badgeSize * 2}x${$badgeSize * 2}` })}
        class="badge-image"
      />
      {#if wingsOwned && isHighestTier}
      <img
        height=auto
        width={($badgeSize + ($badgeSize * (57 / 100))) * 2}
        alt="Recursed badge"
        src="images/badges/recursed_badge.png"
        class="recursed-badge-image"
      />
      {/if}
    </div>
    <!-- A PocketBase file URL, not an app route, so resolve() doesn't apply. -->
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
    <a title="Download" href={pb.files.getURL(badge, badge.image[tier], { download: true })}>
      <img src="/images/download.svg" alt="Download" height="32" width="32" />
    </a>
  </header>
  <section style="--badge-size: {$badgeSize}px" class:has-wings={wingsOwned && isHighestTier}>
    <!-- Only the description scrolls: Done and the footer stay outside the
         scroller so they're reachable on a phone even when a long badge
         text overflows (there's no scrollbar affordance on iOS). -->
    <div class="body" bind:this={content}>
      <h2>
        <!-- Title right after the span: a newline there would render as an
             extra space under the section's pre-wrap. -->
        {#if aiStatus?.sparkle || badgeData?.core_only}<span class="flares">
          {#if aiStatus?.sparkle}
            <img src="/images/ai_sparkle.svg" alt="AI" title={aiStatus.hint} class="core-flare" />
          {/if}
          {#if badgeData?.core_only}
            <img src="/images/core.png" alt="C.O.R.E" class="core-flare" />
          {/if}
        </span>{/if}{title}
      </h2>
      {#if badgeData}
        <hr transition:slide />
        <p transition:slide>{description}</p>
        {#if badgeData.requirement}
            <hr />
            <p transition:slide >
              <b>Requirements:</b><br />
              {badgeData.requirement.replace('{0}', Requirement)}
            </p>
            {/if}
        {#if badgeData.description_extra}
          <hr />
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- admin-authored in the PocketBase UI, not user input -->
          <p transition:slide>{@html badgeData.description_extra}</p>
        {/if}
        {#if aiStatus}
          <hr />
          <div class="ai-status" transition:slide>
            <p class="ai-hint">{#if aiStatus.sparkle}<img src="/images/ai_sparkle.svg" alt="" height="24" width="24" />{/if}{aiStatus.hint}</p>
            <details>
              <summary>More details</summary>
              <p>{aiStatus.details}</p>
              <!-- Plain text field rendered as text, never {@html}. -->
              {#if badgeData.ai_details}<p>{badgeData.ai_details}</p>{/if}
            </details>
          </div>
        {/if}
      {/if}
    </div>

    <button class="cta" onclick={() => (showModal = false)}>Done</button>
    <div class="footer">
      {#if ownedCounter > 0 }
        <small transition:slide>{ownedCounter} {ownedCounter === 1 ? 'agent has' : 'agents have'} this badge!</small>
        {#if hasWings && isHighestTier && ownedWingsCounter > 0 }
          <small transition:slide>{ownedWingsCounter} of these Agents {ownedWingsCounter === 1 ? 'has' : 'have'} earned Recursion Wings for it!</small>
        {/if}
      {/if}
      {#if (badgeData?.unlocks_at && dayjs(badgeData?.unlocks_at).isAfter(dayjs()))}
        <small transition:slide>Unlocks <Time timestamp={badgeData?.unlocks_at} relative live /></small>
      {/if}
    </div>
  </section>
</Modal>

<style>
  /* The badge image floats over the top edge of the card (section pulls
     itself up by --badge-size), so header and section must be explicitly
     positioned siblings with explicit z-indices. Issue #97: iOS Safari
     painted the card over the badge once the body became a real scroll
     container - section had no position/z-index, so its promoted scrolling
     layer won over the header regardless of the header's z-index. */
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    /* relative, not sticky: it never had an inset to stick to, this is only
       here so z-index applies - and it keeps WebKit off its sticky path. */
    position: relative;
    z-index: 2;
    overflow: visible;
  }
  /* Shadow on the images rather than the header itself, so the header isn't
     a filter-promoted composited layer (the other half of #97). */
  header img {
    filter: drop-shadow(0px 5px 10px rgba(0,0,0,0.75));
  }
  header button, header span, header a {
    flex: 1;
    margin: 6.5em 0 0 1em;
    text-align: left;
  }
  .left-controls {
    flex: 1;
    display: flex;
    flex-direction: column;
    margin: 6.5em 0 0 1em;
    text-align: left;
    gap: 0.5em;
  }
  .left-controls button, .left-controls span {
    flex: none;
    margin: 0;
  }
  header a {
    text-align: right;
    margin: 3.75em 0.75em 0 0;
  }
  section.has-wings {
    padding-top: calc(var(--badge-size) * 1.5);
  }
  section h2 {
    margin: 0.5em 0 0 0;
  }
  /* Flex drops the template whitespace that the section's pre-wrap would
     otherwise render as a gap between the images. */
  .flares {
    display: inline-flex;
    align-items: center;
    vertical-align: middle;
    gap: 0.15em;
    margin-right: 0.3em;
  }
  .flares img {
    margin: 0;
  }
  section {
    position: relative;
    z-index: 1;
    background: rgba(14, 11, 28, 0.9);
    margin-top: calc(var(--badge-size) * -1);
    padding: var(--badge-size) 2em 1em 2em;
    color: #9593c3;
    border: 3px double #5e5a75;
    border-radius: 8px;
    text-align: center;
    font-size: larger;
    white-space: pre-wrap;
    word-break: break-word;
  }
  section .body {
    overflow: auto;
    max-height: 50vh;
    /* Overlay scrollbars (Windows 11 Chrome, macOS, mobile) take no layout
       space, so without this they cover the end of centered lines. Both
       sides, so centered text stays centered. */
    padding: 0 0.75em;
    /* The section is pre-wrap for badge texts, which also rendered the
       template's whitespace between the bars and paragraphs as a blank line
       each (~25px), and that line kept hr/p margins from collapsing. Only
       the paragraphs, which may hold admin-typed newlines, stay pre-wrap. */
    white-space: normal;
  }
  section .body p {
    white-space: pre-wrap;
  }
  /* Collapses with the paragraphs' 1em, so this alone sets the gap. */
  section .body > hr {
    margin-block: 1.6em;
  }
  .ai-status {
    /* Breathing room above Done when the details are collapsed. */
    padding-bottom: 0.75em;
  }
  .ai-hint {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4em;
    margin-bottom: 0.25em;
  }
  .ai-status summary {
    cursor: pointer;
    font-size: smaller;
  }
  .ai-status details p {
    font-size: smaller;
    text-align: left;
  }
  div.footer {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    margin-top: 1em;
  }
  small {
    display: block;
    color: #d1d1d1;
    text-align: right;
    width: 100%;
    position: relative;
    right: 0;
    bottom: 0;
    font-size: small;
  }
  .image-wrapper {
    position: relative;
    display: inline-block;
  }
  .badge-image {
    position: relative;
    z-index: 2;
    display: block;
  }
  .recursed-badge-image {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 1;
    pointer-events: none;
  }
</style>
