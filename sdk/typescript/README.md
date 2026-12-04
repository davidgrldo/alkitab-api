# TypeScript client

Install with `npm install @davidgrldo/alkitab-api`, then import `AlkitabClient`.
You can also build from source with `npm install && npm run build`.

```ts
import { AlkitabClient } from "@davidgrldo/alkitab-api";

const api = new AlkitabClient("http://localhost:3000");
const { hits } = await api.search({ q: "kasih", version: "owb-id-l", mode: "all" });
const coverage = await api.coverage("owb-id-l");
const today = await api.planDay("bible-365", 1);
```
