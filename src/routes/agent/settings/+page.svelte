<script>
  import { onDestroy, tick } from 'svelte'
  import { pb } from '#lib/pocketbase/index.js'
  import { authData } from '#lib/stores/index.js'
  import { featureFlags } from '#lib/featureFlags.js'
  import { restoreImpersonation } from '#lib/impersonation.js'
  import { updateOwnUser, usernameErrorMessage } from '#lib/user.js'
  import { toast } from '@zerodevx/svelte-toast'
  import AgentName from '#lib/components/AgentName.svelte'
  import IITCDevices from '#lib/components/plugins/IITCDevices.svelte'
  import { browser } from '$app/env'
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'

  const username = $derived($authData?.baseModel?.username || 'NONE')
  const userId = $derived($authData?.baseModel?.id || 'NONE')
  const email = $derived($authData?.baseModel?.email || 'UNKNOWN')
  const supporter = $derived($authData?.baseModel?.supporter)
  const verified = $derived($authData?.baseModel?.verification)

  let reloadKey = $state(0)

  const handleToggleUsernameGlow = async () => {
    await toggleUsernameGlow()
    reloadKey += 1 // Force AgentName to reload
  }

  // No optimistic flip: updateOwnUser only commits locally once the server
  // has confirmed, so a failed write can't leave the toggle showing a state
  // that was never saved.
  const toggleField = async (field, onMessage, offMessage) => {
    const next = !$authData.baseModel[field]
    try {
      await updateOwnUser({ [field]: next })
      toast.push(next ? onMessage : offMessage, { classes: ['successToast'] })
    } catch (err) {
      console.error(`Failed to update ${field}:`, err)
      toast.push('Could not save that setting. Please try again later.', { classes: ['errorToast'] })
    }
  }

  const togglePublic = () => toggleField('public',
    'Profile has been set to public!',
    'Profile has been set to private!')

  const toggleNewsletter = () => toggleField('newsletterOptIn',
    'You have been subscribed to newsletters and update emails!',
    'You have been unsubscribed from newsletters and update emails.')

  const toggleUsernameGlow = () => toggleField('hasUsernameGlow',
    'Glowing Username has been enabled!',
    'Glowing Username has been disabled!')

  $effect(() => {
    if (browser && $authData.isValid === false) goto(resolve('/')).catch(() => {})
  })

  // $derived (not $state) so this re-syncs once $authData actually resolves
  // on a hard reload - a one-time $state snapshot taken before authData.set()
  // fires would freeze on 'unaligned' and saveIdentity() would then overwrite
  // the Agent's real faction with it even on a username-only edit. Matches
  // newUsername below, which already relies on this same pattern.
  let selectedFaction = $derived($authData?.baseModel?.faction || 'unaligned')
  let newUsername = $derived(username)

  const saveIdentity = async () => {
    if (verified) {
      toast.push('You must un-verify your account to change your Username or Faction.', { classes: ['errorToast'] })
      return
    }
    if ($authData.baseModel.username === newUsername && $authData.baseModel.faction === selectedFaction) return
    try {
      await updateOwnUser({ username: newUsername, faction: selectedFaction })
      toast.push('Your Username and Faction have been updated!', { classes: ['successToast'] })
      reloadKey += 1 // Force AgentName to reload
    } catch (err) {
      console.error('Save Identity Error:', err)
      toast.push(usernameErrorMessage(err, 'An error has occurred. Please try again later.'), { classes: ['errorToast'] })
    }
  }

  let showUnverifyConfirm = $state(false)

  const handleUnverify = async () => {
    try {
      await updateOwnUser({ verification: '' })
      toast.push('You have been un-verified. You may now edit your Username or Faction.', { classes: ['successToast'] })
      showUnverifyConfirm = false
    } catch (err) {
      console.error('Unverify error:', err)
      toast.push('An error occurred while un-verifying. Please try again later.', { classes: ['errorToast'] })
    }
  }

  let disableConfirmButton = $state(false)

  function showConfirmationPrompt () {
    showUnverifyConfirm = true
    disableConfirmButton = true

    setTimeout(() => {
      disableConfirmButton = false
    }, 1000) // Delay to avoid misclick
  }

  let exportingData = $state(false)

  const handleExportData = async () => {
    exportingData = true
    try {
      // pb.send only parses JSON/text, so fetch the ZIP archive directly with
      // the current auth token.
      const headers = pb.authStore.token ? { Authorization: pb.authStore.token } : {}
      const res = await fetch(pb.buildURL('/api/gdpr/export'), { headers })

      if (!res.ok) {
        let errBody = null
        try { errBody = await res.json() } catch {}
        console.error('Data export error:', res.status, errBody)
        const msg = res.status === 429
          ? 'Too many export requests. Please wait a bit and try again.'
          : 'Could not export your data. Please try again later.'
        toast.push(msg, { classes: ['errorToast'] })
        return
      }

      const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
      if (contentType !== 'application/zip') {
        console.error('Unexpected export content type:', contentType)
        toast.push('Could not export your data. Please try again later.', { classes: ['errorToast'] })
        return
      }

      const blob = await res.blob()
      const today = new Date().toISOString().slice(0, 10)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `ingress-plus-export-${today}.zip`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.push('Your data export has been downloaded.', { classes: ['successToast'] })
    } catch (err) {
      console.error('Data export error:', err)
      toast.push('Could not export your data. Please try again later.', { classes: ['errorToast'] })
    } finally {
      exportingData = false
    }
  }

  // Matches the backend contract: require the exact current username, or the
  // account email if no username has been set yet. Read raw fields rather than
  // the display fallbacks ('NONE' / 'UNKNOWN') above.
  const rawUsername = $derived($authData?.baseModel?.username || '')
  const rawEmail = $derived($authData?.baseModel?.email || '')
  const deleteConfirmTarget = $derived(rawUsername || rawEmail)
  const deleteConfirmLabel = $derived(rawUsername ? 'username' : 'email address')

  let showDeleteConfirm = $state(false)
  let deleteConfirmLocked = $state(false)
  let deleteConfirmInput = $state('')
  let acknowledgeDeletePlugins = $state(false)
  let loadingDeleteDetails = $state(false)
  let authoredPlugins = $state([])
  let pluginLoadFailed = $state(false)
  let hasLinkedPlayer = $state(false)
  let playersLoadFailed = $state(false)
  let deletingAccount = $state(false)
  let deleteTriggerEl = $state(null)
  let deleteConfirmInputEl = $state(null)

  let deleteLockTimer = null
  let deleteLoadSeq = 0

  const confirmMatches = $derived(
    deleteConfirmTarget !== '' && deleteConfirmInput === deleteConfirmTarget
  )
  const canConfirmDelete = $derived(
    !deleteConfirmLocked &&
    !loadingDeleteDetails &&
    !pluginLoadFailed &&
    !deletingAccount &&
    confirmMatches &&
    (authoredPlugins.length === 0 || acknowledgeDeletePlugins)
  )

  const loadDeleteDetails = async () => {
    const uid = $authData?.baseModel?.id
    if (!uid) return
    const seq = ++deleteLoadSeq
    loadingDeleteDetails = true
    authoredPlugins = []
    pluginLoadFailed = false
    hasLinkedPlayer = false
    playersLoadFailed = false

    const [pluginsResult, playersResult] = await Promise.allSettled([
      pb.collection('iitc_plugins').getFullList({
        filter: pb.filter('author = {:uid}', { uid }),
        sort: 'name',
        requestKey: null
      }),
      pb.collection('players').getFullList({ requestKey: null })
    ])

    if (seq !== deleteLoadSeq) return

    if (pluginsResult.status === 'fulfilled') {
      authoredPlugins = pluginsResult.value
    } else if (pluginsResult.reason?.status !== 404) {
      console.error('Could not load authored IITC plugins:', pluginsResult.reason)
      pluginLoadFailed = true
    }

    if (playersResult.status === 'fulfilled') {
      hasLinkedPlayer = playersResult.value.length > 0
    } else if (playersResult.reason?.status !== 404) {
      console.error('Could not load linked Mediagress players:', playersResult.reason)
      playersLoadFailed = true
    }

    loadingDeleteDetails = false
  }

  const openDeleteConfirm = async () => {
    showDeleteConfirm = true
    deleteConfirmInput = ''
    acknowledgeDeletePlugins = false
    deleteConfirmLocked = true
    if (deleteLockTimer) clearTimeout(deleteLockTimer)
    deleteLockTimer = setTimeout(() => {
      deleteConfirmLocked = false
      deleteLockTimer = null
    }, 1000) // Delay to avoid misclick, matching the un-verify confirm above
    loadDeleteDetails()
    await tick()
    deleteConfirmInputEl?.focus()
  }

  const closeDeleteConfirm = async () => {
    showDeleteConfirm = false
    deleteConfirmInput = ''
    acknowledgeDeletePlugins = false
    deleteLoadSeq += 1
    if (deleteLockTimer) {
      clearTimeout(deleteLockTimer)
      deleteLockTimer = null
    }
    deleteConfirmLocked = false
    await tick()
    deleteTriggerEl?.focus()
  }

  const handleDeleteAccount = async () => {
    if (!canConfirmDelete) return
    deletingAccount = true
    // Scope try/catch strictly to the API request: once the server confirms
    // deletion, pb.authStore.clear() triggers the signed-out $effect redirect
    // and can abort a concurrent goto(), which must never be misreported as
    // "Nothing was changed".
    try {
      await pb.send('/api/gdpr/delete', {
        method: 'POST',
        body: {
          confirm: deleteConfirmInput,
          deletePlugins: authoredPlugins.length > 0 ? acknowledgeDeletePlugins : false
        }
      })
    } catch (err) {
      console.error('Account deletion error:', err)
      const code = err?.response?.error
      if (code === 'confirm_mismatch') {
        toast.push(`Confirmation did not match your ${deleteConfirmLabel}. Please check the spelling and try again.`, { classes: ['errorToast'] })
      } else if (code === 'plugins_not_acknowledged') {
        toast.push('Please acknowledge that your authored IITC plugins will be deleted before continuing.', { classes: ['errorToast'] })
        loadDeleteDetails()
      } else if (err?.status === 429) {
        toast.push('Too many requests. Please wait a bit and try again.', { classes: ['errorToast'] })
      } else {
        toast.push('Could not delete your account. Nothing was changed; please try again later.', { classes: ['errorToast'] })
      }
      deletingAccount = false
      return
    }

    // Restore an active admin impersonation session BEFORE/INSTEAD of
    // clearing pb.authStore so the admin ends up signed back in as
    // themselves. For a normal user, pb.authStore.clear() triggers
    // Header.svelte's onChange listener, which resets authData/ownedBadges.
    const wasImpersonating = restoreImpersonation()
    if (!wasImpersonating) {
      pb.authStore.clear()
    }
    const successMessage = wasImpersonating && pb.authStore.isValid
      ? 'Account deleted. Restored your previous session.'
      : 'Your account has been permanently deleted.'
    toast.push(successMessage, { classes: ['successToast'] })
    goto(resolve('/')).catch(() => {})
  }

  onDestroy(() => {
    if (deleteLockTimer) clearTimeout(deleteLockTimer)
  })
