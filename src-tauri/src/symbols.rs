use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSymbol {
    pub name: String,
    pub kind: String, // "function" | "class" | "variable" | "macro" | "header"
    pub detail: String,
    pub file: String,
}

static FN_CPP_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?m)^\s*(?:(?:static|inline|virtual|constexpr|extern|public|private|protected)\s+)*([A-Za-z_][\w:<>,\s\*&]+?)\s+([A-Za-z_]\w*)\s*\(([^;{)]*)\)\s*(?:const\s*)?(?:\{|;)").unwrap()
});
static CLASS_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?m)^\s*(?:public\s+|private\s+|export\s+)?(class|struct|enum|interface|record)\s+([A-Za-z_]\w*)").unwrap()
});
static MACRO_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?m)^\s*#\s*define\s+([A-Za-z_]\w*)").unwrap()
});
static PY_DEF_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?m)^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)").unwrap()
});

const IGNORED: &[&str] = &[".git", "node_modules", "target", "bin", "obj", ".polyforge", "__pycache__", ".venv", "venv"];

#[tauri::command]
pub async fn index_workspace_symbols(root: String) -> Result<Vec<WorkspaceSymbol>, String> {
    tokio::task::spawn_blocking(move || Ok(index_dir(&root)))
        .await
        .map_err(|e| e.to_string())?
}

pub fn index_dir(root: &str) -> Vec<WorkspaceSymbol> {
    let base = Path::new(root);
    if !base.exists() {
        return Vec::new();
    }
    let mut out = Vec::new();
    let mut seen = BTreeSet::new();

    for entry in WalkDir::new(base)
        .max_depth(5)
        .into_iter()
        .filter_entry(|e| {
            !e.file_type().is_dir()
                || e.depth() == 0
                || !IGNORED.iter().any(|d| *d == e.file_name().to_string_lossy())
        })
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
        let rel = path
            .strip_prefix(base)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| entry.file_name().to_string_lossy().to_string());

        if ext == "h" || ext == "hpp" || ext == "hxx" {
            let key = format!("header:{}", rel);
            if seen.insert(key) {
                out.push(WorkspaceSymbol {
                    name: rel.clone(),
                    kind: "header".into(),
                    detail: "local header".into(),
                    file: rel.clone(),
                });
            }
        }

        if !matches!(ext.as_str(), "c" | "h" | "cpp" | "cc" | "cxx" | "hpp" | "cs" | "py" | "java") {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if meta.len() > 512 * 1024 {
            continue;
        }
        let Ok(text) = fs::read_to_string(path) else { continue };

        if ext == "py" {
            for cap in PY_DEF_RE.captures_iter(&text) {
                let name = cap[1].to_string();
                let params = cap[2].trim().to_string();
                if seen.insert(format!("fn:{}", name)) {
                    out.push(WorkspaceSymbol {
                        name,
                        kind: "function".into(),
                        detail: format!("({})", params),
                        file: rel.clone(),
                    });
                }
            }
        } else {
            for cap in FN_CPP_RE.captures_iter(&text) {
                let ret = cap[1].trim();
                let name = cap[2].to_string();
                if matches!(name.as_str(), "if" | "for" | "while" | "switch" | "catch" | "return") {
                    continue;
                }
                let params = cap[3].trim();
                if seen.insert(format!("fn:{}", name)) {
                    out.push(WorkspaceSymbol {
                        name,
                        kind: "function".into(),
                        detail: format!("{} ({})", ret, params),
                        file: rel.clone(),
                    });
                }
            }
            for cap in MACRO_RE.captures_iter(&text) {
                let name = cap[1].to_string();
                if seen.insert(format!("macro:{}", name)) {
                    out.push(WorkspaceSymbol {
                        name,
                        kind: "macro".into(),
                        detail: "#define".into(),
                        file: rel.clone(),
                    });
                }
            }
        }

        for cap in CLASS_RE.captures_iter(&text) {
            let kind = cap[1].to_string();
            let name = cap[2].to_string();
            if seen.insert(format!("class:{}", name)) {
                out.push(WorkspaceSymbol {
                    name,
                    kind: "class".into(),
                    detail: kind,
                    file: rel.clone(),
                });
            }
        }

        if out.len() >= 1200 {
            break;
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indexes_cpp_and_python_symbols_and_headers() {
        let dir = std::env::temp_dir().join(format!("pf_sym_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("helper.hpp"), "struct Point { int x; };\nint addNums(int a, int b);\n").unwrap();
        fs::write(dir.join("utils.py"), "def compute_sum(items):\n    return sum(items)\n").unwrap();

        let syms = index_dir(&dir.to_string_lossy());
        assert!(syms.iter().any(|s| s.kind == "header" && s.name == "helper.hpp"));
        assert!(syms.iter().any(|s| s.kind == "class" && s.name == "Point"));
        assert!(syms.iter().any(|s| s.kind == "function" && s.name == "addNums"));
        assert!(syms.iter().any(|s| s.kind == "function" && s.name == "compute_sum"));
        let _ = fs::remove_dir_all(&dir);
    }
}
