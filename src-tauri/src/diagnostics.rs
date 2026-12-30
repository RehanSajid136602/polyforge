use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompilerDiagnostic {
    pub file: Option<String>,
    pub line: usize,
    pub column: usize,
    pub severity: String, // "error" | "warning"
    pub code: Option<String>,
    pub message: String,
    pub plain_hint: String,
}

struct Rule {
    pattern: &'static str,
    hint: &'static str,
}

// 55+ high-frequency GCC/Clang, dotnet (CSxxxx), javac, and Python plain-English rules
const RULES: &[Rule] = &[
    // C / C++ (GCC / Clang)
    Rule { pattern: r"expected ';' before", hint: "Missing semicolon `;` at the end of the previous statement." },
    Rule { pattern: r"expected ';' after", hint: "Add a semicolon `;` right after this statement or struct definition." },
    Rule { pattern: r"was not declared in this scope", hint: "Identifier not declared—check spelling, scope, or add the missing `#include`." },
    Rule { pattern: r"undeclared \(first use in this function\)", hint: "Variable or function is undefined—declare it before use or include its header." },
    Rule { pattern: r"undefined reference to", hint: "Linker can't find the definition—add the `.cpp`/`.c` source file or link library." },
    Rule { pattern: r"No such file or directory", hint: "Header or file not found—verify the `#include` path and spelling." },
    Rule { pattern: r"expected '\}' at end of input", hint: "Unclosed brace `{`—add the matching closing `}`." },
    Rule { pattern: r"expected '\)' before", hint: "Unclosed parenthesis `(`—add the matching `)` before this token." },
    Rule { pattern: r"expected primary-expression before", hint: "Unexpected syntax token—check for a missing operand or stray operator." },
    Rule { pattern: r"cannot convert .* to", hint: "Type mismatch—cast explicitly or change the variable/parameter type." },
    Rule { pattern: r"invalid conversion from", hint: "Incompatible types—check pointer/const qualifiers or cast explicitly." },
    Rule { pattern: r"narrowing conversion", hint: "Brace-init `{}` prevents losing precision—use a wider type or explicit cast." },
    Rule { pattern: r"no matching function for call to", hint: "No overload accepts these argument types—check parameter count and types." },
    Rule { pattern: r"redefinition of", hint: "Duplicate definition—remove the extra copy or use `#pragma once` / include guards." },
    Rule { pattern: r"redeclaration of", hint: "Variable/function already declared in this scope with a conflicting type." },
    Rule { pattern: r"assignment of read-only", hint: "Cannot modify a `const` variable or reference." },
    Rule { pattern: r"control reaches end of non-void function", hint: "Missing `return` statement on at least one code path." },
    Rule { pattern: r"unused variable", hint: "Variable declared but never used—remove it or mark `[[maybe_unused]]`." },
    Rule { pattern: r"unused parameter", hint: "Parameter never used—omit its name or mark `[[maybe_unused]]`." },
    Rule { pattern: r"comparison of integer expressions of different signedness", hint: "Comparing signed `int` with unsigned `size_t`—cast or use matching types." },
    Rule { pattern: r"division by zero", hint: "Dividing by constant zero—guard the divisor before dividing." },
    Rule { pattern: r"std::print.*has not been declared", hint: "Include `<print>` and compile with `-std=c++23 -lstdc++exp` on MinGW GCC." },
    Rule { pattern: r"request for member .* in .*, which is of pointer type", hint: "Use `->` instead of `.` to access members through a pointer." },
    Rule { pattern: r"base operand of '->' has non-pointer type", hint: "Use `.` instead of `->` for a value (non-pointer) object." },
    Rule { pattern: r"expected unqualified-id before", hint: "Stray token or keyword at top level—check braces and typos above." },
    Rule { pattern: r"error: .* is private within this context", hint: "Accessing a private member—make it `public` or use a getter method." },
    Rule { pattern: r"unterminated comment", hint: "Unclosed `/*` block comment—add the closing `*/`." },
    Rule { pattern: r"missing terminating .* character", hint: "Unclosed string `\"` or char `'` literal on this line." },
    Rule { pattern: r"array bound is not an integer constant", hint: "Use `std::vector` or a `constexpr` size for array dimensions." },
    Rule { pattern: r"return-statement with no value", hint: "Non-void function must return a value of its declared type." },
    // C# (.NET / CSxxxx)
    Rule { pattern: r"CS1002", hint: "Missing semicolon `;` at the end of the statement." },
    Rule { pattern: r"CS0103", hint: "Name not found in scope—check spelling or add a `using` directive." },
    Rule { pattern: r"CS0246", hint: "Type or namespace missing—add the required `using` or NuGet package." },
    Rule { pattern: r"CS0029", hint: "Cannot implicitly convert types—cast explicitly or match the target type." },
    Rule { pattern: r"CS0161", hint: "Not all code paths return a value—add a `return` statement." },
    Rule { pattern: r"CS1026", hint: "Missing closing parenthesis `)`." },
    Rule { pattern: r"CS1513", hint: "Missing closing brace `}`." },
    Rule { pattern: r"CS0117", hint: "Type does not contain this member—check method/property spelling." },
    Rule { pattern: r"CS0120", hint: "An object instance is required for a non-static member—make it `static` or create an instance." },
    Rule { pattern: r"CS7036", hint: "Missing required method argument—pass all non-optional parameters." },
    Rule { pattern: r"CS8600|CS8602|CS8604", hint: "Possible `null` reference—add a null check or use `?.` / `??`." },
    Rule { pattern: r"CS0168|CS0219", hint: "Variable declared/assigned but never read—remove or use it." },
    Rule { pattern: r"CS5001", hint: "Missing `Main` entry point or top-level statements." },
    // Java (javac)
    Rule { pattern: r"';' expected", hint: "Missing semicolon `;` at the end of this statement." },
    Rule { pattern: r"cannot find symbol", hint: "Symbol not found—check spelling, variable scope, or add an `import`." },
    Rule { pattern: r"incompatible types:", hint: "Type mismatch—convert or cast the value to the expected type." },
    Rule { pattern: r"class .* is public, should be declared in a file named", hint: "Rename the `.java` file to match the `public class` name exactly." },
    Rule { pattern: r"non-static (method|variable) .* cannot be referenced from a static context", hint: "Create an object instance or mark the member `static`." },
    Rule { pattern: r"missing return statement", hint: "Method promises a return value—add `return` on every branch." },
    Rule { pattern: r"reached end of file while parsing", hint: "Unclosed brace `{` or parenthesis `(`—add the matching closing token." },
    Rule { pattern: r"variable .* might not have been initialized", hint: "Assign an initial value before reading this local variable." },
    Rule { pattern: r"unreported exception .* must be caught or declared to be thrown", hint: "Wrap in `try/catch` or add `throws` to the method signature." },
    // Python
    Rule { pattern: r"SyntaxError:", hint: "Invalid Python syntax—check missing colons `:`, quotes, or parentheses." },
    Rule { pattern: r"IndentationError:", hint: "Inconsistent indentation—use 4 spaces consistently across each block." },
    Rule { pattern: r"TabError:", hint: "Mixed tabs and spaces—convert indentation to 4 spaces." },
    Rule { pattern: r"NameError: name '([^']+)' is not defined", hint: "Variable or function used before being defined—check spelling or import it." },
    Rule { pattern: r"ModuleNotFoundError: No module named", hint: "Package not installed in this Python env—run `pip install <pkg>` or switch `.venv`." },
    Rule { pattern: r"TypeError:", hint: "Wrong value type or argument count for this operation/function call." },
    Rule { pattern: r"ZeroDivisionError:", hint: "Division by zero—check that the denominator is non-zero first." },
    Rule { pattern: r"IndexError:", hint: "List/sequence index out of bounds—check `len(...)` before indexing." },
    Rule { pattern: r"KeyError:", hint: "Dictionary key missing—use `.get(key, default)` or verify membership with `in`." },
    Rule { pattern: r"AttributeError:", hint: "Object has no such attribute/method—verify its type and spelling." },
    Rule { pattern: r"ValueError:", hint: "Valid type, invalid value—validate input format before converting." },
];

