# Store listing

Both stores read each field from the package. The page text is `README.md`.

- Identifier: `gitdebt.gitdebt`
- Homepage: https://gitdebt.com/integrations/vscode
- Support: https://github.com/zhom/gitdebt-vscode/issues and contact@gitdebt.com
- Images: `images/`, made with `node scripts/screenshots.mjs`

## Visual Studio Marketplace

Publisher `gitdebt`. To publish, raise the version in `package.json` and push. `.github/workflows/publish.yml` does it with
trusted publishing (policy "VS Code extension" of the publisher), so there is no token.

## Open VSX

Namespace `gitdebt`. Cursor, Windsurf and VSCodium install from there.
