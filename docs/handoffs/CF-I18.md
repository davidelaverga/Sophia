# CF-I18 local Finch process confinement

CF-I18 starts from `3526440bb8da860b4af976ef3afe91df1dc5fdba` and uses the existing signed Work, worker and verifier from [CF-V18](CF-V18.md). The new launch mode is explicit. `local-confined-linux-v1` requires Linux x86_64 and never selects the `local-deterministic-v1` fixture on refusal. The prior Darwin results still measure the application path.

## Offline prerequisites

Run as an ordinary non-root user on an approved local Linux x64 guest. Require Python 3 at `/usr/bin/python3` with `os.pidfd_open` and `signal.pidfd_send_signal`, the Debian-style x86_64 glibc library location, seccomp filter support, Landlock ABI 4 or later, and enabled unprivileged user, PID, IPC and network namespaces. The supervisor needs read access to selected `/proc` metadata for its own child. Use pre-existing guest capabilities and refuse a host that lacks them.

Use exact Node 24.21.0, pnpm 11.7.0 and disposable loopback PG16.16. Verify Node against the Linux x64 distribution entry in `config/runtime-unit.json`. The workspace requires the recorded Linux x64 runtime tree `sophia-tree-v2:sha256:bff106c3b9841b5c93afc3508c8a29b379fcb1b8b5ce4235eec89b0b3960872a` and bundle archive `3445b68a70424a47ec79009017c5e24869a36d30fae832752a01a89ded35fa0c`. If both are already staged, keep them. If the guest has the complete pinned local package cache, the recorded build can be reproduced without network or a pin change.

```sh
export PATH="$PINNED_PNPM_BIN:$PINNED_NODE_BIN:$PATH"
export npm_config_offline=true COREPACK_ENABLE_NETWORK=0
pnpm toolchain:check
pnpm install --frozen-lockfile --offline
pnpm --filter @sophia/dsh-bundle run build
pnpm artifacts
```

Omit installation and artifact construction when the exact cached workspace is ready. A missing cache, version mismatch or artifact hash mismatch is a failed prerequisite.

## Kernel preflight and signed crossing

```sh
/usr/bin/python3 -I -B tests/support/local-finch-linux.py --abi
/usr/bin/python3 -I -B tests/support/local-finch-linux-shutdown.test.py -v
node tests/support/local-finch-linux-preflight.mjs
SOPHIA_TEST_SIGNED_FINCH_PILOT=1 SOPHIA_TEST_LOCAL_FINCH_SUPERVISOR=1 \
  SOPHIA_TEST_LOCAL_FINCH_CONFINEMENT=1 \
  node --test --test-timeout=240000 tests/integration/native-finch-result.test.mjs
```

The preflight installs the recorded profile offline, launches the actual pinned Node/dsh through the confined helper and observes its hello on the private relay. Its receiver refuses all requests. The preflight creates neither a database nor a model sender. It verifies the loopback-only interfaces and routes before the child starts. The trusted relay binds a second listener in that namespace on a distinct port, connects to it and verifies a byte on the accepted socket. Under the final policy, the pre-exec author and a forked descendant each read an approved file, write private work data and connect to the supervisor port. Both get a permission error when they connect to the second port, read or write the same-UID sibling, or open approved input for writing. The relay checks for extra accepts before attestation and through reaping. The preflight prints its receipt after cleanup.

For the signed run, set `SOPHIA_DISPOSABLE_DATABASE_URL` using a fresh private TCP PG16.16 cluster and clean it up with a trap. Expect a five-second ABI probe, a fifteen-second helper policy gate, up to ten seconds for executable readback under a thirty-second total attestation deadline, the existing sixty-second bridge readiness wait, and the existing ten-second model-send window. Keep these application deadlines intact under emulation.

The supervisor closes request admission and signals the relay. The relay sends the actual author SIGTERM by pidfd, waits up to 1.5 seconds, then sends SIGKILL by pidfd if needed and reaps it. If the relay has not exited after four seconds, the supervisor has a separate emergency SIGKILL path and gives the relay and author up to four additional seconds for exit checks. The focused pidfd test covers ordinary child completion and escalation to SIGKILL against a synthetic child that ignores SIGTERM.

## App fixture interface and receipts

Use the CF-V18 verifier and `prepareSupervisedLocalFinchAuthoring` with `mode: 'local-confined-linux-v1'`. The installed, canonical fixture layout must be private and mode 0700 at its root. Set that mode on the fixture-owned root after profile installation. Before launch, use `authoring.closure`, `authoring.sandboxDigest`, and `authoring.egressDigest` in both synthetic native grants. Retain the existing B1 and B2 phase tool, preset and route pins. Use `launch(runtimeToken)` and `waitReady()` as before. Stop the author before retiring the verifier and the signed local API.

The helper uses a private network namespace with loopback only. Its relay joins the single TCP port to the authenticated supervisor via a fixture-owned Unix socket. The native process has IPv4 TCP client access to that port and no permission to bind a TCP listener. The helper also creates PID and IPC namespaces, removes capabilities, sets no-new-privileges, and installs Landlock and seccomp before exec. Landlock allows reads of the installed runtime, profile inputs, overlay, Node binary and selected system files. The launcher checks the exact root-owned regular file at `/etc/ssl/openssl.cnf`, grants read access to that inode, and binds its SHA-256 to the sandbox and author receipts. The author and its descendant check the same digest under policy. The fixture precreates the generated dsh `cordis.yml` at mode 0600 and grants write and truncate rights to that inode. The profile directory and signed profile inputs stay read-only. Other writes are limited to designated home, workspace and dsh session paths. Seccomp also refuses metadata writes that Landlock does not cover. The mount namespace remains shared. Landlock does not hide all file metadata.

The trusted launcher reports the kernel ABI, policy hash, runtime and Node identities, author PID and start ticks, namespace identities, and measured sentinel results. Require `sameNamespaceControlAccepted: true` and `unexpectedListenerAccepts: 0` with the distinct `deniedLocalPort`. The supervisor reads `/proc` for the same process after exec, before hello, and across the B1 and B2 event windows. Each phase event carries `processGeneration` and `confinementSha256`. Join those fields to the supervisor receipt and the existing signed attempt, command, grant and reservation evidence.

Verify signed application Stop and its late-publication and resend checks from the Work and model events. Verify launcher teardown from the separate `relayExit`, `authorExited`, and `authorTermination` fields. The author receipt matches the launch generation, PID and start ticks and records `stopRequested`, `termSent`, `killSent`, the reaped process's `exitCode` or numeric `signal`, and its final excluded-listener accept count. A SIGTERM send records a graceful request. A zero exit reports process completion and makes no claim about application state flushing. An emergency relay kill may leave author exit observable with no matching wait status. Require the complete receipt, zero excluded accepts, listener closure, the not-ready lease receipt, and credential teardown for the signed proof. Kernel proof requires execution on the approved Linux x64 guest. Darwin and the earlier ARM64 diagnostic provide separate evidence.
