import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { cookies } from "next/headers";
import type {
	AuthRepo,
	BlackoutsRepo,
	ChildrenRepo,
	HolidaysRepo,
	MenusRepo,
	NotificationsRepo,
	ProfilesRepo,
	SectionsRepo,
	SchedulesRepo,
	SlotsRepo,
	SwapsRepo,
	TokenRepo,
} from "./contracts";
import type { Db } from "./index";
import type {
	BlackoutDay,
	ChildWithSection,
	Holiday,
	MenuWithItems,
	Profile,
	Schedule,
	Slot,
	SlotWithDetails,
	SwapRequest,
} from "./types";

const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

let cachedD1: D1Database | null | undefined;

export function getD1Database(): D1Database | null {
	if (cachedD1 !== undefined) return cachedD1;
	try {
		cachedD1 = getCloudflareContext().env.DB ?? null;
	} catch {
		// Running under plain `next dev`/build, outside the Workers runtime.
		cachedD1 = null;
	}
	return cachedD1;
}

async function all<T>(stmt: D1PreparedStatement): Promise<T[]> {
	const result = await stmt.all<T>();
	return result.results ?? [];
}

async function one<T>(stmt: D1PreparedStatement): Promise<T | null> {
	return stmt.first<T>();
}

async function run(stmt: D1PreparedStatement): Promise<void> {
	await stmt.run();
}

async function batch(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
	await db.batch(statements);
}

/* ------------------------------------------------------------------ */

type ProfileRow = {
	id: string;
	role: string;
	full_name: string | null;
	phone: string | null;
	email: string | null;
	created_at: string;
};

function toProfile(row: ProfileRow): Profile {
	return {
		id: row.id,
		role: row.role as Profile["role"],
		fullName: row.full_name,
		phone: row.phone,
		email: row.email ?? null,
		createdAt: row.created_at,
	};
}

function profilesRepo(db: D1Database): ProfilesRepo {
	async function getByEmail(email: string) {
		return one<ProfileRow>(db.prepare("SELECT * FROM profiles WHERE email = ?").bind(email));
	}

	return {
		async getById(id) {
			const row = await one<ProfileRow>(db.prepare("SELECT * FROM profiles WHERE id = ?").bind(id));
			return row ? toProfile(row) : null;
		},
		async getByPhone(phone) {
			const row = await one<ProfileRow>(db.prepare("SELECT * FROM profiles WHERE phone = ?").bind(phone));
			return row ? toProfile(row) : null;
		},
		async getByEmail(email) {
			const row = await getByEmail(email);
			return row ? toProfile(row) : null;
		},
		async listAll() {
			const rows = await all<ProfileRow>(db.prepare("SELECT * FROM profiles ORDER BY created_at"));
			return rows.map(toProfile);
		},
		async create(id, phone, fullName?) {
			await run(db.prepare(
				"INSERT INTO profiles (id, role, full_name, phone, email, created_at) VALUES (?, 'parent', ?, NULL, NULL, ?)"
			).bind(id, fullName ?? null, now()));
		},
		async createWithEmail(email, fullName?, role = "parent") {
			const existing = await getByEmail(email);
			if (existing) return toProfile(existing);
			const profile: Profile = {
				id: newId(),
				role,
				fullName: fullName ?? email.split("@")[0],
				phone: null,
				email,
				createdAt: now(),
			};
			await run(db.prepare(
				"INSERT INTO profiles (id, role, full_name, phone, email, created_at) VALUES (?, ?, ?, NULL, ?, ?)"
			).bind(profile.id, profile.role, profile.fullName, email, profile.createdAt));
			return profile;
		},
		async updateRole(id, role) {
			await run(db.prepare("UPDATE profiles SET role = ? WHERE id = ?").bind(role, id));
		},
	};
}

