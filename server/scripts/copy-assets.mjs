import fs from "fs";
fs.copyFileSync("src/storage/schema.postgres.sql", "dist/storage/schema.postgres.sql");
