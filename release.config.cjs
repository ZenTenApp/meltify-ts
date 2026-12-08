/**
 * semantic-release configuration for meltify-ts.
 *
 * Conventional Commits decide the version: `feat` → minor, `fix` → patch, a
 * breaking change → major, anything else → no release at all.
 *
 * `changelog` and `git` are the only plugins that are not bundled with
 * semantic-release itself, so those two are the ones release.yml has to list in
 * `extra_plugins`. Keep the two lists in lockstep: a plugin named here but
 * missing there fails config load.
 */
module.exports = {
  branches: ['master'],
  tagFormat: 'v${version}',
  plugins: [
    '@semantic-release/commit-analyzer',
    '@semantic-release/release-notes-generator',
    ['@semantic-release/changelog', { changelogFile: 'CHANGELOG.md' }],
    // The package is private and never published to a registry; this plugin is
    // here only so package.json carries the version that was tagged.
    ['@semantic-release/npm', { npmPublish: false }],
    [
      '@semantic-release/github',
      {
        // Staged by the "Pack the installable tarball" step in release.yml. This
        // is the artifact consumers pin by release-asset URL, so an install
        // needs no git clone and no install-time build. The glob matches whatever
        // version the dry run computed; the step fails if the name is wrong.
        assets: [{ path: 'meltify-ts-*.tgz', label: 'meltify-ts npm tarball' }],
      },
    ],
    [
      '@semantic-release/git',
      {
        assets: ['package.json', 'CHANGELOG.md'],
        // `[skip ci]` keeps the release commit from starting another release.
        message: 'chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}',
      },
    ],
  ],
};
