// Loads server/.env when it exists. Imported first by main.ts, because other modules read their settings on import.
try {
    process.loadEnvFile();
} catch {
    // No .env file: use the real environment.
}