</script>

<svelte:head>
  <title>Ingress Plus &middot; Settings</title>
</svelte:head>

{#snippet toggleRow({ checked, onToggle, label, explanation, onTitle, offTitle, onStatus, offStatus })}
  <div class="field">
    <label class="checkbox-label">
      <button type="button" class="checkbox-toggle" onclick={onToggle} title={checked ? onTitle : offTitle}>
        <img class="checkbox" src="/images/{checked ? 'checkbox_on' : 'checkbox_off'}.png" alt="Checkbox" />
      </button>
      <b>{label}</b> - {checked ? onStatus : offStatus}
    </label>
    <p class="explanation">{explanation}</p>
  </div>
{/snippet}

<section>
  {#if $authData.isValid}
    <h2>
      {#key reloadKey}
        <AgentName user={{ username }} linkable={false} factionLogo={true} />
      {/key}
    </h2>
    <p class="subtitle">Manage your Agent details, privacy, and account.</p>
    <p class="back-link"><a href={resolve('/agent')}>&larr; Back to Profile</a></p>

    <div class="settings-grid">
      <div class="card identity">
        <h3>Agent details</h3>
        <img class="profilePicture" src={$authData?.baseModel?.avatar.slice(0, -6)} alt={username} />

        {#if verified}
          <p class="locked-note">Your Username and Faction are locked while your account is verified - un-verify below to change them.</p>
        {/if}

        <div class="field">
          <label for="settings-username">Username</label>
          <input
            id="settings-username"
            type="text"
            maxlength="15"
            bind:value={newUsername}
            disabled={verified}
            class:locked={verified}
            style="color: var(--color-faction-{selectedFaction || 'unaligned'})"
          />
          <p class="explanation">
            Your public Agent name, shown across Ingress Plus. 3-15 characters, letters and numbers only.
          </p>
        </div>

        <div class="field">
          <label for="settings-faction">Faction</label>
          <select
            id="settings-faction"
            bind:value={selectedFaction}
            disabled={verified}
            class:locked={verified}
            style="color: var(--color-faction-{selectedFaction || 'unaligned'})"
          >
            <option value="enlightened">Enlightened</option>
            <option value="resistance">Resistance</option>
            {#if supporter === true}
              <option value="machina">MACHINA</option>
            {/if}
          </select>
          <p class="explanation">
            Colors your Agent name and some site theming to match your Faction.
            {#if supporter === true}
              As a Supporter, Machina is available to you too!
            {/if}
          </p>
        </div>

        <button type="button" class="cta identity-save" disabled={verified} class:locked={verified} onclick={saveIdentity}>
          Save Username &amp; Faction
        </button>

        <div class="field">
          <p><b>User ID:</b> <code>ING+{userId}</code></p>
          <p class="explanation">Your internal Ingress Plus identifier.</p>
        </div>
        <div class="field">
          <p><b>E-mail:</b> <code>{email}</code></p>
        </div>
      </div>

      <div class="card">
        <h3>Privacy &amp; Notifications</h3>
        {@render toggleRow({
          checked: $authData.baseModel.public,
          onToggle: togglePublic,
          label: 'Profile visibility',
          explanation: `When public, anyone can view your earned badges at ingress.plus/agent/${newUsername}. When private, only you can see it.`,
          onTitle: 'Make Profile private',
          offTitle: 'Make Profile public',
          onStatus: 'Public',
          offStatus: 'Private'
        })}
        {@render toggleRow({
          checked: $authData.baseModel.newsletterOptIn,
          onToggle: toggleNewsletter,
          label: 'Newsletter emails',
          explanation: 'Occasional emails such as new features and announcements. You will still receive emails for important account updates regardless of this setting.',
          onTitle: 'Unsubscribe from newsletters',
          offTitle: 'Subscribe to newsletters',
          onStatus: 'Subscribed',
          offStatus: 'Not subscribed'
        })}
      </div>

      {#if $featureFlags.PLUGIN_STORE_ENABLED}
        <IITCDevices />
      {/if}

      {#if verified || $featureFlags.VERIFICATION_ENABLED}
        <div class="card verification">
          <h3>Verification</h3>
          {#if verified}
            {#if $featureFlags.VERIFICATION_ENABLED}
              <p>You are currently verified. You need to un-verify to change your Username or Faction.</p>
            {:else}
              <p>Verification is currently disabled. You must un-verify to edit your Username or Faction.</p>
            {/if}
            <div class="unverify-controls">
              {#if showUnverifyConfirm}
                {#if !$featureFlags.VERIFICATION_ENABLED}
                  <p class="unverify-warning">Verification is disabled and you will not be able to re-verify yourself.</p>
                {/if}
                <button
                  class="danger-button"
                  disabled={disableConfirmButton}
                  onclick={handleUnverify}
                  title={disableConfirmButton ? 'Please wait...' : 'Click to Confirm Un-Verify'}>Click to Confirm Un-Verify</button>
                <button class="secondary-button" onclick={() => { showUnverifyConfirm = false }}>Cancel</button>
              {:else}
                <button class="secondary-button" onclick={showConfirmationPrompt}>Un-Verify Account</button>
              {/if}
            </div>
          {:else}
            <p>You are not verified. You may change your Username or Faction.</p>
          {/if}
        </div>
      {/if}

      {#if supporter === true}
        <div class="card">
          <h3>Supporter Perks</h3>
          {@render toggleRow({
            checked: $authData.baseModel.hasUsernameGlow,
            onToggle: handleToggleUsernameGlow,
            label: 'Glowing username',
            explanation: 'Adds an animated shimmer and glow effect to your Agent name across the site, colored to match your Faction. Purely cosmetic.',
            onTitle: 'Disable glowing username',
            offTitle: 'Enable glowing username',
            onStatus: 'Enabled',
            offStatus: 'Disabled'
          })}
          <p class="preview">
            Preview:
            {#key reloadKey}
              <AgentName user={{ username }} linkable={false} factionLogo={true} />
            {/key}
          </p>
        </div>
      {/if}

      <div class="card">
        <h3>Account Actions</h3>
        <p class="explanation">Want to go through the setup steps again? You can revisit the Onboarding anytime.</p>
        <button type="button" class="secondary-button" onclick={() => goto(resolve('/onboarding'))}>Return to Onboarding</button>
      </div>

      <div class="card your-data">
        <h3>Your data</h3>

        <div class="data-subsection">
          <p class="explanation">
            Download a ZIP archive of your Ingress Plus account data containing a readable report
            (<code>report.html</code>) and machine-readable data (<code>data.json</code>), covering your profile,
            badge progress, connected IITC devices, authored plugins metadata, linked Mediagress records, and bug reports.
          </p>
          <div class="data-controls">
            <button
              type="button"
              class="secondary-button"
              disabled={exportingData}
              onclick={handleExportData}
            >
              {exportingData ? 'Preparing export…' : 'Download my data (ZIP)'}
            </button>
          </div>
        </div>

        <div class="data-subsection delete-subsection">
          <p class="explanation">
            Permanently delete your Ingress Plus account and associated data. This cannot be undone.
          </p>
          {#if showDeleteConfirm}
            <div class="delete-confirm-box">
              <p class="delete-warning">
                This action is permanent and cannot be undone. Download a copy of your data above first if you want to keep it.
              </p>
              <p class="explanation">
                Deleting your account permanently removes your profile, saved stat-import API keys, linked OAuth sign-in,
                badge progress, connected IITC devices, any IITC plugins you authored, and bug reports, comments, and upvotes you submitted.
              </p>

              {#if loadingDeleteDetails}
                <p class="explanation" role="status" aria-live="polite">Checking your authored plugins and Mediagress link…</p>
              {:else}
                {#if playersLoadFailed}
                  <p class="explanation" role="status" aria-live="polite">
                    Could not check whether your account is linked to Mediagress.
                    <button type="button" class="link-button" onclick={loadDeleteDetails} disabled={loadingDeleteDetails}>Retry</button>
                  </p>
                {:else if hasLinkedPlayer}
                  <p class="explanation">
                    Your account is linked to Mediagress. Your Mediagress data will be handled automatically:
                    Media you discovered first will remain in the catalogue with your attribution removed, and your upload records will be deleted.
                  </p>
                {:else}
                  <p class="explanation">
                    If you have uploaded Media to Mediagress in the past, then they are not currently linked to you and cannot be deleted automatically.
                    To delete your Mediagress uploads, contact <a href="mailto:help@ingress.plus">help@ingress.plus</a> and mention your Ingress Agent name under which you have uploaded Media.
                    {#if $featureFlags.VERIFICATION_ENABLED}
                      Alternatively, you can also <a href={resolve('/verify')}>verify your account</a> via IITC to link past Mediagress uploads to your Ingress Plus account, after which they are automatically deleted once you delete your Ingress Plus account.
                    {/if}
                  </p>
                {/if}

                {#if authoredPlugins.length > 0}
                  <div class="plugin-delete-box">
                    <p class="delete-warning">
                      The following IITC {authoredPlugins.length === 1 ? 'plugin' : 'plugins'} you authored (and all uploaded versions) will also be permanently deleted:
                    </p>
                    <ul class="plugin-list">
                      {#each authoredPlugins as plugin (plugin.id)}
                        <li>{plugin.name || plugin.slug}</li>
                      {/each}
                    </ul>
                    <label class="plugin-ack-label">
                      <input type="checkbox" bind:checked={acknowledgeDeletePlugins} disabled={deletingAccount} />
                      <span>I understand that my authored IITC {authoredPlugins.length === 1 ? 'plugin' : 'plugins'} will be permanently deleted.</span>
                    </label>
                  </div>
                {:else if pluginLoadFailed}
                  <p class="explanation" role="status" aria-live="polite">
                    Could not check whether you author any IITC plugins. Deletion is disabled until we can load them.
                    <button type="button" class="link-button" onclick={loadDeleteDetails} disabled={loadingDeleteDetails}>Retry</button>
                  </p>
                {/if}
              {/if}

              <div class="field">
                <label for="delete-account-confirm">
                  Type your {deleteConfirmLabel} (<code>{deleteConfirmTarget}</code>) to confirm
                </label>
                <input
                  bind:this={deleteConfirmInputEl}
                  id="delete-account-confirm"
                  type="text"
                  autocomplete="off"
                  placeholder={deleteConfirmTarget}
                  bind:value={deleteConfirmInput}
                  disabled={deletingAccount}
                />
              </div>

              <div class="unverify-controls">
                <button
                  type="button"
                  class="danger-button"
                  disabled={!canConfirmDelete}
                  onclick={handleDeleteAccount}
                  title={deleteConfirmLocked ? 'Please wait...' : 'Permanently delete your account'}
                >
                  {deletingAccount ? 'Deleting account…' : 'Permanently Delete Account'}
                </button>
                <button
                  type="button"
                  class="secondary-button"
                  disabled={deletingAccount}
                  onclick={closeDeleteConfirm}
                >
                  Cancel
                </button>
              </div>
            </div>
          {:else}
            <div class="data-controls">
              <button bind:this={deleteTriggerEl} type="button" class="danger-button" onclick={openDeleteConfirm}>Delete my account</button>
            </div>
          {/if}
        </div>
      </div>
    </div>
  {:else}
    <p style="margin-top:2em;">
      You are currently not logged in. Please log in first.
    </p>
  {/if}
</section>

<style>
  section {
    max-width: 1000px;
    margin: auto;
    padding: 0 1em;
    line-height: 1.2em;
    margin-top: 2em;
  }
  h2 {
    text-align: center;
    text-shadow: 0 0 10px black;
    margin-bottom: 0.25em;
  }
  p.subtitle {
    text-align: center;
    margin: 0 auto;
    color: rgba(255, 255, 255, 0.6);
  }
  p.back-link {
    text-align: center;
    margin: 0.5em auto 0;
  }
  p {
    text-align: center;
    margin: auto;
    max-width: 800px;
  }

  img.checkbox {
    height: 1.25em;
    vertical-align: sub;
    margin: 0 0.25em;
  }
  img.profilePicture {
    display: block;
    margin: 0 auto 1em;
    max-width: 160px;
    box-shadow: #9593c3 0px 0px 5px 1px;
    border-radius: 6px;
  }

  div.settings-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1em;
    margin-top: 1.5em;
  }
  @media (max-width: 700px) {
    div.settings-grid {
      grid-template-columns: 1fr;
    }
  }
  div.card {
    display: flex;
    flex-direction: column;
    gap: 1em;
    text-align: left;
    padding: 1em;
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.03);
    box-sizing: border-box;
  }
  div.card.identity {
    grid-column: 1 / -1;
  }
  div.card.verification {
    border-left: 4px solid #e07b54;
  }
  div.card.your-data {
    grid-column: 1 / -1;
  }
  div.data-subsection {
    display: flex;
    flex-direction: column;
    gap: 0.75em;
  }
  div.delete-subsection {
    padding-top: 1em;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
  }
  div.data-controls {
    display: flex;
    align-items: center;
    gap: 1em;
    flex-wrap: wrap;
  }
  div.delete-confirm-box {
    display: flex;
    flex-direction: column;
    gap: 0.85em;
    padding: 0.9em;
    border: 1px solid rgba(224, 123, 84, 0.45);
    border-left: 4px solid #e07b54;
    border-radius: 6px;
    background: rgba(224, 123, 84, 0.06);
  }
  p.delete-warning {
    color: #e07b54;
    font-weight: bold;
  }
  div.card p.explanation a {
    text-decoration: underline;
  }
  button.link-button {
    color: #fff;
    font-size: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  button.link-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  div.plugin-delete-box {
    display: flex;
    flex-direction: column;
    gap: 0.5em;
    padding: 0.75em;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.2);
  }
  ul.plugin-list {
    margin: 0;
    padding-left: 1.25em;
  }
  label.plugin-ack-label {
    display: flex;
    align-items: flex-start;
    gap: 0.5em;
    cursor: pointer;
    font-size: 0.9em;
  }
  label.plugin-ack-label input[type=checkbox] {
    margin-top: 0.2em;
    cursor: pointer;
  }
  div.card h3 {
    margin: 0;
    text-align: center;
    text-shadow: 0 0 10px black;
  }
  div.card p {
    text-align: left;
    margin: 0;
    max-width: none;
  }

  div.field {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.35em;
    margin: 0;
  }
  div.field label {
    font-weight: bold;
  }
  div.field label.checkbox-label {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.5em;
    cursor: pointer;
  }
  div.field input[type=text],
  div.field select {
    width: 100%;
    box-sizing: border-box;
  }
  button.checkbox-toggle {
    background: none;
    border: none;
    cursor: pointer;
    padding: 0;
    line-height: 0;
  }
  button.identity-save {
    max-width: none;
    width: 100%;
  }
  p.explanation {
    margin: 0;
    font-size: 0.85em;
    color: rgba(255, 255, 255, 0.6);
  }
  p.locked-note {
    margin: 0;
    font-size: 0.9em;
    color: #e07b54;
  }
  input.locked,
  select.locked,
  button.locked {
    cursor: not-allowed;
    opacity: 0.5;
  }

  p.preview {
    display: flex;
    align-items: center;
    gap: 0.5em;
  }

  .secondary-button {
    padding: 0.5em 1em;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 6px;
    color: rgba(255, 255, 255, 0.85);
    cursor: pointer;
  }
  .secondary-button:hover {
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
  }
  .secondary-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .danger-button {
    padding: 0.5em 1em;
    background-color: #e07b54;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
  }
  .danger-button:hover {
    background-color: #c96a45;
  }
  .danger-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  div.unverify-controls {
    display: flex;
    align-items: center;
    gap: 1em;
    flex-wrap: wrap;
  }
  p.unverify-warning {
    color: #e07b54;
    margin-bottom: 0.75em;
  }
</style>
