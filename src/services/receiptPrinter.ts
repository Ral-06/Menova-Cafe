import type { AppSetting, CafeProfile, KitchenTicket, Order } from '@/types/models';
import { formatPaiseAsInr, summarizeOrderPaymentMethod } from '@/utils/money';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getSetting(settings: AppSetting[], key: string, fallback: string): string {
  return settings.find((s) => s.key === key)?.value ?? fallback;
}

export interface ReceiptLayoutConfig {
  paperWidthMm: 58 | 80;
  showPhone: boolean;
  showAddress: boolean;
  showGstin: boolean;
  taxLabel: string;
  printerName: string;
  silentPrint: boolean;
}

export function resolveReceiptConfig(settings: AppSetting[]): ReceiptLayoutConfig {
  const widthRaw = getSetting(settings, 'receipt.paper_width_mm', '80');
  return {
    paperWidthMm: widthRaw === '58' ? 58 : 80,
    showPhone: getSetting(settings, 'receipt.show_phone', 'true') === 'true',
    showAddress: getSetting(settings, 'receipt.show_address', 'true') === 'true',
    showGstin: getSetting(settings, 'receipt.show_gstin', 'false') === 'true',
    taxLabel: getSetting(settings, 'tax.label', 'Tax'),
    printerName: getSetting(settings, 'receipt.printer_name', '').trim(),
    silentPrint: getSetting(settings, 'receipt.silent_print', 'false') === 'true'
  };
}

export { summarizeOrderPaymentMethod };

