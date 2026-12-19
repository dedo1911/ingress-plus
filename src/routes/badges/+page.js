import { throwLoadError } from '#lib/load.js'
import { pb } from '#lib/pocketbase/index.js'
import sortBy from 'lodash.sortby'

export async function load ({ fetch }) {
  try {
    const items = await pb.collection('categories').getFullList({
      sort: '-sorting',
      expand: 'badges_via_category',
      fields: [
        'id',
        'title',
        'tiers',
        // Subcategories point at their parent; the parent's sorting orders it.
        'parent',
        'sorting',
        'expand.badges_via_category.collectionId',
        'expand.badges_via_category.id',
        'expand.badges_via_category.image',
        'expand.badges_via_category.title',
        'expand.badges_via_category.description',
        'expand.badges_via_category.unobtainable',
        'expand.badges_via_category.hasPlaceholderData',
        'expand.badges_via_category.wings_possible',
        'expand.badges_via_category.ai_status',
        // Needed by the sort below - without it every badge's sorting is
        // undefined and sortBy degrades to a no-op.
        'expand.badges_via_category.sorting'
      ].join(','),
      fetch
    })
    // Returned rather than written into a store: this load also runs on the
    // server, where module-level stores are shared by every concurrent SSR
    // request (the same hazard pocketbase/index.js works around).
    const categories = items.map(i => {
      const r = { ...i, badges: i.expand ? sortBy(i.expand.badges_via_category || [], 'sorting').reverse() : [] }
      delete r.expand
      return r
    })
    return { categories }
  } catch (err) {
    throwLoadError(err)
  }
}
