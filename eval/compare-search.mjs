import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function parseArgs(argv) {
  const args = {
    run: false,
    baseUrl: process.env.EVAL_BASE_URL || 'http://localhost:8080',
    dataset: path.join(__dirname, 'issues-dataset.json'),
    queries: path.join(__dirname, 'duplicate-queries.json'),
    out: path.join(__dirname, 'results', 'search-comparison.json'),
  }

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--run') {
      args.run = true
    } else if (token === '--base-url' && argv[i + 1]) {
      args.baseUrl = argv[i + 1].replace(/\/$/, '')
      i += 1
    } else if (token === '--out' && argv[i + 1]) {
      args.out = path.resolve(argv[i + 1])
      i += 1
    }
  }

  return args
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (!args.run) {
    console.error(
      [
        'Aborted: --run is required before importing issues and querying the search endpoint.',
        '',
        'Usage:',
        '  node eval/compare-search.mjs --run [--base-url http://localhost:8080] [--out eval/results/search-comparison.json]',
      ].join('\n'),
    )
    process.exit(1)
  }

  const dataset = JSON.parse(fs.readFileSync(args.dataset, 'utf8'))
  const queries = JSON.parse(fs.readFileSync(args.queries, 'utf8'))

  const importRes = await fetch(`${args.baseUrl}/api/issues/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dataset),
  })
  if (!importRes.ok) {
    throw new Error(`Issue import failed with HTTP ${importRes.status}: ${await importRes.text()}`)
  }
  const importSummary = await importRes.json()

  let knownDuplicateTotal = 0
  let knownDuplicateTop3Hits = 0
  let unrelatedTotal = 0
  let unrelatedZeroMatches = 0
  const results = []

  for (const query of queries) {
    const res = await fetch(`${args.baseUrl}/api/issues/similar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: query.projectId,
        title: query.title,
        actualBehaviour: query.actualBehaviour,
        expectedBehaviour: query.expectedBehaviour,
      }),
    })

    if (!res.ok) {
      throw new Error(`Search failed for ${query.id} with HTTP ${res.status}: ${await res.text()}`)
    }

    const body = await res.json()
    const top3Ids = (body.matches || []).map((m) => m.issueId)
    let hitInTop3 = null

    if (query.expectedDuplicateIssueId) {
      knownDuplicateTotal += 1
      hitInTop3 = top3Ids.includes(query.expectedDuplicateIssueId)
      if (hitInTop3) {
        knownDuplicateTop3Hits += 1
      }
    } else {
      unrelatedTotal += 1
      if (top3Ids.length === 0) {
        unrelatedZeroMatches += 1
      }
    }

    results.push({
      id: query.id,
      kind: query.kind,
      projectId: query.projectId,
      searchMode: body.searchMode,
      expectedDuplicateIssueId: query.expectedDuplicateIssueId,
      top3Ids,
      hitInTop3,
    })

    console.log(
      `${query.id} (${body.searchMode}): top3=[${top3Ids.join(', ')}] expected=${query.expectedDuplicateIssueId ?? 'none'}`,
    )
  }

  const summary = {
    ranAt: new Date().toISOString(),
    baseUrl: args.baseUrl,
    importSummary,
    knownDuplicateTotal,
    knownDuplicateTop3Hits,
    knownDuplicateTop3Rate:
      knownDuplicateTotal > 0 ? Number((knownDuplicateTop3Hits / knownDuplicateTotal).toFixed(3)) : 0,
    unrelatedTotal,
    unrelatedZeroMatches,
    results,
  }

  fs.mkdirSync(path.dirname(args.out), { recursive: true })
  fs.writeFileSync(args.out, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')

  console.log(
    `\nKnown duplicates in top 3: ${knownDuplicateTop3Hits}/${knownDuplicateTotal} (${Math.round(summary.knownDuplicateTop3Rate * 100)}%)`,
  )
  console.log(`Unrelated/out-of-scope queries with 0 matches: ${unrelatedZeroMatches}/${unrelatedTotal}`)
  console.log(`Saved comparison results to ${args.out}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
