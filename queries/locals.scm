; Scopes

[
  (source_file)
  (function_declaration)
  (closure_expression)
  (block)
  (match_arm)
  (if_statement)
  (while_statement)
  (for_statement)
  (static_for_statement)
  (impl_declaration)
] @local.scope

; Definitions

(parameter
  name: (identifier) @local.definition)

(closure_parameter
  name: (identifier) @local.definition)

(variable_declaration
  name: (identifier) @local.definition)

(binding_pattern
  name: (identifier) @local.definition)

(field_pattern
  name: (identifier) @local.definition
  !pattern)

(static_for_statement
  name: (identifier) @local.definition)

(function_declaration
  name: (identifier) @local.definition)

(type_parameter
  name: (type_identifier) @local.definition)

(import_member
  name: (identifier) @local.definition)

(import_alias
  name: (identifier) @local.definition)

; References

(identifier) @local.reference

(type_identifier) @local.reference
