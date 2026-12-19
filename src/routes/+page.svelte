<script>
  import { resolve } from '$app/paths'
  import { featureFlags } from '#lib/featureFlags.js'
</script>

<svelte:head>
    <title>Ingress Plus</title>
</svelte:head>

<div class="container">
    <h1>Welcome to Ingress Plus!</h1>

    <p>
        Ingress Plus is a fan site for the Niantic game <a
            target="_blank"
            rel="noopener noreferrer"
            href="https://www.ingress.com">Ingress</a
        >. Users of this site can create a profile with badges they own in the game
        to share, submit Ingress media and check what Events are currently ongoing
        or planned.
        <i>We are not affiliated with Ingress or Niantic Spatial, Inc.</i>
    </p>

    <a class="hero hero-left" href={resolve('/badges')}>
        <div style="background-image: url('/images/hero_images/cat_badges.png');">
            <p><img src="/images/medal.svg" alt="Badges" /> Badges</p>
        </div>
    </a>
    <a class="hero hero-right" href={resolve('/media')}>
        <div style="background-image: url('/images/hero_images/cat_mediagress.jpg');">
            <p><img src="/images/mediagress.png" alt="Mediagress" /> Mediagress</p>
        </div>
    </a>
    <a class="hero hero-left" href={resolve('/tools')}>
        <div style="background-image: url('/images/hero_images/cat_cmu-calc.png');">
            <p><img src="/images/tools.svg" alt="Resources" /> Tools</p>
        </div>
    </a>
    <a class="hero hero-right" href={resolve('/events')}>
        <div style="background-image: url('/images/hero_images/cat_events.png');">
            <p><img src="/images/event.svg" alt="Events" /> Events</p>
        </div>
    </a>
    {#if $featureFlags.NL1331_TRACKER_ENABLED}
        <a class="hero hero-left hero-nl1331" href={resolve('/nl1331')}>
            <div style="background-image: url('/images/nl1331/nl1331_badge.png');">
                <p><img src="/images/nl1331/nl1331_badge.png" alt="NL-1331" /> NL-1331</p>
            </div>
        </a>
    {/if}
    {#if $featureFlags.BUG_REPORTS_ENABLED}
        <a class="hero hero-left" href={resolve('/bugs')}>
            <div style="background-image: url('/images/hero_images/cat_bug_tracker.jpg');">
                <p><img src="/images/bugs.svg" alt="Bug Tracker" /> Bug Tracker</p>
            </div>
        </a>
    {/if}
</div>

<style>
    h1 {
        text-shadow: 0 0 10px black;
        text-align: center;
        margin: 1em auto;
        max-width: 800px;
    }
    div.container {
        text-align: center;
        max-width: 1000px;
        margin: auto;
        padding: 0 1em;
        line-height: 1.2em;
        margin-top: 2em;
    }
    .hero div {
        display: flex;
        align-items: center;
        margin: 2em auto;
        max-width: 700px;
        height: 150px;
        background-repeat: no-repeat;
        background-size: 100%;
        border-radius: 16px;
        box-shadow: #9593c3 0px 0px 5px 1px;
        transition: background-size 500ms ease-in-out;
    }
    .hero div:hover {
        background-size: 110%;
    }
    .hero-left div {
        justify-content: flex-start;
        background-position: right;
    }
    .hero-right div {
        justify-content: flex-end;
        background-position: left;
    }
    .hero-nl1331 div {
        background-color: rgba(14, 11, 28, 0.9);
        background-size: auto 85%;
        background-position: right 2em center;
    }
    .hero-nl1331 div:hover {
        background-size: auto 95%;
    }
    .hero p {
        font-size: 2em;
        color: white;
        text-shadow: 0 0 10px black;
        padding: 0.5em;
        border-radius: 16px;
        margin: 0;
    }
    img {
        height: 64px;
        vertical-align: middle;
    }
</style>
