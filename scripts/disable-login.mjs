import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';

const file = process.env.DATABASE_PATH || '/data/phil-ament.db';
if (!existsSync(file)) {
	console.error(`No database at ${file}. Start Phil-ament once, or set DATABASE_PATH.`);
	process.exit(1);
}

const db = new Database(file);
db.pragma('busy_timeout = 5000');

try {
	const turnOff = db.transaction(() => {
		const auth = db.prepare(`update settings set value = '0' where key = 'auth_enabled'`).run();
		db.prepare(`update settings set value = '' where key = 'password_hash'`).run();
		db.prepare('delete from sessions').run();
		if (auth.changes !== 1) {
			throw new Error('The settings table has no auth_enabled row. Start Phil-ament once, then run this again.');
		}
	});
	turnOff();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}

console.log('Login is off and the password has been cleared.');
