import type {
  RepositoryInspectResponse,
  SecurityCompareResponse,
} from './types'

export type ReportType = 'COMPLETE' | 'SECURITY' | 'COMPLEXITY' | 'COMPARISON'
export type ReportFormat = 'PDF' | 'MARKDOWN'

export function buildClientMarkdownReport(
  snapshot: RepositoryInspectResponse,
  reportType: ReportType,
  isSample: boolean,
  comparison: SecurityCompareResponse | null,
): string {
  const includeComplexity = reportType === 'COMPLETE' || reportType === 'COMPLEXITY'
  const includeSecurity = reportType === 'COMPLETE' || reportType === 'SECURITY'
  const includeComparison =
    reportType === 'COMPARISON' || (reportType === 'COMPLETE' && comparison !== null)

  const titleMap: Record<ReportType, string> = {
    COMPLETE: 'Complete Repository Analysis Report',
    SECURITY: 'Security Analysis Report',
    COMPLEXITY: 'Project Complexity Report',
    COMPARISON: 'Security Comparison Report',
  }

  const lines: string[] = [
    `# ${titleMap[reportType]}${isSample ? ' (Sample Report)' : ''}`,
    '',
    '## 1. Repository & Snapshot Metadata',
    `- **Repository:** \`${snapshot.repository}\``,
    `- **GitHub URL:** https://github.com/${snapshot.repository}`,
    `- **Branch:** \`${snapshot.defaultBranch}\``,
    `- **Commit SHA:** \`${snapshot.commitSha}\` (\`${snapshot.shortSha}\`)`,
    `- **Result Source:** ${isSample ? 'Sample offline fixture' : 'Live repository snapshot'}`,
    '',
    '## 2. Executive Summary',
  ]

  if (includeComplexity && snapshot.complexity) {
    const c = snapshot.complexity
    lines.push(
      `- **Complexity (${c.scoringVersion}):** ${
        c.overallScore !== null ? `${c.overallScore}/100 (${c.difficultyBand})` : 'Not measured'
      }${c.provisional ? ' [Provisional]' : ''} — ${c.summary}`,
    )
  }
  if (includeSecurity && snapshot.securityDashboard) {
    const d = snapshot.securityDashboard
    lines.push(
      `- **Dependency Risk (${d.scoringVersion}):** ${
        d.dependencyRiskScore !== null ? `${d.dependencyRiskScore}/100 (${d.riskLevel})` : 'Unavailable'
      }${d.provisional ? ' [Provisional]' : ''} — ${d.summary}`,
    )
  }

  if (includeComplexity && snapshot.complexity) {
    lines.push('', '## 3. Complexity Categories (Measured)')
    for (const cat of snapshot.complexity.categories) {
      lines.push(
        `- **${cat.name} (${cat.weight}%):** ${
          cat.score !== null ? `${cat.score}/100` : 'Not measured'
        } — ${cat.explanation}`,
      )
    }
  }

  if (includeSecurity) {
    if (snapshot.dependencies) {
      const dep = snapshot.dependencies
      lines.push(
        '',
        '## 4. Dependency Inventory (Measured)',
        `- **Total Unique Packages:** ${dep.totalDependencies} (Direct: ${dep.directCount}, Transitive: ${dep.transitiveCount}, Unresolved: ${dep.unresolvedVersionCount})`,
      )
    }

    if (snapshot.vulnerabilities) {
      lines.push('', '## 5. Dependency Vulnerabilities (Confirmed OSV Advisories)')
      if (snapshot.vulnerabilities.findings.length === 0) {
        lines.push(`- ${snapshot.vulnerabilities.note}`)
      } else {
        for (const adv of snapshot.vulnerabilities.findings) {
          const pkgs = adv.affectedPackages.map((p) => `${p.name}@${p.version}`).join(', ')
          const fixed = adv.fixedVersions.length > 0 ? adv.fixedVersions.join(', ') : 'None listed'
          lines.push(`- **${adv.severity}** \`${adv.advisoryId}\` (${pkgs}) — Fixed: ${fixed} — ${adv.summary}`)
        }
      }
    }

    if (snapshot.securityScan) {
      lines.push('', '## 6. Source Code Security Findings (Heuristic - Review Required)')
      if (snapshot.securityScan.findings.length === 0) {
        lines.push(`- ${snapshot.securityScan.note}`)
      } else {
        for (const f of snapshot.securityScan.findings) {
          lines.push(
            `- **${f.severity}** \`${f.ruleId}\` (${f.category}, ${f.confidence}) at \`${f.filePath}:L${f.startLine}\` — ${f.remediation}`,
          )
        }
      }
    }
  }

  if (includeComparison && comparison) {
    lines.push(
      '',
      '## Security Comparison Results',
      `- **Mode:** ${comparison.comparisonMode}`,
      `- **Baseline:** \`${comparison.baselineRepository}\` (\`${comparison.baselineCommitSha.slice(0, 7)}\`)`,
      `- **Target:** \`${comparison.targetRepository}\` (\`${comparison.targetCommitSha.slice(0, 7)}\`)`,
      `- **Comparability:** ${comparison.scoreComparisonNote}`,
    )
  }

  lines.push(
    '',
    '## Analysis Limitations',
    '- Source code security findings are heuristic static matches and require human review.',
  )
  if (snapshot.truncated) {
    lines.push('- Repository tree was truncated; results reflect a partial snapshot.')
  }

  return `${lines.join('\n')}\n`
}

export function buildOfflineSamplePdfBlob(markdownText: string): Blob {
  const safeLines = markdownText
    .split(/\r?\n/)
    .slice(0, 45)
    .map((line) =>
      line
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)')
        .slice(0, 92),
    )

  const streamOps = ['BT', '/F1 10 Tf', '44 790 Td', '14 TL']
  for (const line of safeLines) {
    streamOps.push(`(${line}) Tj T*`)
  }
  streamOps.push('ET')
  const streamContent = streamOps.join('\n')

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ]

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(pdf.length)
    pdf += `${obj}\n`
  }
  const xrefStart = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`

  return new Blob([pdf], { type: 'application/pdf' })
}
