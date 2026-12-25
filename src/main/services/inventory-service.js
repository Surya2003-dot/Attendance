'use strict';

const DEFAULT_CATEGORIES = [
  'Raw Material',
  'Finished Goods',
  'Spare Parts',
  'Consumables',
  'Packaging',
  'Tools'
];

function round3(val) {
  return Math.round((Number(val || 0) + Number.EPSILON) * 1000) / 1000;
}

function round2(val) {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

class InventoryService {
  constructor(dbManager) {
    this.dbManager = dbManager;
  }

  getCategories() {
    const rows = this.dbManager.getDb().prepare(`
      SELECT name FROM inventory_categories
      UNION
      SELECT DISTINCT TRIM(category) AS name FROM inventory_products WHERE category IS NOT NULL AND TRIM(category) <> ''
      ORDER BY name COLLATE NOCASE ASC
    `).all();
    return rows.map((r) => r.name);
  }

  listCategories() {
    return this.dbManager.getDb().prepare(`
      SELECT c.id, c.name,
             (SELECT COUNT(*) FROM inventory_products p WHERE TRIM(p.category) = c.name COLLATE NOCASE) AS product_count
      FROM inventory_categories c
      ORDER BY c.name COLLATE NOCASE ASC
    `).all();
  }

  addCategory(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Category name is required.');
    const db = this.dbManager.getDb();
    try {
      const info = db.prepare('INSERT INTO inventory_categories (name) VALUES (?)').run(clean);
      return { id: Number(info.lastInsertRowid), name: clean, product_count: 0 };
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint')) {
        throw new Error(`Category "${clean}" already exists.`);
      }
      throw err;
    }
  }

  deleteCategory(id) {
    const db = this.dbManager.getDb();
    const row = db.prepare('SELECT id, name FROM inventory_categories WHERE id = ?').get(Number(id));
    if (!row) throw new Error('Category not found.');
    const used = db.prepare('SELECT COUNT(*) AS cnt FROM inventory_products WHERE TRIM(category) = ? COLLATE NOCASE').get(row.name).cnt;
    if (used > 0) {
      throw new Error(`Cannot delete "${row.name}": ${used} product(s) are assigned to it.`);
    }
    db.prepare('DELETE FROM inventory_categories WHERE id = ?').run(row.id);
    return { deleted: true };
  }

  listProducts({ includeInactive = true, search = '', category = 'all', lowStockOnly = false } = {}) {
    const conditions = [];
    const params = [];

    if (!includeInactive) {
      conditions.push('is_active = 1');
    }
    if (category && category !== 'all') {
      conditions.push('category = ? COLLATE NOCASE');
      params.push(category);
    }
    if (lowStockOnly) {
      conditions.push('is_active = 1 AND current_stock <= min_stock');
    }
    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      conditions.push('(sku LIKE ? OR name LIKE ? OR category LIKE ? OR location LIKE ? OR supplier LIKE ?)');
      params.push(q, q, q, q, q);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return this.dbManager.getDb().prepare(`
      SELECT *,
        ROUND(current_stock * unit_price, 2) AS stock_value,
        (SELECT COUNT(*) FROM inventory_movements m WHERE m.product_id = inventory_products.id) AS movement_count
      FROM inventory_products
      ${where}
      ORDER BY is_active DESC, name COLLATE NOCASE ASC
    `).all(...params);
  }

  getSummary() {
    const db = this.dbManager.getDb();
    const row = db.prepare(`
      SELECT
        COUNT(*) AS total_products,
        COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active_products,
        COALESCE(SUM(CASE WHEN is_active = 1 THEN current_stock ELSE 0 END), 0) AS total_units,
        COALESCE(SUM(CASE WHEN is_active = 1 THEN current_stock * unit_price ELSE 0 END), 0) AS total_value,
        COALESCE(SUM(CASE WHEN is_active = 1 AND current_stock > 0 AND current_stock <= min_stock THEN 1 ELSE 0 END), 0) AS low_stock_count,
        COALESCE(SUM(CASE WHEN is_active = 1 AND current_stock <= 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_count
      FROM inventory_products
    `).get();

    const movementCount = db.prepare('SELECT COUNT(*) AS cnt FROM inventory_movements').get().cnt;
    return {
      totalProducts: Number(row.total_products || 0),
      activeProducts: Number(row.active_products || 0),
      totalUnits: round3(row.total_units || 0),
      totalValue: round2(row.total_value || 0),
      lowStockCount: Number(row.low_stock_count || 0),
      outOfStockCount: Number(row.out_of_stock_count || 0),
      movementCount: Number(movementCount || 0)
    };
  }

  saveProduct(data, performedBy = null) {
    const db = this.dbManager.getDb();
    const sku = String(data.sku || '').trim().toUpperCase();
    const name = String(data.name || '').trim();
    const category = String(data.category || 'Raw Material').trim() || 'Raw Material';
    const unit = String(data.unit || 'Pcs').trim() || 'Pcs';
    const minStock = Math.max(0, round3(data.min_stock || 0));
    const unitPrice = Math.max(0, round2(data.unit_price || 0));
    const location = String(data.location || '').trim();
    const supplier = String(data.supplier || '').trim();
    const notes = String(data.notes || '').trim();
    const isActive = data.is_active === false || data.is_active === 0 ? 0 : 1;

    if (!sku) throw new Error('Product SKU / Code is required.');
    if (!name) throw new Error('Product name is required.');
    if (!Number.isFinite(minStock) || !Number.isFinite(unitPrice)) {
      throw new Error('Minimum stock and unit price must be valid numbers.');
    }

    db.prepare('INSERT OR IGNORE INTO inventory_categories (name) VALUES (?)').run(category);

    try {
      if (data.id) {
        const id = Number(data.id);
        db.prepare(`
          UPDATE inventory_products SET
            sku = ?, name = ?, category = ?, unit = ?, min_stock = ?, unit_price = ?,
            location = ?, supplier = ?, notes = ?, is_active = ?,
            updated_at = datetime('now', 'localtime')
          WHERE id = ?
        `).run(sku, name, category, unit, minStock, unitPrice, location, supplier, notes, isActive, id);
        return db.prepare('SELECT * FROM inventory_products WHERE id = ?').get(id);
      }

      const openingStock = Math.max(0, round3(data.opening_stock || 0));
      const todayStr = new Date().toISOString().slice(0, 10);

      let newId = null;
      const tx = db.transaction(() => {
        const info = db.prepare(`
          INSERT INTO inventory_products (
            sku, name, category, unit, current_stock, min_stock, unit_price,
            location, supplier, notes, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(sku, name, category, unit, openingStock, minStock, unitPrice, location, supplier, notes, isActive);
        newId = Number(info.lastInsertRowid);

        if (openingStock > 0) {
          db.prepare(`
            INSERT INTO inventory_movements (
              product_id, movement_type, quantity, before_stock, after_stock,
              unit_price, reference_no, reason, movement_date, performed_by
            ) VALUES (?, 'IN', ?, 0, ?, ?, 'OPENING', 'Opening stock balance', ?, ?)
          `).run(newId, openingStock, openingStock, unitPrice, todayStr, performedBy || null);
        }
      });
      tx();
      return db.prepare('SELECT * FROM inventory_products WHERE id = ?').get(newId);
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint failed: inventory_products.sku')) {
        throw new Error(`Product SKU "${sku}" already exists.`);
      }
      throw err;
    }
  }

  toggleProductActive(id, isActive) {
    const db = this.dbManager.getDb();
    db.prepare(
      "UPDATE inventory_products SET is_active = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
    ).run(isActive ? 1 : 0, Number(id));
    return db.prepare('SELECT * FROM inventory_products WHERE id = ?').get(Number(id));
  }

  adjustStock(data, performedBy = null) {
    const db = this.dbManager.getDb();
    const productId = Number(data.product_id);
    const type = String(data.movement_type || 'IN').toUpperCase();
    const rawQty = Number(data.quantity);
    const reason = String(data.reason || '').trim();
    const referenceNo = String(data.reference_no || '').trim();
    const movementDate = /^\d{4}-\d{2}-\d{2}$/.test(String(data.movement_date || ''))
      ? String(data.movement_date)
      : new Date().toISOString().slice(0, 10);

    if (!productId) throw new Error('Product is required.');
    if (!['IN', 'OUT', 'ADJUST'].includes(type)) {
      throw new Error('Invalid stock movement type.');
    }
    if (!Number.isFinite(rawQty)) {
      throw new Error('Quantity must be a valid number.');
    }
    if ((type === 'IN' || type === 'OUT') && rawQty <= 0) {
      throw new Error('Quantity must be greater than zero.');
    }
    if (type === 'ADJUST' && rawQty < 0) {
      throw new Error('Adjusted stock count cannot be negative.');
    }
    if (!reason) {
      throw new Error('A reason is required for every stock transaction.');
    }

    let result = null;
    const tx = db.transaction(() => {
      const prod = db.prepare('SELECT * FROM inventory_products WHERE id = ?').get(productId);
      if (!prod) throw new Error('Product not found.');

      const beforeStock = round3(prod.current_stock);
      let afterStock;
      let loggedQty;

      if (type === 'IN') {
        loggedQty = round3(rawQty);
        afterStock = round3(beforeStock + loggedQty);
      } else if (type === 'OUT') {
        loggedQty = round3(rawQty);
        if (loggedQty > beforeStock) {
          throw new Error(`Insufficient stock for "${prod.name}". Available: ${beforeStock} ${prod.unit}.`);
        }
        afterStock = round3(beforeStock - loggedQty);
      } else {
        afterStock = round3(rawQty);
        loggedQty = round3(afterStock - beforeStock);
        if (loggedQty === 0) {
          throw new Error('New counted stock is identical to the current stock.');
        }
      }

      const unitPrice = (data.unit_price !== '' && data.unit_price != null && Number.isFinite(Number(data.unit_price)))
        ? Math.max(0, round2(data.unit_price))
        : round2(prod.unit_price);

      db.prepare(
        "UPDATE inventory_products SET current_stock = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
      ).run(afterStock, productId);

      const info = db.prepare(`
        INSERT INTO inventory_movements (
          product_id, movement_type, quantity, before_stock, after_stock,
          unit_price, reference_no, reason, movement_date, performed_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(productId, type, loggedQty, beforeStock, afterStock, unitPrice, referenceNo, reason, movementDate, performedBy || null);

      result = {
        movement: db.prepare(`
          SELECT m.*, p.sku, p.name AS product_name, p.unit, p.category, u.full_name AS performed_by_name
          FROM inventory_movements m
          JOIN inventory_products p ON p.id = m.product_id
          LEFT JOIN users u ON u.id = m.performed_by
          WHERE m.id = ?
        `).get(Number(info.lastInsertRowid)),
        product: db.prepare('SELECT * FROM inventory_products WHERE id = ?').get(productId)
      };
    });
    tx();
    return result;
  }

  listMovements({ productId = null, type = 'all', month = '', limit = 300 } = {}) {
    const conditions = [];
    const params = [];

    if (productId && productId !== 'all') {
      conditions.push('m.product_id = ?');
      params.push(Number(productId));
    }
    if (type && type !== 'all') {
      conditions.push('m.movement_type = ?');
      params.push(String(type).toUpperCase());
    }
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      conditions.push('m.movement_date LIKE ?');
      params.push(`${month}-%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(Math.min(1000, Math.max(1, Number(limit || 300))));

    return this.dbManager.getDb().prepare(`
      SELECT m.*, p.sku, p.name AS product_name, p.unit, p.category, u.full_name AS performed_by_name
      FROM inventory_movements m
      JOIN inventory_products p ON p.id = m.product_id
      LEFT JOIN users u ON u.id = m.performed_by
      ${where}
      ORDER BY m.movement_date DESC, m.id DESC
      LIMIT ?
    `).all(...params);
  }

  seedDemoInventoryIfEmpty() {
    const db = this.dbManager.getDb();
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM inventory_products').get().cnt;
    if (count > 0) return { seeded: false };

    const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
    const adminId = admin ? admin.id : null;

    const demoProducts = [
      { sku: 'RAW-001', name: 'MS Steel Rod (16mm)', category: 'Raw Material', unit: 'Kg', opening_stock: 420, min_stock: 150, unit_price: 68, location: 'Bay A - Rack 1', supplier: 'Chennai Steel Corp' },
      { sku: 'RAW-002', name: 'Aluminum Sheet (2mm)', category: 'Raw Material', unit: 'Pcs', opening_stock: 85, min_stock: 40, unit_price: 1250, location: 'Bay A - Rack 3', supplier: 'South India Metals' },
      { sku: 'CON-001', name: 'Hydraulic Oil (Grade 68)', category: 'Consumables', unit: 'Litre', opening_stock: 60, min_stock: 50, unit_price: 210, location: 'Store B - Drum Zone', supplier: 'Servo Lubricants' },
      { sku: 'SPA-001', name: 'Deep Groove Bearing 6204', category: 'Spare Parts', unit: 'Pcs', opening_stock: 18, min_stock: 25, unit_price: 195, location: 'Store C - Bin 14', supplier: 'SKF Industrial' },
      { sku: 'CON-002', name: 'CNC Carbide Insert TNMG', category: 'Consumables', unit: 'Pcs', opening_stock: 45, min_stock: 20, unit_price: 340, location: 'Tool Crib - Shelf 2', supplier: 'Sandvik Tools' },
      { sku: 'CON-003', name: 'Welding Electrode (3.15mm)', category: 'Consumables', unit: 'Box', opening_stock: 12, min_stock: 15, unit_price: 520, location: 'Store B - Shelf 4', supplier: 'Esab India' },
      { sku: 'PKG-001', name: 'Corrugated Export Box (Large)', category: 'Packaging', unit: 'Pcs', opening_stock: 260, min_stock: 100, unit_price: 48, location: 'Dispatch Area - Stack 2', supplier: 'Metro Pack Solutions' },
      { sku: 'FIN-001', name: 'Precision Shaft Assembly', category: 'Finished Goods', unit: 'Pcs', opening_stock: 34, min_stock: 10, unit_price: 2450, location: 'FG Zone - Rack 1', supplier: 'In-House Production' },
      { sku: 'CON-004', name: 'Industrial Safety Gloves', category: 'Consumables', unit: 'Set', opening_stock: 0, min_stock: 30, unit_price: 45, location: 'Safety Cabinet - 1', supplier: 'Karam Safety' },
      { sku: 'SPA-002', name: 'NBR Rubber Gasket (50mm)', category: 'Spare Parts', unit: 'Pcs', opening_stock: 140, min_stock: 50, unit_price: 28, location: 'Store C - Bin 22', supplier: 'Apex Seals' }
    ];

    const tx = db.transaction(() => {
      const insCat = db.prepare('INSERT OR IGNORE INTO inventory_categories (name) VALUES (?)');
      for (const c of DEFAULT_CATEGORIES) insCat.run(c);
      const insProd = db.prepare(`
        INSERT INTO inventory_products (sku, name, category, unit, current_stock, min_stock, unit_price, location, supplier, notes, is_active)
        VALUES (@sku, @name, @category, @unit, @opening_stock, @min_stock, @unit_price, @location, @supplier, '', 1)
      `);
      const insMov = db.prepare(`
        INSERT INTO inventory_movements (product_id, movement_type, quantity, before_stock, after_stock, unit_price, reference_no, reason, movement_date, performed_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const updStock = db.prepare('UPDATE inventory_products SET current_stock = ? WHERE id = ?');

      const idBySku = new Map();
      for (const p of demoProducts) {
        const info = insProd.run(p);
        const pid = Number(info.lastInsertRowid);
        idBySku.set(p.sku, { id: pid, stock: p.opening_stock, price: p.unit_price });
        if (p.opening_stock > 0) {
          insMov.run(pid, 'IN', p.opening_stock, 0, p.opening_stock, p.unit_price, 'OPENING', 'Opening stock balance', '2026-12-01', adminId);
        }
      }

      // Realistic December stock IN / OUT / ADJUST history
      const ops = [
        ['RAW-001', 'IN', 180, 'PO-2026-412', 'Supplier delivery received', '2026-12-05'],
        ['RAW-001', 'OUT', 95, 'ISS-104', 'Issued to CNC Machining Line', '2026-12-09'],
        ['RAW-001', 'OUT', 60, 'ISS-118', 'Issued to Turning Section', '2026-12-16'],
        ['RAW-002', 'OUT', 25, 'ISS-109', 'Issued to Sheet Fabrication', '2026-12-10'],
        ['CON-001', 'OUT', 20, 'MNT-044', 'Hydraulic press refill', '2026-12-12'],
        ['SPA-001', 'OUT', 6, 'MNT-051', 'Line 2 motor maintenance', '2026-12-14'],
        ['CON-002', 'IN', 30, 'PO-2026-428', 'Tooling replenishment', '2026-12-15'],
        ['CON-002', 'OUT', 15, 'ISS-122', 'Issued to Shift A CNC', '2026-12-18'],
        ['CON-003', 'OUT', 4, 'ISS-125', 'Welding bay consumption', '2026-12-19'],
        ['PKG-001', 'OUT', 40, 'DSP-202', 'Customer dispatch #202', '2026-12-20'],
        ['FIN-001', 'IN', 20, 'PRD-880', 'Finished batch from Assembly', '2026-12-19'],
        ['FIN-001', 'OUT', 12, 'DSP-205', 'Shipped to client order', '2026-12-21'],
        ['SPA-002', 'ADJUST', 132, 'AUD-012', 'Physical stock verification', '2026-12-21']
      ];

      for (const [sku, type, qty, ref, reason, date] of ops) {
        const entry = idBySku.get(sku);
        if (!entry) continue;
        const before = entry.stock;
        let after = before;
        let loggedQty = qty;
        if (type === 'IN') after = round3(before + qty);
        else if (type === 'OUT') after = Math.max(0, round3(before - qty));
        else { after = round3(qty); loggedQty = round3(after - before); }
        entry.stock = after;
        updStock.run(after, entry.id);
        insMov.run(entry.id, type, loggedQty, before, after, entry.price, ref, reason, date, adminId);
      }
    });
    tx();
    return { seeded: true, count: demoProducts.length };
  }
}

module.exports = { InventoryService, DEFAULT_CATEGORIES };
