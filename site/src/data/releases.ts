/**
 * Every release of this site, as data.
 *
 * GENERATED LIST, AUTHORED PROSE: `tools/sync-releases.mjs` refreshes the tag,
 * date and title from GitHub and adds releases it finds, but never overwrites a
 * `summary` — those are written by hand, because a changelog assembled from
 * commit subjects reads like it was assembled from commit subjects.
 *
 * Committed rather than fetched: this is a static site, and a visitor should
 * not need GitHub to be reachable to read what shipped.
 */

export interface Release {
  /** Git tag, e.g. "v1.8.0". */
  tag: string;
  /** ISO date the release was published. */
  date: string;
  /** The release's own headline, without the version prefix. */
  title: string;
  /** One or two sentences on what it changed and why. Authored, not generated. */
  summary: string;
  isLatest?: boolean;
}

export const RELEASES: Release[] = [
  {
    tag: "v1.13.2",
    date: "2026-12-29",
    title: "a collision is not a match",
    summary: "The Sandbox could call a chunk a top match for a word it never contained, because unrelated words sometimes land in the same hash bucket. It now checks for a shared word before claiming a match, names the collision when there isn't one, and marks each chunk that scored that way. It also stops crediting Module 15 with sentence-boundary splitting, which is the Sandbox's own addition.",
    isLatest: true,
  },
  {
    tag: "v1.13.1",
    date: "2026-12-29",
    title: "the dependency backlog, cleared again",
    summary: "Ten waiting dependency updates land together, tested as one set rather than ten: Astro 7.3, the React and sitemap integrations, the 3D renderer, and the test tooling including a major step to Vitest 5. They had piled up because Dependabot changed how it titles its pull requests and the auto-merge check stopped recognising them, so that check now reads both styles.",
  },
  {
    tag: "v1.13.0",
    date: "2026-12-29",
    title: "bring your own document",
    summary: "The chunking module explained what a splitter does to a document; the new Sandbox does it to yours. Paste text, pick one of three strategies, drag size and overlap, and the real boundaries are painted back onto your own words without anything leaving the browser. A second step ranks those chunks with simple word-hash vectors, labelled illustrative rather than passed off as a learned model, so you can watch a synonym search fail and see why embeddings exist.",
  },
  {
    tag: "v1.12.0",
    date: "2026-08-28",
    title: "the module pages learn to be read",
    summary: "A term in the prose now explains itself where it stands, out of the same glossary the glossary page renders, so nobody has to leave a paragraph to find out what a reranker is. Every heading gained a shareable link, the checkpoint quiz shrank to a width you can actually scan and now marks itself in order and takes you to what you got wrong, phones finally get section navigation on pages that run seven screens deep, and the module graph is drawn rather than only listed — twelve modules on a spine, with the one you are reading and its dependencies picked out.",
  },
  {
    tag: "v1.11.0",
    date: "2026-08-24",
    title: "checkpoint quizzes return, and the Dependabot backlog closes out",
    summary: "Every module's closing recap gets its five-question checkpoint quiz back, scored instantly and remembered on-device — the same completion signal the recap already tracked, so passing one still counts toward progress. Alongside it, the whole outstanding Dependabot backlog was swept and CI gained a decision script so the backlog stops re-forming.",
  },
  {
    tag: "v1.10.0",
    date: "2026-08-13",
    title: "the homepage follows the cloud you picked",
    summary: "Picking a cloud used to leave parts of the page in generic ink — the selected stack card, and the badges on every card in the moving curriculum track. Both now carry the chosen cloud's colour, the two grids that were leaving holes at wide widths were fixed, and the closing poster stopped running its headline across 1,600 pixels. Module 25 also gained a diagram of the curriculum graph around it, drawn from the wiring data and revealed one step at a time.",
  },
  {
    tag: "v1.9.0",
    date: "2026-08-12",
    title: "a film of the money, and a ledger of the work",
    summary: "Module 75 gained a 24-second film of where a query's money goes, rendered locally from the site's own cost model so it cannot quote a figure the pages don't. And the release history became a page: fifteen releases, each with what it changed and why, instead of a claim count being the only sign anyone still maintains this.",
  },
  {
    tag: "v1.8.0",
    date: "2026-08-12",
    title: "the homepage gets a visual made of real numbers",
    summary: "The homepage stopped animating invented numbers. One query is now priced from the verified rate card, with the answer's share of the bill computed rather than asserted — and a unit test that fails if real prices ever stop supporting the claim.",
  },
  {
    tag: "v1.7.0",
    date: "2026-08-12",
    title: "the modules get their mechanism, their wiring, and a rail",
    summary: "All twelve modules gained a 3D mechanism built from their own step data, a wiring graph making the cross-module dependencies the prose already asserted navigable, and a section rail read from each page's own headings.",
  },
  {
    tag: "v1.6.0",
    date: "2026-08-12",
    title: "/world/ becomes navigable, and cinematic",
    summary: "The scroll world became a way into the curriculum — deep links, keyboard flight, per-room module links, progress — and got its cinematic pass: per-room camera moves, drafted scene language, a title plate.",
  },
  {
    tag: "v1.5.0",
    date: "2026-08-12",
    title: "/world/: a scroll-scrubbed camera flight, rendered locally",
    summary: "A scroll-scrubbed camera flight through the platform at /world/, rendered locally and deterministically instead of by a metered video API — which makes every seam frame-exact rather than approximately matched.",
  },
  {
    tag: "v1.4.0",
    date: "2026-08-04",
    title: "Modernist site conversion: scroll homepage + light-ground shell",
    summary: "The Modernist conversion: the scroll page became the homepage, and the shell plus the whole component layer moved onto the new light-ground design system.",
  },
  {
    tag: "v1.3.0",
    date: "2026-08-03",
    title: "Scroll-driven platform page (/platform) + homepage hero rework",
    summary: "A scroll-driven platform page, an atmospheric background layer, and a reworked hero — with the total-blocking-time regression that the atmosphere introduced hunted down and fixed in the same release.",
  },
  {
    tag: "v1.2.0",
    date: "2026-08-02",
    title: "Enterprise agent engineering redesign (homepage + site-wide)",
    summary: "The site repositioned around enterprise agent engineering: an agent-loop chapter, a 3D multi-agent constellation, an integration map, and a homepage narrative rewritten to lead with the runtime.",
  },
  {
    tag: "v1.1.6",
    date: "2026-08-02",
    title: "LangGraph agent-loop lab linked from Module 85",
    summary: "A real, runnable, CI-tested LangGraph agent-loop lab, linked from Module 85 — the loop the module describes, executable.",
  },
  {
    tag: "v1.1.5",
    date: "2026-08-02",
    title: "MCP OAuth lab now linked from Module 85",
    summary: "A real, runnable, CI-tested MCP OAuth lab, linked from Module 85 — scoped, short-lived tool credentials you can actually run.",
  },
  {
    tag: "v1.1.4",
    date: "2026-08-02",
    title: "Scroll-linked 3D camera + runnable OAuth/MCP snippets (4 clouds)",
    summary: "Runnable scoped-credential snippets for all four clouds in Module 85, plus the first genuinely scroll-linked 3D camera on the homepage.",
  },
  {
    tag: "v1.1.3",
    date: "2026-08-01",
    title: "Beginner glossary + nav-overflow fix",
    summary: "A glossary page, so a beginner meeting \"chunk\", \"rerank\" or \"trace\" for the first time has somewhere to go.",
  },
  {
    tag: "v1.1.2",
    date: "2026-08-01",
    title: "Industry-wide enterprise AI ROI research",
    summary: "An industry-wide ROI snapshot added to the case studies, for context around the individual stories.",
  },
  {
    tag: "v1.1.1",
    date: "2026-08-01",
    title: "Consolidated enterprise case-studies page",
    summary: "All 48 enterprise case studies consolidated into one page instead of being scattered across modules.",
  },
  {
    tag: "v1.1.0",
    date: "2026-08-01",
    title: "Homepage 3D scene, agent auth labs, search fix, embeddings depth",
    summary: "A 3D homepage scene, animated tool-call-injection and agent-cost demos, Matryoshka and quantization depth in Module 20, and a fix for search results rendering unstyled.",
  },
  {
    tag: "v1.0.0",
    date: "2026-08-01",
    title: "Agent dev kits, MCP auth, enterprise ROI visuals, release-gated CI/CD",
    summary: "The first release: agent dev kits, MCP auth, enterprise ROI visuals, and a release-gated deploy — nothing reaches the site without a published tag.",
  },
];

/** The most recent release, for the "what's new" line elsewhere on the site. */
export const LATEST: Release = RELEASES.find((r) => r.isLatest) ?? RELEASES[0];
