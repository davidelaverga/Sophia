import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { PROFILE_SOURCE_DIR, RUNTIME_DIR, bundleArchivePath } from '../../scripts/lib/common.mjs'
import { PROFILE_FILES } from '../../scripts/lib/artifacts.mjs'
import { assertRecordedArtifacts, profileDrift, tarballFiles } from '../../scripts/lib/profile.mjs'

/** Materialize verified archive bytes in an owned fixture without running a package install. */
export function stageRecordedProfile(unit, layout, { fixturePeerLinks = false } = {}) {
  assertRecordedArtifacts(unit, RUNTIME_DIR)
  const profile = join(layout.dshHome, 'profiles', unit.dsh.profile)
  const modules = join(profile, 'node_modules')
  const bundle = join(modules, '@sophia', 'dsh-bundle')
  mkdirSync(bundle, { recursive: true })
  mkdirSync(layout.cwd, { recursive: true })
  for (const file of [...PROFILE_FILES, 'pnpm-lock.yaml']) copyFileSync(join(PROFILE_SOURCE_DIR, file), join(profile, file))
  const archive = bundleArchivePath(unit)
  copyFileSync(archive, join(profile, unit.sophia_bundle.archive))
  for (const [file, bytes] of tarballFiles(archive)) {
    const target = join(bundle, file)
    assert.ok(!relative(bundle, target).startsWith('..'))
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes)
  }
  // Only for synthetic third-party test plugins importing the package directly.
  // A measured dsh profile uses its own peer resolver and must leave this off.
  if (fixturePeerLinks) symlinkSync(join(RUNTIME_DIR, 'node_modules', '.pnpm', 'node_modules', '@deepseek-ai'), join(modules, '@deepseek-ai'), 'dir')
  assert.deepEqual(profileDrift({ unit, layout }), [])
  return bundle
}
