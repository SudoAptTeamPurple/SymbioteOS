# SymbioteOS Dashboard

> Central command for The Hive — Symbiote OS / Symbiote Colony / Work/Personal (private).
> Nucleus orchestrates; OpenCode/Claude/GitHub/Lumo assist per guard rails.

## Today's High-Priority Tasks (HOT)
```dataview
TABLE vault, urgency, energy, due, status
FROM "0.Inbox" OR "5.Journal"
WHERE contains(urgency, "HOT::") AND status != "DONE"
SORT due ASC
LIMIT 10
```

## Tasks by Vault
```dataview
TABLE length(rows) as Count
FROM "0.Inbox"
WHERE status != "DONE"
GROUP BY vault
```

## Upcoming Deadlines (Next 7 Days)
```dataview
TABLE vault, urgency, energy
FROM "0.Inbox"
WHERE due >= date(today) AND due <= date(today) + dur(7 days) AND status != "DONE"
SORT due ASC
```

## Overdue
```dataview
TABLE urgency, energy, vault
FROM "0.Inbox"
WHERE due < date(today) AND status != "DONE"
SORT due ASC
```

## Brain Dump (template)
> Capture here, then process into the right vault. Do not store secrets or private Work/Personal details in public repo.

- [ ]
- [ ]
- [ ]

## Quick Links
- [[1.Home/Home]]
- [[0.Inbox/Inbox]]
- [[1.Home/Tags]]
- [[2.Systems/Hive/Hive System]]
- [[2.Systems/Hive/Nucleus Brain]]
- [[4.Knowledge/Toolchain]]

---
tags: #dashboard #hive
