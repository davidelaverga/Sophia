// @sophia/test-support — synthetic fixtures and disposable infrastructure. Never live evidence.
export {
  createEmptyDatabase,
  createTestDatabase,
  withClusterMigrationLock,
  type EmptyDatabase,
  type TestDatabase,
} from './database.ts'
export {
  registerRuntime,
  seedProject,
  seedProjectWithMembers,
  type RegisteredRuntime,
  type SeededProject,
} from './seed.ts'
export { assertGrowth, growth, type Growth, type GrowthOptions, type Measure, type Work } from './growth.ts'
