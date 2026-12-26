use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ToolSpec {
    pub id: String,
    pub language: String,
    pub role: String, // "compiler" | "lsp" | "formatter" | "dap"
    pub display_name: String,
    pub source_url: String,
    pub pinned_version: String,
    pub checksum_required: bool,
    pub install_subdir: String,
    pub launch_command: Vec<String>,
    pub notes: String,
}

/// Unified registry holding every language's compiler, LSP, formatter, and DAP adapter spec.
pub fn tool_registry() -> Vec<ToolSpec> {
    vec![
        // ---- C & C++ (Phase L2) ----
        ToolSpec {
            id: "gcc".into(),
            language: "c".into(),
            role: "compiler".into(),
            display_name: "WinLibs GCC".into(),
            source_url: "https://api.github.com/repos/brechtsanders/winlibs_mingw/releases/latest".into(),
            pinned_version: "latest-ucrt".into(),
            checksum_required: true,
            install_subdir: "toolchains/cpp".into(),
            launch_command: vec!["gcc.exe".into()],
            notes: "Verified via GitHub asset digest or .sha256 sidecar.".into(),
        },
        ToolSpec {
            id: "gpp".into(),
            language: "cpp".into(),
            role: "compiler".into(),
            display_name: "WinLibs G++".into(),
            source_url: "https://api.github.com/repos/brechtsanders/winlibs_mingw/releases/latest".into(),
            pinned_version: "latest-ucrt".into(),
            checksum_required: true,
            install_subdir: "toolchains/cpp".into(),
            launch_command: vec!["g++.exe".into()],
            notes: "Shares WinLibs MinGW-w64 install with GCC.".into(),
        },
        ToolSpec {
            id: "clangd".into(),
            language: "cpp".into(),
            role: "lsp".into(),
            display_name: "clangd".into(),
            source_url: "https://api.github.com/repos/clangd/clangd/releases/latest".into(),
            pinned_version: "23.1.0".into(),
            checksum_required: false,
            install_subdir: "toolchains/clangd".into(),
            launch_command: vec![
                "clangd.exe".into(),
                "--pch-storage=memory".into(),
                "--background-index".into(),
            ],
            notes: "Shared by C and C++; uses --query-driver for GCC headers and keeps lib/clang/ intact.".into(),
        },
        ToolSpec {
            id: "gdb".into(),
            language: "cpp".into(),
            role: "dap".into(),
            display_name: "GDB (DAP)".into(),
            source_url: "https://api.github.com/repos/brechtsanders/winlibs_mingw/releases/latest".into(),
            pinned_version: "14+".into(),
            checksum_required: true,
            install_subdir: "toolchains/cpp".into(),
            launch_command: vec!["gdb.exe".into(), "-i=dap".into()],
            notes: "Requires GDB 14+ built with Python support for DAP.".into(),
        },
        // ---- Python (Phase L3) ----
        ToolSpec {
            id: "python".into(),
            language: "python".into(),
            role: "compiler".into(),
            display_name: "Python 3.12".into(),
            source_url: "https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest".into(),
            pinned_version: "3.12".into(),
            checksum_required: true,
            install_subdir: "toolchains/python".into(),
            launch_command: vec!["python.exe".into(), "-u".into()],
            notes: "Uses install_only.tar.gz verified against SHA256SUMS; prefers project .venv.".into(),
        },
        ToolSpec {
            id: "basedpyright".into(),
            language: "python".into(),
            role: "lsp".into(),
            display_name: "basedpyright".into(),
            source_url: "https://pypi.org/project/basedpyright/".into(),
            pinned_version: "latest".into(),
            checksum_required: false,
            install_subdir: "toolchains/py-tools".into(),
            launch_command: vec!["basedpyright-langserver".into(), "--stdio".into()],
            notes: "Installed into PolyForge's isolated tool venv, pointed at the project interpreter.".into(),
        },
        ToolSpec {
            id: "ruff".into(),
            language: "python".into(),
            role: "formatter".into(),
            display_name: "ruff".into(),
            source_url: "https://pypi.org/project/ruff/".into(),
            pinned_version: "latest".into(),
            checksum_required: false,
            install_subdir: "toolchains/py-tools".into(),
            launch_command: vec!["ruff".into(), "server".into()],
            notes: "Formatting and linting for Python.".into(),
        },
        ToolSpec {
            id: "debugpy".into(),
            language: "python".into(),
            role: "dap".into(),
            display_name: "debugpy".into(),
            source_url: "https://pypi.org/project/debugpy/".into(),
            pinned_version: "latest".into(),
            checksum_required: false,
            install_subdir: "toolchains/py-tools".into(),
            launch_command: vec!["python.exe".into(), "-m".into(), "debugpy.adapter".into()],
            notes: "Installed in PolyForge tool venv.".into(),
        },
        // ---- Java (Phase L4) ----
        ToolSpec {
            id: "temurin-jdk".into(),
            language: "java".into(),
            role: "compiler".into(),
            display_name: "Temurin JDK 25".into(),
            source_url: "https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=x64&image_type=jdk&os=windows".into(),
            pinned_version: "25".into(),
            checksum_required: true,
            install_subdir: "toolchains/java".into(),
            launch_command: vec!["java.exe".into()],
            notes: "Verified via Adoptium SHA-256 checksum.".into(),
        },
        ToolSpec {
            id: "jdtls".into(),
            language: "java".into(),
            role: "lsp".into(),
            display_name: "Eclipse JDT LS".into(),
            source_url: "https://download.eclipse.org/jdtls/snapshots/".into(),
            pinned_version: "latest".into(),
            checksum_required: false,
            install_subdir: "toolchains/jdtls".into(),
            launch_command: vec![
                "java.exe".into(),
                "-jar".into(),
                "plugins/org.eclipse.equinox.launcher.jar".into(),
                "-configuration".into(),
                "config_win".into(),
            ],
            notes: "Requires JDK 21+; uses per-workspace -data directory inside .polyforge/jdtls-data.".into(),
        },
        ToolSpec {
            id: "java-debug".into(),
            language: "java".into(),
            role: "dap".into(),
            display_name: "Microsoft java-debug".into(),
            source_url: "https://github.com/microsoft/java-debug/releases/latest".into(),
            pinned_version: "latest".into(),
            checksum_required: false,
            install_subdir: "toolchains/java-debug".into(),
            launch_command: vec!["com.microsoft.java.debug.plugin.jar".into()],
            notes: "Loaded as a jdtls plugin bundle for DAP debugging.".into(),
        },
        // ---- C# (Phase L5) ----
        ToolSpec {
            id: "dotnet-sdk".into(),
            language: "csharp".into(),
            role: "compiler".into(),
            display_name: ".NET 10 SDK".into(),
            source_url: "https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/10.0/releases.json".into(),
            pinned_version: "10.0".into(),
            checksum_required: true,
            install_subdir: "toolchains/csharp".into(),
            launch_command: vec!["dotnet.exe".into()],
            notes: "Verified via Microsoft SHA-512 checksum.".into(),
        },
        ToolSpec {
            id: "csharp-ls".into(),
            language: "csharp".into(),
            role: "lsp".into(),
            display_name: "csharp-ls".into(),
            source_url: "https://www.nuget.org/packages/csharp-ls/0.27.0".into(),
            pinned_version: "0.27.0".into(),
            checksum_required: false,
            install_subdir: "toolchains/csharp-ls".into(),
            launch_command: vec!["csharp-ls.exe".into()],
            notes: "Pinned to 0.27.0 because newer releases require .NET 11.".into(),
        },
        ToolSpec {
            id: "netcoredbg".into(),
            language: "csharp".into(),
            role: "dap".into(),
            display_name: "netcoredbg".into(),
            source_url: "https://github.com/Samsung/netcoredbg/releases/latest".into(),
            pinned_version: "latest".into(),
            checksum_required: false,
            install_subdir: "toolchains/netcoredbg".into(),
            launch_command: vec!["netcoredbg.exe".into(), "--interpreter=vscode".into()],
            notes: "DAP adapter for .NET 10.".into(),
        },
    ]
}

