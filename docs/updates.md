# Windows updates

In PinFlow v0.2.1 or later, open **Project menu → Software updates**. Daily checks are enabled by default. PinFlow preserves an explicit opt-out. Stable is the default channel. Beta also includes newer versions tagged like `v0.3.0-beta.1`.

**Update and restart** starts a download and restarts after verification. **Continue working** defers the restart. If you have unsaved changes, an active simulation or a build, you can download first and restart after saving and stopping. After an interruption, retry to resume. **Skip this version** suppresses automatic notices for that tag on the selected channel. **Check now** can still find it.

v0.2.0 uses its existing installer flow to upgrade to v0.2.1. The new restart and recovery behavior applies to updates started from v0.2.1 onwards.

## One-time release signing setup

The app trusts the RSA public modulus in `src-tauri/update-key.hex`. Keep it stable. On the Windows account that created the key, the private key is protected with DPAPI under `%LOCALAPPDATA%\PinFlow-Release`. Keep a secure backup of the signing key. Never commit it or paste it in a chat.

1. Open [New repository secret](https://github.com/Rexxyd3v/pinflow-studio/settings/secrets/actions/new) and enter `PINFLOW_SIGNING_KEY` as its name.
2. From Git Bash at the project root, run `powershell.exe -NoProfile -File scripts/update-key.ps1 -CopySecret`.
3. Paste the clipboard into the secret value. Save it and clear clipboard history. Only trusted release workflows should have access to the secret.

A tag build fails early if the secret is absent. The workflow checks the public key before publishing. This is a signature on the update manifest and its file hashes. Windows Authenticode signing is separate.

## Prepare a release

Run `npm run release:version -- 0.2.2` for a future patch, or pass a beta version such as `0.3.0-beta.1`. This updates npm, Tauri, Cargo and both lockfiles. Run `node scripts/version.mjs` to validate them. Commit the changes and push a new matching tag with the v prefix. Do not reuse a published tag.

The Windows job creates the installer, SHA-256 file, a manifest and a file archive. After install and startup checks, the publish job signs the manifest and uploads all five assets. Keep their filenames unchanged. For local signing after a matching release build, run `powershell.exe -NoProfile -File scripts/update-key.ps1 -SignLocal` with the installer under `releases/v<version>/`.

## Transfer and recovery

The updater verifies the signature and version before downloading. The application binary and changed runtime files are requested as byte ranges of independently compressed files. The installed app falls back to the verified full installer when smaller or if the server ignores ranges. Standalone copies update the executable only.

The helper waits for PinFlow to exit, backs up affected files and waits up to 90 seconds for the new workspace to report startup. On installer failure or failed startup it restores application files and relaunches the prior version. The helper removes successful staging data. If recovery is incomplete, preserve the backup under `%LOCALAPPDATA%\studio.pinflow.desktop\updates`. Recovery covers application files, not external board packages, user documents, or power loss during installation.
