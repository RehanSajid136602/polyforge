use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};

static INCLUDE_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r#"^\s*#\s*include\s*"([^"]+)""#).unwrap()
});
static PRINT_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"^\s*#\s*include\s*<print>").unwrap()
});

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoGraphPlan {
    pub language: String,
    pub entry_file: String,
    pub sources: Vec<String>,
    pub include_dirs: Vec<String>,
    pub extra_flags: Vec<String>,
    pub uses_std_print: bool,
    pub eject_target: Option<String>, // "CMakeLists.txt" | ".csproj" | "pom.xml"
}

pub fn discover_cpp_graph_with_std(entry_file: &str, standard: Option<&str>) -> AutoGraphPlan {
    let entry = PathBuf::from(entry_file);
    let ext = entry.extension().and_then(|s| s.to_str()).unwrap_or("cpp").to_lowercase();
    let is_c = ext == "c";
    let mut visited = BTreeSet::new();
    let mut sources = BTreeSet::new();
    let mut include_dirs = BTreeSet::new();
    let mut queue = VecDeque::new();
    let mut uses_std_print = false;

    if let Some(parent) = entry.parent() {
        include_dirs.insert(parent.to_string_lossy().to_string());
    }
    queue.push_back(entry.clone());
    sources.insert(entry.to_string_lossy().to_string());

    while let Some(current) = queue.pop_front() {
        let key = current.to_string_lossy().to_string();
        if !visited.insert(key) {
            continue;
        }
        let Ok(content) = fs::read_to_string(&current) else {
            continue;
        };
        if !is_c && PRINT_RE.is_match(&content) {
            uses_std_print = true;
        }
        let Some(base_dir) = current.parent() else {
            continue;
        };
        for line in content.lines() {
            if let Some(cap) = INCLUDE_RE.captures(line) {
                let inc = &cap[1];
                let header_path = base_dir.join(inc);
                if header_path.exists() {
                    if let Some(hp) = header_path.parent() {
                        include_dirs.insert(hp.to_string_lossy().to_string());
                    }
                    queue.push_back(header_path.clone());
                    // Auto-pair sibling .cpp / .c / .cc / .cxx implementation file
                    let stem = header_path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
                    if let Some(hp) = header_path.parent() {
                        for impl_ext in if is_c { vec!["c"] } else { vec!["cpp", "cc", "cxx", "c"] } {
                            let sibling = hp.join(format!("{}.{}", stem, impl_ext));
                            if sibling.exists() && sibling != entry {
                                let sp = sibling.to_string_lossy().to_string();
                                if sources.insert(sp) {
                                    queue.push_back(sibling);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let default_std = if is_c { "c17" } else { "c++23" };
    let std_flag = match standard.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(s) if s.starts_with("-std=") => s.to_string(),
        Some(s) => format!("-std={}", s),
        None => format!("-std={}", default_std),
    };
    let mut extra_flags = vec![std_flag, "-O2".to_string(), "-Wall".to_string()];
    if uses_std_print {
        extra_flags.push("-lstdc++exp".to_string());
    }

    AutoGraphPlan {
        language: if is_c { "c".into() } else { "cpp".into() },
        entry_file: entry_file.to_string(),
        sources: sources.into_iter().collect(),
        include_dirs: include_dirs.into_iter().collect(),
        extra_flags,
        uses_std_print,
        eject_target: Some("CMakeLists.txt".into()),
    }
}

pub fn discover_cpp_graph(entry_file: &str) -> AutoGraphPlan {
    discover_cpp_graph_with_std(entry_file, None)
}

pub fn build_plan_for_file(file_path: &str, language: &str) -> AutoGraphPlan {
    build_plan_for_file_with_std(file_path, language, None)
}

pub fn build_plan_for_file_with_std(
    file_path: &str,
    language: &str,
    standard: Option<&str>,
) -> AutoGraphPlan {
    match language {
        "c" | "cpp" => discover_cpp_graph_with_std(file_path, standard),
        "csharp" => AutoGraphPlan {
            language: "csharp".into(),
            entry_file: file_path.into(),
            sources: vec![file_path.into()],
            include_dirs: vec![],
            extra_flags: vec!["--nologo".into()],
            uses_std_print: false,
            eject_target: Some(".csproj".into()),
        },
        "java" => AutoGraphPlan {
            language: "java".into(),
            entry_file: file_path.into(),
            sources: vec![file_path.into()],
            include_dirs: vec![],
            extra_flags: vec![],
            uses_std_print: false,
            eject_target: Some("pom.xml".into()),
        },
        _ => AutoGraphPlan {
            language: "python".into(),
            entry_file: file_path.into(),
            sources: vec![file_path.into()],
            include_dirs: vec![],
            extra_flags: vec!["-u".into()],
            uses_std_print: false,
            eject_target: None,
        },
    }
}

#[tauri::command]
pub async fn get_autograph_plan(file_path: String, language: String) -> Result<AutoGraphPlan, String> {
    tokio::task::spawn_blocking(move || Ok(build_plan_for_file(&file_path, &language)))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn eject_project(
    file_path: String,
    language: String,
    workspace_root: String,
    overwrite: Option<bool>,
) -> Result<String, String> {
    let allow_overwrite = overwrite.unwrap_or(false);
    tokio::task::spawn_blocking(move || {
        let root = PathBuf::from(&workspace_root);
        let project_name = root
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("PolyForgeApp")
            .replace(' ', "_");

        match language.as_str() {
            "c" | "cpp" => {
                let out = root.join("CMakeLists.txt");
                if out.exists() && !allow_overwrite {
                    return Err("EXISTS:CMakeLists.txt".to_string());
                }
                let plan = discover_cpp_graph(&file_path);
                let rel_sources: Vec<String> = plan
                    .sources
                    .iter()
                    .map(|s| {
                        let rel = Path::new(s)
                            .strip_prefix(&root)
                            .map(|p| p.to_string_lossy().replace('\\', "/"))
                            .unwrap_or_else(|_| s.replace('\\', "/"));
                        format!("\"{}\"", rel)
                    })
                    .collect();
                let std_line = if language == "c" {
                    "set(CMAKE_C_STANDARD 17)\nset(CMAKE_C_STANDARD_REQUIRED ON)"
                } else {
                    "set(CMAKE_CXX_STANDARD 23)\nset(CMAKE_CXX_STANDARD_REQUIRED ON)"
                };
                let link_line = if plan.uses_std_print {
                    format!("\ntarget_link_libraries({} PRIVATE stdc++exp)\n", project_name)
                } else {
                    String::new()
                };
                let cmake = format!(
                    "cmake_minimum_required(VERSION 3.20)\nproject({} LANGUAGES {})\n\n{}\n\nadd_executable({}\n  {}\n)\n{}",
                    project_name,
                    if language == "c" { "C" } else { "CXX" },
                    std_line,
                    project_name,
                    rel_sources.join("\n  "),
                    link_line
                );
                fs::write(&out, cmake).map_err(|e| e.to_string())?;
                Ok(out.to_string_lossy().to_string())
            }
            "csharp" => {
                let out_path = root.join(format!("{}.csproj", project_name));
                if out_path.exists() && !allow_overwrite {
                    return Err(format!("EXISTS:{}.csproj", project_name));
                }
                // Attempt .NET 10 file-based project conversion first, fallback to clean .csproj
                let mut cmd = std::process::Command::new("dotnet");
                cmd.args(["project", "convert", &file_path]).current_dir(&root);
                #[cfg(target_os = "windows")]
                {
                    use std::os::windows::process::CommandExt;
                    cmd.creation_flags(0x08000000);
                }
                if let Ok(out) = cmd.output() {
                    if out.status.success() {
                        return Ok(format!("Converted {} via dotnet project convert", file_path));
                    }
                }
                let csproj = format!(
                    "<Project Sdk=\"Microsoft.NET.Sdk\">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n    <TargetFramework>net10.0</TargetFramework>\n    <ImplicitUsings>enable</ImplicitUsings>\n    <Nullable>enable</Nullable>\n  </PropertyGroup>\n</Project>\n"
                );
                fs::write(&out_path, csproj).map_err(|e| e.to_string())?;
                Ok(out_path.to_string_lossy().to_string())
            }
            "java" => {
                let out_path = root.join("pom.xml");
                if out_path.exists() && !allow_overwrite {
                    return Err("EXISTS:pom.xml".to_string());
                }
                // Match flat or src/ Java source layout explicitly
                let src_dir = if root.join("src").join("main").join("java").is_dir() {
                    "src/main/java"
                } else if root.join("src").is_dir() {
                    "src"
                } else {
                    "."
                };
                let pom = format!(
                    "<project xmlns=\"http://maven.apache.org/POM/4.0.0\">\n  <modelVersion>4.0.0</modelVersion>\n  <groupId>dev.polyforge</groupId>\n  <artifactId>{}</artifactId>\n  <version>1.0.0</version>\n  <properties>\n    <maven.compiler.release>25</maven.compiler.release>\n    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>\n  </properties>\n  <build>\n    <sourceDirectory>{}</sourceDirectory>\n  </build>\n</project>\n",
                    project_name.to_lowercase(),
                    src_dir
                );
                fs::write(&out_path, pom).map_err(|e| e.to_string())?;
                Ok(out_path.to_string_lossy().to_string())
            }
            _ => Err("Eject is supported for C, C++, C#, and Java projects.".to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_std_print_flag() {
        let dir = std::env::temp_dir().join(format!("polyforge_ag_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let h = dir.join("math.hpp");
        let cpp = dir.join("math.cpp");
        let main = dir.join("main.cpp");
        fs::write(&h, "int add(int a, int b);").unwrap();
        fs::write(&cpp, "int add(int a, int b) { return a + b; }").unwrap();
        fs::write(&main, "#include <print>\n#include \"math.hpp\"\nint main() { return add(1,2); }").unwrap();
        let plan = discover_cpp_graph(&main.to_string_lossy());
        assert!(plan.uses_std_print);
        assert!(plan.extra_flags.contains(&"-lstdc++exp".to_string()));
        assert_eq!(plan.sources.len(), 2);
        let _ = fs::remove_dir_all(&dir);
    }
}
