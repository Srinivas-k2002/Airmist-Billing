const COMPANY = {
  name: 'Airmist Cooling Solution',
  address: '18, Sathya Street, Venkatapuram, Coimbatore - 641025',
  phone: '9025121935',
  email: 'airmistcooling@gmail.com'
};
const PAYMENT_TERMS = 'Full payment is required; prices are non-negotiable. Please feel free to contact us if you have any questions.';
const STORAGE_KEY = 'airmist-billing-documents-v1';
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const todayISO = new Date().toISOString().slice(0, 10);
let documents = loadDocuments();
let toastTimer;
let editorType = 'quote';
let editingDocumentId = null;

function loadDocuments() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error('Saved billing data is not a list.');
    return parsed;
  } catch (error) {
    console.error('Unable to read saved billing data.', error);
    return [];
  }
}

function persistDocuments() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(documents));
  } catch (error) {
    console.error('Unable to save billing data.', error);
    showToast('Could not save your data in this browser. Check available storage.');
    throw error;
  }
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
}

function formatMoney(value) {
  return rupees.format(Number(value) || 0);
}

function getTotals(items, taxRate) {
  const subtotal = items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.rate), 0);
  const tax = subtotal * Number(taxRate || 0) / 100;
  return { subtotal, tax, total: subtotal + tax };
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3500);
}

