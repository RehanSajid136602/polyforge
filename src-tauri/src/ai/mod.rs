use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProviderPreset {
    pub id: String,
    pub label: String,
    pub base_url: String,
    pub default_model: String,
    pub requires_key: bool,
    pub env_var: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelInfo {
    pub id: String,
    pub label: String,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelsFetchResult {
    pub models: Vec<AiModelInfo>,
    pub total_returned: usize,
    pub filtered_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalHintResponse {
    pub hint: String,
    pub provider: String,
    pub model: String,
    pub cached: bool,
}

#[derive(Default)]
pub struct AiState {
    hint_cache: Arc<Mutex<HashMap<String, String>>>,
}

const NON_TEXT_DENYLIST: &[&str] = &[
    "whisper",
    "tts",
    "audio",
    "speech",
    "video",
    "veo",
    "sora",
    "dall-e",
    "imagen",
    "flux",
    "sdxl",
    "stable-diffusion",
    "embed",
    "rerank",
    "moderation",
    "guard",
    "vision-only",
    "bge-",
    "e5-",
    "clip",
    "cosmos",
    "paligemma",
    "neva",
    "vila",
    "fuyu",
    "deplot",
    "kosmos",
    "ocr",
    "parse",
    "retriever",
    "reward",
    "gliner",
    "detect",
    "segment",
    "dino",
    "sam-",
    "fourcastnet",
    "alphafold",
    "diffdock",
    "esmfold",
    "molmim",
    "proteina",
    "genmol",
    "weather",
    "corrdiff",
    "storm",
    "riva",
    "parakeet",
    "canary",
    "maxine",
    "audio2face",
    "trellis",
    "edify",
    "sv3d",
];

pub fn builtin_presets() -> Vec<AiProviderPreset> {
    vec![
        AiProviderPreset {
            id: "openrouter".into(),
            label: "OpenRouter".into(),
            base_url: "https://openrouter.ai/api/v1".into(),
            default_model: "google/gemini-2.5-flash".into(),
            requires_key: true,
            env_var: Some("OPENROUTER_API_KEY".into()),
        },
        AiProviderPreset {
            id: "openai".into(),
            label: "OpenAI".into(),
            base_url: "https://api.openai.com/v1".into(),
            default_model: "gpt-4o-mini".into(),
            requires_key: true,
            env_var: Some("OPENAI_API_KEY".into()),
        },
        AiProviderPreset {
            id: "anthropic".into(),
            label: "Anthropic Claude".into(),
            base_url: "https://api.anthropic.com/v1".into(),
            default_model: "claude-3-5-haiku-latest".into(),
            requires_key: true,
            env_var: Some("ANTHROPIC_API_KEY".into()),
        },
        AiProviderPreset {
            id: "gemini".into(),
            label: "Google Gemini".into(),
            base_url: "https://generativelanguage.googleapis.com/v1beta/openai".into(),
            default_model: "gemini-2.5-flash".into(),
            requires_key: true,
            env_var: Some("GEMINI_API_KEY".into()),
        },
        AiProviderPreset {
            id: "nvidia".into(),
            label: "NVIDIA NIM".into(),
            base_url: "https://integrate.api.nvidia.com/v1".into(),
            default_model: "nvidia/nemotron-mini-4b-instruct".into(),
            requires_key: true,
            env_var: Some("NVIDIA_API_KEY".into()),
        },
        AiProviderPreset {
            id: "groq".into(),
            label: "Groq".into(),
            base_url: "https://api.groq.com/openai/v1".into(),
            default_model: "llama-3.1-8b-instant".into(),
            requires_key: true,
            env_var: Some("GROQ_API_KEY".into()),
        },
        AiProviderPreset {
            id: "ollama".into(),
            label: "Ollama (Local)".into(),
            base_url: "http://localhost:11434/v1".into(),
            default_model: "llama3.2".into(),
            requires_key: false,
            env_var: None,
        },
        AiProviderPreset {
            id: "custom".into(),
            label: "Custom OpenAI-Compatible".into(),
            base_url: "http://localhost:8000/v1".into(),
            default_model: "".into(),
            requires_key: false,
            env_var: None,
        },
    ]
}

fn keyring_entry(provider_id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("PolyForge-AI", provider_id).map_err(|e| e.to_string())
}

fn resolve_api_key(provider_id: &str, supplied_key: Option<&str>) -> String {
    if let Some(k) = supplied_key {
        let trimmed = k.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    if let Ok(entry) = keyring_entry(provider_id) {
        if let Ok(pw) = entry.get_password() {
            if !pw.trim().is_empty() {
                return pw.trim().to_string();
            }
        }
    }
    // Safe fallback to environment variables
    let env_names: &[&str] = match provider_id {
        "nvidia" => &["NVIDIA_API_KEY", "NVAPI_KEY", "NIM_API_KEY"],
        "openai" => &["OPENAI_API_KEY"],
        "openrouter" => &["OPENROUTER_API_KEY"],
        "anthropic" => &["ANTHROPIC_API_KEY"],
        "gemini" => &["GEMINI_API_KEY", "GOOGLE_API_KEY"],
        "groq" => &["GROQ_API_KEY"],
        _ => &[],
    };
    for name in env_names {
        if let Ok(v) = std::env::var(name) {
            if !v.trim().is_empty() {
                return v.trim().to_string();
            }
        }
    }
    String::new()
}

pub fn is_text_model(id: &str, item: &serde_json::Value) -> bool {
    let lower = id.to_lowercase();
    for bad in NON_TEXT_DENYLIST {
        if lower.contains(bad) {
            return false;
        }
    }
    // Inspect OpenRouter / provider modality metadata when present
    if let Some(mod_str) = item
        .get("architecture")
        .and_then(|a| a.get("modality"))
        .and_then(|m| m.as_str())
    {
        let ml = mod_str.to_lowercase();
        if !ml.contains("text") || ml.contains("->image") || ml.contains("->audio") || ml.contains("->video") {
            return false;
        }
    }
    if let Some(out_mods) = item
        .get("architecture")
        .and_then(|a| a.get("output_modalities"))
        .and_then(|m| m.as_array())
    {
        let has_text = out_mods.iter().any(|v| v.as_str() == Some("text"));
        if !has_text {
            return false;
        }
    }
    true
}

pub fn recommendation_score(id: &str) -> u32 {
    let l = id.to_lowercase();
    let mut score: i32 = 0;
    if l.contains("nemotron-mini-4b-instruct") { score += 100; }
    if l.contains("mini") || l.contains("flash") || l.contains("instant") { score += 45; }
    if l.contains("haiku") || l.contains("nano") { score += 35; }
    if l.contains("4b") || l.contains("8b") || l.contains("7b") || l.contains("3b") { score += 25; }
    if l.contains("instruct") || l.contains("chat") { score += 20; }
    if l.contains("nemotron") || l.contains("gpt-4o-mini") || l.contains("gemini-2.5-flash") || l.contains("llama-3.1-8b") { score += 20; }
    // Penalize slow reasoning/omni models so fast instruct models rank first
    if l.contains("reasoning") || l.contains("omni") || l.contains("think") { score -= 35; }
    score.max(0) as u32
}

pub fn filter_and_rank_models(raw_items: &[serde_json::Value]) -> ModelsFetchResult {
    let total_returned = raw_items.len();
    let mut list: Vec<(u32, AiModelInfo)> = Vec::new();
    let mut seen = std::collections::BTreeSet::new();

    for item in raw_items {
        let Some(id) = item.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        if !seen.insert(id.to_string()) {
            continue;
        }
        if !is_text_model(id, item) {
            continue;
        }
        let score = recommendation_score(id);
        let label = item
            .get("name")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(id)
            .to_string();
        list.push((
            score,
            AiModelInfo {
                id: id.to_string(),
                label,
                recommended: false,
            },
        ));
    }

    list.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.id.cmp(&b.1.id)));
    for (idx, (score, info)) in list.iter_mut().enumerate() {
        if *score >= 40 && idx < 6 {
            info.recommended = true;
        }
    }
    let models: Vec<AiModelInfo> = list.into_iter().map(|(_, m)| m).collect();
    let filtered_count = models.len();
    ModelsFetchResult {
        models,
        total_returned,
        filtered_count,
    }
}

fn validate_base_url(base_url: &str) -> Result<String, String> {
    let clean = base_url.trim().trim_end_matches('/');
    if !clean.starts_with("https://") && !clean.starts_with("http://") {
        return Err("Invalid base URL: must start with http:// or https://".to_string());
    }
    Ok(clean.to_string())
}

pub async fn fetch_models_impl(
    provider_id: &str,
    base_url: &str,
    supplied_key: Option<&str>,
) -> Result<ModelsFetchResult, String> {
    let clean_base = validate_base_url(base_url)?;
    let url = format!("{}/models", clean_base);
    let key = resolve_api_key(provider_id, supplied_key);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let mut req = client.get(&url);
    if provider_id == "anthropic" {
        if !key.is_empty() {
            req = req.header("x-api-key", &key);
        }
        req = req.header("anthropic-version", "2023-06-01");
    } else if !key.is_empty() {
        req = req.bearer_auth(&key);
    }

    let resp = req.send().await.map_err(|e| format!("Network error: {}", e))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("HTTP {}: {}", status.as_u16(), body.chars().take(160).collect::<String>()));
    }

    let json: serde_json::Value = resp.json().await.map_err(|e| format!("Invalid JSON: {}", e))?;
    let items = json
        .get("data")
        .or_else(|| json.get("models"))
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    Ok(filter_and_rank_models(&items))
}

