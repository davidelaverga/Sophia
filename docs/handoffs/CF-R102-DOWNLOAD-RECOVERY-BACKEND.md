# CF-R102 retained B2 recovery backend

Base is the merged R93 release at `defb6abbc82f0d0aaa293fe15ba57958c2735b15`. The API extension and migration are local preparation. Sophia Next and the previously signed receipt were untouched.

Migration 0215 introduces one separate recovery permit for an exact, closed grant with an intact sealed approval. The existing PostgreSQL owner can enroll or withdraw that permit by original project, Work, grant and transfer. The recovery deadline is at most 15 minutes after issuance. Withdrawal, expiry and consumption cannot be reset. Work erasure removes recovery evidence with the original approval through its cascading foreign key. Application principals receive only the scoped recovery command, without direct data or operator routine privileges.

The signed Pilot exposes status with GET and the original receipt through a bodyless POST at the retained B2 path plus `/recovery`. GET never returns the receipt. POST requires a 64-character lowercase hex idempotency key and gives the original signed expiry and receipt alongside the separate recovery expiry. Repeating the original key returns the same result only while current authority and that permit remain valid. A different key, unavailable exact Work, actor or changed audience cannot recover. Original view/seal, private files and Build remain outside the recovery command.

## Local verification

- Disposable PostgreSQL 17.6 signed API tests passed all seven checks. Coverage includes the original regression, exact Work and actor denials, active, absent and unsealed grant checks, simultaneous distinct keys, same-key recovery across an API instance change, receipt field order, original expiry before recovery, shorter recovery deadline, withdrawal, audience change and Work erasure. The fixture substituted only the stock private scope pin with fictional data.
- The three PostgreSQL catalog preservation tests passed, including original relation preservation, current 0215 relations, erasure linkage, exact routine fingerprints and deliberate role/shape drift rejection.
- Generated OpenAPI, response types and validators were verified against A117. Hosted rollout, owner download and independent Studio byte comparison require separate verification.
