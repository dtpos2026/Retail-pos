'use strict';

/**
 * Versioned migrations. Never edit a released migration — add a new one.
 * All timestamps are local time strings "YYYY-MM-DD HH:MM:SS".
 * Money columns are REAL rupees rounded to 2 decimals in the service layer.
 */
const migrations = [
  {
    version: 1,
    sql: `
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE counters (
  name       TEXT PRIMARY KEY,
  value      INTEGER NOT NULL DEFAULT 0,
  reset_date TEXT
);

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  pin_hash      TEXT,
  role          TEXT NOT NULL DEFAULT 'cashier',
  permissions   TEXT NOT NULL DEFAULT '[]',
  active        INTEGER NOT NULL DEFAULT 1,
  last_login    TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL DEFAULT '#4f46e5',
  icon       TEXT NOT NULL DEFAULT 'tag',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  sku         TEXT,
  barcode     TEXT,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  sale_price  REAL NOT NULL DEFAULT 0,
  cost_price  REAL NOT NULL DEFAULT 0,
  discount    REAL NOT NULL DEFAULT 0,
  stock_qty   REAL NOT NULL DEFAULT 0,
  low_stock   REAL NOT NULL DEFAULT 0,
  unit        TEXT NOT NULL DEFAULT 'pcs',
  track_stock INTEGER NOT NULL DEFAULT 1,
  image       BLOB,
  image_mime  TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_products_sku ON products(sku) WHERE sku IS NOT NULL AND sku <> '';
CREATE INDEX ix_products_barcode ON products(barcode);
CREATE INDEX ix_products_category ON products(category_id);

CREATE TABLE customers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  mobile     TEXT,
  address    TEXT,
  notes      TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_customers_mobile ON customers(mobile);

CREATE TABLE dining_tables (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  name             TEXT NOT NULL,
  capacity         INTEGER NOT NULL DEFAULT 4,
  status           TEXT NOT NULL DEFAULT 'available',
  current_order_id INTEGER,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL
);

CREATE TABLE orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no         TEXT NOT NULL UNIQUE,
  order_type       TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending',
  payment_status   TEXT NOT NULL DEFAULT 'unpaid',
  table_id         INTEGER REFERENCES dining_tables(id) ON DELETE SET NULL,
  table_name       TEXT,
  customer_id      INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  customer_name    TEXT,
  customer_mobile  TEXT,
  customer_address TEXT,
  subtotal         REAL NOT NULL DEFAULT 0,
  item_discount    REAL NOT NULL DEFAULT 0,
  order_discount   REAL NOT NULL DEFAULT 0,
  tax_rate         REAL NOT NULL DEFAULT 0,
  tax_amount       REAL NOT NULL DEFAULT 0,
  delivery_charges REAL NOT NULL DEFAULT 0,
  round_off        REAL NOT NULL DEFAULT 0,
  total            REAL NOT NULL DEFAULT 0,
  cost_total       REAL NOT NULL DEFAULT 0,
  paid             REAL NOT NULL DEFAULT 0,
  change_amount    REAL NOT NULL DEFAULT 0,
  due              REAL NOT NULL DEFAULT 0,
  payment_method   TEXT,
  notes            TEXT,
  token_no         TEXT,
  stock_applied    INTEGER NOT NULL DEFAULT 0,
  cashier_id       INTEGER,
  cashier_name     TEXT,
  business_date    TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  completed_at     TEXT,
  cancel_reason    TEXT
);
CREATE INDEX ix_orders_date ON orders(business_date);
CREATE INDEX ix_orders_status ON orders(status);
CREATE INDEX ix_orders_customer ON orders(customer_id);

CREATE TABLE order_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  category   TEXT,
  qty        REAL NOT NULL,
  unit_price REAL NOT NULL,
  cost_price REAL NOT NULL DEFAULT 0,
  discount   REAL NOT NULL DEFAULT 0,
  total      REAL NOT NULL,
  notes      TEXT
);
CREATE INDEX ix_items_order ON order_items(order_id);
CREATE INDEX ix_items_product ON order_items(product_id);

CREATE TABLE payments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method     TEXT NOT NULL,
  amount     REAL NOT NULL,
  user_id    INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_payments_order ON payments(order_id);
CREATE INDEX ix_payments_date ON payments(created_at);

CREATE TABLE tokens (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  token_no      TEXT NOT NULL,
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  items         TEXT NOT NULL DEFAULT '[]',
  status        TEXT NOT NULL DEFAULT 'preparing',
  business_date TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX ix_tokens_date ON tokens(business_date);

CREATE TABLE stock_movements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  qty        REAL NOT NULL,
  balance    REAL NOT NULL,
  unit_cost  REAL,
  note       TEXT,
  order_id   INTEGER,
  user_id    INTEGER,
  user_name  TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ix_stock_product ON stock_movements(product_id);
CREATE INDEX ix_stock_date ON stock_movements(created_at);
`,
  },
  {
    version: 2,
    sql: `
CREATE TABLE floors (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
ALTER TABLE dining_tables ADD COLUMN floor_id INTEGER;
ALTER TABLE orders ADD COLUMN payment_bank TEXT;
ALTER TABLE orders ADD COLUMN merged_note TEXT;
ALTER TABLE payments ADD COLUMN bank_account TEXT;
`,
  },
  {
    version: 3,
    sql: `
ALTER TABLE products ADD COLUMN is_deal INTEGER NOT NULL DEFAULT 0;
CREATE TABLE deal_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  deal_id    INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty        REAL NOT NULL DEFAULT 1
);
CREATE INDEX ix_deal_items_deal ON deal_items(deal_id);
CREATE INDEX ix_deal_items_product ON deal_items(product_id);
`,
  },
  {
    version: 4,
    sql: `
CREATE TABLE staff (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  phone      TEXT,
  role       TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
ALTER TABLE orders ADD COLUMN waiter_id INTEGER;
ALTER TABLE orders ADD COLUMN waiter_name TEXT;
ALTER TABLE orders ADD COLUMN rider_id INTEGER;
ALTER TABLE orders ADD COLUMN rider_name TEXT;
`,
  },
  {
    version: 5,
    sql: `
CREATE TABLE product_variants (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id    INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  price         REAL NOT NULL DEFAULT 0,
  cost_price    REAL NOT NULL DEFAULT 0,
  recipe_factor REAL NOT NULL DEFAULT 1,
  sort_order    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX ix_variants_product ON product_variants(product_id);
CREATE TABLE recipe_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id    INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES products(id),
  qty           REAL NOT NULL DEFAULT 1
);
CREATE INDEX ix_recipe_product ON recipe_items(product_id);
CREATE INDEX ix_recipe_ingredient ON recipe_items(ingredient_id);
ALTER TABLE products ADD COLUMN weighed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN is_ingredient INTEGER NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN variant_id INTEGER;
ALTER TABLE order_items ADD COLUMN variant_name TEXT;
ALTER TABLE order_items ADD COLUMN recipe_factor REAL NOT NULL DEFAULT 1;
`,
  },
  {
    // v1.10: "khula sauda" — items whose amount is typed at the sale (Daal Rs 200)
    version: 6,
    sql: `
ALTER TABLE products ADD COLUMN open_price INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    // v1.10: dine-in "per head" (cover) charge and a manual service charge on the bill
    version: 7,
    sql: `
ALTER TABLE orders ADD COLUMN covers INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN cover_rate REAL NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN cover_charge REAL NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN service_mode TEXT NOT NULL DEFAULT 'percent';
ALTER TABLE orders ADD COLUMN service_value REAL NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN service_charge REAL NOT NULL DEFAULT 0;
`,
  },
  {
    // v1.10.15: token ledger — every printed token (roti / naan counters) with its quantity, and how many times it was printed
    version: 8,
    sql: `
CREATE TABLE token_log (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  token_no        TEXT NOT NULL,
  order_id        INTEGER,
  source          TEXT NOT NULL DEFAULT 'cart',
  order_type      TEXT NOT NULL DEFAULT 'takeaway',
  items           TEXT NOT NULL DEFAULT '[]',
  qty             REAL NOT NULL DEFAULT 0,
  amount          REAL NOT NULL DEFAULT 0,
  print_count     INTEGER NOT NULL DEFAULT 0,
  last_printed_at TEXT,
  business_date   TEXT NOT NULL,
  created_by      INTEGER,
  created_at      TEXT NOT NULL
);
CREATE INDEX ix_token_log_date ON token_log(business_date);
CREATE INDEX ix_token_log_order ON token_log(order_id);
`,
  },
];

module.exports = { migrations };
