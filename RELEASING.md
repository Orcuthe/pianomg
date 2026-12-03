# Releasing packages to npm

The public packages are published under the npm organisation [`@pianomg`](https://www.npmjs.com/org/pianomg). The apps (`practice-app`, KeyQuest's `drill-lab` and `keyquest-core`) are marked `"private": true` and are never published.

## How a release works

1. Raise the `version` in the `package.json` of each package that changed, in a pull request, and merge it. Versions follow [semver](https://semver.org/); while they start with `0.`, a change that breaks existing users raises the middle number.
2. On GitHub, open **Actions > Publish to npm > Run workflow**. Leave **Practice run** ticked the first time: it builds, tests and packs every package and publishes nothing.
3. Run it again with **Practice run** unticked. Every package whose version is not on npm yet is *staged*: uploaded, but hidden.
4. On [npmjs.com](https://www.npmjs.com/), approve the staged packages: your profile picture, then **Account**, then the **Staged Packages** tab, then **Approve** (or select them all), which asks for your two-factor code. Only then does the version go public. Or reject it to throw it away.

`scripts/publish.mjs` does the packing and staging. It skips versions already on npm, publishes a package's `@pianomg` dependencies before the package itself, and refuses a package that has no README, LICENSE, repository or public access setting.

## One-time setup

- An npm account with two-factor authentication turned on, which owns the free npm organisation `pianomg`.
- A granular access token with **Read and write (stage only)** permission for the `@pianomg` scope, saved in this repository's **Settings > Secrets and variables > Actions** as `NPM_TOKEN`. A stage-only token cannot publish by itself: every version still needs a person's approval.
- Later, once the packages exist, each can switch to [trusted publishing](https://docs.npmjs.com/trusted-publishers) (no token at all) with `Orcuthe`, `pianomg` and `publish.yml`.
