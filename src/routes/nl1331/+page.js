import { throwLoadError } from '#lib/load.js'
import { pb } from '#lib/pocketbase/index.js'

export async function load ({ fetch, parent }) {
  const { featureFlags } = await parent()
  // Skip querying PocketBase while the flag is off so a direct hit to /nl1331
  // before the collections exist (or while disabled) doesn't fail SSR with a
  // 404/502 before the client redirect runs.
  if (!featureFlags?.NL1331_TRACKER_ENABLED) {
    return { portals: [], counts: [] }
  }

  try {
    const [portals, counts] = await Promise.all([
      pb.collection('nl1331_portals').getFullList({ fetch }),
      pb.collection('nl1331_counts').getFullList({ fetch })
    ])
    // Returned rather than written into a store: this load also runs on the
    // server, where module-level stores are shared by every concurrent SSR
    // request.
    return { portals, counts }
  } catch (err) {
    throwLoadError(err)
  }
}
