/**
 * Preloaded documents for /sandbox/, so the page is never empty on arrival and
 * so a visitor can see how differently the three strategies behave on
 * differently-shaped text without having to go and find some.
 *
 * Deliberately three shapes, not three samples of the same shape: heavily
 * structured markdown (where the recursive splitter earns its keep), flowing
 * prose (where sentence boundaries do), and a ragged support thread (where
 * every strategy struggles and the fixed splitter stops looking so naive).
 * All three are the same insurance domain as Module 15's Northbridge Mutual
 * scenario, so the example is not generic filler.
 */
export interface SandboxDoc {
  id: string;
  label: string;
  /** One line on what this shape does to a chunker. */
  note: string;
  text: string;
}

export const SANDBOX_DOCS: SandboxDoc[] = [
  {
    id: "policy",
    label: "Policy clause",
    note: "Flowing legal prose — long sentences, few structural breaks",
    text: `Coverage continues at the renewed premium rate unless the policyholder submits written notice within thirty days of the renewal date, after which the standard rate schedule applies for the remainder of the policy term. Written notice is effective on the date it is received by the administrator, not the date it was sent, and a notice received after business hours on the thirtieth day is treated as received on the following business day. Where a policy is held jointly, notice from any one named holder is sufficient to terminate the renewal for all holders. The administrator will confirm receipt in writing within five business days; absence of confirmation does not invalidate a notice that was in fact received. Premium already collected for a terminated term is refunded pro rata, less any claim paid during that term.`,
  },
  {
    id: "runbook",
    label: "Ingestion runbook",
    note: "Markdown structure — headings and paragraphs the recursive splitter can find",
    text: `# Claims ingestion runbook

## Scope

This runbook covers the nightly batch that lands scanned claim forms into the document store. It does not cover the real-time adjuster upload path.

## Preconditions

The OCR service must report healthy. The previous night's batch must have reached a terminal state. Confirm both before starting.

## Steps

1. Drain the intake queue and record the depth.
2. Start the batch with the previous night's checkpoint.
3. Watch the parse-failure rate for the first two hundred documents.
4. If the failure rate exceeds two percent, stop and escalate.

## Rollback

Re-point the checkpoint at the last known-good marker and re-run. Re-running is idempotent: documents are keyed by content hash, so a re-processed form overwrites rather than duplicates.`,
  },
  {
    id: "thread",
    label: "Support thread",
    note: "Ragged, punctuation-light — the shape that defeats sentence splitting",
    text: `[09:14] customer: my renewal quote doubled and nobody can tell me why
[09:16] agent: let me pull the policy up
[09:16] agent: ok I see a rating change effective last month
[09:18] customer: nobody told me about a rating change
[09:19] agent: it looks like the notice went to the old address on file
[09:21] customer: I updated my address in March, I have the confirmation email
[09:22] agent: I can see the March update on the portal record but the mailing job used a snapshot from February
[09:24] agent: escalating this — the notice was not validly served so the old rate should stand for this term
[09:25] customer: thank you
[09:31] agent: internal note: mailing snapshot is regenerated weekly, address changes inside the window are missed. this is the third one this quarter`,
  },
];

/** Control defaults, mirrored by the server render and the client controller. */
export const SANDBOX_DEFAULTS = {
  docId: "policy",
  strategy: "recursive" as const,
  size: 320,
  overlap: 60,
};

/** Hard cap on pasted text. Keeps the overlay render bounded on a phone. */
export const SANDBOX_MAX_CHARS = 20000;
