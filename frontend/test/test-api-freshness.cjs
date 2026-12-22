const assert = require('node:assert/strict')
const { QueryClient } = require('@tanstack/react-query')
const { source } = require('./support/source.cjs')
;(async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  let reads = 0, focus, options
  const { useApi, API_STALE_TIME } = source('src/lib/hook.ts', {
    react: { useCallback: fn => fn },
    'expo-router': { useFocusEffect: fn => { focus = fn } },
    '@tanstack/react-query': { useQueryClient: () => client, useQuery: value => { options = value; return {} } },
    'lib/api': { api: async () => ({ revision: ++reads }) },
  })
  useApi('/tools?warehouse_id=QLD')
  await client.fetchQuery(options)
  focus()
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(reads, 1)
  await client.invalidateQueries({ refetchType: 'none' })
  focus()
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(reads, 2, 'Invalidated data must fetch inside freshness window')
  client.setQueryData(options.queryKey, { revision: 2 }, { updatedAt: Date.now() - API_STALE_TIME - 1 })
  focus()
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(reads, 3, 'Stale data must fetch on focus')
  useApi(null)
  assert.equal(options.enabled, false)
  focus()
  assert.equal(reads, 3)
  client.clear()
  console.log('Fresh focus reuses cache; invalidation, expiry and disabled queries preserve freshness boundaries.')
})().catch(error => { console.error(error); process.exitCode = 1 })
