import {
  gitShaPattern,
  repositoryPattern,
  type BuildDestination,
  type BuildEvidence,
  type FullVerificationStatus,
} from '../../api/explore-build-handoff.ts'

export function reportedBuildLinks(repository: string, report: BuildEvidence) {
  const name = repository.split('/')[1]
  if (!repositoryPattern.test(repository) || name === '.' || name === '..') return {}
  const href = `https://github.com/${repository}`
  const { candidateSha, pullRequestNumber } = report
  return {
    repository: href,
    candidate: candidateSha && gitShaPattern.test(candidateSha) ? `${href}/commit/${candidateSha}` : undefined,
    pullRequest:
      pullRequestNumber && Number.isSafeInteger(pullRequestNumber) && pullRequestNumber > 0
        ? `${href}/pull/${pullRequestNumber}`
        : undefined,
  }
}

const deploymentAddress = /^https:\/\/[a-z\d.-]+(?::\d+)?(?:\/[a-z\d._~+:/-]*)?$/iu
const dnsName = /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,63}$/u

function currentRelease(reportId: string, projection: FullVerificationStatus | undefined) {
  if (
    !projection ||
    projection.currentReturnId !== reportId ||
    projection.appTarget?.returnId !== reportId ||
    (projection.status !== 'awaiting_verification' && projection.status !== 'verified_in_app') ||
    (projection.checks.deployedApp !== 'pending' && projection.checks.deployedApp !== 'passed')
  )
    return undefined
  return projection.appTarget.release?.identity
}

function canonicalDeployAddress(reference: string) {
  if (!deploymentAddress.test(reference)) return undefined
  try {
    const url = new URL(reference)
    return reference === url.href || reference === url.origin ? url : undefined
  } catch {
    return undefined
  }
}

function allowedDeployHost(url: URL, environment: string, studioHost: string) {
  if (environment === 'local') {
    // Loopback can only be visited from a Studio already on the same local machine.
    return (
      (studioHost === '127.0.0.1' || studioHost === 'localhost') &&
      url.hostname === '127.0.0.1' &&
      Boolean(url.port) &&
      url.pathname === '/'
    )
  }
  return !url.port && dnsName.test(url.hostname) && !/\.(?:localhost|local|internal)$/u.test(url.hostname)
}

export function reportedDeploymentHref(
  report: BuildDestination['returns'][number],
  projection: FullVerificationStatus | undefined,
  studioHost: string,
) {
  const release = currentRelease(report.id, projection)
  const reference = report.deploymentReference
  if (!release || !reference || reference !== release.deploymentReference || report.deployedSha !== release.deployedSha)
    return undefined
  const url = canonicalDeployAddress(reference)
  return url && allowedDeployHost(url, release.environment, studioHost) ? reference : undefined
}