static COMPILED_RULES: Lazy<Vec<(Regex, &'static str)>> = Lazy::new(|| {
    RULES
        .iter()
        .filter_map(|r| Regex::new(r.pattern).ok().map(|re| (re, r.hint)))
        .collect()
});

static GCC_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"^(?P<file>(?:[A-Za-z]:)?[^:\r\n]+):(?P<line>\d+):(?P<col>\d+):\s*(?P<sev>fatal error|error|warning):\s*(?P<msg>.+)$").unwrap()
});
static CS_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"^(?P<file>[^(\r\n]+)\((?P<line>\d+),(?P<col>\d+)\):\s*(?P<sev>error|warning)\s*(?P<code>CS\d+):\s*(?P<msg>.+)$").unwrap()
});
static JAVA_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"^(?P<file>(?:[A-Za-z]:)?[^:\r\n]+\.java):(?P<line>\d+):\s*(?P<sev>error|warning):\s*(?P<msg>.+)$").unwrap()
});
static PY_TRACE_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r#"^\s*File "(?P<file>[^"]+)", line (?P<line>\d+)"#).unwrap()
});

pub fn translate_message(raw: &str) -> String {
    for (re, hint) in COMPILED_RULES.iter() {
        if re.is_match(raw) {
            return (*hint).to_string();
        }
    }
    let trimmed = raw.trim();
    if trimmed.chars().count() > 88 {
        let prefix: String = trimmed.chars().take(85).collect();
        format!("{}…", prefix)
    } else {
        trimmed.to_string()
    }
}