fn normalize_error_sig(err: &str, source_code: Option<&str>) -> String {
    use sha2::{Digest, Sha256};
    static DIGIT_RE: once_cell::sync::Lazy<Regex> =
        once_cell::sync::Lazy::new(|| Regex::new(r"\d+").unwrap());
    let trimmed: String = err.lines().take(20).collect::<Vec<_>>().join("\n");
    let err_sig = DIGIT_RE.replace_all(&trimmed.to_lowercase(), "#").to_string();
    let src_hash = source_code
        .map(|s| {
            let mut h = Sha256::new();
            h.update(s.as_bytes());
            hex::encode(&h.finalize()[..8])
        })
        .unwrap_or_default();
    format!("{}::{}", err_sig, src_hash)
}

pub fn sanitize_hint_only(raw: &str) -> String {
    // Strip any accidental markdown code fences
    let fence_re = Regex::new(r"(?s)```.*?```").unwrap();
    let mut text = fence_re.replace_all(raw, "").to_string();
    // Collapse whitespace
    text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    // Keep at most 2 sentences and ~38 words
    let sent_re = Regex::new(r"[^.!?]+[.!?]*").unwrap();
    let sentences: Vec<&str> = sent_re
        .find_iter(&text)
        .map(|m| m.as_str().trim())
        .filter(|s| !s.is_empty())
        .take(2)
        .collect();
    let joined = if sentences.is_empty() { text } else { sentences.join(" ") };
    let words: Vec<&str> = joined.split_whitespace().collect();
    if words.len() > 38 {
        format!("{}…", words[..38].join(" "))
    } else {
        joined
    }
}

