export interface IntelItem {
  label: string;
  kind: "function" | "method" | "variable" | "class" | "keyword" | "snippet" | "header";
  detail: string;
  info?: string;
  apply?: string;
  snippet?: string;
  boost?: number;
}

export const C_HEADERS: string[] = [
  "stdio.h", "stdlib.h", "string.h", "math.h", "stdbool.h", "stdint.h", "ctype.h",
  "limits.h", "float.h", "time.h", "errno.h", "assert.h", "stddef.h", "signal.h",
];

export const CPP_HEADERS: string[] = [
  "iostream", "vector", "string", "string_view", "algorithm", "map", "unordered_map",
  "set", "unordered_set", "queue", "stack", "deque", "list", "array", "tuple",
  "utility", "cmath", "cstdio", "cstdlib", "cstring", "cstdint", "climits",
  "print", "format", "span", "ranges", "fstream", "sstream", "iomanip", "memory",
  "functional", "numeric", "chrono", "thread", "mutex", "optional", "variant", "bitset",
  ...C_HEADERS,
];

export const NAMESPACE_MEMBERS: Record<string, IntelItem[]> = {
  "std::": [
    { label: "cout", kind: "variable", detail: "ostream", info: "Standard output stream" },
    { label: "cin", kind: "variable", detail: "istream", info: "Standard input stream" },
    { label: "cerr", kind: "variable", detail: "ostream", info: "Unbuffered standard error stream" },
    { label: "endl", kind: "function", detail: "manip", info: "Insert newline and flush stream" },
    { label: "print", kind: "function", detail: "(fmt, args...)", info: "C++23 formatted output (<print>)" },
    { label: "println", kind: "function", detail: "(fmt, args...)", info: "C++23 formatted output with newline (<print>)" },
    { label: "vector", kind: "class", detail: "template <T>", info: "Dynamic contiguous array" },
    { label: "string", kind: "class", detail: "basic_string<char>", info: "Dynamic UTF-8/char string" },
    { label: "map", kind: "class", detail: "template <K, V>", info: "Ordered key-value map" },
    { label: "unordered_map", kind: "class", detail: "template <K, V>", info: "Hash table map" },
    { label: "set", kind: "class", detail: "template <T>", info: "Ordered unique set" },
    { label: "unordered_set", kind: "class", detail: "template <T>", info: "Hash set" },
    { label: "queue", kind: "class", detail: "template <T>", info: "FIFO container adapter" },
    { label: "stack", kind: "class", detail: "template <T>", info: "LIFO container adapter" },
    { label: "priority_queue", kind: "class", detail: "template <T>", info: "Max-heap adapter" },
    { label: "pair", kind: "class", detail: "template <A, B>", info: "Two-element tuple" },
    { label: "sort", kind: "function", detail: "(first, last)", info: "Sort range in ascending order" },
    { label: "reverse", kind: "function", detail: "(first, last)", info: "Reverse range in place" },
    { label: "find", kind: "function", detail: "(first, last, val)", info: "Linear search" },
    { label: "max", kind: "function", detail: "(a, b)", info: "Return larger value" },
    { label: "min", kind: "function", detail: "(a, b)", info: "Return smaller value" },
    { label: "swap", kind: "function", detail: "(a, b)", info: "Swap two values" },
    { label: "to_string", kind: "function", detail: "(val)", info: "Convert number to std::string" },
    { label: "stoi", kind: "function", detail: "(str)", info: "Parse string to int" },
    { label: "getline", kind: "function", detail: "(is, str)", info: "Read full line into string" },
    { label: "unique_ptr", kind: "class", detail: "template <T>", info: "Exclusive-ownership smart pointer" },
    { label: "shared_ptr", kind: "class", detail: "template <T>", info: "Reference-counted smart pointer" },
    { label: "make_unique", kind: "function", detail: "<T>(args...)", info: "Allocate unique_ptr safely" },
    { label: "move", kind: "function", detail: "(x)", info: "Cast to rvalue reference" },
  ],
  "Console.": [
    { label: "WriteLine", kind: "method", detail: "void (string?)", info: "Write line to stdout" },
    { label: "Write", kind: "method", detail: "void (string?)", info: "Write text without newline" },
    { label: "ReadLine", kind: "method", detail: "string? ()", info: "Read a line from stdin" },
    { label: "ReadKey", kind: "method", detail: "ConsoleKeyInfo ()", info: "Read next key press" },
    { label: "Clear", kind: "method", detail: "void ()", info: "Clear console buffer" },
  ],
  "Math.": [
    { label: "Max", kind: "method", detail: "(a, b)", info: "Maximum of two values" },
    { label: "Min", kind: "method", detail: "(a, b)", info: "Minimum of two values" },
    { label: "Abs", kind: "method", detail: "(x)", info: "Absolute value" },
    { label: "Sqrt", kind: "method", detail: "(double x)", info: "Square root" },
    { label: "Pow", kind: "method", detail: "(x, y)", info: "Raise x to power y" },
    { label: "Floor", kind: "method", detail: "(double x)", info: "Round down" },
    { label: "Ceiling", kind: "method", detail: "(double x)", info: "Round up" },
  ],
  "File.": [
    { label: "ReadAllText", kind: "method", detail: "string (path)", info: "Read entire file into string" },
    { label: "WriteAllText", kind: "method", detail: "void (path, text)", info: "Write string to file" },
    { label: "ReadAllLines", kind: "method", detail: "string[] (path)", info: "Read file lines" },
    { label: "Exists", kind: "method", detail: "bool (path)", info: "Check if file exists" },
  ],
  "System.out.": [
    { label: "println", kind: "method", detail: "void (x)", info: "Print value followed by newline" },
    { label: "print", kind: "method", detail: "void (x)", info: "Print value without newline" },
    { label: "printf", kind: "method", detail: "PrintStream (fmt, ...)", info: "Formatted output" },
  ],
  "Arrays.": [
    { label: "sort", kind: "method", detail: "void (arr)", info: "Sort array ascending" },
    { label: "toString", kind: "method", detail: "String (arr)", info: "Readable array string" },
    { label: "fill", kind: "method", detail: "void (arr, val)", info: "Fill array with value" },
    { label: "binarySearch", kind: "method", detail: "int (arr, key)", info: "Binary search sorted array" },
  ],
  "os.": [
    { label: "path", kind: "variable", detail: "module", info: "Path manipulation utilities" },
    { label: "getcwd", kind: "function", detail: "() -> str", info: "Current working directory" },
    { label: "listdir", kind: "function", detail: "(path='.') -> list", info: "List directory entries" },
    { label: "environ", kind: "variable", detail: "Mapping", info: "Environment variables" },
  ],
  "sys.": [
    { label: "argv", kind: "variable", detail: "list[str]", info: "Command-line arguments" },
    { label: "stdin", kind: "variable", detail: "TextIO", info: "Standard input stream" },
    { label: "stdout", kind: "variable", detail: "TextIO", info: "Standard output stream" },
    { label: "exit", kind: "function", detail: "(code=0)", info: "Exit process" },
  ],
  "math.": [
    { label: "sqrt", kind: "function", detail: "(x) -> float", info: "Square root" },
    { label: "floor", kind: "function", detail: "(x) -> int", info: "Floor value" },
    { label: "ceil", kind: "function", detail: "(x) -> int", info: "Ceiling value" },
    { label: "gcd", kind: "function", detail: "(a, b) -> int", info: "Greatest common divisor" },
    { label: "pi", kind: "variable", detail: "float", info: "3.141592653589793" },
  ],
  "json.": [
    { label: "loads", kind: "function", detail: "(s) -> Any", info: "Parse JSON string" },
    { label: "dumps", kind: "function", detail: "(obj, indent=None) -> str", info: "Serialize object to JSON" },
    { label: "load", kind: "function", detail: "(fp) -> Any", info: "Parse JSON from file" },
    { label: "dump", kind: "function", detail: "(obj, fp)", info: "Write JSON to file" },
  ],
};

