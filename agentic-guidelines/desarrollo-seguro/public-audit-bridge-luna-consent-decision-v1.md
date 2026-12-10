# Bridge Luna consent decisions v1

## Scope

Define the worker-side adapter that turns one public capture bridge snapshot into at most one consent command. It interprets only the initial consent snapshot in each scenario and the accepted post-reload snapshot used to locate a withdrawal control. It does not own transport, browser actions, navigation, evidence aggregation, result persistence, or reporting.

## Inputs and privacy

- Input is the bridge scenario, a protocol-validated snapshot, the matching PNG bytes, and an abort signal.
- Before calling Luna, construct `PublicAuditConsentUiCaptureV1` in memory from the snapshot phase, viewport, accessibility nodes and PNG.
- Send it only through the existing stateless `gpt-6-luna` Responses client (`store: false`), which applies its existing bounds and text sanitization. Never include API credentials in input or output.
- Do not log, persist, or return the screenshot, raw nodes, Luna response, or request body.
- A failed/incomplete capture, phase/scenario mismatch, malformed input, cancellation, provider failure, or unauthorized interpretation must result in a correlated terminal `close`; it must never produce a click command.

## Allowed decisions

- `reject`, scenario `reject`, turn 1, phase `before_consent`: only after `authorizePublicAuditConsentRejectionV1` approves one exact node from the same capture.
- `accept`, scenario `accept_withdraw`, turn 1, phase `before_consent`: only after `authorizePublicAuditConsentAcceptanceV1` approves one exact node from the same capture.
- `withdraw`, scenario `accept_withdraw`, turn 3, phase `accepted`: only after `authorizePublicAuditConsentWithdrawalV1` approves one exact node from the same capture.
- All other scenario/turn/phase combinations close without a click. Reload commands are emitted by the deterministic analysis orchestrator, not this adapter.
- Every command is built with the validated bridge envelope and re-parsed by the existing bridge protocol parser before returning.

## Acceptance criteria

1. Tests cover each permitted decision, exact snapshot binding, all phase/scenario mismatches, incomplete capture, cancellation, Luna failure, and unauthorized/ambiguous controls.
2. No test makes a real provider request; dependency injection supplies an interpreter.
3. The implementation uses the existing consent policies and bridge protocol parsers, with no new dependencies.
4. The module returns only a bridge decision or close object and does not expose raw capture evidence.
5. Targeted tests, worker typecheck where feasible, ESLint, and `git diff --check` pass.

## Known boundary

The current analysis callback contract accepts only a command. Therefore this adapter can safely close on an unavailable/uncertain decision, but it cannot yet attach a detailed stage/cause to the public analysis result. Safe diagnostic aggregation is a separate contract and must be specified before it is added.
