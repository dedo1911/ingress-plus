<script>
  import { resolve } from '$app/paths'
</script>

<svelte:head>
    <title>Ingress Plus &middot; Privacy policy</title>
</svelte:head>

<div>
  <h1>Privacy Policy for Ingress Plus</h1>
    <p><em>Effective date: August 18th, 2026 (last updated: December 19th, 2026)</em></p>

    <p>Welcome, Agent, to Ingress Plus! This project was created to support the Ingress community and enhance your experience in the field.
    We take your privacy seriously. This Privacy Policy explains what information we collect, how we use it,
    and what choices you have about your data. We aim to be transparent so you can use Ingress Plus without worries.
    By using Ingress Plus or its related plugins, you agree to this Privacy Policy. Thank you for being part of the community — see you out there!</p>

    <h2>1. Personal Data Collected</h2>

    <h3>1.1 When Not Registered (Visitors)</h3>
    <p>When you access Ingress Plus without registering an account, the following data may be collected automatically:</p>
    <ul>
        <li>IP address</li>
        <li>Date and time a resource was requested</li>
        <li>User agent of your browser (Browser type, version, Operating System)</li>
        <li>URL of the requested resource</li>
        <li>URL of the referring page (Referrer)</li>
    </ul>

    <h3>1.2 When Registered (Users with Account)</h3>
    <p>When you register or log in via OAuth (currently supported provider: <a href="https://policies.google.com/?hl=en" target="_blank" rel="noopener noreferrer">Google</a>),
      we additionally collect the following data as provided by the OAuth service:</p>
    <ul>
        <li>Email address</li>
        <li>URL to your avatar</li>
        <li>Display name</li>
        <li>OAuth provider name and provider user ID</li>
    </ul>
    <p>We also store login-origin records (a device/browser fingerprint for each sign-in) for account security; these are included in your data export.</p>
    <p>Additionally, if set by the user:</p>
    <ul>
        <li>Agent name</li>
        <li>Faction</li>
    </ul>
    <p>Further data may be collected depending on which site features you use, for example:</p>
    <ul>
        <li>Acquired badges</li>
        <li>Text and pictures submitted via bug reports</li>
        <li>Supporter Status</li>
    </ul>

    <h3>1.3 When Submitting Media via the IITC Mediagress Plugin</h3>
    <p>When using the Mediagress plugin, we collect the following data:</p>
    <ul>
        <li>Ingress username as reported by IITC</li>
        <li>Media item data, including:
            <ul>
                <li>Timestamp of when the Media was acquired</li>
                <li>A keyed cryptographic hash of your internal Ingress player ID (the raw player ID is not stored)</li>
            </ul>
        </li>
        <li>IP address</li>
        <li>Date and time a resource was requested</li>
        <li>User agent of your browser (Browser type, version, Operating System)</li>
        <li>URL of the requested resource</li>
        <li>URL of the referring page (Referrer)</li>
    </ul>

    <h3>1.4 Data Stored on Your System</h3>
    <p>Ingress Plus may store the following data on your device:</p>
    <ul>
        <li>Authentication session data (stored in browser localStorage)</li>
        <li>Site settings (stored in browser localStorage)</li>
        <li>Timestamp of your last Media upload (plugin)</li>
        <li>List of uploaded Media (plugin)</li>
    </ul>

    <h3>1.5 Third-Party Resources Loaded By Your Browser</h3>
    <p>Regardless of whether you are registered, our website loads the "Exo" and "Kode Mono" fonts directly from
      <a href="https://policies.google.com/?hl=en" target="_blank" rel="noopener noreferrer">Google</a>'s Google Fonts
      servers rather than hosting them ourselves. As a result, your browser sends your IP address and standard
      request data (as described in section 1.1) directly to Google when a page loads.</p>
    <p>The map in the MU Calculator loads its tiles directly from
      <a href="https://osmfoundation.org/wiki/Privacy_Policy" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'s
      tile servers, so your browser likewise sends your IP address and standard request data to the OpenStreetMap
      Foundation while you use it.</p>

    <h3>1.6 Optional Third-Party Stat Import</h3>
    <p>The Badges page offers optional tools to import your game statistics from third-party stat-tracking
      services (currently <a href="https://www.agent-stats.com" target="_blank" rel="noopener noreferrer">Agent Stats</a>,
      <a href="https://the-grid.org" target="_blank" rel="noopener noreferrer">The Grid</a>, and
      <a href="https://the-grid.blue" target="_blank" rel="noopener noreferrer">Stats Tracker Pro</a>). If you choose to use
      one, you provide an API key for that service, which we use to retrieve your statistics and match them against
      Ingress Plus badges. If you choose to save an API key to your profile for future use, it is stored alongside
      your other account data. These services are independent projects, not affiliated with or vetted by Ingress
      Plus - please review their own privacy practices before connecting an account.</p>

    <h3>1.7 IITC Plugin Store</h3>
    <p>If you connect a browser to the IITC Plugin Store, we store a device label, a cryptographic hash of the
      connection token (not the raw token), and the timestamp of when it was last used. If you publish plugins as
      an author, we additionally store your plugin metadata, icon, uploaded userscript versions, and access rules.</p>

    <h2>2. Purposes of Data Usage</h2>
    <p>We use your data for the following purposes:</p>
    <ul>
        <li>Operating and maintaining the website and related plugins</li>
        <li>Ensuring site security and troubleshooting technical issues</li>
        <li>Providing personalized user experiences</li>
        <li>Contacting you via email for important site updates, such as changes to Terms of Service or security alerts</li>
        <li>Contacting you via email for other purposes, if you have opted in</li>
        <li>Displaying your Agent name, Faction, and badges publicly if your profile is set to public</li>
        <li>Retrieving your statistics from a third-party service you've connected, if you choose to use the optional stat import tool, to help identify which badges you've earned</li>
    </ul>

    <h2>3. User Rights</h2>
    <p>You have the following rights regarding your personal data:</p>
    <ul>
        <li><strong>Change your data:</strong> You can edit certain personal data (such as Agent name and Faction) via your <a href={resolve('/agent/settings')}>profile settings</a>, or you may contact the site admins for other changes.</li>
        <li><strong>Access your data:</strong> You can download a ZIP copy of your account data at any time using the <em>Download my data (ZIP)</em> button in the <em>Your data</em> section of your <a href={resolve('/agent/settings')}>profile settings</a> (uploaded files such as bug-report attachments and plugin files are listed by filename rather than embedded). The archive contains a human-readable report (<code>report.html</code>), the machine-readable export (<code>data.json</code>), and a field dictionary (<code>data-dictionary.json</code>). You may also contact the site admins if you need assistance.</li>
        <li><strong>Delete your data:</strong> You can permanently delete your account and associated data directly using the <em>Delete my account</em> flow in the <em>Your data</em> section of your <a href={resolve('/agent/settings')}>profile settings</a>. This deletes your account, badge progress, connected IITC devices, authored IITC plugins and versions, and bug reports, comments, and upvotes. For Mediagress, attribution is only removed automatically (with discovered Media items kept in the catalogue without attribution and your upload records deleted) for records linked to your account through verification; any other Mediagress uploads are handled by request via <a href="mailto:help@ingress.plus">help@ingress.plus</a>.</li>
    </ul>
    <p>Self-service data exports and account deletion apply to the live application database and do not include or
      remove server logs, backups, or third-party copies. Server logs (which include IP addresses) are kept for
      3 days, and automated database backups are kept for 7 days, so deleted data can remain in backups for up to
      7 days after deletion. Copies already sent to or processed by third-party services (such as Telegram
      notifications, Mailjet email delivery, and Cloudflare network and security logs) are governed by their own
      retention policies.</p>

    <h2>4. Contact</h2>
    <p>If you have any questions about this Privacy Policy or would like to exercise your rights,
      please contact the site administrators via <a href="mailto:help@ingress.plus"
      >help@ingress.plus</a
    >.</p>

    <h2>5. Changes to this Policy</h2>
    <p>We may update this Privacy Policy from time to time. We will notify users of any significant changes, and the latest version will always be available on our website.</p>
</div>

<style>
  div {
    max-width: 1000px;
    margin: auto;
    padding: 0 1em;
    line-height: 1.2em;
  }
  p {
    text-align: justify;
  }
  h1, h2, h3 {
    text-align: center;
  }
</style>