export const TYPE_MEMBERS: Record<string, IntelItem[]> = {
  vector: [
    { label: "push_back", kind: "method", detail: "void (val)", info: "Append element to end" },
    { label: "emplace_back", kind: "method", detail: "ref (args...)", info: "Construct element in place" },
    { label: "pop_back", kind: "method", detail: "void ()", info: "Remove last element" },
    { label: "size", kind: "method", detail: "size_t ()", info: "Number of elements" },
    { label: "empty", kind: "method", detail: "bool ()", info: "True if container is empty" },
    { label: "clear", kind: "method", detail: "void ()", info: "Remove all elements" },
    { label: "front", kind: "method", detail: "T& ()", info: "First element" },
    { label: "back", kind: "method", detail: "T& ()", info: "Last element" },
    { label: "begin", kind: "method", detail: "iterator ()", info: "Iterator to beginning" },
    { label: "end", kind: "method", detail: "iterator ()", info: "Iterator past end" },
    { label: "reserve", kind: "method", detail: "void (n)", info: "Pre-allocate capacity" },
  ],
  string: [
    { label: "size", kind: "method", detail: "size_t ()", info: "String length" },
    { label: "length", kind: "method", detail: "size_t ()", info: "String length" },
    { label: "empty", kind: "method", detail: "bool ()", info: "True if length is 0" },
    { label: "substr", kind: "method", detail: "string (pos, len)", info: "Extract substring" },
    { label: "find", kind: "method", detail: "size_t (sub)", info: "Find first occurrence" },
    { label: "push_back", kind: "method", detail: "void (ch)", info: "Append character" },
    { label: "c_str", kind: "method", detail: "const char* ()", info: "Null-terminated C string" },
    { label: "clear", kind: "method", detail: "void ()", info: "Clear string content" },
  ],
  map: [
    { label: "insert", kind: "method", detail: "pair ({k, v})", info: "Insert key-value pair" },
    { label: "emplace", kind: "method", detail: "pair (k, v)", info: "Construct entry in place" },
    { label: "find", kind: "method", detail: "iterator (key)", info: "Lookup key" },
    { label: "contains", kind: "method", detail: "bool (key)", info: "Check if key exists (C++20)" },
    { label: "erase", kind: "method", detail: "size_t (key)", info: "Remove key" },
    { label: "size", kind: "method", detail: "size_t ()", info: "Number of entries" },
    { label: "empty", kind: "method", detail: "bool ()", info: "True if empty" },
    { label: "clear", kind: "method", detail: "void ()", info: "Clear all entries" },
  ],
  set: [
    { label: "insert", kind: "method", detail: "pair (val)", info: "Insert unique value" },
    { label: "find", kind: "method", detail: "iterator (val)", info: "Find element" },
    { label: "contains", kind: "method", detail: "bool (val)", info: "Check membership (C++20)" },
    { label: "erase", kind: "method", detail: "size_t (val)", info: "Remove element" },
    { label: "size", kind: "method", detail: "size_t ()", info: "Number of elements" },
    { label: "empty", kind: "method", detail: "bool ()", info: "True if empty" },
  ],
  queue: [
    { label: "push", kind: "method", detail: "void (val)", info: "Enqueue element" },
    { label: "pop", kind: "method", detail: "void ()", info: "Dequeue front element" },
    { label: "front", kind: "method", detail: "T& ()", info: "Access front element" },
    { label: "back", kind: "method", detail: "T& ()", info: "Access back element" },
    { label: "size", kind: "method", detail: "size_t ()", info: "Number of elements" },
    { label: "empty", kind: "method", detail: "bool ()", info: "True if empty" },
  ],
  stack: [
    { label: "push", kind: "method", detail: "void (val)", info: "Push onto stack" },
    { label: "pop", kind: "method", detail: "void ()", info: "Pop top element" },
    { label: "top", kind: "method", detail: "T& ()", info: "Access top element" },
    { label: "size", kind: "method", detail: "size_t ()", info: "Number of elements" },
    { label: "empty", kind: "method", detail: "bool ()", info: "True if empty" },
  ],
  List: [
    { label: "Add", kind: "method", detail: "void (T item)", info: "Add item to list" },
    { label: "Remove", kind: "method", detail: "bool (T item)", info: "Remove first occurrence" },
    { label: "Count", kind: "variable", detail: "int", info: "Number of elements" },
    { label: "Contains", kind: "method", detail: "bool (T item)", info: "Check membership" },
    { label: "Sort", kind: "method", detail: "void ()", info: "Sort in place" },
    { label: "Clear", kind: "method", detail: "void ()", info: "Clear all items" },
  ],
  Scanner: [
    { label: "nextInt", kind: "method", detail: "int ()", info: "Read next integer" },
    { label: "nextLine", kind: "method", detail: "String ()", info: "Read rest of line" },
    { label: "next", kind: "method", detail: "String ()", info: "Read next token" },
    { label: "nextDouble", kind: "method", detail: "double ()", info: "Read next double" },
    { label: "hasNext", kind: "method", detail: "boolean ()", info: "Check if more tokens exist" },
    { label: "close", kind: "method", detail: "void ()", info: "Close scanner" },
  ],
  ArrayList: [
    { label: "add", kind: "method", detail: "boolean (e)", info: "Append element" },
    { label: "get", kind: "method", detail: "E (index)", info: "Get element at index" },
    { label: "set", kind: "method", detail: "E (index, e)", info: "Replace element" },
    { label: "size", kind: "method", detail: "int ()", info: "Number of elements" },
    { label: "remove", kind: "method", detail: "E (index)", info: "Remove element" },
    { label: "isEmpty", kind: "method", detail: "boolean ()", info: "True if empty" },
    { label: "clear", kind: "method", detail: "void ()", info: "Remove all elements" },
  ],
  py_list: [
    { label: "append", kind: "method", detail: "(item) -> None", info: "Add item to end" },
    { label: "extend", kind: "method", detail: "(iterable) -> None", info: "Append items from iterable" },
    { label: "pop", kind: "method", detail: "(index=-1) -> Any", info: "Remove and return item" },
    { label: "sort", kind: "method", detail: "(key=None, reverse=False)", info: "Sort list in place" },
    { label: "reverse", kind: "method", detail: "() -> None", info: "Reverse in place" },
    { label: "clear", kind: "method", detail: "() -> None", info: "Empty list" },
  ],
  py_dict: [
    { label: "get", kind: "method", detail: "(key, default=None)", info: "Safe key lookup" },
    { label: "keys", kind: "method", detail: "() -> dict_keys", info: "View of keys" },
    { label: "values", kind: "method", detail: "() -> dict_values", info: "View of values" },
    { label: "items", kind: "method", detail: "() -> dict_items", info: "View of (k, v) pairs" },
    { label: "update", kind: "method", detail: "(other) -> None", info: "Merge mappings" },
    { label: "pop", kind: "method", detail: "(key, default=None)", info: "Remove and return value" },
  ],
  py_str: [
    { label: "split", kind: "method", detail: "(sep=None) -> list[str]", info: "Split into substrings" },
    { label: "strip", kind: "method", detail: "(chars=None) -> str", info: "Trim whitespace" },
    { label: "join", kind: "method", detail: "(iterable) -> str", info: "Join strings with separator" },
    { label: "replace", kind: "method", detail: "(old, new) -> str", info: "Replace occurrences" },
    { label: "lower", kind: "method", detail: "() -> str", info: "Convert to lowercase" },
    { label: "upper", kind: "method", detail: "() -> str", info: "Convert to uppercase" },
    { label: "startswith", kind: "method", detail: "(prefix) -> bool", info: "Check prefix" },
    { label: "endswith", kind: "method", detail: "(suffix) -> bool", info: "Check suffix" },
    { label: "find", kind: "method", detail: "(sub) -> int", info: "Index of substring or -1" },
  ],
};

