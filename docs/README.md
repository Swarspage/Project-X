# Project documentation

Insurance claim form processing system: scan a handwritten claim form, extract its fields with AI, let a person review and approve them, then store the approved result in PostgreSQL. Dashboard and export are planned.

| Document | What it covers |
|---|---|
| [setup.md](setup.md) | Install, configure and run the project |
| [architecture.md](architecture.md) | Pipeline, layers, folder structure, review flags |
| [database.md](database.md) | Tables, columns, relationships, migrations |
| [api.md](api.md) | Every endpoint with request and response examples |
| [decisions.md](decisions.md) | Why each design choice was made |
| [extraction-testing.md](extraction-testing.md) | How extraction accuracy was measured, and the results |
| [roadmap.md](roadmap.md) | What is done, what is next, open questions |

## Project status

The backend supports upload, extraction, review/correction, and approval. The React app has a submissions page and a scan-and-fields review page. Dashboard/export, authentication, bulk upload, and incoming-folder polling are not implemented yet. See [roadmap.md](roadmap.md).

## Ground rule

Use fake data only. Real forms contain personal information and must never be committed or uploaded during development.
