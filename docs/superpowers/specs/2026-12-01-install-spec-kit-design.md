# Install Spec Kit Design

## Intent

Install the official Spec Kit CLI for the developer and initialize its GitHub Copilot integration in this existing repository, so the project can use Spec Kit's specification-driven workflow.

## Goals

- Make the `specify` CLI available globally through `uv`.
- Add Spec Kit's shared `.specify/` project files and Copilot commands to this repository.
- Preserve the existing application, package manifests, and unrelated working-tree changes.

## Non-goals

- Add a runtime or development dependency to the TypeScript/Bun application.
- Write the project's constitution or specifications for existing features.
- Change application code.

## Approaches

1. **Global CLI and in-place project initialization (chosen):** install `specify-cli` with `uv`, then initialize the current repository for GitHub Copilot. This provides both the tool and project-specific workflow files without coupling the app to Python or adding npm dependencies.
2. **Project files only:** initialize Spec Kit files but do not install the CLI globally. This avoids machine-level setup but leaves the requested tool unavailable until installed separately.

## Constraints and implementation calls

- This repository is a TypeScript/Bun OpenCode plugin and has no existing Spec Kit configuration.
- Follow the official existing-project flow: `specify init --here --force --integration copilot`. Because `--force` can replace conflicting managed files, inspect the target paths first and stop for guidance if any contain existing work that would be overwritten.
- Preserve the pre-existing modification in `src/gui/start-session.ts`.
- Review the resulting diff and verify the CLI and generated Copilot commands are available.

## References

- [Spec Kit installation instructions](https://github.com/github/spec-kit)
- [Adopting Spec Kit in an existing project](https://github.github.io/spec-kit/how-to/existing-projects.html)
