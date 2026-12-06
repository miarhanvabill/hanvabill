const { neon } = require('@neondatabase/serverless');

async function check() {
  const sql = neon(process.env.DATABASE_URL);
  try {
    await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT`;
    console.log("Column added successfully");
  } catch (err) {
    console.error(err);
  }
}
check();
