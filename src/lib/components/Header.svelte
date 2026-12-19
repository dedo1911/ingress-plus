<script>
  import { onMount } from 'svelte'
  import { slide } from 'svelte/transition'

  import { afterNavigate } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { pb } from '#lib/pocketbase/index.js'
  import { authData, ownedBadges } from '#lib/stores/index.js'
  import { featureFlags } from '#lib/featureFlags.js'
  import { refreshOwnedBadges } from '#lib/badges.js'
  import { loginWithPopup, loginWithRedirect, prefersRedirect } from '#lib/auth.js'
  import { toast } from '@zerodevx/svelte-toast'

  let menuOpen = $state(false)
  // A native <details>, so opening/closing, Enter/Space and screen-reader state come from
  // the browser. Only closing it again needs code: on navigation and on a click elsewhere.
  let toolsOpen = $state(false)
  let pathname = $state('/')

  const toggleMenu = () => { menuOpen = !menuOpen }
  const closeToolsOnOutsideClick = (event) => {
    if (toolsOpen && !event.target.closest('.tools')) toolsOpen = false
  }

  const logout = () => {
    menuOpen = false
    pb.authStore.clear()
    authData.set({ isValid: false })
    ownedBadges.set([])
  }

  const login = async () => {
    menuOpen = false
    try {
      if (prefersRedirect()) {
        await loginWithRedirect()
        return
      }
      // Opened synchronously inside the click so popup blockers allow it.
      // null means the browser refused (blocked popups, in-app browsers):
      // fall back to the redirect flow instead of failing.
      const loginWindow = window.open('', '_blank')
      if (!loginWindow) {
        await loginWithRedirect()
        return
      }
      await loginWithPopup(loginWindow)
    } catch (err) {
      console.error('Login failed:', err)
      toast.push('Login was cancelled or failed. Please try again.', { classes: ['errorToast'] })
    }
  }

  const openTelegram = () => {
    menuOpen = false
    window.location.href = 'https://t.me/Ingress_Plus'
  }

  // Since SDK 0.29 a 401 (expired or revoked token) clears pb.authStore by
  // itself. authData holds that same store object, so nothing would notice
  // and the header would stay signed in: follow the store instead.
  onMount(() => pb.authStore.onChange((token) => {
    if (token) return
    authData.set({ isValid: false })
    ownedBadges.set([])
  }))

  onMount(async () => {
    if (!pb.authStore.isValid) {
      // authData starts as { isValid: null } ("unknown"); pages that redirect
      // signed-out visitors (/agent, /agent/settings, /badges/import) wait
      // for an explicit false, which nothing set for a visitor with no
      // stored session at all - so they rendered empty instead.
      authData.set({ isValid: false })
      return
    }
    try {
      await pb.collection('users').authRefresh()
    } catch (err) {
      // A rejected token (revoked, expired, user deleted) means the stored
      // session is dead: drop it rather than render a stale signed-in UI.
      // status 0 is a network failure - keep the cached session then, the
      // next request will sort it out.
      if (err.status !== 0) {
        console.error('Session refresh rejected, signing out:', err)
        logout()
        return
      }
    }
    authData.set(pb.authStore)
    await refreshOwnedBadges()
  })

  afterNavigate(() => {
    pathname = window.location.pathname
    menuOpen = false
    toolsOpen = false
  })
</script>

<svelte:window onclick={closeToolsOnOutsideClick} />