fn extract_source_snippet(source_code: Option<&str>, error_text: &str) -> String {
    let Some(src) = source_code.filter(|s| !s.trim().is_empty()) else {
        return String::new();
    };
    let line_re = Regex::new(r"(?::|line\s+|\()(\d+)(?:[:,)\s]|$)").unwrap();
    let target_line = line_re
        .captures(error_text)
        .and_then(|c| c.get(1))
        .and_then(|m| m.as_str().parse::<usize>().ok())
        .unwrap_or(1);

    let lines: Vec<&str> = src.lines().collect();
    let start = target_line.saturating_sub(7);
    let end = (target_line + 6).min(lines.len());
    lines[start..end]
        .iter()
        .enumerate()
        .map(|(i, l)| format!("{}: {}", start + i + 1, l))
        .collect::<Vec<_>>()
        .join("\n")
}

pub async fn generate_hint_impl(
    provider_id: &str,
    base_url: &str,
    model: &str,
    supplied_key: Option<&str>,
    language: &str,
    error_output: &str,
    source_code: Option<&str>,
) -> Result<String, String> {
    let key = resolve_api_key(provider_id, supplied_key);
    let clean_base = validate_base_url(base_url)?;

    let err_lines: Vec<&str> = error_output.lines().collect();
    let trimmed_err = if err_lines.len() > 40 {
        err_lines[err_lines.len() - 40..].join("\n")
    } else {
        error_output.to_string()
    };
    let snippet = extract_source_snippet(source_code, &trimmed_err);

    let system_prompt = "You are a strict coding hint tutor. Respond with ONLY 1 to 2 short sentences (max 35 words) explaining why the error happened and where to look. NEVER include code blocks, fenced snippets, rewritten code, or step-by-step fix instructions.";
    let user_prompt = if snippet.is_empty() {
        format!("Language: {}\nError output:\n{}\nGive only a brief non-spoiler hint.", language, trimmed_err)
    } else {
        format!("Language: {}\nError output:\n{}\nRelevant lines:\n{}\nGive only a brief non-spoiler hint.", language, trimmed_err, snippet)
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    if provider_id == "anthropic" {
        let url = format!("{}/messages", clean_base);
        let body = serde_json::json!({
            "model": model,
            "max_tokens": 90,
            "system": system_prompt,
            "messages": [{ "role": "user", "content": user_prompt }]
        });
        let resp = client
            .post(&url)
            .header("x-api-key", &key)
            .header("anthropic-version", "2023-06-01")
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {}: {}", resp.status().as_u16(), resp.text().await.unwrap_or_default().chars().take(140).collect::<String>()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let raw = val["content"][0]["text"].as_str().unwrap_or("Check the highlighted line for a syntax or type mismatch.");
        return Ok(sanitize_hint_only(raw));
    }

    let url = format!("{}/chat/completions", clean_base);
    let body = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": user_prompt }
        ],
        "max_tokens": 250,
        "temperature": 0.2
    });
    let mut req = client.post(&url).json(&body);
    if !key.is_empty() {
        req = req.bearer_auth(&key);
    }
    let resp = req.send().await.map_err(|e| format!("Network error: {}", e))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("HTTP {}: {}", status.as_u16(), text.chars().take(160).collect::<String>()));
    }
    let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let raw = val["choices"][0]["message"]["content"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| val["choices"][0]["message"]["reasoning_content"].as_str())
        .unwrap_or("Check the reported line for a missing token or undefined symbol.");
    Ok(sanitize_hint_only(raw))
}

