mod ai;
mod dap;
mod diagnostics;
mod fs_ops;
mod git;
mod lsp;
mod pty;
mod symbols;
mod toolchains;

use ai::AiState;
use dap::DapManager;
use lsp::bridge::LspManager;
use pty::PtyManager;
use toolchains::runner::RunnerState;
use toolchains::vault::VaultState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(AiState::default())
        .manage(DapManager::default())
        .manage(LspManager::default())
        .manage(PtyManager::default())
        .manage(RunnerState::default())
        .manage(VaultState::default())
        .invoke_handler(tauri::generate_handler![
            // AI Hints & Multi-Provider /models discovery
            ai::list_ai_providers,
            ai::save_ai_api_key,
            ai::has_ai_api_key,
            ai::fetch_ai_models,
            ai::generate_terminal_hint,
            ai::clear_ai_hint_cache,
            // File system & workspace
            fs_ops::list_dir_tree,
            fs_ops::list_workspace_files,
            fs_ops::read_file_content,
            fs_ops::write_file_content,
            fs_ops::create_entry,
            fs_ops::rename_entry,
            fs_ops::move_entry,
            fs_ops::delete_entry,
            fs_ops::reveal_in_explorer,
            fs_ops::search_workspace,
            fs_ops::load_app_state,
            fs_ops::save_app_settings,
            fs_ops::record_recent_workspace,
            fs_ops::remove_recent_workspace,
            fs_ops::create_new_project,
            fs_ops::create_scratch_file,
            fs_ops::save_base64_file,
            // Offline Workspace Symbols, LSP Bridge & DAP Bridge
            symbols::index_workspace_symbols,
            lsp::detect_local_lsp,
            lsp::install_clangd,
            lsp::get_clangd_launch_args,
            lsp::ensure_compile_commands,
            lsp::bridge::lsp_start,
            lsp::bridge::lsp_send,
            lsp::bridge::lsp_stop,
            lsp::bridge::lsp_stop_all,
            dap::dap_detect_adapter,
            dap::dap_start,
            dap::dap_send,
            dap::dap_stop,
            // ConPTY terminal
            pty::list_available_shells,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            // Git
            git::git_status,
            git::git_stage,
            git::git_unstage,
            git::git_commit,
            git::git_init,
            git::git_clone,
            git::git_diff_content,
            // Diagnostics & Plain-English translator
            diagnostics::translate_diagnostics,
            diagnostics::explain_error_ai,
            // Toolchains, Registry, Auto-Graph, Execution X-Ray, Batch Tests, Vault
            toolchains::detect::detect_toolchains,
            toolchains::registry::list_tool_registry,
            toolchains::autograph::get_autograph_plan,
            toolchains::autograph::eject_project,
            toolchains::runner::run_code,
            toolchains::runner::send_run_stdin,
            toolchains::runner::close_run_stdin,
            toolchains::runner::build_code,
            toolchains::runner::stop_execution,
            toolchains::runner::load_test_cases,
            toolchains::runner::save_test_cases,
            toolchains::runner::run_batch_tests,
            toolchains::runner::run_both_compare,
            toolchains::vault::get_vault_manifest,
            toolchains::vault::install_vault_toolchain,
            toolchains::vault::cancel_vault_install,
        ])
        .build(tauri::generate_context!())
        .expect("error while running PolyForge")
        .run(|app_handle, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                use tauri::Manager;
                if let Some(lsp_mgr) = app_handle.try_state::<LspManager>() {
                    lsp_mgr.stop_all();
                }
                if let Some(dap_mgr) = app_handle.try_state::<DapManager>() {
                    dap_mgr.stop();
                }
            }
        });
}
