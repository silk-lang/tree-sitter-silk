; Silk highlight queries.
;
; Capture names follow the tree-sitter convention shared by Neovim, Helix and Zed. Later patterns
; take precedence over earlier ones in Neovim and Zed, so general identifier rules come first.

; Identifiers

(identifier) @variable

(field_identifier) @property

(type_identifier) @type

(namespace_identifier) @module

(lifetime) @label

((identifier) @variable.builtin
  (#eq? @variable.builtin "self"))

; A capitalized name in an expression, such as `Vec` in `Vec<u8>.new(a)`, is a type.
((identifier) @type
  (#match? @type "^[A-Z]"))

((identifier) @constant
  (#match? @constant "^_?[A-Z][A-Z0-9_]+$"))

((field_identifier) @constant
  (#match? @constant "^_?[A-Z][A-Z0-9_]+$"))

((identifier) @type.builtin
  (#match? @type.builtin "^(void|bool|char|short|int|long|float|double|signed|unsigned|usize|isize|str|never|Self|[iuf][0-9]+)$"))

((type_identifier) @type.builtin
  (#match? @type.builtin "^(void|bool|char|short|int|long|float|double|signed|unsigned|usize|isize|str|never|Self|[iuf][0-9]+)$"))

(type_parameter
  name: (type_identifier) @type.parameter)

(row_parameter
  name: (type_identifier) @type.parameter)

; Declarations

(function_declaration
  name: (identifier) @function)

(parameter
  name: (identifier) @variable.parameter)

(closure_parameter
  name: (identifier) @variable.parameter)

((parameter
  name: (identifier) @variable.builtin)
  (#eq? @variable.builtin "self"))

(constant_parameter
  name: (identifier) @constant)

(field_declaration
  name: (identifier) @property)

(enum_variant
  name: (identifier) @constructor)

(import_path
  (identifier) @module)

(import_declaration
  alias: (import_alias
    name: (identifier) @module))

(attribute_item
  (identifier) @attribute)

; Variants and members

((field_expression
  field: (field_identifier) @constructor)
  (#match? @constructor "^[A-Z]([A-Za-z0-9]*[a-z][A-Za-z0-9]*)?$"))

(variant_expression
  name: (field_identifier) @property)

((variant_expression
  name: (field_identifier) @constructor)
  (#match? @constructor "^[A-Z]"))

(variant_pattern
  name: (field_identifier) @constructor)

(field_pattern
  name: (identifier) @property)

(field_initializer
  name: (identifier) @property)

(view_type
  (identifier) @property)

; Calls

(call_expression
  function: (identifier) @function.call)

(call_expression
  function: (generic_expression
    value: (identifier) @function.call))

(call_expression
  function: (field_expression
    field: (field_identifier) @function.method.call))

(call_expression
  function: (generic_expression
    value: (field_expression
      field: (field_identifier) @function.method.call)))

((call_expression
  function: (field_expression
    field: (field_identifier) @constructor))
  (#match? @constructor "^[A-Z]"))

(type_call
  function: (qualified_type
    name: (type_identifier) @function.method.call))

(type_call
  function: (generic_type
    type: (qualified_type
      name: (type_identifier) @function.method.call)))

(builtin
  "@" @function.builtin
  name: (identifier) @function.builtin)

; Keywords

[
  "var"
  "const"
  "let"
  "struct"
  "enum"
  "union"
  "interface"
  "impl"
  "type"
  "test"
  "typeof"
  "dyn"
  "in"
  "assert"
] @keyword

"fn" @keyword.function

[
  "effect"
  "run"
  "suspend"
] @keyword.coroutine

[
  "return"
  "fail"
  "try"
] @keyword.return

[
  "if"
  "else"
  "match"
  "switch"
  "case"
  "default"
] @keyword.conditional

[
  "while"
  "for"
  "do"
  (break_expression)
  (continue_expression)
] @keyword.repeat

[
  "import"
  "as"
  "c"
] @keyword.import

[
  (visibility)
  "static"
  "unsafe"
  "extern"
  "export"
  "inline"
  "mut"
  "owned"
  "move"
  "send"
  "ambient"
  "_Thread_local"
] @keyword.modifier

; Operators and punctuation

[
  "+"
  "-"
  "*"
  "/"
  "%"
  "++"
  "--"
  "!"
  "~"
  "&"
  "|"
  "^"
  "<<"
  ">>"
  "&&"
  "||"
  "|>"
  "=="
  "!="
  "<="
  ">="
  "="
  "+="
  "-="
  "*="
  "/="
  "%="
  "&="
  "|="
  "^="
  "<<="
  ">>="
  "->"
  "=>"
  "?"
  ".."
  "..."
] @operator

(binary_expression
  operator: [
    "<"
    ">"
  ] @operator)

(variadic_marker) @operator

(rest_pattern) @operator

[
  "("
  ")"
  "["
  "]"
  "[["
  "]]"
  "{"
  "}"
] @punctuation.bracket

(type_arguments
  [
    "<"
    ">"
  ] @punctuation.bracket)

(type_parameters
  [
    "<"
    ">"
  ] @punctuation.bracket)

(closure_parameters "|" @punctuation.bracket)

[
  ","
  "."
  ":"
  "::"
  ";"
] @punctuation.delimiter

; Literals

(number_literal) @number

(boolean_literal) @boolean

(null_literal) @constant.builtin

(char_literal) @character

(string_literal) @string

(escape_sequence) @string.escape

(wildcard_pattern) @variable.builtin

; Comments

[
  (line_comment)
  (block_comment)
] @comment

[
  (doc_comment)
  (module_doc_comment)
] @comment.documentation
