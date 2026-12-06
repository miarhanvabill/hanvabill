const { neon } = require('@neondatabase/serverless');
const sql = neon(process.env.DATABASE_URL);

async function main() {
  try {
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;`;
    console.log("Added to products");
    await sql`ALTER TABLE service_packages ADD COLUMN IF NOT EXISTS image_url TEXT;`;
    console.log("Added to packages");
    await sql`ALTER TABLE membership_plans ADD COLUMN IF NOT EXISTS image_url TEXT;`;
    console.log("Added to memberships");
  } catch (e) {
    console.error(e);
  }
}
main();