function authRepo(db: D1Database): AuthRepo {
	const profiles = profilesRepo(db);
	return {
		async getUser() {
			const cookieStore = await cookies();
			const email = cookieStore.get("sr-mock-session")?.value?.trim();
			if (!email) return null;

			const row = await one<ProfileRow>(db.prepare("SELECT * FROM profiles WHERE email = ?").bind(email));
			let profile = row ? toProfile(row) : null;

			if (!profile) {
				// Mirror the in-memory recovery: a valid session always resolves to a profile.
				profile = await profiles.createWithEmail(
					email,
					undefined,
					email.includes("admin") ? "admin" : "parent"
				);
			}

			return {
				id: profile.id,
				phone: profile.phone ?? undefined,
				role: profile.role,
				fullName: profile.fullName ?? undefined,
				email: profile.email ?? undefined,
			};
		},
	};
}

/* ------------------------------------------------------------------ */

type SectionRow = { id: string; name: string; archived: number; created_at: string };

function toSection(row: SectionRow) {
	return { id: row.id, name: row.name, archived: row.archived === 1, createdAt: row.created_at };
}

function sectionsRepo(db: D1Database): SectionsRepo {
	return {
		async list(archived = false) {
			const sql = archived === false
				? "SELECT * FROM sections WHERE archived = 0 ORDER BY name"
				: archived === true
					? "SELECT * FROM sections WHERE archived = 1 ORDER BY name"
					: "SELECT * FROM sections ORDER BY name";
			const rows = await all<SectionRow>(db.prepare(sql));
			return rows.map(toSection);
		},
		async getById(id) {
			const row = await one<SectionRow>(db.prepare("SELECT * FROM sections WHERE id = ?").bind(id));
			return row ? toSection(row) : null;
		},
		async create(name) {
			await run(db.prepare(
				"INSERT INTO sections (id, name, archived, created_at) VALUES (?, ?, 0, ?)"
			).bind(newId(), name, now()));
			return { success: true, data: undefined };
		},
		async archive(id) {
			const result = await db.prepare("UPDATE sections SET archived = 1 WHERE id = ?").bind(id).run();
			if (!result.meta.changes) return { success: false, error: "Section not found" };
			return { success: true, data: undefined };
		},
	};
}

/* ------------------------------------------------------------------ */

type HolidayRow = { id: string; academic_year: string; date: string; name: string; created_at: string };

function toHoliday(row: HolidayRow): Holiday {
	return { id: row.id, academicYear: row.academic_year, date: row.date, name: row.name, createdAt: row.created_at };
}

function holidaysRepo(db: D1Database): HolidaysRepo {
	return {
		async list() {
			const rows = await all<HolidayRow>(db.prepare("SELECT * FROM holidays ORDER BY date"));
			return rows.map(toHoliday);
		},
		async create(academicYear, date, name) {
			await run(db.prepare(
				"INSERT INTO holidays (id, academic_year, date, name, created_at) VALUES (?, ?, ?, ?, ?)"
			).bind(newId(), academicYear, date, name, now()));
			return { success: true, data: undefined };
		},
	};
}

/* ------------------------------------------------------------------ */

type BlackoutRow = { id: string; date: string; reason: string | null; section_id: string | null; created_at: string };

function toBlackout(row: BlackoutRow): BlackoutDay {
	return { id: row.id, date: row.date, reason: row.reason, sectionId: row.section_id, createdAt: row.created_at };
}

function blackoutsRepo(db: D1Database): BlackoutsRepo {
	async function regenerateCurrentMonth() {
		const today = new Date();
		const sections = await sectionsRepo(db).list();
		for (const section of sections) {
			if (section.archived) continue;
			await generateSchedule(db, section.id, today.getFullYear(), today.getMonth() + 1);
		}
	}

	return {
		async list() {
			const rows = await all<BlackoutRow>(db.prepare("SELECT * FROM blackout_days ORDER BY date"));
			return rows.map(toBlackout);
		},
		async create(date, reason, sectionId) {
			await run(db.prepare(
				"INSERT INTO blackout_days (id, date, reason, section_id, created_at) VALUES (?, ?, ?, ?, ?)"
			).bind(newId(), date, reason, sectionId, now()));
			await regenerateCurrentMonth();
			return { success: true, data: undefined };
		},
		async remove(id) {
			const result = await db.prepare("DELETE FROM blackout_days WHERE id = ?").bind(id).run();
			if (!result.meta.changes) return { success: false, error: "Blackout not found" };
			await regenerateCurrentMonth();
			return { success: true, data: undefined };
		},
	};
}

