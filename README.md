# gitdebt for VS Code

Point at a dependency to see the star history of its GitHub repository, with its commits of the last 90 days, its contributors and its last commit. You see what a package is before you add or update it.

![The star history of withastro/astro over the astro line of a package.json file.](store/images/screenshot-1-package-json.png)

## Where it works

| File | Source |
| --- | --- |
| `package.json` | npm |
| `Cargo.toml` | crates.io |
| `pyproject.toml`, `requirements*.txt` | PyPI |
| `go.mod` | Go modules |
| `Gemfile` | RubyGems |
| `*.csproj`, `*.fsproj`, `*.props` | NuGet |
| `.github/workflows/*.yml`, `action.yml` | the actions in `uses:` |

The package must have its source on GitHub, in a public repository. The first time somebody asks for a repository, gitdebt reads it, which takes about a minute.

![The star history of tokio-rs/tokio over the tokio line of a Cargo.toml file, in a dark theme.](store/images/screenshot-2-cargo-toml.png)

## Commands

- **gitdebt: Open the Report of This Repository** opens [gitdebt.com](https://gitdebt.com) for the repository of the open folder.
- **gitdebt: Insert the Star History Chart** writes the chart of your repository into the open Markdown file. The chart is a live image for light and dark themes.
- **gitdebt: Repair the README Images That No Longer Load** checks the images of your README and changes the addresses that gitdebt can replace. It does not save the file.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `gitdebt.hover.enabled` | `true` | Show the figures when you point at a dependency |
| `gitdebt.hover.exclude` | `[]` | Starts of private package names, for example `@acme/`. They are never sent |

## Data

When you point at a dependency, the extension sends its package name, and then the name of its repository, to `api.gitdebt.com`. It sends no code, no file names and no identifier, and has no telemetry. It needs no account or key. [Privacy](https://gitdebt.com/privacy)

## Star History

<a href="https://gitdebt.com/zhom/gitdebt-vscode?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/zhom/gitdebt-vscode/chart.png?theme=dark" />
    <img alt="Cumulative GitHub stars for zhom/gitdebt-vscode over time" src="https://api.gitdebt.com/api/repos/zhom/gitdebt-vscode/chart.png?theme=light" />
  </picture>
</a>

## Contributors

<a href="https://gitdebt.com/zhom/gitdebt-vscode?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/zhom/gitdebt-vscode/stats/contributors.png?theme=dark" />
    <img alt="Everyone who has landed commits in zhom/gitdebt-vscode, ranked by commit count" src="https://api.gitdebt.com/api/repos/zhom/gitdebt-vscode/stats/contributors.png?theme=light" />
  </picture>
</a>

## License

[MIT](LICENSE)
