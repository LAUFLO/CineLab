export const GITHUB_REPO = 'LAUFLO/CineLab'
export const CNB_REPO = 'LAUFLO/CineLab'

export const githubLatestUrl = `https://github.com/${GITHUB_REPO}/releases/latest`
export const cnbLatestUrl = `https://cnb.cool/${CNB_REPO}/-/releases`

export function githubReleaseUrl(version) {
  return `https://github.com/${GITHUB_REPO}/releases/tag/v${version}`
}

export function cnbReleaseUrl(version) {
  return `https://cnb.cool/${CNB_REPO}/-/releases/tag/v${version}`
}
