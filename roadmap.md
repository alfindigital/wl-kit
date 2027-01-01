# Current tasks
- [x] Prevent share-link payloads from overwriting edits or loaded watchlists; verified consumption, subsequent links, compressed links, Update, and session reload in Chromium.
- [x] Preserve all saved lists during capped imports, keep Undo, and expose Import in the empty state; verified 12 existing plus 12 imported lists, limit reporting, and mobile empty-state import in Chromium.
- Verification: 48 Vitest tests passed; focused lint passed; app build reported build OK. Existing Node Playwright suite could not launch its missing Chromium version, so regression tests use Vitest and runtime checks used available Python Playwright Chromium.
