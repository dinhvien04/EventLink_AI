import { PostgresOperationError } from "./neon.ts";

// Only fixed labels leave the server-side boundary. Never log requests,
// environment values, driver messages, SQL, stacks or connection strings.
export function reportCatalogFailure(
  route: "catalog" | "concerts" | "map",
  stage: "catalog_disabled" | "map_disabled" | "database_config" | "database_read",
  error?: unknown,
) {
  let reason: string = stage;
  if (error instanceof PostgresOperationError) {
    switch (error.sqlState) {
      case "42501": reason = "database_permissions"; break;
      case "42P01": case "42883": case "42703": reason = "database_schema"; break;
      case "28P01": case "28000": reason = "database_auth"; break;
      case "57014": reason = "database_cancelled"; break;
      default: reason = "database_operation";
    }
  }
  console.error("catalog_unavailable", {route, stage, reason});
}
