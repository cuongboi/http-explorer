# 7. Fake data with Faker.js

Any `{{ }}` expression can call [Faker.js](https://fakerjs.dev) through the `fake` object:

```http
POST {{host}}/users
Content-Type: application/json

{
  "name":  "{{ fake.person.fullName() }}",
  "email": "{{ fake.internet.email() }}",
  "age":   {{ fake.number.int({ min: 18, max: 65 }) }},
  "city":  "{{ fake.location.city() }}"
}
```

## Locale and seed

| Scope | How |
|---|---|
| Workspace or user | `httpExplorer.faker.locale` (`en`, `vi`, `de`, `ja`, `pt_BR`, …) and `httpExplorer.faker.seed` |
| Single file | `# @fakeLocale vi` and `# @fakeSeed 42` |

Set a seed to get the same values on every run, which is useful for reproducible tests.

## Editor support

- **Completion** after `fake.` lists modules and methods.
- **Hover** over a `fake.*` call shows live sample values.
- **Diagnostics** warn about unknown modules or methods.
- **UI picker:** the 🎲 button next to every value field and in the body editor opens a searchable picker with live samples.

## Performance

Faker is bundled separately as `dist/faker.js` and loads only the first time it is used, so it adds no startup cost.

## Agent reference

`npm run build:catalog` writes `skills/http-file-authoring/references/faker-catalog.md` from the installed Faker version, so AI agents use only methods that exist.