export const SNIPPETS: Record<string, IntelItem[]> = {
  c: [
    { label: "main", kind: "snippet", detail: "int main()", snippet: "int main(void) {\n    ${1}\n    return 0;\n}" },
    { label: "fori", kind: "snippet", detail: "for loop", snippet: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n    ${3}\n}" },
    { label: "while", kind: "snippet", detail: "while loop", snippet: "while (${1:cond}) {\n    ${2}\n}" },
    { label: "if", kind: "snippet", detail: "if block", snippet: "if (${1:cond}) {\n    ${2}\n}" },
    { label: "struct", kind: "snippet", detail: "struct def", snippet: "typedef struct {\n    ${1:int x;}\n} ${2:Name};" },
    { label: "printf", kind: "snippet", detail: "printf()", snippet: 'printf("${1:%d}\\n", ${2:val});' },
  ],
  cpp: [
    { label: "main", kind: "snippet", detail: "int main()", snippet: "int main() {\n    ${1}\n    return 0;\n}" },
    { label: "fori", kind: "snippet", detail: "for index loop", snippet: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ++${1:i}) {\n    ${3}\n}" },
    { label: "forr", kind: "snippet", detail: "range-for", snippet: "for (const auto& ${1:x} : ${2:container}) {\n    ${3}\n}" },
    { label: "cout", kind: "snippet", detail: "std::cout <<", snippet: 'std::cout << ${1:val} << "\\n";' },
    { label: "cin", kind: "snippet", detail: "std::cin >>", snippet: "std::cin >> ${1:var};" },
    { label: "class", kind: "snippet", detail: "class def", snippet: "class ${1:Name} {\npublic:\n    ${2}\n};" },
    { label: "struct", kind: "snippet", detail: "struct def", snippet: "struct ${1:Name} {\n    ${2}\n};" },
    { label: "ifelse", kind: "snippet", detail: "if / else", snippet: "if (${1:cond}) {\n    ${2}\n} else {\n    ${3}\n}" },
    { label: "switch", kind: "snippet", detail: "switch block", snippet: "switch (${1:val}) {\n    case ${2:1}:\n        ${3}\n        break;\n    default:\n        break;\n}" },
  ],
  csharp: [
    { label: "cw", kind: "snippet", detail: "Console.WriteLine", snippet: "Console.WriteLine(${1});" },
    { label: "fori", kind: "snippet", detail: "for loop", snippet: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n    ${3}\n}" },
    { label: "class", kind: "snippet", detail: "class def", snippet: "public class ${1:Name} {\n    ${2}\n}" },
    { label: "if", kind: "snippet", detail: "if block", snippet: "if (${1:cond}) {\n    ${2}\n}" },
  ],
  python: [
    { label: "def", kind: "snippet", detail: "function def", snippet: "def ${1:name}(${2:args}):\n    ${3:pass}" },
    { label: "ifmain", kind: "snippet", detail: "__main__ guard", snippet: 'if __name__ == "__main__":\n    ${1:main()}' },
    { label: "for", kind: "snippet", detail: "for loop", snippet: "for ${1:item} in ${2:items}:\n    ${3:pass}" },
    { label: "class", kind: "snippet", detail: "class def", snippet: "class ${1:Name}:\n    def __init__(self${2:, args}):\n        ${3:pass}" },
  ],
  java: [
    { label: "psvm", kind: "snippet", detail: "main method", snippet: "public static void main(String[] args) {\n    ${1}\n}" },
    { label: "sout", kind: "snippet", detail: "System.out.println", snippet: "System.out.println(${1});" },
    { label: "fori", kind: "snippet", detail: "for loop", snippet: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n    ${3}\n}" },
    { label: "class", kind: "snippet", detail: "class def", snippet: "public class ${1:Name} {\n    ${2}\n}" },
  ],
};

