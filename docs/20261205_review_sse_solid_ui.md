# Review: SSE flush and Solid UI sync

Scope: `main` through `afed5cd` plus the uncommitted `solid-ui` sync and integration changes. Browser validation was left to the main agent.

## Findings

### P2 — Rejected configuration changes leave the native checkbox in the wrong state

Remediation: configuration screens now use an app-local controlled checkbox wrapper that restores the input to the committed value after a change event. The vendored copy remains an exact sync; upstream remediation remains desirable.

`ui/input/check/Checkbox.tsx:30–48` now lets the browser toggle the native input and only notifies the caller afterward. The icon still renders from the controlled `p.checked` prop. If the caller rejects a change without updating the prop, the native `checked` property stays flipped while the icon and application state stay unchanged. Screen readers report the wrong selection, and a second activation toggles back to the existing state rather than retrying the original change. The old visible control proposed `!p.checked` and did not mutate the hidden input first.

This is reachable in the existing preset editor: `src/configuration/ui/GlobalAgentPresetEditor.tsx:201–204` renders editable membership checkboxes; `src/configuration/ui/globalAgentPresetEditorStateCreate.ts:502–509` rejects the change while the preset fields are unsaved. A save error likewise leaves the document unchanged at `:175–186`, and `src/configuration/ui/GlobalAgentSetEditor.tsx:167–169` permits clicks while an earlier save is in flight, which trips the busy guard at `:176`.

Keep the native input and its keyboard affordances, but reconcile its checked state to the controlled value after notifying the caller; an accepted prop update should drive the final state. Make the fix upstream in `solid-ui` and resync the copy. Browser regression check: change a preset field without saving, activate a membership checkbox, and confirm the visible icon, native checked state, and accessible state agree after the validation message. Repeat after saving and confirm the same checkbox can be toggled with Space.

## SSE assessment

No event ordering, backpressure, or cleanup regression found in the default route. The connection comment at `src/events/api/apiEventsRoutesAdd.ts:332–335` is a single write to the same `WritableStreamDefaultWriter` before the backlog pump. The stream serializes queued writes; a following event write cannot resolve ahead of the comment. The existing `outputWriter.closed` handler and connection drain still handle cancellation and blocked event writes. Do not await the comment before returning the readable response: an unread `TransformStream` can backpressure its writer. The route tests verify a first body chunk and ordered replay in process, not that headers flush promptly through the deployed proxy. The browser check should open an authenticated idle feed and verify it becomes connected before the 15-second heartbeat, without creating an event.

## Code style and performance

The sync still adds view logic to `.tsx` components, notably `ui/interactive/dialog/CorvuDialog.tsx:40–47` (trigger state and focus selection) and `ui/interactive/tabs/TabsTop.tsx:42–58` (keyboard navigation). Extract this logic to sibling state factories upstream rather than editing the vendored copy in Codeline. No measured UI performance regression is claimed; the route tests cover delayed-reader backpressure and replay order, not browser rendering or proxy latency.

## Verification

- `bun run typecheck`: passed (2,091 files).
- `bun test test/events/api/apiEventsRoutesAdd.test.ts`: 20 passed, including request abort, slow-client cleanup, and delayed-reader replay.
- `bun test --max-concurrency=1 test/e2e/e2eExampleDataSeedForMember.test.ts`: 2 passed.
- `git diff --check`: passed before writing this report.
