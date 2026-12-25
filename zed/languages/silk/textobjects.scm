(function_declaration
  body: (block "{" (_)* @function.inside "}")) @function.around

(closure_expression
  body: (block "{" (_)* @function.inside "}")) @function.around

(test_declaration
  body: (block "{" (_)* @function.inside "}")) @function.around

(struct_declaration body: (field_list "{" (_)* @class.inside "}")) @class.around
(union_declaration body: (field_list "{" (_)* @class.inside "}")) @class.around
(enum_declaration body: (enum_body "{" (_)* @class.inside "}")) @class.around
(interface_declaration body: (declaration_list "{" (_)* @class.inside "}")) @class.around
(impl_declaration body: (declaration_list "{" (_)* @class.inside "}")) @class.around

[(line_comment) (doc_comment) (module_doc_comment) (block_comment)] @comment.inside @comment.around
