'use strict';

App.registerView('inventory', {
  title: 'Inventory & Stock Maintenance',
  activeTab: 'products',
  search: '',
  category: 'all',
  lowStockOnly: false,
  histProductId: 'all',
  histType: 'all',
  histMonth: '',

  fmtQty(val, unit = '') {
    const n = Number(val || 0);
    const numStr = Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
    return unit ? `${numStr} ${unit}` : numStr;
  },

  stockStatusBadge(p) {
    if (!p.is_active) return '<span class="status-badge st-unpaid_leave">Inactive</span>';
    const cur = Number(p.current_stock || 0);
    const min = Number(p.min_stock || 0);
    if (cur <= 0) return '<span class="status-badge st-absent">Out of Stock</span>';
    if (cur <= min) return '<span class="status-badge st-missing_punch">Low Stock</span>';
    return '<span class="status-badge st-present">In Stock</span>';
  },

  movementBadge(type) {
    if (type === 'IN') return '<span class="status-badge st-present"><i class="bi bi-arrow-down-left me-1"></i>Stock IN</span>';
    if (type === 'OUT') return '<span class="status-badge st-absent"><i class="bi bi-arrow-up-right me-1"></i>Stock OUT</span>';
    return '<span class="status-badge st-holiday"><i class="bi bi-sliders me-1"></i>Adjust</span>';
  },

  async render(container) {
    const [summary, categories, products, allProducts, movements] = await Promise.all([
      API.call('getInventorySummary'),
      API.call('getInventoryCategories'),
      API.call('listInventoryProducts', {
        includeInactive: true,
        search: this.search,
        category: this.category,
        lowStockOnly: this.lowStockOnly
      }),
      API.call('listInventoryProducts', { includeInactive: true }),
      API.call('listInventoryMovements', {
        productId: this.histProductId,
        type: this.histType,
        month: this.histMonth,
        limit: 300
      })
    ]);

    const cur = App.company.currencySymbol;

    const productRows = products.map((p) => {
      const val = Number(p.stock_value != null ? p.stock_value : (Number(p.current_stock || 0) * Number(p.unit_price || 0)));
      const rowCls = !p.is_active
        ? 'opacity-50'
        : (Number(p.current_stock || 0) <= 0 ? 'table-warning' : (Number(p.current_stock || 0) <= Number(p.min_stock || 0) ? 'table-warning' : ''));

      return `
        <tr class="${rowCls}" data-prod-history="${p.id}" style="cursor:pointer;" title="Click row to view stock history">
          <td>
            <div class="d-flex align-items-center gap-1 flex-wrap">
              <strong style="color:#0f285c;">${UI.esc(p.name)}</strong>
              <span class="badge bg-light text-dark border" style="font-size:0.68rem;">${UI.esc(p.sku)}</span>
            </div>
            <div class="payroll-sub mt-1">
              ${UI.esc(p.category)}${p.location ? ` &bull; ${UI.esc(p.location)}` : ''}${p.supplier ? ` &bull; ${UI.esc(p.supplier)}` : ''}
            </div>
          </td>
          <td class="num">
            <div class="fw-bold ${Number(p.current_stock || 0) <= Number(p.min_stock || 0) ? 'text-danger' : 'text-dark'}" style="font-size:0.95rem;">
              ${UI.esc(this.fmtQty(p.current_stock, p.unit))}
            </div>
            <div class="payroll-sub">Min Level: ${UI.esc(this.fmtQty(p.min_stock, p.unit))}</div>
          </td>
          <td class="num fw-semibold">${UI.fmtMoney(p.unit_price, cur)}</td>
          <td class="num fw-bold text-primary">${UI.fmtMoney(val, cur)}</td>
          <td>${this.stockStatusBadge(p)}</td>
          <td class="text-center no-row-open">
            <div class="d-flex justify-content-center gap-1 flex-wrap">
              ${App.isAdmin() ? `
                <button type="button" class="btn btn-sm btn-success py-0 px-2 fw-semibold" style="font-size:0.75rem;" data-stock-in="${p.id}" title="Add stock (+)">
                  <i class="bi bi-plus-lg"></i> In
                </button>
                <button type="button" class="btn btn-sm btn-danger py-0 px-2 fw-semibold" style="font-size:0.75rem;" data-stock-out="${p.id}" title="Minus / issue stock (−)">
                  <i class="bi bi-dash-lg"></i> Out
                </button>
                <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" style="font-size:0.75rem;" data-stock-edit="${p.id}" title="Edit product">
                  <i class="bi bi-pencil"></i>
                </button>
              ` : ''}
              <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" style="font-size:0.75rem;" data-stock-hist="${p.id}" title="View stock history">
                <i class="bi bi-clock-history"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    const historyRows = movements.map((m) => {
      const qtyNum = Number(m.quantity || 0);
      const qtyLabel = m.movement_type === 'IN'
        ? `+${this.fmtQty(qtyNum, m.unit)}`
        : (m.movement_type === 'OUT'
          ? `-${this.fmtQty(qtyNum, m.unit)}`
          : `${qtyNum >= 0 ? '+' : ''}${this.fmtQty(qtyNum, m.unit)}`);
      const qtyCls = m.movement_type === 'IN' || (m.movement_type === 'ADJUST' && qtyNum > 0)
        ? 'text-success'
        : 'text-danger';

      return `
        <tr>
          <td>
            <div class="fw-semibold">${UI.esc(m.movement_date)}</div>
            <div class="payroll-sub">${UI.esc(m.created_at || '')}</div>
          </td>
          <td>
            <div class="d-flex align-items-center gap-1 flex-wrap">
              <strong style="color:#0f285c;">${UI.esc(m.product_name)}</strong>
              <span class="badge bg-light text-dark border" style="font-size:0.68rem;">${UI.esc(m.sku)}</span>
            </div>
            <div class="payroll-sub">${UI.esc(m.category || '')}</div>
          </td>
          <td>${this.movementBadge(m.movement_type)}</td>
          <td class="num fw-bold ${qtyCls}">${UI.esc(qtyLabel)}</td>
          <td class="num">
            <div class="fw-semibold">${UI.esc(this.fmtQty(m.before_stock))} &rarr; ${UI.esc(this.fmtQty(m.after_stock, m.unit))}</div>
            <div class="payroll-sub">Rate: ${UI.fmtMoney(m.unit_price, cur)}</div>
          </td>
          <td>
            <div class="fw-semibold" style="font-size:0.84rem;">${UI.esc(m.reason)}</div>
            <div class="payroll-sub">${m.reference_no ? `Ref: ${UI.esc(m.reference_no)} &bull; ` : ''}By: ${UI.esc(m.performed_by_name || 'System')}</div>
          </td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Total Products</div>
              <div class="stat-value">${summary.activeProducts}</div>
              <div class="small text-muted mt-1">${summary.movementCount} stock transaction(s)</div>
            </div>
            <div class="stat-icon bg-primary-subtle text-primary"><i class="bi bi-boxes"></i></div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Total Stock Value</div>
              <div class="stat-value text-success" style="font-size:1.35rem;">${UI.fmtMoney(summary.totalValue, cur)}</div>
              <div class="small text-muted mt-1">${UI.esc(this.fmtQty(summary.totalUnits))} total units</div>
            </div>
            <div class="stat-icon bg-success-subtle text-success"><i class="bi bi-currency-rupee"></i></div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Low Stock Alerts</div>
              <div class="stat-value text-warning">${summary.lowStockCount}</div>
              <div class="small text-muted mt-1">At or below minimum level</div>
            </div>
            <div class="stat-icon bg-warning-subtle text-warning"><i class="bi bi-exclamation-triangle-fill"></i></div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Out of Stock</div>
              <div class="stat-value text-danger">${summary.outOfStockCount}</div>
              <div class="small text-muted mt-1">Immediate restock required</div>
            </div>
            <div class="stat-icon bg-danger-subtle text-danger"><i class="bi bi-x-octagon-fill"></i></div>
          </div>
        </div>
      </div>

      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <ul class="nav nav-pills gap-2">
          <li class="nav-item">
            <button type="button" class="nav-link fw-semibold ${this.activeTab === 'products' ? 'active' : 'bg-white border text-dark'}" id="inv-tab-products">
              <i class="bi bi-box-seam me-1"></i> Products &amp; Stock (${products.length})
            </button>
          </li>
          <li class="nav-item">
            <button type="button" class="nav-link fw-semibold ${this.activeTab === 'history' ? 'active' : 'bg-white border text-dark'}" id="inv-tab-history">
              <i class="bi bi-clock-history me-1"></i> Stock History (${movements.length})
            </button>
          </li>
        </ul>
        ${App.isAdmin() ? `
          <div class="d-flex gap-2 flex-wrap">
            <button type="button" class="btn btn-sm btn-outline-secondary fw-semibold" id="btn-inv-categories"><i class="bi bi-tags me-1"></i> Categories</button>
            <button type="button" class="btn btn-sm btn-outline-success fw-semibold" id="btn-inv-quick-in"><i class="bi bi-plus-circle me-1"></i> Stock IN (+)</button>
            <button type="button" class="btn btn-sm btn-outline-danger fw-semibold" id="btn-inv-quick-out"><i class="bi bi-dash-circle me-1"></i> Stock OUT (&minus;)</button>
            <button type="button" class="btn btn-sm btn-primary fw-semibold" id="btn-inv-add-prod"><i class="bi bi-plus-lg me-1"></i> Add Product</button>
          </div>
        ` : ''}
      </div>

      ${this.activeTab === 'products' ? `
        <div class="card-panel">
          <div class="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div class="d-flex gap-2 flex-wrap align-items-center">
              <input type="text" class="form-control form-control-sm" id="inv-search" style="width:220px;" placeholder="Search SKU, product, supplier..." value="${UI.esc(this.search)}" />
              <select class="form-select form-select-sm" id="inv-category" style="width:175px;">
                <option value="all">All Categories</option>
                ${categories.map((c) => `<option value="${UI.esc(c)}" ${this.category === c ? 'selected' : ''}>${UI.esc(c)}</option>`).join('')}
              </select>
              <div class="form-check ms-1 mb-0">
                <input class="form-check-input" type="checkbox" id="inv-low-only" ${this.lowStockOnly ? 'checked' : ''} />
                <label class="form-check-label small fw-semibold text-danger" for="inv-low-only">Low / Out of Stock Only</label>
              </div>
            </div>
            <div class="small text-muted">Click any product row to view its complete stock ledger.</div>
          </div>
          <div class="table-responsive" style="overflow-x:hidden;">
            <table class="table table-modern table-hover payroll-table">
              <thead>
                <tr>
                  <th style="width:30%;">Product &amp; Location</th>
                  <th class="num" style="width:15%;">Current Stock</th>
                  <th class="num" style="width:12%;">Unit Price</th>
                  <th class="num" style="width:13%;">Stock Value</th>
                  <th style="width:12%;">Status</th>
                  <th class="text-center" style="width:18%;">Actions</th>
                </tr>
              </thead>
              <tbody>${productRows || '<tr><td colspan="6" class="text-center text-muted py-4">No inventory products found. Click <strong>Add Product</strong> to create one.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      ` : `
        <div class="card-panel">
          <div class="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div class="d-flex gap-2 flex-wrap align-items-center">
              <select class="form-select form-select-sm" id="inv-hist-prod" style="width:230px;">
                <option value="all">All Products</option>
                ${allProducts.map((p) => `<option value="${p.id}" ${String(this.histProductId) === String(p.id) ? 'selected' : ''}>${UI.esc(p.sku)} — ${UI.esc(p.name)}</option>`).join('')}
              </select>
              <select class="form-select form-select-sm" id="inv-hist-type" style="width:160px;">
                <option value="all" ${this.histType === 'all' ? 'selected' : ''}>All Movements</option>
                <option value="IN" ${this.histType === 'IN' ? 'selected' : ''}>Stock IN (+)</option>
                <option value="OUT" ${this.histType === 'OUT' ? 'selected' : ''}>Stock OUT (&minus;)</option>
                <option value="ADJUST" ${this.histType === 'ADJUST' ? 'selected' : ''}>Adjustment</option>
              </select>
              <input type="month" class="form-control form-control-sm" id="inv-hist-month" style="width:155px;" value="${UI.esc(this.histMonth)}" />
            </div>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="btn-inv-hist-clear">Reset Filters</button>
          </div>
          <div class="table-responsive" style="overflow-x:hidden;">
            <table class="table table-modern table-hover payroll-table">
              <thead>
                <tr>
                  <th style="width:16%;">Date &amp; Time</th>
                  <th style="width:24%;">Product</th>
                  <th style="width:12%;">Type</th>
                  <th class="num" style="width:12%;">Quantity</th>
                  <th class="num" style="width:16%;">Before &rarr; After</th>
                  <th style="width:20%;">Reason / Reference</th>
                </tr>
              </thead>
              <tbody>${historyRows || '<tr><td colspan="6" class="text-center text-muted py-4">No stock movement history recorded yet.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      `}
    `;

    // Tab switching
    container.querySelector('#inv-tab-products').addEventListener('click', () => {
      this.activeTab = 'products';
      this.render(container);
    });
    container.querySelector('#inv-tab-history').addEventListener('click', () => {
      this.activeTab = 'history';
      this.render(container);
    });

    // Global action buttons
    const catMgrBtn = container.querySelector('#btn-inv-categories');
    if (catMgrBtn) catMgrBtn.addEventListener('click', () => this.openCategoriesModal(container));
    const addBtn = container.querySelector('#btn-inv-add-prod');
    if (addBtn) addBtn.addEventListener('click', () => this.openProductModal(null, categories, container));
    const qInBtn = container.querySelector('#btn-inv-quick-in');
    if (qInBtn) qInBtn.addEventListener('click', () => this.openStockModal(allProducts[0] || null, 'IN', allProducts, container));
    const qOutBtn = container.querySelector('#btn-inv-quick-out');
    if (qOutBtn) qOutBtn.addEventListener('click', () => this.openStockModal(allProducts[0] || null, 'OUT', allProducts, container));

    // Product tab controls
    const searchEl = container.querySelector('#inv-search');
    if (searchEl) searchEl.addEventListener('change', (e) => { this.search = e.target.value; this.render(container); });
    const catEl = container.querySelector('#inv-category');
    if (catEl) catEl.addEventListener('change', (e) => { this.category = e.target.value; this.render(container); });
    const lowEl = container.querySelector('#inv-low-only');
    if (lowEl) lowEl.addEventListener('change', (e) => { this.lowStockOnly = e.target.checked; this.render(container); });

    container.querySelectorAll('tr[data-prod-history]').forEach((row) => {
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('.no-row-open, button')) return;
        const p = allProducts.find((x) => x.id === Number(row.getAttribute('data-prod-history')));
        if (p) this.openProductHistoryModal(p, container);
      });
    });

    container.querySelectorAll('[data-stock-in]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const p = allProducts.find((x) => x.id === Number(btn.getAttribute('data-stock-in')));
        if (p) this.openStockModal(p, 'IN', allProducts, container);
      });
    });

    container.querySelectorAll('[data-stock-out]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const p = allProducts.find((x) => x.id === Number(btn.getAttribute('data-stock-out')));
        if (p) this.openStockModal(p, 'OUT', allProducts, container);
      });
    });

    container.querySelectorAll('[data-stock-edit]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const p = allProducts.find((x) => x.id === Number(btn.getAttribute('data-stock-edit')));
        if (p) this.openProductModal(p, categories, container);
      });
    });

    container.querySelectorAll('[data-stock-hist]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const p = allProducts.find((x) => x.id === Number(btn.getAttribute('data-stock-hist')));
        if (p) this.openProductHistoryModal(p, container);
      });
    });

    // History tab controls
    const hpEl = container.querySelector('#inv-hist-prod');
    if (hpEl) hpEl.addEventListener('change', (e) => { this.histProductId = e.target.value; this.render(container); });
    const htEl = container.querySelector('#inv-hist-type');
    if (htEl) htEl.addEventListener('change', (e) => { this.histType = e.target.value; this.render(container); });
    const hmEl = container.querySelector('#inv-hist-month');
    if (hmEl) hmEl.addEventListener('change', (e) => { this.histMonth = e.target.value; this.render(container); });
    const clearBtn = container.querySelector('#btn-inv-hist-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        this.histProductId = 'all';
        this.histType = 'all';
        this.histMonth = '';
        this.render(container);
      });
    }
  },

  async openCategoriesModal(container) {
    const items = await API.call('listInventoryCategories');
    const rowsHtml = items.map((item) => `
      <tr>
        <td class="fw-semibold">${UI.esc(item.name)}</td>
        <td class="num text-muted">${item.product_count} product(s)</td>
        <td class="text-end">
          <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" data-del-inv-cat="${item.id}" ${item.product_count > 0 ? 'disabled title="Assigned to products"' : ''}>
            <i class="bi bi-trash"></i>
          </button>
        </td>
      </tr>
    `).join('');

    const bodyHtml = `
      <form id="inv-cat-add-form" class="input-group input-group-sm mb-3">
        <input type="text" class="form-control" id="inv-cat-new-name" placeholder="e.g. Fasteners / Electrical / Chemicals" required />
        <button class="btn btn-primary" type="submit"><i class="bi bi-plus-lg me-1"></i> Add Category</button>
      </form>
      <div class="table-responsive border rounded" style="max-height: 300px; overflow-y: auto;">
        <table class="table table-modern">
          <thead><tr><th>Name</th><th class="num">Assigned</th><th></th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="3" class="text-center text-muted py-3">None added yet.</td></tr>'}</tbody>
        </table>
      </div>
    `;

    const modalEl = UI.showModal({
      title: 'Manage Inventory Categories',
      size: 'modal-md',
      bodyHtml,
      footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Done</button>`
    });

    modalEl.querySelector('#inv-cat-add-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const name = modalEl.querySelector('#inv-cat-new-name').value.trim();
      if (!name) return;
      try {
        await API.call('addInventoryCategory', name);
        UI.toast(`Category "${name}" added.`);
        await this.render(container);
        this.openCategoriesModal(container);
      } catch (err) { UI.toast(err.message, 'danger'); }
    });

    modalEl.querySelectorAll('[data-del-inv-cat]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await API.call('deleteInventoryCategory', Number(btn.getAttribute('data-del-inv-cat')));
          UI.toast('Category deleted.');
          await this.render(container);
          this.openCategoriesModal(container);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    });
  },

  openProductModal(product, categories, container) {
    const p = product || {
      sku: '', name: '', category: categories[0] || 'Raw Material', unit: 'Pcs',
      current_stock: 0, min_stock: 10, unit_price: 0,
      location: '', supplier: '', notes: '', is_active: 1
    };
    const cur = App.company.currencySymbol;
    const units = ['Pcs', 'Kg', 'Gram', 'Litre', 'Meter', 'Box', 'Set', 'Roll', 'Pack'];

    const bodyHtml = `
      <form id="inv-prod-form" class="row g-3">
        <div class="col-md-4">
          <label class="form-label fw-semibold">SKU / Product Code *</label>
          <input class="form-control text-uppercase" name="sku" value="${UI.esc(p.sku)}" placeholder="RAW-005" required />
        </div>
        <div class="col-md-8">
          <label class="form-label fw-semibold">Product Name *</label>
          <input class="form-control" name="name" value="${UI.esc(p.name)}" placeholder="e.g. Stainless Steel Bolt M8" required />
        </div>
        <div class="col-md-4">
          <label class="form-label fw-semibold">Category *</label>
          <div class="input-group">
            <select class="form-select" name="category" id="inv-prod-cat-select" required>
              ${categories.map((c) => `<option value="${UI.esc(c)}" ${String(p.category || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}>${UI.esc(c)}</option>`).join('')}
              ${(p.category && !categories.some((c) => c.toLowerCase() === String(p.category).toLowerCase())) ? `<option value="${UI.esc(p.category)}" selected>${UI.esc(p.category)}</option>` : ''}
            </select>
            <button type="button" class="btn btn-outline-primary" id="btn-quick-add-inv-cat" title="Add category"><i class="bi bi-plus-lg"></i></button>
          </div>
          <div class="input-group mt-2 d-none" id="quick-inv-cat-box">
            <input type="text" class="form-control" id="quick-inv-cat-input" placeholder="New category name" />
            <button type="button" class="btn btn-success" id="quick-inv-cat-save"><i class="bi bi-check-lg"></i></button>
            <button type="button" class="btn btn-outline-secondary" id="quick-inv-cat-cancel"><i class="bi bi-x-lg"></i></button>
          </div>
        </div>
        <div class="col-md-4">
          <label class="form-label fw-semibold">Unit *</label>
          <select class="form-select" name="unit">
            ${units.map((u) => `<option value="${u}" ${p.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
          </select>
        </div>
        <div class="col-md-4">
          <label class="form-label fw-semibold">Unit Price (${UI.esc(cur)})</label>
          <input type="number" step="0.01" min="0" class="form-control" name="unit_price" value="${UI.esc(p.unit_price)}" />
        </div>
        ${!product ? `
          <div class="col-md-4">
            <label class="form-label fw-semibold">Opening Stock</label>
            <input type="number" step="0.001" min="0" class="form-control" name="opening_stock" value="0" />
          </div>
        ` : `
          <div class="col-md-4">
            <label class="form-label fw-semibold">Current Stock (read-only)</label>
            <input class="form-control bg-light" value="${UI.esc(this.fmtQty(p.current_stock, p.unit))}" disabled />
          </div>
        `}
        <div class="col-md-4">
          <label class="form-label fw-semibold">Minimum Stock Alert Level</label>
          <input type="number" step="0.001" min="0" class="form-control" name="min_stock" value="${UI.esc(p.min_stock)}" />
        </div>
        <div class="col-md-4 d-flex align-items-end pb-2">
          <div class="form-check form-switch mb-0">
            <input class="form-check-input" type="checkbox" id="inv-prod-active" ${p.is_active ? 'checked' : ''} />
            <label class="form-check-label fw-semibold" for="inv-prod-active">Active Product</label>
          </div>
        </div>
        <div class="col-md-6">
          <label class="form-label fw-semibold">Storage Location / Rack</label>
          <input class="form-control" name="location" value="${UI.esc(p.location || '')}" placeholder="e.g. Store A - Rack 2" />
        </div>
        <div class="col-md-6">
          <label class="form-label fw-semibold">Supplier / Vendor</label>
          <input class="form-control" name="supplier" value="${UI.esc(p.supplier || '')}" placeholder="e.g. Chennai Steel Corp" />
        </div>
        <div class="col-12">
          <label class="form-label fw-semibold">Notes</label>
          <input class="form-control" name="notes" value="${UI.esc(p.notes || '')}" placeholder="Optional specification or remarks" />
        </div>
      </form>
    `;

    const modalEl = UI.showModal({
      title: product ? `Edit Product — ${p.sku}` : 'Add New Inventory Product',
      size: 'modal-lg',
      bodyHtml,
      footerHtml: `
        <button class="btn btn-secondary px-4" data-bs-dismiss="modal">Cancel</button>
        <button class="btn btn-primary px-4 fw-semibold" id="inv-prod-save"><i class="bi bi-check-lg me-1"></i> Save Product</button>
      `
    });

    const catToggle = modalEl.querySelector('#btn-quick-add-inv-cat');
    const catBox = modalEl.querySelector('#quick-inv-cat-box');
    const catInput = modalEl.querySelector('#quick-inv-cat-input');
    const catSave = modalEl.querySelector('#quick-inv-cat-save');
    const catCancel = modalEl.querySelector('#quick-inv-cat-cancel');
    const catSel = modalEl.querySelector('#inv-prod-cat-select');
    const closeCatBox = () => { catBox.classList.add('d-none'); catInput.value = ''; };
    const doSaveCat = async () => {
      const name = catInput.value.trim();
      if (!name) { catInput.focus(); return; }
      catSave.disabled = true;
      try {
        const added = await API.call('addInventoryCategory', name);
        const opt = document.createElement('option');
        opt.value = added.name;
        opt.textContent = added.name;
        opt.selected = true;
        catSel.appendChild(opt);
        if (!categories.includes(added.name)) categories.push(added.name);
        UI.toast(`Category "${added.name}" added.`);
        closeCatBox();
      } catch (err) { UI.toast(err.message, 'danger'); }
      finally { catSave.disabled = false; }
    };
    catToggle.addEventListener('click', () => { catBox.classList.toggle('d-none'); if (!catBox.classList.contains('d-none')) catInput.focus(); });
    catSave.addEventListener('click', doSaveCat);
    catCancel.addEventListener('click', closeCatBox);
    catInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); doSaveCat(); }
      if (ev.key === 'Escape') { ev.preventDefault(); closeCatBox(); }
    });

    modalEl.querySelector('#inv-prod-save').addEventListener('click', async () => {
      const form = modalEl.querySelector('#inv-prod-form');
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const payload = {
        ...Object.fromEntries(fd.entries()),
        id: product ? product.id : undefined,
        is_active: form.querySelector('#inv-prod-active').checked
      };
      try {
        await API.call('saveInventoryProduct', payload);
        UI.hideModal();
        UI.toast(product ? 'Product updated.' : 'Product added to inventory.');
        this.render(container);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });
  },

  openStockModal(product, defaultType, allProducts, container) {
    const activeProducts = (allProducts || []).filter((x) => x.is_active);
    if (activeProducts.length === 0) {
      UI.toast('Please add an active product first.', 'warning');
      return;
    }
    const initialProd = (product && activeProducts.some((x) => Number(x.id) === Number(product.id)))
      ? activeProducts.find((x) => Number(x.id) === Number(product.id))
      : activeProducts[0];
    const formatProdLabel = (x) => `${x.sku} — ${x.name} (${this.fmtQty(x.current_stock, x.unit)})`;
    const cur = App.company.currencySymbol;

    const bodyHtml = `
      <form id="inv-stock-form" class="row g-3">
        <div class="col-12">
          <label class="form-label fw-semibold">Product * <span class="text-muted fw-normal small">(Click dropdown &amp; type SKU, name, or category to search)</span></label>
          <input type="hidden" name="product_id" id="inv-stk-prod" value="${initialProd.id}" />
          <div class="sc-combo" id="inv-stk-combo">
            <div class="sc-combo-input-wrap">
              <input type="text" class="form-control sc-combo-input fw-semibold" id="inv-stk-search" autocomplete="off"
                placeholder="Search product by SKU, name, or category..."
                value="${UI.esc(formatProdLabel(initialProd))}" />
              <div class="sc-combo-actions">
                <button type="button" class="sc-combo-clear" id="inv-stk-clear" title="Clear &amp; search"><i class="bi bi-x-lg"></i></button>
                <button type="button" class="sc-combo-toggle" id="inv-stk-toggle" title="Open product list"><i class="bi bi-chevron-down"></i></button>
              </div>
            </div>
            <div class="sc-combo-menu d-none" id="inv-stk-menu"></div>
          </div>
        </div>
        <div class="col-md-6">
          <label class="form-label fw-semibold">Transaction Type *</label>
          <select class="form-select fw-semibold" name="movement_type" id="inv-stk-type">
            <option value="IN" ${defaultType === 'IN' ? 'selected' : ''}>Stock IN (Add Quantity +)</option>
            <option value="OUT" ${defaultType === 'OUT' ? 'selected' : ''}>Stock OUT (Deduct Quantity &minus;)</option>
            <option value="ADJUST" ${defaultType === 'ADJUST' ? 'selected' : ''}>Stock Audit / Set Exact Count</option>
          </select>
        </div>
        <div class="col-md-6">
          <label class="form-label fw-semibold">Date *</label>
          <input type="date" class="form-control" name="movement_date" value="${UI.today()}" required />
        </div>
        <div class="col-md-6">
          <label class="form-label fw-semibold" id="inv-stk-qty-label">Quantity *</label>
          <input type="number" step="0.001" min="0" class="form-control fw-bold" name="quantity" id="inv-stk-qty" placeholder="Enter quantity" required />
        </div>
        <div class="col-md-6">
          <label class="form-label fw-semibold">Reference / PO / Issue No</label>
          <input class="form-control" name="reference_no" placeholder="e.g. PO-2026-450 / ISS-130" />
        </div>
        <div class="col-12">
          <div class="p-3 rounded border fw-semibold" id="inv-stk-preview" style="background:#f8fafc;"></div>
        </div>
        <div class="col-md-8">
          <label class="form-label fw-semibold">Reason / Remarks *</label>
          <input class="form-control" name="reason" placeholder="e.g. Purchase received / Issued to Assembly Line" required />
        </div>
        <div class="col-md-4">
          <label class="form-label fw-semibold">Unit Rate (${UI.esc(cur)})</label>
          <input type="number" step="0.01" min="0" class="form-control" name="unit_price" id="inv-stk-price" placeholder="Optional" />
        </div>
      </form>
    `;

    const modalEl = UI.showModal({
      title: defaultType === 'OUT' ? 'Stock OUT — Deduct Inventory' : (defaultType === 'ADJUST' ? 'Stock Adjustment / Audit' : 'Stock IN — Add Inventory'),
      size: 'modal-lg',
      bodyHtml,
      footerHtml: `
        <button class="btn btn-secondary px-4" data-bs-dismiss="modal">Cancel</button>
        <button class="btn btn-primary px-4 fw-semibold" id="inv-stk-save"><i class="bi bi-check-lg me-1"></i> Save Transaction</button>
      `
    });

    const prodHidden = modalEl.querySelector('#inv-stk-prod');
    const comboWrap = modalEl.querySelector('#inv-stk-combo');
    const searchInput = modalEl.querySelector('#inv-stk-search');
    const clearBtn = modalEl.querySelector('#inv-stk-clear');
    const toggleBtn = modalEl.querySelector('#inv-stk-toggle');
    const menuEl = modalEl.querySelector('#inv-stk-menu');
    const typeSel = modalEl.querySelector('#inv-stk-type');
    const qtyInput = modalEl.querySelector('#inv-stk-qty');
    const qtyLabel = modalEl.querySelector('#inv-stk-qty-label');
    const preview = modalEl.querySelector('#inv-stk-preview');
    const priceInput = modalEl.querySelector('#inv-stk-price');
    const saveBtn = modalEl.querySelector('#inv-stk-save');

    let selectedProduct = initialProd;
    let filteredList = [...activeProducts];
    let highlightIdx = -1;

    const updatePreview = () => {
      const prod = selectedProduct;
      if (!prod) {
        preview.style.background = '#fff7ed';
        preview.style.borderColor = '#fdba74';
        preview.innerHTML = '<span class="text-warning-emphasis"><i class="bi bi-search me-1"></i>Please select a product from the dropdown list above.</span>';
        return;
      }
      const before = Number(prod.current_stock || 0);
      const qty = Number(qtyInput.value || 0);
      const t = typeSel.value;
      priceInput.placeholder = String(prod.unit_price || 0);

      if (t === 'IN') qtyLabel.textContent = `Quantity to Add (${prod.unit}) *`;
      else if (t === 'OUT') qtyLabel.textContent = `Quantity to Deduct (${prod.unit}) *`;
      else qtyLabel.textContent = `New Counted Stock (${prod.unit}) *`;

      const after = t === 'IN' ? before + qty : (t === 'OUT' ? before - qty : qty);
      const invalid = t === 'OUT' && qty > before;

      saveBtn.className = `btn px-4 fw-semibold btn-${t === 'IN' ? 'success' : (t === 'OUT' ? 'danger' : 'primary')}`;
      preview.style.background = invalid ? '#fef2f2' : '#eff6ff';
      preview.style.borderColor = invalid ? '#fecaca' : '#bfdbfe';
      preview.innerHTML = invalid
        ? `<span class="text-danger"><i class="bi bi-exclamation-triangle-fill me-1"></i>Insufficient stock! Available: <strong>${UI.esc(this.fmtQty(before, prod.unit))}</strong></span>`
        : `<div class="d-flex justify-content-between align-items-center">
            <span>Current: <strong>${UI.esc(this.fmtQty(before, prod.unit))}</strong></span>
            <i class="bi bi-arrow-right text-primary"></i>
            <span>New Stock: <strong class="text-primary">${UI.esc(this.fmtQty(Math.max(0, after), prod.unit))}</strong></span>
          </div>`;
    };

    const renderMenu = (query = '') => {
      const q = String(query || '').trim().toLowerCase();
      filteredList = q
        ? activeProducts.filter((x) => `${x.sku} ${x.name} ${x.category} ${x.location || ''} ${x.supplier || ''}`.toLowerCase().includes(q))
        : [...activeProducts];

      if (filteredList.length === 0) {
        menuEl.innerHTML = '<div class="sc-combo-empty"><i class="bi bi-search me-1"></i>No matching products found.</div>';
        highlightIdx = -1;
        return;
      }

      menuEl.innerHTML = filteredList.map((x, idx) => {
        const isSel = selectedProduct && Number(x.id) === Number(selectedProduct.id);
        const isLow = Number(x.current_stock || 0) <= Number(x.min_stock || 0);
        return `
          <button type="button" class="sc-combo-item ${isSel ? 'selected' : ''} ${idx === highlightIdx ? 'active' : ''}" data-pick-prod="${x.id}">
            <div>
              <div>
                <span class="badge bg-light text-dark border me-1" style="font-size:0.75rem;">${UI.esc(x.sku)}</span>
                <strong style="color:#0f285c;">${UI.esc(x.name)}</strong>
              </div>
              <div class="small text-muted">${UI.esc(x.category)}${x.location ? ` &bull; ${UI.esc(x.location)}` : ''}</div>
            </div>
            <div class="text-end text-nowrap">
              <div class="fw-bold ${isLow ? 'text-danger' : 'text-success'}">${UI.esc(this.fmtQty(x.current_stock, x.unit))}</div>
              <div class="small text-muted">${UI.fmtMoney(x.unit_price, cur)}/${UI.esc(x.unit)}</div>
            </div>
          </button>
        `;
      }).join('');

      menuEl.querySelectorAll('[data-pick-prod]').forEach((btn) => {
        btn.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          const picked = activeProducts.find((x) => Number(x.id) === Number(btn.getAttribute('data-pick-prod')));
          if (picked) selectProduct(picked);
        });
      });
    };

    const openMenu = (showAll = false) => {
      const q = showAll ? '' : (selectedProduct && searchInput.value === formatProdLabel(selectedProduct) ? '' : searchInput.value);
      highlightIdx = -1;
      renderMenu(q);
      menuEl.classList.remove('d-none');
    };

    const closeMenu = () => {
      menuEl.classList.add('d-none');
      if (selectedProduct) searchInput.value = formatProdLabel(selectedProduct);
    };

    const selectProduct = (prod) => {
      selectedProduct = prod;
      prodHidden.value = String(prod.id);
      searchInput.value = formatProdLabel(prod);
      menuEl.classList.add('d-none');
      updatePreview();
    };

    searchInput.addEventListener('focus', () => {
      searchInput.select();
      openMenu(true);
    });
    searchInput.addEventListener('click', () => openMenu(false));
    searchInput.addEventListener('input', () => {
      selectedProduct = null;
      prodHidden.value = '';
      highlightIdx = 0;
      renderMenu(searchInput.value);
      menuEl.classList.remove('d-none');
      updatePreview();
    });
    searchInput.addEventListener('keydown', (ev) => {
      if (menuEl.classList.contains('d-none') && (ev.key === 'ArrowDown' || ev.key === 'Enter')) {
        ev.preventDefault();
        openMenu(false);
        return;
      }
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (filteredList.length) {
          highlightIdx = (highlightIdx + 1) % filteredList.length;
          renderMenu(searchInput.value === (selectedProduct ? formatProdLabel(selectedProduct) : '') ? '' : searchInput.value);
          const activeItem = menuEl.querySelector('.sc-combo-item.active');
          if (activeItem && activeItem.scrollIntoView) activeItem.scrollIntoView({ block: 'nearest' });
        }
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (filteredList.length) {
          highlightIdx = (highlightIdx - 1 + filteredList.length) % filteredList.length;
          renderMenu(searchInput.value === (selectedProduct ? formatProdLabel(selectedProduct) : '') ? '' : searchInput.value);
          const activeItem = menuEl.querySelector('.sc-combo-item.active');
          if (activeItem && activeItem.scrollIntoView) activeItem.scrollIntoView({ block: 'nearest' });
        }
      } else if (ev.key === 'Enter') {
        if (!menuEl.classList.contains('d-none')) {
          ev.preventDefault();
          const pick = filteredList[highlightIdx >= 0 ? highlightIdx : 0];
          if (pick) selectProduct(pick);
        }
      } else if (ev.key === 'Escape') {
        if (!menuEl.classList.contains('d-none')) {
          ev.stopPropagation();
          closeMenu();
        }
      }
    });

    clearBtn.addEventListener('click', () => {
      selectedProduct = null;
      prodHidden.value = '';
      searchInput.value = '';
      searchInput.focus();
      openMenu(true);
      updatePreview();
    });

    toggleBtn.addEventListener('click', () => {
      if (menuEl.classList.contains('d-none')) {
        searchInput.focus();
        openMenu(true);
      } else {
        closeMenu();
      }
    });

    const onOutsideClick = (ev) => {
      if (!comboWrap.contains(ev.target)) {
        closeMenu();
      }
    };
    modalEl.addEventListener('click', onOutsideClick);
    modalEl.addEventListener('hidden.bs.modal', () => modalEl.removeEventListener('click', onOutsideClick), { once: true });

    typeSel.addEventListener('change', updatePreview);
    qtyInput.addEventListener('input', updatePreview);
    updatePreview();

    saveBtn.addEventListener('click', async () => {
      if (!prodHidden.value) {
        UI.toast('Please select a product from the search dropdown.', 'warning');
        searchInput.focus();
        openMenu(false);
        return;
      }
      const form = modalEl.querySelector('#inv-stock-form');
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      try {
        await API.call('adjustInventoryStock', Object.fromEntries(fd.entries()));
        UI.hideModal();
        UI.toast('Stock transaction recorded successfully.');
        this.render(container);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });
  },

  async openProductHistoryModal(product, container) {
    const movements = await API.call('listInventoryMovements', { productId: product.id, limit: 200 });
    const cur = App.company.currencySymbol;
    const rowsHtml = movements.map((m) => {
      const qtyNum = Number(m.quantity || 0);
      const qtyLabel = m.movement_type === 'IN'
        ? `+${this.fmtQty(qtyNum, m.unit)}`
        : (m.movement_type === 'OUT' ? `-${this.fmtQty(qtyNum, m.unit)}` : `${qtyNum >= 0 ? '+' : ''}${this.fmtQty(qtyNum, m.unit)}`);
      const qtyCls = m.movement_type === 'IN' || (m.movement_type === 'ADJUST' && qtyNum > 0) ? 'text-success' : 'text-danger';
      return `
        <tr>
          <td class="text-nowrap fw-semibold">${UI.esc(m.movement_date)}</td>
          <td>${this.movementBadge(m.movement_type)}</td>
          <td class="num fw-bold ${qtyCls}">${UI.esc(qtyLabel)}</td>
          <td class="num">${UI.esc(this.fmtQty(m.before_stock))} &rarr; <strong>${UI.esc(this.fmtQty(m.after_stock, m.unit))}</strong></td>
          <td>${UI.esc(m.reference_no || '-')}</td>
          <td>${UI.esc(m.reason)}</td>
          <td class="small text-muted">${UI.esc(m.performed_by_name || 'System')}</td>
        </tr>
      `;
    }).join('');

    const bodyHtml = `
      <div class="p-3 rounded border mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2" style="background:#f8fafc;">
        <div>
          <h5 class="mb-0 fw-bold" style="color:#0f285c;">${UI.esc(product.name)} <span class="badge bg-primary ms-1">${UI.esc(product.sku)}</span></h5>
          <div class="small text-muted mt-1">${UI.esc(product.category)} &bull; Location: ${UI.esc(product.location || '-')} &bull; Supplier: ${UI.esc(product.supplier || '-')}</div>
        </div>
        <div class="text-end">
          <div class="fw-bold fs-5">${UI.esc(this.fmtQty(product.current_stock, product.unit))}</div>
          <div class="small text-muted">Value: <strong>${UI.fmtMoney(Number(product.current_stock || 0) * Number(product.unit_price || 0), cur)}</strong></div>
        </div>
      </div>
      <div class="table-responsive border rounded" style="max-height:46vh;overflow-y:auto;">
        <table class="table table-modern">
          <thead style="position:sticky;top:0;z-index:2;">
            <tr><th>Date</th><th>Type</th><th class="num">Qty Change</th><th class="num">Before &rarr; After</th><th>Reference</th><th>Reason</th><th>By</th></tr>
          </thead>
          <tbody>${rowsHtml || '<tr><td colspan="7" class="text-center text-muted py-4">No movements recorded yet.</td></tr>'}</tbody>
        </table>
      </div>
    `;

    const modalEl = UI.showModal({
      title: `Stock Ledger — ${product.sku}`,
      size: 'modal-xl',
      bodyHtml,
      footerHtml: `
        ${App.isAdmin() ? `
          <button type="button" class="btn btn-success px-3 fw-semibold" id="ph-add-in"><i class="bi bi-plus-lg me-1"></i> Stock IN</button>
          <button type="button" class="btn btn-danger px-3 fw-semibold" id="ph-add-out"><i class="bi bi-dash-lg me-1"></i> Stock OUT</button>
        ` : ''}
        <button type="button" class="btn btn-secondary px-4" data-bs-dismiss="modal">Close</button>
      `
    });

    const addIn = modalEl.querySelector('#ph-add-in');
    if (addIn) addIn.addEventListener('click', () => this.openStockModal(product, 'IN', [product], container));
    const addOut = modalEl.querySelector('#ph-add-out');
    if (addOut) addOut.addEventListener('click', () => this.openStockModal(product, 'OUT', [product], container));
  }
});
