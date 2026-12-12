const branch = process.env.GITHUB_REF_NAME ?? ''
const isStable = branch === 'master'

export default {
  branches: [
    'master',
    { name: 'rc', prerelease: true },
    { name: 'beta', prerelease: true },
    { name: 'alpha', prerelease: true }
  ],
  tagFormat: 'v${version}',
  plugins: [
    ['@semantic-release/commit-analyzer', { preset: 'conventionalcommits' }],
    [
      '@semantic-release/release-notes-generator',
      {
        preset: 'conventionalcommits',
        presetConfig: {
          types: [
            { type: 'feat', section: 'Features' },
            { type: 'fix', section: 'Bug Fixes' },
            { type: 'perf', section: 'Performance' },
            { type: 'revert', section: 'Reverts' },
            { type: 'refactor', section: 'Refactoring' },
            { type: 'docs', hidden: true },
            { type: 'test', hidden: true },
            { type: 'build', hidden: true },
            { type: 'ci', hidden: true },
            { type: 'chore', hidden: true },
            { type: 'style', hidden: true }
          ]
        }
      }
    ],
    ...(isStable
      ? [
          [
            '@semantic-release/changelog',
            { changelogFile: 'CHANGELOG.md', changelogTitle: '# Changelog' }
          ],
          ['@semantic-release/npm', { npmPublish: false }],
          ['@semantic-release/exec', { prepareCmd: 'pnpm licenses:generate' }],
          [
            '@semantic-release/git',
            {
              assets: ['CHANGELOG.md', 'package.json', 'THIRD_PARTY_NOTICES.md'],
              message: 'chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}'
            }
          ]
        ]
      : []),
    ['@semantic-release/github', { draftRelease: true, successComment: false }],
    [
      '@semantic-release/exec',
      {
        publishCmd:
          'echo "version=${nextRelease.version}" >> "$GITHUB_OUTPUT" && echo "tag=${nextRelease.gitTag}" >> "$GITHUB_OUTPUT"'
      }
    ]
  ]
}
