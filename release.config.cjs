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
        // No assets. The package is installed from the tag, not from a bundle;
        // the front end is a separate repository and has its own deploy.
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
