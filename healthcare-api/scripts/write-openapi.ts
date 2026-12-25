import { mkdirSync, writeFileSync } from "node:fs";
import { allRoutes } from "../src/http/app.js";
import { buildOpenApiDocument } from "../src/http/routes.js";
import type { Services } from "../src/lib/services.js";

// Describing routes never runs them, so no services are needed.
const document = buildOpenApiDocument(allRoutes({} as Services));

mkdirSync("../docs/api", { recursive: true });
writeFileSync("../docs/api/openapi.json", `${JSON.stringify(document, null, 2)}\n`);
