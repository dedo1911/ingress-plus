import { redirect } from '@sveltejs/kit'
import { throwLoadError } from '#lib/load.js'
import { pb } from '#lib/pocketbase/index.js'

export async function load ({ fetch, parent }) {
  const { featureFlags } = await parent()
  // Redirect before querying PocketBase so a direct hit while the flag is off
  // (or before the collections exist) returns 307 instead of an empty 200 or
  // a 404/502 error page. Runs on client-side navigation too.
  if (!featureFlags?.NL1331_TRACKER_ENABLED) {
    redirect(307, '/')
  }

  try {
    const [portals, counts, letterCounts] = await Promise.all([
      pb.collection('nl1331_portals').getFullList({ fetch }),
      pb.collection('nl1331_counts').getFullList({ fetch }),
      pb.collection('nl1331_letter_counts').getFullList({ fetch })
    ])
    // Returned rather than written into a store: this load also runs on the
    // server, where module-level stores are shared by every concurrent SSR
    // request.
    return { portals, counts, letterCounts }
  } catch (err) {
    throwLoadError(err)
  }
}
