(function_declaration
  name: (identifier) @name) @definition.function

(struct_declaration
  name: (type_identifier) @name) @definition.class

(enum_declaration
  name: (type_identifier) @name) @definition.class

(union_declaration
  name: (type_identifier) @name) @definition.class

(type_declaration
  name: (type_identifier) @name) @definition.type

(interface_declaration
  name: (type_identifier) @name) @definition.interface

(source_file
  (variable_declaration
    name: (identifier) @name) @definition.constant)

(call_expression
  function: [
    (identifier) @name
    (field_expression
      field: (field_identifier) @name)
    (generic_expression
      value: (identifier) @name)
    (generic_expression
      value: (field_expression
        field: (field_identifier) @name))
  ]) @reference.call
