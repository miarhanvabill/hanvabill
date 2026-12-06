const { neon } = require('@neondatabase/serverless');

// Using the provided database URL just to check the schema of the returned object
const sql = neon(process.env.DATABASE_URL);

async function check() {
  try {
    const updateResult = await sql`UPDATE store_settings SET setting_value = 'test' WHERE 1=0`;
    console.log("Update result:", updateResult);
    console.log("Keys:", Object.keys(updateResult));
  } catch(e) {
    console.error(e);
  }
}
check();
