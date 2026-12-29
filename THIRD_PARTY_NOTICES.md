# Third-party notices

The [MIT license](LICENSE) applies to Stealth App's original code and preserves the Laravel starter's notice. External packages retain their own licenses. This repository distributes source and lockfiles. It does not vendor Go or npm packages, compiled assets or container layers.

## Source and assets

| Material                             | Provenance and terms                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Laravel for Go starter               | Laravel Holdings Inc., MIT. See [LICENSE](LICENSE).                                                                            |
| UI primitives adapted from shadcn/ui | [MIT notice](docs/licenses/shadcn.txt)                                                                                         |
| Be UI status icon                    | [MIT notice](resources/js/components/beui/LICENSE)                                                                             |
| Lucide React icons                   | [ISC and upstream notices](docs/licenses/lucide.txt)                                                                           |
| Geist and Inter variable fonts       | Fontsource packages, [Geist](docs/licenses/geist.txt) and [Inter](docs/licenses/inter.txt) under the SIL Open Font License 1.1 |
| Stealth mark                         | Project-supplied inline SVG. No trademark rights are granted.                                                                  |
| README images                        | Chromium captures of this source edition with a local test account.                                                            |

The source edition omits the hosted site's marketing copy, extracted website styles, third-party logo files, photographs, commercial font files and social preview graphics. It has its own home page. Names of technologies identify supported labels or dependencies and imply no endorsement.

## Dependency review

[Dependency inventory](docs/dependencies.csv) records the module graph from Go 1.27 and unique package versions from the npm lockfile, including optional platforms and test tools. Entries describe package-level licenses as of this snapshot. Some packages contain additional notices. Check the exact versions again when updating them.

- The MySQL driver, rapid and Lightning CSS packages include [MPL 2.0](https://www.mozilla.org/MPL/2.0/) code. They remain separate dependencies. Preserve their notices and provide the corresponding covered source when distributing executables that include them.
- Preserve applicable attribution and NOTICE files when redistributing dependencies, including Apache-2.0 components, font files, and caniuse-lite data under CC BY 4.0.
- The optional development watcher [Air](https://github.com/air-verse/air/tree/v1.67.4) runs as a separate GPLv3 tool. It is not linked into the application. PostgreSQL, Docker, gVisor, CI actions and base images are external software with their own terms.

The inventory covers source dependencies. Before publishing binaries, container images or a bundled frontend, review the actual contents of that distribution and package the required notices and sources with it.
