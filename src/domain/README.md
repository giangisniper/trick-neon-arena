# Domain types (future systems)

Types-only placeholders for systems that are **not implemented yet**. They exist so that
the website, arena renderer, tower visualisation and the game share one vocabulary later.
No code in `src/` should depend on a backend, database or authentication until the
corresponding milestone is explicitly scoped.

| File | Future system |
|------|---------------|
| `identity.ts` | Shared Trick Neon identity (website + game), player profile |
| `factions.ts` | Three factions (provisional ids) and faction wars |
| `community.ts` | Polls, seasonal rankings, tournaments |
| `monetisation.ts` | Sponsorship / advertising slots |
| `creator.ts` | Creator Mode for social video production |

Seat geometry and metadata live in `src/arena/seats.ts`; tower content lives in
`src/config/tower.ts`.
