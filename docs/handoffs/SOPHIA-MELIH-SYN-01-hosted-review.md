# Hosted Codex review trigger test

This documentation-only PR tests automatic review for SOPHIA-MELIH-SYN-01 on a ready-for-review PR in `davidelaverga/Sophia`. The branch starts from `6e06ddd870221dc0360d807a664ad8193578eb2a`. The Knowledge citation fix has its own review in [PR 602](https://github.com/davidelaverga/Sophia/pull/602).

## Procedure

1. Open the PR and capture a completed review that names the opening commit and its trigger.
2. Push one documentation update after the opening receipt. Capture the completed review, full commit SHA, trigger and UTC completion time.
3. Push one further documentation update after the first update's receipt and capture the same fields again.

The test uses the repository's existing reviewer configuration. Each push contains one commit. Keep the final receipt in the coordinator's evidence record so recording it does not change the tested head. This PR is intended to remain unmerged.
