/**
 * @file Tree-sitter grammar for the Silk programming language.
 * @license MIT
 *
 * The grammar follows the parser in silk-lang/silk (`compiler/src/lang/parser`, `stmt.silk` and
 * `token_stream.silk` beside it). Silk has no statement terminator: a statement ends at a line
 * break or a closing brace. `src/scanner.c` finds those ends, and decides where `<` opens type
 * arguments and where words such as `run` and `type` are keywords.
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  assignment: -3,
  closure: -2,
  moved_closure: -1,
  run: 0,
  pipeline: 1,
  conditional: 2,
  or: 3,
  and: 4,
  bit_or: 5,
  bit_xor: 6,
  bit_and: 7,
  equality: 8,
  comparison: 9,
  shift: 10,
  additive: 11,
  multiplicative: 12,
  prefix: 13,
  postfix: 14,
};

/**
 * @param {RuleOrLiteral} rule
 * @param {RuleOrLiteral} separator
 */
function sepBy1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

/**
 * A comma-separated list that admits a trailing comma.
 * @param {RuleOrLiteral} rule
 */
function commaSep1(rule) {
  return seq(sepBy1(rule, ','), optional(','));
}

/** @param {RuleOrLiteral} rule */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

// `<'a, Key, 16 ! Failure ? Service>` without its brackets.
function typeArgumentList($) {
  return [
    commaSep(choice($._type, $.lifetime, $._constant_argument)),
    optional($.failure_row),
    optional($.requirement_row),
  ];
}

// A closure from its parameters on: `|x: u32| -> u32 { ... }` or `|x| x + 1`.
function closure($) {
  return [
    field('parameters', $.closure_parameters),
    choice(
      seq(
        '->',
        field('return_type', $._type),
        optional($.failure_row),
        optional($.requirement_row),
        field('body', $.block),
      ),
      field('body', choice($.block, $._expression)),
    ),
  ];
}

// What can be declared both in a file and in a block.
function declarations($) {
  return [
    $.import_declaration,
    $.variable_declaration,
    $.extern_declaration,
    $.function_declaration,
    $.struct_declaration,
    $.union_declaration,
    $.enum_declaration,
    $.interface_declaration,
    $.impl_declaration,
    $.type_declaration,
    $.test_declaration,
    $.static_assert,
  ];
}

