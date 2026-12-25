import { mkdirSync, writeFileSync } from "node:fs";
import { allRoutes } from "../src/http/app.js";
import { buildOpenApiDocument } from "../src/http/routes.js";

const unused = async () => {};
const document = buildOpenApiDocument(allRoutes({ database: unused, redis: unused }));

mkdirSync("../docs/api", { recursive: true });
writeFileSync("../docs/api/openapi.json", `${JSON.stringify(document, null, 2)}\n`);
