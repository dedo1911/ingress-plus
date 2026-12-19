<script>
  import { pb } from '#lib/pocketbase/index.js'
  import { thumbSize } from '#lib/utils.js'
  import { authData, ownedBadgesByBadge, badgeSize, siteSettings } from '#lib/stores/index.js'
  import BadgeModal from '#lib/components/BadgeModal.svelte'
  import { AI_STATUSES } from '#lib/aiStatus.js'

  const { category, index } = $props()

  let showModal = $state(false)

  const tiers = $derived(category.tiers.split(',').filter(t => t))
  const hasTiers = $derived(tiers.length > 0)
  const badge = $derived(category.badges[hasTiers ? Math.floor(index / tiers.length) : index])
  const tier = $derived(hasTiers ? index % tiers.length : 0)
  const title = $derived(hasTiers ? `${badge?.title} - ${tiers[tier]}` : badge?.title)
  const owned = $derived(badge
    ? $ownedBadgesByBadge.get(badge.id)?.tier >= tier
    : false)
  const opaque = $derived($authData.isValid ? ($siteSettings.opaqueOwned ? owned : !owned) : false)
  const placeholder = $derived(badge?.hasPlaceholderData)
  const hasWings = $derived(badge?.wings_possible)
  const aiStatus = $derived(AI_STATUSES[badge?.ai_status])
  const wingsOwned = $derived(
    hasWings &&
    (hasTiers ? tier === tiers.length - 1 : true) &&
    $ownedBadgesByBadge.get(badge?.id)?.hasWings === true
  )

  const onBadgeClick = () => (showModal = true)
  const onBadgeKeydown = (e) => {
    if (e.key === 'Escape') showModal = false
  }
</script>

{#if badge }
  <span onclick={onBadgeClick} onkeydown={onBadgeKeydown} role='button' tabindex='0' class="badge-wrapper">
    <span class="sr-only">{title}</span>
    <img loading="lazy" height="{$badgeSize}" width="{$badgeSize}" alt="{title}" class:opaque={opaque}
    src={pb.files.getURL(badge, badge.image[tier], { thumb: thumbSize($badgeSize) })} />

    {#if placeholder}
      <img
        class="placeholder_overlay"
        src="images/badges/placeholder_ribbon.png"
        alt="Placeholder"
        height="{$badgeSize}"
        width="{$badgeSize}"
      />
    {/if}
    {#if aiStatus?.sparkle}
      <img
        class="ai_overlay"
        class:opaque={opaque}
        src="/images/ai_sparkle.svg"
        alt="AI"
        title={aiStatus.hint}
      />
    {/if}
    {#if wingsOwned}
      <img
        class="wings_overlay"
        class:opaque={opaque}
        src="images/badges/recursed_flair.png"
        alt="Wings earned"
      />
    {/if}
  </span>
  <!-- Mounted only while open: /badges renders ~700 cells, and each modal
       instance carries its own $derived/$effect subscriptions. BadgeModal
       fetches on an $effect keyed on showModal, so mount-on-open is enough. -->
  {#if showModal}
    <BadgeModal bind:showModal {badge} {tier} {owned} {title} {hasWings} totalTiers={tiers.length}/>
  {/if}
{/if}

<style>
  img {
    display: inline-block;
    cursor: pointer;
    transition: opacity 0.3s ease-in-out;
    opacity: 1;
  }
  img.opaque {
    opacity: 0.1;
  }
  .badge-wrapper {
    position: relative;
    display: inline-block;
  }

  .badge-wrapper img.placeholder_overlay {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
  }
  .badge-wrapper img.wings_overlay {
    position: absolute;
    bottom: 0;
    left: 50%;
    transform: translateX(-50%);
    width: 65%;
    height: auto;
    pointer-events: none;
  }
  /* Badges are pointy-top hexagons laid out as a honeycomb (Category.svelte
     shifts every other row half a badge right and pulls it up a fifth), so
     the box's top-right corner is where the tip of the badge above-right
     sits - there's no empty corner to put this in. Centered on the hex's
     upper-right edge instead, and raised so a neighbour never covers it. */
  .badge-wrapper img.ai_overlay {
    position: absolute;
    top: 4%;
    right: 2%;
    width: 30%;
    height: auto;
    z-index: 1;
    pointer-events: none;
    /* Same glow as img.core-flare (style.css), the modal's title flares. */
    filter: drop-shadow(0px 0px 5px var(--color-faction-unaligned));
  }
  .badge-wrapper img.ai_overlay.opaque {
    opacity: 0.2;
  }
  .badge-wrapper img.wings_overlay.opaque {
    opacity: 0.2;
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