module.exports = grammar({
  name: 'silk',

  word: $ => $.identifier,

  externals: $ => [
    $._end,
    $._type_arguments_open,
    $.field_identifier,
    $._ambient,
    $._c,
    $._dyn,
    $._effect,
    $._fail,
    $._in,
    $._interface,
    $._move,
    $._owned,
    $._run,
    $._send,
    $._suspend,
    $._test,
    $._type_keyword,
    $._error_sentinel,
  ],

  extras: $ => [/\s/, $.line_comment, $.doc_comment, $.module_doc_comment, $.block_comment],

  supertypes: $ => [$._declaration, $._statement, $._expression, $._type, $._pattern],

  inline: $ => [$._type_name, $._named_type],

  conflicts: $ => [
    // `match x {` and `if let .Some(v) = x {` against the literal `x { .field = 1 }`.
    [$._expression, $.struct_literal],
    // `[Name]Element` against the slice `&[Name]`.
    [$._type, $._length],
    // In `call: fn() ? Clock, name: str` the row ends before the next parameter.
    [$.failure_row],
    [$.requirement_row],
    // `extern const` starts either a function or a variable.
    [$.variable_declaration, $.function_modifiers],
  ],

  rules: {
    source_file: $ => repeat(choice($._declaration, $.compile_error)),

    // ---------------------------------------------------------------------------------------
    // Trivia

    module_doc_comment: _ => token(seq('//!', /[^\n]*/)),
    doc_comment: _ => token(seq('///', optional(seq(/[^/\n]/, /[^\n]*/)))),
    line_comment: _ => token(choice(seq('//', /[^/!\n]/, /[^\n]*/), '//', seq('////', /[^\n]*/))),
    block_comment: _ => token(seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/')),

    // ---------------------------------------------------------------------------------------
    // Declarations

    _declaration: $ => choice(...declarations($), $.static_if_declaration),

    visibility: _ => 'pub',

    // `[[gnu::always_inline]]` before a declaration.
    attribute: $ => seq('[[', commaSep($.attribute_item), ']]'),

    attribute_item: $ => seq(
      sepBy1($.identifier, '::'),
      optional($.argument_list),
    ),

    import_declaration: $ => seq(
      optional(choice($.visibility, alias($._test, 'test'))),
      'import',
      choice(
        seq(alias($._c, 'c'), field('header', $.string_literal)),
        field('path', $.import_path),
      ),
      optional(field('alias', $.import_alias)),
      optional(field('members', $.import_member_list)),
      $._end,
    ),

    import_path: $ => seq($.identifier, repeat(seq('.', alias($.field_identifier, $.identifier)))),

    import_alias: $ => seq('as', field('name', $.identifier)),

    import_member_list: $ => seq('{', commaSep($.import_member), '}'),

    import_member: $ => seq(field('name', $.identifier), optional(field('alias', $.import_alias))),

    _binding: $ => seq(
      field('name', $.identifier),
      optional(seq(':', field('type', $._type))),
      optional(seq('=', field('value', $._initializer))),
    ),

    // `var`, `const` and file-level `static`.
    variable_declaration: $ => seq(
      repeat($.attribute),
      optional($.visibility),
      optional(choice('extern', 'export')),
      choice('var', 'const', 'let', 'static', seq(optional('static'), '_Thread_local')),
      $._binding,
      $._end,
    ),

    // `extern environ: **const u8` names a variable that C defines.
    extern_declaration: $ => seq(
      optional($.visibility),
      'extern',
      field('name', $.identifier),
      ':',
      field('type', $._type),
      $._end,
    ),

    function_modifiers: $ => repeat1(choice(
      'const',
      'static',
      'inline',
      'extern',
      'export',
      'unsafe',
      alias($._suspend, 'suspend'),
      alias($._effect, 'effect'),
    )),

    function_declaration: $ => prec.right(seq(
      repeat($.attribute),
      optional($.visibility),
      optional($.function_modifiers),
      'fn',
      field('name', choice($.identifier, alias($._contextual_keyword, $.identifier))),
      optional(field('type_parameters', $.type_parameters)),
      field('parameters', $.parameter_list),
      optional(seq('->', field('return_type', $._type))),
      optional($.failure_row),
      optional($.requirement_row),
      optional(field('body', $.block)),
    )),

    parameter_list: $ => seq('(', commaSep(choice($.parameter, $.variadic_marker)), ')'),

    parameter: $ => seq(
      repeat(choice('const', 'static', 'mut')),
      field('name', $.identifier),
      ':',
      field('type', $._type),
    ),

    variadic_marker: _ => '...',

    failure_row: $ => seq('!', sepBy1($._type, ',')),

    requirement_row: $ => seq('?', sepBy1($._type, ',')),

    struct_declaration: $ => seq(
      repeat($.attribute),
      optional($.visibility),
      optional(alias($._owned, 'owned')),
      'struct',
      field('name', alias($.identifier, $.type_identifier)),
      optional(field('type_parameters', $.type_parameters)),
      // Without a body, the struct is only named, for use before its declaration.
      choice(field('body', $.field_list), $._end),
    ),

    union_declaration: $ => seq(
      repeat($.attribute),
      optional($.visibility),
      optional(alias($._owned, 'owned')),
      'union',
      field('name', alias($.identifier, $.type_identifier)),
      optional(field('type_parameters', $.type_parameters)),
      field('body', $.field_list),
    ),

    field_list: $ => seq('{', repeat(choice(
      seq($.field_declaration, optional(',')),
      seq($.static_if_fields, optional(',')),
    )), '}'),

    static_if_fields: $ => seq(
      'static',
      'if',
      field('condition', $.parenthesized_expression),
      field('consequence', $.field_list),
      optional(seq('else', field('alternative', choice($.static_if_fields, $.field_list)))),
    ),

    field_declaration: $ => seq(
      optional($.visibility),
      field('name', $.identifier),
      ':',
      field('type', $._type),
      optional(seq('=', field('default', $._initializer))),
    ),

    enum_declaration: $ => seq(
      repeat($.attribute),
      optional($.visibility),
      optional(alias($._owned, 'owned')),
      'enum',
      field('name', alias($.identifier, $.type_identifier)),
      optional(field('type_parameters', $.type_parameters)),
      optional(seq(':', field('representation', $._type))),
      field('body', $.enum_body),
    ),

    enum_body: $ => seq('{', commaSep($.enum_variant), '}'),

    enum_variant: $ => seq(
      field('name', $.identifier),
      optional(choice(
        field('fields', $.field_list),
        seq('(', commaSep($._type), ')'),
      )),
      optional(seq('=', field('value', $._expression))),
    ),

    interface_declaration: $ => seq(
      repeat($.attribute),
      optional($.visibility),
      optional(alias($._ambient, 'ambient')),
      optional(alias($._suspend, 'suspend')),
      alias($._interface, 'interface'),
      field('name', alias($.identifier, $.type_identifier)),
      optional(field('type_parameters', $.type_parameters)),
      optional(seq(':', sepBy1($._type, '+'))),
      field('body', $.declaration_list),
    ),

    impl_declaration: $ => seq(
      optional('unsafe'),
      'impl',
      optional(field('type_parameters', $.type_parameters)),
      choice(
        seq(optional('!'), field('interface', $._type), 'for', field('type', $._type)),
        field('type', $._type),
      ),
      field('body', $.declaration_list),
    ),

    declaration_list: $ => seq(
      '{',
      repeat(choice(
        $.function_declaration,
        $.type_declaration,
        $.variable_declaration,
        $.static_if_declaration,
        $.static_assert,
      )),
      '}',
    ),

    type_declaration: $ => seq(
      optional($.visibility),
      alias($._type_keyword, 'type'),
      field('name', alias($.identifier, $.type_identifier)),
      optional(field('type_parameters', $.type_parameters)),
      optional(seq(':', sepBy1($._type, '+'))),
      optional(seq('=', field('type', $._type))),
      $._end,
    ),

    test_declaration: $ => seq(
      alias($._test, 'test'),
      field('name', $.string_literal),
      optional($.failure_row),
      optional($.requirement_row),
      field('body', $.block),
    ),

    static_assert: $ => seq('static', 'assert', $.argument_list, $._end),

    static_if_declaration: $ => seq(
      'static',
      'if',
      field('condition', $.parenthesized_expression),
      field('consequence', $.declaration_block),
      optional(seq(
        'else',
        field('alternative', choice($.static_if_declaration, $.declaration_block)),
      )),
    ),

    declaration_block: $ => seq('{', repeat(choice($._declaration, $.compile_error)), '}'),

    // `@compileError("...")`, also written without the `@`.
    compile_error: $ => seq(choice($.builtin, $.identifier), $.argument_list, $._end),

    // ---------------------------------------------------------------------------------------
    // Generic parameters and arguments

    type_parameters: $ => seq('<', commaSep($._type_parameter), '>'),

    _type_parameter: $ => choice(
      $.lifetime_parameter,
      $.type_parameter,
      $.constant_parameter,
      $.row_parameter,
    ),

    lifetime_parameter: $ => seq(field('name', $.lifetime), optional(seq(':', sepBy1($.lifetime, '+')))),

    type_parameter: $ => seq(
      field('name', alias($.identifier, $.type_identifier)),
      optional(seq(':', sepBy1(choice($._type, $.lifetime), '+'))),
      optional(seq('=', $._type)),
    ),

    constant_parameter: $ => seq('const', field('name', $.identifier), ':', field('type', $._type)),

    // `!E` stands for a set of failures and `?R` for a set of services.
    row_parameter: $ => seq(choice('!', '?'), field('name', alias($.identifier, $.type_identifier))),

    type_arguments: $ => seq('<', ...typeArgumentList($), '>'),

    // The same list where `<` could also be a comparison.
    _expression_type_arguments: $ => seq(alias($._type_arguments_open, '<'), ...typeArgumentList($), '>'),

    _constant_argument: $ => choice(
      $.number_literal,
      $.negative_literal,
      $.string_literal,
      $.char_literal,
      $.boolean_literal,
      $.variant_expression,
      $.block,
    ),

    negative_literal: $ => seq('-', $.number_literal),

    // ---------------------------------------------------------------------------------------
    // Types

    _type: $ => choice(
      $._type_name,
      $.generic_type,
      $.reference_type,
      $.pointer_type,
      $.array_type,
      $.slice_type,
      $.function_type,
      $.dyn_type,
      $.view_type,
      $.record_type,
      $.unit_type,
      $.typeof_type,
      $.type_call,
      $.send_type,
    ),

    _type_name: $ => choice(
      alias($.identifier, $.type_identifier),
      $.qualified_type,
    ),

    _named_type: $ => choice($._type_name, $.generic_type),

    qualified_type: $ => prec.left(1, seq(
      field('scope', choice(
        alias($.identifier, $.namespace_identifier),
        $.qualified_type,
        $.generic_type,
      )),
      '.',
      field('name', alias($.field_identifier, $.type_identifier)),
    )),

    generic_type: $ => seq(field('type', $._type_name), field('arguments', $.type_arguments)),

    reference_type: $ => prec.right(1, seq(
      '&',
      optional($.lifetime),
      optional(choice('mut', 'const')),
      optional(alias($._dyn, 'dyn')),
      field('type', $._type),
    )),

    pointer_type: $ => prec.right(1, seq('*', optional(choice('const', 'mut')), field('type', $._type))),

    array_type: $ => prec.right(seq(
      '[',
      field('length', $._length),
      ']',
      field('element', $._type),
    )),

    // A constant expression without the forms that would read as a type.
    _length: $ => choice(
      $.number_literal,
      $.identifier,
      $.parenthesized_expression,
      $.qualified_type,
      $.type_call,
      alias($._length_operation, $.binary_expression),
    ),

    _length_operation: $ => choice(
      prec.left(PREC.additive, seq(field('left', $._length), field('operator', choice('+', '-')), field('right', $._length))),
      prec.left(PREC.multiplicative, seq(field('left', $._length), field('operator', choice('*', '/')), field('right', $._length))),
    ),

    // `[]T`, `[]const T`, and the borrowed `&[T]`, whose brackets hold the element.
    slice_type: $ => prec.right(choice(
      seq('[', ']', optional('const'), field('element', $._type)),
      prec.dynamic(-1, seq('[', field('element', $._type), ']')),
    )),

    function_type: $ => prec.right(seq(
      repeat(choice('mut', 'unsafe', 'extern', alias($._effect, 'effect'))),
      'fn',
      '(',
      commaSep(choice($._type, $.variadic_marker)),
      ')',
      optional(seq('->', field('return_type', $._type))),
      optional($.failure_row),
      optional($.requirement_row),
    )),

    // `Type.of(value)`, or `Type.sizeOf<T>()` as an array length.
    type_call: $ => prec(1, seq(field('function', $._named_type), field('arguments', $.argument_list))),

    send_type: $ => prec.right(seq(alias($._send, 'send'), $._type)),

    dyn_type: $ => prec.right(seq(alias($._dyn, 'dyn'), $._type)),

    // `Ledger.{ tail, sum }` borrows only the named fields.
    view_type: $ => prec(1, seq(field('type', $._named_type), '.', '{', commaSep($.identifier), '}')),

    record_type: $ => seq('struct', $.field_list),

    unit_type: _ => seq('(', ')'),

    typeof_type: $ => seq('typeof', $.parenthesized_expression),

    // ---------------------------------------------------------------------------------------
    // Statements

    block: $ => seq('{', repeat($._statement), '}'),

    _statement: $ => choice(
      ...declarations($),
      $.block,
      $.if_statement,
      $.static_if_statement,
      $.while_statement,
      $.do_statement,
      $.for_statement,
      $.static_for_statement,
      $.switch_statement,
      alias($._typed_binding, $.variable_declaration),
      $.expression_statement,
    ),

    // `limit: u32 = 8` declares a constant without a keyword.
    _typed_binding: $ => seq(
      field('name', $.identifier),
      ':',
      field('type', $._type),
      '=',
      field('value', $._initializer),
      $._end,
    ),

    expression_statement: $ => choice(
      seq($._expression, $._end),
      // A statement that ends in a block may share its line with the next one.
      prec(-1, choice($.unsafe_block, $.static_block, $.match_expression)),
    ),

    // `if let .Some(value) = next() { ... }`
    let_condition: $ => seq('let', field('pattern', $._pattern), '=', field('value', $._expression)),

    // A condition without parentheses needs a block after it.
    if_statement: $ => prec.right(seq(
      'if',
      choice(
        seq(field('condition', $.parenthesized_expression), field('consequence', $._statement)),
        seq(field('condition', $.let_condition), field('consequence', $.block)),
      ),
      optional(seq('else', field('alternative', $._statement))),
    )),

    static_if_statement: $ => prec.right(seq(
      'static',
      'if',
      field('condition', $.parenthesized_expression),
      field('consequence', $.block),
      optional(seq('else', field('alternative', choice($.block, $.static_if_statement)))),
    )),

    while_statement: $ => seq(
      'while',
      choice(
        seq(field('condition', $.parenthesized_expression), field('body', $._statement)),
        seq(field('condition', $.let_condition), field('body', $.block)),
      ),
    ),

    do_statement: $ => seq(
      'do',
      field('body', $.block),
      'while',
      field('condition', $.parenthesized_expression),
      $._end,
    ),

    for_statement: $ => seq(
      'for',
      '(',
      field('initializer', optional(choice(
        $._expression_list,
        alias($._for_binding, $.variable_declaration),
      ))),
      ';',
      field('condition', optional($._expression)),
      ';',
      field('update', optional($._expression_list)),
      ')',
      field('body', $._statement),
    ),

    _for_binding: $ => seq(choice('var', 'const'), sepBy1($._binding, ',')),

    _expression_list: $ => sepBy1($._expression, ','),

    static_for_statement: $ => seq(
      'static',
      'for',
      '(',
      field('name', $.identifier),
      alias($._in, 'in'),
      field('value', $._expression),
      ')',
      field('body', $.block),
    ),

    switch_statement: $ => seq(
      'switch',
      field('value', $.parenthesized_expression),
      '{',
      repeat($.switch_case),
      '}',
    ),

    switch_case: $ => prec.right(seq(
      choice(seq('case', field('value', $._expression)), 'default'),
      ':',
      repeat($._statement),
    )),

    // ---------------------------------------------------------------------------------------
    // Expressions

    _expression: $ => choice(
      $.identifier,
      $.number_literal,
      $.string_literal,
      $.char_literal,
      $.boolean_literal,
      $.null_literal,
      $.builtin,
      $.parenthesized_expression,
      $.variant_expression,
      $.field_expression,
      $.index_expression,
      $.generic_expression,
      $.call_expression,
      $.struct_literal,
      $.unary_expression,
      $.reference_expression,
      $.update_expression,
      $.binary_expression,
      $.pipeline_expression,
      $.conditional_expression,
      $.assignment_expression,
      $.closure_expression,
      $.match_expression,
      $.try_expression,
      $.run_expression,
      $.move_expression,
      $.effect_block,
      $.unsafe_block,
      $.static_block,
      $.return_expression,
      $.fail_expression,
      $.break_expression,
      $.continue_expression,
    ),

    // A value, or a brace literal whose type comes from where it is used.
    _initializer: $ => choice($._expression, $.initializer_list),

    parenthesized_expression: $ => seq('(', $._expression, ')'),

    // `@cast` in `@cast<u32>(x)`.
    builtin: $ => seq('@', field('name', $.identifier)),

    // `.Some` in `.Some(x)`: a variant or constant of the expected type.
    variant_expression: $ => prec(PREC.postfix, seq('.', field('name', $.field_identifier))),

    field_expression: $ => prec.left(PREC.postfix, seq(
      field('value', $._expression),
      '.',
      field('field', $.field_identifier),
    )),

    index_expression: $ => prec.left(PREC.postfix, seq(
      field('value', $._expression),
      '[',
      field('index', choice($._expression, $.range)),
      ']',
    )),

    range: $ => seq(optional(field('start', $._expression)), '..', optional(field('end', $._expression))),

    generic_expression: $ => prec.left(PREC.postfix, seq(
      field('value', $._expression),
      field('arguments', alias($._expression_type_arguments, $.type_arguments)),
    )),

    call_expression: $ => prec.left(PREC.postfix, seq(
      field('function', $._expression),
      field('arguments', $.argument_list),
    )),

    argument_list: $ => seq('(', commaSep($._initializer), ')'),

    struct_literal: $ => seq(
      field('type', choice(
        $.identifier,
        $.field_expression,
        $.generic_expression,
        $.variant_expression,
        $.array_type,
      )),
      field('body', $.initializer_list),
    ),

    initializer_list: $ => seq('{', commaSep($._initializer_entry), '}'),

    _initializer_entry: $ => choice(
      prec(1, $.field_initializer),
      alias($._named_initializer, $.field_initializer),
      $._initializer,
    ),

    // `.name = value`, `.a.b = value`, `[2] = value`, or `.Variant(bindings) = value` in a table
    // keyed by an enum.
    field_initializer: $ => seq(
      field('name', $._designator),
      '=',
      field('value', $._initializer),
    ),

    // `name: value`
    _named_initializer: $ => seq(field('name', $.identifier), ':', field('value', $._initializer)),

    _designator: $ => choice(
      $._expression,
      $.index_designator,
    ),

    index_designator: $ => seq(
      '[',
      choice($._length, $.char_literal, $.variant_expression, alias($._length_range, $.range)),
      ']',
    ),

    _length_range: $ => seq(field('start', $._length), choice('..', '...'), field('end', $._length)),

    unary_expression: $ => prec.right(PREC.prefix, seq(
      field('operator', choice('-', '+', '!', '~', '*')),
      field('operand', $._expression),
    )),

    reference_expression: $ => prec.right(PREC.prefix, seq(
      '&',
      optional('mut'),
      field('value', $._initializer),
    )),

    update_expression: $ => choice(
      prec.right(PREC.prefix, seq(field('operator', choice('++', '--')), field('operand', $._expression))),
      prec.left(PREC.postfix, seq(field('operand', $._expression), field('operator', choice('++', '--')))),
    ),

    binary_expression: $ => {
      /** @type {[number, string[]][]} */
      const table = [
        [PREC.or, ['||']],
        [PREC.and, ['&&']],
        [PREC.bit_or, ['|']],
        [PREC.bit_xor, ['^']],
        [PREC.bit_and, ['&']],
        [PREC.equality, ['==', '!=']],
        [PREC.comparison, ['<', '<=', '>', '>=']],
        [PREC.shift, ['<<', '>>']],
        [PREC.additive, ['+', '-']],
        [PREC.multiplicative, ['*', '/', '%']],
      ];
      return choice(...table.map(([precedence, operators]) => prec.left(precedence, seq(
        field('left', $._expression),
        field('operator', operators.length === 1 ? operators[0] : choice(...operators)),
        field('right', $._expression),
      ))));
    },

    pipeline_expression: $ => prec.left(PREC.pipeline, seq(
      field('value', $._expression),
      '|>',
      field('function', $._expression),
    )),

    conditional_expression: $ => prec.right(PREC.conditional, seq(
      field('condition', $._expression),
      '?',
      field('consequence', $._initializer),
      ':',
      field('alternative', $._initializer),
    )),

    assignment_expression: $ => prec.right(PREC.assignment, seq(
      field('left', $._expression),
      field('operator', choice('=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=')),
      field('right', $._initializer),
    )),

    closure_expression: $ => choice(
      prec.right(PREC.closure, seq(optional(alias($._effect, 'effect')), ...closure($))),
      prec.right(PREC.moved_closure, seq(
        choice(alias($._move, 'move'), alias($._owned, 'owned')),
        optional(alias($._effect, 'effect')),
        ...closure($),
      )),
    ),

    closure_parameters: $ => choice('||', seq('|', commaSep($.closure_parameter), '|')),

    closure_parameter: $ => seq(
      optional('mut'),
      field('name', $.identifier),
      optional(seq(':', field('type', $._type))),
    ),

    match_expression: $ => seq(
      'match',
      field('value', $._expression),
      field('body', $.match_block),
    ),

    match_block: $ => seq('{', repeat(seq($.match_arm, optional(','))), '}'),

    match_arm: $ => seq(
      field('pattern', $._pattern),
      optional(seq('if', field('guard', $._expression))),
      '=>',
      field('value', choice($.block, $._expression)),
    ),

    try_expression: $ => prec.right(PREC.prefix, seq('try', $._expression)),

    run_expression: $ => prec.right(PREC.run, seq(alias($._run, 'run'), $._expression)),

    move_expression: $ => prec.right(PREC.prefix, seq(alias($._move, 'move'), $._expression)),

    effect_block: $ => seq(
      alias($._effect, 'effect'),
      optional(seq('->', field('return_type', $._type))),
      optional($.failure_row),
      optional($.requirement_row),
      $.block,
    ),

    unsafe_block: $ => seq('unsafe', $.block),

    static_block: $ => seq('static', $.block),

    return_expression: $ => prec.right(PREC.assignment, seq('return', optional($._initializer))),

    fail_expression: $ => prec.right(PREC.assignment, seq(alias($._fail, 'fail'), $._expression)),

    break_expression: _ => 'break',

    continue_expression: _ => 'continue',

    // ---------------------------------------------------------------------------------------
    // Patterns

    _pattern: $ => choice(
      $.wildcard_pattern,
      $.binding_pattern,
      $.variant_pattern,
      $.range_pattern,
      $.alternative_pattern,
      $._literal_pattern,
    ),

    _literal_pattern: $ => choice(
      $.number_literal,
      $.negative_literal,
      $.string_literal,
      $.char_literal,
      $.boolean_literal,
      $.null_literal,
    ),

    wildcard_pattern: _ => '_',

    binding_pattern: $ => seq(repeat(choice('&', 'mut')), field('name', $.identifier)),

    // `.Some(value)`, `.Point { x, y: height }` or `Shape.Circle(r)`.
    variant_pattern: $ => prec.right(seq(
      optional(field('type', $._named_type)),
      '.',
      field('name', $.field_identifier),
      optional(choice(
        seq('(', commaSep($._pattern), ')'),
        $.field_pattern_list,
      )),
    )),

    field_pattern_list: $ => seq('{', commaSep(choice($.field_pattern, $.rest_pattern)), '}'),

    field_pattern: $ => seq(
      optional('mut'),
      optional('.'),
      field('name', $.identifier),
      optional(seq(choice(':', '='), field('pattern', $._pattern))),
    ),

    rest_pattern: _ => '..',

    range_pattern: $ => seq($._literal_pattern, choice('..', '...'), $._literal_pattern),

    alternative_pattern: $ => prec.left(seq($._pattern, '|', $._pattern)),

    // ---------------------------------------------------------------------------------------
    // Tokens

    // A function may take any of these names.
    _contextual_keyword: _ => choice('default', 'match', 'register'),

    identifier: _ => /[A-Za-z_][A-Za-z0-9_]*/,

    lifetime: _ => /'[A-Za-z_][A-Za-z0-9_]*/,

    number_literal: _ => token(choice(
      /0[xX]([0-9A-Za-z_]|'[0-9A-Za-z_])*(\.([0-9A-Fa-f]|'[0-9A-Fa-f])*)?([pP][+-]?[0-9][0-9A-Za-z_]*)?/,
      /[0-9]([0-9A-Za-z_]|'[0-9A-Za-z_]|[eE][+-])*(\.[0-9]([0-9A-Za-z_]|'[0-9A-Za-z_]|[eE][+-])*)?/,
      /\.[0-9]([0-9A-Za-z_]|'[0-9A-Za-z_]|[eE][+-])*/,
    )),

    boolean_literal: _ => choice('true', 'false'),

    null_literal: _ => 'nullptr',

    // Adjacent strings are one string, also across lines.
    string_literal: $ => prec.right(repeat1($._string)),

    _string: $ => seq(
      choice('"', alias(token(/(u8|[LuU])"/), '"')),
      repeat(choice(
        alias(token.immediate(prec(1, /[^"\\\n]+/)), $.string_content),
        $.escape_sequence,
      )),
      token.immediate('"'),
    ),

    escape_sequence: _ => token.immediate(prec(1, /\\(u\{[0-9A-Fa-f]*\}|x[0-9A-Fa-f]+|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|[0-7]{1,3}|[^\n])/)),

    char_literal: _ => token(choice(
      /'[A-Za-z_][A-Za-z0-9_]*'/,
      /(u8|[LuU])?'([^'\\\nA-Za-z_]|\\[^\n])([^'\\\n]|\\[^\n])*'/,
      /(u8|[LuU])'([^'\\\n]|\\[^\n])+'/,
    )),
  },
});