{#snippet menu()}
  <ul transition:slide>
    {#if $authData.isValid }
      <a href={resolve('/agent')}>
        <li class:active={pathname === '/agent'}>
          <img src="{$authData?.baseModel?.avatar.slice(0, -6)}" alt={$authData.baseModel.username}
            onerror={(e) => { e.currentTarget.src = '/images/user.svg' }} />
          {$authData.baseModel.username}
        </li>
      </a>
    {/if}
    <a href={resolve('/badges')}>
      <li class="{pathname === '/badges' ? 'active' : ''}">
        <img src="/images/medal.svg" alt="Badges" /> Badges
      </li>
    </a>
    {#if $featureFlags.NL1331_TRACKER_ENABLED}
      <a href={resolve('/nl1331')}>
        <li class="{pathname === '/nl1331' ? 'active' : ''}">
          <img src="/images/nl1331/nl1331_badge.png" alt="NL-1331" /> NL-1331
        </li>
      </a>
    {/if}
    <a href={resolve('/media')}>
      <li class="{pathname === '/media' ? 'active' : ''}">
        <img src="/images/mediagress.png" alt="Mediagress" /> Mediagress
      </li>
    </a>
    <a href={resolve('/events')}>
      <li class="{pathname === '/events' ? 'active' : ''}">
        <img src="/images/event.svg" alt="Events" /> Events
      </li>
    </a>
    <!--
    <a href="/bugs">
      <li class="{pathname === '/bugs' ? 'active' : ''}">
        <img src="/images/bugs.svg" alt="Bug Tracker" /> Bug Tracker
      </li>
    </a>
    -->
    <li class="tools" class:active={pathname.startsWith('/tools') || pathname.startsWith('/plugins')}>
      <details bind:open={toolsOpen}>
        <summary><img src="/images/tools.svg" alt="" /> Tools</summary>
        <!-- Each link wraps its icon too, so the whole row is clickable, not just the text. -->
        <ul class="submenu">
          <li><a href={resolve('/tools/cmu_calc')}><img src="/images/cmu.png" alt="" />CMU Calculator</a></li>
          <li><a href={resolve('/tools/mu-calc')}><img src="/images/icon_mu.png" alt="" />MU Calculator</a></li>
          <li><a href={resolve('/tools/resources')}><img src="/images/resources.svg" alt="" />Resources</a></li>
          {#if $featureFlags.PLUGIN_STORE_ENABLED}
            <li><a href={resolve('/plugins')}><img src="/images/tools.svg" alt="" />IITC Plugins</a></li>
          {/if}
        </ul>
      </details>
    </li>
    <a href={resolve('/stats')}>
      <li class="{pathname === '/stats' ? 'active' : ''}">
        <img src="/images/statistics.svg" alt="Statistics" /> Statistics
      </li>
    </a>
    <li>
      <button onclick={openTelegram}><img src="/images/telegram.svg" alt="Telegram" /> Telegram</button>
    </li>
    {#if $authData.isValid }
      <li>
        <button onclick={logout}>
          <img src="/images/logout.svg" alt="Logout" /> Logout
        </button>
      </li>
    {:else}
      <li>
        <button onclick={login}>
          <img src="/images/user.svg" alt="Login" /> Login
        </button>
      </li>
    {/if}
  </ul>
{/snippet}

<header>
  <div>
    <a href={resolve('/')}>
      <img src='/images/favicon.png' alt='Ingress Plus' height="75" width="75" />
      <h1>Ingress Plus</h1>
    </a>
  </div>
  <nav data-nav="mobile">
    <button class="hamburger" class:open={menuOpen} onclick={toggleMenu} aria-label="Menu"></button>
    {#if menuOpen}
      {@render menu()}
    {/if}
  </nav>
  <nav data-nav="large">
    {@render menu()}
  </nav>
</header>

<style>
  header {
    background: #000;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 100px;
    color: #FFF;
  }
  header button {
    color: #FFF;
    font-size: 1em;
  }
  div, nav {
    display: flex;
    align-items: center;
    padding: 0 1em;
  }
  header a {
    display: flex;
    align-items: center;
  }
  div:first-child img {
    height: 75px;
    margin-right: 1em;
  }
  h1 {
    font-size: 2em;
    text-align: center;
  }
  nav ul {
    list-style: none;
    display: flex;
    align-items: center;
  }
  nav ul li {
    min-width: 75px;
    width: 120px;
    text-align: center;
    cursor: pointer;
    padding: 0.5em;
    display: flex;
    align-items: center;
    justify-content: center;
    border-bottom: 1px solid rgba(255, 255, 255, 0);
    transition: border 0.3s ease-in-out;
  }
  nav ul li:hover,
  nav ul li.active {
    border-bottom: 1px solid rgba(255, 255, 255, 1);
  }
  nav ul li img {
    height: 1.5em;
    width: 1.5em;
    margin: 0;
    margin-right: 0.5em;
    border-radius: 6px;
  }

  nav[data-nav="large"] {
    display: flex;
  }
  nav[data-nav="mobile"] {
    display: none;
  }

  nav[data-nav="mobile"] button.hamburger {
    height: 32px;
    width: 32px;
    background-image: url('/images/menu.png');
    background-size: contain;
    transition: all 0.3s ease-in-out;
    cursor: pointer;
  }
  nav[data-nav="mobile"] button.hamburger.open {
    background-image: url('/images/close.png');
  }
  /* `>`: without it this also matched the Tools submenu, which then jumped to the top
     of the mobile menu as a second full-width panel. */
  nav[data-nav="mobile"] > ul {
    position: absolute;
    top: 75px;
    background: rgb(47,55,97);
    background: linear-gradient(0deg, rgba(47,55,97,0.9) 0%, rgba(17,20,35,0.9) 50%, rgba(0,0,0,1) 100%);
    flex-direction: column;
    margin: 0;
    width: 100%;
    left: 0;
    z-index: 1;
    padding: 1em 0;
    border-bottom: 3px double #5e5a75;
    border-radius: 0 0 8px 8px;
    z-index: 10;
  }
  nav[data-nav="mobile"] ul li {
    padding: 1em 0.5em;
  }

  @media (max-width: 1400px) {
    nav[data-nav="large"] {
      display: none;
    }
    nav[data-nav="mobile"] {
      display: flex;
    }
    header {
      height: 75px;
    }
    div:first-child img {
      height: 55px;
      width: 55px;
      margin-right: 0.5em;
    }
    h1 {
      font-size: 1.5em;
    }
  }
  .tools {
    position: relative;
  }

  .tools summary {
    display: flex;
    align-items: center;
    justify-content: center;
    list-style: none;
    cursor: pointer;
  }
  .tools summary::-webkit-details-marker {
    display: none;
  }
  .tools summary::after {
    content: '▾';
    margin-left: 0.3em;
    transition: transform 0.2s ease-in-out;
  }
  .tools details[open] summary::after {
    transform: rotate(180deg);
  }

  .submenu {
    position: absolute;
    top: 100%;
    left: 0;
    background: #111;
    border-radius: 6px;
    box-shadow: 0 0 10px rgba(0,0,0,0.5);
    z-index: 100;
    flex-direction: column;
    min-width: 100%;
    padding: 0;
    margin: 0;
  }
  .submenu li {
    padding: 0;
  }
  .submenu li:hover {
    background: #222;
  }
  .submenu a {
    flex: 1;
    padding: 0.5em;
    color: #fff;
    text-decoration: none;
  }
  /* In the mobile column the submenu opens in place, pushing the items below down. */
  nav[data-nav="mobile"] .submenu {
    position: static;
    background: transparent;
    box-shadow: none;
  }
</style>