pub fn parse_diagnostics(language: &str, output: &str) -> Vec<CompilerDiagnostic> {
    let mut diags = Vec::new();
    let lines: Vec<&str> = output.lines().collect();

    if language == "python" {
        let mut last_file: Option<String> = None;
        let mut last_line: usize = 1;
        for line in &lines {
            if let Some(cap) = PY_TRACE_RE.captures(line) {
                last_file = Some(cap["file"].to_string());
                last_line = cap["line"].parse().unwrap_or(1);
            } else if line.starts_with("SyntaxError:")
                || line.starts_with("IndentationError:")
                || line.starts_with("TabError:")
                || line.starts_with("NameError:")
                || line.starts_with("TypeError:")
                || line.starts_with("ValueError:")
                || line.starts_with("ZeroDivisionError:")
                || line.starts_with("IndexError:")
                || line.starts_with("KeyError:")
                || line.starts_with("AttributeError:")
                || line.starts_with("ModuleNotFoundError:")
            {
                diags.push(CompilerDiagnostic {
                    file: last_file.clone(),
                    line: last_line,
                    column: 1,
                    severity: "error".to_string(),
                    code: line.split(':').next().map(|s| s.to_string()),
                    message: line.trim().to_string(),
                    plain_hint: translate_message(line),
                });
            }
        }
        return diags;
    }

    for line in lines {
        let t = line.trim();
        if let Some(cap) = CS_RE.captures(t) {
            let msg = cap["msg"].trim().to_string();
            let code = cap["code"].to_string();
            let hint = translate_message(&format!("{} {}", code, msg));
            diags.push(CompilerDiagnostic {
                file: Some(cap["file"].trim().to_string()),
                line: cap["line"].parse().unwrap_or(1),
                column: cap["col"].parse().unwrap_or(1),
                severity: cap["sev"].to_string(),
                code: Some(code),
                message: msg,
                plain_hint: hint,
            });
            continue;
        }
        if let Some(cap) = GCC_RE.captures(t) {
            let msg = cap["msg"].trim().to_string();
            let sev = if cap["sev"].contains("error") { "error" } else { "warning" };
            diags.push(CompilerDiagnostic {
                file: Some(cap["file"].trim().to_string()),
                line: cap["line"].parse().unwrap_or(1),
                column: cap["col"].parse().unwrap_or(1),
                severity: sev.to_string(),
                code: None,
                plain_hint: translate_message(&msg),
                message: msg,
            });
            continue;
        }
        if let Some(cap) = JAVA_RE.captures(t) {
            let msg = cap["msg"].trim().to_string();
            diags.push(CompilerDiagnostic {
                file: Some(cap["file"].trim().to_string()),
                line: cap["line"].parse().unwrap_or(1),
                column: 1,
                severity: cap["sev"].to_string(),
                code: None,
                plain_hint: translate_message(&msg),
                message: msg,
            });
        }
    }

    diags
}

