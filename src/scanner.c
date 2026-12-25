// External scanner. It makes the decisions that need more lookahead than one token, the way the
// compiler's parser makes them:
//
// - A statement ends at a line break, a closing brace or the end of the file, unless the next line
//   starts with an operator that continues it.
// - `<` after an expression opens type arguments only when a matching `>` follows and the text
//   after that can follow a generic name.
// - Words such as `run`, `effect` and `type` are keywords only before certain text.
// - After a dot, no word is a keyword.
//
// The order of the tokens matches `externals` in grammar.js. The scanner has no state.
#include "tree_sitter/parser.h"

#include <string.h>
#include <wctype.h>

enum TokenType {
  STATEMENT_END,
  TYPE_ARGUMENTS_OPEN,
  FIELD_IDENTIFIER,
  AMBIENT,
  C_HEADER,
  DYN,
  EFFECT,
  FAIL,
  IN,
  INTERFACE,
  MOVE,
  OWNED,
  RUN,
  SEND,
  SUSPEND,
  TEST,
  TYPE,
  ERROR_SENTINEL,
};

static const struct {
  const char *word;
  enum TokenType token;
} KEYWORDS[] = {
  {"ambient", AMBIENT}, {"c", C_HEADER},   {"dyn", DYN},   {"effect", EFFECT},
  {"fail", FAIL},       {"in", IN},        {"interface", INTERFACE}, {"move", MOVE},
  {"owned", OWNED},     {"run", RUN},      {"send", SEND}, {"suspend", SUSPEND},
  {"test", TEST},       {"type", TYPE},
};

static bool is_word_start(int32_t c) { return iswalpha(c) || c == '_'; }
static bool is_word(int32_t c) { return iswalnum(c) || c == '_'; }
static bool is_blank(int32_t c) { return c == ' ' || c == '\t' || c == '\r'; }

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }
static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// Whether the operator at the lookahead, which starts a line, continues the line before it.
static bool continues_statement(TSLexer *lexer) {
  int32_t first = lexer->lookahead;
  switch (first) {
    case '.': case ',': case ')': case ']': case ':': case ';': case '?': case '=': case '<':
    case '>': case '%': case '^': case '&': case '|': case '/':
    case '"':
      return true;
    case '+': case '-':
      // `++x` and `--x` start a statement.
      advance(lexer);
      return lexer->lookahead != first;
    case '!':
      advance(lexer);
      return lexer->lookahead == '=';
    default:
      return false;
  }
}

// Scans a zero-width statement end. Comments between the statement and the next token are skipped.
static bool scan_statement_end(TSLexer *lexer) {
  lexer->mark_end(lexer);
  bool line_break = false;
  for (;;) {
    if (lexer->eof(lexer) || lexer->lookahead == '}') {
      lexer->result_symbol = STATEMENT_END;
      return true;
    }
    if (lexer->lookahead == '\n') {
      line_break = true;
      advance(lexer);
    } else if (iswspace(lexer->lookahead)) {
      advance(lexer);
    } else if (lexer->lookahead == '/') {
      advance(lexer);
      if (lexer->lookahead == '/') {
        while (!lexer->eof(lexer) && lexer->lookahead != '\n') advance(lexer);
      } else if (lexer->lookahead == '*') {
        advance(lexer);
        int32_t previous = 0;
        while (!lexer->eof(lexer) && !(previous == '*' && lexer->lookahead == '/')) {
          if (lexer->lookahead == '\n') line_break = true;
          previous = lexer->lookahead;
          advance(lexer);
        }
        if (!lexer->eof(lexer)) advance(lexer);
      } else {
        return false;
      }
    } else {
      break;
    }
  }
  if (!line_break || continues_statement(lexer)) return false;
  lexer->result_symbol = STATEMENT_END;
  return true;
}

// Scans `<` when it opens type arguments. Everything up to the matching `>` must be text that
// types and constant arguments can contain.
static bool scan_type_arguments_open(TSLexer *lexer) {
  advance(lexer);
  lexer->mark_end(lexer);
  char closers[64];
  unsigned depth = 0;
  unsigned angles = 1;
  while (angles > 0) {
    if (lexer->eof(lexer)) return false;
    int32_t c = lexer->lookahead;
    advance(lexer);
    switch (c) {
      case '<':
        if (depth == 0) angles++;
        break;
      case '>':
        if (depth == 0) angles--;
        break;
      case '(': case '[': case '{':
        if (depth == sizeof closers) return false;
        closers[depth++] = c == '(' ? ')' : c == '[' ? ']' : '}';
        break;
      case ')': case ']': case '}':
        if (depth == 0 || closers[--depth] != c) return false;
        break;
      case '-':
        // The arrow of a function type, or a negative constant argument.
        if (lexer->lookahead == '>') advance(lexer);
        break;
      case '&': case '|':
        if (lexer->lookahead == c) return false;
        break;
      case '=':
        if (depth == 0) return false;
        break;
      case ';': case '"': case '/': case '%': case '^': case '~':
        if (depth == 0) return false;
        break;
      default:
        break;
    }
  }
  lexer->result_symbol = TYPE_ARGUMENTS_OPEN;
  bool spaced = is_blank(lexer->lookahead);
  while (is_blank(lexer->lookahead)) advance(lexer);
  switch (lexer->lookahead) {
    case '(':
      return !spaced;
    case '.': case '{': case ')': case ']': case '}': case ',': case ';': case '\n': case '|': case 0:
      return true;
    default:
      return false;
  }
}

