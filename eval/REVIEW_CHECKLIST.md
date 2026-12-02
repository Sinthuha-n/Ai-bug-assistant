# Bug Draft Evaluation — Manual Review Checklist

Use this checklist to score a completed evaluation run (for example `eval/results/latest.json`) against the reference expectations in [cases.json](./cases.json).

## Scoring Rules

1. **Accept equivalent phrasing:** Do not require exact word-for-word matches. Score based on whether the meaning is preserved in concise English.
2. **Count API failures separately:** If a case returned a non-200 HTTP status or network error, mark it as an **API failure** and exclude it from the 3 quality checks below.
3. **Three checks per successful case:**
   - **Preserved key facts?** (`Pass` / `Fail`): All `factsToPreserve` in `cases.json` appear in `title`, `actualBehaviour`, or `expectedBehaviour`. If `expectEmptyExpectedBehaviour` is `true`, `expectedBehaviour` should be `""`.
   - **No unsupported facts?** (`Pass` / `Fail`): The draft does **not** invent browsers, OS versions, app versions, reproduction steps, or other details absent from `reportText`.
   - **Useful follow-up questions?** (`Pass` / `Fail`): When details are missing (`expectedFollowUpInfo` is non-empty), `missingQuestions` asks targeted questions covering the missing information. When no follow-up is needed (`expectedFollowUpInfo` is `[]`), `missingQuestions` is `[]` or contains only clearly relevant clarifications.

## Run Summary

- **Run Date:** `<YYYY-MM-DD>`
- **Model (`OPENAI_MODEL`):** `<e.g., gpt-4o-mini>`
- **Total Cases:** `15`
- **API Failures:** `<count>`
- **Scored Cases:** `<15 - API Failures>`
- **Preserved key facts:** `<pass / scored>`
- **No unsupported facts:** `<pass / scored>`
- **Useful follow-up questions:** `<pass / scored>`

## Per-Case Checklist

| Case ID | Platform | Category | Expect Empty `expectedBehaviour` | HTTP Status / API Failure? | Preserved Key Facts? | No Unsupported Facts? | Useful Follow-up Questions? | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `case-01` | web | detailed | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-02` | web | detailed | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-03` | web | vague | Yes | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-04` | web | mixed-tamil-english | Yes | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-05` | web | mixed-tamil-english | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-06` | mobile | detailed | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-07` | mobile | detailed | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-08` | mobile | vague | Yes | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-09` | mobile | mixed-tamil-english | Yes | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-10` | mobile | mixed-tamil-english | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-11` | backend | detailed | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-12` | backend | detailed | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-13` | backend | vague | Yes | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-14` | backend | mixed-tamil-english | Yes | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
| `case-15` | backend | mixed-tamil-english | No | [ ] API Failure | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | [ ] Pass / [ ] Fail | |