/* ------------------------------------------------------------------ */

type MenuRow = { id: string; section_id: string | null; name: string; created_at: string };
type MenuItemRow = { id: string; menu_id: string; name: string; position: number; created_at: string };

function toMenuItem(row: MenuItemRow) {
	return { id: row.id, menuId: row.menu_id, name: row.name, position: row.position, createdAt: row.created_at };
}

async function menuWithItems(db: D1Database, menu: MenuRow): Promise<MenuWithItems> {
	const items = await all<MenuItemRow>(
		db.prepare("SELECT * FROM menu_items WHERE menu_id = ? ORDER BY position").bind(menu.id)
	);
	return {
		menu: { id: menu.id, sectionId: menu.section_id, name: menu.name, createdAt: menu.created_at },
		items: items.map(toMenuItem),
	};
}

function menusRepo(db: D1Database): MenusRepo {
	return {
		async listAll() {
			const menus = await all<MenuRow>(db.prepare("SELECT * FROM menus ORDER BY section_id IS NULL, name"));
			return Promise.all(menus.map(menu => menuWithItems(db, menu)));
		},
		async getActiveMenuForSection(sectionId) {
			const override = await one<MenuRow>(db.prepare("SELECT * FROM menus WHERE section_id = ?").bind(sectionId));
			const menu = override ?? await one<MenuRow>(db.prepare("SELECT * FROM menus WHERE section_id IS NULL"));
			return menu ? menuWithItems(db, menu) : null;
		},
		async ensureMenu(sectionId) {
			const existing = await one<MenuRow>(db.prepare("SELECT * FROM menus WHERE section_id IS ?").bind(sectionId));
			if (existing) return { success: true, data: existing.id };
			const menu: MenuRow = {
				id: newId(),
				section_id: sectionId,
				name: sectionId === null ? "Global Snack Menu" : "Section Menu",
				created_at: now(),
			};
			await run(db.prepare(
				"INSERT INTO menus (id, section_id, name, created_at) VALUES (?, ?, ?, ?)"
			).bind(menu.id, menu.section_id, menu.name, menu.created_at));
			return { success: true, data: menu.id };
		},
		async addMenuItem(menuId, name, position) {
			await run(db.prepare(
				"INSERT INTO menu_items (id, menu_id, name, position, created_at) VALUES (?, ?, ?, ?, ?)"
			).bind(newId(), menuId, name, position, now()));
			return { success: true, data: undefined };
		},
		async deleteMenuItem(itemId) {
			const result = await db.prepare("DELETE FROM menu_items WHERE id = ?").bind(itemId).run();
			if (!result.meta.changes) return { success: false, error: "Menu item not found" };
			return { success: true, data: undefined };
		},
		async deleteSectionMenuOverride(menuId) {
			const result = await db.prepare("DELETE FROM menus WHERE id = ? AND section_id IS NOT NULL").bind(menuId).run();
			if (!result.meta.changes) return { success: false, error: "Menu override not found" };
			return { success: true, data: undefined };
		},
	};
}

/* ------------------------------------------------------------------ */

type ChildRow = { id: string; name: string; section_id: string; created_at: string };

function toChildWithSection(row: ChildRow & { section_name: string | null; parent_id: string | null }): ChildWithSection {
	return {
		child: { id: row.id, name: row.name, sectionId: row.section_id, createdAt: row.created_at },
		sectionName: row.section_name,
		parentId: row.parent_id,
	};
}