function switchView(viewName) {
  const viewId = viewName === 'invoice-editor' ? 'quote-editor' : viewName;
  document.querySelectorAll('.view').forEach(view => view.classList.toggle('active', view.id === `${viewId}-view`));
  document.querySelectorAll('.nav-link').forEach(link => link.classList.toggle('active', link.dataset.view === (viewName === 'invoice-editor' ? 'invoices' : viewName)));
  const labels = { dashboard: 'Overview', quotes: 'Quotes', invoices: 'Billing', customers: 'Customers', 'quote-editor': 'New quote', 'invoice-editor': 'New bill' };
  document.getElementById('current-section').textContent = labels[viewName] || 'Overview';
  if (viewName === 'quote-editor' || viewName === 'invoice-editor') resetQuoteForm(viewName === 'invoice-editor' ? 'invoice' : 'quote');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function getNextId(type) {
  const prefix = type === 'quote' ? 'Q' : 'INV';
  const count = documents.filter(document => document.id.startsWith(`${prefix}-`)).length + 1;
  return `${prefix}-${new Date().getFullYear()}-${String(count).padStart(3, '0')}`;
}

function render() {
  const quotes = documents.filter(document => document.type === 'quote').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const invoices = documents.filter(document => document.type === 'invoice').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const customers = getCustomers();
  const outstanding = invoices.filter(invoice => invoice.paymentStatus !== 'Paid').reduce((sum, invoice) => sum + invoice.total, 0);

  document.getElementById('metric-quotes').textContent = quotes.length;
  document.getElementById('metric-invoices').textContent = invoices.length;
  document.getElementById('metric-outstanding').textContent = formatMoney(outstanding);
  document.getElementById('metric-customers').textContent = customers.length;
  document.getElementById('quote-nav-count').textContent = quotes.length;
  document.getElementById('invoice-nav-count').textContent = invoices.length;
  document.getElementById('quotes-count').textContent = quotes.length;
  document.getElementById('invoices-count').textContent = invoices.length;
  document.getElementById('customers-count').textContent = customers.length;
  renderQuotes(quotes);
  renderInvoices(invoices);
  renderCustomers(customers);
  renderRecent([...quotes, ...invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5));
}

function renderQuotes(quotes) {
  const query = document.getElementById('quote-search').value.trim().toLowerCase();
  const matching = quotes.filter(quote => `${quote.id} ${quote.customerName}`.toLowerCase().includes(query));
  document.getElementById('quotes-table').innerHTML = matching.map(quote => `
    <tr class="clickable-row" data-preview-id="${escapeHTML(quote.id)}" tabindex="0" aria-label="View quote ${escapeHTML(quote.id)}">
      <td>${escapeHTML(quote.id)}</td><td>${escapeHTML(quote.customerName)}</td><td>${formatDate(quote.quoteDate)}</td>
      <td>${formatMoney(quote.total)}</td><td><span class="status-pill status-${quote.convertedTo ? 'converted' : 'draft'}">${quote.convertedTo ? 'Converted' : 'Draft'}</span></td>
      <td><div class="actions-cell">
        <button class="table-action" data-action="share-customer" data-id="${escapeHTML(quote.id)}">Share</button>
        <button class="table-action" data-action="share-company" data-id="${escapeHTML(quote.id)}">Notify</button>
        <button class="table-action" data-action="edit" data-id="${escapeHTML(quote.id)}">Edit</button>
        ${quote.convertedTo
          ? '<button class="table-action" disabled>Invoiced</button>'
          : `<button class="table-action convert-action" data-action="convert" data-id="${escapeHTML(quote.id)}">Convert</button>`}
      </div></td>
    </tr>`).join('');
  document.getElementById('quotes-table').parentElement.hidden = matching.length === 0;
  const empty = document.getElementById('quotes-empty');
  empty.hidden = matching.length > 0;
  empty.innerHTML = quotes.length
    ? '<span class="empty-icon">⌕</span><strong>No quotes found</strong><p>Try a different search.</p>'
    : '<span class="empty-icon">▤</span><strong>No quotes yet</strong><p>Create your first quote to get started.</p><button class="button button-primary button-small" data-action="new-quote">Create quote</button>';
}

function renderInvoices(invoices) {
  const query = document.getElementById('invoice-search').value.trim().toLowerCase();
  const matching = invoices.filter(invoice => `${invoice.id} ${invoice.customerName}`.toLowerCase().includes(query));
  document.getElementById('invoices-table').innerHTML = matching.map(invoice => `
    <tr class="clickable-row" data-preview-id="${escapeHTML(invoice.id)}" tabindex="0" aria-label="View invoice ${escapeHTML(invoice.id)}">
      <td>${escapeHTML(invoice.id)}</td><td>${escapeHTML(invoice.customerName)}</td><td>${formatDate(invoice.quoteDate)}</td>
      <td>${formatMoney(invoice.total)}</td><td><span class="status-pill status-${invoice.paymentStatus.toLowerCase()}">${escapeHTML(invoice.paymentStatus)}</span></td>
      <td><div class="actions-cell">
        <button class="table-action" data-action="edit" data-id="${escapeHTML(invoice.id)}">Edit</button>
        <button class="table-action" data-action="share-customer" data-id="${escapeHTML(invoice.id)}">Share</button>
        <button class="table-action" data-action="toggle-payment" data-id="${escapeHTML(invoice.id)}">${invoice.paymentStatus === 'Paid' ? 'Mark unpaid' : 'Mark paid'}</button>
      </div></td>
    </tr>`).join('');
  document.getElementById('invoices-table').parentElement.hidden = matching.length === 0;
  const empty = document.getElementById('invoices-empty');
  empty.hidden = matching.length > 0;
  empty.innerHTML = invoices.length
    ? '<span class="empty-icon">⌕</span><strong>No invoices found</strong><p>Try a different search.</p>'
    : '<span class="empty-icon">▧</span><strong>No invoices yet</strong><p>Convert a quote to create your first invoice.</p><button class="button button-secondary button-small" data-view="quotes">View quotes</button>';
}

function getCustomers() {
  const customerMap = new Map();
  documents.forEach(document => {
    const key = document.customerEmail?.toLowerCase() || document.customerName.trim().toLowerCase();
    const existing = customerMap.get(key) || {
      name: document.customerName,
      email: document.customerEmail,
      phone: document.customerPhone,
      documents: 0,
      billed: 0
    };
    existing.documents += 1;
    if (document.type === 'invoice') existing.billed += document.total;
    customerMap.set(key, existing);
  });
  return [...customerMap.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function renderCustomers(customers) {
  const query = document.getElementById('customer-search').value.trim().toLowerCase();
  const matching = customers.filter(customer => `${customer.name} ${customer.email} ${customer.phone}`.toLowerCase().includes(query));
  document.getElementById('customers-table').innerHTML = matching.map(customer => `
    <tr><td>${escapeHTML(customer.name)}</td><td>${escapeHTML(customer.email || '—')}</td><td>${escapeHTML(customer.phone || '—')}</td><td>${customer.documents}</td><td>${formatMoney(customer.billed)}</td></tr>`).join('');
  document.getElementById('customers-table').parentElement.hidden = matching.length === 0;
  const empty = document.getElementById('customers-empty');
  empty.hidden = matching.length > 0;
  empty.innerHTML = customers.length
    ? '<span class="empty-icon">⌕</span><strong>No customers found</strong><p>Try a different search.</p>'
    : '<span class="empty-icon">♙</span><strong>No customers yet</strong><p>Add a customer when you create a quote.</p><button class="button button-primary button-small" data-action="new-quote">Create quote</button>';
}

function renderRecent(items) {
  const target = document.getElementById('recent-documents');
  if (!items.length) {
    target.innerHTML = '<div class="empty-state"><span class="empty-icon">✦</span><strong>Your workspace is ready</strong><p>Create a quote and it will appear here.</p><button class="button button-primary button-small" data-action="new-quote">Create your first quote</button></div>';
    return;
  }
  target.innerHTML = `<div class="recent-list">${items.map(item => `
    <div class="recent-item">
      <span class="document-icon">${item.type === 'quote' ? '▤' : '▧'}</span>
      <span class="recent-main"><strong>${escapeHTML(item.id)} · ${escapeHTML(item.customerName)}</strong><small>${item.type === 'quote' ? 'Quote' : 'Invoice'} · ${formatDate(item.quoteDate)}</small></span>
      <span class="recent-amount">${formatMoney(item.total)}</span>
      <span class="status-pill status-${item.type === 'invoice' ? item.paymentStatus.toLowerCase() : item.convertedTo ? 'converted' : 'draft'}">${item.type === 'invoice' ? escapeHTML(item.paymentStatus) : item.convertedTo ? 'Converted' : 'Draft'}</span>
    </div>`).join('')}</div>`;
}

function resetQuoteForm(type) {
  editorType = type;
  editingDocumentId = null;
  const form = document.getElementById('quote-form');
  form.reset();
  form.elements.quoteDate.value = todayISO;
  form.elements.validUntil.value = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const isInvoice = type === 'invoice';
  document.getElementById('editor-back').dataset.view = isInvoice ? 'invoices' : 'quotes';
  document.getElementById('editor-back').textContent = isInvoice ? '← Back to billing' : '← Back to quotes';
  document.getElementById('editor-eyebrow').textContent = isInvoice ? 'NEW CUSTOMER INVOICE' : 'NEW CUSTOMER ESTIMATE';
  document.getElementById('editor-title').textContent = isInvoice ? 'Create a bill' : 'Create a quote';
  document.getElementById('editor-description').textContent = isInvoice
    ? 'Add customer and service details to create a bill.'
    : 'Add customer and service details to prepare a professional quote.';
  document.getElementById('items-heading').textContent = isInvoice ? 'Invoice items' : 'Quote items';
  document.getElementById('settings-heading').textContent = isInvoice ? 'Invoice settings' : 'Quote settings';
  document.getElementById('settings-description').textContent = isInvoice ? 'Choose the invoice issue date.' : 'Choose issue and expiry dates.';
  document.getElementById('date-label').innerHTML = `${isInvoice ? 'Invoice' : 'Quote'} date <b>*</b>`;
  document.getElementById('expiry-field').hidden = isInvoice;
  document.getElementById('save-document-label').textContent = isInvoice ? 'Create invoice' : 'Save quote';
  document.getElementById('line-items').innerHTML = `
    <div class="line-item line-item-head"><span>DESCRIPTION</span><span>QTY</span><span>RATE (₹)</span><span>AMOUNT</span><span></span></div>
    ${lineItemMarkup()}`;
  updateTotals();
}

function editDocument(id) {
  const record = documents.find(document => document.id === id);
  if (!record) return;
  if (record.type === 'quote' && record.convertedTo
    && !window.confirm('This quote has already been invoiced. Editing it will not change the linked invoice. Continue?')) {
    return;
  }

  switchView(record.type === 'invoice' ? 'invoice-editor' : 'quote-editor');
  editingDocumentId = record.id;
  const form = document.getElementById('quote-form');
  form.elements.customerName.value = record.customerName;
  form.elements.customerEmail.value = record.customerEmail || '';
  form.elements.customerPhone.value = record.customerPhone || '';
  form.elements.customerAddress.value = record.customerAddress || '';
  form.elements.quoteDate.value = record.quoteDate;
  form.elements.validUntil.value = record.validUntil || '';
  document.getElementById('tax-rate').value = record.taxRate;

  const lineItems = document.getElementById('line-items');
  const rows = [...lineItems.querySelectorAll('.line-item:not(.line-item-head)')];
  record.items.forEach((item, index) => {
    if (!rows[index]) {
      lineItems.insertAdjacentHTML('beforeend', lineItemMarkup());
      rows.push(lineItems.lastElementChild);
    }
    rows[index].querySelector('.item-description').value = item.description;
    rows[index].querySelector('.item-quantity').value = item.quantity;
    rows[index].querySelector('.item-rate').value = item.rate;
  });
  rows.slice(record.items.length).forEach(row => row.remove());

  const isInvoice = record.type === 'invoice';
  document.getElementById('editor-eyebrow').textContent = isInvoice ? 'EDIT CUSTOMER INVOICE' : 'EDIT CUSTOMER ESTIMATE';
  document.getElementById('editor-title').textContent = isInvoice ? 'Edit billing' : 'Edit quote';
  document.getElementById('editor-description').textContent = 'Update the customer and service details below.';
  document.getElementById('save-document-label').textContent = 'Save changes';
  document.getElementById('current-section').textContent = isInvoice ? 'Edit billing' : 'Edit quote';
  updateTotals();
}

function lineItemMarkup() {
  return `<div class="line-item">
    <input class="item-description" aria-label="Item description" required maxlength="120" placeholder="e.g. AC installation">
    <input class="item-quantity" aria-label="Quantity" type="number" min="1" step="1" value="1" required>
    <input class="item-rate" aria-label="Rate in rupees" type="number" min="0" step="0.01" value="" required placeholder="0.00">
    <span class="item-amount">₹0.00</span>
    <button type="button" class="remove-line" aria-label="Remove item" title="Remove item">×</button>
  </div>`;
}

function updateTotals() {
  const rows = [...document.querySelectorAll('#line-items .line-item:not(.line-item-head)')];
  let subtotal = 0;
  rows.forEach(row => {
    const quantity = Number(row.querySelector('.item-quantity').value) || 0;
    const rate = Number(row.querySelector('.item-rate').value) || 0;
    const amount = quantity * rate;
    subtotal += amount;
    row.querySelector('.item-amount').textContent = formatMoney(amount);
  });
  const taxRate = Number(document.getElementById('tax-rate').value) || 0;
  const tax = subtotal * taxRate / 100;
  document.getElementById('form-subtotal').textContent = formatMoney(subtotal);
  document.getElementById('form-tax').textContent = formatMoney(tax);
  document.getElementById('form-total').textContent = formatMoney(subtotal + tax);
}

function saveDocument(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const rows = [...document.querySelectorAll('#line-items .line-item:not(.line-item-head)')];
  const items = rows.map(row => ({
    description: row.querySelector('.item-description').value.trim(),
    quantity: Number(row.querySelector('.item-quantity').value),
    rate: Number(row.querySelector('.item-rate').value)
  }));
  if (items.some(item => !item.description || !Number.isFinite(item.quantity) || item.quantity < 1 || !Number.isFinite(item.rate) || item.rate < 0)) {
    showToast('Check each item and enter a valid quantity and rate.');
    return;
  }
  const formData = new FormData(form);
  const taxRate = Number(document.getElementById('tax-rate').value);
  const totals = getTotals(items, taxRate);
  const existingIndex = editingDocumentId
    ? documents.findIndex(document => document.id === editingDocumentId)
    : -1;
  if (editingDocumentId && existingIndex < 0) {
    showToast('This document could not be found. Return to the list and try again.');
    return;
  }
  const existingRecord = existingIndex >= 0 ? documents[existingIndex] : null;
  const record = {
    ...(existingRecord || {}),
    id: existingRecord ? existingRecord.id : getNextId(editorType),
    type: editorType,
    customerName: String(formData.get('customerName')).trim(),
    customerEmail: String(formData.get('customerEmail')).trim(),
    customerPhone: String(formData.get('customerPhone')).trim(),
    customerAddress: String(formData.get('customerAddress')).trim(),
    quoteDate: String(formData.get('quoteDate')),
    validUntil: editorType === 'quote' ? String(formData.get('validUntil')) : '',
    paymentTerms: PAYMENT_TERMS,
    items,
    taxRate,
    ...totals,
    createdAt: existingRecord ? existingRecord.createdAt : new Date().toISOString()
  };
  if (editorType === 'invoice') record.paymentStatus = existingRecord?.paymentStatus || 'Unpaid';
  if (existingRecord) documents[existingIndex] = record;
  else documents.push(record);
  const wasEditing = Boolean(existingRecord);
  editingDocumentId = null;
  persistDocuments();
  render();
  switchView(editorType === 'invoice' ? 'invoices' : 'quotes');
  showToast(wasEditing
    ? `${record.id} updated.`
    : editorType === 'invoice'
      ? `${record.id} created. Use Share to send it to the customer.`
      : `${record.id} saved. Use Share to prepare a message.`);
}

function convertQuote(id) {
  const quote = documents.find(document => document.id === id && document.type === 'quote');
  if (!quote || quote.convertedTo) return;
  if (!window.confirm(`Convert ${quote.id} into an invoice for ${quote.customerName}?`)) return;
  const invoice = { ...quote, id: getNextId('invoice'), type: 'invoice', paymentStatus: 'Unpaid', sourceQuote: quote.id, createdAt: new Date().toISOString() };
  quote.convertedTo = invoice.id;
  documents.push(invoice);
  persistDocuments();
  render();
  showToast(`${quote.id} converted to ${invoice.id}.`);
}

function setPaymentStatus(id) {
  const invoice = documents.find(document => document.id === id && document.type === 'invoice');
  if (!invoice) return;
  invoice.paymentStatus = invoice.paymentStatus === 'Paid' ? 'Unpaid' : 'Paid';
  persistDocuments();
  render();
  showToast(`${invoice.id} marked ${invoice.paymentStatus.toLowerCase()}.`);
}

function getDocumentMessage(document) {
  const lines = document.items.map(item => `• ${item.description} — ${item.quantity} × ${formatMoney(item.rate)}`).join('\n');
  return `${document.type === 'quote' ? 'Quote' : 'Invoice'} ${document.id} from ${COMPANY.name}\nCustomer: ${document.customerName}\n${lines}\nTotal: ${formatMoney(document.total)}${document.validUntil && document.type === 'quote' ? `\nValid until: ${formatDate(document.validUntil)}` : ''}\nPayment terms: ${document.paymentTerms || PAYMENT_TERMS}\n\n${COMPANY.phone} · ${COMPANY.email}`;
}

function openShare(document, recipient) {
  const forCompany = recipient === 'company';
  const email = forCompany ? COMPANY.email : document.customerEmail;
  const phone = forCompany ? COMPANY.phone : document.customerPhone;
  if (!email && !phone) {
    showToast('Add an email address or phone number to this customer before sharing.');
    return;
  }
  const message = getDocumentMessage(document);
  const subject = encodeURIComponent(`${document.type === 'quote' ? 'Quote' : 'Invoice'} ${document.id} from ${COMPANY.name}`);
  const body = encodeURIComponent(message);
  const options = [];
  if (email) options.push({ label: 'Email', url: `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}` });
  if (phone) {
    const digits = phone.replace(/\D/g, '');
    const international = digits.length === 10 ? `91${digits}` : digits;
    options.push({ label: 'WhatsApp', url: `https://wa.me/${international}?text=${body}` });
  }
  if (options.length === 1) {
    window.open(options[0].url, '_blank', 'noopener');
    return;
  }
  const choice = window.prompt(`Share ${document.id} via:\n1. Email (${email})\n2. WhatsApp (${phone})\n\nEnter 1 or 2`);
  if (choice === '1') window.open(options.find(option => option.label === 'Email').url, '_blank', 'noopener');
  if (choice === '2') window.open(options.find(option => option.label === 'WhatsApp').url, '_blank', 'noopener');
}

function wrapCanvasText(context, value, maxWidth) {
  const lines = [];
  String(value ?? '').split(/\r?\n/).forEach(paragraph => {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      return;
    }
    let line = '';
    words.forEach(word => {
      const candidate = line ? `${line} ${word}` : word;
      if (context.measureText(candidate).width <= maxWidth) {
        line = candidate;
        return;
      }
      if (line) lines.push(line);
      line = '';
      [...word].forEach(character => {
        if (line && context.measureText(line + character).width > maxWidth) {
          lines.push(line);
          line = character;
        } else {
          line += character;
        }
      });
    });
    if (line) lines.push(line);
  });
  return lines;
}

function createPdfPages(record) {
  const renderScale = 2;
  const pageWidth = 1240;
  const pageHeight = 1754;
  const margin = 90;
  const contentWidth = pageWidth - margin * 2;
  const descriptionWidth = contentWidth * 0.52 - 36;
  const quantityRight = margin + contentWidth * 0.64 - 16;
  const rateRight = margin + contentWidth * 0.82 - 16;
  const amountRight = pageWidth - margin - 16;
  const pages = [];
  const logo = document.querySelector('#preview-content .document-brand-icon');
  if (!logo || !logo.complete || !logo.naturalWidth) throw new Error('The Airmist logo is not ready for PDF export.');

  function newPage(continued) {
    const canvas = document.createElement('canvas');
    canvas.width = pageWidth * renderScale;
    canvas.height = pageHeight * renderScale;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser could not prepare the PDF page.');
    context.scale(renderScale, renderScale);
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, pageWidth, pageHeight);
    context.textBaseline = 'top';
    context.drawImage(logo, margin, 70, 88, 88);
    context.fillStyle = '#102d4b';
    context.font = 'bold 34px "Segoe UI", Arial, sans-serif';
    context.fillText(COMPANY.name, margin + 110, 82);
    context.fillStyle = '#53687b';
    context.font = '20px "Segoe UI", Arial, sans-serif';
    context.fillText('Your Comfort. Our Expertise.', margin + 110, 128);
    context.font = '17px "Segoe UI", Arial, sans-serif';
    context.fillText(COMPANY.address, margin + 110, 153);
    context.textAlign = 'right';
    context.fillText(COMPANY.phone, pageWidth - margin, 88);
    context.fillText(COMPANY.email, pageWidth - margin, 120);
    context.textAlign = 'left';
    context.strokeStyle = '#76d9ed';
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(margin, 184);
    context.lineTo(pageWidth - margin, 184);
    context.stroke();

    if (continued) {
      context.textAlign = 'center';
      context.fillStyle = '#102d4b';
      context.font = 'bold 30px "Segoe UI", Arial, sans-serif';
      context.fillText(`${record.type === 'quote' ? 'QUOTATION' : 'INVOICE'} · CONTINUED`, pageWidth / 2, 220);
      context.textAlign = 'left';
    }
    pages.push(canvas);
    return { canvas, context };
  }

  function drawTableHeader(context, y) {
    context.fillStyle = '#169ecc';
    context.fillRect(margin, y, contentWidth, 56);
    context.fillStyle = '#000000';
    context.font = 'bold 19px "Segoe UI", Arial, sans-serif';
    context.textAlign = 'left';
    context.fillText('DESCRIPTION', margin + 18, y + 18);
    context.textAlign = 'right';
    context.fillText('QTY', quantityRight, y + 18);
    context.fillText('RATE', rateRight, y + 18);
    context.fillText('AMOUNT', amountRight, y + 18);
    context.textAlign = 'left';
  }

  let { canvas, context } = newPage(false);
  context.textAlign = 'center';
  context.fillStyle = '#102d4b';
  context.font = 'bold 40px "Segoe UI", Arial, sans-serif';
  context.fillText(record.type === 'quote' ? 'QUOTATION' : 'INVOICE', pageWidth / 2, 238);
  context.fillStyle = '#718397';
  context.font = '20px "Segoe UI", Arial, sans-serif';
  context.fillText('Your Comfort. Our Expertise.', pageWidth / 2, 287);
  context.textAlign = 'left';

  context.fillStyle = '#596c7f';
  context.font = 'bold 17px "Segoe UI", Arial, sans-serif';
  context.fillText('BILL TO', margin, 360);
  context.fillStyle = '#344a5f';
  context.font = 'bold 24px "Segoe UI", Arial, sans-serif';
  let billToY = 390;
  billToY = drawCanvasLines(context, record.customerName, margin, billToY, 560, 30, '#344a5f', 'bold 24px "Segoe UI", Arial, sans-serif');
  context.fillStyle = '#52677b';
  context.font = '19px "Segoe UI", Arial, sans-serif';
  if (record.customerAddress) billToY = drawCanvasLines(context, record.customerAddress, margin, billToY + 4, 560, 27, '#708194', '19px "Segoe UI", Arial, sans-serif');
  if (record.customerPhone) billToY = drawCanvasLines(context, record.customerPhone, margin, billToY + 4, 560, 27, '#708194', '19px "Segoe UI", Arial, sans-serif');

  context.textAlign = 'right';
  context.fillStyle = '#283f55';
  context.font = 'bold 22px "Segoe UI", Arial, sans-serif';
  context.fillText(record.id, pageWidth - margin, 360);
  context.fillStyle = '#52677b';
  context.font = '19px "Segoe UI", Arial, sans-serif';
  context.fillText(`Date: ${formatDate(record.quoteDate)}`, pageWidth - margin, 396);
  if (record.type === 'quote' && record.validUntil) {
    context.fillText(`Valid until: ${formatDate(record.validUntil)}`, pageWidth - margin, 428);
  }
  if (record.type === 'invoice') {
    const isPaid = record.paymentStatus === 'Paid';
    context.textAlign = 'right';
    context.fillText('Payment:', pageWidth - margin - 112, 432);
    context.fillStyle = isPaid ? '#258d70' : '#b27823';
    context.font = 'bold 19px "Segoe UI", Arial, sans-serif';
    context.fillText(isPaid ? 'PAID' : 'UNPAID', pageWidth - margin, 432);
  }
  context.textAlign = 'left';

  let y = Math.max(500, billToY + 40);
  drawTableHeader(context, y);
  y += 56;
  record.items.forEach((item, index) => {
    context.font = '20px "Segoe UI", Arial, sans-serif';
    const descriptionLines = wrapCanvasText(context, item.description, descriptionWidth);
    const rowHeight = Math.max(62, descriptionLines.length * 28 + 26);
    if (y + rowHeight > pageHeight - 390) {
      ({ canvas, context } = newPage(true));
      y = 300;
      drawTableHeader(context, y);
      y += 56;
    }
    if (index % 2 === 1) {
      context.fillStyle = '#f7fafb';
      context.fillRect(margin, y, contentWidth, rowHeight);
    }
    context.fillStyle = '#34495e';
    context.font = '20px "Segoe UI", Arial, sans-serif';
    descriptionLines.forEach((line, lineIndex) => context.fillText(line, margin + 18, y + 15 + lineIndex * 28));
    context.textAlign = 'right';
    context.fillText(String(item.quantity), quantityRight, y + 15);
    context.fillText(formatMoney(item.rate), rateRight, y + 15);
    context.font = 'bold 20px "Segoe UI", Arial, sans-serif';
    context.fillText(formatMoney(item.quantity * item.rate), amountRight, y + 15);
    context.textAlign = 'left';
    context.strokeStyle = '#e8edf2';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(margin, y + rowHeight);
    context.lineTo(pageWidth - margin, y + rowHeight);
    context.stroke();
    y += rowHeight;
  });

  context.font = '20px "Segoe UI", Arial, sans-serif';
  const termsLines = wrapCanvasText(context, record.paymentTerms || PAYMENT_TERMS, contentWidth - 36);
  if (y + 310 + termsLines.length * 28 > pageHeight - 90) {
    ({ canvas, context } = newPage(true));
    y = 300;
  }

  const totals = getTotals(record.items, record.taxRate);
  const totalRows = [
    ['Subtotal', formatMoney(totals.subtotal)],
    [`GST / tax (${record.taxRate}%)`, formatMoney(totals.tax)],
    ['Total', formatMoney(totals.total)]
  ];
  totalRows.forEach(([label, amount], index) => {
    const rowY = y + 26 + index * 43;
    if (index === 2) {
      context.strokeStyle = '#dce5eb';
      context.beginPath();
      context.moveTo(790, rowY - 9);
      context.lineTo(pageWidth - margin, rowY - 9);
      context.stroke();
      context.font = 'bold 23px "Segoe UI", Arial, sans-serif';
      context.fillStyle = '#102d4b';
    } else {
      context.font = '20px "Segoe UI", Arial, sans-serif';
      context.fillStyle = '#52677b';
    }
    context.textAlign = 'left';
    context.fillText(label, 790, rowY);
    context.textAlign = 'right';
    context.fillText(amount, pageWidth - margin, rowY);
  });
  context.textAlign = 'left';

  const termsY = y + 190;
  const termsHeight = 66 + termsLines.length * 27;
  context.fillStyle = '#f3f8fa';
  context.fillRect(margin, termsY, contentWidth, termsHeight);
  context.fillStyle = '#344c63';
  context.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  context.fillText('Payment terms', margin + 18, termsY + 14);
  context.fillStyle = '#40576b';
  context.font = '19px "Segoe UI", Arial, sans-serif';
  termsLines.forEach((line, lineIndex) => context.fillText(line, margin + 18, termsY + 43 + lineIndex * 27));

  context.fillStyle = '#5a6e81';
  context.font = '17px "Segoe UI", Arial, sans-serif';
  context.textAlign = 'center';
  context.fillText(`Thank you for choosing ${COMPANY.name} · ${COMPANY.phone} · ${COMPANY.email}`, pageWidth / 2, pageHeight - 72, contentWidth);
  context.textAlign = 'left';
  return pages;
}

function drawCanvasLines(context, text, x, y, maxWidth, lineHeight, color, font) {
  context.fillStyle = color;
  context.font = font;
  const lines = wrapCanvasText(context, text, maxWidth);
  lines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight));
  return y + lines.length * lineHeight;
}

