(function_declaration
  (visibility)? @context
  "fn" @context
  name: (identifier) @name) @item

(struct_declaration
  "struct" @context
  name: (type_identifier) @name) @item

(enum_declaration
  "enum" @context
  name: (type_identifier) @name) @item

(enum_variant
  name: (identifier) @name) @item

(union_declaration
  "union" @context
  name: (type_identifier) @name) @item

(field_declaration
  name: (identifier) @name) @item

(type_declaration
  "type" @context
  name: (type_identifier) @name) @item

(interface_declaration
  "interface" @context
  name: (type_identifier) @name) @item

(impl_declaration
  "impl" @context
  interface: (_)? @name
  "for"? @context
  type: (_) @name) @item

(test_declaration
  "test" @context
  name: (string_literal) @name) @item

(source_file
  (variable_declaration
    ["const" "var" "static"] @context
    name: (identifier) @name) @item)
