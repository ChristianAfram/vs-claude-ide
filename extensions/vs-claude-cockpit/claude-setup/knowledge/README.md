# knowledge/

Reference knowledge, one topic per file: a domain, a client, a law, a tool, a house style. Not facts about the owner (those go to `MEMORY.md`) and not procedures (those are skills). This README is guidance for Claude: do not copy it into the owner's folder.

The three files that ship with the skeleton are `delegation-log.md`, `subagent-models.md` and `machine-and-setup.md`.

## Format

- Plain Markdown, a clear first heading, for example `# Pricing and terms`.
- Date the entry and name the source: `Sourced 2026-01-31 from <where>`. Mark what is unverified.
- Add a row to the table in `CLAUDE.md`: path, what is in it, when to read it. A file without a row is easy to forget.
- Keep files short; split a long one by topic or move details into a subfolder.
- No passwords, keys or tokens. File names with `secret`, `token` or `credential` are skipped by VS Claude search.

The Knowledge screen lists everything in this folder, including subfolders.
