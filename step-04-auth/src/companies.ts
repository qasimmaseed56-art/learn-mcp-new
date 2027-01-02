// Companies (tenants) and their members. Better Auth's organization plugin owns these
// tables; the questions we ask them on every request are plain, parameterized SQL.

export type Company = { id: string; name: string };
export type Member = { name: string; email: string; role: string };

// The companies this person belongs to.
export async function companiesOf(db: D1Database, userId: string): Promise<Company[]> {
	const { results } = await db
		.prepare(
			`SELECT o.id, o.name FROM organization o
			 JOIN member m ON m.organizationId = o.id
			 WHERE m.userId = ? ORDER BY o.createdAt, o.id`,
		)
		.bind(userId)
		.all<Company>();
	return results;
}

// This person's role in this company today, or null if they are not a member (any more).
export async function roleOf(db: D1Database, companyId: string, userId: string): Promise<string | null> {
	return db
		.prepare("SELECT role FROM member WHERE organizationId = ? AND userId = ?")
		.bind(companyId, userId)
		.first<string>("role");
}

// Everybody in one company. Only an admin may ask: the tool checks that first.
export async function membersOf(db: D1Database, companyId: string): Promise<Member[]> {
	const { results } = await db
		.prepare(
			`SELECT u.name, u.email, m.role FROM member m
			 JOIN user u ON u.id = m.userId
			 WHERE m.organizationId = ? ORDER BY u.name, u.email LIMIT 100`,
		)
		.bind(companyId)
		.all<Member>();
	return results;
}

// Gives a person with no company a personal one, with them as its admin, and returns
// the company to start with. The ids come from the user's id, so two sign-ins at the
// same moment can't make two companies.
export async function ensureCompany(db: D1Database, userId: string): Promise<string> {
	const [first] = await companiesOf(db, userId);
	if (first) return first.id;

	const id = `personal-${userId}`;
	const now = new Date().toISOString();
	await db.batch([
		db
			.prepare(
				`INSERT OR IGNORE INTO organization (id, name, slug, createdAt)
				 SELECT ?, name || ' (personal)', ?, ? FROM user WHERE id = ?`,
			)
			.bind(id, id, now, userId),
		db
			.prepare(
				"INSERT OR IGNORE INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, 'admin', ?)",
			)
			.bind(id, id, userId, now),
	]);
	return id;
}
