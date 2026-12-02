import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function parseArgs(argv) {
  const args = {
    run: false,
    url: process.env.EVAL_ENDPOINT_URL || 'http://localhost:8080/api/bug-reports/draft',
    cases: path.join(__dirname, 'cases.json'),
    out: path.join(__dirname, 'results', 'latest.json'),
  }

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--run') {
      args.run = true
    } else if (token === '--url' && argv[i + 1]) {
      args.url = argv[i + 1]
      i += 1
    } else if (token === '--cases' && argv[i + 1]) {
      args.cases = path.resolve(argv[i + 1])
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
        'Aborted: --run is required before sending requests to the draft endpoint',
        '(the endpoint may make paid AI provider calls).',
        '',
        'Usage:',
        '  node eval/run-eval.mjs --run [--url <endpoint>] [--out <output-json>]',
      ].join('\n'),
    )
    process.exit(1)
  }

  const rawCases = fs.readFileSync(args.cases, 'utf8')
  const cases = JSON.parse(rawCases)
  const results = []
  let apiFailures = 0

  for (const testCase of cases) {
    let status = 0
    let responseBody = null

    try {
      const res = await fetch(args.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportText: testCase.reportText }),
      })
      status = res.status
      const text = await res.text()
      try {
        responseBody = JSON.parse(text)
      } catch {
        responseBody = { raw: text }
      }
      if (!res.ok) {
        apiFailures += 1
      }
    } catch (err) {
      apiFailures += 1
      responseBody = { error: err instanceof Error ? err.message : String(err) }
    }

    results.push({
      caseId: testCase.id,
      platform: testCase.platform,
      category: testCase.category,
      status,
      response: responseBody,
    })

    console.log(`${testCase.id}: HTTP ${status}`)
  }

  const output = {
    ranAt: new Date().toISOString(),
    endpoint: args.url,
    caseCount: cases.length,
    apiFailures,
    results,
  }

  fs.mkdirSync(path.dirname(args.out), { recursive: true })
  fs.writeFileSync(args.out, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
  console.log(`\nSaved ${results.length} results (${apiFailures} API failures) to ${args.out}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