function childrenRepo(db: D1Database): ChildrenRepo {
	return {
		async listWithSection() {
			const rows = await all<ChildRow & { section_name: string | null; parent_id: string | null }>(db.prepare(`
				SELECT c.id, c.name, c.section_id, c.created_at, s.name AS section_name, pc.parent_id
				FROM children c
				LEFT JOIN sections s ON s.id = c.section_id
				LEFT JOIN parent_children pc ON pc.child_id = c.id
				ORDER BY c.name
			`));
			return rows.map(toChildWithSection);
		},
		async create(name, sectionId) {
			const section = await one<SectionRow>(db.prepare("SELECT * FROM sections WHERE id = ?").bind(sectionId));
			if (!section) return { success: false, error: "Section not found" };
			if (section.archived) return { success: false, error: "Section is archived" };
			await run(db.prepare(
				"INSERT INTO children (id, name, section_id, created_at) VALUES (?, ?, ?, ?)"
			).bind(newId(), name, sectionId, now()));
			return { success: true, data: undefined };
		},
		async linkParent(parentPhone, childId) {
			const profile = await one<ProfileRow>(db.prepare("SELECT * FROM profiles WHERE phone = ?").bind(parentPhone));
			if (!profile) return { success: false, error: "No parent account found for that phone" };
			const child = await one<ChildRow>(db.prepare("SELECT * FROM children WHERE id = ?").bind(childId));
			if (!child) return { success: false, error: "Child not found" };
			const existing = await one<{ parent_id: string }>(
				db.prepare("SELECT 1 FROM parent_children WHERE parent_id = ? AND child_id = ?").bind(profile.id, childId)
			);
			if (existing) return { success: false, error: "Already linked" };
			await run(db.prepare("INSERT INTO parent_children (parent_id, child_id) VALUES (?, ?)").bind(profile.id, childId));
			return { success: true, data: undefined };
		},
		async importRosterCsv(rows) {
			const log: string[] = [];
			for (const row of rows) {
				const section = await one<SectionRow>(db.prepare("SELECT * FROM sections WHERE name = ?").bind(row.section_name));
				if (!section) {
					log.push(`Skipped ${row.child_name}: section "${row.section_name}" not found.`);
					continue;
				}
				const childId = newId();
				await run(db.prepare(
					"INSERT INTO children (id, name, section_id, created_at) VALUES (?, ?, ?, ?)"
				).bind(childId, row.child_name, section.id, now()));

				const profile = await one<ProfileRow>(db.prepare("SELECT * FROM profiles WHERE phone = ?").bind(row.parent_phone));
				if (!profile) {
					log.push(`${row.child_name} added, but parent ${row.parent_phone} hasn't logged in yet.`);
					continue;
				}
				const existing = await one<{ parent_id: string }>(
					db.prepare("SELECT 1 FROM parent_children WHERE parent_id = ? AND child_id = ?").bind(profile.id, childId)
				);
				if (!existing) {
					await run(db.prepare("INSERT INTO parent_children (parent_id, child_id) VALUES (?, ?)").bind(profile.id, childId));
				}
			}
			return { success: true, data: { log } };
		},
	};
}

/* ------------------------------------------------------------------ */

type SlotRow = {
	id: string;
	schedule_id: string;
	section_id: string;
	date: string;
	status: string;
	child_id: string | null;
	parent_id: string | null;
	menu_item_id: string | null;
	signed_up_at: string | null;
	created_at: string;
};

type SlotWithDetailsRow = SlotRow & { child_name: string | null; menu_item_name: string | null };

function toSlot(row: SlotRow): Slot {
	return {
		id: row.id,
		scheduleId: row.schedule_id,
		sectionId: row.section_id,
		date: row.date,
		status: row.status as Slot["status"],
		childId: row.child_id,
		parentId: row.parent_id,
		menuItemId: row.menu_item_id,
		signedUpAt: row.signed_up_at,
		createdAt: row.created_at,
	};
}

function toSlotWithDetails(row: SlotWithDetailsRow): SlotWithDetails {
	return { ...toSlot(row), childName: row.child_name, menuItemName: row.menu_item_name };
}

const SLOT_DETAILS_SELECT = `
	SELECT slots.*,
		children.name AS child_name,
		menu_items.name AS menu_item_name
	FROM slots
	LEFT JOIN children ON children.id = slots.child_id
	LEFT JOIN menu_items ON menu_items.id = slots.menu_item_id
`;

type ScheduleRow = { id: string; section_id: string; year: number; month: number; generated_at: string };

function toSchedule(row: ScheduleRow): Schedule {
	return { id: row.id, sectionId: row.section_id, year: row.year, month: row.month, generatedAt: row.generated_at };
}