#[tauri::command]
pub fn translate_diagnostics(language: String, raw_output: String) -> Vec<CompilerDiagnostic> {
    parse_diagnostics(&language, &raw_output)
}

#[tauri::command]
pub async fn explain_error_ai(
    provider: String,
    endpoint: String,
    api_key: String,
    model: String,
    error_text: String,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    let prompt = format!(
        "Explain this compiler error in ONE short plain-English sentence with the exact fix (max 18 words):\n{}",
        error_text
    );

    if provider == "ollama" {
        let url = format!("{}/api/generate", endpoint.trim_end_matches('/'));
        let body = serde_json::json!({
            "model": if model.is_empty() { "llama3.2" } else { &model },
            "prompt": prompt,
            "stream": false
        });
        let resp = client.post(&url).json(&body).send().await.map_err(|e| e.to_string())?;
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        return Ok(val["response"].as_str().unwrap_or("No explanation returned").trim().to_string());
    }

    if api_key.trim().is_empty() {
        return Err("API key required for cloud fallback".to_string());
    }
    let url = if endpoint.trim().is_empty() {
        "https://api.openai.com/v1/chat/completions".to_string()
    } else {
        endpoint
    };
    let body = serde_json::json!({
        "model": if model.is_empty() { "gpt-4o-mini" } else { &model },
        "messages": [{ "role": "user", "content": prompt }],
        "max_tokens": 60
    });
    let resp = client
        .post(&url)
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(val["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("No explanation returned")
        .trim()
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_gcc_missing_semicolon() {
        let out = "src/main.cpp:12:5: error: expected ';' before 'return'";
        let d = parse_diagnostics("cpp", out);
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].line, 12);
        assert_eq!(d[0].severity, "error");
        assert!(d[0].plain_hint.contains("semicolon"));
    }

    #[test]
    fn parses_python_name_error() {
        let out = "Traceback (most recent call last):\n  File \"main.py\", line 4, in <module>\nNameError: name 'foo' is not defined";
        let d = parse_diagnostics("python", out);
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].line, 4);
        assert!(d[0].plain_hint.contains("defined"));
    }

    #[test]
    fn parses_csharp_cs1002() {
        let out = "Program.cs(7,12): error CS1002: ; expected";
        let d = parse_diagnostics("csharp", out);
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].code.as_deref(), Some("CS1002"));
        assert!(d[0].plain_hint.contains("semicolon"));
    }

    #[test]
    fn parses_java_windows_drive_path() {
        let out = r"C:\Users\dev\Main.java:9: error: ';' expected";
        let d = parse_diagnostics("java", out);
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].file.as_deref(), Some(r"C:\Users\dev\Main.java"));
        assert_eq!(d[0].line, 9);
        assert!(d[0].plain_hint.contains("semicolon"));
    }

    #[test]
    fn truncates_long_utf8_message_without_panic() {
        let long_msg = "é".repeat(120);
        let translated = translate_message(&long_msg);
        assert!(translated.ends_with('…'));
        assert_eq!(translated.chars().count(), 86);
    }
}
