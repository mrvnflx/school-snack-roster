-- Seed data mirroring the in-memory MVP fixtures so the Cloudflare preview
-- starts with the same admin, parents, children, menu and holidays.

INSERT INTO profiles (id, role, full_name, phone, email, created_at) VALUES
  ('admin', 'admin', 'Admin User', '+919****3210', 'ssr-admin@quectops.com', '2026-12-05T00:00:00.000Z'),
  ('priya', 'parent', 'Priya Nair', '+919****3211', 'ssr-priya@quectops.com', '2026-12-05T00:00:00.000Z'),
  ('rahul', 'parent', 'Rahul Mehta', '+919****3212', 'ssr-rahul@quectops.com', '2026-12-05T00:00:00.000Z'),
  ('sara', 'parent', 'Sara Khan', '+919****3213', 'ssr-sara@quectops.com', '2026-12-05T00:00:00.000Z'),
  ('tom', 'parent', 'Tom Fischer', '+919****3214', 'ssr-tom@quectops.com', '2026-12-05T00:00:00.000Z');

INSERT INTO sections (id, name, archived, created_at) VALUES
  ('env-1', 'Env-1', 0, '2026-12-05T00:00:00.000Z'),
  ('elementary', 'Elementary', 0, '2026-12-05T00:00:00.000Z'),
  ('env-2', 'Env-2', 0, '2026-12-05T00:00:00.000Z');

INSERT INTO children (id, name, section_id, created_at) VALUES
  ('aarav', 'Aarav', 'env-1', '2026-12-05T00:00:00.000Z'),
  ('diya', 'Diya', 'env-1', '2026-12-05T00:00:00.000Z'),
  ('kabir', 'Kabir', 'elementary', '2026-12-05T00:00:00.000Z'),
  ('zoya', 'Zoya', 'env-2', '2026-12-05T00:00:00.000Z'),
  ('imran', 'Imran', 'elementary', '2026-12-05T00:00:00.000Z'),
  ('leo', 'Leo', 'env-1', '2026-12-05T00:00:00.000Z'),
  ('nina', 'Nina', 'env-2', '2026-12-05T00:00:00.000Z');

INSERT INTO parent_children (parent_id, child_id) VALUES
  ('priya', 'aarav'),
  ('priya', 'diya'),
  ('rahul', 'kabir'),
  ('sara', 'zoya'),
  ('sara', 'imran'),
  ('tom', 'leo');

INSERT INTO menus (id, section_id, name, created_at) VALUES
  ('global-menu', NULL, 'Global Snack Menu', '2026-12-05T00:00:00.000Z');

INSERT INTO menu_items (id, menu_id, name, position, created_at) VALUES
  ('fruit-salad', 'global-menu', 'Fruit Salad', 1, '2026-12-05T00:00:00.000Z'),
  ('cheese-sandwich', 'global-menu', 'Cheese Sandwich', 2, '2026-12-05T00:00:00.000Z'),
  ('muffins', 'global-menu', 'Muffins', 3, '2026-12-05T00:00:00.000Z'),
  ('popcorn', 'global-menu', 'Popcorn', 4, '2026-12-05T00:00:00.000Z'),
  ('veggie-sticks', 'global-menu', 'Veggie Sticks', 5, '2026-12-05T00:00:00.000Z'),
  ('yogurt-cups', 'global-menu', 'Yogurt Cups', 6, '2026-12-05T00:00:00.000Z'),
  ('granola-bars', 'global-menu', 'Granola Bars', 7, '2026-12-05T00:00:00.000Z'),
  ('idli-dosa', 'global-menu', 'Idli/Dosa', 8, '2026-12-05T00:00:00.000Z'),
  ('sandwiches', 'global-menu', 'Sandwiches', 9, '2026-12-05T00:00:00.000Z'),
  ('fresh-juice', 'global-menu', 'Fresh Juice', 10, '2026-12-05T00:00:00.000Z');

INSERT INTO holidays (id, academic_year, date, name, created_at) VALUES
  ('gandhi-jayanti', '2026-2027', '2026-10-02', 'Gandhi Jayanti', '2026-12-05T00:00:00.000Z'),
  ('childrens-day', '2026-2027', '2026-11-14', "Children's Day", '2026-12-05T00:00:00.000Z'),
  ('christmas', '2026-2027', '2026-12-25', 'Christmas', '2026-12-05T00:00:00.000Z');