// Whether the parentheses at the lookahead hold no value, or several.
static bool has_argument_list(TSLexer *lexer) {
  unsigned depth = 0;
  bool empty = true;
  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    advance(lexer);
    if (c == '(' || c == '[' || c == '{') {
      if (depth++ > 0) empty = false;
    } else if (c == ')' || c == ']' || c == '}') {
      if (--depth == 0) return empty;
    } else if (c == ',' && depth == 1) {
      return true;
    } else if (!iswspace(c)) {
      empty = false;
    }
  }
  return false;
}

// Whether the text after a contextual keyword makes it one.
static bool keyword_follows(TSLexer *lexer, enum TokenType token) {
  bool spaced = is_blank(lexer->lookahead);
  while (is_blank(lexer->lookahead)) advance(lexer);
  int32_t c = lexer->lookahead;
  switch (token) {
    case C_HEADER:
      return c == '"';
    case RUN: case FAIL:
      // `run (a, b)` calls a function of that name.
      if (spaced && c == '(') return !has_argument_list(lexer);
      return spaced && (is_word_start(c) || c == '.' || c == '(' || c == '&' || c == '@' || iswdigit(c));
    case MOVE: case OWNED:
      return (spaced && is_word_start(c)) || c == '|';
    case TEST:
      if (c == '"') return true;
      for (const char *next = "import"; *next; next++) {
        if (lexer->lookahead != *next) return false;
        advance(lexer);
      }
      return spaced && !is_word(lexer->lookahead);
    case EFFECT:
      if (c == '|') return true;
      if (c == '{') {
        // `match effect { .Fade => ... }` matches on a variable.
        advance(lexer);
        while (iswspace(lexer->lookahead)) advance(lexer);
        return lexer->lookahead != '.';
      }
      if (c == '!' || c == '?') {
        // The rows of an effect block, unlike a condition, lead to its brace on the same line.
        for (;;) {
          advance(lexer);
          int32_t next = lexer->lookahead;
          if (next == '{') return true;
          if (next == ':' || next == '=' || next == '\n' || lexer->eof(lexer)) return false;
        }
      }
      if (c == '-') {
        advance(lexer);
        return lexer->lookahead == '>';
      }
      if (!spaced || c != 'f') return false;
      advance(lexer);
      if (lexer->lookahead != 'n') return false;
      advance(lexer);
      return !is_word(lexer->lookahead);
    default:
      return spaced && is_word_start(c);
  }
}

static bool scan_word(TSLexer *lexer, const bool *valid_symbols) {
  char word[16];
  unsigned length = 0;
  while (is_word(lexer->lookahead)) {
    if (length < sizeof word) word[length] = (char)lexer->lookahead;
    length++;
    advance(lexer);
  }
  lexer->mark_end(lexer);
  if (valid_symbols[FIELD_IDENTIFIER]) {
    lexer->result_symbol = FIELD_IDENTIFIER;
    return true;
  }
  if (length >= sizeof word) return false;
  word[length] = 0;
  for (unsigned i = 0; i < sizeof KEYWORDS / sizeof *KEYWORDS; i++) {
    if (strcmp(word, KEYWORDS[i].word) != 0) continue;
    if (!valid_symbols[KEYWORDS[i].token] || !keyword_follows(lexer, KEYWORDS[i].token)) return false;
    lexer->result_symbol = KEYWORDS[i].token;
    return true;
  }
  return false;
}

void *tree_sitter_silk_external_scanner_create(void) { return NULL; }

void tree_sitter_silk_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_silk_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_silk_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

bool tree_sitter_silk_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
  (void)payload;
  if (valid_symbols[ERROR_SENTINEL]) return false;
  // A statement ends only before a line break, a brace or a comment, so other text can still be
  // one of the tokens below.
  if (valid_symbols[STATEMENT_END]) {
    while (is_blank(lexer->lookahead)) skip(lexer);
    int32_t c = lexer->lookahead;
    if (lexer->eof(lexer) || c == '\n' || c == '}' || c == '/') return scan_statement_end(lexer);
  }
  while (iswspace(lexer->lookahead)) skip(lexer);
  if (lexer->lookahead == '<' && valid_symbols[TYPE_ARGUMENTS_OPEN]) return scan_type_arguments_open(lexer);
  if (is_word_start(lexer->lookahead)) return scan_word(lexer, valid_symbols);
  return false;
}
