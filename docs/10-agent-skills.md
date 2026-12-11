# 10. Agent Skills

Agent Skills are instruction packages that teach AI agents how to work with HTTP Explorer. Two are included:

| Skill | Path | Teaches |
|---|---|---|
| `http-file-authoring` | `skills/http-file-authoring/` | `.http` syntax, Faker usage and the MCP authoring workflow. Includes `references/syntax.md` and a generated Faker catalog |
| `api-testing` | `skills/api-testing/` | The preview → send → inspect → assert loop and request chaining |

## Availability

- **VS Code:** both skills are contributed through `chatSkills` and load automatically.
- **Other agents or your team:** run *HTTP Explorer: Add HTTP Skills to Workspace* and choose `.github/skills`, `.claude/skills` or `.agents/skills`. Commit the folder to share it.

## Keeping the Faker catalog current

```bash
npm run build:catalog
```

This regenerates `references/faker-catalog.md` from the installed Faker version.