function buildThermalDocument(paperWidthMm: 58 | 80, title: string, bodyHtml: string): string {
  const printableWidth = paperWidthMm === 58 ? '52mm' : '72mm';
  const fontSize = paperWidthMm === 58 ? '10px' : '11px';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: ${paperWidthMm}mm auto;
      margin: 2mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: ${printableWidth};
      background: #ffffff;
      color: #000000;
      font-family: 'Consolas', 'Courier New', monospace;
      font-size: ${fontSize};
      line-height: 1.35;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .upper { text-transform: uppercase; }
    .small { font-size: ${paperWidthMm === 58 ? '9px' : '10px'}; }
    .divider { border-top: 1px dashed #000000; margin: 5px 0; }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .item-name { flex: 1; min-width: 0; word-break: break-word; overflow-wrap: anywhere; }
    .amount { white-space: nowrap; text-align: right; font-variant-numeric: tabular-nums; }
    .strike { text-decoration: line-through; }
    .footer { margin-top: 8px; text-align: center; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

export function buildOrderReceiptHtml(
  order: Order,
  cafe: CafeProfile,
  settings: AppSetting[],
  options?: { isReprint?: boolean }
): { html: string; config: ReceiptLayoutConfig } {
  const config = resolveReceiptConfig(settings);
  const istTime = new Date(order.billedAt ?? order.createdAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata'
  });
  const paymentMethodSummary = summarizeOrderPaymentMethod(order);

  const addressLine = [cafe.address, cafe.city, cafe.state, cafe.postalCode]
    .filter(Boolean)
    .join(', ');

  const headerParts: string[] = [
    `<div class="center bold upper">${escapeHtml(cafe.name || 'Menova Local Café')}</div>`
  ];
  if (cafe.tagline) {
    headerParts.push(`<div class="center small">${escapeHtml(cafe.tagline)}</div>`);
  }
  if (config.showAddress && addressLine) {
    headerParts.push(`<div class="center small">${escapeHtml(addressLine)}</div>`);
  }
  if (config.showPhone && cafe.phone) {
    headerParts.push(`<div class="center small">Tel: ${escapeHtml(cafe.phone)}</div>`);
  }
  if (config.showGstin && cafe.gstin) {
    headerParts.push(`<div class="center small">GSTIN: ${escapeHtml(cafe.gstin)}</div>`);
  }
  if (cafe.receiptHeader) {
    headerParts.push(`<div class="center small">${escapeHtml(cafe.receiptHeader)}</div>`);
  }

  const itemRows = order.items
    .map((item) => {
      const label = item.variantNameSnapshot
        ? `${item.quantity}x ${item.productNameSnapshot} (${item.variantNameSnapshot})`
        : `${item.quantity}x ${item.productNameSnapshot}`;
      return `<div class="row"><span class="item-name">${escapeHtml(label)}</span><span class="amount">${escapeHtml(
        formatPaiseAsInr(item.lineTotalPaise, 'INR ')
      )}</span></div>`;
    })
    .join('\n');

  const body = `
${headerParts.join('\n')}
${options?.isReprint ? '<div class="center bold small">*** REPRINT ***</div>' : ''}
<div class="divider"></div>
<div class="row"><span>Bill: ${escapeHtml(order.billNumber ?? order.orderNumber)}</span><span>${
    order.orderType === 'dine_in' ? 'DINE-IN' : 'TAKEAWAY'
  }</span></div>
${
  order.billNumber && order.billNumber !== order.orderNumber
    ? `<div class="small">Order: ${escapeHtml(order.orderNumber)}</div>`
    : ''
}
<div class="small">Date: ${escapeHtml(istTime)}</div>
<div class="small">Method: ${escapeHtml(paymentMethodSummary)}</div>
${order.tableLabel ? `<div class="small">Table: ${escapeHtml(order.tableLabel)}</div>` : ''}
${order.customerName ? `<div class="small">Customer: ${escapeHtml(order.customerName)}</div>` : ''}
<div class="divider"></div>
${itemRows}
<div class="divider"></div>
<div class="row"><span>Subtotal</span><span class="amount">${escapeHtml(
    formatPaiseAsInr(order.subtotalPaise, 'INR ')
  )}</span></div>
${
  order.discountPaise > 0
    ? `<div class="row"><span>Discount</span><span class="amount">- ${escapeHtml(
        formatPaiseAsInr(order.discountPaise, 'INR ')
      )}</span></div>`
    : ''
}
${
  order.taxPaise > 0
    ? `<div class="row"><span>${escapeHtml(config.taxLabel)}</span><span class="amount">${escapeHtml(
        formatPaiseAsInr(order.taxPaise, 'INR ')
      )}</span></div>`
    : ''
}
<div class="row bold"><span>TOTAL</span><span class="amount">${escapeHtml(
    formatPaiseAsInr(order.totalPaise, 'INR ')
  )}</span></div>
<div class="row"><span>PAID (${escapeHtml(order.paymentStatus.toUpperCase())})</span><span class="amount">${escapeHtml(
    formatPaiseAsInr(order.paidPaise, 'INR ')
  )}</span></div>
${
  order.duePaise > 0
    ? `<div class="row bold"><span>DUE BALANCE</span><span class="amount">${escapeHtml(
        formatPaiseAsInr(order.duePaise, 'INR ')
      )}</span></div>`
    : ''
}
<div class="divider"></div>
<div class="footer small">${escapeHtml(cafe.receiptFooter || 'Thank you for visiting!')}</div>
`;

  return {
    html: buildThermalDocument(
      config.paperWidthMm,
      `Bill ${order.billNumber ?? order.orderNumber}`,
      body
    ),
    config
  };
}

export function buildKitchenTicketHtml(
  ticket: KitchenTicket,
  cafe: CafeProfile,
  settings: AppSetting[]
): { html: string; config: ReceiptLayoutConfig } {
  const config = resolveReceiptConfig(settings);
  const istTime = new Date(ticket.createdAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata'
  });

  const itemRows = ticket.items
    .map((item) => {
      const label = item.variantNameSnapshot
        ? `${item.quantity}x ${item.productNameSnapshot} (${item.variantNameSnapshot})`
        : `${item.quantity}x ${item.productNameSnapshot}`;
      const cls = item.status === 'cancelled' ? 'strike' : 'bold';
      const note = item.instructions
        ? `<div class="small" style="padding-left:8px;">* ${escapeHtml(item.instructions)}</div>`
        : '';
      return `<div class="${cls}">${escapeHtml(label)}</div>${note}`;
    })
    .join('\n');

  const body = `
<div class="center bold upper">${escapeHtml(cafe.name || 'MENOVA CAFÉ')} — KOT</div>
${
  ticket.reprintCount > 0
    ? `<div class="center bold small">*** REPRINT #${ticket.reprintCount} ***</div>`
    : ''
}
<div class="divider"></div>
<div class="row"><span>KOT: ${escapeHtml(ticket.ticketNumber)}</span><span>${
    ticket.orderType === 'dine_in' ? 'DINE-IN' : 'TAKEAWAY'
  }</span></div>
<div class="small">Order: ${escapeHtml(ticket.orderNumberSnapshot)}</div>
${
  ticket.tableLabelSnapshot
    ? `<div class="bold">Table: ${escapeHtml(ticket.tableLabelSnapshot)}</div>`
    : ''
}
<div class="small">Time: ${escapeHtml(istTime)}</div>
<div class="divider"></div>
${itemRows}
${
  ticket.notes
    ? `<div class="divider"></div><div class="small">Note: ${escapeHtml(ticket.notes)}</div>`
    : ''
}
`;

  return {
    html: buildThermalDocument(config.paperWidthMm, `KOT ${ticket.ticketNumber}`, body),
    config
  };
}
