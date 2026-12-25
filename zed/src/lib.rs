//! Starts Silk's language server, `silk lsp`, for Silk files in Zed.
//!
//! The extension runs the `silk` it finds on the worktree's PATH. Users can name another binary, or
//! extra arguments and environment, under `lsp.silk.binary` in their Zed settings.

use std::collections::BTreeMap;
use zed_extension_api::{self as zed, settings::LspSettings, LanguageServerId, Result};

struct SilkExtension;

impl zed::Extension for SilkExtension {
    fn new() -> Self {
        SilkExtension
    }

    fn language_server_command(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &zed::Worktree,
    ) -> Result<zed::Command> {
        let settings = LspSettings::for_worktree(language_server_id.as_ref(), worktree)?;
        server_command(settings, worktree.shell_env(), || worktree.which("silk"))
    }
}

fn server_command(
    settings: LspSettings,
    shell_env: Vec<(String, String)>,
    find_silk: impl FnOnce() -> Option<String>,
) -> Result<zed::Command> {
    let (path, arguments, extra_env) = match settings.binary {
        Some(binary) => (binary.path, binary.arguments, binary.env),
        None => (None, None, None),
    };
    let command = path.or_else(find_silk).ok_or_else(|| {
        "silk was not found on PATH. Install Silk (https://github.com/silk-lang/silk#install), \
             add ~/.silk/bin to PATH, or set lsp.silk.binary.path in your Zed settings."
            .to_string()
    })?;
    let mut env: BTreeMap<_, _> = shell_env.into_iter().collect();
    env.extend(extra_env.into_iter().flatten());

    Ok(zed::Command {
        command,
        args: arguments.unwrap_or_else(|| vec!["lsp".into()]),
        env: env.into_iter().collect(),
    })
}

zed::register_extension!(SilkExtension);

#[cfg(test)]
mod tests {
    use super::*;
    use zed::settings::CommandSettings;

    #[test]
    fn runs_the_compiler_on_path() {
        let env = vec![("SILK_HOME".to_string(), "/home/silk".to_string())];
        let command = server_command(LspSettings::default(), env.clone(), || {
            Some("/bin/silk".into())
        })
        .unwrap();
        assert_eq!(command.command, "/bin/silk");
        assert_eq!(command.args, ["lsp"]);
        assert_eq!(command.env, env);
    }

    #[test]
    fn settings_replace_the_binary_and_extend_the_environment() {
        let settings = LspSettings {
            binary: Some(CommandSettings {
                path: Some("/custom/silk".into()),
                arguments: Some(vec!["lsp".into(), "--log-level".into(), "debug".into()]),
                env: Some([("SILK_STDLIB".into(), "/custom/stdlib".into())].into()),
            }),
            ..Default::default()
        };
        let command = server_command(
            settings,
            vec![
                ("PATH".into(), "/bin".into()),
                ("SILK_STDLIB".into(), "/shell/stdlib".into()),
            ],
            || panic!("a custom binary must work without silk on PATH"),
        )
        .unwrap();
        assert_eq!(command.command, "/custom/silk");
        assert_eq!(command.args, ["lsp", "--log-level", "debug"]);
        assert_eq!(
            command.env,
            [
                ("PATH".into(), "/bin".into()),
                ("SILK_STDLIB".into(), "/custom/stdlib".into()),
            ]
        );
    }

    #[test]
    fn a_missing_compiler_says_how_to_install_it() {
        let error = server_command(LspSettings::default(), vec![], || None).unwrap_err();
        assert!(error.contains("https://github.com/silk-lang/silk#install"));
    }
}
