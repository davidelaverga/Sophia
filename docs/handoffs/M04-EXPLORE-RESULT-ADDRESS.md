# M04 Exact Explore result address

This Studio routing slice uses the signed project and retained session reads from A89.

`exploreResultPath({projectId, sessionId, versionId})` opens `/p/<project>/studio/explore/<session>/versions/<version>`. Tasks supplies the exact signed result. An ordinary activation uses the existing project router so the Room connection can remain mounted. A native link remains available for a direct arrival, reload or opening another tab. The reader receives `addressedVersionId` and calls `onAddressedVersion` for explicitly selected retained versions. A new task result has no effect on a URL that already names an older version.

The project shell applies the existing current-member fence before handing the reader a session ID. The retained-session API still decides whether that actor owns the exact session. An incomplete address in a known project stays explicitly unavailable with no session lookup. A definitive membership refusal holds through a later transient failure. The ordinary Studio tab and Back to Studio leave the result address. Browser Back and Forward retain their own prior URLs and the existing per-version draft scope.

The WorkspaceTasks result projection and the native Managed Explore parser/host remain separate changes. The outer route controls and focused route units are exercisable before composing those changes. The final signed Studio replay of the native content and retained feedback belongs to the joined candidate. The existing managed Explore gate is required. This slice adds no new deployment flags, source access or provider actions.