function buildPdfBlob(record) {
  const canvases = createPdfPages(record);
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const append = bytes => {
    chunks.push(bytes);
    length += bytes.length;
  };
  const appendText = value => append(encoder.encode(value));
  const addObject = (id, objectChunks) => {
    offsets[id] = length;
    objectChunks.forEach(chunk => typeof chunk === 'string' ? appendText(chunk) : append(chunk));
  };

  appendText('%PDF-1.4\n');
  addObject(1, ['1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n']);
  const pageIds = canvases.map((_, index) => 3 + index * 3);
  addObject(2, [`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`]);

  canvases.forEach((canvas, index) => {
    const pageId = pageIds[index];
    const imageId = pageId + 1;
    const contentId = pageId + 2;
    const jpegData = canvas.toDataURL('image/jpeg', 1).split(',')[1];
    const jpegBytes = Uint8Array.from(atob(jpegData), character => character.charCodeAt(0));
    const content = `q\n595 0 0 842 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = encoder.encode(content);

    addObject(pageId, [
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    ]);
    addObject(imageId, [
      `${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
      jpegBytes,
      '\nendstream\nendobj\n'
    ]);
    addObject(contentId, [
      `${contentId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`,
      contentBytes,
      'endstream\nendobj\n'
    ]);
  });

  const xrefOffset = length;
  const objectCount = 3 + canvases.length * 3;
  appendText(`xref\n0 ${objectCount}\n0000000000 65535 f \n`);
  for (let id = 1; id < objectCount; id += 1) {
    appendText(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  appendText(`trailer\n<< /Size ${objectCount} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}

function downloadPdf(id) {
  const record = documents.find(item => item.id === id);
  if (!record) {
    showToast('This document could not be found.');
    return;
  }
  const pdf = buildPdfBlob(record);
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${record.id}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  showToast(`${record.id}.pdf downloaded.`);
}

function previewDocument(id) {
  const record = documents.find(item => item.id === id);
  if (!record) return;
  const isQuote = record.type === 'quote';
  const totals = getTotals(record.items, record.taxRate);
  const paymentTerms = escapeHTML(record.paymentTerms || PAYMENT_TERMS);
  const paymentStatus = record.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid';
  const paymentStatusClass = paymentStatus === 'Paid' ? 'status-paid' : 'status-unpaid';
  const itemRows = record.items.map(item => `
    <tr><td>${escapeHTML(item.description)}</td><td class="numeric">${item.quantity}</td><td class="numeric">${formatMoney(item.rate)}</td><td class="numeric">${formatMoney(item.quantity * item.rate)}</td></tr>`).join('');
  const content = `
    <div class="preview-header">
      <div class="preview-company"><img src="airmist-icon.png" alt=""><strong>${COMPANY.name}</strong></div>
      <div class="preview-toolbar"><strong>${isQuote ? 'Quote preview' : 'Invoice preview'}</strong><div class="preview-header-actions">
      <button class="table-action" data-action="share-customer" data-id="${escapeHTML(record.id)}">Share</button>
      ${isQuote ? `<button class="table-action" data-action="share-company" data-id="${escapeHTML(record.id)}">Notify company</button>` : ''}
      ${isQuote && !record.convertedTo ? `<button class="table-action convert-action" data-action="convert" data-id="${escapeHTML(record.id)}">Convert to invoice</button>` : ''}
      <button class="table-action pdf-action" data-action="download-pdf" data-id="${escapeHTML(record.id)}" title="Download a PDF copy"><span aria-hidden="true">↓</span> Download PDF</button>
      <button class="table-action" data-action="print" data-id="${escapeHTML(record.id)}">Print</button>
      <button class="preview-close" aria-label="Close preview" data-action="close-preview">×</button>
      </div></div>
    </div>
    <article class="preview-document">
      <div class="document-brand">
        <img src="airmist-icon.png" alt="" class="document-brand-icon">
        <div class="document-company-name"><strong>${COMPANY.name}</strong><span>Your Comfort. Our Expertise.</span><span class="document-address">${COMPANY.address}</span></div>
        <div class="document-contact">${COMPANY.phone}<br>${COMPANY.email}</div>
      </div>
      <div class="document-title-row"><div><h2>${isQuote ? 'QUOTATION' : 'INVOICE'}</h2><p>Your Comfort. Our Expertise.</p></div></div>
      <div class="document-parties">
        <div class="bill-to"><small>BILL TO</small><strong>${escapeHTML(record.customerName)}</strong>${record.customerAddress ? `<span>${escapeHTML(record.customerAddress).replace(/\n/g, '<br>')}</span>` : ''}${record.customerPhone ? `<span>${escapeHTML(record.customerPhone)}</span>` : ''}</div>
        <div class="document-meta"><strong>${escapeHTML(record.id)}</strong><span>Date: ${formatDate(record.quoteDate)}</span>${isQuote && record.validUntil ? `<span>Valid until: ${formatDate(record.validUntil)}</span>` : ''}${!isQuote ? `<div class="document-payment-row"><span>Payment</span><span class="status-pill ${paymentStatusClass}">${paymentStatus}</span></div>` : ''}</div>
      </div>
      <table class="document-table"><thead><tr><th>DESCRIPTION</th><th class="numeric">QTY</th><th class="numeric">RATE</th><th class="numeric">AMOUNT</th></tr></thead><tbody>${itemRows}</tbody></table>
      <div class="document-summary"><div><span>Subtotal</span><strong>${formatMoney(totals.subtotal)}</strong></div><div><span>GST / tax (${record.taxRate}%)</span><strong>${formatMoney(totals.tax)}</strong></div><div class="document-total"><span>Total</span><strong>${formatMoney(totals.total)}</strong></div></div>
      <div class="payment-terms"><strong>Payment terms</strong>${paymentTerms}</div>
      <div class="document-footer">Thank you for choosing Airmist Cooling Solution · ${COMPANY.phone} · ${COMPANY.email}</div>
    </article>`;
  document.getElementById('preview-content').innerHTML = content;
  document.getElementById('preview-dialog').showModal();
}

document.addEventListener('click', event => {
  const row = event.target.closest('tr[data-preview-id]');
  if (row && !event.target.closest('button, a, input, select, textarea')) {
    previewDocument(row.dataset.previewId);
    return;
  }
  const target = event.target.closest('[data-action], [data-view]');
  if (!target) return;
  if (target.dataset.view) {
    switchView(target.dataset.view);
    return;
  }
  const { action, id } = target.dataset;
  if (action === 'new-quote') switchView('quote-editor');
  if (action === 'new-invoice') switchView('invoice-editor');
  if (action === 'preview') previewDocument(id);
  if (action === 'edit') editDocument(id);
  if (action === 'convert') convertQuote(id);
  if (action === 'toggle-payment') setPaymentStatus(id);
  if (action === 'share-customer' || action === 'share-company') {
    const document = documents.find(item => item.id === id);
    if (document) openShare(document, action === 'share-company' ? 'company' : 'customer');
  }
  if (action === 'close-preview') document.getElementById('preview-dialog').close();
  if (action === 'download-pdf') {
    try {
      downloadPdf(id);
    } catch (error) {
      console.error(`Unable to generate PDF for ${id}.`, error);
      showToast('Could not download the PDF. Please try again.');
    }
  }
  if (action === 'print') {
    const record = documents.find(item => item.id === id);
    if (!record) return;
    const originalTitle = document.title;
    document.title = `${record.id} - ${COMPANY.name}`;
    window.addEventListener('afterprint', () => { document.title = originalTitle; }, { once: true });
    window.print();
  }
});

document.addEventListener('keydown', event => {
  const row = event.target.closest('tr[data-preview-id]');
  if (!row || event.target !== row || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  previewDocument(row.dataset.previewId);
});

document.getElementById('quote-form').addEventListener('submit', saveDocument);
document.getElementById('add-line').addEventListener('click', () => {
  document.getElementById('line-items').insertAdjacentHTML('beforeend', lineItemMarkup());
});
document.getElementById('line-items').addEventListener('input', updateTotals);
document.getElementById('tax-rate').addEventListener('input', updateTotals);
document.getElementById('line-items').addEventListener('click', event => {
  const remove = event.target.closest('.remove-line');
  if (!remove) return;
  const rows = document.querySelectorAll('#line-items .line-item:not(.line-item-head)');
  if (rows.length === 1) {
    showToast('A quote needs at least one item.');
    return;
  }
  remove.closest('.line-item').remove();
  updateTotals();
});
document.getElementById('quote-search').addEventListener('input', render);
document.getElementById('invoice-search').addEventListener('input', render);
document.getElementById('customer-search').addEventListener('input', render);
document.getElementById('preview-dialog').addEventListener('click', event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
document.getElementById('today-label').textContent = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
document.getElementById('year-label').textContent = new Date().getFullYear();
document.getElementById('quote-form').elements.quoteDate.value = todayISO;
render();