#[tauri::command]
pub fn list_tool_registry() -> Vec<ToolSpec> {
    tool_registry()
}

/// Build the JDT LS Equinox launch arguments with a separate per-workspace `-data` directory.
#[allow(dead_code)]
pub fn build_jdtls_launch_args(
    launcher_jar: &str,
    config_win_dir: &str,
    workspace_data_dir: &str,
    java_debug_jar: Option<&str>,
) -> Vec<String> {
    let mut args = vec![
        "-Declipse.application=org.eclipse.jdt.ls.core.id1".into(),
        "-Dosgi.bundles.defaultStartLevel=4".into(),
        "-Declipse.product=org.eclipse.jdt.ls.core.product".into(),
        "-Dlog.level=ALL".into(),
        "-Xmx1G".into(),
    ];
    if let Some(dbg) = java_debug_jar.filter(|s| !s.trim().is_empty()) {
        args.push(format!("-Djdt.ls.debug.plugin={}", dbg));
    }
    args.extend([
        "-jar".into(),
        launcher_jar.into(),
        "-configuration".into(),
        config_win_dir.into(),
        "-data".into(),
        workspace_data_dir.into(),
    ]);
    args
}

/// Create a temporary `.csproj` inside `.polyforge/csharp-host/` for standalone `.cs` files
/// so `csharp-ls` can analyze them without polluting the user's folder.
#[allow(dead_code)]
pub fn ensure_temp_csharp_project(workspace_root: &str, cs_file_path: &str) -> Result<String, String> {
    let host_dir = std::path::Path::new(workspace_root)
        .join(".polyforge")
        .join("csharp-host");
    std::fs::create_dir_all(&host_dir).map_err(|e| e.to_string())?;
    let csproj_path = host_dir.join("PolyForgeTemp.csproj");
    let xml = format!(
        "<Project Sdk=\"Microsoft.NET.Sdk\">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n    <TargetFramework>net10.0</TargetFramework>\n    <ImplicitUsings>enable</ImplicitUsings>\n    <Nullable>enable</Nullable>\n    <EnableDefaultCompileItems>false</EnableDefaultCompileItems>\n  </PropertyGroup>\n  <ItemGroup>\n    <Compile Include=\"{}\" />\n  </ItemGroup>\n</Project>\n",
        cs_file_path.replace('&', "&amp;").replace('<', "&lt;").replace('"', "&quot;")
    );
    std::fs::write(&csproj_path, xml).map_err(|e| e.to_string())?;
    Ok(csproj_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_covers_all_five_languages_and_pins_csharp_ls() {
        let reg = tool_registry();
        for lang in ["c", "cpp", "python", "java", "csharp"] {
            assert!(reg.iter().any(|t| t.language == lang && t.role == "compiler"));
            assert!(reg.iter().any(|t| t.language == lang && t.role == "lsp" || (lang == "c" && t.id == "clangd")));
        }
        let csharp_ls = reg.iter().find(|t| t.id == "csharp-ls").expect("csharp-ls missing");
        assert_eq!(csharp_ls.pinned_version, "0.27.0");
    }

    #[test]
    fn jdtls_args_use_separate_data_dir_and_optional_debug_plugin() {
        let args = build_jdtls_launch_args(
            "launcher.jar",
            "config_win",
            ".polyforge/jdtls-data/ws",
            Some("java-debug.jar"),
        );
        assert!(args.contains(&"-data".to_string()));
        assert!(args.contains(&".polyforge/jdtls-data/ws".to_string()));
        assert!(args.iter().any(|a| a.contains("java-debug.jar")));
    }

    #[test]
    fn temp_csharp_project_stays_inside_polyforge_dir() {
        let tmp = std::env::temp_dir().join("polyforge_cs_host_test");
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        let csproj = ensure_temp_csharp_project(
            &tmp.to_string_lossy(),
            r"C:\work\Program.cs",
        )
        .unwrap();
        assert!(csproj.contains(".polyforge"));
        let xml = std::fs::read_to_string(&csproj).unwrap();
        assert!(xml.contains("net10.0"));
        assert!(xml.contains("Program.cs"));
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