/** Returns the schedule for a month, generating it (with slots) if it does not exist yet. */
async function getOrCreateSchedule(db: D1Database, sectionId: string, year: number, month: number): Promise<Schedule> {
	const existing = await one<ScheduleRow>(
		db.prepare("SELECT * FROM schedules WHERE section_id = ? AND year = ? AND month = ?").bind(sectionId, year, month)
	);
	if (existing) return toSchedule(existing);
	return generateSchedule(db, sectionId, year, month);
}

/** Generates (or regenerates) the slots for a section/month. Weekdays only, minus holidays/blackouts. */
async function generateSchedule(db: D1Database, sectionId: string, year: number, month: number): Promise<Schedule> {
	const existing = await one<ScheduleRow>(
		db.prepare("SELECT * FROM schedules WHERE section_id = ? AND year = ? AND month = ?").bind(sectionId, year, month)
	);
	const schedule: Schedule = existing
		? toSchedule(existing)
		: { id: newId(), sectionId, year, month, generatedAt: now() };

	if (!existing) {
		await run(db.prepare(
			"INSERT INTO schedules (id, section_id, year, month, generated_at) VALUES (?, ?, ?, ?, ?)"
		).bind(schedule.id, sectionId, year, month, schedule.generatedAt));
	}

	const statements: D1PreparedStatement[] = [db.prepare("DELETE FROM slots WHERE schedule_id = ?").bind(schedule.id)];

	const academicYear = `${year}-${year + 1}`;
	const holidays = await all<{ date: string }>(db.prepare("SELECT date FROM holidays WHERE academic_year = ?").bind(academicYear));
	const holidayDates = new Set(holidays.map(h => h.date));
	const blackouts = await all<BlackoutRow>(
		db.prepare("SELECT date FROM blackout_days WHERE section_id IS NULL OR section_id = ?").bind(sectionId)
	);
	const blackoutDates = new Set(blackouts.map(b => b.date));

	const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
	for (let day = 1; day <= days; day++) {
		const date = new Date(Date.UTC(year, month - 1, day));
		const iso = date.toISOString().slice(0, 10);
		const dow = date.getUTCDay();
		if (dow === 0 || dow === 6 || holidayDates.has(iso) || blackoutDates.has(iso)) continue;
		statements.push(db.prepare(
			"INSERT INTO slots (id, schedule_id, section_id, date, status, child_id, parent_id, menu_item_id, signed_up_at, created_at) VALUES (?, ?, ?, ?, 'open', NULL, NULL, NULL, NULL, ?)"
		).bind(newId(), schedule.id, sectionId, iso, now()));
	}

	await batch(db, statements);
	return schedule;
}

