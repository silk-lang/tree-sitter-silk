# tree-sitter-silk

A [tree-sitter](https://tree-sitter.github.io/) grammar for [Silk](https://github.com/silk-lang/silk).
Editors built on tree-sitter (Neovim, Helix, Zed, Emacs) use it for highlighting, folding,
indentation, symbol outlines and structural selection.

The grammar follows the parser and lexer in
[`compiler/src/lang`](https://github.com/silk-lang/silk/tree/main/compiler/src/lang). CI parses every
`.silk` file of silk-lang/silk and fails on any error node.

## Develop

```sh
bun install
bun run generate          # grammar.js -> src/parser.c
bun run test              # test/corpus trees
bun run parse-silk ../silk  # parse a silk-lang/silk checkout
```

`src/parser.c` is generated but committed, because editors build the grammar straight from this
repository. Regenerate it after every change to `grammar.js`; CI checks that it is up to date.

## Layout

| Path                     | Contents                                                     |
| ------------------------ | ------------------------------------------------------------ |
| `grammar.js`             | The grammar                                                  |
| `src/scanner.c`          | Statement ends, type arguments and contextual keywords       |
| `queries/highlights.scm` | Highlight captures (standard names shared by most editors)   |
| `queries/locals.scm`     | Scopes, definitions and references                           |
| `queries/tags.scm`       | Symbol outline and code navigation                           |
| `queries/folds.scm`      | Fold regions                                                 |
| `queries/indents.scm`    | Indentation                                                  |
| `test/corpus/`           | Expected parse trees                                         |
| `zed/`                   | Zed extension, including the `silk lsp` launcher             |
| `bindings/`              | Generated C, Go, Node, Python, Rust and Swift bindings       |

## Notes on the grammar

- Silk has no statement terminator. A statement ends at a line break or a closing brace, unless the
  next line starts with an operator such as `.`, `|>` or `+`. So `a\n(b)` and `a\n*b` are two
  statements each. `src/scanner.c` finds those ends.
- `<` after an expression opens type arguments when a matching `>` follows and what comes next can
  follow a generic name, as in `f<T>(x)` and `Vec<u8>.new(a)`. Otherwise it is a comparison.
- `ambient`, `dyn`, `effect`, `fail`, `in`, `interface`, `move`, `owned`, `run`, `send`, `suspend`,
  `test` and `type` are keywords only before certain text, and names everywhere else. No word is a
  keyword after a dot. The scanner decides both.
- `x { .a = 1 }` is a literal, except where the braces are the body of a `match` or an `if let`.

## Editors

### Zed

`zed/` is a Zed extension built on this grammar, with highlighting, outline, bracket matching,
indentation and Vim text objects. It also starts the compiler's language server, `silk lsp`, with
the `silk` on PATH. The installer puts it in `~/.silk/bin`, so add that directory to PATH. The server
needs a release that ships `silk-lsp` next to `silk`.

To use a compiler you built, set its path in Zed's settings:

```json
{ "lsp": { "silk": { "binary": { "path": "/path/to/silk", "arguments": ["lsp"] } } } }
```

To try it, install Rust with rustup (Zed builds the extension to WebAssembly), open the command
palette in Zed, run **zed: install dev extension** and pick the `zed/` folder.

`zed/languages/silk/highlights.scm` is generated from `queries/highlights.scm` with Zed's capture
names (`bun run zed-queries`), so edit the shared query, not the copy. `zed/extension.toml` pins
the grammar to a commit of this repository; bump `rev` after grammar changes. To list the
extension in Zed's registry, add this repository to
[zed-industries/extensions](https://github.com/zed-industries/extensions) as a submodule with
`path = "zed"`.

### Other editors

Point your editor's tree-sitter configuration at this repository and copy or link `queries/`.

Neovim with nvim-treesitter:

```lua
vim.filetype.add({ extension = { silk = "silk" } })
require("nvim-treesitter.parsers").get_parser_configs().silk = {
  install_info = {
    url = "https://github.com/silk-lang/tree-sitter-silk",
    files = { "src/parser.c", "src/scanner.c" },
    branch = "main",
  },
  filetype = "silk",
}
```

Then run `:TSInstall silk` and copy `queries/*.scm` to `queries/silk/` on your runtime path.

Helix (`languages.toml`):

```toml
[[language]]
name = "silk"
scope = "source.silk"
file-types = ["silk"]
comment-token = "//"
block-comment-tokens = { start = "/*", end = "*/" }
indent = { tab-width = 2, unit = "  " }

[[grammar]]
name = "silk"
source = { git = "https://github.com/silk-lang/tree-sitter-silk", rev = "<commit sha>" }
```

Then run `hx --grammar fetch && hx --grammar build` and copy `queries/` to
`runtime/queries/silk/`.
