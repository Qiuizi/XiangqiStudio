# Native engine lifecycle

CEL uses five native Rust adapters. Browser builds still use their existing web
engines. Tauri command names, JSON results and event payloads are unchanged.

| Game | Native engine | Driver and lifetime |
| --- | --- | --- |
| Xiangqi | Pikafish | Persistent UCI; wait for the stopped search's bestmove before sending another position. |
| Chess | Stockfish 19 | One UCI process per request. Finish returns the final move; cancel discards it. |
| Gomoku | Rapfi | One Piskvork/Yixin process per request; preserve complete ranked variations. |
| Go | KataGo | One JSON Analysis process per request; use the chosen config and full model. |
| Reversi | Egaroucid | Reuse the console after a successful response; close it on error or after idling. |

The native_session module owns subprocess arguments, stdin deadlines, bounded
stdout, request leases, and cancellation. Each Windows child is attached to
a private kill-on-close Job Object. Cleanup never looks for processes by name
or sends commands to an engine started by another app. Linux/macOS use Tokio
kill-on-drop. A dropped invoke releases its request lease. Egaroucid abandons
its process after an interrupted exchange. Pikafish generations and internal
search tickets reject old results, even if a caller reuses a public search ID.

The native_analysis module keeps viewpoint, score unit, and reported win
probability distinct. It never turns a score into a percentage. The adapters
map readings to the existing IPC shapes. For example, Egaroucid still reports
disc difference, not win probability. Stockfish's existing raw UCI stream is
preserved for frontend compatibility.

## Test locally

The standard GitHub CI runner doesn't include any native engine. The TypeScript
tests that start Pikafish show as skipped unless CEL_TEST_PIKAFISH points to the
absolute path of an official executable with its matching pikafish.nnue beside
it. When set incorrectly, the tests fail with a setup error rather than
silently passing. Rules, state, and mock automation tests do not need the engine.

    pnpm test
    pnpm build
    cargo test --manifest-path src-tauri/Cargo.toml

To test on Windows with genuine engines, supply these variables as absolute paths
and append -- --include-ignored --test-threads=1 to the cargo test line:

- STOCKFISH_TEST_EXE: official native Stockfish 19 executable.
- CEL_TEST_RAPFI: official Rapfi executable, beside its evaluation files.
- CEL_TEST_KATAGO, CEL_TEST_KATAGO_MODEL, CEL_TEST_KATAGO_CONFIG: full KataGo installation.
- EGAROUCID_TEST_EXECUTABLE: official Egaroucid Console executable with adjacent resources.

In the packaged app, request three Pikafish lines from the opening, cancel an
infinite search and immediately request a different position. The stopped ID
must not receive a bestmove event. Check that the red window control exits the
isolated preview and leaves other CEL instances alone.

Native engine packages retain their own install location, licenses, and full
options. This preview executable does not redistribute their programs or weights.
