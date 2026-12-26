# Forms — Picking a Workspace Shape

Every workspace is built from the same three primitives (sequence, shelf, catalog); the
form just names which combination fits the work in front of you.

| Form | Built from | Reach for it when |
|---|---|---|
| **Pipeline** | a sequence | the same steps run again, a deliverable each run |
| **Record library** | a shelf of records, each with a status line | the unit is a record that accumulates (a person, client, session) |
| **Knowledge bundle** | shelves of linked notes, often filled by a sequence from sources | the product IS the knowledge: how someone thinks, or the ideas a later artifact will be built from |
| **Context map** | shelves of teams, processes and data, linked by `consumes:` / `produces:` | the subject is an organization |
| **System map** | shelves of nouns and verbs plus an impact index, filled by a gated sequence | the tree is one later agents will edit |

Mixed case? A record can recurse — a single record folder may internally be its own mini
Pipeline or Knowledge bundle. Start from whichever form matches the OUTER repeating unit;
nest the rest.

## Pipeline skeleton

```
workspace/
├─ AGENTS.md               identity + routing table
├─ CONTEXT.md              the pipeline in one screen
├─ stages/
│  ├─ 01_research/   {CONTEXT.md, references/, output/}
│  ├─ 02_script/     {CONTEXT.md, references/, output/}
│  └─ 03_production/ {CONTEXT.md, references/, output/}
├─ _shared/                factory: voice.md, design-system.md
├─ _tools/                 scripts the stages call
└─ setup/questionnaire.md  configures the factory once
```

Each stage's own `CONTEXT.md` holds its inputs, outputs, and check — renumbering the
pipeline means editing the next stage's input path, nothing else.

## Record library skeleton

```
workspace/
├─ AGENTS.md               identity + routing
├─ CONTEXT.md              the record shape and its lifecycle
├─ _shared/                factory: the method, rules, shared knowledge
├─ _templates/
│  └─ record-template/     the stamp: every record starts as a copy of this
├─ _tools/index.py
└─ records/
   ├─ _index.md            generated: one line per record, with its status
   ├─ acme-corp/           each record the same internal shape
   └─ jane-doe/
```

A new record is a copy of `_templates/record-template/`, never a blank page — the
template IS the schema. Each record states its own status in one line (`status:` in its
`CONTEXT.md` frontmatter); the statuses form a small lifecycle (`briefed → active →
archived`). `records/_index.md` is generated from them, never hand-edited. A naming
convention can double as an id scheme (`ht10-second-brain`: type + counter + slug).