#[tauri::command]
pub fn list_ai_providers() -> Vec<AiProviderPreset> {
    builtin_presets()
}

#[tauri::command]
pub fn save_ai_api_key(provider_id: String, api_key: String) -> Result<(), String> {
    let entry = keyring_entry(&provider_id)?;
    if api_key.trim().is_empty() {
        let _ = entry.delete_password();
        Ok(())
    } else {
        entry.set_password(api_key.trim()).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn has_ai_api_key(provider_id: String) -> bool {
    !resolve_api_key(&provider_id, None).is_empty()
}

#[tauri::command]
pub async fn fetch_ai_models(
    provider_id: String,
    base_url: String,
    api_key: Option<String>,
) -> Result<ModelsFetchResult, String> {
    fetch_models_impl(&provider_id, &base_url, api_key.as_deref()).await
}

#[tauri::command]
pub async fn generate_terminal_hint(
    state: State<'_, AiState>,
    provider_id: String,
    base_url: String,
    model: String,
    api_key: Option<String>,
    language: String,
    error_output: String,
    source_code: Option<String>,
) -> Result<TerminalHintResponse, String> {
    let cache_key = format!(
        "{}::{}::{}::{}",
        provider_id,
        model,
        language,
        normalize_error_sig(&error_output, source_code.as_deref())
    );
    if let Ok(cache) = state.hint_cache.lock() {
        if let Some(hit) = cache.get(&cache_key) {
            return Ok(TerminalHintResponse {
                hint: hit.clone(),
                provider: provider_id,
                model,
                cached: true,
            });
        }
    }

    let hint = generate_hint_impl(
        &provider_id,
        &base_url,
        &model,
        api_key.as_deref(),
        &language,
        &error_output,
        source_code.as_deref(),
    )
    .await?;

    if let Ok(mut cache) = state.hint_cache.lock() {
        cache.insert(cache_key, hint.clone());
    }

    Ok(TerminalHintResponse {
        hint,
        provider: provider_id,
        model,
        cached: false,
    })
}

#[tauri::command]
pub fn clear_ai_hint_cache(state: State<'_, AiState>) {
    if let Ok(mut cache) = state.hint_cache.lock() {
        cache.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_out_non_text_models() {
        let items = vec![
            serde_json::json!({"id": "nvidia/nemotron-mini-4b-instruct"}),
            serde_json::json!({"id": "openai/whisper-large-v3"}),
            serde_json::json!({"id": "black-forest-labs/flux.1-dev"}),
            serde_json::json!({"id": "nvidia/nv-embedqa-e5-v5"}),
            serde_json::json!({"id": "nvidia/llama-3.1-nemoguard-8b"}),
            serde_json::json!({"id": "meta/llama-3.1-8b-instruct"}),
        ];
        let res = filter_and_rank_models(&items);
        assert_eq!(res.total_returned, 6);
        assert_eq!(res.filtered_count, 2);
        assert_eq!(res.models[0].id, "nvidia/nemotron-mini-4b-instruct");
        assert!(res.models[0].recommended);
    }

    #[test]
    fn strips_code_fences_from_hint() {
        let raw = "You forgot a semicolon at the end of line 4. ```cpp\nint x = 1;\n``` Check right before the return statement.";
        let clean = sanitize_hint_only(raw);
        assert!(!clean.contains("```"));
        assert!(clean.contains("semicolon"));
    }

    #[test]
    fn rejects_malformed_base_url() {
        assert!(validate_base_url("not-a-url").is_err());
        assert!(validate_base_url("ftp://example.com").is_err());
        assert!(validate_base_url("https://integrate.api.nvidia.com/v1").is_ok());
    }

    #[test]
    fn cache_signature_hashes_same_length_source_edits() {
        let err = "main.cpp:4:5: error: expected ';'";
        let sig_a = normalize_error_sig(err, Some("int a = 1;"));
        let sig_b = normalize_error_sig(err, Some("int b = 2;"));
        assert_ne!(sig_a, sig_b);
        assert_eq!(sig_a, normalize_error_sig(err, Some("int a = 1;")));
    }

    #[tokio::test]
    async fn generate_hint_rejects_malformed_base_url() {
        let res = generate_hint_impl(
            "custom",
            "not-a-url",
            "gpt-4o-mini",
            Some("test-key"),
            "cpp",
            "error: expected ';'",
            None,
        )
        .await;
        assert!(res.is_err());
        assert!(res.unwrap_err().contains("Invalid base URL"));
    }

    #[tokio::test]
    #[ignore]
    async fn live_nvidia_nim_integration_test() {
        let res = fetch_models_impl("nvidia", "https://integrate.api.nvidia.com/v1", None)
            .await
            .expect("NVIDIA /models call failed");
        println!(
            "NVIDIA_MODELS total={} filtered={}",
            res.total_returned, res.filtered_count
        );
        assert!(res.filtered_count > 0);
        // Ensure zero non-text models slipped through
        for m in &res.models {
            let l = m.id.to_lowercase();
            assert!(!l.contains("whisper") && !l.contains("embed") && !l.contains("rerank") && !l.contains("flux"));
        }
        let chosen = res
            .models
            .iter()
            .find(|m| m.id.contains("nemotron-mini-4b-instruct"))
            .or_else(|| res.models.iter().find(|m| m.recommended))
            .unwrap_or(&res.models[0]);
        println!("NVIDIA_SELECTED_MODEL={}", chosen.id);

        let cpp_err = "main.cpp:4:5: error: expected ';' before 'return'";
        let cpp_src = "#include <iostream>\nint main() {\n    std::cout << \"hi\"\n    return 0;\n}";
        let cpp_hint = generate_hint_impl(
            "nvidia",
            "https://integrate.api.nvidia.com/v1",
            &chosen.id,
            None,
            "cpp",
            cpp_err,
            Some(cpp_src),
        )
        .await
        .expect("C++ hint failed");
        println!("CPP_HINT={}", cpp_hint);
        assert!(!cpp_hint.contains("```"));

        let py_err = "Traceback (most recent call last):\n  File \"main.py\", line 2, in <module>\nNameError: name 'totl' is not defined";
        let py_src = "total = 10\nprint(totl)\n";
        let py_hint = generate_hint_impl(
            "nvidia",
            "https://integrate.api.nvidia.com/v1",
            &chosen.id,
            None,
            "python",
            py_err,
            Some(py_src),
        )
        .await
        .expect("Python hint failed");
        println!("PY_HINT={}", py_hint);
        assert!(!py_hint.contains("```"));
    }
}
