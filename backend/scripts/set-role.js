require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const { db, setRoleAsOperator } = require('../db/database');

const email = process.argv[2]?.trim();
const role = process.argv[3]?.trim();
const assignedEmail = process.argv[4]?.trim();
if (!email || !role || !['youth', 'staff', 'admin'].includes(role)) {
  console.error('Usage: npm run role:set -- existing-email@example.com youth|staff|admin [assigned-email@example.com]');
  process.exitCode = 1;
} else {
  try {
    const result = setRoleAsOperator(email, role, assignedEmail || email);
    if (!result.changes) {
      console.error('No account exists with that email. Register the account first.');
      process.exitCode = 1;
    } else {
      console.log(`Role set to ${role}.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

db.close();
