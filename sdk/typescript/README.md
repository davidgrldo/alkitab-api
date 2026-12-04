# TypeScript client

Build with `npm install && npm run build`, then import `AlkitabClient` from
`@davidgrldo/alkitab-api`. This package is repository source, not yet
published to npm.

```ts
import { AlkitabClient } from "@davidgrldo/alkitab-api";

const api = new AlkitabClient("http://localhost:3000");
const { hits } = await api.search({ q: "kasih", version: "owb-id-l", mode: "all" });
const coverage = await api.coverage("owb-id-l");
const today = await api.planDay("bible-365", 1);
```
