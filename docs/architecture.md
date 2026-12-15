# Danaco AiO: Architecture overview

The diagram shows the main parts of the product and the direction of requests. It omits hosts, addresses and implementation details.

```mermaid
flowchart LR
    U([User])
    C0["Shells<br/><small>web and desktop</small>"]
    C1["API<br/><small>modular monolith with domain modules</small>"]
    C2["Jobs<br/><small>queues and scheduled work</small>"]
    C3["Plugins<br/><small>plugin host and SDK</small>"]
    C4["Storage<br/><small>relational database and object storage</small>"]
    U --> C0
    C0 --> C1
    C0 --> C2
    C0 --> C3
    C0 --> C4
```

| Part | Role |
|---|---|
| Shells | web and desktop |
| API | modular monolith with domain modules |
| Jobs | queues and scheduled work |
| Plugins | plugin host and SDK |
| Storage | relational database and object storage |