function slotsRepo(db: D1Database): SlotsRepo {
	return {
		async getById(id) {
			const row = await one<SlotRow>(db.prepare("SELECT * FROM slots WHERE id = ?").bind(id));
			return row ? toSlot(row) : null;
		},
		async listBySchedule(scheduleId) {
			const rows = await all<SlotWithDetailsRow>(
				db.prepare(`${SLOT_DETAILS_SELECT} WHERE slots.schedule_id = ? ORDER BY slots.date`).bind(scheduleId)
			);
			return rows.map(toSlotWithDetails);
		},
		async listBySectionAndMonth(sectionId, year, month) {
			const schedule = await getOrCreateSchedule(db, sectionId, year, month);
			const rows = await all<SlotWithDetailsRow>(
				db.prepare(`${SLOT_DETAILS_SELECT} WHERE slots.schedule_id = ? ORDER BY slots.date`).bind(schedule.id)
			);
			return rows.map(toSlotWithDetails);
		},
		async signUp(slotId, childId, parentId, menuItemId) {
			const result = await db.prepare(
				"UPDATE slots SET child_id = ?, parent_id = ?, menu_item_id = ?, status = 'filled', signed_up_at = ? WHERE id = ? AND status = 'open'"
			).bind(childId, parentId, menuItemId, now(), slotId).run();
			if (!result.meta.changes) {
				const existing = await one<SlotRow>(db.prepare("SELECT id FROM slots WHERE id = ?").bind(slotId));
				return { success: false, error: existing ? "That date is already taken" : "Slot not found" };
			}
			return { success: true, data: undefined };
		},
		async cancel(slotId, parentId) {
			const slot = await one<{ date: string; parent_id: string | null }>(
				db.prepare("SELECT date, parent_id FROM slots WHERE id = ?").bind(slotId)
			);
			if (!slot) return { success: false, error: "Slot not found" };
			if (slot.parent_id !== parentId) return { success: false, error: "Not your slot" };

			const today = new Date();
			today.setHours(0, 0, 0, 0);
			const slotDate = new Date(`${slot.date}T00:00:00`);
			const daysUntil = Math.round((slotDate.getTime() - today.getTime()) / 86400000);
			if (daysUntil < 3) return { success: false, error: "Too close to the date — edits close 3 days before" };

			const result = await db.prepare(
				"UPDATE slots SET child_id = NULL, parent_id = NULL, menu_item_id = NULL, status = 'open', signed_up_at = NULL WHERE id = ? AND parent_id = ?"
			).bind(slotId, parentId).run();
			if (!result.meta.changes) return { success: false, error: "Not your slot" };
			return { success: true, data: undefined };
		},
		async swapSlots(fromSlotId, toSlotId) {
			const rows = await all<SlotRow>(db.prepare("SELECT * FROM slots WHERE id IN (?, ?)").bind(fromSlotId, toSlotId));
			const a = rows.find(s => s.id === fromSlotId);
			const b = rows.find(s => s.id === toSlotId);
			if (!a || !b) throw new Error("Slots not found");
			await batch(db, [
				db.prepare("UPDATE slots SET child_id = ?, parent_id = ?, menu_item_id = ? WHERE id = ?").bind(b.child_id, b.parent_id, b.menu_item_id, a.id),
				db.prepare("UPDATE slots SET child_id = ?, parent_id = ?, menu_item_id = ? WHERE id = ?").bind(a.child_id, a.parent_id, a.menu_item_id, b.id),
			]);
		},
	};
}

function schedulesRepo(db: D1Database): SchedulesRepo {
	return {
		async getBySectionYearMonth(sectionId, year, month) {
			return getOrCreateSchedule(db, sectionId, year, month);
		},
		async generateForSection(sectionId, year, month) {
			try {
				await generateSchedule(db, sectionId, year, month);
				return { success: true, data: undefined };
			} catch (error) {
				return { success: false, error: error instanceof Error ? error.message : "Failed to generate schedule" };
			}
		},
		async listBySection(sectionId) {
			const rows = await all<ScheduleRow>(
				db.prepare("SELECT * FROM schedules WHERE section_id = ? ORDER BY year DESC, month DESC").bind(sectionId)
			);
			return rows.map(toSchedule);
		},
	};
}

/* ------------------------------------------------------------------ */

type SwapRow = {
	id: string;
	from_slot_id: string;
	to_slot_id: string;
	requester_parent_id: string;
	target_parent_id: string;
	status: string;
	created_at: string;
	resolved_at: string | null;
};

function toSwap(row: SwapRow): SwapRequest {
	return {
		id: row.id,
		fromSlotId: row.from_slot_id,
		toSlotId: row.to_slot_id,
		requesterParentId: row.requester_parent_id,
		targetParentId: row.target_parent_id,
		status: row.status as SwapRequest["status"],
		createdAt: row.created_at,
		resolvedAt: row.resolved_at,
	};
}