export const KEYWORDS: Record<string, string[]> = {
  c: ["int", "void", "char", "float", "double", "long", "short", "unsigned", "struct", "union", "enum", "typedef", "const", "static", "extern", "return", "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "sizeof", "printf", "scanf", "malloc", "free"],
  cpp: ["int", "auto", "void", "char", "bool", "double", "float", "long", "size_t", "const", "constexpr", "consteval", "static", "inline", "virtual", "override", "class", "struct", "enum", "namespace", "template", "typename", "using", "public", "private", "protected", "return", "if", "else", "for", "while", "switch", "case", "break", "continue", "nullptr", "true", "false", "std::cout", "std::cin", "std::vector", "std::string", "std::print", "std::println"],
  csharp: ["using", "namespace", "class", "record", "struct", "interface", "public", "private", "protected", "static", "readonly", "async", "await", "Task", "void", "var", "int", "long", "double", "bool", "string", "char", "return", "if", "else", "for", "foreach", "while", "switch", "new", "null", "true", "false", "Console", "List", "Dictionary", "Math", "File"],
  python: ["def", "class", "return", "import", "from", "as", "if", "elif", "else", "for", "in", "while", "break", "continue", "pass", "with", "try", "except", "finally", "raise", "lambda", "yield", "async", "await", "True", "False", "None", "and", "or", "not", "print", "input", "len", "range", "enumerate", "zip", "map", "filter", "sorted", "sum", "min", "max"],
  java: ["public", "private", "protected", "class", "interface", "enum", "static", "final", "void", "int", "long", "double", "float", "boolean", "char", "String", "var", "new", "return", "if", "else", "for", "while", "switch", "case", "break", "continue", "try", "catch", "finally", "throw", "throws", "import", "package", "null", "true", "false", "System", "Scanner", "ArrayList", "Arrays", "Math"],
};
