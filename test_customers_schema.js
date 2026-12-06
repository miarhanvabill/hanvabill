const { neon } = require('@neondatabase/serverless');

async function check() {
  const sql = neon(process.env.DATABASE_URL);
  try {
    const cols = await sql`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'customers'
    `;
    console.log("Customers Columns:", cols.map(c => c.column_name).join(", "));
  } catch (e) {
    console.error(e);
  }
}
check();
