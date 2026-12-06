import { neon } from '@neondatabase/serverless';
import * as fs from 'fs';

async function run() {
  const sql = neon(process.env.DATABASE_URL);
  try {
    const query = fs.readFileSync('scripts/042-create-notification-tables.sql', 'utf8');
    // Using simple template tag
    await sql(query);
    console.log("Migration successful");
  } catch(e) {
    console.error("Migration failed:", e);
  }
}
run();