function swapsRepo(db: D1Database): SwapsRepo {
	return {
		async create(fromSlotId, toSlotId, requesterParentId, targetParentId) {
			const createdAt = now();
			await batch(db, [
				db.prepare(
					"INSERT INTO swap_requests (id, from_slot_id, to_slot_id, requester_parent_id, target_parent_id, status, created_at, resolved_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL)"
				).bind(newId(), fromSlotId, toSlotId, requesterParentId, targetParentId, createdAt),
				db.prepare(
					"INSERT INTO notifications_log (id, parent_id, section_id, type, payload, sent, created_at) VALUES (?, ?, NULL, 'swap_requested', ?, 0, ?)"
				).bind(newId(), targetParentId, JSON.stringify({ from_slot_id: fromSlotId, to_slot_id: toSlotId }), createdAt),
			]);
			return { success: true, data: undefined };
		},
		async getById(id) {
			const row = await one<SwapRow>(db.prepare("SELECT * FROM swap_requests WHERE id = ?").bind(id));
			return row ? toSwap(row) : null;
		},
		async resolve(swapId, accept, userId) {
			const swap = await one<SwapRow>(db.prepare("SELECT * FROM swap_requests WHERE id = ?").bind(swapId));
			if (!swap) return { success: false, error: "Swap not found" };
			if (swap.target_parent_id !== userId) return { success: false, error: "Not your swap request" };
			if (swap.status !== "pending") return { success: false, error: "Already resolved" };

			const from = await one<SlotRow>(db.prepare("SELECT * FROM slots WHERE id = ?").bind(swap.from_slot_id));
			const to = await one<SlotRow>(db.prepare("SELECT * FROM slots WHERE id = ?").bind(swap.to_slot_id));
			if (accept && (!from || !to)) return { success: false, error: "Slots not found" };

			const statements: D1PreparedStatement[] = [
				db.prepare(
					"UPDATE swap_requests SET status = ?, resolved_at = ? WHERE id = ? AND status = 'pending'"
				).bind(accept ? "accepted" : "declined", now(), swapId),
				db.prepare(
					"INSERT INTO notifications_log (id, parent_id, section_id, type, payload, sent, created_at) VALUES (?, ?, NULL, ?, ?, 0, ?)"
				).bind(newId(), swap.requester_parent_id, accept ? "swap_accepted" : "swap_declined", JSON.stringify({ swap_id: swapId }), now()),
			];
			if (accept && from && to) {
				statements.push(
					db.prepare("UPDATE slots SET child_id = ?, parent_id = ?, menu_item_id = ? WHERE id = ?").bind(to.child_id, to.parent_id, to.menu_item_id, from.id),
					db.prepare("UPDATE slots SET child_id = ?, parent_id = ?, menu_item_id = ? WHERE id = ?").bind(from.child_id, from.parent_id, from.menu_item_id, to.id)
				);
			}
			await batch(db, statements);
			return { success: true, data: undefined };
		},
	};
}

/* ------------------------------------------------------------------ */

function notificationsRepo(db: D1Database): NotificationsRepo {
	return {
		async log(parentId, sectionId, type, payload) {
			await run(db.prepare(
				"INSERT INTO notifications_log (id, parent_id, section_id, type, payload, sent, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)"
			).bind(newId(), parentId, sectionId, type, JSON.stringify(payload), now()));
		},
	};
}

function tokensRepo(db: D1Database): TokenRepo {
	return {
		async store(token, email, ttlMs = 15 * 60 * 1000) {
			await run(db.prepare(
				"INSERT INTO magic_tokens (token, email, expires_at) VALUES (?, ?, ?)"
			).bind(token, email, Date.now() + ttlMs));
		},
		async consume(token) {
			const row = await one<{ email: string; expires_at: number }>(
				db.prepare("SELECT email, expires_at FROM magic_tokens WHERE token = ?").bind(token)
			);
			if (!row) return null;
			await run(db.prepare("DELETE FROM magic_tokens WHERE token = ?").bind(token));
			return row.expires_at >= Date.now() ? row.email : null;
		},
	};
}

/* ------------------------------------------------------------------ */

export function createD1Db(db: D1Database): Db {
	return {
		auth: authRepo(db),
		sections: sectionsRepo(db),
		holidays: holidaysRepo(db),
		blackouts: blackoutsRepo(db),
		menus: menusRepo(db),
		children: childrenRepo(db),
		slots: slotsRepo(db),
		swaps: swapsRepo(db),
		notifications: notificationsRepo(db),
		schedules: schedulesRepo(db),
		profiles: profilesRepo(db),
		reminderSettings: { get: async () => null } as Db["reminderSettings"],
		tokens: tokensRepo(db),
	};
}